if (typeof window.initProductMediaGallery !== "function") {
  window.initProductMediaGallery = function initProductMediaGallery(section) {
    const allowedSections = ["product-section", "featured-product-section"];

    if (
      !section ||
      !allowedSections.some((cls) => section.classList.contains(cls))
    ) {
      return;
    }

    // Teardown registry keyed on the section root so re-init and unload can
    // destroy every Swiper / observer / listener created for that section.
    const registerCleanup = (root, fn) => {
      (root._mediaGalleryCleanup = root._mediaGalleryCleanup || []).push(fn);
    };

    const teardown = (root) => {
      if (!root || !root._mediaGalleryCleanup) return;
      root._mediaGalleryCleanup.forEach((fn) => fn());
      root._mediaGalleryCleanup = [];
    };

    const isSliderType = (type) =>
      type === "slider" || type === "slider_previews";

    // The thumbnail buttons page the main slider from the keyboard; a pointer tap is also
    // handled by Swiper's thumbs module, and sliding to the same index twice is harmless.
    const bindThumbButtons = (section, sliderEl, thumbsEl) => {
      if (!thumbsEl) return;

      const onThumbClick = (event) => {
        const button = event.target.closest(".product__media-thumb");
        if (!button || !sliderEl.swiper) return;
        const slides = Array.from(
          thumbsEl.querySelectorAll(".product__media-subitem")
        );
        const index = slides.indexOf(button.closest(".product__media-subitem"));
        if (index === -1) return;
        if (sliderEl.swiper.params.loop) {
          sliderEl.swiper.slideToLoop(index);
        } else {
          sliderEl.swiper.slideTo(index);
        }
      };

      thumbsEl.addEventListener("click", onThumbClick);
      registerCleanup(section, () =>
        thumbsEl.removeEventListener("click", onThumbClick)
      );
    };

    // a11y.scrollOnFocus stays off (it jumps to the first slide when focus returns from the zoom
    // modal), so a focused off-screen slide is brought in here: undo the browser's native scroll
    // of the clipped box, then let Swiper slide to it so arrows, thumbs and pagination stay in step.
    const keepFocusedSlideInView = (section, sliderEl) => {
      const resetNativeScroll = () => {
        if (!sliderEl.swiper || sliderEl.swiper.destroyed) return;
        if (sliderEl.scrollLeft !== 0) sliderEl.scrollLeft = 0;
        if (sliderEl.scrollTop !== 0) sliderEl.scrollTop = 0;
      };

      const onFocusIn = (event) => {
        const swiper = sliderEl.swiper;
        if (!swiper || swiper.destroyed) return;
        const slide = event.target.closest(".swiper-slide");
        if (!slide || !swiper.slides.includes(slide)) return;

        resetNativeScroll();
        requestAnimationFrame(resetNativeScroll);

        const isFullyVisible =
          swiper.slides.indexOf(slide) === swiper.activeIndex ||
          slide.classList.contains(swiper.params.slideFullyVisibleClass);
        if (isFullyVisible) return;

        if (swiper.params.loop) {
          swiper.slideToLoop(Number(slide.dataset.swiperSlideIndex));
        } else {
          swiper.slideTo(swiper.slides.indexOf(slide));
        }
      };

      sliderEl.addEventListener("focusin", onFocusIn);
      sliderEl.addEventListener("scroll", resetNativeScroll);
      registerCleanup(section, () => {
        sliderEl.removeEventListener("focusin", onFocusIn);
        sliderEl.removeEventListener("scroll", resetNativeScroll);
      });
    };

    const markActiveThumb = (thumbsEl, index) => {
      if (!thumbsEl) return;
      thumbsEl
        .querySelectorAll(".product__media-subitem")
        .forEach((slide, slideIndex) => {
          const button = slide.querySelector(".product__media-thumb");
          if (!button) return;
          if (slideIndex === index) {
            button.setAttribute("aria-current", "true");
          } else {
            button.removeAttribute("aria-current");
          }
        });
    };

    const initMainSlider = (section) => {
      if (
        !section ||
        !allowedSections.some((cls) => section.classList.contains(cls))
      ) {
        return;
      }

      const sliderEl = section.querySelector(".js-media-list");
      if (!sliderEl) return;

      const desktopType = sliderEl.dataset?.desktopType || "grid";
      const mobileType = sliderEl.dataset?.mobileType || "slider";
      const hasDesktopZoom = sliderEl.dataset?.hasDesktopZoom === "true";
      const buttonPrev = sliderEl.querySelector(".slider-nav-button--prev");
      const buttonNext = sliderEl.querySelector(".slider-nav-button--next");
      const mediaBox = sliderEl.closest(".product__media");
      const thumbsSlider = mediaBox?.querySelector(".js-media-sublist");

      // Loop is the merchant's choice and works up to 32 slides: Swiper clones the slides it
      // loops, which gets heavy on some devices. Past 32 slides the transition is dropped too.
      const slideCount = sliderEl.querySelectorAll(".swiper-slide").length;
      const isLoop =
        sliderEl.dataset?.loop === "true" && slideCount > 1 && slideCount <= 32;
      const speed = slideCount > 32 ? 0 : 800;

      // Below 990 the quick view slider: centred slides with the neighbours peeking in by the page gutter
      // (their width is in the CSS); a centred loop needs a spare slide on either side, or one peek is empty.
      // From 990 one media per view.
      const initSwiper = () => {
        if (sliderEl.swiper) return;

        new Swiper(sliderEl, {
          slidesPerView: "auto",
          spaceBetween: 8,
          centeredSlides: true,
          autoHeight: false,
          loop: isLoop && slideCount > 3,
          direction: "horizontal",
          speed: speed,
          allowTouchMove: true,
          watchSlidesProgress: true,
          a11y: {
            scrollOnFocus: false,
          },
          mousewheel: {
            forceToAxis: true,
          },
          navigation: {
            nextEl: buttonNext,
            prevEl: buttonPrev,
            disabledClass: "swiper-button-disabled",
          },
          breakpoints: {
            990: {
              slidesPerView: 1,
              spaceBetween: 16,
              centeredSlides: false,
              loop: isLoop,
              allowTouchMove: !hasDesktopZoom,
            },
          },
          thumbs: {
            swiper: thumbsSlider?.swiper ? thumbsSlider.swiper : "",
            multipleActiveThumbs: false,
            slideThumbActiveClass: "swiper-slide-thumb-active",
          },
          on: {
            init: function () {
              markActiveThumb(
                thumbsSlider,
                this.params.loop ? this.realIndex : this.activeIndex
              );
            },
            slideChange: function () {
              window.pauseAllMedia(sliderEl);
              this.params.noSwiping = false;

              const activeIndex = this.params.loop
                ? this.realIndex
                : this.activeIndex;
              markActiveThumb(thumbsSlider, activeIndex);
              if (thumbsSlider?.swiper) {
                thumbsSlider.swiper.slideTo(activeIndex);
              }
            },
            slideChangeTransitionEnd: function () {
              const activeSlide = this.slides[this.activeIndex];
              const model3D = activeSlide?.querySelector("model-viewer");
              const posterBtn3D = activeSlide?.querySelector(
                ".shopify-model-viewer-ui__button--poster"
              );
              if (model3D && posterBtn3D) {
                posterBtn3D.removeAttribute("hidden");
              }
            },
            touchStart: function () {
              const model3D =
                this.slides[this.activeIndex]?.querySelector("model-viewer");
              if (model3D) {
                if (
                  !model3D.classList.contains(
                    "shopify-model-viewer-ui__disabled"
                  )
                ) {
                  this.params.noSwiping = true;
                  this.params.noSwipingClass = "swiper-slide";
                } else {
                  this.params.noSwiping = false;
                }
              }
            },
          },
        });
      };

      const destroySwiper = () => {
        if (!sliderEl.swiper) return;
        sliderEl.swiper.destroy(true, true);
        sliderEl
          .querySelectorAll(".swiper-wrapper, .swiper-slide")
          .forEach((el) => el.removeAttribute("style"));
      };

      const hasDesktopSwiper = isSliderType(desktopType);
      const hasMobileSwiper = isSliderType(mobileType);

      let desktopQuery = null;
      const onBreakpointChange = () => {
        const isDesktop = desktopQuery.matches;
        if (
          (isDesktop && hasDesktopSwiper) ||
          (!isDesktop && hasMobileSwiper)
        ) {
          initSwiper();
        } else {
          destroySwiper();
        }
      };

      if (hasDesktopSwiper && hasMobileSwiper) {
        initSwiper();
      } else {
        desktopQuery = window.matchMedia("(min-width: 990px)");
        onBreakpointChange();
        desktopQuery.addEventListener("change", onBreakpointChange);
      }

      bindThumbButtons(section, sliderEl, thumbsSlider);
      keepFocusedSlideInView(section, sliderEl);

      // The arrows follow the shared hover reveal of the card sliders (a disabled arrow stays while the
      // pointer is still in the slider after using them). A pointer click drops the focus at once, so
      // the arrows never stay on screen through :focus-within; a keyboard press (detail 0) keeps it.
      const navButtons = [buttonPrev, buttonNext].filter(Boolean);
      const onNavClick = (event) => {
        if (event.detail > 0) event.currentTarget.blur();
      };
      if (
        navButtons.length &&
        typeof initSectionSliderNavReveal === "function"
      ) {
        initSectionSliderNavReveal(sliderEl, buttonPrev, buttonNext, sliderEl);
      }
      navButtons.forEach((button) =>
        button.addEventListener("click", onNavClick)
      );

      registerCleanup(section, () => {
        desktopQuery?.removeEventListener("change", onBreakpointChange);
        navButtons.forEach((button) =>
          button.removeEventListener("click", onNavClick)
        );
        sliderEl._cardSliderNavTeardown?.();
        if (sliderEl.swiper) sliderEl.swiper.destroy(true, true);
      });
    };

    const initSubSlider = (section) => {
      if (
        !section ||
        !allowedSections.some((cls) => section.classList.contains(cls))
      ) {
        return;
      }

      const sliderEl = section.querySelector(".js-media-sublist");
      if (!sliderEl) return;

      const hasDesktopSwiper =
        sliderEl.dataset?.desktopType === "slider_previews";
      const hasMobileSwiper =
        sliderEl.dataset?.mobileType === "slider_previews";
      if (!hasDesktopSwiper && !hasMobileSwiper) return;

      const desktopDirection =
        sliderEl.dataset?.thumbsPosition === "bottom"
          ? "horizontal"
          : "vertical";
      const isRtlPage = document.documentElement.dir === "rtl";

      // Below 990 a horizontal row of three with the active thumbnail kept in the middle; from 990
      // the desktop column or row. The direction lives in the breakpoints, so Swiper itself switches
      // it on resize (a matchMedia listener would be undone by Swiper restoring its original params).
      const desktopParams = hasDesktopSwiper
        ? {
            direction: desktopDirection,
            slidesPerView: "auto",
            centeredSlides: false,
            centeredSlidesBounds: false,
            centerInsufficientSlides: false,
            allowTouchMove: !(isRtlPage && desktopDirection === "vertical"),
          }
        : {};

      new Swiper(sliderEl, {
        spaceBetween: 8,
        slidesPerView: 3,
        centeredSlides: true,
        centeredSlidesBounds: true,
        centerInsufficientSlides: true,
        loop: false,
        direction: "horizontal",
        allowTouchMove: true,
        watchSlidesProgress: true,
        watchOverflow: true,
        observer: true,
        observeParents: true,
        autoHeight: false,
        slideToClickedSlide: true,
        a11y: {
          scrollOnFocus: false,
        },
        mousewheel: {
          forceToAxis: true,
        },
        on: {
          touchEnd: function (swiper) {
            let range = 5;
            let diff = (swiper.touches.diff = swiper.isHorizontal()
              ? swiper.touches.currentX - swiper.touches.startX
              : swiper.touches.currentY - swiper.touches.startY);
            if (diff < range || diff > -range) swiper.allowClick = true;
          },
        },
        breakpoints: {
          990: desktopParams,
        },
      });

      keepFocusedSlideInView(section, sliderEl);

      registerCleanup(section, () => {
        if (sliderEl.swiper) sliderEl.swiper.destroy(true, true);
      });
    };

    const initZoomSlider = (section) => {
      if (
        !section ||
        !allowedSections.some((cls) => section.classList.contains(cls))
      ) {
        return;
      }

      const sectionBox =
        section.querySelector('[id^="MainProduct-"]') ||
        section.querySelector('[id^="FeaturedProduct-"]');
      const sectionId = sectionBox?.dataset?.section;
      const sliderEl = document.querySelector(
        `[data-section-id='${sectionId}'].js-popup-slider`
      );
      if (!sliderEl) return;

      const dialog = sliderEl.closest(".product-media-modal__dialog");
      const buttonPrev = sliderEl.querySelector(".slider-nav-button--prev");
      const buttonNext = sliderEl.querySelector(".slider-nav-button--next");
      const paginationEl = dialog?.querySelector(
        ".product-media-modal__pagination .slider-pagination"
      );

      const slideCount = sliderEl.querySelectorAll(".swiper-slide").length;
      const isLoop = slideCount > 1 && slideCount <= 32;

      const onMainSliderToggleClick = (event) => {
        if (!sliderEl.swiper) return;
        const zoomToggle = event.target.closest(".product__media-toggle");
        const mediaId = zoomToggle?.dataset?.mediaId;
        if (!mediaId) return;
        const slide = sliderEl.swiper.slides.find((item) =>
          item.querySelector(`[data-media-id="${mediaId}"]`)
        );
        if (!slide) return;
        if (isLoop) {
          sliderEl.swiper.slideToLoop(
            Number(slide.dataset.swiperSlideIndex),
            0
          );
        } else {
          sliderEl.swiper.slideTo(sliderEl.swiper.slides.indexOf(slide), 0);
        }
        sliderEl.swiper.update();
      };

      new Swiper(sliderEl, {
        slidesPerView: 1,
        speed: 800,
        loop: isLoop,
        zoom: {
          maxRatio: 2,
        },
        a11y: {
          scrollOnFocus: false,
        },
        mousewheel: {
          forceToAxis: true,
        },
        navigation: {
          nextEl: buttonNext,
          prevEl: buttonPrev,
          disabledClass: "swiper-button-disabled",
        },
        pagination: paginationEl
          ? {
              el: paginationEl,
              clickable: true,
              bulletClass: "swiper-pagination-bullet focus-inset",
            }
          : false,
        on: {
          afterInit: function () {
            section
              .querySelectorAll(".product__media-list .product__media-toggle")
              .forEach((elem) => {
                elem.addEventListener("click", onMainSliderToggleClick);
              });
          },
          slideChange: function () {
            window.pauseAllMedia(sliderEl);
            this.params.noSwiping = false;
            sliderEl.classList.remove("zoom");
          },
          touchMove: function () {
            sliderEl.classList.remove("zoom");
          },
          slideChangeTransitionEnd: function () {
            const activeSlide = this.slides[this.activeIndex];
            const model3D = activeSlide?.querySelector("model-viewer");
            const posterBtn3D = activeSlide?.querySelector(
              ".shopify-model-viewer-ui__button--poster"
            );
            if (model3D && posterBtn3D) {
              posterBtn3D.removeAttribute("hidden");
            }
          },
          touchStart: function () {
            const model3D =
              this.slides[this.activeIndex]?.querySelector("model-viewer");
            if (model3D) {
              if (
                !model3D.classList.contains("shopify-model-viewer-ui__disabled")
              ) {
                this.params.noSwiping = true;
                this.params.noSwipingClass = "swiper-slide";
              } else {
                this.params.noSwiping = false;
              }
            }
          },
        },
      });

      registerCleanup(section, () => {
        section
          .querySelectorAll(".product__media-list .product__media-toggle")
          .forEach((elem) => {
            elem.removeEventListener("click", onMainSliderToggleClick);
          });
        if (sliderEl.swiper) sliderEl.swiper.destroy(true, true);
      });
    };

    const reinit = (section) => {
      if (
        !section ||
        !allowedSections.some((cls) => section.classList.contains(cls))
      ) {
        return;
      }
      teardown(section);
      initSubSlider(section);
      initMainSlider(section);
      initZoomSlider(section);
    };

    reinit(section);

    if (!window.__themeProductMediaGalleryEvents) {
      window.__themeProductMediaGalleryEvents = true;

      document.addEventListener("shopify:section:load", (event) => {
        reinit(event.target);
      });

      document.addEventListener("shopify:section:unload", (event) => {
        teardown(event.target);

        // ModalDialog moved the zoom modal to <body>: a theme editor re-render would leave it
        // behind next to the new one with the same id
        const sectionId = event.detail?.sectionId;
        if (!sectionId) return;
        document
          .querySelectorAll(`product-modal#ProductModal-${sectionId}`)
          .forEach((modal) => {
            if (!event.target.contains(modal)) modal.remove();
          });
      });
    }
  };
}

if (typeof window.initProductPageElements !== "function") {
  window.initProductPageElements = function initProductPageElements(section) {
    const allowedSections = ["product-section", "featured-product-section"];

    if (
      !section ||
      !allowedSections.some((cls) => section.classList.contains(cls))
    ) {
      return;
    }

    // Teardown registry keyed on the section root so re-init and unload can
    // disconnect the sticky-bar observer created for that section.
    const registerCleanup = (root, fn) => {
      (root._pageElementsCleanup = root._pageElementsCleanup || []).push(fn);
    };

    const teardown = (root) => {
      if (!root || !root._pageElementsCleanup) return;
      root._pageElementsCleanup.forEach((fn) => fn());
      root._pageElementsCleanup = [];
    };

    const initProductAccordion = (section) => {
      if (
        !section ||
        !allowedSections.some((cls) => section.classList.contains(cls))
      ) {
        return;
      }

      section.querySelectorAll(".product-accordion").forEach((details) => {
        const summary = details.querySelector(".product-accordion__toggle");
        const content = details.querySelector(".product-accordion__content");
        let isAnimating = false;

        if (!summary || !content) return;

        summary.addEventListener("click", (event) => {
          if (isAnimating) return;

          event.preventDefault();

          isAnimating = true;

          if (!details.hasAttribute("data-open")) {
            const contentHeight = content.scrollHeight;
            content.style.setProperty(
              "--product-accordion-max-height",
              `${contentHeight}px`
            );

            details.setAttribute("data-open", "true");
            summary.setAttribute("aria-expanded", "true");

            content.addEventListener(
              "transitionend",
              () => {
                isAnimating = false;
                // an open row follows its content (a resize, a late font) instead of keeping the measured height
                if (details.hasAttribute("data-open")) {
                  content.style.setProperty(
                    "--product-accordion-max-height",
                    "none"
                  );
                }
              },
              { once: true }
            );
          } else {
            // max-height cannot animate from the 100% fallback a row rendered open starts with, nor from
            // a height measured before its content changed, so the current height is set without a transition
            content.style.transition = "none";
            content.style.setProperty(
              "--product-accordion-max-height",
              `${content.scrollHeight}px`
            );
            void content.offsetHeight;
            content.style.removeProperty("transition");

            details.removeAttribute("data-open");
            summary.setAttribute("aria-expanded", "false");

            content.addEventListener(
              "transitionend",
              () => {
                isAnimating = false;
              },
              { once: true }
            );
          }
        });
      });
    };

    // The bar shows once the main Add to cart button has gone up under the header (the details column may
    // pin it there while the rest of the column is still on screen) and hides by the footer. Elements are
    // looked up on every check: the theme editor re-renders a single block (the bar, the buy buttons)
    // without a section load, and a cached node would then be a detached copy.
    const initStickyAddBar = (section) => {
      if (!section || !section.classList.contains("product-section")) {
        return;
      }

      const getStickyBar = () =>
        section.querySelector(".product-sticky-add-bar");
      if (!getStickyBar()) return;

      const update = () => {
        const stickyBar = getStickyBar();
        if (!stickyBar) return;
        const buyButtons = section.querySelector(
          ".product__buy-buttons > product-form"
        );
        const footer =
          document.querySelector(
            ".shopify-section-group-footer-group .footer__bottom"
          ) ||
          document.querySelector(
            ".shopify-section-group-footer-group .footer__top"
          );
        const header = document.querySelector(".header-wrapper");
        const headerBottom = Math.max(
          0,
          header ? header.getBoundingClientRect().bottom : 0
        );

        const isBuyButtonsGone = buyButtons
          ? buyButtons.getBoundingClientRect().bottom <= headerBottom
          : false;
        const isFooterVisible = footer
          ? footer.getBoundingClientRect().top < window.innerHeight
          : false;

        stickyBar.classList.toggle(
          "active",
          isBuyButtonsGone && !isFooterVisible
        );
      };

      let frame = 0;
      const scheduleUpdate = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(update);
      };

      window.addEventListener("scroll", scheduleUpdate, { passive: true });
      window.addEventListener("resize", scheduleUpdate);
      update();

      // theme editor only: a block re-render swaps the bar, so the new one takes the current state at once
      let mutationObserver = null;
      if (window.Shopify?.designMode) {
        mutationObserver = new MutationObserver(scheduleUpdate);
        mutationObserver.observe(section, { childList: true, subtree: true });
      }

      registerCleanup(section, () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("scroll", scheduleUpdate);
        window.removeEventListener("resize", scheduleUpdate);
        mutationObserver?.disconnect();
        getStickyBar()?.classList.remove("active");
      });
    };

    // A sticky column taller than the screen would hide part of itself (buy buttons, a focused
    // control) until the row ends. Such a column scrolls with the page and pins by whichever edge
    // it reaches: its bottom on the way down, its top on the way up.
    const initStickyColumns = (section) => {
      if (
        !section ||
        !allowedSections.some((cls) => section.classList.contains(cls))
      ) {
        return;
      }

      const columns = Array.from(
        section.querySelectorAll(
          ".product__info-container, .product__gallery-container"
        )
      );
      if (!columns.length) return;

      const desktopQuery = window.matchMedia("(min-width: 990px)");
      const stickyBar = section.querySelector(".product-sticky-add-bar");
      const states = new Map();
      let lastScrollY = window.scrollY;

      const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

      const measure = () => {
        // the pinned bottom stays clear of the sticky add to cart bar
        const bottomGap = 24 + (stickyBar ? stickyBar.offsetHeight : 0);
        lastScrollY = window.scrollY;

        columns.forEach((column) => {
          const previous = states.get(column);
          column.style.removeProperty("--sticky-column-top");
          states.delete(column);
          if (!desktopQuery.matches) return;

          const maxTop = parseFloat(window.getComputedStyle(column).top) || 0;
          const minTop = window.innerHeight - column.offsetHeight - bottomGap;
          if (minTop >= maxTop) return;

          const top = clamp(previous ? previous.top : maxTop, minTop, maxTop);
          states.set(column, { minTop, maxTop, top });
          column.style.setProperty("--sticky-column-top", `${top}px`);
        });
      };

      const onScroll = () => {
        const delta = window.scrollY - lastScrollY;
        lastScrollY = window.scrollY;
        if (!delta) return;

        states.forEach((state, column) => {
          const top = clamp(state.top - delta, state.minTop, state.maxTop);
          if (top === state.top) return;
          state.top = top;
          column.style.setProperty("--sticky-column-top", `${top}px`);
        });
      };

      const resizeObserver = new ResizeObserver(measure);
      columns.forEach((column) => resizeObserver.observe(column));
      window.addEventListener("resize", measure);
      window.addEventListener("scroll", onScroll, { passive: true });
      desktopQuery.addEventListener("change", measure);

      // A sticky column is a stacking context, so a theme modal inside it (size guide, popup) cannot rise
      // over the sticky header. While one is open the column is held where it is as position: relative,
      // which is no stacking context: the modal and its overlay then cover the header and the column
      // stays under the overlay. It is released once the modal has faded out.
      const releaseTimers = new Map();
      const getLeaveDelay = (modal) => {
        const value = window
          .getComputedStyle(modal)
          .getPropertyValue("--theme-modal-leave")
          .trim();
        const time = parseFloat(value);
        if (Number.isNaN(time)) return 600;
        return value.endsWith("ms") ? time : time * 1000;
      };

      const freezeColumn = (column) => {
        clearTimeout(releaseTimers.get(column));
        releaseTimers.delete(column);
        if (column.classList.contains("is-modal-frozen")) return;
        const stickyTop = column.getBoundingClientRect().top;
        column.style.setProperty("--modal-frozen-top", "0px");
        column.classList.add("is-modal-frozen");
        const flowTop = column.getBoundingClientRect().top;
        column.style.setProperty(
          "--modal-frozen-top",
          `${stickyTop - flowTop}px`
        );
      };

      const releaseColumn = (column) => {
        releaseTimers.delete(column);
        if (column.querySelector(".theme-modal[open]")) return;
        column.classList.remove("is-modal-frozen");
        column.style.removeProperty("--modal-frozen-top");
      };

      const onModalOpen = (event) => {
        const column = columns.find((item) => item.contains(event.target));
        if (column) freezeColumn(column);
      };

      const onModalClose = (event) => {
        const column = columns.find((item) => item.contains(event.target));
        if (!column || !column.classList.contains("is-modal-frozen")) return;
        clearTimeout(releaseTimers.get(column));
        releaseTimers.set(
          column,
          setTimeout(() => releaseColumn(column), getLeaveDelay(event.target))
        );
      };

      section.addEventListener("theme-modal:open", onModalOpen);
      section.addEventListener("theme-modal:close", onModalClose);

      registerCleanup(section, () => {
        resizeObserver.disconnect();
        window.removeEventListener("resize", measure);
        window.removeEventListener("scroll", onScroll);
        desktopQuery.removeEventListener("change", measure);
        section.removeEventListener("theme-modal:open", onModalOpen);
        section.removeEventListener("theme-modal:close", onModalClose);
        releaseTimers.forEach((timer) => clearTimeout(timer));
        releaseTimers.clear();
        columns.forEach((column) => {
          column.style.removeProperty("--sticky-column-top");
          column.style.removeProperty("--modal-frozen-top");
          column.classList.remove("is-modal-frozen");
        });
      });
    };

    teardown(section);
    initStickyAddBar(section);
    initStickyColumns(section);
    initProductAccordion(section);

    if (!window.__themeProductPageElementsEvents) {
      window.__themeProductPageElementsEvents = true;

      document.addEventListener("shopify:section:load", (event) => {
        teardown(event.target);
        initStickyAddBar(event.target);
        initStickyColumns(event.target);
        if (!window.Shopify.designMode) {
          initProductAccordion(event.target);
        }
      });

      document.addEventListener("shopify:section:unload", (event) => {
        teardown(event.target);
      });
    }
  };
}

window.initProductMediaGallery(document.currentScript.parentElement);
window.initProductPageElements(document.currentScript.parentElement);
