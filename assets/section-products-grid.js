(function () {
  async function handleResponse(response, section) {
    const responseText = await response.text();
    const html = document.createElement("div");
    html.innerHTML = responseText;

    const sourceGrid = html.querySelector(".products-grid--search-perfomed");
    const targetWrapper = section.querySelector(".products-grid");

    if (!sourceGrid || !targetWrapper) {
      section.classList.add("products-grid-section--empty");
      return;
    }

    targetWrapper.innerHTML = sourceGrid.innerHTML;
  }

  const initSection = async (section) => {
    if (!section || !section.classList.contains("products-grid-section")) {
      return;
    }

    const box = section.querySelector(".products-grid");
    // the editor re-runs this script and fires shopify:section:load for the same new markup
    if (!box || box._productsGridInit) return;
    box._productsGridInit = true;

    const isDynamicLoad = box.dataset.isDynamicLoad === "true";
    const collectionUrl = box.dataset.collectionUrl;

    if (isDynamicLoad && collectionUrl && collectionUrl !== "none") {
      box.classList.add("products-grid--loading");

      try {
        const response = await fetch(collectionUrl);
        await handleResponse(response, section);
      } catch (error) {
        console.error("Error when fetching products:", error);
        section.classList.add("products-grid-section--empty");
      } finally {
        box.classList.remove("products-grid--loading");
        const loadingEl = box.querySelector(".loading-overlay");
        if (loadingEl) loadingEl.remove();
      }
    } else {
      box.classList.remove("products-grid--loading");
      const loadingEl = box.querySelector(".loading-overlay");
      if (loadingEl) loadingEl.remove();
    }
  };

  // document.currentScript is null when the editor re-runs this file outside its own
  // execution, so fall back to every section on the page.
  const currentSection =
    document.currentScript && document.currentScript.parentElement;

  if (currentSection) {
    initSection(currentSection);
  } else {
    document.querySelectorAll(".products-grid-section").forEach(initSection);
  }

  if (!window.__themeProductsGridEvents) {
    window.__themeProductsGridEvents = true;

    document.addEventListener("shopify:section:load", function (event) {
      initSection(event.target);
    });
  }
})();
