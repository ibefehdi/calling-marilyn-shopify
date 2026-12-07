"use strict";

// One controller serves every overlay section (popup, age gate). Each section and every theme
// editor re-render runs this script again; those runs only initialise their section.
(() => {
  const currentScope = document.currentScript?.parentElement || document;

  if (window.__themePopupController) {
    window.__themePopupController.init(currentScope);
    return;
  }

  const controller = {
    isPopupSection: function (element) {
      return Boolean(
        element?.classList?.contains("shopify-section-group-overlay-group")
      );
    },

    init: function (scope = document) {
      if (scope !== document && !controller.isPopupSection(scope)) return;

      scope.querySelectorAll(".popup").forEach(function (popup) {
        if (popup.dataset.popupInitialized === "true") return;
        popup.dataset.popupInitialized = "true";

        if (
          !controller.isAllowPopup(popup) &&
          !popup.classList.contains("age-verification")
        ) {
          return;
        }
        controller.openTriggerPopup(popup);
      });
    },

    events: function () {
      document.addEventListener("click", function (event) {
        const target = event.target;
        if (!(target instanceof Element)) return;

        controller.onManualTriggerClick(event);

        const overlay = target.closest(".popup-overlay");
        if (overlay?.previousElementSibling) {
          controller.closePopup(overlay.previousElementSibling);
        }

        if (target.closest(".popup-close")) {
          controller.closePopup(target);
        }
        if (target.closest(".age-verification__popup-close")) {
          controller.agePopup(target);
          controller.closePopup(target);
        }
        if (target.closest(".age-verification__button-no")) {
          controller.ageDeclined();
        }
      });

      // Escape closes the popup that holds focus, else every open one; a non-modal popup
      // stays when Escape belongs to another open component, and the age gate never closes.
      document.addEventListener("keyup", function (event) {
        if (event.key !== "Escape") return;

        const target = event.target instanceof Element ? event.target : null;
        const focused = target?.closest(".popup.popup-open");
        const otherComponent = target?.closest(
          'details[open], [aria-expanded="true"], [role="dialog"], [aria-modal="true"]'
        );
        const popups = focused
          ? [focused]
          : Array.from(document.querySelectorAll(".popup.popup-open")).filter(
              (popup) => !otherComponent || controller.isModal(popup)
            );

        popups.forEach(function (popup) {
          if (popup.classList.contains("age-verification")) return;
          controller.closePopup(popup);
        });
      });

      document.addEventListener("shopify:section:load", function (event) {
        controller.init(event.target);
      });

      document.addEventListener("shopify:section:unload", function (event) {
        event.target.querySelectorAll(".popup").forEach(function (popup) {
          clearTimeout(popup._popupOpenTimer);
          clearTimeout(popup._popupCloseTimer);
          controller.removeTriggerListeners(popup);

          if (popup.classList.contains("popup-open")) {
            document.body.classList.remove(
              "popup-scroll-hidden",
              "popup-scroll-hidden-mobile"
            );
          }
        });
      });

      // In the theme editor a selected popup stays open, whatever its trigger or display limit.
      document.addEventListener("shopify:section:select", function (event) {
        if (!controller.isPopupSection(event.target)) return;

        const popup = event.target.querySelector(".popup");
        if (popup) controller.showInEditor(popup);
      });

      document.addEventListener("shopify:section:deselect", function (event) {
        if (!controller.isPopupSection(event.target)) return;

        event.target
          .querySelectorAll(".popup.popup-open")
          .forEach((popup) => controller.closePopup(popup));
      });

      document.addEventListener("shopify:block:select", function (event) {
        const popup =
          event.target instanceof Element
            ? event.target.closest(".popup")
            : null;
        if (popup) controller.showInEditor(popup);
      });
    },

    showInEditor: function (popup) {
      popup.classList.remove("popup-already-opened");
      controller.openPopup(popup, { fromEditor: true });
    },

    /*
     * A modal popup (overlay or age gate) traps focus; a bar or banner without
     * an overlay leaves the page usable and never grabs focus on its own.
     */
    isModal: function (popup) {
      return (
        popup.classList.contains("age-verification") ||
        popup.getAttribute("data-overlay") === "true"
      );
    },

    /*
     * Manual trigger: every element matching the merchant's selector opens the popup, also
     * one rendered after load. When the matching element is another popup, its close button,
     * overlay or buttons open this one.
     */
    getManualTrigger: function (target, selector) {
      try {
        const trigger = target.closest(selector);
        if (trigger) return trigger;

        const overlay = target.closest(".popup-overlay");
        const overlayPopup = overlay?.previousElementSibling;
        return overlayPopup?.matches(selector) ? overlayPopup : null;
      } catch {
        return null;
      }
    },

    onManualTriggerClick: function (event) {
      document
        .querySelectorAll(
          '.popup[data-open-trigger="manual"][data-open-manual-selector]'
        )
        .forEach(function (popup) {
          const selector = popup.getAttribute("data-open-manual-selector");
          if (!controller.getManualTrigger(event.target, selector)) return;

          const isInsidePopup = event.target.closest(".popup");
          if (
            isInsidePopup &&
            !event.target.closest(".popup-close, .popup-overlay")
          ) {
            return;
          }

          event.preventDefault();
          popup.classList.remove("popup-already-opened");
          controller.openPopup(popup, { userInitiated: true });
        });
    },

    openTriggerPopup: function (popup) {
      const trigger = popup.getAttribute("data-open-trigger");
      const id = popup.getAttribute("data-id") || 0;

      // Age gate: until the visitor confirms; in the theme editor only while it is selected,
      // so it does not cover the preview.
      if (trigger === "none") {
        if (!Shopify.designMode && !controller.getStorage("popup-age-" + id)) {
          controller.openPopup(popup);
        }
      }

      if (trigger === "delay") {
        clearTimeout(popup._popupOpenTimer);
        popup._popupOpenTimer = setTimeout(
          function () {
            controller.openPopup(popup);
          },
          parseInt(popup.getAttribute("data-open-delay-number")) * 1000
        );
      }

      // Exit intent: the pointer leaving through the top of the page.
      if (trigger === "exit") {
        let showExit = true;
        popup._popupExitHandler = function (event) {
          const scroll =
            window.pageYOffset || document.documentElement.scrollTop;
          if (event.pageY - scroll < 7 && showExit) {
            controller.openPopup(popup);
            showExit = false;
          }
        };
        document.addEventListener("mousemove", popup._popupExitHandler);
      }

      if (trigger === "scroll") {
        const pointScrollType = popup.getAttribute("data-open-scroll-type");
        const pointScrollPosition = Number(
          popup.getAttribute("data-open-scroll-position")
        );
        popup._popupScrollOpenHandler = function () {
          if (
            pointScrollType === "px" &&
            window.scrollY >= pointScrollPosition
          ) {
            controller.openPopup(popup);
          }
          if (
            pointScrollType === "%" &&
            controller.getScrollPercent() >= pointScrollPosition
          ) {
            controller.openPopup(popup);
          }
        };
        document.addEventListener("scroll", popup._popupScrollOpenHandler);
      }
    },

    /*
     * Remove document trigger listeners bound for a popup
     */
    removeTriggerListeners: function (popup) {
      if (!popup) return;

      if (popup._popupExitHandler) {
        document.removeEventListener("mousemove", popup._popupExitHandler);
        popup._popupExitHandler = null;
      }
      if (popup._popupScrollOpenHandler) {
        document.removeEventListener("scroll", popup._popupScrollOpenHandler);
        popup._popupScrollOpenHandler = null;
      }
      if (popup._popupScrollCloseHandler) {
        document.removeEventListener("scroll", popup._popupScrollCloseHandler);
        popup._popupScrollCloseHandler = null;
      }
    },

    closeTriggerPopup: function (popup) {
      const trigger = popup.getAttribute("data-close-trigger");

      // Time delay: cancelled by closePopup and on section unload.
      if (trigger === "delay") {
        clearTimeout(popup._popupCloseTimer);
        popup._popupCloseTimer = setTimeout(
          function () {
            controller.closePopup(popup);
          },
          parseInt(popup.getAttribute("data-close-delay-number")) * 1000
        );
      }

      // Idempotent: openPopup re-invokes this on every open — bind once.
      if (trigger === "scroll" && !popup._popupScrollCloseHandler) {
        const pointScrollType = popup.getAttribute("data-close-scroll-type");
        const pointScrollPosition = Number(
          popup.getAttribute("data-close-scroll-position")
        );

        popup._popupScrollCloseHandler = function () {
          if (
            pointScrollType === "px" &&
            window.scrollY >= pointScrollPosition
          ) {
            controller.closePopup(popup);
          }
          if (
            pointScrollType === "%" &&
            controller.getScrollPercent() >= pointScrollPosition
          ) {
            controller.closePopup(popup);
          }
        };
        document.addEventListener("scroll", popup._popupScrollCloseHandler);
      }
    },

    // fromEditor: opened by a theme editor selection, which never moves focus into the preview.
    openPopup: function (popup, options = {}) {
      if (
        popup.classList.contains("popup-already-opened") ||
        popup.classList.contains("popup-open")
      ) {
        return;
      }
      popup._popupClosing = false;

      if (popup.getAttribute("data-body-scroll-disable") === "true") {
        document.body.classList.add("popup-scroll-hidden");

        if (popup.getAttribute("data-mobile-disable") === "false") {
          document.body.classList.add("popup-scroll-hidden-mobile");
        }
      }

      const key = "popup-" + popup.getAttribute("data-id");
      const limit = parseInt(controller.getStorage(key) || 0) + 1;
      controller.setStorage(key, limit, {
        expires: popup.getAttribute("data-limit-lifetime"),
      });

      popup.classList.add("popup-open");
      popup.setAttribute("data-init-scroll-px", window.scrollY);
      popup.setAttribute(
        "data-init-scroll-percent",
        controller.getScrollPercent()
      );
      controller.applyAnimation(
        popup,
        popup.getAttribute("data-open-animation")
      );
      controller.closeTriggerPopup(popup);

      // Focus: a modal popup takes it and traps it; a non-modal one only when the
      // visitor opened it. Each popup remembers its own opener.
      const isModal = controller.isModal(popup);
      const takesFocus =
        !options.fromEditor && (isModal || options.userInitiated);
      popup._popupPrevActiveElement = takesFocus
        ? document.activeElement
        : null;
      if (!takesFocus) return;

      const moveFocus = function () {
        if (!popup.classList.contains("popup-open") || popup._popupClosing) {
          return;
        }

        if (isModal) {
          trapFocus(popup);
        } else {
          popup.focus();
        }
      };

      if (popup.classList.contains("age-verification")) {
        moveFocus();
        return;
      }
      popup.addEventListener("animationend", moveFocus, { once: true });
    },

    agePopup: function (element) {
      const popup = element.closest(".popup");
      if (!popup) return;

      controller.setStorage("popup-age-" + popup.getAttribute("data-id"), 1, {
        expires: 360,
      });
    },

    ageDeclined: function () {
      document
        .querySelectorAll(".age-verification__question")
        .forEach(function (el) {
          el.classList.remove("show");
        });
      const declined = document.querySelector(".age-verification__declined");
      declined?.classList.add("show");
      // The pressed button is hidden now; the message takes focus instead of <body>.
      declined?.focus();

      // Remove all sections except age verification
      if (!window.Shopify.designMode) {
        document.querySelectorAll(".shopify-section").forEach((el) => {
          if (!el.classList.contains("age-verification-section")) {
            el.remove();
          }
        });
      }
    },

    closePopup: function (element) {
      const popup = element?.closest ? element.closest(".popup") : null;
      if (!popup) return;

      popup._popupClosing = true;
      clearTimeout(popup._popupCloseTimer);

      controller.applyAnimation(
        popup,
        popup.getAttribute("data-exit-animation"),
        function () {
          const hadFocus = popup.contains(document.activeElement);

          popup.classList.add("popup-already-opened");
          popup.classList.remove("popup-open");

          controller.restoreFocus(popup, hadFocus);
        }
      );
      document.body.classList.remove(
        "popup-scroll-hidden",
        "popup-scroll-hidden-mobile"
      );

      controller.removeTriggerListeners(popup);
    },

    /*
     * Focus after close: back to the opener; when there is none, to the main
     * content that follows the popups in the DOM, so Tab goes on from there.
     */
    restoreFocus: function (popup, hadFocus) {
      const opener = popup._popupPrevActiveElement;
      popup._popupPrevActiveElement = null;

      const target =
        opener &&
        opener !== document.body &&
        !popup.contains(opener) &&
        isElementRendered(opener)
          ? opener
          : null;

      if (controller.isModal(popup)) {
        removeTrapFocus(hadFocus ? target : null, popup);
      } else if (hadFocus && target) {
        target.focus();
      }

      if (hadFocus && !target) {
        document.getElementById("MainContent")?.focus({ preventScroll: true });
      }
    },

    // The display limit counts every open; the counter expires after the cache lifetime.
    isAllowPopup: function (popup) {
      const limitDisplay = parseInt(
        popup.getAttribute("data-limit-display") || 0
      );
      const limitDisplayStored = parseInt(
        controller.getStorage("popup-" + popup.getAttribute("data-id"))
      );

      return !(
        !Shopify.designMode &&
        limitDisplay &&
        limitDisplayStored &&
        limitDisplayStored >= limitDisplay
      );
    },

    applyAnimation: function (el, name, callback) {
      const popup = el.closest(".popup");
      const overlayName =
        typeof callback === "function" ? "popupExitFade" : "popupOpenFade";

      // Handlers are one-shot: a leftover close callback would otherwise
      // fire on the next open animation and hide the reopened popup.
      const onAnimationEnd = (target, classes, done) => {
        const handler = (event) => {
          if (event.target !== target) return;
          target.removeEventListener("animationend", handler);
          target.classList.remove("popup-animated", ...classes);
          if (typeof done === "function") done();
        };
        target.addEventListener("animationend", handler);
      };

      if (popup.nextElementSibling) {
        popup.nextElementSibling.classList.add("popup-animated", overlayName);
        onAnimationEnd(popup.nextElementSibling, [overlayName]);
      }

      // Without a wrap animation (the age gate opens instantly) nothing would end it.
      const wrap = popup.querySelector(".popup-wrap");
      if (!wrap || !name) {
        if (typeof callback === "function") callback();
        return;
      }
      wrap.classList.add("popup-animated", name);
      onAnimationEnd(wrap, [name], callback);
    },

    // Storage can be unavailable (private mode, blocked site data): the popup then forgets.
    getStorage: function (key) {
      try {
        const item = localStorage.getItem(key);
        if (!item) return undefined;

        const parsed = JSON.parse(item);
        if (parsed?.expires && Date.now() > parsed.expires) {
          localStorage.removeItem(key);
          return undefined;
        }
        return parsed?.value;
      } catch {
        return undefined;
      }
    },

    setStorage: function (key, value, options = {}) {
      const data = {
        value,
        expires: null,
      };
      if (options.expires) {
        const expiresDate = new Date();
        expiresDate.setDate(
          expiresDate.getDate() + parseInt(options.expires, 10)
        );
        data.expires = expiresDate.getTime();
      }

      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch {
        // Nothing to keep the state in
      }
    },

    getScrollPercent: function () {
      const h = document.documentElement;
      const b = document.body;
      return (
        ((h.scrollTop || b.scrollTop) /
          ((h.scrollHeight || b.scrollHeight) - h.clientHeight)) *
        100
      );
    },
  };

  window.__themePopupController = controller;
  controller.events();
  controller.init(currentScope);
})();
