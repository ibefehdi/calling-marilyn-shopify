(function () {
  const initProductsTabs = (section) => {
    if (!section || !section.classList.contains("popular-products-section")) {
      return;
    }

    const root = section.querySelector(".popular-products");
    const filterItems = section.querySelectorAll("[data-filter-target]");
    const productItems = section.querySelectorAll("[data-product-filter]");
    // the editor re-runs this script and fires shopify:section:load for the same new markup
    if (
      !root ||
      root._popularProductsInit ||
      filterItems.length === 0 ||
      productItems.length === 0
    ) {
      return;
    }
    root._popularProductsInit = true;

    const sliderEl = section.querySelector(".js-section-card-slider");

    const filterOnClick = (filterItem) => {
      const filterTarget = filterItem.dataset.filterTarget;
      if (!filterTarget) return;
      if (filterItem.getAttribute("aria-pressed") === "true") return;

      filterItems.forEach((item) => {
        const isActive = item === filterItem;
        item.setAttribute("aria-pressed", String(isActive));
        item.classList.toggle("tab-button--active", isActive);
      });

      productItems.forEach((item) => {
        const productFilter = item.dataset.productFilter || "";
        const filterValues = productFilter.split(",").map((v) => v.trim());
        item.style.display = filterValues.includes(filterTarget) ? "" : "none";
      });

      if (sliderEl && sliderEl.swiper) {
        sliderEl.swiper.update();
      }
    };

    filterItems.forEach((filterItem) => {
      filterItem.addEventListener("click", () => {
        filterOnClick(filterItem);
      });
    });
  };

  // document.currentScript is null when the editor re-runs this file outside its own
  // execution, so fall back to every section on the page.
  const currentSection =
    document.currentScript && document.currentScript.parentElement;

  if (currentSection) {
    initProductsTabs(currentSection);
  } else {
    document
      .querySelectorAll(".popular-products-section")
      .forEach(initProductsTabs);
  }

  if (!window.__themePopularProductsEvents) {
    window.__themePopularProductsEvents = true;

    document.addEventListener("shopify:section:load", function (event) {
      initProductsTabs(event.target);
    });
  }
})();
