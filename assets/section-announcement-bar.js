(function () {
  // --ann-height is the part of the bar still on screen; the 1000 thresholds keep it exact
  // while the bar scrolls away. The theme editor re-runs this file on every re-render, so
  // the observers live on window and are replaced, never stacked.
  const ANNOUNCEMENT_CLASS = "announcement-section";
  const THRESHOLDS = Array.from({ length: 1000 }, (_, i) => i / 1000);

  const state = (window.__themeAnnouncementBar =
    window.__themeAnnouncementBar || {
      intersectionObserver: null,
      resizeObserver: null,
    });

  const setAnnHeight = (value) => {
    document.documentElement.style.setProperty("--ann-height", value);
  };

  const disconnectObservers = () => {
    state.intersectionObserver?.disconnect();
    state.resizeObserver?.disconnect();
    state.intersectionObserver = null;
    state.resizeObserver = null;
  };

  const initAnnBar = () => {
    disconnectObservers();

    const annBar = document.querySelector(`.${ANNOUNCEMENT_CLASS}`);
    if (!annBar) {
      setAnnHeight("0px");
      return;
    }

    let lastRatio = 1;

    const updateHeight = (intersectionRatio) => {
      const annBarHeight = annBar.getBoundingClientRect().height;
      setAnnHeight(`${(annBarHeight * intersectionRatio).toFixed(2)}px`);
    };

    state.intersectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          lastRatio = entry.isIntersecting ? entry.intersectionRatio : 0;
          updateHeight(lastRatio);
        });
      },
      { threshold: THRESHOLDS }
    );

    state.resizeObserver = new ResizeObserver(() => {
      updateHeight(lastRatio);
    });

    state.intersectionObserver.observe(annBar);
    state.resizeObserver.observe(annBar);
  };

  initAnnBar();

  if (window.__themeAnnouncementBarEvents) return;
  window.__themeAnnouncementBarEvents = true;

  const isAnnouncementSection = (event) =>
    Boolean(event.target?.classList?.contains(ANNOUNCEMENT_CLASS));

  document.addEventListener("shopify:section:load", (event) => {
    if (isAnnouncementSection(event)) initAnnBar();
  });

  document.addEventListener("shopify:section:reorder", (event) => {
    if (isAnnouncementSection(event)) initAnnBar();
  });

  document.addEventListener("shopify:section:unload", (event) => {
    if (!isAnnouncementSection(event)) return;
    disconnectObservers();
    setAnnHeight("0px");
  });
})();
