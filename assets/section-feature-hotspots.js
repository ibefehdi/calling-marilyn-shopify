(function () {
  function initSection(section) {
    if (!section || !section.classList.contains("feature-hotspots-section")) {
      return;
    }

    const root = section.querySelector(".feature-hotspots");
    if (!root) return;

    // assets/hotspots.js normally runs first (defer order); in the theme editor it can land later
    if (typeof window.initHotspotLayer !== "function") {
      document.addEventListener(
        "theme:hotspots:ready",
        () => {
          if (section.isConnected) initSection(section);
        },
        { once: true }
      );
      return;
    }

    if (root._hotspotLayer) {
      root._hotspotLayer.destroy();
      root._hotspotLayer = null;
    }
    root._hotspotLayer = window.initHotspotLayer(root, {
      media: root.querySelector(".feature-hotspots__media"),
    });
  }

  initSection(document.currentScript.parentElement);

  if (!window.__themeFeatureHotspotsEvents) {
    window.__themeFeatureHotspotsEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initSection(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      event.target.querySelectorAll(".feature-hotspots").forEach((el) => {
        if (!el._hotspotLayer) return;

        el._hotspotLayer.destroy();
        el._hotspotLayer = null;
      });
    });

    document.addEventListener("shopify:block:select", (event) => {
      const item = event.target.closest("[data-hotspot-item]");
      if (!item) return;

      const root = item.closest(".feature-hotspots");
      const layer = root && root._hotspotLayer;
      if (!layer) return;

      if (item.classList.contains("is-active")) {
        layer.position(item);
        layer.reveal(item);
        return;
      }
      layer.toggle(item);
    });
  }
})();
