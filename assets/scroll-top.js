// Back to top: shown once the page has scrolled past one screen. The button lives in the layout,
// so it is bound once; section re-renders in the theme editor never replace it.
(function () {
  const button = document.querySelector(".scroll-top");
  if (!button || button.dataset.scrollTopBound) return;
  button.dataset.scrollTopBound = "true";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const toggle = () => {
    button.classList.toggle(
      "show",
      window.scrollY > document.documentElement.clientHeight
    );
  };

  window.addEventListener("scroll", toggle, { passive: true });
  toggle();

  button.addEventListener("click", (event) => {
    // Hand the trip to Lenis when smooth scrolling is on, so the two easings don't fight.
    if (window.lenis) {
      window.lenis.scrollTo(0, { immediate: reducedMotion.matches });
    } else {
      window.scrollTo({
        top: 0,
        behavior: reducedMotion.matches ? "auto" : "smooth",
      });
    }

    // The button hides at the top: a keyboard press (no pointer, detail 0) carries the focus to
    // the start of the page, so the next Tab goes on from there instead of from the footer.
    if (event.detail === 0) {
      const start = document.querySelector(".skip-to-content-link");
      start?.focus({ preventScroll: true });
    }
  });
})();
