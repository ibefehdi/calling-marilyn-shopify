// Hosted-video controls for the Media testimonials cards. The slider itself is the
// shared section-card-slider (global.js) — this script only owns the per-card video.
// The controls follow the element's real playback state (a blocked autoplay or a pause
// by the browser shows the play icon), painted at most once a frame so a pause and play
// landing together never blink the icon. `userPaused` / `userPlayed` are the visitor's own
// choice: the viewport observer keeps a paused card paused when it comes back into view,
// and lets a card the visitor started keep playing until it leaves the view entirely.
(function () {
  // a card peeking into the container gutter is not "in view"
  const VISIBLE_RATIO = 0.25;

  const initMediaTestimonials = (section) => {
    if (!section?.classList.contains("media-testimonials-section")) return;

    const root = section.querySelector(".media-testimonials");
    if (!root) return;

    if (root._mediaTestimonialsInstance) {
      root._mediaTestimonialsInstance.destroy();
      root._mediaTestimonialsInstance = null;
    }

    const eventController = new AbortController();
    const { signal } = eventController;
    const observers = [];
    const cards = [];
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    root.querySelectorAll(".js-video-card").forEach((media) => {
      const videoEl = media.querySelector("video.js-video");
      if (!videoEl) return;

      const state = {
        videoEl,
        userPaused: reducedMotion,
        userPlayed: false,
        frame: 0,
      };
      cards.push(state);

      const isPlaying = () => !videoEl.paused;

      const render = () => {
        if (state.frame) return;
        state.frame = requestAnimationFrame(() => {
          state.frame = 0;
          media.classList.toggle("is-playing", isPlaying());
          media.classList.toggle("is-muted", videoEl.muted);
        });
      };

      // a rejected play() (autoplay blocked, low-power mode) leaves the element paused
      const play = () => {
        const attempt = videoEl.play();
        if (attempt?.catch) attempt.catch(render);
        render();
      };

      const pause = () => {
        if (isPlaying()) videoEl.pause();
        render();
      };

      ["play", "pause", "volumechange"].forEach((type) => {
        videoEl.addEventListener(type, render, { signal });
      });

      // The markup autoplays for a first paint without the script; from here the viewport
      // observer decides, or the native autoplay would still start a card that only peeks in.
      videoEl.removeAttribute("autoplay");
      // Firefox makes a bare <video> a tab stop; the card's own buttons are its controls
      videoEl.tabIndex = -1;

      media.querySelector(".js-video-play-pause")?.addEventListener(
        "click",
        () => {
          if (isPlaying()) {
            state.userPaused = true;
            state.userPlayed = false;
            pause();
          } else {
            state.userPaused = false;
            state.userPlayed = true;
            play();
          }
        },
        { signal }
      );

      media.querySelector(".js-video-sound")?.addEventListener(
        "click",
        () => {
          const nextMuted = !videoEl.muted;
          // Only one card may be audible at a time.
          if (!nextMuted) {
            cards.forEach((other) => {
              if (other !== state) other.videoEl.muted = true;
            });
          }
          videoEl.muted = nextMuted;
          if (!nextMuted && !isPlaying()) {
            state.userPaused = false;
            state.userPlayed = true;
            play();
          }
          render();
        },
        { signal }
      );

      // A card that leaves the viewport (or slides out of the track) stops playing; it
      // resumes on its return unless the visitor paused it. Only the latest entry counts: a
      // fast slide can cross both thresholds in one batch, and acting on each would pause and
      // restart the video in the same task.
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry.isIntersecting) state.userPlayed = false;
          const inView =
            entry.isIntersecting &&
            (state.userPlayed || entry.intersectionRatio >= VISIBLE_RATIO);
          if (inView && !state.userPaused) {
            if (!isPlaying()) play();
          } else {
            pause();
          }
        },
        { threshold: [0, VISIBLE_RATIO] }
      );
      observer.observe(media);
      observers.push(observer);
    });

    root._mediaTestimonialsInstance = {
      destroy() {
        eventController.abort();
        observers.forEach((observer) => observer.disconnect());
        observers.length = 0;
        cards.forEach((card) => cancelAnimationFrame(card.frame));
        cards.length = 0;
      },
    };
  };

  initMediaTestimonials(document.currentScript.parentElement);

  if (!window.__themeMediaTestimonialsEvents) {
    window.__themeMediaTestimonialsEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initMediaTestimonials(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      if (typeof event.target?.querySelectorAll !== "function") return;

      event.target.querySelectorAll(".media-testimonials").forEach((root) => {
        if (!root._mediaTestimonialsInstance) return;
        root._mediaTestimonialsInstance.destroy();
        root._mediaTestimonialsInstance = null;
      });
    });
  }
})();
