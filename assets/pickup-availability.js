if (!customElements.get("pickup-availability")) {
  customElements.define(
    "pickup-availability",
    class PickupAvailability extends HTMLElement {
      constructor() {
        super();

        // Prepared before the early return: a variant switch can fetch into an element rendered without `available`.
        this.errorHtml =
          this.querySelector("template")?.content.firstElementChild.cloneNode(
            true
          );
        this.onClickRefreshList = this.onClickRefreshList.bind(this);

        if (!this.hasAttribute("available")) return;

        this.fetchAvailability(this.dataset.variantId);
      }

      fetchAvailability(variantId) {
        if (!variantId) return;
        // Refresh after an error retries the variant selected now, not the one first rendered.
        this.dataset.variantId = variantId;

        let rootUrl = this.dataset.rootUrl;
        if (!rootUrl.endsWith("/")) rootUrl += "/";
        const variantSectionUrl = `${rootUrl}variants/${variantId}/?section_id=pickup-availability`;

        fetch(variantSectionUrl)
          .then((response) => response.text())
          .then((text) => {
            const sectionInnerHTML = new DOMParser()
              .parseFromString(text, "text/html")
              .querySelector(".shopify-section");
            this.renderPreview(sectionInnerHTML);
          })
          .catch((e) => {
            const refreshBtn = this.querySelector(
              ".pickup-availability-refresh"
            );
            refreshBtn?.removeEventListener("click", this.onClickRefreshList);
            this.renderError();
          });
      }

      onClickRefreshList(event) {
        this.fetchAvailability(this.dataset.variantId);
      }

      renderError() {
        this.innerHTML = "";
        this.appendChild(this.errorHtml);
        this.setAttribute("available", "");

        const refreshBtn = this.querySelector(".pickup-availability-refresh");
        refreshBtn?.addEventListener("click", this.onClickRefreshList);
      }

      renderPreview(sectionInnerHTML) {
        const sectionId = this.dataset.section || this.dataset.variantId;
        const drawerId = `PickupAvailabilityDrawer-${sectionId}`;
        const drawer = document.getElementById(drawerId);
        if (drawer) drawer.remove();
        if (!sectionInnerHTML.querySelector("pickup-availability-preview")) {
          this.innerHTML = "";
          this.removeAttribute("available");
          return;
        }

        // The section renders on its own with fixed ids: scope them to this product section.
        sectionInnerHTML.querySelectorAll("[id]").forEach((el) => {
          el.id = `${el.id}-${sectionId}`;
        });
        ["aria-labelledby", "aria-controls", "data-theme-modal-open"].forEach(
          (attribute) => {
            sectionInnerHTML
              .querySelectorAll(`[${attribute}]`)
              .forEach((el) => {
                el.setAttribute(
                  attribute,
                  `${el.getAttribute(attribute)}-${sectionId}`
                );
              });
          }
        );

        this.innerHTML = sectionInnerHTML.querySelector(
          "pickup-availability-preview"
        ).outerHTML;
        this.setAttribute("available", "");

        // The modal leaves the product section for <body>; theme-modal.js opens it from the button's
        // data-theme-modal-open and returns focus to it
        const newDrawer = sectionInnerHTML.querySelector(
          ".pickup-availability-drawer"
        );
        if (newDrawer) {
          newDrawer.id = drawerId;
          document.body.appendChild(newDrawer);
        }
      }
    }
  );
}
