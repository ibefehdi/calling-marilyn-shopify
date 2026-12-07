// The back-in-stock alert: a wrapper around the shared theme modal (theme-modal.js opens and closes it from the
// Notify me button's data-theme-modal-open); here it leaves its section for <body> and follows the variant.
if (!customElements.get("back-in-stock-alert-drawer")) {
  customElements.define(
    "back-in-stock-alert-drawer",
    class BackInStockAlertDrawer extends HTMLElement {
      variantChangeUnsubscriber = undefined;

      connectedCallback() {
        // Moving the drawer to <body> disconnects and reconnects it, so the
        // guard comes first.
        if (this.moved) return;
        this.moved = true;

        // A section re-render in the theme editor leaves the previous drawer
        // of the same section orphaned in <body>; drop only that one.
        document
          .querySelectorAll("back-in-stock-alert-drawer")
          .forEach((el) => {
            if (el !== this && el.id === this.id) el.remove();
          });

        // The drawer leaves its section for <body>, so its button is paired
        // by section id, never by "the first one on the page".
        this.sectionId = this.id.replace("BackInStockAlertDrawer-", "");
        this.openBtn = document.getElementById(
          `Button-BackInStockAlertForm-${this.sectionId}`
        );

        document.body.appendChild(this);
        this.setOpenBtnStatus();

        this.variantChangeUnsubscriber = subscribe(
          PUB_SUB_EVENTS.variantChange,
          (event) => {
            if (event.data.sectionId !== this.sectionId) return;
            const currentVariant = event.data.variant;
            this.resetStatus();
            this.updateInfo(currentVariant);
          }
        );
      }

      disconnectedCallback() {
        if (this.variantChangeUnsubscriber) {
          this.variantChangeUnsubscriber();
        }
      }

      setOpenBtnStatus() {
        const params = new URLSearchParams(window.location.search);
        const hash = window.location.hash;

        if (
          params.get("contact_posted") === "true" &&
          hash.includes("#BackInStockAlertForm-")
        ) {
          const match = hash.match(/#(BackInStockAlertForm-[\w\-]+)/);
          if (match && match[1]) {
            const form_id = match[1];
            const buttonId = `Button-${form_id}`;
            const button = document.getElementById(buttonId);

            if (button) {
              button.dataset.status = "success";
            }
          }
        }
      }

      updateInfo(currentVariant) {
        const formattedOptions =
          currentVariant.options.length > 1
            ? currentVariant.options.join(" / ")
            : currentVariant.options[0] || "";

        const optionsEl = this.querySelector(
          ".back-in-stock-alert-product-options"
        );
        const inputOptions = this.querySelector(
          '[name="contact[product_options]"]'
        );

        if (optionsEl) optionsEl.textContent = formattedOptions;
        if (inputOptions) inputOptions.value = formattedOptions;

        const inputReturn = this.querySelector('[name="return_to"]');

        if (inputReturn && inputReturn.value.includes("variant=")) {
          const newUrl = inputReturn.value.replace(
            /variant=\d+/,
            `variant=${currentVariant.id}`
          );
          inputReturn.value = newUrl;
        }
      }

      resetStatus() {
        const messages = this.querySelectorAll(".form-message");
        messages.forEach((el) => el.remove());

        if (this.openBtn) {
          this.openBtn.dataset.status = "false";
        }
      }
    }
  );
}
