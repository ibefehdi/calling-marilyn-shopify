/**
 * Showcase slideshow — the slides sit stacked in one cell and change in place: no track, no
 * horizontal travel. A bullet or the autoplay countdown makes a slide `is-active`; the outgoing one
 * keeps `is-leaving` while it fades out on top, the incoming one `is-entering` while its content
 * rises in (the CSS runs the content and media transitions).
 * Every slide carries its own bullet row, so the rows of the inactive slides are taken out of
 * interaction with `inert`. The shaped images share one clip path whose outline the shared
 * createShapeMorph (global.js) tweens from shape to shape, the way Media tabs reshapes its stage.
 * On the stacked (mobile) layout a horizontal touch swipe changes the slide too; the stage keeps
 * the vertical page scroll (touch-action: pan-y in the section styles).
 */
(function () {
  const SECTION_CLASS = "showcase-slideshow-section";
  const ROOT_SELECTOR = "[data-showcase-slideshow]";
  const SLIDE_SELECTOR = "[data-showcase-slideshow-slide]";
  const BULLET_SELECTOR = "[data-showcase-slideshow-bullet]";
  const SHAPE_SELECTOR = ".image-with-text__media .shaped-image";
  const CONTENT_SELECTOR = ".image-with-text__content";
  const STAGE_SELECTOR = ".showcase-slideshow__stage";
  const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
  // the layout stacks below the md breakpoint (750px), as in Image with text
  const SWIPE_QUERY = "(max-width: 749px)";
  const SWIPE_THRESHOLD = 40;
  // the horizontal travel has to beat the vertical one by this much to count as a swipe
  const SWIPE_AXIS_RATIO = 1.2;
  const SWIPE_CLICK_GUARD = 400;
  const LEAVE_DURATION = 600;
  // the last block's rise delay (0.6s) + the sticker hold (0.3s) + the sticker pop (0.45s), with a margin
  const ENTER_DURATION = 1600;

  const isKeyboardFocus = (element) => {
    try {
      return element.matches(":focus-visible");
    } catch (error) {
      return true;
    }
  };

  class ShowcaseSlideshow {
    constructor(root) {
      this.root = root;
      this.slides = Array.from(root.querySelectorAll(SLIDE_SELECTOR));
      this.ready = this.slides.length > 1;
      if (!this.ready) return;

      this.activeIndex = Math.max(
        0,
        this.slides.findIndex((slide) => slide.classList.contains("is-active"))
      );
      this.reduceMotionQuery = window.matchMedia(REDUCE_MOTION_QUERY);
      this.hasAutoplay =
        root.dataset.autoplay === "true" && !this.reduceMotionQuery.matches;
      this.pauseOnHover =
        this.hasAutoplay && root.dataset.autoplayPauseOnHover === "true";
      this.swipeQuery = window.matchMedia(SWIPE_QUERY);
      this.stage = root.querySelector(STAGE_SELECTOR) || root;
      this.swipeStart = null;
      this.clickGuardUntil = 0;
      this.delay = Number(root.dataset.autoplayDelay) || 5000;
      this.pauseReasons = new Set();
      this.elapsed = 0;
      this.frame = 0;
      this.lastTick = 0;
      this.leaveTimers = new Map();
      this.enterTimers = new Map();

      this._onClick = this._onClick.bind(this);
      // with the setting on, only the text column of the slide holds the autoplay, not the media
      this._onPointerOver = (event) => {
        if (event.pointerType !== "mouse") return;
        if (event.target.closest?.(CONTENT_SELECTOR)) this.pause("hover");
        else this.resume("hover");
      };
      this._onPointerLeave = () => this.resume("hover");
      this._onTouchStart = this._onTouchStart.bind(this);
      this._onTouchEnd = this._onTouchEnd.bind(this);
      this._onTouchCancel = () => {
        this.swipeStart = null;
      };
      this._onClickGuard = (event) => {
        if (performance.now() > this.clickGuardUntil) return;
        this.clickGuardUntil = 0;
        event.preventDefault();
        event.stopPropagation();
      };
      // Only keyboard focus holds the autoplay: a bullet clicked or tapped keeps its focus, and the
      // pointer is left to the hover setting. An engine without :focus-visible pauses on any focus.
      this._onFocusIn = (event) => {
        if (isKeyboardFocus(event.target)) this.pause("focus");
        else this.resume("focus");
      };
      this._onFocusOut = (event) => {
        if (!root.contains(event.relatedTarget)) this.resume("focus");
      };
      this._onVisibility = () => {
        if (document.hidden) this.pause("document");
        else this.resume("document");
      };
      this._tick = this._tick.bind(this);

      root.addEventListener("click", this._onClickGuard, true);
      root.addEventListener("click", this._onClick);
      if (this.pauseOnHover) {
        root.addEventListener("pointerover", this._onPointerOver);
        root.addEventListener("pointerleave", this._onPointerLeave);
      }
      this.stage.addEventListener("touchstart", this._onTouchStart, {
        passive: true,
      });
      this.stage.addEventListener("touchend", this._onTouchEnd, {
        passive: true,
      });
      this.stage.addEventListener("touchcancel", this._onTouchCancel, {
        passive: true,
      });
      root.addEventListener("focusin", this._onFocusIn);
      root.addEventListener("focusout", this._onFocusOut);
      document.addEventListener("visibilitychange", this._onVisibility);

      this._syncInert();
      this._setupMorph();

      if (this.hasAutoplay) {
        this.root.style.setProperty("--slider-progress", 0);
        // the countdown only runs while the section is on screen
        this.observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) this.resume("offscreen");
            else this.pause("offscreen");
          });
        });
        this.pauseReasons.add("offscreen");
        this.observer.observe(root);
      }

      root.classList.add("is-initialized");
    }

    destroy() {
      if (!this.ready) return;

      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.observer?.disconnect();
      this.observer = null;
      this.leaveTimers.forEach((timer) => clearTimeout(timer));
      this.leaveTimers.clear();
      this.enterTimers.forEach((timer) => clearTimeout(timer));
      this.enterTimers.clear();
      this.morph?.destroy();
      this.morph = null;

      this.root.removeEventListener("click", this._onClickGuard, true);
      this.root.removeEventListener("click", this._onClick);
      this.root.removeEventListener("pointerover", this._onPointerOver);
      this.root.removeEventListener("pointerleave", this._onPointerLeave);
      this.stage.removeEventListener("touchstart", this._onTouchStart);
      this.stage.removeEventListener("touchend", this._onTouchEnd);
      this.stage.removeEventListener("touchcancel", this._onTouchCancel);
      this.swipeStart = null;
      this.root.removeEventListener("focusin", this._onFocusIn);
      this.root.removeEventListener("focusout", this._onFocusOut);
      document.removeEventListener("visibilitychange", this._onVisibility);

      this.shapeBoxes?.forEach((box) => box.style.removeProperty("clip-path"));
      this.shapeBoxes = null;
      this.root.classList.remove("showcase-slideshow--morph", "is-initialized");
      this.root.style.removeProperty("--slider-progress");
      this.slides.forEach((slide) => {
        slide.removeAttribute("inert");
        slide.classList.remove("is-leaving", "is-entering");
      });
    }

    goTo(index, options = {}) {
      if (!Number.isInteger(index) || !this.slides[index]) return;
      if (index === this.activeIndex) return;

      const previous = this.slides[this.activeIndex];
      const next = this.slides[index];
      const instant = options.instant || this.reduceMotionQuery.matches;

      this.slides.forEach((slide) => {
        if (slide !== previous) this._endLeave(slide);
        this._endEnter(slide);
      });

      previous.classList.remove("is-active");
      if (instant) {
        this._endLeave(previous);
      } else {
        previous.classList.add("is-leaving");
        this.leaveTimers.set(
          previous,
          setTimeout(() => this._endLeave(previous), LEAVE_DURATION)
        );
        // set in the same task as is-active, so the decor stickers read the entrance hold
        // when their slide observer sees the slide become active
        next.classList.add("is-entering");
        this.enterTimers.set(
          next,
          setTimeout(() => this._endEnter(next), ENTER_DURATION)
        );
      }

      next.classList.add("is-active");
      this.activeIndex = index;
      this._syncInert();
      this._morphTo(index, instant);

      this.elapsed = 0;
      if (this.hasAutoplay) this.root.style.setProperty("--slider-progress", 0);
    }

    pause(reason) {
      this.pauseReasons.add(reason);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }

    resume(reason) {
      this.pauseReasons.delete(reason);
      if (!this.hasAutoplay || this.pauseReasons.size || this.frame) return;

      this.lastTick = performance.now();
      this.frame = requestAnimationFrame(this._tick);
    }

    _tick(now) {
      this.elapsed += now - this.lastTick;
      this.lastTick = now;

      if (this.elapsed >= this.delay) {
        this.goTo((this.activeIndex + 1) % this.slides.length);
      } else {
        this.root.style.setProperty(
          "--slider-progress",
          (this.elapsed / this.delay).toFixed(4)
        );
      }

      this.frame = requestAnimationFrame(this._tick);
    }

    // A one-finger horizontal swipe on the stacked layout steps through the slides, looping like
    // autoplay; the reading direction sets which way is forward.
    _onTouchStart(event) {
      if (event.touches.length !== 1 || !this.swipeQuery.matches) {
        this.swipeStart = null;
        return;
      }
      const touch = event.touches[0];
      this.swipeStart = { x: touch.clientX, y: touch.clientY };
    }

    _onTouchEnd(event) {
      const start = this.swipeStart;
      this.swipeStart = null;
      const touch = event.changedTouches[0];
      if (!start || !touch || event.touches.length) return;

      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (
        Math.abs(dx) < SWIPE_THRESHOLD ||
        Math.abs(dx) < Math.abs(dy) * SWIPE_AXIS_RATIO
      ) {
        return;
      }

      const isRtl = document.documentElement.dir === "rtl";
      const step = (isRtl ? dx > 0 : dx < 0) ? 1 : -1;
      const count = this.slides.length;

      // a swipe that started on a link or a button must not also follow or press it
      this.clickGuardUntil = performance.now() + SWIPE_CLICK_GUARD;
      // a tap may have focused a control of the outgoing slide, which turns inert
      const focused = document.activeElement;
      if (this.slides[this.activeIndex].contains(focused)) focused.blur();
      this.goTo((this.activeIndex + step + count) % count);
    }

    _endLeave(slide) {
      clearTimeout(this.leaveTimers.get(slide));
      this.leaveTimers.delete(slide);
      slide.classList.remove("is-leaving");
    }

    _endEnter(slide) {
      clearTimeout(this.enterTimers.get(slide));
      this.enterTimers.delete(slide);
      slide.classList.remove("is-entering");
    }

    // Only the active slide is interactive; the leaving one is inert too, so a click during its
    // fade reaches the slide underneath.
    _syncInert() {
      this.slides.forEach((slide, i) => {
        slide.toggleAttribute("inert", i !== this.activeIndex);
      });
    }

    _onClick(event) {
      const bullet = event.target.closest(BULLET_SELECTOR);
      if (!bullet || !this.root.contains(bullet)) return;

      const index = Number(bullet.dataset.showcaseSlideshowBullet);
      const hadFocus = document.activeElement === bullet;
      this.goTo(index);

      // the bullet row of the incoming slide replaces the one that held focus
      if (hadFocus) {
        this.slides[this.activeIndex]
          ?.querySelector(
            `${BULLET_SELECTOR}[data-showcase-slideshow-bullet="${index}"]`
          )
          ?.focus({ preventScroll: true });
      }
    }

    _setupMorph() {
      if (!window.createShapeMorph) return;

      const boxes = this.slides.map((slide) =>
        slide.querySelector(SHAPE_SELECTOR)
      );
      if (boxes.some((box) => !box)) return;

      this.morph = window.createShapeMorph(boxes, {
        host: this.root,
        id: "showcase-slideshow-shape-" + (this.root.dataset.uid || "default"),
        className: "showcase-slideshow__clip",
        activeIndex: this.activeIndex,
      });
      if (!this.morph) return;

      this.shapeBoxes = boxes;
      boxes.forEach((box) => {
        box.style.clipPath = this.morph.clipPath;
      });
      this.root.classList.add("showcase-slideshow--morph");
    }

    _morphTo(index, instant) {
      this.morph?.morphTo(index, instant);
    }
  }

  function destroySection(section) {
    section?.querySelectorAll?.(ROOT_SELECTOR).forEach((root) => {
      root._showcaseSlideshow?.destroy();
      root._showcaseSlideshow = null;
    });
  }

  function initSection(section) {
    if (!section || !section.classList?.contains(SECTION_CLASS)) return;

    const root = section.querySelector(ROOT_SELECTOR);
    if (!root) return;

    root._showcaseSlideshow?.destroy();
    root._showcaseSlideshow = new ShowcaseSlideshow(root);
  }

  function slideshowFor(event) {
    const slide = event.target?.closest?.(SLIDE_SELECTOR);
    const root = slide?.closest(ROOT_SELECTOR);
    const instance = root?._showcaseSlideshow;
    if (!instance?.ready) return null;
    return { instance, index: instance.slides.indexOf(slide) };
  }

  initSection(document.currentScript?.parentElement);

  if (!window.__themeShowcaseSlideshowEvents) {
    window.__themeShowcaseSlideshowEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initSection(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      destroySection(event.target);
    });

    // the editor shows the selected slide and holds it while it is selected
    document.addEventListener("shopify:block:select", (event) => {
      const match = slideshowFor(event);
      if (!match) return;
      match.instance.pause("editor");
      match.instance.goTo(match.index, { instant: !!event.detail?.load });
    });

    document.addEventListener("shopify:block:deselect", (event) => {
      const match = slideshowFor(event);
      if (match) match.instance.resume("editor");
    });
  }
})();
