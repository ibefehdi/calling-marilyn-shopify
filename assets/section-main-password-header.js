// The password dialog is a <details>: this adds what a modal needs on top of it — focus moves into the dialog and
// stays there while it is open, its close button and Escape close it and return focus to the toggle, and a wrong
// password reopens it.
(function () {
  class PasswordModal {
    constructor(modal) {
      this.modal = modal;
      this.summary = modal.querySelector(".password-modal__toggle");
      this.dialog = modal.querySelector(".password-modal__wrapper");
      this.controller = new AbortController();
      const { signal } = this.controller;

      if (!this.summary || !this.dialog) return;

      modal.addEventListener("toggle", () => this.onToggle(), { signal });
      modal.addEventListener("keyup", (event) => this.onKeyUp(event), {
        signal,
      });
      modal
        .querySelector(".password-modal__close-button")
        ?.addEventListener("click", () => this.close(), { signal });

      if (modal.querySelector('[aria-invalid="true"]')) {
        modal.open = true;
      } else if (modal.open) {
        this.onToggle();
      }
    }

    onToggle() {
      const isOpen = this.modal.open;
      this.summary.setAttribute("aria-expanded", String(isOpen));

      if (isOpen) {
        const field =
          this.dialog.querySelector('input[type="password"]') ||
          this.dialog.querySelector(".password-modal__content");
        // the dialog leaves display: none in this frame, so focus it on the next one
        requestAnimationFrame(() => {
          if (this.modal.open && typeof trapFocus === "function") {
            trapFocus(this.dialog, field);
          }
        });
      } else if (typeof removeTrapFocus === "function") {
        removeTrapFocus(this.summary);
      }
    }

    close() {
      this.modal.open = false;
    }

    onKeyUp(event) {
      if (event.key !== "Escape" || !this.modal.open) return;

      event.stopPropagation();
      this.close();
    }

    destroy() {
      this.controller.abort();
      if (this.modal.open && typeof removeTrapFocus === "function") {
        removeTrapFocus();
      }
    }
  }

  function initSection(section) {
    if (!section?.classList.contains("password-header-section")) return;

    const modal = section.querySelector(".password-modal");
    if (!modal) return;

    modal._passwordModal?.destroy();
    modal._passwordModal = new PasswordModal(modal);
  }

  initSection(document.currentScript?.parentElement);

  if (!window.__themePasswordHeaderEvents) {
    window.__themePasswordHeaderEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initSection(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      event.target.querySelectorAll(".password-modal").forEach((modal) => {
        modal._passwordModal?.destroy();
        modal._passwordModal = null;
      });
    });
  }
})();
