/**
 * Media tabs — hovering a content item brings its media forward and reshapes the stage.
 *
 * The outlines are read back from the shared `--shape-mask` of each .shaped-image, so the section
 * never carries its own copy of the shape artwork. Each outline is rewritten into 0..1
 * objectBoundingBox cubics by the shared createShapeMorph (global.js), which tweens the `d` of one
 * clip-path with GSAP MorphSVGPlugin — the layers keep cross-fading their images underneath it.
 * Without the plugin the stage is left alone and the per-layer masks cross-fade as before.
 */
(function () {
  const DESKTOP_QUERY = "(min-width: 990px)";
  const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
  const TAB_STOP_SELECTOR =
    "a[href], button, input, select, textarea, [tabindex]:not([tabindex^='-'])";

  class MediaTabs extends HTMLElement {
    connectedCallback() {
      this.items = Array.from(this.querySelectorAll("[data-media-tabs-item]"));
      this.layers = Array.from(
        this.querySelectorAll("[data-media-tabs-layer]")
      );
      this.stage = this.querySelector("[data-media-tabs-stage]");

      if (!this.items.length) return;

      this.activeIndex = 0;
      this.morph = null;
      this.desktopQuery = window.matchMedia(DESKTOP_QUERY);
      this.reduceMotionQuery = window.matchMedia(REDUCE_MOTION_QUERY);

      this._onActivate = (event) => {
        this._activate(Number(event.currentTarget.dataset.mediaTabsIndex));
      };

      this.items.forEach((item) => {
        item.addEventListener("pointerenter", this._onActivate);
        item.addEventListener("focusin", this._onActivate);
      });

      this._onDesktopChange = () => this._syncTabStops();
      this.desktopQuery.addEventListener("change", this._onDesktopChange);
      this._syncTabStops();

      this._setupMorph();
    }

    disconnectedCallback() {
      this.items?.forEach((item) => {
        item.removeEventListener("pointerenter", this._onActivate);
        item.removeEventListener("focusin", this._onActivate);
      });
      this.desktopQuery?.removeEventListener("change", this._onDesktopChange);

      this.morph?.destroy();
      this.morph = null;

      if (this.stage) {
        this.stage.style.clipPath = "";
        this.stage.classList.remove("media-tabs__media--morph");
      }
    }

    _setupMorph() {
      if (!this.stage || this.layers.length < 2 || !window.createShapeMorph) {
        return;
      }

      this.morph = window.createShapeMorph(
        this.layers.map((layer) => layer.querySelector(".shaped-image")),
        {
          host: this,
          id: "media-tabs-shape-" + (this.dataset.mediaTabsUid || "default"),
          className: "media-tabs__clip",
        }
      );
      if (!this.morph) return;

      this.stage.style.clipPath = this.morph.clipPath;
      this.stage.classList.add("media-tabs__media--morph");
    }

    // An item without a link of its own (no overlay link) becomes the tab stop itself, otherwise the
    // keyboard could never bring its media forward. Only the desktop layout swaps the media, so the
    // stacked mobile items stay out of the tab order.
    _syncTabStops() {
      const isDesktop = this.desktopQuery.matches;
      this.items.forEach((item) => {
        if (isDesktop && !item.querySelector(TAB_STOP_SELECTOR)) {
          item.setAttribute("tabindex", "0");
        } else {
          item.removeAttribute("tabindex");
        }
      });
    }

    _activate(index) {
      if (!Number.isInteger(index) || index === this.activeIndex) return;
      if (!this.desktopQuery.matches) return;

      this.activeIndex = index;

      this.items.forEach((item, i) => {
        item.classList.toggle("is-active", i === index);
      });
      this.layers.forEach((layer, i) => {
        layer.classList.toggle("is-active", i === index);
      });

      this._morphTo(index);
    }

    _morphTo(index) {
      this.morph?.morphTo(index, this.reduceMotionQuery.matches);
    }
  }

  if (!customElements.get("media-tabs")) {
    customElements.define("media-tabs", MediaTabs);
  }
})();
