// Two linked Swipers: the CONTENT track (full section, always a horizontal slide) takes every
// input — arrows, cursor arrow, pagination, autoplay, drag, trackpad — and drives the MEDIA track
// underneath, which runs the Media animation type. Each slide block renders its own media node;
// at init that node moves into the media track, and teardown puts it back.
(function () {
  const SECTION_CLASS = "promo-banner-section";
  const MEDIA_NODE = "[data-promo-banner-media]";
  const VIDEO_SELECTOR = ".promo-banner-slide__video";

  const setSlideVideos = (slide, play) => {
    if (!slide) return;

    slide.querySelectorAll(`video${VIDEO_SELECTOR}`).forEach((video) => {
      if (!play) {
        video.pause();
        return;
      }
      video.play()?.catch((error) => {
        console.error("Error playing video:", error);
      });
    });

    slide.querySelectorAll(`iframe${VIDEO_SELECTOR}`).forEach((iframe) => {
      if (!iframe.contentWindow) return;

      if (iframe.classList.contains("js-youtube")) {
        iframe.contentWindow.postMessage(
          `{"event":"command","func":"${play ? "playVideo" : "pauseVideo"}","args":""}`,
          "*"
        );
      } else if (iframe.classList.contains("js-vimeo")) {
        iframe.contentWindow.postMessage(
          `{"method":"${play ? "play" : "pause"}"}`,
          "*"
        );
      }
    });
  };

  // only the active media slide plays, and nothing plays while the section is off screen
  const syncVideos = (media, visible) => {
    if (!media || media.destroyed) return;

    media.slides.forEach((slide, index) => {
      setSlideVideos(slide, visible && index === media.activeIndex);
    });
  };

  // YouTube reports its player ready only to a page that has asked to listen
  const listenToEmbed = (iframe) => {
    if (!iframe.classList.contains("js-youtube")) return;
    iframe.contentWindow?.postMessage(
      '{"event":"listening","id":1,"channel":"widget"}',
      "*"
    );
  };

  const parseEmbedMessage = (data) => {
    if (typeof data !== "string") return data;
    try {
      return JSON.parse(data);
    } catch {
      return null;
    }
  };

  // Creative media transition (Slideshow parity): zero-translate stacking, the wipe is a clip
  // driven by each slide's progress; the later slide of a pair opens as the earlier one closes
  // along the same seam, so a transparent image never shows the slide it replaces.
  const updateMaskReveal = (swiper) => {
    swiper.slides.forEach((slide, index) => {
      const progress = Math.min(Math.max(slide.progress || 0, -1), 1);

      slide.style.zIndex = index + 1;
      slide.style.setProperty(
        "--promo-banner-reveal-start",
        `${Math.max(-progress, 0) * 100}%`
      );
      slide.style.setProperty(
        "--promo-banner-reveal-end",
        `${Math.max(progress, 0) * 100}%`
      );
      slide.style.setProperty(
        "--promo-banner-reveal-visibility",
        Math.abs(progress) < 1 ? "visible" : "hidden"
      );
    });
  };

  // With a zero translate no slide transform changes, so the browser never fires transitionend
  // and Swiper would stay `animating`; emit the event it waits for once the transition is over.
  // It waits for the slides' own clip/visibility transitions to settle: they start a frame after
  // this call, and the event makes Swiper zero their duration, cutting the last frame short.
  const scheduleTransitionEnd = (swiper, duration) => {
    clearTimeout(swiper._transitionEndTimer);
    swiper._transitionEndToken = (swiper._transitionEndToken || 0) + 1;
    if (!duration) return;

    const token = swiper._transitionEndToken;
    swiper._transitionEndTimer = setTimeout(() => {
      if (!swiper || swiper.destroyed || !swiper.wrapperEl) return;

      const transitions = swiper.slides.flatMap((slide) =>
        slide.getAnimations()
      );
      Promise.allSettled(
        transitions.map((transition) => transition.finished)
      ).then(() => {
        if (token !== swiper._transitionEndToken) return;
        if (swiper.destroyed || !swiper.wrapperEl) return;

        swiper.wrapperEl.dispatchEvent(
          new CustomEvent("transitionend", { bubbles: true, cancelable: true })
        );
      });
    }, duration);
  };

  const mountMedia = (contentSlides, mediaTrack) => {
    contentSlides.forEach((slide, index) => {
      slide.dataset.promoBannerIndex = index;

      const mediaSlide = document.createElement("div");
      mediaSlide.className = "promo-banner-media__slide swiper-slide";

      const mediaNode = slide.querySelector(`:scope > ${MEDIA_NODE}`);
      if (mediaNode) {
        mediaNode._promoBannerHome = slide;
        mediaSlide.appendChild(mediaNode);
      }

      mediaTrack.appendChild(mediaSlide);
    });
  };

  const unmountMedia = (mediaTrack) => {
    if (!mediaTrack) return;

    mediaTrack.querySelectorAll(MEDIA_NODE).forEach((mediaNode) => {
      const home = mediaNode._promoBannerHome;
      mediaNode._promoBannerHome = null;
      if (home?.isConnected) home.prepend(mediaNode);
    });
    mediaTrack.replaceChildren();
  };

  const destroyPromoBanner = (section) => {
    if (!section?.classList?.contains(SECTION_CLASS)) return;

    const sliderEl = section.querySelector(".js-promo-banner-swiper");
    const mediaEl = section.querySelector(".js-promo-banner-media");
    const instance = sliderEl?._promoBanner;

    if (instance) {
      instance.observer?.disconnect();
      instance.focusEvents?.abort();
      instance.cursorArrowDestroy?.();
      mediaEl?.removeEventListener("load", instance.onEmbedLoad, true);
      window.removeEventListener("message", instance.onEmbedMessage);
      clearTimeout(instance.unlockTimer);
      cancelAnimationFrame(instance.resizeFrame);

      const { content, media } = instance;
      if (media && !media.destroyed) {
        clearTimeout(media._transitionEndTimer);
        media.destroy(true, true);
      }
      if (content && !content.destroyed) content.destroy(true, true);

      sliderEl._promoBanner = null;
    }

    if (sliderEl) sliderEl.style.removeProperty("--decor-sticker-delay");
    section
      .querySelector(".promo-banner-wrapper")
      ?.style.removeProperty("--slider-progress");
    unmountMedia(mediaEl?.querySelector(".swiper-wrapper"));
  };

  const initPromoBanner = (section) => {
    if (!section?.classList?.contains(SECTION_CLASS)) return;
    if (typeof window.Swiper === "undefined") return;

    const sliderEl = section.querySelector(".js-promo-banner-swiper");
    const mediaEl = section.querySelector(".js-promo-banner-media");
    const mediaTrack = mediaEl?.querySelector(".swiper-wrapper");
    const contentTrack = sliderEl?.querySelector(".swiper-wrapper");
    if (!sliderEl || !mediaTrack || !contentTrack) return;

    destroyPromoBanner(section);

    const contentSlides = Array.from(contentTrack.children).filter((el) =>
      el.classList.contains("swiper-slide")
    );
    if (contentSlides.length < 2) return;

    mountMedia(contentSlides, mediaTrack);

    const wrapper = section.querySelector(".promo-banner-wrapper");
    const navigationType = sliderEl.dataset.navigationType || "none";
    const mediaAnimation = mediaEl.dataset.mediaAnimation || "creative";
    const isCreative = mediaAnimation === "creative";
    const loop = sliderEl.dataset.loop === "true";
    const hasAutoplay = sliderEl.dataset.autoplay === "true";
    const pauseOnHover = sliderEl.dataset.autoplayPauseOnHover === "true";
    const autoplayDelay = Number(sliderEl.dataset.autoplayDelay || 5000);
    const speed = isCreative ? 1050 : 800;
    const progressTarget = wrapper || sliderEl;

    // the countdown starts empty; unset, the pill pagination reads full
    if (hasAutoplay) progressTarget.style.setProperty("--slider-progress", 0);

    const instance = {
      visible: false,
      editorSelected: false,
      // one-shot speed override for the media follow (the editor jumps without animating)
      driveSpeed: null,
    };
    sliderEl._promoBanner = instance;

    const media = new Swiper(mediaEl, {
      loop,
      slidesPerView: 1,
      spaceBetween: 0,
      speed,
      effect: mediaAnimation,
      creativeEffect: isCreative
        ? {
            limitProgress: 1,
            prev: { translate: [0, 0, 0] },
            next: { translate: [0, 0, 0] },
          }
        : {},
      // the outgoing slide fades out too, or a transparent image keeps showing it underneath
      fadeEffect: { crossFade: true },
      allowTouchMove: false,
      simulateTouch: false,
      // the content track already refuses input mid-transition; the follower must never drop
      // a command, or the two would part
      loopPreventsSliding: false,
      a11y: { enabled: false },
      on: {
        setTranslate(swiper) {
          if (isCreative) updateMaskReveal(swiper);
        },
        setTransition(swiper, duration) {
          if (isCreative) scheduleTransitionEnd(swiper, duration);
        },
        slideChangeTransitionStart(swiper) {
          syncVideos(swiper, instance.visible);
        },
        transitionEnd() {
          tryUnlock(false);
        },
      },
    });
    instance.media = media;

    // Explicit realIndex sync rather than the Controller module: Controller maps translates,
    // which breaks once loop mode reorders the two tracks independently (and the creative/fade
    // media never translates at all). Here the media repeats the content's own step — next or
    // prev in its direction — so a loop wrap travels the same way in both; a pagination jump
    // goes straight to the index.
    const driveMedia = (content) => {
      if (media.destroyed) return;

      const target = content.realIndex;
      const current = media.realIndex;
      const duration = instance.driveSpeed ?? speed;
      if (target === current) return;

      if (!loop) {
        media.slideTo(target, duration);
        return;
      }

      const count = media.slides.length;
      const forward = content.activeIndex > content.previousIndex;
      const stepsForward = (target - current + count) % count;

      if (forward && stepsForward === 1) media.slideNext(duration);
      else if (!forward && stepsForward === count - 1)
        media.slidePrev(duration);
      else media.slideToLoop(target, duration);
    };

    const setLocked = (content, locked) => {
      content.allowSlideNext = !locked;
      content.allowSlidePrev = !locked;
      content.allowTouchMove = !locked;
    };

    // the safety net: once neither track is moving, the media snaps to the content index
    const reconcile = (content = instance.content) => {
      if (!content || content.destroyed || media.destroyed) return;
      if (content.animating || media.animating) return;
      if (media.realIndex === content.realIndex) return;

      // a silent snap fires no slide-change events, so the video handoff is done here
      media.slideToLoop(content.realIndex, 0, false);
      syncVideos(media, instance.visible);
    };

    // content handlers pass their swiper: during the constructor instance.content is not set yet
    function tryUnlock(force, content = instance.content) {
      if (!content || content.destroyed || media.destroyed) return;
      if (!force && (content.animating || media.animating)) return;

      clearTimeout(instance.unlockTimer);
      setLocked(content, false);
      if (force) {
        content.animating = false;
        media.animating = false;
      }
      reconcile(content);
    }

    const content = new Swiper(sliderEl, {
      loop,
      slidesPerView: 1,
      spaceBetween: 0,
      speed,
      allowTouchMove: true,
      resistanceRatio: 0.85,
      mousewheel: {
        forceToAxis: true,
      },
      autoplay: hasAutoplay
        ? {
            delay: autoplayDelay,
            disableOnInteraction: false,
            pauseOnMouseEnter: pauseOnHover,
          }
        : false,
      pagination: {
        el: section.querySelector(".slider-pagination"),
        clickable: true,
      },
      navigation: {
        nextEl: section.querySelector(
          ".promo-banner-navigation .slider-nav-button--next"
        ),
        prevEl: section.querySelector(
          ".promo-banner-navigation .slider-nav-button--prev"
        ),
        disabledClass: "swiper-button-disabled",
      },
      on: {
        afterInit(swiper) {
          // the stickers pop only once the incoming content has finished travelling
          swiper.el.style.setProperty(
            "--decor-sticker-delay",
            `${swiper.params.speed}ms`
          );
          // the headings were measured inside a slide that had no layout yet
          window.refreshHeadingEffects?.(swiper.el);
        },
        autoplayTimeLeft(swiper, time, progress) {
          progressTarget.style.setProperty("--slider-progress", 1 - progress);
        },
        slideChange(swiper) {
          if (!hasAutoplay || !swiper.autoplay.running) return;

          // without loop the banner has an end: autoplay stops there instead of rewinding
          if (!loop && swiper.isEnd) {
            swiper.autoplay.stop();
            progressTarget.style.removeProperty("--slider-progress");
            return;
          }

          // Swiper restarts the countdown only once the transition lands: until then the new
          // bullet would show the finished countdown of the slide it replaces
          progressTarget.style.setProperty("--slider-progress", 0);
        },
        realIndexChange(swiper) {
          driveMedia(swiper);
        },
        // a second trigger mid-transition would leave the creative/fade media half-way while
        // the content has already moved on; hold the input until both tracks land
        slideChangeTransitionStart(swiper) {
          setLocked(swiper, true);
          clearTimeout(instance.unlockTimer);
          instance.unlockTimer = setTimeout(
            () => tryUnlock(true, swiper),
            speed + 400
          );
        },
        slideChangeTransitionEnd(swiper) {
          tryUnlock(false, swiper);
        },
        resize(swiper) {
          cancelAnimationFrame(instance.resizeFrame);
          instance.resizeFrame = requestAnimationFrame(() => reconcile(swiper));
        },
      },
    });
    instance.content = content;

    // theme editor: show the selected slide in both tracks and hold autoplay while it is selected
    instance.select = (slide, load) => {
      const index = Number(slide.dataset.promoBannerIndex);
      if (Number.isNaN(index) || content.destroyed) return;

      instance.editorSelected = true;
      if (hasAutoplay) {
        content.autoplay.stop();
        progressTarget.style.removeProperty("--slider-progress");
      }
      tryUnlock(true);

      instance.driveSpeed = load ? 0 : null;
      content.slideToLoop(index, load ? 0 : speed);
      instance.driveSpeed = null;
    };

    // start() then pause() so the observer's resume() picks it up once the section is back
    const restartAutoplay = () => {
      if (!loop && content.isEnd) return;

      progressTarget.style.setProperty("--slider-progress", 0);
      content.autoplay.start();
      if (!instance.visible) content.autoplay.pause();
    };

    instance.deselect = () => {
      instance.editorSelected = false;
      if (!hasAutoplay || content.destroyed || instance.focusHold) return;
      restartAutoplay();
    };

    // Autoplay stops while focus is inside the section and starts again once it leaves.
    if (hasAutoplay) {
      instance.focusEvents = new AbortController();
      const { signal } = instance.focusEvents;

      section.addEventListener(
        "focusin",
        () => {
          if (
            content.destroyed ||
            instance.focusHold ||
            !content.autoplay.running
          )
            return;
          instance.focusHold = true;
          content.autoplay.stop();
          progressTarget.style.removeProperty("--slider-progress");
        },
        { signal }
      );

      section.addEventListener(
        "focusout",
        (event) => {
          if (!instance.focusHold || section.contains(event.relatedTarget))
            return;
          instance.focusHold = false;
          if (content.destroyed || instance.editorSelected) return;
          restartAutoplay();
        },
        { signal }
      );
    }

    if (navigationType === "cursor_follow" && wrapper) {
      instance.cursorArrowDestroy =
        window.initCursorArrowZone?.(wrapper, {
          controls: sliderEl.id,
          swiper: content,
          onPrev: () => content.slidePrev(),
          onNext: () => content.slideNext(),
        }) || null;
    }

    // An embed drops commands until its player is up, and loop mode reloads an iframe each time
    // it moves the slide: its slide is synced again once the player reports ready, or a hidden
    // embed keeps autoplaying muted.
    instance.onEmbedLoad = (event) => {
      if (event.target.matches?.(`iframe${VIDEO_SELECTOR}`)) {
        listenToEmbed(event.target);
      }
    };
    instance.onEmbedMessage = (event) => {
      const data = parseEmbedMessage(event.data);
      if (data?.event !== "onReady" && data?.event !== "ready") return;
      if (media.destroyed) return;

      const slide = media.slides.find((mediaSlide) =>
        Array.from(mediaSlide.querySelectorAll("iframe")).some(
          (iframe) => iframe.contentWindow === event.source
        )
      );
      if (!slide) return;
      setSlideVideos(
        slide,
        instance.visible && slide === media.slides[media.activeIndex]
      );
    };
    mediaEl.addEventListener("load", instance.onEmbedLoad, true);
    window.addEventListener("message", instance.onEmbedMessage);
    mediaEl.querySelectorAll(`iframe${VIDEO_SELECTOR}`).forEach(listenToEmbed);

    // autoplay and video only run while the section is on screen
    instance.observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        instance.visible = entry.isIntersecting;

        if (hasAutoplay && !instance.editorSelected && !instance.focusHold) {
          if (entry.isIntersecting) content.autoplay.resume();
          else content.autoplay.pause();
        }
        syncVideos(media, entry.isIntersecting);
      });
    });
    instance.observer.observe(section);
  };

  const instanceFor = (event) =>
    event.target
      ?.closest?.(`.${SECTION_CLASS}`)
      ?.querySelector(".js-promo-banner-swiper")?._promoBanner;

  initPromoBanner(document.currentScript.parentElement);

  if (!window.__themePromoBannerEvents) {
    window.__themePromoBannerEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initPromoBanner(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      destroyPromoBanner(event.target);
    });

    document.addEventListener("shopify:block:select", (event) => {
      const slide = event.target?.closest?.(".promo-banner-slide");
      const instance = instanceFor(event);
      if (!slide || !instance) return;
      instance.select(slide, event.detail?.load);
    });

    document.addEventListener("shopify:block:deselect", (event) => {
      instanceFor(event)?.deselect();
    });
  }
})();
