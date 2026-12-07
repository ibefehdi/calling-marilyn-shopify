/**
 * Soft page scrolling (Theme settings > Advanced > Enable smooth scrolling).
 *
 * Lenis drives the REAL document scroll position, so sticky/fixed elements, anchor
 * targets and the theme editor keep working; only the easing is ours. The lerp is
 * matched to the reference feel: soft, settling in about half a second.
 */
(() => {
  if (typeof Lenis === "undefined") return;

  const LERP = 0.09;
  // Inner scrollables must keep their native wheel behaviour, or Lenis swallows it.
  const SCROLLABLE_SELECTOR = [
    "[data-lenis-prevent]",
    ".cart-drawer__inner",
    "cart-drawer-items",
    ".quick-view-modal__content-wrapper",
    ".facets__inner",
    ".menu-drawer__inner",
    ".mega-panel",
    ".mega-menu",
    ".header-inline-submenu__list",
    ".announcement-bar",
  ].join(", ");
  // Overlays lock the body with one of these; while any is set the page must not move.
  const LOCK_CLASSES = [
    "forced-scroll-locked",
    // ModalDialog (product zoom, quick view)
    "overflow-hidden",
    "overflow-hidden-drawer",
    "overflow-hidden-mobile-menu",
    "overflow-hidden-mega-menu",
    "overflow-hidden-dropdown",
    "overflow-hidden-search-open",
  ];

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lenis = null;
  let rafId = null;
  let observer = null;

  const tagScrollables = () => {
    document.querySelectorAll(SCROLLABLE_SELECTOR).forEach((el) => {
      el.setAttribute("data-lenis-prevent", "");
    });
  };

  const isLocked = () =>
    LOCK_CLASSES.some((c) => document.body.classList.contains(c));

  const syncLockState = () => {
    if (!lenis) return;
    if (isLocked()) lenis.stop();
    else lenis.start();
  };

  const onAnchorClick = (event) => {
    if (!lenis || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;

    const link = event.target.closest('a[href*="#"]');
    if (!link || link.target === "_blank") return;
    // Same-document links only: a link to another query of this page (?page=2#comments) loads it.
    if (
      link.pathname !== window.location.pathname ||
      link.search !== window.location.search ||
      link.host !== window.location.host
    )
      return;

    const id = link.hash.slice(1);
    if (!id) return;
    const target =
      document.getElementById(id) ||
      document.querySelector(`[name="${CSS.escape(id)}"]`);
    if (!target) return;

    event.preventDefault();
    lenis.scrollTo(target, { offset: 0 });
    history.pushState(null, "", link.hash);
    // Keep keyboard focus with the visual jump.
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  };

  const raf = (time) => {
    lenis.raf(time);
    rafId = requestAnimationFrame(raf);
  };

  const start = () => {
    if (lenis) return;

    lenis = new Lenis({
      lerp: LERP,
      // Touch keeps the platform's own momentum — smoothing it feels worse on phones.
      syncTouch: false,
      autoRaf: false,
      anchors: false,
    });

    tagScrollables();
    syncLockState();
    rafId = requestAnimationFrame(raf);

    observer = new MutationObserver(syncLockState);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });

    document.addEventListener("click", onAnchorClick);

    window.lenis = lenis;
    // Lets later work (GSAP ScrollTrigger and friends) hook the same instance.
    document.dispatchEvent(
      new CustomEvent("theme:smooth-scroll:start", { detail: { lenis } })
    );
  };

  const stop = () => {
    if (!lenis) return;

    cancelAnimationFrame(rafId);
    rafId = null;
    observer?.disconnect();
    observer = null;
    document.removeEventListener("click", onAnchorClick);
    lenis.destroy();
    lenis = null;
    delete window.lenis;
    document.dispatchEvent(new CustomEvent("theme:smooth-scroll:stop"));
  };

  const apply = () => {
    if (reduceMotion.matches) stop();
    else start();
  };

  apply();
  reduceMotion.addEventListener("change", apply);

  // Section edits change the page height and can inject new scrollable panels.
  document.addEventListener("shopify:section:load", () => {
    tagScrollables();
    lenis?.resize();
  });
  document.addEventListener("shopify:section:unload", () => lenis?.resize());
})();
