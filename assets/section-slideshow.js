(function () {
  const playVideo = (swiper) => {
    if (!swiper?.enabled) return;
    const prevSlide = swiper.slides[swiper.previousIndex];
    const activeSlide = swiper.slides[swiper.activeIndex];

    if (activeSlide) {
      // Shopify hosted videos
      activeSlide
        .querySelectorAll("video.slideshow-slide__video")
        .forEach((video) => {
          video.play().catch((error) => {
            console.error("Error playing video:", error);
          });
        });

      // Embedded videos (Youtube or Vimeo)
      activeSlide
        .querySelectorAll("iframe.slideshow-slide__video")
        .forEach((iframe) => {
          if (iframe.classList.contains("js-youtube")) {
            iframe.contentWindow.postMessage(
              '{"event":"command","func":"playVideo","args":""}',
              "*"
            );
          } else if (iframe.classList.contains("js-vimeo")) {
            iframe.contentWindow.postMessage('{"method":"play"}', "*");
          }
        });
    }

    if (prevSlide && prevSlide !== activeSlide) {
      // Shopify hosted videos
      prevSlide
        .querySelectorAll("video.slideshow-slide__video")
        .forEach((video) => {
          video.pause();
        });

      // Embedded videos (Youtube or Vimeo)
      prevSlide
        .querySelectorAll("iframe.slideshow-slide__video")
        .forEach((iframe) => {
          if (iframe.classList.contains("js-youtube")) {
            iframe.contentWindow.postMessage(
              '{"event":"command","func":"pauseVideo","args":""}',
              "*"
            );
          } else if (iframe.classList.contains("js-vimeo")) {
            iframe.contentWindow.postMessage('{"method":"pause"}', "*");
          }
        });
    }
  };

  const stopVideo = (swiper) => {
    if (!swiper?.enabled) return;
    const activeSlide = swiper.slides[swiper.activeIndex];

    if (activeSlide) {
      // Shopify hosted videos
      activeSlide
        .querySelectorAll("video.slideshow-slide__video")
        .forEach((video) => {
          video.pause();
        });

      // Embedded videos (Youtube or Vimeo)
      activeSlide
        .querySelectorAll("iframe.slideshow-slide__video")
        .forEach((iframe) => {
          if (iframe.classList.contains("js-youtube")) {
            iframe.contentWindow.postMessage(
              '{"event":"command","func":"pauseVideo","args":""}',
              "*"
            );
          } else if (iframe.classList.contains("js-vimeo")) {
            iframe.contentWindow.postMessage('{"method":"pause"}', "*");
          }
        });
    }
  };

  // Autoplay only runs while the section is on screen, so a slideshow far down the page
  // does not burn through its slides before anybody sees it.
  const initAutoplayObserver = (section, sliderEl) => {
    if (!section || !section?.classList.contains("slideshow-section")) return;
    if (!sliderEl || !sliderEl.swiper) return;

    const swiper = sliderEl.swiper;
    const hasAutoplay = sliderEl.getAttribute("data-autoplay") === "true";
    const pauseAutoplayOnHover =
      sliderEl.getAttribute("data-autoplay-pause-on-hover") === "true";
    let isInView = true;
    let resumeOnFocusOut = false;

    const restartAutoplay = () => {
      // stop() keeps a hover pause flag that would block the next hover pause
      swiper.autoplay.paused = false;
      swiper.autoplay.start();
      if (!isInView || (pauseAutoplayOnHover && sliderEl.matches(":hover"))) {
        swiper.autoplay.pause();
      }
    };

    if (hasAutoplay) {
      const focusEvents = new AbortController();

      // Autoplay stops while focus is inside the section and starts again once it leaves.
      section.addEventListener(
        "focusin",
        () => {
          if (swiper.destroyed || !swiper.autoplay.running) return;
          resumeOnFocusOut = true;
          swiper.autoplay.stop();
        },
        { signal: focusEvents.signal }
      );

      section.addEventListener(
        "focusout",
        (event) => {
          if (!resumeOnFocusOut || section.contains(event.relatedTarget))
            return;
          resumeOnFocusOut = false;
          if (swiper.destroyed || sliderEl._editorHold) return;

          restartAutoplay();
        },
        { signal: focusEvents.signal }
      );

      sliderEl._autoplayFocusEvents = focusEvents;
    }

    // Theme editor: a selected slide is shown and holds the autoplay until it is deselected.
    sliderEl._selectSlide = (slideEl) => {
      if (swiper.destroyed) return;
      sliderEl._editorHold = true;
      if (hasAutoplay) swiper.autoplay.stop();

      if (swiper.params.loop) {
        swiper.slideToLoop(Number(slideEl.dataset.swiperSlideIndex));
      } else {
        swiper.slideTo(swiper.slides.indexOf(slideEl));
      }
    };

    sliderEl._deselectSlide = () => {
      if (!sliderEl._editorHold) return;
      sliderEl._editorHold = false;
      if (!hasAutoplay || swiper.destroyed) return;

      if (section.contains(document.activeElement)) {
        resumeOnFocusOut = true;
        return;
      }
      restartAutoplay();
    };

    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        isInView = entry.isIntersecting;
        if (entry.isIntersecting) {
          if (hasAutoplay && !section.contains(document.activeElement)) {
            swiper.autoplay.resume();
          }
          playVideo(swiper);
        } else {
          if (hasAutoplay) swiper.autoplay.pause();
          stopVideo(swiper);
        }
      });
    });

    sectionObserver.observe(section);
    sliderEl._autoplayObserver = sectionObserver;
  };

  // Creative transition: the slides stack in place (Swiper's creative effect with a zero
  // translate) and the change is a clip-path wipe driven by each slide's Swiper progress — the
  // media itself never travels. The later slide of a pair opens from the inline-end edge while the
  // earlier one closes toward the inline-start edge along the same seam, so the two never overlap
  // and a transparent image shows what is behind the slider, never the slide it replaces; a slide
  // out of range is hidden. The insets are logical (inline start / end); the RTL swap lives in the
  // section CSS.
  const updateMaskReveal = (swiper) => {
    swiper.slides.forEach((slide, index) => {
      const progress = Math.min(Math.max(slide.progress || 0, -1), 1);

      slide.style.zIndex = index + 1;
      slide.style.setProperty(
        "--slideshow-reveal-start",
        `${Math.max(-progress, 0) * 100}%`
      );
      slide.style.setProperty(
        "--slideshow-reveal-end",
        `${Math.max(progress, 0) * 100}%`
      );
      slide.style.setProperty(
        "--slideshow-reveal-visibility",
        Math.abs(progress) < 1 ? "visible" : "hidden"
      );
    });
  };

  // The creative effect runs with virtualTranslate and a zero translate, so no slide transform
  // ever changes and the browser never fires transitionend: Swiper would stay `animating`, the
  // creative lock below would never lift and autoplay (waitForTransition) would never resume.
  // Emit the event Swiper itself waits for once the transition is over. The slides' own clip and
  // visibility transitions start a frame after this call, and the event makes Swiper zero their
  // transition-duration, so it waits for them to settle — firing on the timer alone cut their
  // last frame short (a one-frame flash of the outgoing slide in Chrome on macOS).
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

  const teardownSlider = (sliderEl) => {
    if (sliderEl._autoplayObserver) {
      sliderEl._autoplayObserver.disconnect();
      sliderEl._autoplayObserver = null;
    }
    sliderEl._autoplayFocusEvents?.abort();
    sliderEl._autoplayFocusEvents = null;
    sliderEl._selectSlide = null;
    sliderEl._deselectSlide = null;
    sliderEl._editorHold = false;
    if (sliderEl._cursorArrowDestroy) {
      sliderEl._cursorArrowDestroy();
      sliderEl._cursorArrowDestroy = null;
    }
    if (sliderEl.swiper) {
      clearTimeout(sliderEl.swiper._transitionEndTimer);
      sliderEl.swiper.destroy(true, true);
    }
  };

  const getEditorSlide = (event) => {
    const slideEl = event.target.closest?.(".slideshow-slide");
    const sliderEl = slideEl?.closest(".js-slideshow-swiper");
    if (!sliderEl?._selectSlide) return null;
    return { slideEl, sliderEl };
  };

  const destroySlideshow = (section) => {
    if (!section || !section?.classList.contains("slideshow-section")) return;

    section.querySelectorAll(".js-slideshow-swiper").forEach((sliderEl) => {
      teardownSlider(sliderEl);
    });
  };

  const initSlideshow = (section) => {
    if (!section || !section?.classList.contains("slideshow-section")) return;

    const sliderEl = section.querySelector(".js-slideshow-swiper");
    if (!sliderEl) return;

    teardownSlider(sliderEl);

    const wrapper = section.querySelector(".slideshow-wrapper");
    const animationType = sliderEl.dataset?.animationType || "slide";
    const navigationType = sliderEl.dataset?.navigationType || "none";
    const paginationEl = section.querySelector(".slider-pagination");
    const nextBtn = section.querySelector(
      ".slideshow-navigation .slider-nav-button--next"
    );
    const prevBtn = section.querySelector(
      ".slideshow-navigation .slider-nav-button--prev"
    );
    const sliderLoop = sliderEl.getAttribute("data-loop") === "true";
    const hasSliderAutoplay = sliderEl.getAttribute("data-autoplay") === "true";
    const pauseAutoplayOnHover =
      sliderEl.getAttribute("data-autoplay-pause-on-hover") === "true";
    const autoplayDelay = Number(sliderEl.dataset.autoplayDelay || 5000);
    const sectionWidth =
      sliderEl.getAttribute("data-section-width") || "standard";

    // Slides only breathe apart in the contained layout, and only when they actually
    // travel — fade and creative stack them, so any gap would show through.
    const gapped = sectionWidth === "standard" && animationType === "slide";
    const progressTarget = wrapper || sliderEl;

    // the countdown starts empty; unset, the pill pagination reads full
    if (hasSliderAutoplay) {
      progressTarget.style.setProperty("--slider-progress", 0);
    }

    new Swiper(sliderEl, {
      loop: sliderLoop,
      slidesPerView: 1,
      spaceBetween: gapped ? 8 : 0,
      speed: animationType === "creative" ? 1050 : 800,
      allowTouchMove: true,
      effect: animationType,
      creativeEffect:
        animationType === "creative"
          ? {
              limitProgress: 1,
              // Nothing moves in depth, so no 3D context: with `swiper-3d` (perspective plus
              // preserve-3d on the track and the slides) Safari depth-sorts the stacked slides
              // as coplanar 3D layers and blinks them while the wipe runs.
              perspective: false,
              // zero translate stacks the slides in place; the wipe is updateMaskReveal's
              prev: { translate: [0, 0, 0] },
              next: { translate: [0, 0, 0] },
            }
          : {},
      // the outgoing slide fades out too, or a transparent image keeps showing it underneath
      fadeEffect: { crossFade: true },
      resistanceRatio: animationType === "creative" ? 0 : 0.85,
      mousewheel: {
        forceToAxis: true,
      },
      autoplay: hasSliderAutoplay
        ? {
            delay: autoplayDelay,
            disableOnInteraction: false,
            pauseOnMouseEnter: pauseAutoplayOnHover,
          }
        : false,
      pagination: {
        el: paginationEl,
        clickable: true,
      },
      navigation: {
        nextEl: nextBtn,
        prevEl: prevBtn,
        disabledClass: "swiper-button-disabled",
      },
      breakpoints: {
        576: {
          spaceBetween: gapped ? 24 : 0,
        },
      },
      on: {
        afterInit(swiper) {
          // the headings were measured inside a slide that had no layout yet
          window.refreshHeadingEffects?.(swiper.el);
        },
        autoplayTimeLeft(swiper, time, progress) {
          progressTarget.style.setProperty("--slider-progress", 1 - progress);
        },
        slideChange(swiper) {
          if (!hasSliderAutoplay || !swiper.autoplay.running) return;

          // without loop the slideshow has an end: autoplay stops there instead of rewinding
          // (Swiper's stopOnLastSlide keeps the countdown running and the progress ring full)
          if (!sliderLoop && swiper.isEnd) {
            swiper.autoplay.stop();
            progressTarget.style.removeProperty("--slider-progress");
            return;
          }

          // Swiper restarts the countdown only once the transition lands: until then the new
          // bullet would show the finished countdown of the slide it replaces
          progressTarget.style.setProperty("--slider-progress", 0);
        },
        // runs after the creative effect's own handler, so it owns the final z-order
        setTranslate(swiper) {
          if (animationType === "creative") updateMaskReveal(swiper);
        },
        setTransition(swiper, duration) {
          if (animationType === "creative")
            scheduleTransitionEnd(swiper, duration);
        },
        slideChangeTransitionStart() {
          playVideo(this);

          // the creative effect stacks the slides, so a second trigger mid-transition
          // leaves two of them half-way; lock the track until it lands
          if (animationType === "creative") {
            this.allowSlideNext = false;
            this.allowSlidePrev = false;
            this.allowTouchMove = false;
          }
        },
        // transitionEnd also fires for Swiper's own zero-speed slideTo (resize, loopFix), which
        // cancels the synthetic transitionend above and would otherwise leave the lock on
        transitionEnd() {
          if (animationType === "creative") {
            this.allowSlideNext = true;
            this.allowSlidePrev = true;
            this.allowTouchMove = true;
          }
        },
      },
    });

    if (navigationType === "cursor_follow" && wrapper) {
      sliderEl._cursorArrowDestroy =
        window.initCursorArrowZone?.(wrapper, {
          controls: sliderEl.id,
          swiper: sliderEl.swiper,
          onPrev: () => sliderEl.swiper?.slidePrev(),
          onNext: () => sliderEl.swiper?.slideNext(),
        }) || null;
    }

    initAutoplayObserver(section, sliderEl);
  };

  initSlideshow(document.currentScript.parentElement);

  if (!window.__themeSlideshowEvents) {
    window.__themeSlideshowEvents = true;

    document.addEventListener("shopify:section:load", function (event) {
      initSlideshow(event.target);
    });

    document.addEventListener("shopify:section:unload", function (event) {
      destroySlideshow(event.target);
    });

    document.addEventListener("shopify:block:select", function (event) {
      const editorSlide = getEditorSlide(event);
      editorSlide?.sliderEl._selectSlide(editorSlide.slideEl);
    });

    document.addEventListener("shopify:block:deselect", function (event) {
      getEditorSlide(event)?.sliderEl._deselectSlide?.();
    });
  }
})();
