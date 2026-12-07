(function () {
  const TRANSITION_MS = 400;
  const transitionDuration = `${TRANSITION_MS}ms`;
  const transitionType = "ease-in-out";
  // visibility is discrete: transitioned with the height it stays visible until a closing panel has collapsed
  const transition = `height ${transitionDuration} ${transitionType}, opacity ${transitionDuration} ${transitionType}, visibility ${transitionDuration} ${transitionType}`;

  const ITEM_SELECTOR = ".collapsible-content-item";
  const ANSWER_SELECTOR = ".collapsible-content-item__answer";
  const TOGGLE_SELECTOR = ".collapsible-content-item__toggle";

  // A pending transitionend from the previous slide is dropped before a new one starts,
  // so rapid toggling never applies a stale end state to the running animation.
  const clearPendingSlide = (element) => {
    if (!element || !element._slideCleanup) return;
    element.removeEventListener("transitionend", element._slideCleanup);
    element._slideCleanup = null;
  };

  // transitionend also fires for opacity and bubbles up from links inside the answer,
  // so the end state is applied only for this element's own height transition.
  const onHeightEnd = (element, run) => {
    const cleanup = (event) => {
      if (event.target !== element || event.propertyName !== "height") return;
      run();
      clearPendingSlide(element);
    };

    element._slideCleanup = cleanup;
    element.addEventListener("transitionend", cleanup);
  };

  const slideUp = (element) => {
    if (!element) return;
    clearPendingSlide(element);

    const wrapper = element.firstElementChild;
    const finish = () => {
      element.style.removeProperty("transition");
      if (wrapper) wrapper.style.removeProperty("transform");
    };
    const height = element.getBoundingClientRect().height;

    element.style.height = `${height}px`;
    element.style.transition = transition;

    void element.offsetHeight;

    element.style.height = "0";
    element.style.opacity = "0";

    if (height === 0) {
      finish();
      return;
    }

    onHeightEnd(element, finish);
  };

  const slideDown = (element, maxHeight = Infinity) => {
    if (!element) return;
    clearPendingSlide(element);

    if (element.firstElementChild) {
      element.firstElementChild.style.removeProperty("transform");
    }

    const height = Math.min(element.scrollHeight, maxHeight);

    if (height <= 0) {
      element.style.removeProperty("transition");
      element.style.height = "auto";
      element.style.opacity = "1";
      return;
    }

    element.style.height = "0";
    element.style.opacity = "0";
    element.style.transition = transition;

    void element.offsetHeight;

    element.style.height = `${height}px`;
    element.style.opacity = "1";

    // an open panel settles on height: auto so it keeps reflowing with the viewport and
    // with late-loading content instead of staying clipped at the measured height
    onHeightEnd(element, () => {
      element.style.height = "auto";
      element.style.removeProperty("transition");
    });
  };

  // A row rendered open takes its open size from CSS alone, so seeding the inline open
  // state lets the first close measure the real height and animate instead of snapping.
  const seedOpenState = (answer) => {
    if (!answer) return;
    answer.style.height = "auto";
    answer.style.opacity = "1";
  };

  const trimToViewport = (answer) => {
    const scrollTop = window.scrollY;
    const rect = answer.getBoundingClientRect();
    const hiddenAbove = Math.min(Math.max(-rect.top, 0), rect.height);
    const visible = Math.max(
      Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0),
      0
    );
    if (visible >= rect.height - 1) return;

    clearPendingSlide(answer);
    answer.style.transition = "none";
    answer.style.height = `${visible}px`;
    if (!hiddenAbove) return;

    if (answer.firstElementChild) {
      answer.firstElementChild.style.transform = `translateY(-${hiddenAbove}px)`;
    }
    window.scrollTo({ top: scrollTop - hiddenAbove, behavior: "instant" });
  };

  const setExpanded = (item, isOpen) => {
    const toggle = item.querySelector(TOGGLE_SELECTOR);
    if (!toggle) return;
    toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  };

  // Selector for all natively focusable elements.
  const FOCUSABLE =
    'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

  // Enables or disables tab focus for all focusable elements inside the answer panel.
  const setAnswerFocusability = (item, isOpen) => {
    const answer = item.querySelector(ANSWER_SELECTOR);
    if (!answer) return;
    answer.querySelectorAll(FOCUSABLE).forEach((el) => {
      if (isOpen) {
        el.removeAttribute("tabindex");
      } else {
        el.setAttribute("tabindex", "-1");
      }
    });
  };

  const getStickyHeaderOffset = () => {
    const wrapper = document.querySelector("[data-sticky-type]");
    if (!wrapper || wrapper.getAttribute("data-sticky-type") === "none")
      return 0;
    const header = wrapper.closest(".shopify-section-header") || wrapper;
    return header.getBoundingClientRect().height;
  };

  const easeInOut = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const SCROLL_INTERRUPT_EVENTS = ["wheel", "touchstart", "keydown"];

  class CollapsibleContent {
    constructor(root) {
      this.root = root;
      this.items = Array.from(root.querySelectorAll(ITEM_SELECTOR));
      this.eventController = new AbortController();
      const signal = this.eventController.signal;

      this.items.forEach((item) => {
        const isOpen = item.classList.contains("active");
        setAnswerFocusability(item, isOpen);

        if (isOpen) {
          seedOpenState(item.querySelector(ANSWER_SELECTOR));
        }

        item.addEventListener("click", (event) => this._handleClick(event), {
          signal,
        });
      });
    }

    destroy() {
      this.eventController.abort();
      this._stopScrollFollow();
      this._restoreScrollAnchoring();
      this.items.forEach((item) => {
        clearPendingSlide(item.querySelector(ANSWER_SELECTOR));
      });
      this.items = [];
    }

    _suspendScrollAnchoring() {
      const root = document.documentElement;
      if (this._anchoringTimer) {
        clearTimeout(this._anchoringTimer);
      } else {
        this._previousAnchor = root.style.overflowAnchor;
        root.style.overflowAnchor = "none";
      }
      this._anchoringTimer = setTimeout(
        () => this._restoreScrollAnchoring(),
        TRANSITION_MS * 2
      );
    }

    _restoreScrollAnchoring() {
      if (!this._anchoringTimer) return;
      clearTimeout(this._anchoringTimer);
      this._anchoringTimer = null;
      document.documentElement.style.overflowAnchor = this._previousAnchor;
    }

    _keepRowInView(toggle, collapsingAbove) {
      if (!toggle) return;

      const offset = getStickyHeaderOffset();
      const startTop = toggle.getBoundingClientRect().top;
      if (startTop - collapsingAbove >= offset) return;
      if (startTop >= 0 && collapsingAbove === 0) return;

      const base = Math.min(startTop, offset);
      const interrupt = new AbortController();
      const startTime = performance.now();

      SCROLL_INTERRUPT_EVENTS.forEach((type) => {
        window.addEventListener(type, () => this._stopScrollFollow(), {
          passive: true,
          signal: interrupt.signal,
        });
      });

      const step = (now) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / TRANSITION_MS, 1);
        const floor = base + (offset - base) * easeInOut(progress);
        const shortfall = floor - toggle.getBoundingClientRect().top;

        if ((progress === 1 && shortfall < 1) || elapsed > TRANSITION_MS * 2) {
          this._stopScrollFollow();
          return;
        }

        if (shortfall > 0) {
          window.scrollTo({
            top: window.scrollY - shortfall,
            behavior: "instant",
          });
        }
        this._scrollFollow.frame = requestAnimationFrame(step);
      };

      this._scrollFollow = {
        frame: requestAnimationFrame(step),
        cleanup: () => interrupt.abort(),
      };
    }

    _stopScrollFollow() {
      if (!this._scrollFollow) return;
      cancelAnimationFrame(this._scrollFollow.frame);
      this._scrollFollow.cleanup();
      this._scrollFollow = null;
    }

    // slideUp runs before the state is dropped, so the panel is still measurable.
    _closeItem(item, answer) {
      slideUp(answer);
      item.classList.remove("active");
      item.removeAttribute("data-default-opened");
      setExpanded(item, false);
      setAnswerFocusability(item, false);
    }

    _openItem(item, answer, maxHeight) {
      this.items.forEach((other) => {
        if (other === item || !other.classList.contains("active")) return;
        this._closeItem(other, other.querySelector(ANSWER_SELECTOR));
      });

      item.classList.add("active");
      slideDown(answer, maxHeight);
      setExpanded(item, true);
      setAnswerFocusability(item, true);
    }

    // Theme editor: a selected row opens
    open(item) {
      if (!item || item.classList.contains("active")) return;
      const answer = item.querySelector(ANSWER_SELECTOR);
      if (answer) this._openItem(item, answer);
    }

    _toggle(item) {
      const answer = item.querySelector(ANSWER_SELECTOR);
      if (!answer) return;

      const isOpen = item.classList.contains("active");
      const closing = (
        isOpen
          ? [item]
          : this.items.filter((other) => other.classList.contains("active"))
      )
        .map((other) => other.querySelector(ANSWER_SELECTOR))
        .filter(Boolean);

      this._stopScrollFollow();
      this._suspendScrollAnchoring();
      if (window.lenis && window.lenis.isScrolling === "smooth") {
        window.lenis.reset();
      }

      closing.forEach(trimToViewport);

      const collapsingAbove = (node) =>
        closing.reduce((sum, closingAnswer) => {
          const isAbove =
            closingAnswer.compareDocumentPosition(node) &
            Node.DOCUMENT_POSITION_FOLLOWING;
          return isAbove
            ? sum + closingAnswer.getBoundingClientRect().height
            : sum;
        }, 0);

      const toggle = item.querySelector(TOGGLE_SELECTOR);
      if (toggle) this._keepRowInView(toggle, collapsingAbove(toggle));

      if (isOpen) {
        this._closeItem(item, answer);
      } else {
        const maxHeight =
          window.innerHeight -
          answer.getBoundingClientRect().top +
          collapsingAbove(answer);
        this._openItem(item, answer, maxHeight);
      }
    }

    // Clicks on links inside the answer must not collapse the row.
    _handleClick(event) {
      if (event.target && event.target.closest("a")) return;
      this._toggle(event.currentTarget);
    }
  }

  // The theme editor can both re-execute this script and fire shopify:section:load for
  // the same DOM, so init tears the previous instance down before binding again.
  const initCollapsibleContent = (section) => {
    if (!section || !section.classList) return;
    if (!section.classList.contains("collapsible-content-section")) return;

    const root = section.querySelector(".collapsible-content");
    if (!root) return;

    if (root._collapsibleContentInstance) {
      root._collapsibleContentInstance.destroy();
      root._collapsibleContentInstance = null;
    }

    root._collapsibleContentInstance = new CollapsibleContent(root);
  };

  const destroyCollapsibleContent = (section) => {
    if (!section || !section.querySelectorAll) return;

    section.querySelectorAll(".collapsible-content").forEach((root) => {
      if (!root._collapsibleContentInstance) return;
      root._collapsibleContentInstance.destroy();
      root._collapsibleContentInstance = null;
    });
  };

  // document.currentScript is null when the editor re-runs this file outside its own
  // execution, so fall back to every section on the page.
  const currentSection =
    document.currentScript && document.currentScript.parentElement;

  if (currentSection) {
    initCollapsibleContent(currentSection);
  } else {
    document
      .querySelectorAll(".collapsible-content-section")
      .forEach(initCollapsibleContent);
  }

  if (!window.__themeCollapsibleContentEvents) {
    window.__themeCollapsibleContentEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initCollapsibleContent(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      destroyCollapsibleContent(event.target);
    });

    document.addEventListener("shopify:block:select", (event) => {
      const item = event.target?.closest?.(ITEM_SELECTOR);
      const root = item?.closest(".collapsible-content");
      root?._collapsibleContentInstance?.open(item);
    });
  }
})();
