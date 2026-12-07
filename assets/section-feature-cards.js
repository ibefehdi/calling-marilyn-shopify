(() => {
  const TICKER_SPEED = 12000;

  // The ticker is one long Swiper transition per slide, so autoplay.stop() alone would
  // let the running slide finish (up to 12s). Holding freezes the track where it is;
  // releasing finishes that slide over its remaining time and restarts autoplay.
  const freezeTicker = (swiper) => {
    swiper.tickerTarget = swiper.translate;
    swiper.setTransition(0);
    swiper.setTranslate(swiper.getTranslate());
  };

  const holdTicker = (swiper, reason) => {
    if (swiper.destroyed) return;
    const isFirstHold = swiper.tickerHolds.size === 0;
    swiper.tickerHolds.add(reason);
    if (!isFirstHold) return;

    swiper.autoplay.stop();
    freezeTicker(swiper);
  };

  const releaseTicker = (swiper, reason) => {
    if (swiper.destroyed || !swiper.tickerHolds.delete(reason)) return;
    if (swiper.tickerHolds.size > 0) return;

    const restart = () => {
      if (!swiper.destroyed && swiper.tickerHolds.size === 0) {
        swiper.autoplay.start();
      }
    };
    const remaining = Math.abs(
      (swiper.tickerTarget ?? swiper.translate) - swiper.translate
    );
    const slideStep =
      (swiper.slidesSizesGrid[swiper.activeIndex] || swiper.width) +
      (Number(swiper.params.spaceBetween) || 0);

    if (remaining < 1 || !slideStep) {
      swiper.transitionEnd(false);
      restart();
      return;
    }

    swiper.once("transitionEnd", restart);
    swiper.slideTo(
      swiper.activeIndex,
      Math.round(TICKER_SPEED * Math.min(remaining / slideStep, 1)),
      false
    );
  };

  const initFeatureCardMediaTicker = (section) => {
    if (!section) return;

    destroyFeatureCardMediaTicker(section);

    const tickers = section.querySelectorAll(".js-feature-card-media-ticker");
    if (tickers.length === 0) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const swipers = [];

    tickers.forEach((tickerEl) => {
      const slideEls = tickerEl.querySelectorAll(
        ".feature-card__feature-media-list-item"
      );
      if (slideEls.length < 2) return;

      const isOverBackground = !!tickerEl.closest(
        ".feature-card__feature-media--over-background"
      );

      const swiper = new Swiper(tickerEl, {
        speed: TICKER_SPEED,
        slidesPerView: "auto",
        spaceBetween: isOverBackground ? 0 : 16,
        autoplay: reduceMotion
          ? false
          : {
              delay: 0,
              disableOnInteraction: false,
              pauseOnMouseEnter: false,
            },
        watchSlidesProgress: true,
        loop: true,
        freeMode: false,
        shortSwipes: false,
        longSwipes: false,
        allowTouchMove: false,
        simulateTouch: false,
        a11y: {
          scrollOnFocus: false,
        },
      });
      swipers.push(swiper);

      if (reduceMotion) return;

      swiper.tickerHolds = new Set();
      // A slide queued just before the hold starts anyway; freeze it at once.
      swiper.on("transitionStart", () => {
        if (swiper.tickerHolds.size > 0) freezeTicker(swiper);
      });
    });

    const tickerEvents = new AbortController();
    const { signal } = tickerEvents;
    const movingSwipers = swipers.filter((swiper) => swiper.tickerHolds);

    if (movingSwipers.length > 0) {
      // Focus anywhere in the section holds every ticker until focus leaves it.
      section.addEventListener(
        "focusin",
        () => movingSwipers.forEach((swiper) => holdTicker(swiper, "focus")),
        { signal }
      );
      section.addEventListener(
        "focusout",
        (event) => {
          if (section.contains(event.relatedTarget)) return;
          movingSwipers.forEach((swiper) => releaseTicker(swiper, "focus"));
        },
        { signal }
      );
    }

    // Kept on the section so a ticker the editor already detached is destroyed too.
    section._featureCardTickerTeardown = () => {
      tickerEvents.abort();
      swipers.forEach((swiper) => {
        if (!swiper.destroyed) swiper.destroy(true, true);
      });
    };
  };

  function destroyFeatureCardMediaTicker(section) {
    if (!section) return;

    section._featureCardTickerTeardown?.();
    section._featureCardTickerTeardown = null;
  }

  // document.currentScript is null when the editor re-runs this file outside its own
  // execution, so fall back to every section on the page.
  const currentSection =
    document.currentScript && document.currentScript.parentElement;

  if (currentSection) {
    initFeatureCardMediaTicker(currentSection);
  } else {
    document
      .querySelectorAll(".feature-cards-section")
      .forEach(initFeatureCardMediaTicker);
  }

  if (!window.__themeFeatureCardsTickerEvents) {
    window.__themeFeatureCardsTickerEvents = true;

    document.addEventListener("shopify:section:load", function (event) {
      initFeatureCardMediaTicker(event.target);
    });

    document.addEventListener("shopify:section:reorder", function (event) {
      initFeatureCardMediaTicker(event.target);
    });

    document.addEventListener("shopify:section:unload", function (event) {
      destroyFeatureCardMediaTicker(event.target);
    });
  }
})();
