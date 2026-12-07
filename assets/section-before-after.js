if (!customElements.get("before-after-image-slider")) {
  customElements.define(
    "before-after-image-slider",
    class BeforeAfterImageSlider extends HTMLElement {
      constructor() {
        super();
        this.hasAnimated = false;
        this.isAnimating = false;
        // compare position in %, mirrored into --before-after-value
        this.compareValue = 50;
      }

      connectedCallback() {
        this.mediaWrapper = this.querySelector("[data-media-wrapper]");
        this.inputSlider = this.querySelector("[data-input-slider]");

        if (!this.mediaWrapper || !this.inputSlider) return;

        this._syncValue = this.syncValue.bind(this);
        this._trackHandleHover = this.trackHandleHover.bind(this);
        this._clearHandleHover = this.clearHandleHover.bind(this);

        this.inputSlider.addEventListener("input", this._syncValue);
        this.inputSlider.addEventListener("pointerdown", this._syncValue);
        this.mediaWrapper.addEventListener(
          "pointermove",
          this._trackHandleHover
        );
        this.mediaWrapper.addEventListener(
          "pointerleave",
          this._clearHandleHover
        );

        this.syncValue();
        this.setupIntersectionObserver();
      }

      disconnectedCallback() {
        if (this.inputSlider) {
          this.inputSlider.removeEventListener("input", this._syncValue);
          this.inputSlider.removeEventListener("pointerdown", this._syncValue);
        }
        if (this.mediaWrapper) {
          this.mediaWrapper.removeEventListener(
            "pointermove",
            this._trackHandleHover
          );
          this.mediaWrapper.removeEventListener(
            "pointerleave",
            this._clearHandleHover
          );
        }
        if (this.intersectionObserver) {
          this.intersectionObserver.disconnect();
        }
      }

      setCompareValue(value) {
        this.compareValue = value;
        this.mediaWrapper.style.setProperty(
          "--before-after-value",
          String(value)
        );
      }

      syncValue() {
        if (this.isAnimating) return;

        const value =
          (Number(this.inputSlider.value) - Number(this.inputSlider.min)) /
          (Number(this.inputSlider.max) - Number(this.inputSlider.min));

        this.setCompareValue(Math.round(value * 100));
      }

      // the handle is pointer-events: none (the range input owns the drag), so
      // proximity to the divider stands in for hovering it
      trackHandleHover(event) {
        if (event.pointerType && event.pointerType !== "mouse") return;

        const rect = this.mediaWrapper.getBoundingClientRect();
        if (!rect.width) return;

        const dividerX = rect.left + (rect.width * this.compareValue) / 100;
        const isNear = Math.abs(event.clientX - dividerX) <= 40;

        this.mediaWrapper.classList.toggle("is-handle-hover", isNear);
      }

      clearHandleHover() {
        this.mediaWrapper.classList.remove("is-handle-hover");
      }

      animateSlider() {
        if (this.hasAnimated) return;

        this.hasAnimated = true;
        this.isAnimating = true;

        this.mediaWrapper.style.setProperty("--before-after-duration", "0.5s");

        setTimeout(() => this.setCompareValue(40), 100);
        setTimeout(() => this.setCompareValue(60), 600);
        setTimeout(() => this.setCompareValue(50), 1100);

        setTimeout(() => {
          this.mediaWrapper.style.setProperty("--before-after-duration", "0s");
          this.inputSlider.value = "50";
          this.isAnimating = false;
        }, 1600);
      }

      setupIntersectionObserver() {
        if (!window.IntersectionObserver) return;

        this.intersectionObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting && !this.hasAnimated) {
                setTimeout(() => this.animateSlider(), 300);
                this.intersectionObserver.disconnect();
              }
            });
          },
          { threshold: 0.5 }
        );

        this.intersectionObserver.observe(this);
      }
    }
  );
}
