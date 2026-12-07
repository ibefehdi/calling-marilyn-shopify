// Shared modal (snippets/theme-modal.liquid). Any [data-theme-modal-open="<id>"] opens the modal with that id;
// Close, the overlay, Escape and any [data-theme-modal-close] inside close it and focus returns to the trigger.
// A modal with data-inline-media is a sidebar while that query matches: it is no dialog there and cannot open.
if (!customElements.get("theme-modal")) {
  customElements.define(
    "theme-modal",
    class ThemeModal extends HTMLElement {
      constructor() {
        super();
        this.onClick = this.onClick.bind(this);
        this.onKeyUp = this.onKeyUp.bind(this);
        this.onMediaChange = this.onMediaChange.bind(this);
      }

      connectedCallback() {
        this.dialog = this.querySelector(".theme-modal__dialog");
        this.addEventListener("click", this.onClick);
        this.addEventListener("keyup", this.onKeyUp);

        if (this.dataset.inlineMedia && window.matchMedia) {
          this.inlineQuery = window.matchMedia(this.dataset.inlineMedia);
          this.inlineQuery.addEventListener?.("change", this.onMediaChange);
          this.onMediaChange();
        }
      }

      disconnectedCallback() {
        this.removeEventListener("click", this.onClick);
        this.removeEventListener("keyup", this.onKeyUp);
        this.inlineQuery?.removeEventListener?.("change", this.onMediaChange);
        if (this.isOpen) this.releasePage();
      }

      get isOpen() {
        return this.hasAttribute("open");
      }

      get isInline() {
        return Boolean(this.inlineQuery?.matches);
      }

      // as a sidebar the body scrolls with the page, so smooth scrolling must not skip it
      onMediaChange() {
        if (!this.dialog) return;
        const body = this.querySelector(".theme-modal__body");
        if (this.isInline) {
          if (this.isOpen) this.close({ restoreFocus: false });
          this.dialog.removeAttribute("role");
          this.dialog.removeAttribute("aria-modal");
          this.dialog.removeAttribute("tabindex");
          body?.removeAttribute("data-lenis-prevent");
        } else {
          this.dialog.setAttribute("role", "dialog");
          this.dialog.setAttribute("aria-modal", "true");
          this.dialog.setAttribute("tabindex", "-1");
          body?.setAttribute("data-lenis-prevent", "");
        }
      }

      getTriggers() {
        return document.querySelectorAll(`[aria-controls="${this.id}"]`);
      }

      open(trigger = null) {
        if (this.isOpen || this.isInline || !this.dialog) return;

        this.trigger = trigger || document.activeElement;
        this.setAttribute("open", "");
        this.getTriggers().forEach((element) =>
          element.setAttribute("aria-expanded", "true")
        );

        document.body.classList.add("overflow-hidden-drawer");
        this.openScrollY = window.scrollY;
        if (typeof window.lockScrollBodyOnIos === "function") {
          window.lockScrollBodyOnIos(this.openScrollY);
        }

        // the dialog leaves visibility: hidden in this frame, so focus moves in two frames later
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!this.isOpen) return;
            this.dialog.focus({ preventScroll: true });
            trapFocus(this.dialog, this.dialog);
          })
        );

        this.dispatchEvent(
          new CustomEvent("theme-modal:open", { bubbles: true })
        );
      }

      close({ restoreFocus = true } = {}) {
        if (!this.isOpen) return;

        this.removeAttribute("open");
        this.releasePage();

        // the trigger may have been re-rendered while the modal was open: fall back to the current one
        let focusTarget = this.trigger;
        if (!focusTarget?.isConnected) {
          focusTarget = Array.from(this.getTriggers()).find(
            (element) => element.offsetParent !== null
          );
        }
        if (restoreFocus) focusTarget?.focus({ preventScroll: true });

        this.dispatchEvent(
          new CustomEvent("theme-modal:close", { bubbles: true })
        );
      }

      releasePage() {
        this.getTriggers().forEach((element) =>
          element.setAttribute("aria-expanded", "false")
        );
        removeTrapFocus();
        document.body.classList.remove("overflow-hidden-drawer");
        if (typeof window.unlockScrollBodyOnIos === "function") {
          window.unlockScrollBodyOnIos(this.openScrollY);
        }
      }

      onClick(event) {
        if (!this.isOpen) return;
        const closer = event.target.closest(
          "[data-theme-modal-close], .theme-modal__close"
        );
        if (!closer || !this.contains(closer)) return;
        event.preventDefault();
        this.close();
      }

      onKeyUp(event) {
        if (event.key !== "Escape" || !this.isOpen) return;
        event.stopPropagation();
        this.close();
      }
    }
  );

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-theme-modal-open]");
    if (!trigger) return;
    const modal = document.getElementById(trigger.dataset.themeModalOpen);
    if (!modal || typeof modal.open !== "function") return;
    event.preventDefault();
    modal.open(trigger);
  });
}
