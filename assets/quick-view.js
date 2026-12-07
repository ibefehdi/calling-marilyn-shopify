// The modal is filled from the product page markup and owns its gallery whatever media layout Main product
// renders: from 990px a stacked column beside the details, both sticky, so the gallery scrolls first and the details
// follow to their end; below it a slider with peeking neighbours, and the whole drawer panel scrolls.
if (!customElements.get("quick-view-modal")) {
  const QUICK_VIEW_GALLERY_BREAKPOINT = 990;

  customElements.define(
    "quick-view-modal",
    class QuickViewModal extends ModalDialog {
      constructor() {
        super();
        this.panel = this.querySelector(".quick-view-modal__content");
        this.scroller = this.querySelector(
          ".quick-view-modal__content-wrapper"
        );
        this.modalContent = this.querySelector('[id^="QuickViewInfo-"]');
        if (!this.modalContent) return;

        this.onVariantChange = this.onVariantChange.bind(this);
        this.updateStickyColumns = this.updateStickyColumns.bind(this);
        this.preventScrollBody();
        this.modalContent.addEventListener(
          "focusin",
          this.revealFocusedOption.bind(this)
        );
      }

      connectedCallback() {
        super.connectedCallback();
        if (this.modalContent) {
          document.addEventListener("variant:change", this.onVariantChange);
        }
      }

      disconnectedCallback() {
        // ModalDialog moves the element to <body>, which disconnects it for a moment
        if (this.isConnected) return;
        document.removeEventListener("variant:change", this.onVariantChange);
        this.destroyGallery();
      }

      hide(preventFocus = false) {
        // Focus goes back to the quick view button; the card title link takes it only when the button is gone
        if (this.openedBy && !this.isFocusableTarget(this.openedBy)) {
          this.openedBy =
            this.openedBy
              .closest(".product-card")
              ?.querySelector(".product-card__name > a") || this.openedBy;
        }
        if (preventFocus) this.openedBy = null;

        super.hide();
        document.body.classList.remove("overflow-hidden-drawer");

        // transitionend bubbles from every child, so only the panel's own transform may wipe the content;
        // the timer covers a transition that never runs
        let cleaned = false;
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          this.removeEventListener("transitionend", onPanelHidden);
          clearTimeout(fallbackTimer);
          if (this.hasAttribute("open")) return;
          // Destroy the Swiper and drop the listeners before wiping their DOM, else each open/close orphans them
          this.destroyGallery();
          this.panel
            ?.querySelectorAll(":scope > .product__media-badge")
            .forEach((badge) => badge.remove());
          this.modalContent.innerHTML = "";
        };
        const onPanelHidden = (event) => {
          if (
            event.target === this.panel &&
            event.propertyName === "transform"
          ) {
            cleanup();
          }
        };
        const fallbackTimer = setTimeout(cleanup, 1200);
        this.addEventListener("transitionend", onPanelHidden);

        document.body.dispatchEvent(new CustomEvent("quick-view-closed"));

        // styles for forced disable body scroll on iOS
        if (typeof window.unlockScrollBodyOnIos === "function") {
          window.unlockScrollBodyOnIos(this.openScrollY);
        }
      }

      show(opener) {
        if (!opener || !opener?.dataset?.productUrl) return;

        opener.setAttribute("aria-disabled", true);
        opener.classList.add("loading");
        const btnSpinner = opener.querySelector(".button-loader");
        if (btnSpinner) btnSpinner.classList.remove("hidden");

        fetch(opener.dataset.productUrl)
          .then((response) => response.text())
          .then((responseText) => {
            const responseHTML = new DOMParser().parseFromString(
              responseText,
              "text/html"
            );
            this.productElement = responseHTML.querySelector(
              '[id^="MainProduct-"]'
            );
            if (!this.productElement) return;

            this.prepareProductHTML();
            this.setModalHTML();
            this.initGallery();
            this.initShopifyElements();
            if (this.scroller) this.scroller.scrollTop = 0;
            if (this.panel) this.panel.scrollTop = 0;
            super.show(opener);
            document.body.classList.add("overflow-hidden-drawer");

            // styles for forced disable body scroll on iOS
            if (typeof window.lockScrollBodyOnIos === "function") {
              this.openScrollY = window.scrollY;
              window.lockScrollBodyOnIos(this.openScrollY);
            }
          })
          .finally(() => {
            opener.removeAttribute("aria-disabled");
            opener.classList.remove("loading");
            if (btnSpinner) btnSpinner.classList.add("hidden");
          });
      }

      prepareProductHTML() {
        this.sectionId = this.productElement.dataset.section;
        this.applyColorScheme();
        this.preventDuplicatedIDs();
        this.removeDOMElements(this.productElement);
      }

      // The panel paints in the colour scheme of the Main product section it is built from
      applyColorScheme() {
        if (!this.panel) return;
        [...this.panel.classList]
          .filter((cssClass) => cssClass.startsWith("color-"))
          .forEach((cssClass) => this.panel.classList.remove(cssClass));
        const schemeClass = [...this.productElement.classList].find(
          (cssClass) => cssClass.startsWith("color-")
        );
        if (schemeClass) this.panel.classList.add(schemeClass);
      }

      removeDOMElements(mainProductElement) {
        const selectors = [
          // Remove blocks from _product-blocks-under-gallery.liquid:
          ".product__gallery-blocks",
          // Remove blocks without specified data-attribute:
          ".product__info-container > :not([data-show-inside-quick-view='true'])",
          // Blocks the quick view never shows, whatever the product page renders:
          ".product__description",
          ".product-features",
          ".product-accordion",
          // The gallery controls: the modal forces its own media layout
          ".product__media-sublist-wrapper",
          ".product__media .slider-navigation",
          // Remove other blocks and elements:
          ".linked-products",
          ".product-popup",
          ".product-sticky-add-bar",
          ".pickup-availability",
          ".back-in-stock-alert",
          ".back-in-stock-alert-drawer",
          "[data-back-in-stock-alert-script]",
          ".product-form__checkout",
          "product-modal",
          ".product__media-toggle",
          ".product__media-mobile-icon",
          ".custom-liquid",
          ".complementary-products",
        ];
        const removingElements = mainProductElement.querySelectorAll(
          selectors.join(", ")
        );
        removingElements.forEach((el) => el.remove());

        const onlyOneBlockSelectors = [
          ".product-parameters",
          ".product__vendor",
          ".product__price",
          ".product__title",
          ".product__inventory",
          ".product__buy-buttons",
        ];

        onlyOneBlockSelectors.forEach((selector) => {
          const items = mainProductElement.querySelectorAll(selector);
          if (items.length > 1) {
            items.forEach((el, index) => {
              if (index > 0) el.remove();
            });
          }
        });
      }

      preventDuplicatedIDs() {
        const sectionId = this.sectionId;

        this.productElement.innerHTML =
          this.productElement.innerHTML.replaceAll(
            sectionId,
            `quickview-${sectionId}`
          );

        this.productElement
          .querySelectorAll("variant-picker")
          .forEach((variantPicker) => {
            variantPicker.dataset.originalSection = sectionId;
          });
      }

      setModalHTML() {
        this.modalContent.innerHTML = this.productElement.innerHTML;

        this.reinjectScriptTags();
        this.createFullDetailsButton();
        this.preventVariantURLSwitching();
      }

      reinjectScriptTags() {
        // Reinjects the script tags to allow execution. By default, scripts are disabled when using element.innerHTML.
        this.modalContent.querySelectorAll("script").forEach((oldScriptTag) => {
          const newScriptTag = document.createElement("script");
          Array.from(oldScriptTag.attributes).forEach((attribute) => {
            newScriptTag.setAttribute(attribute.name, attribute.value);
          });
          newScriptTag.appendChild(
            document.createTextNode(oldScriptTag.innerHTML)
          );
          oldScriptTag.parentNode.replaceChild(newScriptTag, oldScriptTag);
        });
      }

      // The link closes the details column, so it goes to the end of the container, not into Buy buttons
      createFullDetailsButton() {
        const infoContainer = this.modalContent.querySelector(
          ".product__info-container"
        );
        const fullDetailsBtnTemplate = this.querySelector(
          "[data-full-details-button]"
        );
        if (!infoContainer || !fullDetailsBtnTemplate) return;

        infoContainer.appendChild(
          fullDetailsBtnTemplate.content.cloneNode(true)
        );
      }

      preventScrollBody() {
        // iOS Safari scrolls the page behind the fixed modal when a clipped
        // option radio receives focus (body overflow lock is ignored there).
        // Delegated focusin survives variant-change re-renders of the options;
        // called once from the constructor.
        this.modalContent.addEventListener("focusin", (event) => {
          if (
            !event.target.matches(
              '.product-form__controls-group input[type="radio"]'
            )
          ) {
            return;
          }
          const scrollTop =
            document.body.scrollTop || document.documentElement.scrollTop;
          setTimeout(() => {
            window.scrollTo(0, scrollTop);
          }, 0);
        });
      }

      // An option radio is clipped to 1px at the top of its pill, so the browser stops scrolling once that pixel
      // shows and leaves the pill with its focus ring cut by the modal edge; scroll the whole label in instead
      revealFocusedOption(event) {
        const scrollBox = this.getScrollBox();
        if (
          !scrollBox ||
          !event.target.matches(".product-form__controls-group input")
        ) {
          return;
        }
        const sibling = event.target.nextElementSibling;
        const label =
          event.target.labels?.[0] ||
          (sibling?.tagName === "LABEL" ? sibling : null);
        if (!label) return;

        const offset = 8;
        const scrollerRect = scrollBox.getBoundingClientRect();
        const labelRect = label.getBoundingClientRect();
        if (labelRect.bottom + offset > scrollerRect.bottom) {
          scrollBox.scrollTop +=
            labelRect.bottom + offset - scrollerRect.bottom;
        } else if (labelRect.top - offset < scrollerRect.top) {
          scrollBox.scrollTop -= scrollerRect.top - labelRect.top + offset;
        }
      }

      // The drawer scrolls as a whole, so the close button and the badge leave with the content
      getScrollBox() {
        return this.galleryQuery?.matches ? this.panel : this.scroller;
      }

      onVariantChange(event) {
        const { variant, previousVariant, formElement } = event.detail || {};
        if (!this.hasAttribute("open") || !variant) return;
        if (!formElement || !this.modalContent.contains(formElement)) return;

        this.updateFullDetailsLink(formElement, variant);

        // The stacked column moves the variant media to its top, which is off screen once the modal has been
        // scrolled. Only while the gallery scrolls under the pinned details: later the details move with the
        // scroll and would carry the focused option away. The slider brings the media in by itself.
        const mediaChanged =
          variant.featured_media?.id !== previousVariant?.featured_media?.id;
        if (
          mediaChanged &&
          variant.featured_media &&
          !this.galleryQuery?.matches &&
          this.scroller?.scrollTop > 0 &&
          this.scroller.scrollTop <= (this.galleryScrollEnd || 0)
        ) {
          this.scroller.scrollTo({ top: 0, behavior: "smooth" });
        }
      }

      // Full details opens the variant picked in the modal, and the linked product once a combined
      // listing swatch switched to it
      updateFullDetailsLink(variantPicker, variant) {
        const link = this.modalContent.querySelector(
          ".quick-view-modal__full-details a"
        );
        const productUrl =
          variantPicker.connectedProductURL || variantPicker.dataset.url;
        if (!link || !productUrl) return;

        link.href = `${productUrl}?variant=${variant.id}`;
      }

      preventVariantURLSwitching() {
        const variantPickerEl =
          this.modalContent.querySelectorAll("variant-picker");

        variantPickerEl.forEach((el) => {
          el.setAttribute("data-update-url", "false");
        });
      }

      // Normalizes the cloned gallery markup: the page gallery type and slider classes are dropped so
      // the modal layout can take over
      prepareGallery() {
        const mediaEl = this.modalContent.querySelector(".product__media");
        if (!mediaEl) return;

        const keepClasses = ["product__media", "product__media--no-media"];
        mediaEl.className = [...mediaEl.classList]
          .filter((cssClass) => keepClasses.includes(cssClass))
          .join(" ");
        mediaEl.removeAttribute("data-desktop-type");
        mediaEl.removeAttribute("data-mobile-type");

        const listEl = mediaEl.querySelector(".product__media-list");
        if (!listEl) return;

        // variant-picker moves the variant media to the front of a grid list, which is the top of the
        // stacked column; it reaches the slider through .js-media-list, set only while the slider runs
        // (the product page pre-init rules key on that class)
        listEl.className = "product__media-list";
        listEl.dataset.desktopType = "grid";
        listEl.removeAttribute("data-mobile-type");

        const wrapperEl = listEl.querySelector(
          ".product__media-list-container"
        );
        if (wrapperEl) wrapperEl.className = "product__media-list-container";

        listEl
          .querySelectorAll(".product__media-item")
          .forEach((item) => item.classList.remove("swiper-slide"));
      }

      // The badge sits on the panel corner, outside the scrolling box that would clip it
      placeBadge() {
        if (!this.panel) return;

        this.panel
          .querySelectorAll(":scope > .product__media-badge")
          .forEach((badge) => badge.remove());

        const badge = this.modalContent.querySelector(".product__media-badge");
        if (!badge) return;

        // a gallery re-rendered by the variant picker carries the product page id
        badge.dataset.id = `MediaBadge-quickview-${this.sectionId}`;
        this.panel.appendChild(badge);
      }

      initGallery() {
        this.destroyGallery();
        this.prepareGallery();
        this.placeBadge();

        this.galleryQuery = window.matchMedia(
          `(max-width: ${QUICK_VIEW_GALLERY_BREAKPOINT - 0.02}px)`
        );
        this.onGalleryQueryChange = () => this.syncGallery();
        this.galleryQuery.addEventListener("change", this.onGalleryQueryChange);

        this.outerEl = this.modalContent.querySelector(".product__outer");
        this.galleryEl = this.modalContent.querySelector(
          ".product__gallery-container"
        );
        this.infoEl = this.modalContent.querySelector(
          ".product__info-container"
        );
        if ("ResizeObserver" in window && this.scroller) {
          this.resizeObserver = new ResizeObserver(this.updateStickyColumns);
          this.resizeObserver.observe(this.scroller);
          if (this.galleryEl) this.resizeObserver.observe(this.galleryEl);
          if (this.infoEl) this.resizeObserver.observe(this.infoEl);
        }

        this.syncGallery();
      }

      // Called by variant-picker (global.js) after it re-renders the gallery
      initSlider() {
        this.initGallery();
      }

      syncGallery() {
        if (this.galleryQuery?.matches) {
          this.initGallerySlider();
        } else {
          this.destroyGallerySlider();
        }
        this.updateStickyColumns();
      }

      // The details stick to the top while the gallery scrolls; a gallery taller than the modal then sticks by its
      // bottom edge while the details scroll to their end, on a row tall enough for both runs one after the other.
      // A gallery that fits the modal (one image) stays put and only the details scroll.
      updateStickyColumns() {
        if (
          !this.outerEl ||
          !this.galleryEl ||
          !this.infoEl ||
          !this.scroller
        ) {
          return;
        }

        if (this.galleryQuery?.matches) {
          this.outerEl.style.removeProperty("--quick-view-row-min-height");
          this.galleryEl.style.removeProperty("--quick-view-gallery-top");
          this.galleryScrollEnd = 0;
          return;
        }

        const scrollerStyle = getComputedStyle(this.scroller);
        const viewport =
          this.scroller.clientHeight -
          (parseFloat(scrollerStyle.paddingTop) || 0) -
          (parseFloat(scrollerStyle.paddingBottom) || 0);
        const galleryHeight = this.galleryEl.offsetHeight;
        const infoHeight = this.infoEl.offsetHeight;
        const galleryOverflow = Math.max(0, galleryHeight - viewport);
        const infoOverflow = Math.max(0, infoHeight - viewport);
        const rowHeight = Math.max(
          galleryHeight,
          infoHeight,
          galleryHeight + infoOverflow
        );

        this.galleryScrollEnd = galleryOverflow;
        this.galleryEl.style.setProperty(
          "--quick-view-gallery-top",
          `${-galleryOverflow}px`
        );
        this.outerEl.style.setProperty(
          "--quick-view-row-min-height",
          `${rowHeight}px`
        );
      }

      initGallerySlider() {
        if (this._gallerySwiper || typeof Swiper === "undefined") return;

        const sliderEl = this.modalContent.querySelector(
          ".product__media-list"
        );
        if (!sliderEl) return;

        const wrapperEl = sliderEl.querySelector(
          ".product__media-list-container"
        );
        const slides = sliderEl.querySelectorAll(".product__media-item");
        if (!wrapperEl || slides.length < 2) return;

        sliderEl.classList.add("swiper", "js-media-list");
        wrapperEl.classList.add("swiper-wrapper");
        slides.forEach((slide) => slide.classList.add("swiper-slide"));

        // Loop is the merchant's product page choice; centred slides need a spare slide on either side
        // to loop without an empty peek. A long gallery drops the transition to keep the DOM light.
        const slideCount = slides.length;
        const isLoop =
          sliderEl.dataset.loop === "true" &&
          slideCount > 3 &&
          slideCount <= 32;

        this._gallerySwiper = new Swiper(sliderEl, {
          slidesPerView: "auto",
          spaceBetween: 8,
          centeredSlides: true,
          loop: isLoop,
          direction: "horizontal",
          speed: slideCount > 32 ? 0 : 800,
          allowTouchMove: true,
          watchSlidesProgress: true,
          a11y: {
            scrollOnFocus: false,
          },
          mousewheel: {
            forceToAxis: true,
          },
          on: {
            slideChange: function () {
              window.pauseAllMedia?.(sliderEl);
            },
          },
        });
      }

      destroyGallerySlider() {
        if (!this._gallerySwiper) return;

        this._gallerySwiper.destroy(true, true);
        this._gallerySwiper = null;

        const sliderEl = this.modalContent.querySelector(
          ".product__media-list"
        );
        if (!sliderEl) return;

        sliderEl.classList.remove("swiper", "js-media-list");
        sliderEl
          .querySelector(".product__media-list-container")
          ?.classList.remove("swiper-wrapper");
        sliderEl.querySelectorAll(".product__media-item").forEach((slide) => {
          slide.classList.remove("swiper-slide");
          slide.removeAttribute("style");
        });
      }

      destroyGallery() {
        this.destroyGallerySlider();

        if (this.galleryQuery && this.onGalleryQueryChange) {
          this.galleryQuery.removeEventListener(
            "change",
            this.onGalleryQueryChange
          );
        }
        this.galleryQuery = null;
        this.onGalleryQueryChange = null;

        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.outerEl = null;
        this.galleryEl = null;
        this.infoEl = null;
        this.galleryScrollEnd = 0;
      }

      initShopifyElements() {
        if (window.Shopify && Shopify.PaymentButton) {
          Shopify.PaymentButton.init();
        }

        if (window.ProductModel) {
          window.ProductModel.loadShopifyXR();
        }
      }

      isFocusableTarget(element) {
        return (
          element.isConnected &&
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility !== "hidden"
        );
      }
    }
  );
}
