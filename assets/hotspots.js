// Hotspot layer shared by the hotspots sections (feature / product), loaded only by them: one
// marker open at a time per section, independent of the other sections, closing on a tap
// elsewhere in its section or Escape. Items flagged `[data-hotspot-open]` all start open; the
// first marker toggled after that falls back to one at a time. Markup contract:
// `[data-hotspot-item]` anchors carrying `[data-hotspot-toggle]` + `[data-hotspot-card]`; the
// styles react to `is-active` on the item and `is-flip` / `is-below` / `is-above` +
// --hotspot-shift-x/-y on the card. The card is absolute inside its anchor, so it scrolls with
// the section; a card the visitor (or the theme editor) opens is then scrolled fully into view,
// clear of the sticky header. Entry point: window.initHotspotLayer(root, { media }) returns an
// instance the section script drives from the theme-editor events and destroys on unload.
(() => {
  if (typeof window.initHotspotLayer === "function") return;

  const HOTSPOT_EDGE_PAD = 16; // distance the beside-marker card keeps from the media/viewport edge

  // longest transition on the element, in ms
  const transitionTime = (element) => {
    const style = getComputedStyle(element);
    const toMs = (value) =>
      value.split(",").map((part) => {
        const number = parseFloat(part) || 0;
        return part.trim().endsWith("ms") ? number : number * 1000;
      });
    const durations = toMs(style.transitionDuration);
    const delays = toMs(style.transitionDelay);
    return Math.max(0, ...durations.map((d, i) => d + (delays[i] || 0)));
  };

  // the sticky header covers the top of the viewport; it is reserved in every sticky mode, since
  // scrolling up reveals even the one that hides on the way down
  const stickyHeaderHeight = () => {
    if (!document.querySelector("sticky-header")) return 0;
    const header = document.querySelector(".shopify-section-header");
    return header ? header.offsetHeight : 0;
  };

  const scrollPageBy = (delta) => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    // Lenis owns the scroll when smooth scrolling is on, so the two easings don't fight
    if (window.lenis) {
      window.lenis.scrollTo(window.scrollY + delta, {
        immediate: reduceMotion,
      });
      return;
    }
    window.scrollBy({ top: delta, behavior: reduceMotion ? "auto" : "smooth" });
  };

  class HotspotLayer {
    constructor(root, options) {
      this.root = root;
      this.media = options?.media || root;
      this.section = root.closest(".shopify-section");
      this.items = Array.from(root.querySelectorAll("[data-hotspot-item]"));

      this.eventController = new AbortController();
      const signal = this.eventController.signal;

      this.items.forEach((item) => {
        const toggle = item.querySelector("[data-hotspot-toggle]");
        if (!toggle) return;

        toggle.addEventListener("click", () => this.toggle(item), { signal });
      });

      // only a click elsewhere inside the host section closes the open items; one on an item
      // (its marker included) is handled by the toggle, which has already run by now
      (this.section || this.root).addEventListener(
        "click",
        (event) => {
          if (this.items.some((item) => item.contains(event.target))) return;
          this.getActiveItems().forEach((item) => this.close(item));
        },
        { signal }
      );

      // Escape on keyup, like the rest of the theme; focus inside a closing card returns to its marker
      document.addEventListener(
        "keyup",
        (event) => {
          if (event.key !== "Escape") return;
          this.getActiveItems().forEach((item) => {
            const hadFocus = item.contains(document.activeElement);
            this.close(item);
            if (hadFocus) item.querySelector("[data-hotspot-toggle]")?.focus();
          });
        },
        { signal }
      );

      const reposition = () => this.positionActive();
      window.addEventListener("resize", reposition, { signal });
      window.addEventListener("orientationchange", reposition, { signal });

      // the cards too: a product image loading inside one changes its height and so its side
      if (typeof ResizeObserver === "function") {
        this.resizeObserver = new ResizeObserver(reposition);
        this.resizeObserver.observe(this.media);
        this.items.forEach((item) => {
          const card = item.querySelector("[data-hotspot-card]");
          if (card) this.resizeObserver.observe(card);
        });
      }

      this.items.forEach((item) => {
        if (item.hasAttribute("data-hotspot-open")) {
          this.open(item);
        } else if (item.classList.contains("is-active")) {
          this.position(item);
        }
      });
    }

    destroy() {
      if (this.eventController) this.eventController.abort();
      clearTimeout(this.lowerTimer);
      clearTimeout(this.revealTimer);
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
      this.setRaised(false);
    }

    getActive() {
      return this.root.querySelector("[data-hotspot-item].is-active");
    }

    getActiveItems() {
      return this.items.filter((item) => item.classList.contains("is-active"));
    }

    // lifts the whole section over its neighbours while a card may hang past its edges; the
    // section raised last also goes over another raised one, so a neighbour never cuts its card
    setRaised(raised) {
      if (!this.section) return;

      if (raised) {
        document
          .querySelectorAll(".shopify-section.hotspots-front")
          .forEach((section) => {
            if (section !== this.section) {
              section.classList.remove("hotspots-front");
            }
          });
      }
      this.section.classList.toggle("hotspots-open", raised);
      this.section.classList.toggle("hotspots-front", raised);
    }

    toggle(item) {
      if (item.classList.contains("is-active")) {
        this.close(item);
        return;
      }

      this.items.forEach((other) => {
        if (other !== item) this.close(other);
      });
      this.open(item);
      this.reveal(item);
    }

    open(item) {
      clearTimeout(this.lowerTimer);
      item.classList.add("is-active");
      const toggle = item.querySelector("[data-hotspot-toggle]");
      const card = item.querySelector("[data-hotspot-card]");
      if (toggle) toggle.setAttribute("aria-expanded", "true");
      if (card) card.setAttribute("aria-hidden", "false");
      this.setRaised(true);
      this.position(item);
    }

    close(item) {
      if (!item || !item.classList.contains("is-active")) return;

      item.classList.remove("is-active");
      const toggle = item.querySelector("[data-hotspot-toggle]");
      const card = item.querySelector("[data-hotspot-card]");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
      if (card) card.setAttribute("aria-hidden", "true");
      if (!this.getActive()) this.lowerAfter(card);
    }

    // the section drops back only once the card has faded out, so a neighbour never cuts it
    lowerAfter(card) {
      clearTimeout(this.lowerTimer);
      this.lowerTimer = setTimeout(
        () => {
          this.lowerTimer = null;
          if (!this.getActive()) this.setRaised(false);
        },
        card ? transitionTime(card) : 0
      );
    }

    // scrolls the page just enough to show the whole card between the sticky header and the
    // viewport bottom (a taller card keeps its top in view); it waits for the fade-in, so a
    // scroll the theme editor starts on block select has settled first
    reveal(item) {
      const card = item.querySelector("[data-hotspot-card]");
      if (!card) return;

      clearTimeout(this.revealTimer);
      this.revealTimer = setTimeout(() => {
        this.revealTimer = null;
        if (!item.classList.contains("is-active")) return;

        const rect = card.getBoundingClientRect();
        const top = stickyHeaderHeight() + HOTSPOT_EDGE_PAD;
        const bottom = document.documentElement.clientHeight - HOTSPOT_EDGE_PAD;

        let delta = 0;
        if (rect.top < top || rect.height > bottom - top) {
          delta = rect.top - top;
        } else if (rect.bottom > bottom) {
          delta = rect.bottom - bottom;
        }

        if (Math.abs(delta) >= 1) scrollPageBy(Math.round(delta));
      }, transitionTime(card));
    }

    positionActive() {
      this.getActiveItems().forEach((item) => this.position(item));
    }

    // the page gutter of the host section, so a stacked card lines up with the content
    getGutter() {
      const container = this.root.querySelector(".container");
      if (!container) return HOTSPOT_EDGE_PAD;

      const gutter = parseFloat(getComputedStyle(container).paddingInlineStart);
      return Number.isFinite(gutter) && gutter > 0 ? gutter : HOTSPOT_EDGE_PAD;
    }

    /* Beside the marker: keep the card inside the viewport — nudge it back on its own side
       while the nudge stays clear of the marker, flip to the other side when it cannot, and
       clamp it vertically inside the media box. When neither side fits (always on phones)
       the card is stacked under the marker instead (see placeStacked). */
    position(item) {
      const card = item.querySelector("[data-hotspot-card]");
      const toggle = item.querySelector("[data-hotspot-toggle]");
      if (!card || !toggle) return;

      card.classList.remove("is-flip", "is-below", "is-above");
      card.style.removeProperty("--hotspot-shift-x");
      card.style.removeProperty("--hotspot-shift-y");

      const mediaRect = this.media.getBoundingClientRect();
      const markerRect = toggle.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const limitStart = Math.max(mediaRect.left, 0) + HOTSPOT_EDGE_PAD;
      const limitEnd =
        Math.min(mediaRect.right, viewportWidth) - HOTSPOT_EDGE_PAD;

      const neededShift = (rect) => {
        if (rect.left < limitStart) return limitStart - rect.left;
        if (rect.right > limitEnd) return limitEnd - rect.right;
        return 0;
      };
      // free space left between the card and the marker on the side the card currently sits
      const freeGap = (rect) =>
        rect.left >= markerRect.right
          ? rect.left - markerRect.right
          : markerRect.left - rect.right;

      let rect = card.getBoundingClientRect();
      let shiftX = neededShift(rect);

      if (shiftX !== 0 && Math.abs(shiftX) > freeGap(rect)) {
        card.classList.add("is-flip");
        rect = card.getBoundingClientRect();
        shiftX = neededShift(rect);

        if (shiftX !== 0 && Math.abs(shiftX) > freeGap(rect)) {
          card.classList.remove("is-flip");
          this.placeStacked(card, markerRect, mediaRect, viewportWidth);
          return;
        }
      }

      if (shiftX !== 0) {
        card.style.setProperty("--hotspot-shift-x", Math.round(shiftX) + "px");
        rect = card.getBoundingClientRect();
      }

      let shiftY = 0;
      if (
        rect.height >= mediaRect.height - HOTSPOT_EDGE_PAD * 2 ||
        rect.top < mediaRect.top + HOTSPOT_EDGE_PAD
      ) {
        shiftY = mediaRect.top + HOTSPOT_EDGE_PAD - rect.top;
      } else if (rect.bottom > mediaRect.bottom - HOTSPOT_EDGE_PAD) {
        shiftY = mediaRect.bottom - HOTSPOT_EDGE_PAD - rect.bottom;
      }

      if (shiftY !== 0) {
        card.style.setProperty("--hotspot-shift-y", Math.round(shiftY) + "px");
      }
    }

    /* Under the marker, or over it when the section ends first; when neither fits inside the
       section the side that overflows less wins. Over the marker never reaches above the page
       content: the header group sits there, so no scroll could bring the card out from under
       it. Horizontally centred on the marker and clamped between the page gutters. */
    placeStacked(card, markerRect, mediaRect, viewportWidth) {
      const rootRect = this.root.getBoundingClientRect();
      const main = this.root.closest("main");
      const ceiling = main ? main.getBoundingClientRect().top : -window.scrollY;

      card.classList.add("is-below");
      let rect = card.getBoundingClientRect();

      if (rect.bottom > rootRect.bottom) {
        const overflowBelow = rect.bottom - rootRect.bottom;
        card.classList.replace("is-below", "is-above");
        rect = card.getBoundingClientRect();

        if (rect.top < ceiling || rootRect.top - rect.top > overflowBelow) {
          card.classList.replace("is-above", "is-below");
          rect = card.getBoundingClientRect();
        }
      }

      const gutter = this.getGutter();
      const start = Math.max(mediaRect.left, 0) + gutter;
      const end = Math.min(mediaRect.right, viewportWidth) - gutter;
      const markerCenter = markerRect.left + markerRect.width / 2;
      const left = Math.max(
        start,
        Math.min(markerCenter - rect.width / 2, end - rect.width)
      );
      const shiftX = Math.round(left - rect.left);

      if (shiftX !== 0) {
        card.style.setProperty("--hotspot-shift-x", shiftX + "px");
      }
    }
  }

  window.initHotspotLayer = (root, options) => {
    if (!root) return null;

    const media = options?.media || root;
    if (!media || !root.querySelector("[data-hotspot-item]")) return null;

    return new HotspotLayer(root, { media });
  };

  // a section script that ran first (theme-editor inserts scripts without defer order) waits for this
  document.dispatchEvent(new CustomEvent("theme:hotspots:ready"));
})();
