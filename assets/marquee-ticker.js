// Seamless marquee custom element.
// A CSS keyframe defines one loop of the row; the script pauses that animation and
// advances its currentTime itself every frame, at a rate hover ramps down to 0 and
// back. The engine's playbackRate is never touched: WebKit re-anchors a running
// accelerated animation on every rate change, which can make the row jump on resume.
//
// Expected markup (see sections/ticker.liquid, announcement-bar.liquid, logo-list.liquid):
//   <marquee-ticker data-speed data-stop-on-hover [data-pause-target] [data-constant-pace] style="--marquee-direction:…">
//     <div class="marquee__wrapper">
//       <div class="marquee__content">
//         <div class="marquee__items">…content rendered once…</div>
//       </div>
//     </div>
//   </marquee-ticker>

(() => {
  const RAMP_DURATION = 500;
  const ANIMATION_NAME = "marquee-motion";
  // Global pace: every loop runs 23/16 longer, so a speed of 15 moves the way
  // 8 did before ((31 - 8) / (31 - 15)).
  const PACE = 23 / 16;
  // data-constant-pace only: row width (px) the pace is tuned for; wider rows
  // move faster by sqrt(width / REFERENCE_WIDTH).
  const REFERENCE_WIDTH = 1000;
  const SHIFT_DURATION = 400;
  // A long frame (background tab, main-thread stall) advances the row by at most
  // this much, so it never leaps forward when the frames come back.
  const MAX_FRAME_STEP = 100;
  // Keeps a focus shift off the loop boundary, where the focused item and its
  // copy swap places.
  const BOUNDARY_GUARD = 0.5;
  // smoothstep — ease-in-out so the speed change has no hard edges
  const easing = (t) => t * t * (3 - 2 * t);

  // Animate a value from -> to over duration and expose the live value + a cancel handle.
  function animateValue({ from, to, duration, onUpdate, onComplete }) {
    const start = performance.now();
    let current = from;
    let cancelled = false;

    const frame = (now) => {
      if (cancelled) return;
      const progress = Math.min((now - start) / duration, 1);
      current = from + (to - from) * easing(progress);
      onUpdate(current);
      if (progress < 1) requestAnimationFrame(frame);
      else if (onComplete) onComplete();
    };
    requestAnimationFrame(frame);

    return {
      get current() {
        return current;
      },
      cancel() {
        cancelled = true;
      },
    };
  }

  function debounce(fn, wait) {
    let timer;
    const debounced = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
    debounced.cancel = () => clearTimeout(timer);
    return debounced;
  }

  class MarqueeTicker extends HTMLElement {
    #wrapper = null;
    #content = null;
    #items = null;
    #template = null; // pristine single item, captured once, survives re-connects
    #baseDirection = null; // direction the setting asks for; RTL mirrors it
    #generation = 0; // invalidates in-flight async builds when the element re-connects
    #hoverTarget = null;
    #rate = 1; // share of the full speed the row moves at
    #ramp = null; // rate ramp handle
    #shift = null; // focus shift handle
    #stopHolds = new Set(); // reasons currently holding the row still (hover, focus)
    #containerWidth = null;
    #itemWidth = null;
    #itemsObserver = null;
    #cachedAnimation = null;
    #frame = null;
    #lastFrame = null;
    #inView = false;
    #viewObserver = null;
    #motionQuery = window.matchMedia("(prefers-reduced-motion: no-preference)");

    async connectedCallback() {
      this.#wrapper = this.querySelector(".marquee__wrapper");
      this.#content = this.querySelector(".marquee__content");
      if (!this.#wrapper || !this.#content) return;

      // headings set up before this point (a re-connect, or this script loading
      // after the section) go back to their own markup before the row reuses it
      window.destroyHeadingEffects?.(this);

      if (!this.#template) {
        const firstItem = this.#content.querySelector(".marquee__items");
        if (!firstItem) return;
        this.#template = firstItem.cloneNode(true);
      }

      if (this.#baseDirection === null) {
        this.#baseDirection =
          this.style.getPropertyValue("--marquee-direction").trim() || "normal";
      }
      const isRtlPage = document.documentElement.dir === "rtl";
      this.style.setProperty(
        "--marquee-direction",
        isRtlPage
          ? this.#baseDirection === "reverse"
            ? "normal"
            : "reverse"
          : this.#baseDirection
      );

      const generation = ++this.#generation;
      this.#reset();

      // Fonts change item widths, which changes how many copies fill the row —
      // measure only once they are ready to avoid a re-fill/jump on swap.
      if (document.fonts && document.fonts.status !== "loaded") {
        try {
          await document.fonts.ready;
        } catch (e) {
          // ignore
        }
      }
      if (!this.isConnected || generation !== this.#generation) return;

      const { copies } = this.#queryCopies();

      this.#addCopies(copies - 1);
      this.#duplicateContent();
      this.#setSpeed(copies);
      this.#animation?.pause();

      window.addEventListener("resize", this.#onResize);

      // The row only advances while it is on screen and motion is allowed.
      this.#viewObserver = new IntersectionObserver(([entry]) => {
        this.#inView = entry.isIntersecting;
        this.#updateLoop();
      });
      this.#viewObserver.observe(this);
      this.#motionQuery.addEventListener("change", this.#updateLoop);

      // A section added in the Theme Editor injects its stylesheet alongside its
      // markup, so the first measurement can land before the item widths exist —
      // that under-measures the item and overfills the row. Re-measure whenever
      // the item actually resizes (late CSS, font swap, image load).
      this.#itemsObserver = new ResizeObserver(this.#onItemsResize);
      this.#itemsObserver.observe(this.#items);

      if (
        this.dataset.stopOnHover === "true" &&
        window.matchMedia("(hover: hover)").matches
      ) {
        this.#hoverTarget =
          (this.dataset.pauseTarget &&
            this.closest(this.dataset.pauseTarget)) ||
          this;
        this.#hoverTarget.addEventListener(
          "pointerenter",
          this.#onPointerEnter
        );
        this.#hoverTarget.addEventListener(
          "pointerleave",
          this.#onPointerLeave
        );
      }

      // Keyboard focus holds the row too, whatever the hover setting says: a link
      // that keeps moving away can't be read or activated without a pointer.
      this.addEventListener("focusin", this.#onFocusIn);
      this.addEventListener("focusout", this.#onFocusOut);
      this.addEventListener("scroll", this.#onScroll);
    }

    disconnectedCallback() {
      window.removeEventListener("resize", this.#onResize);
      this.#onResize.cancel();
      this.#itemsObserver?.disconnect();
      this.#itemsObserver = null;
      this.#viewObserver?.disconnect();
      this.#viewObserver = null;
      this.#inView = false;
      this.#motionQuery.removeEventListener("change", this.#updateLoop);
      this.#updateLoop();
      if (this.#hoverTarget) {
        this.#hoverTarget.removeEventListener(
          "pointerenter",
          this.#onPointerEnter
        );
        this.#hoverTarget.removeEventListener(
          "pointerleave",
          this.#onPointerLeave
        );
        this.#hoverTarget = null;
      }
      this.removeEventListener("focusin", this.#onFocusIn);
      this.removeEventListener("focusout", this.#onFocusOut);
      this.removeEventListener("scroll", this.#onScroll);
      this.#stopHolds.clear();
      this.#ramp?.cancel();
      this.#ramp = null;
      this.#shift?.cancel();
      this.#shift = null;
    }

    #reset() {
      this.#ramp?.cancel();
      this.#ramp = null;
      this.#shift?.cancel();
      this.#shift = null;
      this.#stopHolds.clear();
      this.#rate = 1;
      this.#contentClone?.remove();
      this.#content.replaceChildren(this.#template.cloneNode(true));
      this.#items = this.#content.firstElementChild;
      window.initHeadingEffects?.(this.#items);
      this.style.removeProperty("--marquee-speed");
    }

    // Cached: the loop reads it every frame. A cancelled CSS animation (speed
    // reset, reduced motion) turns idle, and the next read picks up its successor.
    get #animation() {
      if (
        !this.#cachedAnimation ||
        this.#cachedAnimation.playState === "idle"
      ) {
        this.#cachedAnimation =
          this.#wrapper
            ?.getAnimations()
            .find((item) => item.animationName === ANIMATION_NAME) ?? null;
      }
      return this.#cachedAnimation;
    }

    #updateLoop = () => {
      const shouldRun = this.#inView && this.#motionQuery.matches;
      if (shouldRun && this.#frame === null) {
        this.#lastFrame = null;
        this.#frame = requestAnimationFrame(this.#tick);
      } else if (!shouldRun && this.#frame !== null) {
        cancelAnimationFrame(this.#frame);
        this.#frame = null;
      }
    };

    #tick = (now) => {
      this.#frame = requestAnimationFrame(this.#tick);
      const last = this.#lastFrame;
      this.#lastFrame = now;

      const animation = this.#animation;
      if (!animation) return;
      if (animation.playState !== "paused") animation.pause();
      if (last === null || this.#rate === 0) return;

      animation.currentTime +=
        Math.min(now - last, MAX_FRAME_STEP) * this.#rate;
    };

    #onPointerEnter = () => this.#hold("hover");
    #onPointerLeave = () => this.#release("hover");

    // Keyboard focus only: a click or tap on an item link focuses it too, and
    // stopping the row on every tap (or on a focus the back button restores)
    // would read as the ticker freezing on its own. Focus stops the row at once
    // rather than easing out, so the item it reveals stays where it lands.
    #onFocusIn = (event) => {
      if (!event.target?.matches?.(":focus-visible")) return;
      this.#stopHolds.add("focus");
      this.#ramp?.cancel();
      this.#ramp = null;
      this.#rate = 0;
      this.#bringIntoView(event.target);
    };

    #onFocusOut = (event) => {
      if (event.relatedTarget && this.contains(event.relatedTarget)) return;
      // Focusing an item that sits outside the visible row scrolls this
      // overflow container; reset it so the row keeps its position.
      this.scrollLeft = 0;
      this.#release("focus");
    };

    // The browser scrolls this overflow container to a focused item; while the
    // row moves, the shift in #bringIntoView owns that instead. Scroll events run
    // before paint, so the browser's own scroll never shows.
    #onScroll = () => {
      if (this.scrollLeft && this.#animation) this.scrollLeft = 0;
    };

    // Moves the row by the shortest distance that shows the focused item in full,
    // clear of the scroll-padding edges.
    #bringIntoView(target) {
      const animation = this.#animation;
      if (animation) this.scrollLeft = 0;
      const box = this.getBoundingClientRect();
      const style = getComputedStyle(this);
      const inset = (value) =>
        (parseFloat(value) || 0) * (value.endsWith("%") ? box.width / 100 : 1);
      let start = box.left + inset(style.scrollPaddingLeft);
      let end = box.right - inset(style.scrollPaddingRight);

      const item = target.closest(".marquee__items > *") ?? target;
      let rect = item.getBoundingClientRect();
      if (rect.width > end - start) {
        start = box.left;
        end = box.right;
      }
      if (rect.width > end - start) rect = target.getBoundingClientRect();

      let offset = 0;
      if (rect.left < start || rect.width > end - start) {
        offset = start - rect.left;
      } else if (rect.right > end) {
        offset = end - rect.right;
      }
      if (Math.abs(offset) < 1) return;

      // Reduced motion: the row stands still, so scroll it. The browser's own
      // focus scroll skips an item that is only partly out of view.
      if (!animation) {
        this.scrollLeft -= offset;
        return;
      }

      const clone = this.#contentClone;
      if (!clone) return;
      const { duration, direction } = animation.effect.getComputedTiming();
      const distance =
        clone.getBoundingClientRect().left -
        this.#content.getBoundingClientRect().left;
      if (!duration || !distance) return;

      // Within one loop the original items cover every position the row can
      // show, so the target time stays in the current loop: past its boundary
      // the focused item would trade places with its hidden copy.
      const current = animation.currentTime;
      const loopStart = Math.floor(current / duration) * duration;
      const sign = direction === "reverse" ? 1 : -1;
      const goal = Math.min(
        Math.max(
          current + (sign * offset * duration) / distance,
          loopStart + BOUNDARY_GUARD
        ),
        loopStart + duration - BOUNDARY_GUARD
      );

      this.#shift?.cancel();
      let applied = 0;
      this.#shift = animateValue({
        from: 0,
        to: goal - current,
        duration: SHIFT_DURATION,
        onUpdate: (value) => {
          const live = this.#animation;
          if (live) live.currentTime += value - applied;
          applied = value;
        },
        onComplete: () => {
          this.#shift = null;
        },
      });
    }

    #hold(reason) {
      this.#stopHolds.add(reason);
      this.#rampTo(0);
    }

    #release(reason) {
      if (!this.#stopHolds.delete(reason)) return;
      if (this.#stopHolds.size === 0) this.#rampTo(1);
    }

    #rampTo(target) {
      this.#ramp?.cancel();
      this.#ramp = animateValue({
        from: this.#rate,
        to: target,
        duration: RAMP_DURATION,
        onUpdate: (value) => {
          this.#rate = value;
        },
        onComplete: () => {
          this.#ramp = null;
        },
      });
    }

    #setSpeed(copies) {
      // ticker_speed 1..30 (30 = fastest). Invert to a factor; more copies =>
      // longer loop, so sqrt keeps the perceived speed close across widths.
      const speed = Number(this.dataset.speed) || 15;
      const speedFactor = (31 - speed) * 1.5 * PACE;
      let duration = Math.sqrt(copies) * speedFactor;

      // The copies-based duration is fixed once one item outgrows the row, so
      // long content speeds up with its length. Constant pace derives the
      // duration from the distance one loop travels instead.
      if (this.dataset.constantPace === "true") {
        const gap = parseFloat(getComputedStyle(this.#wrapper).columnGap) || 0;
        const distance = this.#content.getBoundingClientRect().width + gap;
        const velocity =
          Math.sqrt(this.#containerWidth * REFERENCE_WIDTH) / speedFactor;
        if (velocity > 0) duration = distance / velocity;
      }

      this.style.setProperty("--marquee-speed", `${duration}s`);
    }

    #queryCopies() {
      const rootWidth = this.getBoundingClientRect().width;
      const itemWidth = this.#items
        ? this.#items.getBoundingClientRect().width
        : 0;
      const widthChanged = this.#containerWidth !== rootWidth;
      const itemChanged = this.#itemWidth !== itemWidth;
      this.#containerWidth = rootWidth;
      this.#itemWidth = itemWidth;

      return {
        copies: itemWidth === 0 ? 1 : Math.ceil(rootWidth / itemWidth),
        widthChanged,
        itemChanged,
      };
    }

    // Copies come from the pristine template: the heading effects (global.js)
    // rewrite a heading's markup and keep its state in JS, so a clone of the live
    // row would carry a split heading with nothing left to reveal it.
    #addCopies(count) {
      if (!this.#items || count < 1) return;
      for (let i = 0; i < count; i++) {
        const copy = this.#cloneHidden(this.#template);
        this.#content.appendChild(copy);
        window.initHeadingEffects?.(copy);
      }
    }

    // Copies are aria-hidden duplicates, so their links/buttons must leave the
    // tab order — otherwise keyboard focus lands on content screen readers skip.
    #cloneHidden(node) {
      const clone = node.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      // shared re-keying helper (src/js/global.js): a cloned inline svg keeps its
      // defs ids, and url(#id) would resolve to the original's clipPath
      window.uniquifySvgIds?.(clone);
      clone
        .querySelectorAll(
          "a[href], button, input, select, textarea, [tabindex]"
        )
        .forEach((item) => item.setAttribute("tabindex", "-1"));
      return clone;
    }

    #removeNode(node) {
      if (!node) return;
      window.destroyHeadingEffects?.(node);
      node.remove();
    }

    #removeCopies(count) {
      // Always keep at least one item block in the content.
      const removable = Math.min(count, this.#content.children.length - 1);
      for (let i = 0; i < removable; i++) {
        this.#removeNode(this.#content.lastElementChild);
      }
    }

    get #contentClone() {
      const last = this.#wrapper.lastElementChild;
      return this.#content !== last ? last : null;
    }

    // The seamless half: a full copy of the content trailing the original.
    #duplicateContent() {
      this.#removeNode(this.#contentClone);
      const duplicate = this.#content.cloneNode(false);
      duplicate.setAttribute("aria-hidden", "true");
      for (let i = 0; i < this.#content.children.length; i++) {
        duplicate.appendChild(this.#cloneHidden(this.#template));
      }
      this.#wrapper.appendChild(duplicate);
      window.initHeadingEffects?.(duplicate);
    }

    #onResize = debounce(() => this.#syncLayout(), 250);

    // Item size changes are discrete (late editor CSS, font swap, image load)
    // and can land right after the animation starts — apply them in the same
    // frame, not 250ms later, so the restart happens before the row visibly
    // moves and never reads as a speed change + snap back.
    #onItemsResize = () => {
      this.#onResize.cancel();
      this.#syncLayout();
    };

    #syncLayout() {
      if (!this.isConnected || !this.#items) return;

      const { copies, widthChanged, itemChanged } = this.#queryCopies();
      if (!widthChanged && !itemChanged) return;

      const current = this.#content.children.length;
      if (copies > current) this.#addCopies(copies - current);
      else if (copies < current) this.#removeCopies(current - copies);

      this.#duplicateContent();
      this.#setSpeed(copies);
      this.#restartAnimation();
    }

    #restartAnimation() {
      this.#ramp?.cancel();
      this.#ramp = null;
      this.#shift?.cancel();
      this.#shift = null;
      this.#rate = this.#stopHolds.size > 0 ? 0 : 1;
      requestAnimationFrame(() => {
        const animation = this.#animation;
        if (animation) animation.currentTime = 0;
      });
    }
  }

  if (!customElements.get("marquee-ticker")) {
    customElements.define("marquee-ticker", MarqueeTicker);
  }
})();
