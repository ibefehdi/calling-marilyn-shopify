(function () {
  const initVideoBanner = (section) => {
    if (!section?.classList.contains("video-banner-section")) return;

    const wrapper = section.querySelector(".video-banner");
    if (!wrapper) return;

    if (wrapper._videoBannerInstance) {
      wrapper._videoBannerInstance.destroy();
      wrapper._videoBannerInstance = null;
    }

    const eventController = new AbortController();
    let autoplayObserver = null;

    const autoplay = wrapper.dataset.autoplay === "true";
    const showPlayPause = wrapper.dataset.showPlayPause === "true";
    const showSound = wrapper.dataset.showSound === "true";

    const videoEl = wrapper.querySelector("video.js-video");
    const iframeEl = wrapper.querySelector(
      "iframe.js-youtube, iframe.js-vimeo"
    );
    const isYoutube = iframeEl?.classList.contains("js-youtube");
    const isVimeo = iframeEl?.classList.contains("js-vimeo");

    let isPlaying = autoplay;
    let isMuted = true;
    // Whether the video plays when in view: autoplay, then the button. A pause from the button sticks.
    let isPlayRequested = autoplay;

    const updateState = () => {
      wrapper.classList.toggle("is-playing", isPlaying);
      wrapper.classList.toggle("is-muted", isMuted);
    };

    const vimeoPost = (method, value) => {
      if (!iframeEl) return;
      const data = { method };
      if (value !== undefined) data.value = value;
      iframeEl.contentWindow.postMessage(JSON.stringify(data), "*");
    };

    const playVideo = () => {
      if (videoEl) {
        videoEl.play().catch((err) => {
          // A pause interrupting play() is expected; a blocked autoplay leaves the video paused.
          if (err.name === "NotAllowedError") {
            isPlaying = false;
            updateState();
            return;
          }
          if (err.name !== "AbortError")
            console.error("Video play error:", err);
        });
      } else if (isYoutube && iframeEl) {
        iframeEl.contentWindow.postMessage(
          '{"event":"command","func":"playVideo","args":""}',
          "*"
        );
      } else if (isVimeo) {
        vimeoPost("play");
      }
      isPlaying = true;
      updateState();
    };

    const pauseVideo = () => {
      if (videoEl) {
        videoEl.pause();
      } else if (isYoutube && iframeEl) {
        iframeEl.contentWindow.postMessage(
          '{"event":"command","func":"pauseVideo","args":""}',
          "*"
        );
      } else if (isVimeo) {
        vimeoPost("pause");
      }
      isPlaying = false;
      updateState();
    };

    const muteVideo = () => {
      if (videoEl) {
        videoEl.muted = true;
      } else if (isYoutube && iframeEl) {
        iframeEl.contentWindow.postMessage(
          '{"event":"command","func":"mute","args":""}',
          "*"
        );
      } else if (isVimeo) {
        vimeoPost("setMuted", true);
      }
      isMuted = true;
      updateState();
    };

    const unmuteVideo = () => {
      if (videoEl) {
        videoEl.muted = false;
      } else if (isYoutube && iframeEl) {
        iframeEl.contentWindow.postMessage(
          '{"event":"command","func":"unMute","args":""}',
          "*"
        );
        iframeEl.contentWindow.postMessage(
          '{"event":"command","func":"playVideo","args":""}',
          "*"
        );
      } else if (isVimeo) {
        vimeoPost("setMuted", false);
      }
      isMuted = false;
      updateState();
    };

    if (showPlayPause) {
      const playPauseBtn = wrapper.querySelector(".js-video-play-pause");
      if (playPauseBtn) {
        playPauseBtn.addEventListener(
          "click",
          () => {
            if (isPlaying) {
              pauseVideo();
              isPlayRequested = false;
            } else {
              playVideo();
              isPlayRequested = true;
            }
          },
          { signal: eventController.signal }
        );
      }
    }

    if (showSound) {
      const soundBtn = wrapper.querySelector(".js-video-sound");
      if (soundBtn) {
        soundBtn.addEventListener(
          "click",
          () => {
            if (isMuted) {
              unmuteVideo();
            } else {
              muteVideo();
            }
          },
          { signal: eventController.signal }
        );
      }
    }

    // Without looping the video stops at its end, and the button shows play again.
    videoEl?.addEventListener(
      "ended",
      () => {
        isPlaying = false;
        isPlayRequested = false;
        updateState();
      },
      { signal: eventController.signal }
    );

    const initAutoplayObserver = () => {
      autoplayObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (isPlayRequested) playVideo();
          } else {
            pauseVideo();
          }
        });
      });
      autoplayObserver.observe(section);
    };

    updateState();
    initAutoplayObserver();

    wrapper._videoBannerInstance = {
      destroy() {
        eventController.abort();
        if (autoplayObserver) {
          autoplayObserver.disconnect();
          autoplayObserver = null;
        }
      },
    };
  };

  // document.currentScript is null when the editor re-runs this file outside its own
  // execution, so fall back to every section on the page.
  const currentSection =
    document.currentScript && document.currentScript.parentElement;

  if (currentSection) {
    initVideoBanner(currentSection);
  } else {
    document.querySelectorAll(".video-banner-section").forEach(initVideoBanner);
  }

  if (!window.__themeVideoBannerEvents) {
    window.__themeVideoBannerEvents = true;

    document.addEventListener("shopify:section:load", (event) => {
      initVideoBanner(event.target);
    });

    document.addEventListener("shopify:section:unload", (event) => {
      event.target.querySelectorAll(".video-banner").forEach((wrapper) => {
        if (!wrapper._videoBannerInstance) return;
        wrapper._videoBannerInstance.destroy();
        wrapper._videoBannerInstance = null;
      });
    });
  }
})();
