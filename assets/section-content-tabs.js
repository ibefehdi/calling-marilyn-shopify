if (!customElements.get("content-tabs")) {
  customElements.define(
    "content-tabs",
    class ContentTabs extends HTMLElement {
      connectedCallback() {
        this.buttons = Array.from(
          this.querySelectorAll("[data-content-tabs-button]")
        );
        this.panels = Array.from(
          this.querySelectorAll("[data-content-tabs-panel]")
        );

        if (this.buttons.length === 0 || this.panels.length === 0) return;

        this._onTabClick = (event) =>
          this._activateTab(event.currentTarget.dataset.tabId);

        this.buttons.forEach((button) => {
          button.addEventListener("click", this._onTabClick);
        });

        // a tab, its panel and the blocks inside the panel all sit under an element with the tab id
        this._onBlockSelect = (event) =>
          this._activateTab(
            event.target.closest?.("[data-tab-id]")?.dataset.tabId
          );

        this.addEventListener("shopify:block:select", this._onBlockSelect);
      }

      disconnectedCallback() {
        this.buttons?.forEach((button) => {
          button.removeEventListener("click", this._onTabClick);
        });
        this.removeEventListener("shopify:block:select", this._onBlockSelect);
      }

      _activateTab(tabId) {
        if (
          !tabId ||
          !this.buttons.some((button) => button.dataset.tabId === tabId)
        ) {
          return;
        }

        this.buttons.forEach((button) => {
          const isActive = button.dataset.tabId === tabId;
          button.classList.toggle("tab-button--active", isActive);
          button.setAttribute("aria-selected", String(isActive));
        });

        this.panels.forEach((panel) => {
          panel.classList.toggle("is-active", panel.dataset.tabId === tabId);
        });
      }
    }
  );
}
