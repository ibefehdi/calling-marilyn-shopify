(function () {
  const abortSection = (section) => {
    const box = section?.querySelector?.(".recently-viewed");
    box?._recentlyViewedRequest?.abort();
  };

  const initSection = async (section) => {
    if (!section || !section?.classList?.contains("recently-viewed-section")) {
      return;
    }

    const box = section.querySelector(".recently-viewed");
    // The theme editor runs this script again and fires shopify:section:load for the same render.
    if (!box || box._recentlyViewedRequest) return;

    const STORAGE_KEY = "__theme__recently_products";
    const EXPIRATION_DAYS = box.dataset.expirationDays
      ? Number(box.dataset.expirationDays)
      : 30;
    const dateNow = Date.now();

    const baseUrl = box.dataset.baseUrl;
    const productsLimit = Number(box.dataset.productsLimit) || 4;
    const currentPageProductId = box.dataset.currentPageProductId;

    // get recent products from local storage
    let recentProducts = [];
    try {
      recentProducts = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch (e) {
      console.error(`Incorrect value in local storage for "${STORAGE_KEY}"`);
    }

    if (currentPageProductId) {
      recentProducts = recentProducts.filter(
        (item) => item.productId !== currentPageProductId
      );
    }

    if (recentProducts.length === 0) {
      box.classList.remove("recently-viewed--loading");
      box.classList.add("recently-viewed--empty");
      return;
    }

    // filter by expiration time
    const expirationTime = EXPIRATION_DAYS * 24 * 60 * 60 * 1000;
    const validProducts = recentProducts.filter(
      (item) => dateNow - item.timestamp < expirationTime
    );

    // limit by section setting
    const limitedProducts = validProducts.slice(0, productsLimit);

    // get url with query
    const query = limitedProducts
      .filter((item) => item.productId)
      .map((item) => `id:${item.productId}`)
      .join("%20OR%20");
    const url = `${baseUrl}&q=${query}`;

    const request = new AbortController();
    box._recentlyViewedRequest = request;

    try {
      const response = await fetch(url, { signal: request.signal });
      const html = await response.text();
      if (!box.isConnected) return;

      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      const sourceBox = doc?.querySelector(".recently-viewed");
      if (!sourceBox?.classList.contains("recently-viewed--search-perfomed")) {
        box.classList.add("recently-viewed--empty");
        return;
      }
      box.innerHTML = sourceBox.innerHTML;

      if (sourceBox.hasAttribute("data-section-has-card-slider")) {
        box.setAttribute("data-section-has-card-slider", "true");
        initSectionSliderLayout(box);
      }
    } catch (error) {
      if (error.name === "AbortError") return;
      console.error("Failed to fetch recently viewed products:", error);
      box.classList.add("recently-viewed--empty");
    } finally {
      box.classList.remove("recently-viewed--loading");
    }
  };

  // document.currentScript is null when the editor re-runs this file outside its own
  // execution, so fall back to every section on the page.
  const currentSection =
    document.currentScript && document.currentScript.parentElement;

  if (currentSection) {
    initSection(currentSection);
  } else {
    document.querySelectorAll(".recently-viewed-section").forEach(initSection);
  }

  if (!window.__themeRecentlyViewedEvents) {
    window.__themeRecentlyViewedEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initSection(event.target);
    });

    // The card slider itself is destroyed by the shared unload handler in global.js.
    document.addEventListener("shopify:section:unload", (event) => {
      abortSection(event.target);
    });
  }
})();
