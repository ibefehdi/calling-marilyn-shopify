class CartRemoveButton extends HTMLElement {
  constructor() {
    super();

    this.addEventListener("click", (event) => {
      event.preventDefault();
      const cartItems =
        this.closest("cart-items") || this.closest("cart-drawer-items");
      cartItems.updateQuantity(this.dataset.index, 0);
    });
  }
}

if (!customElements.get("cart-remove-button")) {
  customElements.define("cart-remove-button", CartRemoveButton);
}

class CartItems extends HTMLElement {
  constructor() {
    super();

    this.cartUpdateUnsubscriber = undefined;

    this.lineItemStatusElement =
      document.getElementById("shopping-cart-line-item-status") ||
      document.getElementById("CartDrawer-LineItemStatus");

    if (document.querySelector(".cart-shipping-goal")) {
      this.initCartShippingGoal();
    }

    const debouncedOnChange = debounce((event) => {
      this.onChange(event);
    }, 300);

    this.addEventListener("change", debouncedOnChange.bind(this));
  }

  initCartShippingGoal() {
    document.querySelectorAll(".cart-shipping-goal").forEach((el) => {
      const progressEl = el.querySelector(".js-shipping-goal-progress");
      if (!progressEl) return;

      let progressPrev =
        getComputedStyle(progressEl)?.getPropertyValue("width");
      document.documentElement.style.setProperty(
        "--shipping-goal-progress-prev",
        progressPrev
      );

      const total = el.dataset.total;
      const minSpend = el.dataset.minSpend;
      const messageTemplate = el.dataset.messageTemplate;

      const minTotal = Math.round(minSpend * (Shopify.currency.rate || 1));
      let progress = (total / minTotal) * 100;
      if (progress > 100) progress = 100;

      const msgDefault = el.querySelector("[data-shipping-message-default]");
      const msgValueEl = el.querySelector("[data-shipping-message-value]");
      const msgSuccess = el.querySelector("[data-shipping-message-success]");

      if (minTotal > total) {
        let amount = minTotal - total;
        // formatMoney - func in global.js
        let message = messageTemplate.replace(
          "[amount]",
          `<bdi>${formatMoney(amount)}</bdi>`
        );
        if (msgDefault) msgDefault.classList.add("active");
        if (msgValueEl) msgValueEl.innerHTML = message;
        if (msgSuccess) msgSuccess.classList.remove("active");
      } else {
        if (msgDefault) msgDefault.classList.remove("active");
        if (msgSuccess) msgSuccess.classList.add("active");
      }

      progressEl.style.width = progress + "%";
    });
  }

  connectedCallback() {
    this.cartUpdateUnsubscriber = subscribe(
      PUB_SUB_EVENTS.cartUpdate,
      (event) => {
        if (event.source === "cart-items") {
          return;
        }
        this.onCartUpdate();
      }
    );
  }

  disconnectedCallback() {
    if (this.cartUpdateUnsubscriber) {
      this.cartUpdateUnsubscriber();
    }
  }

  onChange(event) {
    this.updateQuantity(
      event.target.dataset.index,
      event.target.value,
      document.activeElement.getAttribute("name")
    );
  }

  onCartUpdate() {
    fetch(`${routes.cart_url}?section_id=main-cart`)
      .then((response) => response.text())
      .then((responseText) => {
        const html = new DOMParser().parseFromString(responseText, "text/html");
        const sourceQty = html.querySelector("cart-items");
        this.innerHTML = sourceQty.innerHTML;
      })
      .catch((e) => {
        console.error(e);
      });
  }

  getSectionsToRender() {
    return [
      {
        id: "main-cart-items",
        section: document.getElementById("main-cart-items").dataset.id,
        selector: ".js-contents",
      },
      {
        id: "cart-icon-bubble",
        section: "cart-icon-bubble",
        selector: ".shopify-section",
      },
      {
        id: "cart-live-region-text",
        section: "cart-live-region-text",
        selector: ".shopify-section",
      },
      {
        id: "main-cart-header",
        section: document.getElementById("main-cart-header")?.dataset?.id,
        selector: ".js-contents-heading",
      },
      {
        id: "main-cart-footer",
        section: document.getElementById("main-cart-footer")?.dataset?.id,
        selector: ".js-contents-totals",
      },
      {
        id: "main-cart-shipping-goal",
        section:
          document.getElementById("main-cart-shipping-goal")?.dataset?.id ||
          null,
        selector: ".js-contents-shipping-goal",
      },
    ];
  }

  updateQuantity(line, quantity, name) {
    this.enableLoading(line);

    if (document.querySelector(".js-shipping-goal-progress")) {
      let progressPrev = getComputedStyle(
        document.querySelector(".js-shipping-goal-progress")
      ).getPropertyValue("width");
      document.documentElement.style.setProperty(
        "--shipping-goal-progress-prev",
        progressPrev
      );
    }

    const body = JSON.stringify({
      line,
      quantity,
      sections: this.getSectionsToRender().map((section) => section.section),
      sections_url: window.location.pathname,
    });

    fetch(`${routes.cart_change_url}`, { ...fetchConfig(), ...{ body } })
      .then((response) => {
        return response.text();
      })
      .then((state) => {
        const parsedState = JSON.parse(state);
        const quantityElement =
          document.getElementById(`Quantity-${line}`) ||
          document.getElementById(`Drawer-quantity-${line}`);
        // The drawer renders lines as .cart-item, the cart page as table rows.
        const lineCount = this.querySelectorAll(
          ".cart-item, .cart-table__row"
        ).length;

        // An error answer has "errors" or only a "description", and no cart
        if (parsedState.errors || !Array.isArray(parsedState.items)) {
          return this.onQuantityError(
            line,
            parsedState,
            quantityElement,
            lineCount,
            name
          );
        }

        // Shopify can still list a removed line with quantity 0, which the rendered lines leave out.
        // A removal never reports a quantity: the line number then belongs to the next line.
        const renderedItems = parsedState.items.filter(
          (item) => item.quantity > 0
        );
        const updatedValue = renderedItems[line - 1]
          ? renderedItems[line - 1].quantity
          : undefined;

        let message = "";
        if (
          Number(quantity) > 0 &&
          quantityElement &&
          lineCount === renderedItems.length &&
          updatedValue !== parseInt(quantityElement.value)
        ) {
          if (typeof updatedValue === "undefined") {
            message = window.cartStrings.error;
          } else {
            message = window.cartStrings.quantityError.replace(
              "[quantity]",
              updatedValue
            );
          }
        }

        this.renderCart(
          parsedState,
          parsedState.sections,
          line,
          lineCount,
          message,
          name
        );
        this.publishCartChange(parsedState, line);
      })
      .catch(() => {
        this.querySelectorAll(".loading-overlay").forEach((overlay) =>
          overlay.classList.add("hidden")
        );
        const errors =
          document.getElementById("cart-errors") ||
          document.getElementById("CartDrawer-CartErrors");
        if (errors) errors.textContent = window.cartStrings.error;
      })
      .finally(() => {
        if (document.querySelector(".cart-shipping-goal")) {
          this.initCartShippingGoal();
        }
        this.disableLoading(line);
      });
  }

  // Shopify may change the cart and still answer with an error: over the stock it sets the line to the
  // quantity left. So the lines, totals and cart count are rendered from the cart as it is now, and the
  // message shows under the line.
  onQuantityError(line, state, quantityElement, lineCount, name) {
    const message =
      (typeof state.errors === "string" && state.errors) ||
      state.description ||
      window.cartStrings.error;

    // [Start theme custom event] - Cart error event
    document.dispatchEvent(
      new CustomEvent("cart:error", {
        detail: {
          errors: state.errors || message,
          message,
        },
      })
    );
    // [End theme custom event] - Cart error event

    const previousQuantity = Number(quantityElement?.getAttribute("value"));
    // a hidden static block leaves its section id empty
    const sectionIds = [
      ...new Set(
        this.getSectionsToRender()
          .map((section) => section.section)
          .filter(Boolean)
      ),
    ].join(",");

    return Promise.all([
      fetch(`${routes.cart_url}.js`).then((response) => response.json()),
      fetch(`${routes.cart_url}?sections=${sectionIds}`).then((response) =>
        response.json()
      ),
    ])
      .then(([cart, sections]) => {
        if (!Array.isArray(cart?.items)) throw new Error("No cart state");

        // without the input the previous quantity is unknown: a change is assumed
        const hasChanged =
          !quantityElement ||
          cart.items.length !== lineCount ||
          cart.items[line - 1]?.quantity !== previousQuantity;

        this.renderCart(cart, sections, line, lineCount, message, name);
        if (hasChanged) this.publishCartChange(cart, line);
      })
      .catch(() => {
        if (quantityElement) {
          quantityElement.value = quantityElement.getAttribute("value");
        }
        this.updateLiveRegions(line, message);
      });
  }

  renderCart(cart, sections, line, lineCount, message, name) {
    const isEmpty = cart.item_count === 0;
    this.classList.toggle("is-empty", isEmpty);
    const cartDrawerWrapper = document.querySelector("cart-drawer");
    cartDrawerWrapper?.classList.toggle("is-empty", isEmpty);
    document
      .querySelector(".main-cart__wrapper")
      ?.classList.toggle("is-empty", isEmpty);

    // Looked up before the render: in the drawer it replaces this element's own wrapper.
    const parentCartDrawer = this.closest("cart-drawer");
    this.renderSections(sections);

    // Line ids are positional: once a line is gone, the message would show under another product, so it
    // goes to the cart errors. The cart page keeps those outside the re-rendered parts: cleared here.
    const hasSameLines =
      lineCount === cart.items.filter((item) => item.quantity > 0).length;
    this.updateLiveRegions(line, hasSameLines ? message : "");
    const cartErrors = parentCartDrawer
      ? parentCartDrawer.querySelector("#CartDrawer-CartErrors")
      : document.getElementById("cart-errors");
    if (cartErrors) cartErrors.textContent = hasSameLines ? "" : message;

    const lineItem =
      document.getElementById(`CartItem-${line}`) ||
      document.getElementById(`CartDrawer-Item-${line}`);
    if (lineItem && lineItem.querySelector(`[name="${name}"]`)) {
      cartDrawerWrapper
        ? trapFocus(
            cartDrawerWrapper,
            lineItem.querySelector(`[name="${name}"]`)
          )
        : lineItem.querySelector(`[name="${name}"]`).focus();
    } else if (isEmpty && cartDrawerWrapper) {
      trapFocus(
        cartDrawerWrapper,
        cartDrawerWrapper.querySelector(".cart-drawer__empty a") ||
          cartDrawerWrapper.querySelector(".cart-drawer__close")
      );
    } else if (document.querySelector(".cart-item") && cartDrawerWrapper) {
      trapFocus(cartDrawerWrapper, document.querySelector(".cart-item__name"));
    } else if (!cartDrawerWrapper) {
      this.focusAfterLineRemoval(line);
    }
  }

  publishCartChange(cart, line) {
    publish(PUB_SUB_EVENTS.cartUpdate, { source: "cart-items" });

    // [Start theme custom event] - Cart item change event
    document.dispatchEvent(
      new CustomEvent("line-item:change", {
        detail: {
          lineItem: cart.items[line - 1] || null,
          cart,
        },
      })
    );
    // [End theme custom event] - Cart item change event

    // [Start theme custom event] - Cart change event
    document.dispatchEvent(
      new CustomEvent("cart:change", {
        detail: {
          cart,
        },
      })
    );
    // [End theme custom event] - Cart change event
  }

  // Swaps in each re-rendered part; a part missing from the page or from the response (a hidden
  // static block, such as the subtotal) is skipped.
  renderSections(sections) {
    this.getSectionsToRender().forEach((section) => {
      const elementToReplace =
        document.getElementById(section.id)?.querySelector(section.selector) ||
        document.getElementById(section.id);
      const sectionInnerHTML = this.getSectionInnerHTML(
        sections?.[section.section],
        section.selector
      );
      if (!elementToReplace || sectionInnerHTML === null) return;

      elementToReplace.innerHTML = sectionInnerHTML;
    });
  }

  updateLiveRegions(line, message) {
    const lineItemError =
      document.getElementById(`Line-item-error-${line}`) ||
      document.getElementById(`CartDrawer-LineItemError-${line}`);
    const lineItemErrorText = lineItemError?.querySelector(
      ".cart-item__error-text"
    );
    if (lineItemErrorText) lineItemErrorText.innerHTML = message;

    this.lineItemStatusElement?.setAttribute("aria-hidden", true);

    const cartStatus =
      document.getElementById("cart-live-region-text") ||
      document.getElementById("CartDrawer-LiveRegionText");
    if (!cartStatus) return;
    cartStatus.setAttribute("aria-hidden", false);

    setTimeout(() => {
      cartStatus.setAttribute("aria-hidden", true);
    }, 1000);
  }

  // The removed line's control is gone: the row that took its place, else the previous row,
  // else the empty state (or the heading) keeps focus off <body>.
  focusAfterLineRemoval(line) {
    const row =
      this.querySelector(`#CartItem-${line}`) ||
      this.querySelector(`#CartItem-${line - 1}`);
    const rowControl = row?.querySelector("cart-remove-button button");
    if (rowControl) {
      rowControl.focus();
      return;
    }

    const emptyLink = document.querySelector(
      "#main-cart-header .main-cart__empty a"
    );
    if (emptyLink) {
      emptyLink.focus();
      return;
    }

    const heading = document.querySelector(
      "#main-cart-header .main-cart__title"
    );
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    }
  }

  getSectionInnerHTML(html, selector) {
    if (!html) return null;

    const source = new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector(selector);
    return source ? source.innerHTML : null;
  }

  enableLoading(line) {
    this.classList.add("cart-items-disabled");

    const cartLine =
      this.querySelector(`#CartItem-${line}`) ||
      this.querySelector(`#CartDrawer-Item-${line}`);
    if (cartLine) {
      cartLine.classList.add("disabled");
      const loadingElement = cartLine.querySelector(".loading-overlay");
      if (loadingElement) loadingElement.classList.remove("hidden");
    }

    const cartFooter =
      document.querySelector(".main-cart__footer") ||
      document.querySelector(".cart-drawer__footer");
    if (cartFooter) {
      const totalValue =
        cartFooter.querySelector(".main-cart__total-value") ||
        cartFooter.querySelector(".cart-totals__value");
      if (totalValue) totalValue.classList.add("disabled");
      const loadingElement = cartFooter.querySelector(".loading-overlay");
      if (loadingElement) loadingElement.classList.remove("hidden");
    }

    document.activeElement.blur();
    this.lineItemStatusElement.setAttribute("aria-hidden", false);
  }

  disableLoading(line) {
    this.classList.remove("cart-items-disabled");

    const cartLine =
      this.querySelector(`#CartItem-${line}`) ||
      this.querySelector(`#CartDrawer-Item-${line}`);
    if (cartLine) {
      cartLine.classList.remove("disabled");
      const loadingElement = cartLine.querySelector(".loading-overlay");
      if (loadingElement) loadingElement.classList.add("hidden");
    }

    const cartFooter =
      document.querySelector(".main-cart__footer") ||
      document.querySelector(".cart-drawer__footer");
    if (cartFooter) {
      const totalValue =
        cartFooter.querySelector(".main-cart__total-value") ||
        cartFooter.querySelector(".cart-totals__value");
      if (totalValue) totalValue.classList.remove("disabled");
      const loadingElement = cartFooter.querySelector(".loading-overlay");
      if (loadingElement) loadingElement.classList.add("hidden");
    }
  }
}

if (!customElements.get("cart-items")) {
  customElements.define("cart-items", CartItems);
}

class CartDrawer extends HTMLElement {
  constructor() {
    super();

    this.header = document.querySelector(".header-wrapper");
    if (this.header) this.header.preventHide = false;

    this.onOpenTransitionEnd = this.onOpenTransitionEnd.bind(this);

    this.setHeaderCartIconAccessibility();
    this.addEventListener("keyup", (event) => {
      if (event.key === "Escape" && this.hasAttribute("open")) this.close();
    });
  }

  // Queried live: the theme editor re-renders the header with new cart icons on every setting change, so the clicks
  // are delegated (below) and nothing is bound to a link that can be replaced
  get cartTriggers() {
    return document.querySelectorAll(".js-trigger-cart-drawer");
  }

  setHeaderCartIconAccessibility() {
    this.cartTriggers.forEach((cartLink) => {
      cartLink.setAttribute("role", "button");
      cartLink.setAttribute("aria-haspopup", "dialog");
      cartLink.setAttribute("aria-controls", this.id);
      cartLink.setAttribute(
        "aria-expanded",
        this.hasAttribute("open") ? "true" : "false"
      );
    });
  }

  toggleFromTrigger(cartLink) {
    if (!this.getAttribute("open")) {
      this.open(cartLink);
    } else {
      this.close();
    }
  }

  setTriggersExpanded(isExpanded) {
    this.cartTriggers.forEach((cartLink) => {
      cartLink.setAttribute("aria-expanded", isExpanded ? "true" : "false");
    });
  }

  open(triggeredBy) {
    const isOpen = this.hasAttribute("open");

    if (this.header) this.header.preventHide = true;
    // a re-render inside the open drawer keeps the opener that focus returns to
    if (triggeredBy && !isOpen) this.setActiveElement(triggeredBy);

    // An open drawer runs no transition: a listener added now would fire on an unrelated later one (a hover, the
    // closing) and pull focus to the dialog
    if (!isOpen) {
      this.setAttribute("open", true);
      this.setTriggersExpanded(true);
      // reduced motion opens it without a transition, so no transitionend comes
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => this.trapOpenFocus())
        );
      } else {
        this.addEventListener("transitionend", this.onOpenTransitionEnd);
      }
    }

    document.body.classList.add("overflow-hidden-drawer");
  }

  onOpenTransitionEnd(event) {
    if (
      event.target !== this &&
      !event.target.classList?.contains("cart-drawer__inner")
    ) {
      return;
    }

    this.removeEventListener("transitionend", this.onOpenTransitionEnd);
    this.trapOpenFocus();
  }

  trapOpenFocus() {
    if (!this.hasAttribute("open")) return;

    trapFocus(this, this.querySelector(".cart-drawer__inner"));
  }

  close() {
    this.removeAttribute("open");
    this.removeEventListener("transitionend", this.onOpenTransitionEnd);
    this.setTriggersExpanded(false);

    // the opener may be gone: a header re-rendered by the theme editor brings a new cart icon
    let activeElement = this.activeElement?.isConnected
      ? this.activeElement
      : null;
    const productCardLink = activeElement
      ?.closest("product-card")
      ?.querySelector(".product-card__media-link");
    if (productCardLink) activeElement = productCardLink;

    // opened without a usable trigger: focus must not stay in the hidden drawer
    if (!activeElement && this.contains(document.activeElement)) {
      activeElement =
        Array.from(this.cartTriggers).find(isElementRendered) || null;
    }

    removeTrapFocus(activeElement);

    const innerModals = this.querySelectorAll("cart-drawer-inner-modal");
    innerModals.forEach((innerModal) => {
      if (typeof innerModal.onClose === "function") {
        innerModal.onClose();
      }
    });

    document.body.classList.remove("overflow-hidden-drawer");

    if (this.header) this.header.preventHide = false;
  }

  renderContents(parsedState) {
    if (this.classList.contains("is-empty")) {
      this.classList.remove("is-empty");
    }
    this.getSectionsToRender().forEach((section) => {
      const elementToReplace =
        document.getElementById(section.id)?.querySelector(section.selector) ||
        document.getElementById(section.id);
      if (!elementToReplace) return;
      elementToReplace.innerHTML = this.getSectionInnerHTML(
        parsedState.sections[section.section],
        section.selector
      );
    });

    setTimeout(() => {
      if (this.hasAttribute("data-auto-open")) {
        this.open();
      }
    });
  }

  getSectionInnerHTML(html, selector = ".shopify-section") {
    return new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector(selector).innerHTML;
  }

  getSectionsToRender() {
    return [
      {
        id: "CartDrawer",
        section: "cart-drawer",
        selector: ".cart-drawer__inner",
      },
      {
        id: "cart-icon-bubble",
        section: "cart-icon-bubble",
        selector: ".shopify-section",
      },
    ];
  }

  setActiveElement(element) {
    this.activeElement = element;
  }
}

if (!customElements.get("cart-drawer")) {
  customElements.define("cart-drawer", CartDrawer);
}

// Delegated, so cart icons re-rendered with the header in the theme editor keep opening the drawer instead of following
// their link to the cart page
if (!window.__themeCartDrawerTriggerEvents) {
  window.__themeCartDrawerTriggerEvents = true;

  const getCartDrawerTrigger = (event) => {
    const trigger =
      event.target instanceof Element
        ? event.target.closest(".js-trigger-cart-drawer")
        : null;
    const cartDrawer = document.querySelector("cart-drawer");
    return trigger && typeof cartDrawer?.toggleFromTrigger === "function"
      ? { trigger, cartDrawer }
      : null;
  };

  document.addEventListener("click", (event) => {
    const match = getCartDrawerTrigger(event);
    if (!match) return;

    event.preventDefault();
    match.cartDrawer.toggleFromTrigger(match.trigger);
  });

  // a link in the button role also activates with Space instead of scrolling the page
  document.addEventListener("keydown", (event) => {
    if (event.key !== " ") return;

    const match = getCartDrawerTrigger(event);
    if (!match || match.trigger.tagName !== "A") return;

    event.preventDefault();
    if (!event.repeat) match.trigger.click();
  });

  document.addEventListener("shopify:section:load", () => {
    document.querySelector("cart-drawer")?.setHeaderCartIconAccessibility?.();
  });
}

class CartDrawerItems extends CartItems {
  connectedCallback() {
    this.cartUpdateUnsubscriber = subscribe(
      PUB_SUB_EVENTS.cartUpdate,
      (event) => {
        if (event.source === "cart-items") return;
        this.onCartUpdate();
      }
    );
  }

  // The drawer renders its own section: the inherited version would fill it with the cart page markup.
  onCartUpdate() {
    const sectionIds = this.getSectionsToRender()
      .map((section) => section.section)
      .join(",");

    fetch(`${routes.cart_url}?sections=${sectionIds}`)
      .then((response) => response.json())
      .then((sections) => {
        // A newer render already replaced this element
        if (!this.isConnected) return;

        const parentDrawer = this.closest("cart-drawer");
        const drawerSource = sections?.["cart-drawer"]
          ? new DOMParser()
              .parseFromString(sections["cart-drawer"], "text/html")
              .querySelector("cart-drawer")
          : null;
        if (parentDrawer && drawerSource) {
          parentDrawer.classList.toggle(
            "is-empty",
            drawerSource.classList.contains("is-empty")
          );
        }

        this.renderSections(sections);
      })
      .catch((error) => {
        console.error(error);
      });
  }

  getSectionsToRender() {
    return [
      {
        id: "CartDrawer",
        section: "cart-drawer",
        selector: ".cart-drawer__inner",
      },
      {
        id: "cart-icon-bubble",
        section: "cart-icon-bubble",
        selector: ".shopify-section",
      },
    ];
  }
}

if (!customElements.get("cart-drawer-items")) {
  customElements.define("cart-drawer-items", CartDrawerItems);
}

class CartNote extends HTMLElement {
  constructor() {
    super();
    this.spinnerIcon = this.querySelector(".cart-note__loading");
    this.successIcon = this.querySelector(".cart-note__success");
    this.textarea = this.querySelector("textarea");
    this.cartButtons =
      document.querySelector(".main-cart__buttons") ||
      document.querySelector(".cart-drawer__buttons");

    // The cart drawer saves the note with its Save Note button, the cart page while the customer types
    this.form = this.querySelector(".cart-note__form");
    this.submitBtn = this.querySelector(".cart-note__submit");
    this.actions = this.querySelector(".cart-note__actions");
    this.successTimer = null;

    this.value = this.textarea.value;

    if (this.form) {
      this.form.addEventListener("submit", this.onSubmitForm.bind(this));
    } else {
      this.textarea?.addEventListener(
        "input",
        debounce((event) => {
          this.value = event.target.value;

          this.onSubmitForm(event);
        }, 300)
      );
    }
  }

  onSubmitForm(event) {
    event.preventDefault();

    if (this.form) {
      if (this.submitBtn?.classList.contains("loading")) return;
      this.value = this.textarea.value;
    }

    let saved = false;
    this.enableLoading();

    const body = JSON.stringify({ note: this.value });

    fetch(`${routes.cart_update_url}`, {
      ...fetchConfig(),
      ...{ body },
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error("Network response was not ok");
        }
        return response.json();
      })
      .then((data) => {
        if (data.note !== "") {
          console.info(`Order note "${data.note}" saved successfully.`);
        } else {
          console.info("Order note removed successfully.");
        }

        saved = true;
      })
      .catch((error) => {
        console.error("There was a problem with the fetch operation:", error);
      })
      .finally(() => {
        this.disableLoading();
        this.updateHtmlStatus();

        if (saved) this.showSuccess();
      });
  }

  // The drawer panel stays open and focus stays on Save Note: the icon replaces its label for a moment
  showSuccess() {
    this.toggleSuccess(true);
    this.successTimer = setTimeout(() => this.toggleSuccess(false), 2000);
  }

  toggleSuccess(show) {
    clearTimeout(this.successTimer);
    this.actions?.classList.toggle("is-saved", show);
    if (this.successIcon)
      this.successIcon.style.display = show ? "flex" : "none";
  }

  disconnectedCallback() {
    clearTimeout(this.successTimer);
  }

  enableLoading() {
    this.toggleSuccess(false);
    if (this.spinnerIcon) this.spinnerIcon.style.display = "flex";
    if (this.submitBtn) {
      this.submitBtn.classList.add("loading");
      const loader = this.submitBtn.querySelector(".button-loader");
      if (loader) loader.classList.remove("hidden");
    }
    if (this.cartButtons) {
      this.cartButtons.style.pointerEvents = "none";
      this.cartButtons.style.opacity = "0.7";
    }
  }

  disableLoading() {
    if (this.spinnerIcon) this.spinnerIcon.style.display = "none";
    if (this.submitBtn) {
      this.submitBtn.classList.remove("loading");
      const loader = this.submitBtn.querySelector(".button-loader");
      if (loader) loader.classList.add("hidden");
    }
    if (this.cartButtons) {
      this.cartButtons.removeAttribute("style");
    }
  }

  updateHtmlStatus() {
    const noteStatusElements = document.querySelectorAll(
      ".js-cart-note-status"
    );

    const addLabel =
      document.querySelector("[data-cart-note-add-label]")?.textContent ||
      "Add Order Notes";
    const editLabel =
      document.querySelector("[data-cart-note-edit-label]")?.textContent ||
      "Edit Order Notes";

    noteStatusElements.forEach((el) => {
      if (this.value.trim() === "") {
        el.textContent = addLabel;
        el.dataset.label = addLabel;
      } else {
        el.textContent = editLabel;
        el.dataset.label = editLabel;
      }
    });
  }
}

if (!customElements.get("cart-note")) {
  customElements.define("cart-note", CartNote);
}

class CartDrawerInnerModal extends HTMLElement {
  constructor() {
    super();

    this.onOpen = this.onOpen.bind(this);
    this.onClose = this.onClose.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onTransitionEnd = this.onTransitionEnd.bind(this);
  }

  connectedCallback() {
    this.modalEl = this.querySelector(".cart-drawer-inner-modal__window");
    this.openBtn = this.querySelector(".cart-drawer-inner-modal__open");
    this.closeBtn = this.querySelector(".cart-drawer-inner-modal__close");
    this.focusElement =
      this.querySelector("textarea") || this.querySelector("input");

    this.openBtn?.addEventListener("click", this.onOpen);
    this.closeBtn?.addEventListener("click", this.onClose);
    this.modalEl?.addEventListener("keyup", this.onKeyUp);
    this.modalEl?.addEventListener("transitionend", this.onTransitionEnd);
  }

  disconnectedCallback() {
    this.openBtn?.removeEventListener("click", this.onOpen);
    this.closeBtn?.removeEventListener("click", this.onClose);
    this.modalEl?.removeEventListener("keyup", this.onKeyUp);
    this.modalEl?.removeEventListener("transitionend", this.onTransitionEnd);
  }

  // Escape closes only this panel; the drawer keyup must not see it
  onKeyUp(event) {
    if (event.code !== "Escape" || !this.modalEl.hasAttribute("open")) return;
    event.stopPropagation();
    this.onClose();
  }

  onOpen() {
    document.querySelectorAll("cart-drawer-inner-modal").forEach((modal) => {
      if (modal !== this && typeof modal.onClose === "function") {
        modal.onClose();
      }
    });

    this.modalEl?.setAttribute("open", true);
  }

  onClose() {
    this.modalEl?.removeAttribute("open");
  }

  onTransitionEnd(event) {
    if (event.target !== this.modalEl) return;
    if (this.modalEl.hasAttribute("open")) {
      trapFocus(this.modalEl, this.focusElement);
      return;
    }

    // Back to the drawer's trap with focus on the toggle; a drawer closing meanwhile owns the focus
    const drawer = this.closest("cart-drawer");
    if (drawer?.hasAttribute("open")) trapFocus(drawer, this.openBtn);
  }
}

if (!customElements.get("cart-drawer-inner-modal")) {
  customElements.define("cart-drawer-inner-modal", CartDrawerInnerModal);
}

class CartNotification extends HTMLElement {
  constructor() {
    super();

    this.header = document.querySelector(".header-wrapper");
    if (this.header) this.header.preventHide = false;

    this.itemEl = this.querySelector("#cart-notification-item");

    this._onOutsideClick = this.onOutsideClick.bind(this);
  }

  connectedCallback() {
    this.addEventListener("keyup", (event) => {
      event.code === "Escape" && this.close();
    });
    document.addEventListener("click", this._onOutsideClick);
  }

  disconnectedCallback() {
    document.removeEventListener("click", this._onOutsideClick);
  }

  open(triggeredBy) {
    if (this.header) this.header.preventHide = true;
    if (triggeredBy) this.setActiveElement(triggeredBy);

    this.setAttribute("open", true);

    this.addEventListener(
      "transitionend",
      () => {
        if (this.getAttribute("open")) {
          const containerTrapFocus =
            document.getElementById("CartNotification");
          const focusElement = this.querySelector(".cart-notification__inner");
          trapFocus(containerTrapFocus, focusElement);
        }
      },
      { once: true }
    );

    if (this.closeSetTimeout) clearTimeout(this.closeSetTimeout);
    this.closeSetTimeout = setTimeout(() => {
      if (this.getAttribute("open")) {
        this.close();
      }
    }, 8000);
  }

  close() {
    this.removeAttribute("open");
    this.productId = "";

    if (this.closeSetTimeout) {
      clearTimeout(this.closeSetTimeout);
      this.closeSetTimeout = null;
    }

    if (this.activeElement) {
      let activeElement = this.activeElement;
      const productCard = this.activeElement.closest("product-card");
      const productCardLink = productCard?.querySelector(
        ".product-card__media-link"
      );
      if (productCardLink) activeElement = productCardLink;

      removeTrapFocus(activeElement);
    }

    if (this.header) this.header.preventHide = false;
    this.cartItemKey = "";

    this.addEventListener(
      "transitionend",
      () => {
        if (!this.getAttribute("open")) {
          if (this.itemEl) this.itemEl.innerHTML = "";
        }
      },
      { once: true }
    );
  }

  renderContents(parsedState) {
    this.cartItemKey = parsedState.key;

    this.getSectionsToRender().forEach((section) => {
      if (section.section === "cart-notification-items") {
        const addedItemSource = this.getParsedElement(
          parsedState.sections[section.section],
          section.selector
        );

        if (addedItemSource && this.itemEl) {
          this.itemEl.innerHTML = "";
          this.itemEl.append(addedItemSource);
        }
        return;
      }

      const elementToReplace =
        document.getElementById(section.id)?.querySelector(section.selector) ||
        document.getElementById(section.id);
      if (!elementToReplace) return;
      elementToReplace.innerHTML = this.getSectionInnerHTML(
        parsedState.sections[section.section],
        section.selector
      );
    });

    setTimeout(() => {
      this.open();
    });
  }

  getParsedElement(html, selector) {
    return new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector(selector);
  }

  getSectionInnerHTML(html, selector = ".shopify-section") {
    return new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector(selector).innerHTML;
  }

  getSectionsToRender() {
    return [
      {
        id: "CartDrawer",
        section: "cart-drawer",
        selector: ".cart-drawer__inner",
      },
      {
        id: "CartNotification",
        section: "cart-notification-items",
        selector: `[id="CartNotification-Item-${this.cartItemKey}"]`,
      },
      {
        id: "cart-icon-bubble",
        section: "cart-icon-bubble",
        selector: ".shopify-section",
      },
    ];
  }

  setActiveElement(element) {
    this.activeElement = element;
  }

  onOutsideClick(event) {
    if (this.getAttribute("open") !== "true" || this.contains(event.target)) {
      return;
    }
    this.close();
  }
}

if (!customElements.get("cart-notification")) {
  customElements.define("cart-notification", CartNotification);
}

class CartDiscountCode extends HTMLElement {
  constructor() {
    super();

    /** @type {AbortController | null} */
    this.activeFetch = null;
  }

  connectedCallback() {
    this.form = this.querySelector("form");
    this.input = this.querySelector('input[name="discount"]');
    this.submitBtn = this.querySelector('button[type="submit"]');
    this.errorWrapper = this.querySelector(".cart-discount-code__error");
    this.errors = {
      code: this.querySelector('[data-discount-error="code"]'),
      shipping: this.querySelector('[data-discount-error="shipping"]'),
    };

    this.form?.addEventListener("submit", this.applyDiscount);
    this.addEventListener("click", this.removeDiscount);
  }

  disconnectedCallback() {
    this.form?.removeEventListener("submit", this.applyDiscount);
    this.removeEventListener("click", this.removeDiscount);

    this.#abortActiveFetch();
  }

  #abortActiveFetch() {
    if (this.activeFetch) {
      this.activeFetch.abort();
      this.activeFetch = null;
    }
  }

  #createAbortController() {
    this.#abortActiveFetch();

    const abortController = new AbortController();
    this.activeFetch = abortController;
    return abortController;
  }

  /**
   * Toggles the submit button loader.
   * @param {boolean} isLoading - Whether a cart update is in flight.
   */
  #setLoading(isLoading) {
    if (!this.submitBtn) return;

    this.submitBtn.classList.toggle("loading", isLoading);
    this.submitBtn
      .querySelector(".button-loader")
      ?.classList.toggle("hidden", !isLoading);
  }

  /**
   * Handles applying a discount to the cart.
   * @param {SubmitEvent} event - The submit event on our form.
   */
  applyDiscount = async (event) => {
    event.preventDefault();
    event.stopPropagation();

    if (
      !(this.input instanceof HTMLInputElement) ||
      typeof this.dataset.sectionId !== "string"
    ) {
      return;
    }

    const discountCode = this.input.value.trim();
    if (!discountCode) return;

    const existingDiscounts = this.#existingDiscounts();
    const isAlreadyApplied = existingDiscounts.some(
      (code) => code.toUpperCase() === discountCode.toUpperCase()
    );

    if (isAlreadyApplied) {
      this.input.value = "";
      return;
    }

    this.#hideErrors();
    await this.#updateCart([...existingDiscounts, discountCode], discountCode);
  };

  /**
   * Handles removing a discount from the cart.
   * @param {MouseEvent | KeyboardEvent} event - The mouse or keyboard event in our pill.
   */
  removeDiscount = async (event) => {
    if (
      !(event.target instanceof HTMLElement) ||
      typeof this.dataset.sectionId !== "string"
    ) {
      return;
    }

    const pill = event.target.closest(".cart-discount-code__pill");
    if (!(pill instanceof HTMLElement)) return;

    event.preventDefault();
    event.stopPropagation();

    const discountCode = pill.dataset.discountCode;
    if (!discountCode) return;

    const existingDiscounts = this.#existingDiscounts();
    if (!existingDiscounts.includes(discountCode)) return;

    this.#hideErrors();
    await this.#updateCart(
      existingDiscounts.filter((code) => code !== discountCode)
    );
  };

  /**
   * Sends the new discount code list to the cart and re-renders the section.
   * @param {string[]} discountCodes - The codes that should stay applied.
   * @param {string} [addedCode] - Only set when applying, so the response can be checked against it.
   */
  async #updateCart(discountCodes, addedCode) {
    const abortController = this.#createAbortController();
    this.#setLoading(true);

    try {
      const body = JSON.stringify({
        discount: discountCodes.join(","),
        sections: [this.dataset.sectionId],
        sections_url: window.location.pathname,
      });

      const response = await fetch(routes.cart_update_url, {
        ...fetchConfig(),
        ...{ body },
        signal: abortController.signal,
      });

      const data = await response.json();

      if (
        addedCode &&
        !this.#checkApplicableCode(data.discount_codes, addedCode)
      ) {
        return;
      }

      const sourceSection = this.#getNewSectionHtml(data.sections);
      if (!sourceSection) return;

      if (
        addedCode &&
        !this.#checkShippingDiscountCode(
          data.discount_codes,
          addedCode,
          sourceSection
        )
      ) {
        return;
      }

      this.#updateSectionHtml(sourceSection);
    } catch (error) {
      if (error.name === "AbortError") return;
      console.error("Failed to update discount codes:", error);
    } finally {
      // A superseded request must not clear the loader of the one that replaced it
      if (this.activeFetch === abortController) {
        this.activeFetch = null;
        this.#setLoading(false);
      }
    }
  }

  /**
   * Shows one of the discount errors.
   * @param {'code' | 'shipping'} type - The type of discount error.
   */
  #showError(type) {
    this.errorWrapper?.classList.remove("hidden");
    this.errors[type]?.classList.remove("hidden");
  }

  #hideErrors() {
    this.errorWrapper?.classList.add("hidden");
    for (const error of Object.values(this.errors)) {
      error?.classList.add("hidden");
    }
  }

  /**
   * Returns the discount codes rendered inside a root element.
   * @param {ParentNode} root - The element holding the discount pills.
   * @returns {string[]}
   */
  #discountCodesIn(root) {
    return Array.from(root.querySelectorAll(".cart-discount-code__pill"))
      .map((pill) => pill.dataset.discountCode)
      .filter(Boolean);
  }

  /**
   * Returns the discount codes currently applied to the cart.
   * @returns {string[]}
   */
  #existingDiscounts() {
    return this.#discountCodesIn(this);
  }

  /**
   * The cart accepts any code, so only the response tells whether it applies.
   * @param {Array} cartDiscountCodes - The array of discount codes in the cart.
   * @param {string} discountCode - The discount code to check.
   * @returns {boolean}
   */
  #checkApplicableCode(cartDiscountCodes, discountCode) {
    const isNotApplicable = cartDiscountCodes?.some(
      (discount) =>
        discount.code === discountCode && discount.applicable === false
    );
    if (!isNotApplicable) return true;

    this.input.value = "";
    this.#showError("code");
    return false;
  }

  /**
   * A valid shipping discount leaves the cart unchanged, so it needs its own note.
   * @param {Array} cartDiscountCodes - The array of discount codes in the cart.
   * @param {string} discountCode - The discount code to check.
   * @param {HTMLElement} sourceSection - The re-rendered section markup.
   * @returns {boolean}
   */
  #checkShippingDiscountCode(cartDiscountCodes, discountCode, sourceSection) {
    const isApplicable = cartDiscountCodes?.some(
      (discount) =>
        discount.code === discountCode && discount.applicable === true
    );
    if (!isApplicable) return true;

    const existingDiscounts = this.#existingDiscounts();
    const newDiscounts = this.#discountCodesIn(sourceSection);
    const isCartUnchanged =
      newDiscounts.length === existingDiscounts.length &&
      newDiscounts.every((code) => existingDiscounts.includes(code));
    if (!isCartUnchanged) return true;

    this.input.value = "";
    this.#showError("shipping");
    return false;
  }

  // The drawer re-renders its own wrapper, the cart page its whole section
  get #renderTargetId() {
    return this.dataset.sectionId === "cart-drawer"
      ? "CartDrawer"
      : `shopify-section-${this.dataset.sectionId}`;
  }

  /**
   * Parses the re-rendered section out of the cart response.
   * @param {Object} cartSections - The sections returned by the cart API.
   * @returns {HTMLElement | null}
   */
  #getNewSectionHtml(cartSections) {
    const newHtml = cartSections?.[this.dataset.sectionId];
    if (!newHtml) return null;

    return new DOMParser()
      .parseFromString(newHtml, "text/html")
      .getElementById(this.#renderTargetId);
  }

  /**
   * Swaps the re-rendered markup into the live section.
   * @param {HTMLElement} sourceSection - The parsed section from the response.
   */
  #updateSectionHtml(sourceSection) {
    const targetSection = document.getElementById(this.#renderTargetId);
    if (!targetSection) return;

    targetSection.innerHTML = sourceSection.innerHTML;
  }
}

if (!customElements.get("cart-discount-code")) {
  customElements.define("cart-discount-code", CartDiscountCode);
}
