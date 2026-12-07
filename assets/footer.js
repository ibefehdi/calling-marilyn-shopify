(function () {
  const DESKTOP_MIN_WIDTH = 990;

  // The wordmark's font-size scales with its container (cqi) and the letter-spacing is in em,
  // so its one-line width in em holds at every viewport: one measurement per text and font.
  const fitFeaturedLogos = () => {
    document.querySelectorAll(".footer-featured-logo__text").forEach((text) => {
      text.classList.add("is-measuring");
      const width = text.getBoundingClientRect().width;
      const fontSize = parseFloat(getComputedStyle(text).fontSize);
      text.classList.remove("is-measuring");
      if (!width || !fontSize) return;

      text.style.setProperty(
        "--footer-featured-logo-em-width",
        (width / fontSize).toFixed(4)
      );
    });
  };

  fitFeaturedLogos();

  if (!window.__themeFooterFeaturedLogoEvents) {
    window.__themeFooterFeaturedLogoEvents = true;
    // the first fit may run on the fallback font: measure again once the web font is in
    document.fonts?.addEventListener("loadingdone", fitFeaturedLogos);
    document.addEventListener("shopify:section:load", fitFeaturedLogos);
  }

  // runs on every (re-)execution: give server-rendered open menus a measured
  // height so their first close animates instead of snapping from the 100% fallback
  document
    .querySelectorAll(".js-accordion-mobile[data-open] .footer__nav-content")
    .forEach((content) => {
      content.style.setProperty(
        "--footer-menu-max-height",
        `${content.scrollHeight}px`
      );
    });

  // Delegated click survives theme editor re-renders/morphs without re-init;
  // the window flag keeps the listener single when the editor re-executes this script.
  if (window.__themeFooterAccordionEvents) return;
  window.__themeFooterAccordionEvents = true;

  document.addEventListener("click", (event) => {
    const summary = event.target.closest(".footer__nav-heading");
    if (!summary || window.innerWidth >= DESKTOP_MIN_WIDTH) return;

    const details = summary.closest(".js-accordion-mobile");
    const content = details && details.querySelector(".footer__nav-content");
    if (!details || !content) return;

    content.style.setProperty(
      "--footer-menu-max-height",
      `${content.scrollHeight}px`
    );

    if (details.hasAttribute("data-open")) {
      details.removeAttribute("data-open");
    } else {
      details.setAttribute("data-open", "true");
    }
  });
})();
