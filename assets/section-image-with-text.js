/**
 * Image with text — scroll-driven horizontal track.
 *
 * With two or more groups GSAP ScrollTrigger pins the viewport and the vertical page scroll
 * scrubs the track sideways; once the last group is reached the page scrolls on as usual. The
 * group filling the viewport carries `is-active`, which is the reveal trigger the shared
 * heading effects listen to. The effect is desktop-only and the section can switch it off
 * altogether; below the breakpoint, with it off, under reduced motion or without GSAP the
 * groups stay the plain vertical stack the CSS lays out, and every group is marked active so
 * its heading still plays on its own way into view.
 */
(function () {
  const SECTION_CLASS = "image-with-text-section";
  const ROOT_SELECTOR = ".image-with-text--horizontal";
  const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
  const DESKTOP_QUERY = "(min-width: 750px)";
  const MEDIA_MAX_PROP = "--image-with-text-media-max";
  // the least room the text of a pinned group keeps from the screen edges
  const TEXT_CLEARANCE = 24;

  class ImageWithTextTrack {
    constructor(root) {
      this.root = root;
      this.viewport = root.querySelector(".image-with-text__viewport");
      this.track = root.querySelector(".image-with-text__track");
      this.groups = Array.from(
        root.querySelectorAll(".image-with-text__group")
      );

      this.ready = !!this.viewport && !!this.track && this.groups.length > 1;
      if (!this.ready) return;

      this.tween = null;
      this.trigger = null;
      this.activeIndex = -1;
      this.enabled = root.hasAttribute("data-scroll-effect");
      this.reduceMotionQuery = window.matchMedia(REDUCE_MOTION_QUERY);
      this.desktopQuery = window.matchMedia(DESKTOP_QUERY);
      this._onModeChange = () => this._applyMode();
      this._onRefreshInit = () => this._fit();

      this.reduceMotionQuery.addEventListener("change", this._onModeChange);
      this.desktopQuery.addEventListener("change", this._onModeChange);

      this._applyMode();
    }

    destroy() {
      if (!this.ready) return;

      this.reduceMotionQuery.removeEventListener("change", this._onModeChange);
      this.desktopQuery.removeEventListener("change", this._onModeChange);
      this._teardown();
      this.groups.forEach((group) => group.classList.remove("is-active"));
      this.activeIndex = -1;
    }

    _teardown() {
      window.ScrollTrigger?.removeEventListener(
        "refreshInit",
        this._onRefreshInit
      );
      if (this.trigger) {
        this.trigger.kill(true);
        this.trigger = null;
      }
      if (this.tween) {
        this.tween.kill();
        this.tween = null;
      }
      if (window.gsap) window.gsap.set(this.track, { clearProps: "all" });
      this.groups.forEach((group) =>
        group.style.removeProperty(MEDIA_MAX_PROP)
      );
      this.root.classList.remove("image-with-text--pinned");
    }

    _applyMode() {
      this._teardown();

      if (!this.enabled || !this.desktopQuery.matches) {
        this._stack();
        return;
      }
      if (this.reduceMotionQuery.matches) {
        this._stack();
        return;
      }
      if (!window.gsap || !window.ScrollTrigger) {
        this._stack();
        return;
      }

      this._build();
    }

    // Stacked groups each reach the viewport on their own, so they are all their own trigger.
    _stack() {
      this.activeIndex = -1;
      this.groups.forEach((group) => group.classList.add("is-active"));
    }

    _build() {
      const gsap = window.gsap;
      const ScrollTrigger = window.ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);

      // Mirrored: under RTL the track starts at the inline start (the right edge) and the
      // later groups sit off the LEFT, so it has to travel the other way.
      const isRtl = getComputedStyle(this.root).direction === "rtl";
      // Every group is one viewport wide, so the travel is measured from a group rather than
      // from scrollWidth, which reports leftward overflow inconsistently under RTL.
      const travel = () =>
        Math.max(this.groups[0].offsetWidth * (this.groups.length - 1), 0);

      this.root.classList.add("image-with-text--pinned");
      this._fit();

      // The pinned viewport clips what does not fit it: a group whose text would leave it stays stacked.
      if (this._contentOverflows()) {
        this.root.classList.remove("image-with-text--pinned");
        this.groups.forEach((group) =>
          group.style.removeProperty(MEDIA_MAX_PROP)
        );
        this._stack();
        return;
      }
      // re-fit before every ScrollTrigger measurement (resize, section load, font swap)
      ScrollTrigger.addEventListener("refreshInit", this._onRefreshInit);

      this.tween = gsap.to(this.track, {
        x: () => (isRtl ? travel() : -travel()),
        ease: "none",
      });

      // no anticipatePin: it engages the pin at a PREDICTED scroll position, so a fast flick
      // drops this full-screen layer over the section above
      this.trigger = ScrollTrigger.create({
        animation: this.tween,
        trigger: this.viewport,
        start: "top top",
        end: () => "+=" + travel(),
        pin: this.viewport,
        pinSpacing: true,
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: (self) => this._setActive(self.progress),
        onRefresh: (self) => this._setActive(self.progress),
      });

      this._setActive(0);
    }

    // The pinned group is exactly one viewport tall and carries the section padding inside,
    // so a media box taller than the room left would be clipped. Cap its width (the shaped
    // box keeps its ratio) to the room.
    _fit() {
      const room = this.viewport.clientHeight;

      this.groups.forEach((group) => {
        group.style.removeProperty(MEDIA_MAX_PROP);

        const media = group.querySelector(".image-with-text__media");
        if (!media) return;

        const groupStyles = getComputedStyle(group);
        const mediaRoom =
          room -
          parseFloat(groupStyles.paddingTop) -
          parseFloat(groupStyles.paddingBottom);

        const mediaHeight = media.offsetHeight;
        const mediaWidth = media.offsetWidth;
        if (!mediaHeight || !mediaWidth || mediaHeight <= mediaRoom) return;

        const maxWidth = Math.max(mediaRoom, 0) * (mediaWidth / mediaHeight);
        group.style.setProperty(MEDIA_MAX_PROP, Math.floor(maxWidth) + "px");
      });
    }

    // Measured on the blocks themselves, not on the padded room: a centred group that is taller than
    // its padding box overflows into the padding evenly and still reads whole. The text only has to
    // stay clear of the screen edges.
    _contentOverflows() {
      const frame = this.viewport.getBoundingClientRect();

      return this.groups.some((group) => {
        const content = group.querySelector(".image-with-text__content");
        const blocks = content
          ? Array.from(content.children).filter((block) => block.offsetHeight)
          : [];
        if (!blocks.length) return false;

        const rects = blocks.map((block) => block.getBoundingClientRect());
        const top = Math.min(...rects.map((rect) => rect.top));
        const bottom = Math.max(...rects.map((rect) => rect.bottom));

        return (
          top < frame.top + TEXT_CLEARANCE - 1 ||
          bottom > frame.bottom - TEXT_CLEARANCE + 1
        );
      });
    }

    // The group occupying most of the viewport is the active one.
    _setActive(progress) {
      const last = this.groups.length - 1;
      const index = Math.min(last, Math.max(0, Math.round(progress * last)));
      if (index === this.activeIndex) return;

      this.activeIndex = index;
      this.groups.forEach((group, i) => {
        group.classList.toggle("is-active", i === index);
      });
    }
  }

  function initSection(section) {
    if (!section || !section.classList?.contains(SECTION_CLASS)) return;

    const root = section.querySelector(ROOT_SELECTOR);
    if (!root) return;

    if (root._imageWithTextTrack) {
      root._imageWithTextTrack.destroy();
      root._imageWithTextTrack = null;
    }
    root._imageWithTextTrack = new ImageWithTextTrack(root);
  }

  initSection(document.currentScript?.parentElement);

  if (!window.__themeImageWithTextEvents) {
    window.__themeImageWithTextEvents = true;

    // Lenis bridge + the shared debounced ScrollTrigger.refresh on editor events / height changes (global.js)
    window.bindScrollTriggerToLenis?.();

    document.addEventListener("shopify:section:load", (event) => {
      initSection(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      event.target.querySelectorAll(ROOT_SELECTOR).forEach((root) => {
        if (!root._imageWithTextTrack) return;
        root._imageWithTextTrack.destroy();
        root._imageWithTextTrack = null;
      });
    });
  }
})();
