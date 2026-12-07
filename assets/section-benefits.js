/**
 * Benefits — the cards are revealed one scroll step at a time while the section is pinned.
 *
 * GSAP ScrollTrigger owns the pin and the scrub. The timeline is written in step units (one
 * unit = one scroll step), so desktop (three slots, the oldest card leaves as a fourth enters)
 * and mobile (one card at a time, all of them gone before the section is released) share the
 * same schedule. A card rests below its slot, travels up into it and later continues up and
 * out; the leaving and the arriving card share one step and one ease, but the leaving one
 * starts a third of a step earlier, so the two are in motion together and still never meet on
 * the slot. Opacity is only a short fade at the far end of that travel — the Y movement carries
 * the swap. Without GSAP or with reduced motion the cards stay laid out by CSS.
 *
 * A card owns its heading effects (data-heading-reveal-manual): they play as the card arrives
 * and reset once it is gone, so a highlight is not swept in on a card that is still hidden.
 */
(function () {
  const SECTION_CLASS = "benefits-section";
  const ROOT_SELECTOR = ".benefits";
  const DESKTOP_QUERY = "(min-width: 750px)";
  const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
  const DESKTOP_SLOTS = 3;
  // one scroll step reads as three quarters of the viewport
  const STEP_RATIO = 0.75;
  // how far below (rest) and above (gone) its slot a card sits, in % of its own height.
  // Capped: a longer flight would reach the box of the neighbouring slot (slots 2 and 3
  // overlap horizontally), so the swapping pair is kept apart by the lead below, not by distance.
  const MOTION_OFFSET = 75;
  // the moving part of a step; the remainder is the pause on the slot
  const MOTION_DURATION = 0.55;
  // how much earlier the leaving card starts than the arriving one — the gap between the two
  const ENTER_LEAD = 0.3;
  // the fade sits at the far end of the travel, so most of it is played at full opacity
  const FADE_DURATION = 0.2;
  const MOTION_EASE = "power2.inOut";
  const FADE_IN_EASE = "power1.out";
  const FADE_OUT_EASE = "power1.in";
  const HEADING_EFFECTS_SELECTOR = ".heading-reveal, .heading-accent--animate";

  class BenefitsScroll {
    constructor(root) {
      this.root = root;
      this.pin = root.querySelector(".benefits__pin");
      this.cards = Array.from(
        root.querySelectorAll("[data-benefits-item-inner]")
      );
      this.cardHeadings = this.cards.map((card) =>
        Array.from(card.querySelectorAll(HEADING_EFFECTS_SELECTOR))
      );

      this.timeline = null;
      this.trigger = null;
      // per card, the timeline span it sits on its slot; null while the cards are static
      this.slotWindows = null;
      this.desktopQuery = window.matchMedia(DESKTOP_QUERY);
      this.reduceMotionQuery = window.matchMedia(REDUCE_MOTION_QUERY);
      this._onModeChange = () => this._applyMode();

      try {
        if (this.pin && this.cards.length) {
          this.desktopQuery.addEventListener("change", this._onModeChange);
          this.reduceMotionQuery.addEventListener("change", this._onModeChange);
          this._applyMode();
        }
      } finally {
        // never leave the cards on the pre-init opacity, whatever happened above
        root.classList.add("benefits--ready");
      }
    }

    destroy() {
      this.desktopQuery.removeEventListener("change", this._onModeChange);
      this.reduceMotionQuery.removeEventListener("change", this._onModeChange);
      this._teardown();
    }

    _teardown() {
      if (this.trigger) {
        this.trigger.kill(true);
        this.trigger = null;
      }
      if (this.timeline) {
        this.timeline.kill();
        this.timeline = null;
      }
      if (window.gsap) window.gsap.set(this.cards, { clearProps: "all" });
      this.slotWindows = null;
      this.root.classList.remove("benefits--animated");
    }

    _applyMode() {
      this._teardown();

      if (
        !this.reduceMotionQuery.matches &&
        window.gsap &&
        window.ScrollTrigger
      ) {
        this._build();
      }

      this._syncHeadings();
    }

    // Mirrors the shared reveal/leave of the heading effects (global.js), driven by the
    // timeline instead of the viewport. Static cards are always on their slots.
    _syncHeadings() {
      const time = this.timeline ? this.timeline.time() : 0;

      this.cardHeadings.forEach((headings, index) => {
        const slot = this.slotWindows?.[index];
        const onSlot = !slot || (time >= slot.from && time < slot.to);

        headings.forEach((heading) => {
          if (onSlot) {
            heading.classList.remove("is-leaving");
            heading.classList.add("is-inview");
          } else if (heading.classList.contains("is-inview")) {
            heading.classList.remove("is-inview");
            heading.classList.add("is-leaving");
          }
        });
      });
    }

    _build() {
      const gsap = window.gsap;
      const ScrollTrigger = window.ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);

      const isDesktop = this.desktopQuery.matches;
      const visible = isDesktop ? DESKTOP_SLOTS : 1;
      const count = this.cards.length;
      // desktop holds the last group on screen; mobile empties the stage before releasing
      const total = isDesktop ? count : count + 1;

      // autoAlpha also hides a resting card, so it never catches pointer events off-slot
      gsap.set(this.cards, { autoAlpha: 0, yPercent: MOTION_OFFSET });

      const timeline = gsap.timeline({
        defaults: { duration: MOTION_DURATION, ease: MOTION_EASE },
      });
      const slotWindows = [];

      this.cards.forEach((card, index) => {
        // the step opens with the slot's previous card leaving; this one follows it up
        const arrivesAt = index + ENTER_LEAD;
        const leavesAt = index + visible;
        const leaves = !isDesktop || leavesAt < count;

        // the headings play once the card is fully faded in and are reset only once it is gone,
        // so they never visibly rewind on a card still travelling out
        slotWindows.push({
          from: arrivesAt + FADE_DURATION,
          to: leaves ? leavesAt + MOTION_DURATION : Infinity,
        });

        timeline.fromTo(
          card,
          { yPercent: MOTION_OFFSET },
          { yPercent: 0, immediateRender: false },
          arrivesAt
        );
        timeline.fromTo(
          card,
          { autoAlpha: 0 },
          {
            autoAlpha: 1,
            duration: FADE_DURATION,
            ease: FADE_IN_EASE,
            immediateRender: false,
          },
          arrivesAt
        );

        if (leaves) {
          timeline.to(card, { yPercent: -MOTION_OFFSET }, leavesAt);
          timeline.to(
            card,
            { autoAlpha: 0, duration: FADE_DURATION, ease: FADE_OUT_EASE },
            leavesAt + MOTION_DURATION - FADE_DURATION
          );
        }
      });

      // pads the timeline so the last step still costs a full scroll step
      timeline.to({}, { duration: 0.01 }, total);

      this.timeline = timeline;
      this.slotWindows = slotWindows;
      // no anticipatePin: it engages the pin at a PREDICTED scroll position, so a fast flick
      // drops this full-screen layer over the section above
      this.trigger = ScrollTrigger.create({
        animation: timeline,
        trigger: this.pin,
        start: "top top",
        end: () => "+=" + Math.round(total * window.innerHeight * STEP_RATIO),
        pin: this.pin,
        pinSpacing: true,
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: () => this._syncHeadings(),
        onRefresh: () => this._syncHeadings(),
      });

      this.root.classList.add("benefits--animated");

      // A trigger built after the page's first measurement (a mode switch, a section added
      // above in the editor) has to be measured again in page order with every other pin.
      window.requestScrollTriggerRefresh?.();
    }
  }

  function initSection(section) {
    if (!section || !section.classList?.contains(SECTION_CLASS)) return;

    const root = section.querySelector(ROOT_SELECTOR);
    if (!root) return;

    if (root._benefitsScroll) {
      root._benefitsScroll.destroy();
      root._benefitsScroll = null;
    }
    root._benefitsScroll = new BenefitsScroll(root);
  }

  initSection(document.currentScript?.parentElement);

  // safety net: a root the guard above could not reach must still leave the pre-init state
  document
    .querySelectorAll(ROOT_SELECTOR)
    .forEach((root) => root.classList.add("benefits--ready"));

  if (!window.__themeBenefitsEvents) {
    window.__themeBenefitsEvents = true;

    // Lenis bridge + the shared debounced ScrollTrigger.refresh on editor events / height changes (global.js)
    window.bindScrollTriggerToLenis?.();

    document.addEventListener("shopify:section:load", (event) => {
      initSection(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      event.target.querySelectorAll(ROOT_SELECTOR).forEach((root) => {
        if (!root._benefitsScroll) return;
        root._benefitsScroll.destroy();
        root._benefitsScroll = null;
      });
    });
  }
})();
