/*
 * ------------ Theme Common JS ------------
 */

if (typeof window.Shopify == "undefined") {
  window.Shopify = {};
}

// Swiper labels the controls of every slider itself, in English; this runs before any
// slider of the theme is created, so they all take the storefront language instead.
if (typeof Swiper !== "undefined" && window.sliderStrings) {
  Swiper.extendDefaults({
    a11y: {
      prevSlideMessage: window.sliderStrings.previous,
      nextSlideMessage: window.sliderStrings.next,
      firstSlideMessage: window.sliderStrings.first,
      lastSlideMessage: window.sliderStrings.last,
      paginationBulletMessage: window.sliderStrings.goToSlide.replace(
        "[index]",
        "{{index}}"
      ),
    },
  });
}

const PUB_SUB_EVENTS = {
  cartUpdate: "cart-update",
  quantityUpdate: "quantity-update",
  variantChange: "variant-change",
  cartError: "cart-error",
};

let subscribers = {};

function subscribe(eventName, callback) {
  if (subscribers[eventName] === undefined) {
    subscribers[eventName] = [];
  }

  subscribers[eventName] = [...subscribers[eventName], callback];

  return function unsubscribe() {
    subscribers[eventName] = subscribers[eventName].filter((cb) => {
      return cb !== callback;
    });
  };
}

function publish(eventName, data) {
  if (subscribers[eventName]) {
    subscribers[eventName].forEach((callback) => {
      callback(data);
    });
  }
}

// The arrows appear on hover. A disabled arrow stays out of the way until the visitor
// actually uses the arrows — from then on it is rendered (dimmed) so a stray click hits
// the button instead of the card behind it. Leaving the slider resets that state and
// drops focus, so the next hover starts clean again. `scopeEl` is the hover area when it is not
// the card slider's container (the product media slider passes its own track).
function initSectionSliderNavReveal(sliderEl, prevBtn, nextBtn, scopeEl) {
  const scope =
    scopeEl || (nextBtn || prevBtn)?.closest(".section-card-container-inner");
  if (!scope) return;

  const buttons = [prevBtn, nextBtn].filter(Boolean);
  const engage = () => scope.classList.add("is-nav-engaged");
  const release = () => {
    scope.classList.remove("is-nav-engaged");
    const focused = document.activeElement;
    if (
      focused &&
      scope.contains(focused) &&
      typeof focused.blur === "function"
    ) {
      focused.blur();
    }
  };

  buttons.forEach((button) => {
    button.addEventListener("pointerdown", engage);
    button.addEventListener("focus", engage);
  });
  scope.addEventListener("mouseleave", release);

  sliderEl._cardSliderNavTeardown = () => {
    buttons.forEach((button) => {
      button.removeEventListener("pointerdown", engage);
      button.removeEventListener("focus", engage);
    });
    scope.removeEventListener("mouseleave", release);
    scope.classList.remove("is-nav-engaged");
    sliderEl._cardSliderNavTeardown = null;
  };
}

// Swiper's own scrollOnFocus moves the focused slide to the start even when it is already in
// view. Instead, a keyboard focus on a card outside the view slides the track by the fewest
// slides that bring it in; a pointer focus never moves it.
function initSectionSliderFocus(sliderEl) {
  const swiper = sliderEl.swiper;
  if (!swiper) return;

  const clip = sliderEl.closest("[data-section-has-card-slider='true']");

  // The browser scrolls a clipping ancestor to the focused card; the track owns the offset.
  // That scroll lands after focusin, so the reset repeats on the next frame, before paint.
  const resetScroll = () => {
    for (let el = sliderEl; el; el = el === clip ? null : el.parentElement) {
      if (el.scrollLeft) el.scrollLeft = 0;
    }
  };

  const onFocusIn = (event) => {
    if (!event.target.matches(":focus-visible")) return;

    const slide = swiper.slides.find((el) => el.contains(event.target));
    if (!slide) return;

    resetScroll();
    requestAnimationFrame(resetScroll);

    const index = swiper.slides.indexOf(slide);
    const perView = Math.max(
      1,
      Math.floor(swiper.slidesPerViewDynamic("current", true))
    );
    const first = swiper.activeIndex;

    if (index < first) {
      swiper.slideTo(index);
    } else if (index > first + perView - 1) {
      swiper.slideTo(index - perView + 1);
    }
  };

  sliderEl.addEventListener("focusin", onFocusIn);

  sliderEl._cardSliderFocusTeardown = () => {
    sliderEl.removeEventListener("focusin", onFocusIn);
    sliderEl._cardSliderFocusTeardown = null;
  };
}

// Shared initialization script initSectionSliderLayout is used for sliders across sections (Popular products, Featured blog, Collection list, Multicolumn, etc.). Sliders can be initialized per section if needed.
function initSectionSliderLayout(section) {
  if (!section.closest("[data-section-has-card-slider='true']")) return;

  const sliderEl = section.querySelector(".js-section-card-slider");
  if (!sliderEl) return;

  const paginationEl = section.querySelector(".slider-pagination");
  // the product cards come first in the markup and may carry arrows of their own media slider
  const nextBtn = section.querySelector(
    ".slider-nav-button--next:not(.slider-nav-button--card)"
  );
  const prevBtn = section.querySelector(
    ".slider-nav-button--prev:not(.slider-nav-button--card)"
  );
  const hasNavigation = sliderEl.getAttribute("data-navigation") === "true";
  const hasPagination = sliderEl.getAttribute("data-pagination") === "true";

  const sliderLoop = sliderEl.getAttribute("data-loop") === "true";
  const hasSliderAutoplay = sliderEl.getAttribute("data-autoplay") === "true";
  const pauseAutoplayOnHover =
    sliderEl.getAttribute("data-autoplay-pause-on-hover") === "true";
  const autoplayDelay = Number(sliderEl.dataset.autoplayDelay || 8000);
  const slidesPerRow = Number(sliderEl.dataset.slidesPerRow || 4);
  const slidesPerRowMobile = Number(sliderEl.dataset.slidesPerRowMobile || 1);
  // data-slides-auto: the card sets its own width in CSS and a view holds as many as fit
  // (slidesPerView "auto"), for a card that must keep its proportions instead of squeezing
  // into a fixed count per row.
  const hasAutoSlides = sliderEl.dataset.slidesAuto === "true";
  // data-slides-wide: a card that needs more room takes each count one breakpoint later
  // (2 from 750, 3 from 1160), mirroring section-card-wrapper--wide.
  const hasWideSlides = sliderEl.dataset.slidesWide === "true";
  // data-swipe-over-media: a swipe may start on a slide's video or its media buttons. Swiper
  // drops a drag that starts on the focused button or video (a tapped button on Android).
  const swipeOverMedia = sliderEl.dataset.swipeOverMedia === "true";

  const slidesPerRow576 = slidesPerRow > 1 ? 2 : 1;
  const slidesPerRow990 =
    slidesPerRow > 2 ? slidesPerRow576 + 1 : slidesPerRow576;
  const slidesPerRow1200 = slidesPerRow >= 4 ? 4 : slidesPerRow;

  let breakpoints = {
    576: { slidesPerView: slidesPerRow576, spaceBetween: 24 },
    990: { slidesPerView: slidesPerRow990, spaceBetween: 24 },
    1200: { slidesPerView: slidesPerRow1200, spaceBetween: 24 },
  };
  if (hasAutoSlides) {
    breakpoints = {
      576: { slidesPerView: "auto", spaceBetween: 24 },
    };
  } else if (hasWideSlides) {
    breakpoints = {
      576: { slidesPerView: slidesPerRowMobile, spaceBetween: 24 },
      750: { slidesPerView: slidesPerRow576, spaceBetween: 24 },
      1160: { slidesPerView: slidesPerRow990, spaceBetween: 24 },
      1200: { slidesPerView: slidesPerRow1200, spaceBetween: 24 },
    };
  }

  // theme pagination style: progress line instead of bullets
  if (hasPagination && paginationEl) {
    paginationEl.classList.add("slider-pagination--progress-line");
  }

  const sliderSettings = {
    loop: sliderLoop,
    slidesPerView: hasAutoSlides ? "auto" : slidesPerRowMobile,
    spaceBetween: 8,
    speed: 800,
    allowTouchMove: true,
    ...(swipeOverMedia && {
      focusableElements: "input, select, option, textarea, label",
    }),
    mousewheel: {
      forceToAxis: true,
    },
    a11y: {
      scrollOnFocus: false,
    },
    autoplay: hasSliderAutoplay
      ? {
          delay: autoplayDelay,
          disableOnInteraction: false,
          pauseOnMouseEnter: pauseAutoplayOnHover,
        }
      : false,
    pagination: hasPagination
      ? {
          el: paginationEl,
          type: "progressbar",
        }
      : false,
    navigation: hasNavigation
      ? {
          nextEl: nextBtn,
          prevEl: prevBtn,
          disabledClass: "swiper-button-disabled",
        }
      : false,
    breakpoints,
    on: {
      autoplayTimeLeft(s, time, progress) {
        if (hasPagination && paginationEl) {
          paginationEl.style.setProperty("--slider-progress", 1 - progress);
        }
      },
    },
  };

  // Tear down the prior Swiper + observer before re-init (theme editor re-runs this).
  if (sliderEl._cardSliderObserver) {
    sliderEl._cardSliderObserver.disconnect();
    sliderEl._cardSliderObserver = null;
  }
  if (sliderEl._cardSliderNavTeardown) {
    sliderEl._cardSliderNavTeardown();
  }
  if (sliderEl._cardSliderFocusTeardown) {
    sliderEl._cardSliderFocusTeardown();
  }
  if (sliderEl.swiper) {
    sliderEl.swiper.destroy(true, true);
  }

  new Swiper(sliderEl, sliderSettings);

  initSectionSliderNavReveal(sliderEl, prevBtn, nextBtn);
  initSectionSliderFocus(sliderEl);

  if (hasSliderAutoplay && sliderEl.swiper) {
    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          sliderEl.swiper.autoplay.resume();
        } else {
          sliderEl.swiper.autoplay.pause();
        }
      });
    });

    sectionObserver.observe(section);
    sliderEl._cardSliderObserver = sectionObserver;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const sectionsWithCardSlider = document.querySelectorAll(
    "[data-section-has-card-slider='true']"
  );
  sectionsWithCardSlider.forEach(initSectionSliderLayout);
});

document.addEventListener("shopify:section:load", function (event) {
  if (typeof event.target?.querySelector !== "function") return;

  const section = event.target?.querySelector(
    "[data-section-has-card-slider='true']"
  );
  if (section) initSectionSliderLayout(section);
});

document.addEventListener("shopify:section:unload", function (event) {
  if (typeof event.target?.querySelectorAll !== "function") return;

  event.target
    .querySelectorAll(".js-section-card-slider")
    .forEach((sliderEl) => {
      if (sliderEl._cardSliderObserver) {
        sliderEl._cardSliderObserver.disconnect();
        sliderEl._cardSliderObserver = null;
      }
      if (sliderEl._cardSliderNavTeardown) {
        sliderEl._cardSliderNavTeardown();
      }
      if (sliderEl._cardSliderFocusTeardown) {
        sliderEl._cardSliderFocusTeardown();
      }
      if (sliderEl.swiper) {
        sliderEl.swiper.destroy(true, true);
      }
    });
});

if (navigator.userAgent.indexOf("iPhone") > -1) {
  document
    .querySelector("[name=viewport]")
    .setAttribute(
      "content",
      "width=device-width, initial-scale=1, maximum-scale=1"
    );
}

function lockScrollBodyOnIos(openScrollY) {
  if (navigator.userAgent.indexOf("iPhone") > -1) {
    document.documentElement.style.setProperty(
      "--current-body-scroll",
      `${-1 * openScrollY}px`
    );
    document.documentElement.style.setProperty("scroll-behavior", "unset");
    document.body.classList.add("forced-scroll-locked");
  }
}

function unlockScrollBodyOnIos(openScrollY) {
  if (navigator.userAgent.indexOf("iPhone") > -1) {
    document.body.classList.remove("forced-scroll-locked");
    document.documentElement.scrollTop = openScrollY;
    document.documentElement.style.removeProperty("--current-body-scroll");
    document.documentElement.style.removeProperty("scroll-behavior");
  }
}

// Rendered = has a box, is not visibility-hidden and sits outside [inert].
function isElementRendered(element) {
  if (!element?.isConnected || element.closest("[inert]")) return false;

  if (typeof element.checkVisibility === "function") {
    return element.checkVisibility({
      visibilityProperty: true,
      checkVisibilityCSS: true,
    });
  }

  return (
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === "visible"
  );
}

// A text field matches :focus-visible on a click too. While the pointer leads, <html> carries
// .pointer-focus and focus.scss hides the ring of a clicked field, leaving the caret; Tab, or a
// key pressed outside a text field, brings the ring back. Kept per tab for autofocused fields.
const TEXT_FIELD_SELECTOR =
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="reset"], [type="file"], [type="color"], [type="image"]), textarea, select';

function setPointerFocus(active) {
  const root = document.documentElement;
  if (root.classList.contains("pointer-focus") === active) return;

  root.classList.toggle("pointer-focus", active);
  try {
    sessionStorage.setItem("pointer-focus", active ? "1" : "0");
  } catch (error) {}
}

try {
  if (sessionStorage.getItem("pointer-focus") === "1") setPointerFocus(true);
} catch (error) {}

document.addEventListener("pointerdown", () => setPointerFocus(true), true);
document.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Tab" || !event.target.matches?.(TEXT_FIELD_SELECTOR)) {
      setPointerFocus(false);
    }
  },
  true
);

function getFocusableElements(container) {
  return Array.from(
    container.querySelectorAll(
      "summary, a[href], button:enabled, [tabindex]:not([tabindex^='-']), [draggable], area, input:not([type=hidden]):enabled, select:enabled, textarea:enabled, object, iframe"
    )
  ).filter(
    (element) =>
      !element.matches("[tabindex^='-']") && isElementRendered(element)
  );
}

// The header modals (search, Mega menu, mobile drawer, localization) are fixed inside the header section, whose
// will-change: transform makes it their containing block. While one is open the section is shown and pinned to the
// top of the screen (.shopify-section-header-pinned), so a header hidden on scroll or scrolled away with a
// non-sticky header never takes its modal off the screen.
const HEADER_MODAL_LOCKS = [
  "overflow-hidden-search-open",
  "overflow-hidden-mega-menu",
  "overflow-hidden-mobile-menu",
  "overflow-hidden-dropdown",
];

function revealHeaderForModal() {
  const header = document.querySelector(".shopify-section-header");
  if (!header) return;
  // a hidden header comes back at once, so the modal inside it never slides in with it
  if (header.classList.contains("shopify-section-header-hidden")) {
    header.classList.remove("shopify-section-header-hidden", "animate");
  }
  header.classList.add("shopify-section-header-pinned");
}

function releaseHeaderAfterModal() {
  if (HEADER_MODAL_LOCKS.some((lock) => document.body.classList.contains(lock)))
    return;
  document
    .querySelector(".shopify-section-header")
    ?.classList.remove("shopify-section-header-pinned");
}

document.querySelectorAll('[id^="Details-"] summary').forEach((summary) => {
  summary.setAttribute("role", "button");
  summary.setAttribute("aria-expanded", "false");

  if (summary.nextElementSibling.getAttribute("id")) {
    summary.setAttribute("aria-controls", summary.nextElementSibling.id);
  }

  summary.addEventListener("click", (event) => {
    event.currentTarget.setAttribute(
      "aria-expanded",
      !event.currentTarget.closest("details").hasAttribute("open")
    );
  });

  if (summary.closest("header-mobile-drawer")) return;
  summary.parentElement.addEventListener("keyup", onKeyUpEscape);
});

function onKeyUpEscape(event) {
  if (event.code?.toUpperCase() !== "ESCAPE") return;

  const openDetailsElement = event.target.closest("details[open]");
  if (!openDetailsElement) return;

  const summaryElement = openDetailsElement.querySelector("summary");
  openDetailsElement.removeAttribute("open");
  summaryElement.setAttribute("aria-expanded", false);
  summaryElement.focus();
}

const trapFocusHandlers = {};

function trapFocus(container, elementToFocus = container) {
  removeTrapFocus();

  trapFocusHandlers.keydown = function (event) {
    if (event.code?.toUpperCase() !== "TAB") return;

    // Recompute on every Tab — modals load content (installments, dynamic
    // checkout) after the trap is set, so a cached list goes stale.
    const elements = getFocusableElements(container);
    if (elements.length === 0) return;

    const first = elements[0];
    const last = elements[elements.length - 1];
    const target = event.target;

    if (!container.contains(target)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }

    // Shadow-DOM hosts (payment terms, dynamic checkout) retarget events to the
    // host, which is absent from the list — hijack Tab only at real boundaries
    // and let the browser walk everything in between; focusin covers escapes.
    if (event.shiftKey) {
      if (target === first || target === container) {
        event.preventDefault();
        last.focus();
      }
    } else if (target === last || target === container) {
      event.preventDefault();
      first.focus();
    }
  };

  trapFocusHandlers.focusin = (event) => {
    if (container.contains(event.target)) return;

    const elements = getFocusableElements(container);
    elements[0]?.focus();
  };

  document.addEventListener("keydown", trapFocusHandlers.keydown, true);
  document.addEventListener("focusin", trapFocusHandlers.focusin, true);

  // Moving focus in (and back out in removeTrapFocus) never scrolls: Safari centres a focused element in every scroll
  // box around it, which threw a scrolled mobile drawer away from the select or the level just opened. Tab still
  // scrolls to the control it reaches.
  elementToFocus?.focus({ preventScroll: true });
}

function pauseAllMedia(parentElement = document, exceptElement = null) {
  parentElement.querySelectorAll(".js-youtube").forEach((video) => {
    if (exceptElement && exceptElement.contains(video)) return;
    video.contentWindow.postMessage(
      '{"event":"command","func":"' + "pauseVideo" + '","args":""}',
      "*"
    );
  });
  parentElement.querySelectorAll(".js-vimeo").forEach((video) => {
    if (exceptElement && exceptElement.contains(video)) return;
    video.contentWindow.postMessage('{"method":"pause"}', "*");
  });
  parentElement.querySelectorAll("video").forEach((video) => {
    if (exceptElement && exceptElement.contains(video)) return;
    video.pause();
  });
  parentElement.querySelectorAll("product-model").forEach((model) => {
    if (exceptElement && exceptElement.contains(model)) return;
    if (model.modelViewerUI) model.modelViewerUI.pause();
  });
}

function removeTrapFocus(elementToFocus = null) {
  document.removeEventListener("focusin", trapFocusHandlers.focusin, true);
  document.removeEventListener("keydown", trapFocusHandlers.keydown, true);

  if (elementToFocus) elementToFocus.focus({ preventScroll: true });
}

function formatMoney(cents, format = "") {
  if (typeof cents === "string") {
    cents = cents.replace(".", "");
  }
  cents = parseInt(cents, 10);

  let value = "";
  const placeholderRegex = /\{\{\s*(\w+)\s*\}\}/;
  const formatString = format || theme.moneyFormat;

  function formatWithDelimiters(
    number,
    precision = 2,
    thousands = ",",
    decimal = "."
  ) {
    if (isNaN(number) || number == null) {
      return "0";
    }

    number = (number / 100.0).toFixed(precision);

    const parts = number.split(".");
    const dollarsAmount = parts[0].replace(
      /(\d)(?=(\d\d\d)+(?!\d))/g,
      `$1${thousands}`
    );
    const centsAmount = parts[1] ? decimal + parts[1] : "";

    return dollarsAmount + centsAmount;
  }

  switch (formatString.match(placeholderRegex)[1]) {
    case "amount":
      value = formatWithDelimiters(cents, 2, ",", ".");
      break;
    case "amount_no_decimals":
      value = formatWithDelimiters(cents, 0, ",", ".");
      break;
    case "amount_with_comma_separator":
      value = formatWithDelimiters(cents, 2, ".", ",");
      break;
    case "amount_no_decimals_with_comma_separator":
      value = formatWithDelimiters(cents, 0, ".", ",");
      break;
    case "amount_with_apostrophe_separator":
      value = formatWithDelimiters(cents, 2, "'", ".");
      break;
    case "amount_no_decimals_with_space_separator":
      value = formatWithDelimiters(cents, 0, " ", ".");
      break;
    case "amount_with_space_separator":
      value = formatWithDelimiters(cents, 2, " ", ",");
      break;
    case "amount_with_period_and_space_separator":
      value = formatWithDelimiters(cents, 2, " ", ".");
      break;
    default:
      value = formatWithDelimiters(cents, 2, ",", ".");
  }

  return formatString.replace(placeholderRegex, value);
}

function debounce(fn, wait) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

function fetchConfig(type = "json") {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: `application/${type}`,
    },
  };
}

const SVG_ID_REF_ATTRIBUTES = [
  "clip-path",
  "mask",
  "fill",
  "stroke",
  "filter",
  "marker-start",
  "marker-mid",
  "marker-end",
];
let svgCloneIdSeed = 0;

// Deep-cloning an inline SVG copies its defs ids too, and url(#id) resolves to
// the FIRST match in the document — so every copy would reference the original's
// clipPath and lose its clip the moment that original is hidden or replaced.
// Re-key each cloned svg so it stays self-contained. Call it on any deep clone
// before it enters the document.
function uniquifySvgIds(root) {
  if (typeof root?.querySelectorAll !== "function") return;

  const svgs = root.matches?.("svg")
    ? [root, ...root.querySelectorAll("svg")]
    : [...root.querySelectorAll("svg")];

  svgs.forEach((svg) => {
    const nodes = [svg, ...svg.querySelectorAll("[id]")].filter((node) =>
      node.hasAttribute("id")
    );
    if (!nodes.length) return;

    const suffix = `-c${(svgCloneIdSeed += 1)}`;
    const map = new Map();
    nodes.forEach((node) => {
      const oldId = node.getAttribute("id");
      const newId = oldId + suffix;
      map.set(oldId, newId);
      node.setAttribute("id", newId);
    });

    [svg, ...svg.querySelectorAll("*")].forEach((node) => {
      SVG_ID_REF_ATTRIBUTES.forEach((attribute) => {
        const value = node.getAttribute(attribute);
        if (!value || !value.includes("url(#")) return;
        node.setAttribute(
          attribute,
          value.replace(/url\(#([^)]+)\)/g, (match, id) =>
            map.has(id) ? `url(#${map.get(id)})` : match
          )
        );
      });

      ["href", "xlink:href"].forEach((attribute) => {
        const value = node.getAttribute(attribute);
        if (!value || !value.startsWith("#")) return;
        const id = value.slice(1);
        if (map.has(id)) node.setAttribute(attribute, `#${map.get(id)}`);
      });
    });
  });
}

// every script that deep-clones markup reaches the shared re-keying helper here
window.uniquifySvgIds = uniquifySvgIds;

// The async Clipboard API is blocked in iframes such as the theme editor preview, so a rejected write
// falls back to copying a selection. The textarea is never focused: keyboard focus stays on the trigger.
function copyToClipboard(text) {
  const copyWithSelection = () => {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.setAttribute("readonly", "");
    textArea.setAttribute("aria-hidden", "true");
    textArea.style.position = "fixed";
    textArea.style.opacity = "0";
    document.body.appendChild(textArea);
    textArea.select();

    let copied;
    try {
      copied = document.execCommand("copy");
    } catch (err) {
      copied = false;
    }
    textArea.remove();

    return copied
      ? Promise.resolve()
      : Promise.reject(new Error("Copy failed"));
  };

  return navigator.clipboard?.writeText
    ? navigator.clipboard.writeText(text).catch(copyWithSelection)
    : copyWithSelection();
}

(function () {
  function copyURI(e, copyLink) {
    e.preventDefault();

    // The current URL keeps the selected variant; a share block shown on another page (a featured
    // product on the home page) copies the link of the item it shares instead of that page.
    const shareUrl = copyLink.href
      ? new URL(copyLink.href, window.location.href)
      : null;
    const url =
      shareUrl && !window.location.pathname.endsWith(shareUrl.pathname)
        ? shareUrl.href
        : window.location.href;

    const handleCopy = (btn, success) => {
      if (success) {
        btn.classList.add("copied");
        setTimeout(() => btn.classList.remove("copied"), 1000);
      } else {
        btn.classList.add("notCopied");
        setTimeout(() => btn.classList.remove("notCopied"), 1000);
      }
    };

    copyToClipboard(url)
      .then(() => handleCopy(copyLink, true))
      .catch(() => handleCopy(copyLink, false));
  }

  // Delegated: share buttons re-rendered by the theme editor or quick view keep copying.
  document.addEventListener("click", (e) => {
    const copyLink = e.target.closest(".copy-btn");
    if (copyLink) copyURI(e, copyLink);
  });
})();

if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function (...nodes) {
    while (this.firstChild) this.removeChild(this.firstChild);
    this.append(...nodes);
  };
}

// [Theme custom event] - Cart UI refresh event
document.addEventListener("cart:refresh", (event) => {
  const sectionsToUpdate = [
    {
      id: "cart-icon-bubble",
      selector: ".cart-count-bubble",
    },
    {
      id: "cart-drawer",
      selector: "#CartDrawer",
    },
    {
      // A JSON-template section renders only by its dynamic id, never by file name.
      id: document.getElementById("main-cart-items")?.dataset.id,
      selector: ".main-cart",
    },
  ].filter((section) => section.id);

  const sectionIds = sectionsToUpdate.map((section) => section.id).join(",");

  fetch(`${routes.cart_url}?sections=${sectionIds}`)
    .then((response) => response.json())
    .then((sections) => {
      sectionsToUpdate.forEach((section) => {
        const sectionHTML = sections[section.id];
        if (!sectionHTML) return;

        const html = new DOMParser().parseFromString(sectionHTML, "text/html");
        const selector = section.selector;

        const sourceElement = html.querySelector(selector);
        const destinationElements = document.querySelectorAll(selector);

        if (sourceElement && destinationElements.length > 0) {
          destinationElements.forEach((destinationElement) => {
            destinationElement.innerHTML = sourceElement.innerHTML;
            if (sourceElement.classList.contains("is-empty")) {
              destinationElement.classList.add("is-empty");
            } else {
              destinationElement.classList.remove("is-empty");
            }
          });
        }
      });
    })
    .catch((error) => {
      console.error("Error updating cart:", error);
    });
});

// Back/forward navigation can show a stale copy of the page: a bfcache restore (`persisted`)
// or, when the browser skips bfcache, a rebuild from the HTTP cache (a `back_forward` entry).
// Chrome skips bfcache on every page that holds the Shop sign-in iframe of <shopify-account>.
window.addEventListener("pageshow", (event) => {
  const navigation = performance.getEntriesByType?.("navigation")[0];
  if (!event.persisted && navigation?.type !== "back_forward") return;

  document.dispatchEvent(new CustomEvent("cart:refresh"));
});

/*
 * ------------ Theme Web Components ------------
 */

class QuantityInput extends HTMLElement {
  constructor() {
    super();
    this.changeEvent = new Event("change", { bubbles: true });
    this._initialized = false;
  }

  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;

    this.input = this.querySelector("input");
    // Drawer lines are .cart-item, cart page lines are table rows.
    this.isCartItem = Boolean(this.closest(".cart-item, .cart-table__row"));
    // Cart lines and quick order list rows (min="0") accept 0 to remove the line.
    this.allowsZero = this.isCartItem || this.input.min === "0";

    this.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", this.onButtonClick.bind(this));
    });

    this.setMinimumDisable();

    const eventList = ["paste", "input"];
    for (const event of eventList) {
      this.input.addEventListener(event, (e) => {
        const value = e.currentTarget.value;
        const numberRegex = this.allowsZero ? /^\d*$/ : /^0*?[1-9]\d*$/;

        if (numberRegex.test(value) || value === "") {
        } else {
          e.currentTarget.value = 1;
        }

        this.setMinimumDisable();
      });
    }

    this.input.addEventListener("focusout", (e) => {
      if (e.currentTarget.value === "") {
        e.currentTarget.value = 1;
        this.setMinimumDisable();
      }
    });
  }

  setMinimumDisable() {
    if (!this.input) return;
    const value = Number(this.input.value);

    const minusBtn = this.querySelector('button[name="minus"]');
    if (minusBtn) {
      const minValue = this.input.min === "" ? 1 : Number(this.input.min);
      minusBtn.classList.toggle("disabled", value <= minValue);
    }

    const plusBtn = this.querySelector('button[name="plus"]');
    if (plusBtn) {
      const hasMax = this.input.max !== "";
      plusBtn.classList.toggle(
        "disabled",
        hasMax && value >= Number(this.input.max)
      );
    }
  }

  onButtonClick(event) {
    event.preventDefault();
    const previousValue = this.input.value;
    // A quick order list row goes straight between 0 and the variant's minimum quantity.
    const ruleMin = Number(this.input.dataset.min) || 0;
    const zeroToMin = this.input.min === "0" && ruleMin > 0;
    const current = Number(previousValue);

    if (event.currentTarget.name === "plus") {
      if (zeroToMin && current < ruleMin) this.input.value = ruleMin;
      else this.input.stepUp();
    } else if (zeroToMin && current <= ruleMin) {
      this.input.value = 0;
    } else {
      this.input.stepDown();
    }
    if (previousValue !== this.input.value) {
      this.input.dispatchEvent(this.changeEvent);
    }

    this.setMinimumDisable();
  }
}

if (!customElements.get("quantity-input")) {
  customElements.define("quantity-input", QuantityInput);
}

class SearchForm extends HTMLElement {
  constructor() {
    super();
    this.input = this.querySelector('input[type="search"]');
    this.resetBtn = this.querySelector(".js-search-input-reset");

    this.input?.form?.addEventListener("reset", this.onFormReset.bind(this));
    this.input?.addEventListener(
      "input",
      debounce((event) => {
        this.onChange(event);
      }, 300).bind(this)
    );

    this.resetBtn?.addEventListener("click", this.onFormReset.bind(this));
  }

  connectedCallback() {
    this.toggleResetBtn(this.input?.value);
  }

  toggleResetBtn(value) {
    if (!this.resetBtn) return;

    if (value) {
      this.resetBtn.style.display = "flex";
    } else {
      this.resetBtn.style.display = "none";
    }
  }

  onChange(event) {
    this.toggleResetBtn(event.target.value);
  }

  onFormReset(event) {
    // Prevent default so the form reset doesn't set the value gotten from the url on page load
    event.preventDefault();

    if (this.input) {
      if (this.closest(".search-section") && window.location.search) {
        const params = new URLSearchParams(window.location.search);
        const q = params.get("q");
        if (this.input.value !== q) {
          setTimeout(() => {
            this.input.value = q;
            this.input.focus();
            this.toggleResetBtn(this.input.value);
          }, 0);
        } else {
          const cleanURL = window.location.pathname;
          window.location.href = cleanURL;
        }
      } else {
        this.input.value = "";
        this.input.focus();
        this.toggleResetBtn("");
      }
    }
  }
}

if (!customElements.get("search-form")) {
  customElements.define("search-form", SearchForm);
}

class MenuDrawer extends HTMLElement {
  constructor() {
    super();

    this.mainDetailsToggle = this.querySelector("details");
    this.closeBtn = this.querySelector(".modal-close-button");
    const summaryElements = this.querySelectorAll("summary");
    this.addAccessibilityAttributes(summaryElements);

    this.headerWrapper = document.querySelector(".header-wrapper");
    if (this.headerWrapper) this.headerWrapper.preventHide = false;

    this.addEventListener("keyup", this.onKeyUp.bind(this));
    this.addEventListener("focusout", this.onFocusOut.bind(this));
    this.bindEvents();
  }

  bindEvents() {
    this.querySelectorAll("summary").forEach((summary) =>
      summary.addEventListener("click", this.onSummaryClick.bind(this))
    );

    this.closeBtn?.addEventListener(
      "click",
      this.onCloseButtonClick.bind(this)
    );
  }

  addAccessibilityAttributes(summaryElements) {
    summaryElements.forEach((element) => {
      element.setAttribute("role", "button");
      element.setAttribute("aria-expanded", false);
      element.setAttribute("aria-controls", element.nextElementSibling.id);
    });
  }

  onKeyUp(event) {
    if (event.code?.toUpperCase() !== "ESCAPE") return;

    const openDetailsElement = event.target.closest("details[open]");
    if (!openDetailsElement) return;

    openDetailsElement === this.mainDetailsToggle
      ? this.closeMenuDrawer(this.mainDetailsToggle.querySelector("summary"))
      : this.closeSubmenu(openDetailsElement);
  }

  onSummaryClick(event) {
    const summaryElement = event.currentTarget;
    const detailsElement = summaryElement.parentNode;
    const isOpen = detailsElement.hasAttribute("open");

    if (detailsElement === this.mainDetailsToggle) {
      if (isOpen) event.preventDefault();
      isOpen
        ? this.closeMenuDrawer(summaryElement)
        : this.openMenuDrawer(summaryElement);
    } else {
      summaryElement.setAttribute("aria-expanded", String(!isOpen));
      trapFocus(
        summaryElement.nextElementSibling,
        detailsElement.querySelector("button")
      );

      setTimeout(() => {
        detailsElement.classList.add("menu-opening");
      });
    }
  }

  openMenuDrawer(summaryElement) {
    if (this.headerWrapper) this.headerWrapper.preventHide = true;
    setTimeout(() => {
      this.mainDetailsToggle.classList.add("menu-opening");
    });
    summaryElement.setAttribute("aria-expanded", true);
    trapFocus(this.mainDetailsToggle, summaryElement);
    document.body.classList.add(`overflow-hidden-drawer`);
  }

  closeMenuDrawer(event, elementToFocus = false) {
    if (event !== undefined) {
      this.mainDetailsToggle.classList.remove("menu-opening");
      this.mainDetailsToggle.querySelectorAll("details").forEach((details) => {
        details.removeAttribute("open");
        details.classList.remove("menu-opening");
        details
          .querySelector(":scope > summary")
          ?.setAttribute("aria-expanded", "false");
      });
      this.mainDetailsToggle
        .querySelector("summary")
        .setAttribute("aria-expanded", false);
      document.body.classList.remove(`overflow-hidden-drawer`);
      removeTrapFocus(elementToFocus);
      this.closeAnimation(this.mainDetailsToggle);
      if (this.headerWrapper) this.headerWrapper.preventHide = false;
    }
  }

  onFocusOut(event) {
    setTimeout(() => {
      // a mega submenu opened as a drawer level lives outside the drawer markup
      if (document.activeElement?.closest(".mega-level.is-level-open")) return;
      if (
        this.mainDetailsToggle.hasAttribute("open") &&
        !this.mainDetailsToggle.contains(document.activeElement)
      )
        this.closeMenuDrawer();
    });
  }

  onCloseButtonClick(event) {
    const detailsElement = event.currentTarget.closest("details");
    if (!detailsElement) return;
    this.closeSubmenu(detailsElement);
  }

  closeSubmenu(detailsElement) {
    detailsElement?.classList.remove("menu-opening");
    detailsElement
      ?.querySelector(":scope > summary")
      ?.setAttribute("aria-expanded", "false");
    removeTrapFocus();
    this.closeAnimation(detailsElement);
  }

  // How long the main drawer's closing slide runs before its details element closes
  getCloseDuration(detailsElement) {
    return 400;
  }

  closeAnimation(detailsElement) {
    let animationStart;
    const closeDuration = this.getCloseDuration(detailsElement);

    const handleAnimation = (time) => {
      if (animationStart === undefined) {
        animationStart = time;
      }

      const elapsedTime = time - animationStart;

      if (elapsedTime < closeDuration) {
        window.requestAnimationFrame(handleAnimation);
      } else {
        detailsElement.removeAttribute("open");
        if (detailsElement.closest("details[open]")) {
          trapFocus(
            detailsElement.closest("details[open]"),
            detailsElement.querySelector("summary")
          );
        }
      }
    };

    window.requestAnimationFrame(handleAnimation);
  }
}

if (!customElements.get("menu-drawer")) {
  customElements.define("menu-drawer", MenuDrawer);
}

class HeaderMobileDrawer extends MenuDrawer {
  // the drawer slides out for --header-drawer-leave (header.scss); nested accordions keep the default
  getCloseDuration(detailsElement) {
    if (detailsElement !== this.mainDetailsToggle) return 400;
    const duration = parseFloat(
      getComputedStyle(this).getPropertyValue("--header-drawer-leave")
    );
    return Number.isFinite(duration) ? duration * 1000 : 400;
  }

  constructor() {
    super();
    this.header = document.querySelector(".shopify-section-header");
    this.headerWrapper = document.querySelector(".header-wrapper");
    if (this.headerWrapper) this.headerWrapper.preventHide = false;
    this.openBtn = this.querySelector(".js-menu-drawer-open");
    this.closeBtn = this.querySelector(".js-menu-drawer-close");
    this.isOpen = false;

    this.closeBtn?.addEventListener("click", () => {
      this.closeMenuDrawer(this.openBtn);
    });

    // the drawer is the menu below 1160px only: a drawer left open across the breakpoint (a rotated tablet) closes,
    // so its page lock never outlives it
    this.desktopMedia = window.matchMedia("(min-width: 1160px)");
    this.onBreakpoint = (event) => {
      if (event.matches && this.isOpen) this.closeMenuDrawer(this.openBtn);
    };
  }

  connectedCallback() {
    this.desktopMedia.addEventListener("change", this.onBreakpoint);
  }

  // A header re-rendered while the drawer is open takes the drawer with it: the page lock goes too
  disconnectedCallback() {
    this.desktopMedia.removeEventListener("change", this.onBreakpoint);
    if (!this.isOpen) return;
    this.isOpen = false;
    document.body.classList.remove("overflow-hidden-mobile-menu");
    releaseHeaderAfterModal();
    removeTrapFocus();
    if (typeof window.unlockScrollBodyOnIos === "function") {
      window.unlockScrollBodyOnIos(this.openScrollY);
    }
  }

  openMenuDrawer(summaryElement) {
    if (this.headerWrapper) this.headerWrapper.preventHide = true;
    setTimeout(() => {
      this.mainDetailsToggle.classList.add("menu-opening");
    });
    summaryElement.setAttribute("aria-expanded", true);
    trapFocus(this.mainDetailsToggle, summaryElement);
    document.body.classList.add("overflow-hidden-mobile-menu");
    revealHeaderForModal();
    this.isOpen = true;
    this.openScrollY = window.scrollY;

    // styles for forced disable body scroll on iOS
    if (typeof window.lockScrollBodyOnIos === "function") {
      this.openScrollY = window.scrollY;
      window.lockScrollBodyOnIos(this.openScrollY);
    }
  }

  closeMenuDrawer(elementToFocus) {
    if (!elementToFocus) return;
    this.mainDetailsToggle.classList.remove("menu-opening");
    this.mainDetailsToggle.querySelectorAll("details").forEach((details) => {
      details.removeAttribute("open");
      details.classList.remove("menu-opening");
      details
        .querySelector(":scope > summary")
        ?.setAttribute("aria-expanded", "false");
    });
    this.mainDetailsToggle
      .querySelector("summary")
      .setAttribute("aria-expanded", false);
    document.body.classList.remove("overflow-hidden-mobile-menu");
    document.body.classList.remove("overflow-hidden");
    releaseHeaderAfterModal();
    document.dispatchEvent(new CustomEvent("header:drawer-close"));
    // the trap goes first, so it cannot pull the focus back in; focus returns without scrolling, as the header may
    // have just left the top of the screen (pinned)
    removeTrapFocus();
    elementToFocus?.focus?.({ preventScroll: true });
    this.closeAnimation(this.mainDetailsToggle);

    // close search modal if open
    const searchModal = document.querySelector(".header-search-modal");
    if (searchModal && searchModal.getAttribute("open")) {
      const headerSearch = document.querySelector("header-search");
      if (headerSearch && typeof headerSearch.close === "function") {
        headerSearch.close(null, elementToFocus);
      }
    }

    // styles for forced disable body scroll on iOS
    if (typeof window.unlockScrollBodyOnIos === "function") {
      window.unlockScrollBodyOnIos(this.openScrollY);
    }

    if (this.headerWrapper) this.headerWrapper.preventHide = false;
    this.isOpen = false;
  }
}

if (!customElements.get("header-mobile-drawer")) {
  customElements.define("header-mobile-drawer", HeaderMobileDrawer);
}

class ModalDialog extends HTMLElement {
  constructor() {
    super();
    this.querySelectorAll(
      '[id^="ModalCloseBtn-"], [id^="ModalCloseOverlay-"]'
    ).forEach((el) => el.addEventListener("click", () => this.hide(false)));

    this.addEventListener("keyup", (event) => {
      if (event.code?.toUpperCase() === "ESCAPE") this.hide();
    });
    if (this.classList.contains("media-modal")) {
      this.addEventListener("pointerup", (event) => {
        if (
          event.pointerType === "mouse" &&
          !event.target.closest("deferred-media, product-model")
        ) {
          this.hide();
        }
      });
    } else {
      this.addEventListener("click", (event) => {
        if (event.target === this) this.hide();
      });
    }
  }

  connectedCallback() {
    if (this.moved) return;
    this.moved = true;
    // A section re-rendered by the theme editor brings a new copy; the old one already sits in <body>.
    if (this.id) {
      [...document.body.children].forEach((el) => {
        if (el === this || el.id !== this.id) return;
        if (el.hasAttribute("open")) el.hide?.();
        el.remove();
      });
    }
    document.body.appendChild(this);
  }

  show(opener) {
    this.openedBy = opener;
    document.body.classList.add("overflow-hidden");
    this.setAttribute("open", "");
    this.addEventListener(
      "transitionend",
      () => {
        if (this.hasAttribute("open")) {
          trapFocus(this, this.querySelector('[role="dialog"]'));
        }
      },
      { once: true }
    );
  }

  hide() {
    this.removeAttribute("open");
    removeTrapFocus(this.openedBy);
    document.body.classList.remove("overflow-hidden");
  }
}

if (!customElements.get("modal-dialog")) {
  customElements.define("modal-dialog", ModalDialog);
}

class ProductModal extends ModalDialog {
  constructor() {
    super();
  }
}

if (!customElements.get("product-modal")) {
  customElements.define("product-modal", ProductModal);
}

class ModalOpener extends HTMLElement {
  constructor() {
    super();

    const button = this.querySelector("button");

    if (!button) return;
    button.addEventListener("click", () => {
      const modal = document.querySelector(this.getAttribute("data-modal"));
      if (modal) modal.show(button);
    });
  }
}

if (!customElements.get("modal-opener")) {
  customElements.define("modal-opener", ModalOpener);
}

class DeferredMedia extends HTMLElement {
  constructor() {
    super();

    this.init();
  }

  init() {
    const poster = this.querySelector('[id^="Deferred-Poster-"]');
    if (poster) {
      poster.addEventListener("click", this.loadContent.bind(this));
    }

    if (this.dataset.autoplay === "true") {
      this.loadContent();
    }
  }

  loadContent() {
    const parentEl =
      this.closest(".product__media") || this.closest(".product-media-modal");
    pauseAllMedia(parentEl);

    if (this.getAttribute("loaded")) return;

    const template = this.querySelector("template");
    if (!template) return;

    const content = document.createElement("div");
    content.appendChild(template.content.firstElementChild.cloneNode(true));
    this.setAttribute("loaded", true);

    const media = content.querySelector("video, model-viewer, iframe");
    if (!media) return;

    const deferredElement = this.appendChild(media);

    if (["VIDEO", "IFRAME"].includes(deferredElement.nodeName)) {
      this.videoObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            let shouldAutoplay = false;
            const parentSlide = entry.target.closest(".swiper-slide");
            if (parentSlide) {
              if (parentSlide.classList.contains("swiper-slide-active")) {
                shouldAutoplay = true;
              }
            } else {
              if (entry.intersectionRatio > 0.7) {
                shouldAutoplay = true;
              }
            }

            if (shouldAutoplay) {
              if (
                (this.dataset.autoplay === "true" &&
                  !this.closest("product-modal")) ||
                (this.dataset.autoplay === "true" &&
                  this.closest("product-modal")?.hasAttribute("open"))
              ) {
                pauseAllMedia(parentEl, this);

                if (entry.target.nodeName === "VIDEO") {
                  entry.target.play()?.catch((error) => {
                    console.error("Error playing video:", error);
                  });
                } else if (
                  entry.target.nodeName === "IFRAME" &&
                  entry.target.contentWindow
                ) {
                  if (entry.target.classList.contains("js-youtube")) {
                    entry.target.contentWindow.postMessage(
                      '{"event":"command","func":"playVideo","args":""}',
                      "*"
                    );
                  } else {
                    entry.target.contentWindow.postMessage(
                      '{"method":"play"}',
                      "*"
                    );
                  }
                }
              }
            } else {
              if (entry.target.nodeName === "VIDEO") {
                entry.target.pause();
              } else if (
                entry.target.nodeName === "IFRAME" &&
                entry.target.contentWindow
              ) {
                if (entry.target.classList.contains("js-youtube")) {
                  entry.target.contentWindow.postMessage(
                    '{"event":"command","func":"pauseVideo","args":""}',
                    "*"
                  );
                } else {
                  entry.target.contentWindow.postMessage(
                    '{"method":"pause"}',
                    "*"
                  );
                }
              }
            }
          });
        },
        {
          threshold: Array.from({ length: 1000 }, (_, i) => i / 1000),
        }
      );

      this.videoObserver.observe(deferredElement);
    }

    const modelViewer = this.closest(".swiper-slide-active")?.querySelector(
      "model-viewer"
    );
    if (
      modelViewer &&
      !modelViewer.classList.contains("shopify-model-viewer-ui__disabled")
    ) {
      const swiper = this.closest(".swiper")?.swiper;
      if (swiper) {
        swiper.params.noSwiping = true;
        swiper.params.noSwipingClass = "swiper-slide";
      }
    }

    this.querySelectorAll(
      "video, .shopify-model-viewer-ui__controls-overlay"
    ).forEach((media) => {
      if (this.getAttribute("loaded") === "true") {
        media.addEventListener("click", (event) => {
          pauseAllMedia(parentEl, this);
        });
      }
    });
  }

  disconnectedCallback() {
    this.videoObserver?.disconnect();
  }
}

if (!customElements.get("deferred-media")) {
  customElements.define("deferred-media", DeferredMedia);
}

class ProductModel extends DeferredMedia {
  constructor() {
    super();
  }

  loadContent() {
    super.loadContent();

    Shopify.loadFeatures([
      {
        name: "model-viewer-ui",
        version: "1.0",
        onLoad: this.setupModelViewerUI.bind(this),
      },
    ]);
  }

  setupModelViewerUI(errors) {
    if (errors) return;

    this.modelViewerUI = new Shopify.ModelViewerUI(
      this.querySelector("model-viewer")
    );

    const $this = this;
    const target = $this.querySelector("model-viewer");

    this.modelViewerObserver = new MutationObserver((records) => {
      if ($this.closest(".swiper") && $this.closest(".swiper").swiper) {
        const swiperObj = $this.closest(".swiper").swiper;
        if (!target.classList.contains("shopify-model-viewer-ui__disabled")) {
          swiperObj.params.noSwiping = true;
          swiperObj.params.noSwipingClass = "swiper-slide";
        } else {
          swiperObj.params.noSwiping = false;
        }
      }
    });

    this.modelViewerObserver.observe(target, { attributes: true });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.modelViewerObserver?.disconnect();
  }
}

if (!customElements.get("product-model")) {
  customElements.define("product-model", ProductModel);
}

window.ProductModel = {
  loadShopifyXR() {
    Shopify.loadFeatures([
      {
        name: "shopify-xr",
        version: "1.0",
        onLoad: this.setupShopifyXR.bind(this),
      },
    ]);
  },

  setupShopifyXR(errors) {
    if (errors) return;

    if (!window.ShopifyXR) {
      document.addEventListener("shopify_xr_initialized", () =>
        this.setupShopifyXR()
      );
      return;
    }

    document.querySelectorAll('[id^="ProductJSON-"]').forEach((modelJSON) => {
      window.ShopifyXR.addModels(JSON.parse(modelJSON.textContent));
      modelJSON.remove();
    });
    window.ShopifyXR.setupXRElements();
  },
};

window.addEventListener("DOMContentLoaded", () => {
  window.ProductModel?.loadShopifyXR();
});

class VariantPicker extends HTMLElement {
  constructor() {
    super();
    this._initialized = false;
  }

  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;

    this.addEventListener("change", this.onVariantChange.bind(this));

    this.variantMediaDisplay =
      this.closest(".product")?.querySelector(".product__media")?.dataset
        ?.variantMediaDisplay || "show_all";
  }

  onVariantChange(event) {
    if (!this.contains(event.target)) return;

    const selectedValuesIds = this.getSelectedValuesIds();
    const requestUrl = this.createRequestUrl({
      selectedValuesIds: selectedValuesIds,
      connectedProductURL: this.connectedProductURL,
    });

    this.fetchProductInfo(requestUrl);

    this.resetErrorMessage();
  }

  getSelectedValuesIds() {
    const controls = [...this.querySelectorAll(".product-form__controls")];

    controls.sort((a, b) => {
      return (
        Number(a.dataset.optionPosition) - Number(b.dataset.optionPosition)
      );
    });

    return controls.map((control) => {
      const checkedInput = control.querySelector('input[type="radio"]:checked');

      // Supporting combined listings: If the checked input has a connected product url, save it to use in the request
      if (checkedInput.dataset?.connectedProductUrl) {
        this.connectedProductURL = checkedInput.dataset.connectedProductUrl;
      }
      return checkedInput?.dataset?.optionValueId
        ? checkedInput.dataset.optionValueId
        : null;
    });
  }

  createRequestUrl({ selectedValuesIds = [], connectedProductURL = "" }) {
    const productUrl = connectedProductURL || `${this.dataset.url}`;
    const sectionId = this.dataset.originalSection
      ? this.dataset.originalSection
      : this.dataset.section;

    if (selectedValuesIds.length) {
      const params = [];
      params.push(`section_id=${sectionId}`);
      params.push(`option_values=${selectedValuesIds.join(",")}`);
      return `${productUrl}?${params.join("&")}`;
    }
  }

  fetchProductInfo(requestUrl) {
    this.abortController?.abort();
    this.abortController = new AbortController();
    const requestController = this.abortController;

    this.toggleButtonsLoading(true);

    fetch(requestUrl, { signal: requestController.signal })
      .then((response) => response.text())
      .then((responseText) => {
        const html = new DOMParser().parseFromString(responseText, "text/html");
        // the option values are rendered anew, which drops the focus from the picked value
        const focusedId = this.contains(document.activeElement)
          ? document.activeElement.id
          : "";

        try {
          // Search this.currentVariant
          this.setCurrentVariantAfterFetch(html);

          this.updateURL();
          this.updateVariantInput();
          this.updatePickupAvailability();

          if (
            this.currentVariant.featured_media &&
            this.variantMediaDisplay === "show_all"
          ) {
            // If variant display != "show_all", the media gallery element is fully replaced inside updateElementsAfterFetch
            const mediaId = `${this.dataset.section}-${this.currentVariant.featured_media.id}`;
            this.updateMedia(mediaId);
          }
        } catch (err) {}

        this.updateElementsAfterFetch(html);

        if (focusedId && !this.contains(document.activeElement)) {
          this.querySelector(`#${CSS.escape(focusedId)}`)?.focus({
            preventScroll: true,
          });
        }

        if (!this.currentVariant) {
          this.setUnavailable();
        } else {
          this.toggleAddButton(
            !this.currentVariant.available,
            window.variantStrings.soldOut
          );
        }
      })
      .catch((error) => {
        if (error.name === "AbortError") {
          console.info("Fetch aborted by user");
        } else {
          console.error(error);
        }
      })
      .finally(() => {
        if (this.abortController === requestController) {
          this.toggleButtonsLoading(false);
        }
      });
  }

  setCurrentVariantAfterFetch(html) {
    // attr data-original-section use for Quick view modal
    const sourceSectionId = this.dataset.originalSection
      ? this.dataset.originalSection
      : this.dataset.section;

    const variantPickerSource = html.querySelector(
      `[data-id="VariantPicker-${sourceSectionId}"]`
    );
    if (!variantPickerSource) return;

    const newVariantDataEl = variantPickerSource.querySelector(
      "[data-selected-variant]"
    );
    if (!newVariantDataEl) return;

    const newVariantData = variantPickerSource.querySelector(
      "[data-selected-variant]"
    ).innerHTML;

    const selectedVariant = !!newVariantData
      ? JSON.parse(newVariantData)
      : null;

    this.currentVariant = selectedVariant;
  }

  updateURL() {
    if (this.dataset.updateUrl === "false") return;
    const newUrl = this.currentVariant
      ? `${this.dataset.url}?variant=${this.currentVariant.id}`
      : this.dataset.url;

    window.history.replaceState({}, "", newUrl);
  }

  updateVariantInput() {
    if (!this.currentVariant?.id) return;

    const productForms = document.querySelectorAll(
      `#product-form-${this.dataset.section}, #product-form-installment-${this.dataset.section}, #sticky-bar-product-form-${this.dataset.section}`
    );
    productForms.forEach((productForm) => {
      const input = productForm.querySelector('input[name="id"]');
      input.value = this.currentVariant.id;
      input.dispatchEvent(new Event("change", { bubbles: true }));

      // Forms without a visible quantity selector (sticky bar / hidden
      // selector) carry a hidden quantity input — keep it at the variant's
      // minimum orderable quantity so add to cart passes the quantity rules.
      // No quantity_rule in the variant JSON -> keep the server-rendered value
      const hiddenQuantityInput = productForm.querySelector(
        'input[type="hidden"][name="quantity"]'
      );
      const quantityRule = this.currentVariant.quantity_rule;
      if (hiddenQuantityInput && quantityRule) {
        hiddenQuantityInput.value = Math.max(
          quantityRule.min || 1,
          quantityRule.increment || 1
        );
      }
    });

    publish(PUB_SUB_EVENTS.variantChange, {
      data: {
        sectionId: this.dataset.section,
        variant: this.currentVariant,
      },
    });

    // [Start theme custom event] - Variant change event
    document.dispatchEvent(
      new CustomEvent("variant:change", {
        detail: {
          variant: this.currentVariant,
          previousVariant: this.previousVariant || null,
          formElement: this,
          sectionId: this.dataset.section,
        },
      })
    );

    this.previousVariant = this.currentVariant;
    // [End theme custom event] - Variant change event
  }

  updatePickupAvailability() {
    const pickUpAvailability = document.querySelectorAll(
      `pickup-availability[data-section="${this.dataset.section}"]`
    );
    if (!pickUpAvailability.length) return;
    pickUpAvailability.forEach((el) => {
      if (this.currentVariant && this.currentVariant.available) {
        el.fetchAvailability(this.currentVariant.id);
      } else {
        el.removeAttribute("available");
        el.innerHTML = "";
      }
    });
  }

  updateMedia(mediaId) {
    if (!mediaId) return;

    const mediaEl = document.querySelector(
      `[data-section="product-media-${this.dataset.section}"]`
    );
    if (!mediaEl) return;

    // Grid: the variant media moves to the front of the list, where it takes the first, full-width
    // slot (every grid media loads for that width, so nothing is upscaled after the move)
    const gridList = mediaEl.querySelector(
      ".product__media-list[data-desktop-type='grid'], .product__media-list[data-mobile-type='grid']"
    );
    const sliderEl = mediaEl.querySelector(".js-media-list");
    const swiper = sliderEl?.swiper;
    if (gridList && !(swiper && swiper.params.loop)) {
      const container = gridList.querySelector(
        ".product__media-list-container"
      );
      const mediaItem = container?.querySelector(
        `:scope > .product__media-item[data-media-id="${mediaId}"]`
      );
      if (mediaItem && container.firstElementChild !== mediaItem) {
        container.prepend(mediaItem);

        // the thumbnails follow, so each one still opens its own slide
        const thumbsEl = mediaEl.querySelector(".product__media-sublist");
        const thumb = thumbsEl?.querySelector(
          `.product__media-subitem[data-media-sub-id="${mediaId}"]`
        );
        if (thumb) {
          thumb.parentElement.prepend(thumb);
          thumbsEl.swiper?.update();
        }
        if (swiper) swiper.update();
      }
    }

    // Slider and Slider with previews
    if (swiper) {
      const slideCount = sliderEl.querySelectorAll(".swiper-slide").length;
      const speed = slideCount > 32 ? 0 : 800;
      const slide = swiper.slides.find(
        (item) => item.dataset?.mediaId === mediaId
      );
      if (slide) {
        if (swiper.params.loop) {
          swiper.slideToLoop(Number(slide.dataset.swiperSlideIndex), speed);
        } else {
          swiper.slideTo(swiper.slides.indexOf(slide), speed);
        }
      }
    }
  }

  updateElementsAfterFetch(html) {
    // attr data-original-section use for Quick view modal
    const currentSectionId = this.dataset.section;
    const sourceSectionId = this.dataset.originalSection
      ? this.dataset.originalSection
      : this.dataset.section;

    // Price
    const priceSource = html.querySelector(
      `[data-id="Price-${sourceSectionId}"]`
    );
    const priceDestination = document.querySelectorAll(
      `[data-id="Price-${currentSectionId}"]`
    );
    if (priceSource) {
      priceDestination.forEach((el) => {
        el.innerHTML = priceSource.innerHTML;
        el.classList.remove("visibility-hidden");
      });
    }

    // Price in sticky add to cart bar
    const priceStickySource = html.querySelector(
      `[data-id="PriceSticky-${sourceSectionId}"]`
    );
    const priceStickyDestination = document.querySelectorAll(
      `[data-id="PriceSticky-${currentSectionId}"]`
    );
    if (priceStickySource) {
      priceStickyDestination.forEach((el) => {
        el.innerHTML = priceStickySource.innerHTML;
        el.classList.remove("visibility-hidden");
      });
    }

    // Variant image in sticky add to cart bar
    const mediaStickySource = html.querySelector(
      `[data-id="MediaSticky-${sourceSectionId}"]`
    );
    if (mediaStickySource) {
      document
        .querySelectorAll(`[data-id="MediaSticky-${currentSectionId}"]`)
        .forEach((el) => {
          el.innerHTML = mediaStickySource.innerHTML;
        });
    }

    // Badges (sale percentage differs per variant)
    const badgesSource = html.querySelector(
      `[data-id="Badges-${sourceSectionId}"]`
    );
    const badgesDestination = document.querySelectorAll(
      `[data-id="Badges-${currentSectionId}"]`
    );
    if (badgesSource) {
      badgesDestination.forEach((el) => {
        el.innerHTML = badgesSource.innerHTML;
        el.classList.remove("visibility-hidden");
      });
    }

    // Badge over the gallery media
    const mediaBadgeSource = html.querySelector(
      `[data-id="MediaBadge-${sourceSectionId}"]`
    );
    if (mediaBadgeSource) {
      document
        .querySelectorAll(`[data-id="MediaBadge-${currentSectionId}"]`)
        .forEach((el) => {
          el.innerHTML = mediaBadgeSource.innerHTML;
        });
    }

    // Inventory
    const inventorySource = html.querySelector(
      `[data-id="Inventory-${sourceSectionId}"]`
    );
    const inventoryDestination = document.querySelectorAll(
      `[data-id="Inventory-${currentSectionId}"]`
    );
    if (inventorySource) {
      inventoryDestination.forEach((el) => {
        el.innerHTML = inventorySource.innerHTML;
        el.classList.toggle(
          "visibility-hidden",
          inventorySource.innerText === ""
        );
      });
    }

    // SKU
    const skuSource = html.querySelector(`[data-id="Sku-${sourceSectionId}"]`);
    const skuDestination = document.querySelectorAll(
      `[data-id="Sku-${currentSectionId}"]`
    );
    if (skuSource) {
      skuDestination.forEach((el) => {
        el.innerHTML = skuSource.innerHTML;
        el.classList.toggle(
          "visibility-hidden",
          skuSource.classList.contains("visibility-hidden")
        );
      });
    }

    // Variant picker: Color swatches label
    const colorNameSources = html.querySelectorAll(
      `[data-id^="ColorName-${sourceSectionId}"]`
    );
    const colorNameDestinations = document.querySelectorAll(
      `[data-id^="ColorName-${currentSectionId}"]`
    );
    if (colorNameSources?.length === colorNameDestinations?.length) {
      colorNameDestinations.forEach((colorNameDestination, index) => {
        colorNameDestination.classList.toggle(
          "visibility-hidden",
          colorNameSources[index].classList.contains("visibility-hidden")
        );
        colorNameDestination.innerHTML = colorNameSources[index].innerHTML;
      });
    }

    // Variant picker: Options
    const variantPickerSource = html.querySelector(
      `[data-id="VariantPicker-${sourceSectionId}"]`
    );
    const variantPickerDestinations = document.querySelectorAll(
      `[data-id="VariantPicker-${currentSectionId}"]`
    );
    if (variantPickerSource) {
      const quickViewModal = this.closest("quick-view-modal");
      const sourceOptionValues = variantPickerSource.querySelectorAll(
        `[data-id^="OptionValues-${sourceSectionId}-"]`
      );
      const sourceCurrentVariantScript = variantPickerSource.querySelector(
        "[data-selected-variant]"
      );

      if (sourceOptionValues.length && !this.connectedProductURL) {
        variantPickerDestinations.forEach((pickerDestEl) => {
          sourceOptionValues.forEach((sourceOptionsEl) => {
            const position = sourceOptionsEl.dataset.optionPosition;
            if (!position) return;
            const destOptionsEl = pickerDestEl.querySelector(
              `[data-option-position="${position}"][data-id^="OptionValues-"]`
            );
            if (destOptionsEl) {
              destOptionsEl.innerHTML = quickViewModal
                ? sourceOptionsEl.innerHTML.replaceAll(
                    sourceSectionId,
                    `quickview-${sourceSectionId}`
                  )
                : sourceOptionsEl.innerHTML;
            }
          });

          if (sourceCurrentVariantScript) {
            const destCurrentVariantScript = pickerDestEl.querySelector(
              "[data-selected-variant]"
            );
            if (destCurrentVariantScript) {
              destCurrentVariantScript.innerHTML =
                sourceCurrentVariantScript.innerHTML;
            }
          }
        });
      } else {
        // fallback to replace whole variant picker html
        if (quickViewModal) {
          variantPickerDestinations.forEach((el) => {
            el.innerHTML = variantPickerSource.innerHTML.replaceAll(
              sourceSectionId,
              `quickview-${sourceSectionId}`
            );
          });
        } else {
          variantPickerDestinations.forEach((el) => {
            el.innerHTML = variantPickerSource.innerHTML;
          });
        }
      }
    }

    // Update elements for B2B quantity pricing https://help.shopify.com/en/manual/b2b/catalogs/quantity-pricing
    const productButtonsSource = html.querySelector(
      `[data-id="ProductButtons-${sourceSectionId}"]`
    );
    const productButtonsDestination = document.querySelectorAll(
      `[data-id="ProductButtons-${currentSectionId}"]`
    );
    if (productButtonsSource) {
      const quickViewModal = this.closest("quick-view-modal");
      const sourceButtonsWrapper = productButtonsSource.querySelector(
        ".product-form__buttons"
      );
      productButtonsDestination.forEach((el) => {
        const buttonsWrapper = el.querySelector(".product-form__buttons");

        if (sourceButtonsWrapper && buttonsWrapper) {
          const sourceHasQuantityPricing =
            sourceButtonsWrapper.dataset.hasQuantityPricing === "true";
          const destHadQuantityPricing =
            buttonsWrapper.dataset.hasQuantityPricing === "true";

          // This function is executed if quantity pricing is configured for the product or product variant
          if (sourceHasQuantityPricing || destHadQuantityPricing) {
            if (sourceHasQuantityPricing) {
              buttonsWrapper.dataset.hasQuantityPricing = "true";
            } else {
              buttonsWrapper.removeAttribute("data-has-quantity-pricing");
            }

            // Update b2b elements (volume pricing + quantity rules)
            const sourceB2bEl = sourceButtonsWrapper.querySelector(
              ".product-b2b-elements"
            );
            const destB2bEl = buttonsWrapper.querySelector(
              ".product-b2b-elements"
            );
            if (sourceB2bEl && destB2bEl) {
              destB2bEl.innerHTML = quickViewModal
                ? sourceB2bEl.innerHTML.replaceAll(
                    sourceSectionId,
                    `quickview-${sourceSectionId}`
                  )
                : sourceB2bEl.innerHTML;
            } else if (sourceB2bEl && !destB2bEl) {
              const b2bHTML = quickViewModal
                ? sourceB2bEl.outerHTML.replaceAll(
                    sourceSectionId,
                    `quickview-${sourceSectionId}`
                  )
                : sourceB2bEl.outerHTML;
              buttonsWrapper.insertAdjacentHTML("afterbegin", b2bHTML);
            } else if (!sourceB2bEl && destB2bEl) {
              destB2bEl.remove();
            }

            // Update quantity input
            const sourceQuantityWrapper = sourceButtonsWrapper.querySelector(
              ".product-form__quantity"
            );
            const destQuantityWrapper = buttonsWrapper.querySelector(
              ".product-form__quantity"
            );
            if (sourceQuantityWrapper && destQuantityWrapper) {
              destQuantityWrapper.innerHTML = quickViewModal
                ? sourceQuantityWrapper.innerHTML.replaceAll(
                    sourceSectionId,
                    `quickview-${sourceSectionId}`
                  )
                : sourceQuantityWrapper.innerHTML;
            }
          }
        }
      });
    }

    // Product media
    // Product media is replaced with DOM changes and re-initialization of initProductMediaGallery only when Variant media display is not set to "Show all" or when a product is linked to the variant (e.g., via Combined listings).
    // In most other cases, it updates via updateMedia without DOM changes.
    if (this.variantMediaDisplay !== "show_all" || this.connectedProductURL) {
      const mediaSource = html.querySelector(
        `[data-section="product-media-${sourceSectionId}"]`
      );
      const mediaDestination = document.querySelector(
        `[data-section="product-media-${currentSectionId}"]`
      );
      if (mediaSource && mediaDestination) {
        mediaDestination.innerHTML = mediaSource.innerHTML;

        const parentQuickView = this.closest("quick-view-modal");
        if (parentQuickView) {
          if (typeof parentQuickView.removeDOMElements === "function") {
            parentQuickView.removeDOMElements(mediaDestination);
          }
          if (typeof parentQuickView.initSlider === "function") {
            parentQuickView.initSlider();
          }
        } else {
          // Update zoom modal for Combined listings that was moved to body by ModalDialog.connectedCallback
          if (this.connectedProductURL) {
            const zoomModalSource = html.querySelector(
              `#ProductModal-${sourceSectionId}`
            );
            const zoomModalDest = document.querySelector(
              `#ProductModal-${currentSectionId}`
            );

            if (zoomModalSource && zoomModalDest) {
              const newZoomModal = zoomModalSource.cloneNode(true);
              newZoomModal.id = `ProductModal-${currentSectionId}`;
              uniquifySvgIds(newZoomModal);
              zoomModalDest.replaceWith(newZoomModal);
            }
          }

          const section = document.getElementById(
            `shopify-section-${currentSectionId}`
          );

          if (section && typeof window.initProductMediaGallery === "function") {
            window.initProductMediaGallery(section);
          }
        }
      }
    }

    // Replace other elements for Combined listings
    if (this.connectedProductURL) {
      // ...Src - source elements from response HTML
      // ...Dest - destination elements in the current DOM
      const productInfoSrc = html.getElementById(
        `ProductInfo-${sourceSectionId}`
      );
      const productInfoDest = document.getElementById(
        `ProductInfo-${currentSectionId}`
      );
      if (productInfoSrc && productInfoDest) {
        // Title
        const titleSrc = productInfoSrc.querySelector(".product__title");
        const titleDest = productInfoDest.querySelectorAll(".product__title");
        if (titleSrc) {
          titleDest.forEach((el) => {
            el.innerHTML = titleSrc.innerHTML;
          });
        }

        // Vendor
        const vendorSrc = productInfoSrc.querySelector(".product__vendor");
        const vendorDest = productInfoDest.querySelectorAll(".product__vendor");
        if (vendorSrc) {
          vendorDest.forEach((el) => {
            el.innerHTML = vendorSrc.innerHTML;
          });
        }

        // Description
        const descriptionSrc = productInfoSrc.querySelector(
          ".product__description"
        );
        const descriptionDest = productInfoDest.querySelectorAll(
          ".product__description"
        );
        if (descriptionSrc) {
          descriptionDest.forEach((el) => {
            el.innerHTML = descriptionSrc.innerHTML;
            el.classList.toggle(
              "hidden",
              descriptionSrc.classList.contains("hidden")
            );
          });
        }
      }

      // Complementary products
      const complementaryProductsSrc = productInfoSrc.querySelector(
        "product-recommendations.complementary-products"
      );
      const complementaryProductsDest = productInfoDest.querySelectorAll(
        "product-recommendations.complementary-products"
      );
      if (complementaryProductsSrc) {
        complementaryProductsDest.forEach((el) => {
          const clone = complementaryProductsSrc.cloneNode(true);
          uniquifySvgIds(clone);
          el.replaceWith(clone);
        });
      }
    }
  }

  toggleAddButton(disable = true, text) {
    const productForms = document.querySelectorAll(
      `#product-form-${this.dataset.section}, #product-form-installment-${this.dataset.section}, #sticky-bar-product-form-${this.dataset.section}`
    );
    productForms.forEach((productForm) => {
      const addButton = productForm.querySelector('[name="add"]');
      if (!addButton) return;

      const addButtonText = addButton.querySelector(".js-change-button-text");

      if (disable) {
        addButton.setAttribute("disabled", true);
        addButton.setAttribute("aria-disabled", true);
        if (text && addButtonText) {
          addButtonText.textContent = text;
          addButtonText.dataset.label = text;

          if (text === window.variantStrings.unavailable) {
            addButton.dataset.status = "unavailable";
          } else {
            addButton.dataset.status = "sold-out";
          }
        }
      } else {
        addButton.removeAttribute("disabled");
        addButton.removeAttribute("aria-disabled");
        if (addButtonText) {
          addButtonText.textContent = window.variantStrings.addToCart;
          addButtonText.dataset.label = window.variantStrings.addToCart;
        }
        addButton.dataset.status = "available";
      }
    });
  }

  toggleButtonsLoading(loading) {
    const buttonsWrapper = this.closest(".product")?.querySelectorAll(
      `[data-id="ProductButtons-${this.dataset.section}"]`
    );
    buttonsWrapper?.forEach((el) => {
      el.classList.toggle("loading", loading);
    });
  }

  setUnavailable() {
    const price = document.querySelectorAll(
      `[data-id="Price-${this.dataset.section}"]`
    );
    const priceSticky = document.querySelectorAll(
      `[data-id="PriceSticky-${this.dataset.section}"]`
    );
    const inventory = document.querySelectorAll(
      `[data-id="Inventory-${this.dataset.section}"]`
    );
    const sku = document.querySelectorAll(
      `[data-id="Sku-${this.dataset.section}"]`
    );
    const colorName = document.querySelectorAll(
      `[data-id^="ColorName-${this.dataset.section}"]`
    );
    const badges = document.querySelectorAll(
      `[data-id="Badges-${this.dataset.section}"]`
    );

    this.toggleAddButton(true, window.variantStrings.unavailable);

    price.forEach((el) => el.classList.add("visibility-hidden"));
    priceSticky.forEach((el) => el.classList.add("visibility-hidden"));
    inventory.forEach((el) => el.classList.add("visibility-hidden"));
    sku.forEach((el) => el.classList.add("visibility-hidden"));
    colorName.forEach((el) => el.classList.add("visibility-hidden"));
    badges.forEach((el) => el.classList.add("visibility-hidden"));
  }

  resetErrorMessage() {
    const productForms = document.querySelectorAll(
      `#product-form-${this.dataset.section}, #product-form-installment-${this.dataset.section}, #sticky-bar-product-form-${this.dataset.section}`
    );
    productForms.forEach((productForm) => {
      const parentEl =
        productForm.closest(".product-sticky-add-bar") ||
        productForm.closest("product-form");
      if (parentEl) {
        const errorWrapperEl = parentEl.querySelector(
          ".product-form__error-message-wrapper"
        );
        const errorMessageEl = errorWrapperEl?.querySelector(
          ".product-form__error-message"
        );
        if (!errorWrapperEl || !errorMessageEl) return;
        errorWrapperEl.setAttribute("hidden", true);
        errorMessageEl.textContent = "";
      }
    });
  }
}

if (!customElements.get("variant-picker")) {
  customElements.define("variant-picker", VariantPicker);
}

class VariantDropdownSelect extends HTMLElement {
  constructor() {
    super();

    this.currentEl = this.querySelector(".dropdown-select__current");
    this.optionsWrapperEl = this.querySelector(".dropdown-select__options");
    this.hiddenInput = this.querySelector("input[type='hidden']");
    if (!this.currentEl || !this.optionsWrapperEl || !this.hiddenInput) return;

    this.optionsEls = Array.from(this.optionsWrapperEl.querySelectorAll("li"));
    this.inputs = Array.from(this.optionsWrapperEl.querySelectorAll("input"));
    this.hasColorSwatch = this.currentEl?.classList?.contains(
      "dropdown-select__current--with-color"
    );
    this.isActive = false;

    this.optionPosition = this.getOptionPosition();
    this._onCurrentClick = this.onCurrentClick.bind(this);
    this._onCurrentKeyDown = this.onCurrentKeyDown.bind(this);
    this._onOptionsClick = this.onClickOption.bind(this);
    this._onKeyDownOptions = this.onKeyDownOptions.bind(this);
    this._onKeyUp = this.onKeyUp.bind(this);
    this._onOutsideClick = this.onOutsideClick.bind(this);
  }

  connectedCallback() {
    if (!this.currentEl || !this.optionsWrapperEl || !this.hiddenInput) return;
    this.currentEl.addEventListener("click", this._onCurrentClick);
    this.currentEl.addEventListener("keydown", this._onCurrentKeyDown);
    this.currentEl.addEventListener("dblclick", this.preventDoubleClick);
    this.optionsWrapperEl.addEventListener("click", this._onOptionsClick);
    this.optionsWrapperEl.addEventListener("keydown", this._onKeyDownOptions);
    this.addEventListener("keyup", this._onKeyUp);
    document.addEventListener("click", this._onOutsideClick);
  }

  disconnectedCallback() {
    if (!this.currentEl || !this.optionsWrapperEl || !this.hiddenInput) return;
    this.currentEl.removeEventListener("click", this._onCurrentClick);
    this.currentEl.removeEventListener("keydown", this._onCurrentKeyDown);
    this.currentEl.removeEventListener("dblclick", this.preventDoubleClick);
    this.optionsWrapperEl.removeEventListener("click", this._onOptionsClick);
    this.optionsWrapperEl.removeEventListener(
      "keydown",
      this._onKeyDownOptions
    );
    this.removeEventListener("keyup", this._onKeyUp);
    document.removeEventListener("click", this._onOutsideClick);
  }

  // The trigger is a native button (Enter and Space click it); the arrows open the list too.
  onCurrentClick(event) {
    event.stopPropagation();
    if (this.isActive) {
      this.onClose();
    } else {
      this.onOpen();
    }
  }

  onCurrentKeyDown(event) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (!this.isActive) this.onOpen();
  }

  preventDoubleClick(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  onClickOption(event) {
    const optionEl = event.target.closest("li");
    const currentValueEl = this.currentEl.querySelector(
      "[data-dropdown-current-value]"
    );

    if (
      !optionEl ||
      !currentValueEl ||
      !this.optionsWrapperEl.contains(optionEl)
    ) {
      event.preventDefault();
      return;
    }

    const newValue = optionEl.dataset.value;

    currentValueEl.textContent = newValue;
    this.hiddenInput.value = newValue;

    if (this.hasColorSwatch) {
      const newColor = optionEl.dataset.color;
      this.hiddenInput.dataset.colorSwatch = newColor;
      this.currentEl.style.setProperty("--swatch-color", newColor);
    }

    this.hiddenInput.dispatchEvent(new Event("change", { bubbles: true }));

    this.inputs.forEach((el) => el.removeAttribute("checked"));
    if (event.target.tagName === "INPUT") {
      event.target.setAttribute("checked", "true");
    }

    this.onClose();
    this.currentEl.focus();
  }

  // An open list keeps focus, like the localization select: Tab and the arrows move between the
  // options without picking them (the native radio arrows would pick each one), Enter or Space picks.
  onKeyDownOptions(event) {
    if (!this.isActive) return;
    const index = this.inputs.indexOf(event.target);
    const last = this.inputs.length - 1;
    if (last < 0) return;

    // Space picks on keyup (onKeyUp), so its release cannot click the trigger that takes the focus.
    if (event.key === " ") {
      event.preventDefault();
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (index !== -1) this.inputs[index].click();
      return;
    }

    let next = null;
    // the horizontal arrows follow the reading direction
    const isRtl = document.documentElement.dir === "rtl";
    const back =
      event.key === "ArrowUp" ||
      event.key === (isRtl ? "ArrowRight" : "ArrowLeft") ||
      (event.key === "Tab" && event.shiftKey);
    const forward =
      event.key === "ArrowDown" ||
      event.key === (isRtl ? "ArrowLeft" : "ArrowRight") ||
      (event.key === "Tab" && !event.shiftKey);

    if (back) {
      next = index <= 0 ? last : index - 1;
    } else if (forward) {
      next = index === -1 || index === last ? 0 : index + 1;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = last;
    }

    if (next === null) return;
    event.preventDefault();
    this.inputs[next].focus();
  }

  // Escape closes an open list only; its keyup stops here, so a modal around the picker stays open
  onKeyUp(event) {
    if (!this.isActive) return;

    if (event.key === " ") {
      const index = this.inputs.indexOf(event.target);
      if (index !== -1) {
        event.preventDefault();
        this.inputs[index].click();
      }
      return;
    }

    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    this.onClose();
    this.currentEl.focus();
  }

  onOpen() {
    document.querySelectorAll("variant-dropdown-select").forEach((dropdown) => {
      if (dropdown !== this && typeof dropdown.onClose === "function") {
        dropdown.onClose();
      }
    });

    this.optionsWrapperEl.classList.add("active");
    this.currentEl.setAttribute("aria-expanded", "true");
    this.isActive = true;

    const currentIndex = this.inputs.findIndex((inp) =>
      inp.hasAttribute("checked")
    );
    this.inputs[currentIndex >= 0 ? currentIndex : 0]?.focus();
  }

  onClose() {
    this.optionsWrapperEl.classList.remove("active");
    this.currentEl.setAttribute("aria-expanded", "false");
    this.isActive = false;
  }

  onOutsideClick(event) {
    if (!this.isActive || this.contains(event.target)) return;
    this.onClose();
  }

  getOptionPosition() {
    const parentFieldset = this.closest(".product-form__controls");
    return Number(parentFieldset?.dataset?.optionPosition || -1);
  }

  updateCurrentOption(selectedValues = []) {
    // Method is used to synchronize after changes options in sticky bar.
    if (this.optionPosition === -1) return;
    const currentValueEl = this.currentEl.querySelector(
      "[data-dropdown-current-value]"
    );

    if (!currentValueEl || !selectedValues || !selectedValues.length) return;

    const newValue = selectedValues[this.optionPosition - 1];

    currentValueEl.textContent = newValue;
    this.hiddenInput.value = newValue;

    this.optionsEls.forEach((optionEl) => {
      const liDataValue = optionEl.dataset.value;
      if (newValue === liDataValue && this.hasColorSwatch) {
        const newColor = optionEl.dataset.color;
        this.hiddenInput.dataset.colorSwatch = newColor;
        this.currentEl.style.setProperty("--swatch-color", newColor);
      }
    });
  }
}

if (!customElements.get("variant-dropdown-select")) {
  customElements.define("variant-dropdown-select", VariantDropdownSelect);
}

class ProductForm extends HTMLElement {
  constructor() {
    super();
    this._initialized = false;
  }

  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;

    if (this.querySelector("form")) {
      this.form = this.querySelector("form");
      this.form.querySelector("[name=id]").disabled = false;
      this.form.addEventListener("submit", this.onSubmitHandler.bind(this));
    } else {
      if (this.querySelector("[name=id]")) {
        this.querySelector("[name=id]").disabled = false;
      }
      this.querySelector("button[type=submit]")?.addEventListener(
        "click",
        this.onSubmitHandler.bind(this)
      );
    }

    this.cartUIElement =
      this.closest("cart-drawer") ||
      document.querySelector("cart-notification") ||
      document.querySelector("cart-drawer");
    this.submitButton = this.querySelector('[type="submit"]');
    if (this.cartUIElement) {
      this.submitButton.setAttribute("aria-haspopup", "dialog");
    }

    this.hideErrors = this.dataset.hideErrors === "true";
  }

  onSubmitHandler(event) {
    event.preventDefault();
    if (this.submitButton.getAttribute("aria-disabled") === "true") return;

    this.handleErrorMessage();

    this.submitButton.classList.add("loading");
    const btnSpinner =
      this.submitButton.querySelector(".button-loader") ||
      this.submitButton.querySelector(".loading-overlay__spinner");
    if (btnSpinner) btnSpinner.classList.remove("hidden");

    const config = fetchConfig("javascript");
    config.headers["X-Requested-With"] = "XMLHttpRequest";
    delete config.headers["Content-Type"];

    const formData = new FormData(this.form);
    if (!this.form) {
      formData.append("id", this.querySelector("[name=id]").value);
    }

    // A blank property is still hashed into the line item key, so an untouched optional field
    // would split the variant into a second cart line next to an add that carries none
    Array.from(formData.entries()).forEach(([name, value]) => {
      if (!name.startsWith("properties[")) return;
      if (typeof value === "string" && value.trim() === "") {
        formData.delete(name);
      }
    });

    if (this.cartUIElement) {
      formData.append(
        "sections",
        this.cartUIElement
          .getSectionsToRender()
          .map((section) => section.section)
      );
      formData.append("sections_url", window.location.pathname);
    }
    config.body = formData;

    fetch(`${routes.cart_add_url}`, config)
      .then((response) => response.json())
      .then((response) => {
        // If there is a status in the response, then this is an error
        // https://shopify.dev/docs/api/ajax/reference/cart#error-responses
        if (response.status) {
          publish(PUB_SUB_EVENTS.cartError, {
            source: "product-form",
            productVariantId: formData.get("id"),
            errors: response.description,
            message: response.message,
          });

          // [Start theme custom event] - Cart error event
          document.dispatchEvent(
            new CustomEvent("cart:error", {
              detail: {
                errors: response.description,
                message: response.message,
              },
            })
          );
          const refreshCartUIEvent = new CustomEvent("cart:refresh");
          document.dispatchEvent(refreshCartUIEvent);
          // [End theme custom event] - Cart error event

          this.handleErrorMessage(response.description);
          const soldOutMessage =
            this.submitButton.querySelector(".sold-out-message");
          if (!soldOutMessage) return;
          this.submitButton.setAttribute("aria-disabled", true);
          this.submitButton.querySelector("span").classList.add("hidden");
          soldOutMessage.classList.remove("hidden");
          this.error = true;
          return;
        } else if (!this.cartUIElement) {
          window.location = window.routes.cart_url;
          return;
        }

        if (!this.error) {
          publish(PUB_SUB_EVENTS.cartUpdate, {
            source: "product-form",
            productVariantId: formData.get("id"),
          });
        }
        this.error = false;

        // [Start theme custom event] - Variant addition event
        document.dispatchEvent(
          new CustomEvent("variant:add", {
            detail: {
              variant: {
                id: response.variant_id || formData.get("id"),
                quantity:
                  response.quantity || Number(formData.get("quantity") || 1),
                product_title: response.product_title || "",
                variant_title: response.variant_title || "",
                image: response.image || null,
              },
              formElement: this.form,
            },
          })
        );
        // [End theme custom event] - Variant addition event

        // [Start theme custom event] - Cart change event
        fetch(`${routes.cart_url}.js`)
          .then((response) => {
            return response.text();
          })
          .then((state) => {
            const parsedState = JSON.parse(state);
            document.dispatchEvent(
              new CustomEvent("cart:change", {
                detail: {
                  cart: parsedState,
                },
              })
            );
          })
          .catch((error) => {
            console.error("Error fetching cart state:", error);
          });
        // [End theme custom event] - Cart change event

        let activeElement = document.activeElement;

        // add to cart from quick-view modal
        const quickAddModal = this.closest("quick-view-modal");
        if (quickAddModal && typeof quickAddModal?.hide === "function") {
          activeElement = quickAddModal.openedBy;
          document.body.addEventListener(
            "quick-view-closed",
            () => {
              setTimeout(() => {
                this.cartUIElement.setActiveElement(activeElement);
                this.cartUIElement.renderContents(response);
              });
            },
            { once: true }
          );
          quickAddModal.hide(true);
          return;
        }

        this.cartUIElement.setActiveElement(activeElement);
        this.cartUIElement.renderContents(response);
      })
      .catch((e) => {
        console.error(e);
      })
      .finally(() => {
        if (this.cartUIElement?.closest("cart-notification")) {
          const cartDrawer = document.querySelector("cart-drawer");
          if (cartDrawer && cartDrawer.classList.contains("is-empty")) {
            cartDrawer.classList.remove("is-empty");
          }
        }

        if (
          this.cartUIElement?.closest("cart-drawer") &&
          this.cartUIElement?.classList.contains("is-empty")
        ) {
          this.cartUIElement.classList.remove("is-empty");
        }
        if (!this.error) this.submitButton.removeAttribute("aria-disabled");
        this.submitButton.classList.remove("loading");
        if (btnSpinner) btnSpinner.classList.add("hidden");
      });
  }

  handleErrorMessage(errorMessage = false) {
    if (this.hideErrors) return;

    // The wrapper usually sits inside <product-form>;
    // the sticky bar and the product cards render it outside the form.
    if (!this.errorMessageWrapper) {
      const errorWrapperSelector = ".product-form__error-message-wrapper";
      const errorWrapperEl =
        this.querySelector(errorWrapperSelector) ||
        this.closest(
          ".product-sticky-add-bar, .product-card, .product-card-horizontal"
        )?.querySelector(errorWrapperSelector);
      const errorMessageEl = errorWrapperEl?.querySelector(
        ".product-form__error-message"
      );
      if (!errorMessageEl) return;

      this.errorMessageWrapper = errorWrapperEl;
      this.errorMessage = errorMessageEl;
    }

    if (this.errorTimeoutId) {
      clearTimeout(this.errorTimeoutId);
      this.errorTimeoutId = null;
    }

    this.errorMessageWrapper.toggleAttribute("hidden", !errorMessage);

    if (errorMessage) {
      this.errorMessage.textContent = errorMessage;

      if (this.errorMessageWrapper.hasAttribute("data-auto-hide")) {
        this.errorTimeoutId = setTimeout(() => {
          this.errorMessageWrapper.toggleAttribute("hidden", true);
          this.errorMessage.textContent = "";
          this.errorTimeoutId = null;
        }, 3000);
      }
    }
  }
}

if (!customElements.get("product-form")) {
  customElements.define("product-form", ProductForm);
}

class ProductCard extends HTMLElement {
  // Card-specific functionality: the optional media slider, and picking a color swatch
  // switches the card to that variant — its image (or slide), the overlay and title links,
  // and the quick view trigger.
  constructor() {
    super();

    this.productData = new Map();
    this.onSwatchChange = this.onSwatchChange.bind(this);
    this.preloadSlides = this.preloadSlides.bind(this);
  }

  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;

    this.swatchesWrapper = this.querySelector(".product-card__color-swatches");
    this.swatchesWrapper?.addEventListener("change", this.onSwatchChange);
    this.initSlider();
    this.initFeatureGroups();
  }

  disconnectedCallback() {
    this.swatchesWrapper?.removeEventListener("change", this.onSwatchChange);
    this.destroySlider();
    this.featureGroupObserver?.disconnect();
    this.featureGroupObserver = null;
    this._initialized = false;
  }

  // A feature pair that no longer fits one line stacks; the styles hide its divider then.
  // Only the divider changes, so marking the pair never moves the features themselves.
  initFeatureGroups() {
    const rows = [...this.querySelectorAll(".product-card__feature-group-row")];
    if (!rows.length || typeof ResizeObserver === "undefined") return;

    this.featureGroupObserver = new ResizeObserver(() => {
      rows.forEach((row) => {
        const [first, second] = row.children;
        const stacked = Boolean(
          first &&
          second &&
          second.offsetTop >= first.offsetTop + first.offsetHeight
        );
        row.classList.toggle(
          "product-card__feature-group-row--stacked",
          stacked
        );
      });
    });
    rows.forEach((row) => this.featureGroupObserver.observe(row));
  }

  initSlider() {
    const sliderEl = this.querySelector(".product-card__slider");
    if (!sliderEl || typeof Swiper === "undefined") return;

    // A card moved in the DOM re-inits over whatever it shows, so the rendered slides are
    // kept from the first run — a combined listing value may have replaced them since.
    if (!this.renderedSlides) {
      this.renderedSlides = [...sliderEl.querySelectorAll(".swiper-slide")];
    }

    this.slider = new Swiper(sliderEl, {
      slidesPerView: 1,
      speed: 500,
      rewind: true,
      // The card may sit in a section slider. While the card slider can still move it keeps
      // the gesture (nested), and a swipe past its first or last slide goes on to the
      // section instead (touchReleaseOnEdges needs loop off — rewind keeps the arrows going).
      nested: true,
      touchReleaseOnEdges: true,
      // the media link covers the slides from outside the wrapper
      touchEventsTarget: "container",
      mousewheel: {
        forceToAxis: true,
      },
      navigation: {
        nextEl: this.querySelector(
          ".slider-nav-button--card.slider-nav-button--next"
        ),
        prevEl: this.querySelector(
          ".slider-nav-button--card.slider-nav-button--prev"
        ),
        disabledClass: "swiper-button-disabled",
      },
      a11y: {
        scrollOnFocus: false,
      },
      on: {
        touchStart: this.preloadSlides,
        slideChange: this.preloadSlides,
      },
    });

    this.addEventListener("pointerenter", this.preloadSlides);
    this.addEventListener("focusin", this.preloadSlides);
  }

  destroySlider() {
    this.removeEventListener("pointerenter", this.preloadSlides);
    this.removeEventListener("focusin", this.preloadSlides);
    this.slider?.destroy(true, true);
    this.slider = null;
  }

  // The slides are lazy and clipped by the slider, so an image would only start loading
  // once its slide is already moving in. The neighbours of the current slide load ahead.
  preloadSlides() {
    const slides = this.slider?.slides;
    if (!slides?.length) return;

    const index = this.slider.activeIndex;
    [index - 1, index + 1].forEach((neighbour) => {
      slides[(neighbour + slides.length) % slides.length]
        ?.querySelectorAll('img[loading="lazy"]')
        .forEach((image) => {
          image.loading = "eager";
        });
    });
  }

  // A value without media of its own goes back to the first slide, as the single image
  // restores the rendered one.
  slideToMedia(mediaId) {
    const index = mediaId
      ? this.slider.slides.findIndex(
          (slide) => slide.dataset.mediaId === mediaId
        )
      : -1;
    this.slider.slideTo(Math.max(index, 0));
  }

  // A combined listing value is another product with media of its own, so the slides are
  // rebuilt from it; a value of this product brings the rendered slides back.
  replaceSlides(media) {
    const template = this.renderedSlides?.[0];
    const images = (media || [])
      .map((item) => ({
        src: item.preview_image?.src || item.src,
        width: item.preview_image?.width || item.width,
        alt: item.alt,
      }))
      .filter((image) => image.src);
    if (!template || !images.length) return;

    const slides = images.map((image) => {
      const slide = template.cloneNode(true);
      delete slide.dataset.mediaId;
      const element = slide.querySelector("img");
      if (element) this.setMediaImage(element, image);
      return slide;
    });

    this.slider.removeAllSlides();
    this.slider.appendSlide(slides);
    this.slider.slideTo(0, 0);
    this.hasReplacedSlides = true;
  }

  restoreSlides() {
    if (!this.hasReplacedSlides) return;

    this.slider.removeAllSlides();
    this.slider.appendSlide(this.renderedSlides);
    this.hasReplacedSlides = false;
  }

  // The hover swap lives behind (hover: hover) in the card styles, so without a pointer
  // the variant image goes into the featured slot instead — otherwise it is never seen.
  get canHoverSwap() {
    return window.matchMedia("(hover: hover)").matches;
  }

  get productUrl() {
    if (this._productUrl === undefined) {
      const url =
        this.dataset.productUrl ||
        this.querySelector(
          ".product-card__media-link, .product-card__name a"
        )?.getAttribute("href");
      this._productUrl = url && url !== "#" ? url.split("?")[0] : null;
    }

    return this._productUrl;
  }

  getProductData(url) {
    if (!this.productData.has(url)) {
      this.productData.set(
        url,
        fetch(`${url}.js`)
          .then((response) => {
            if (!response.ok) throw new Error(response.status);
            return response.json();
          })
          .catch((error) => {
            // A failed request must not pin the card — the next pick retries.
            this.productData.delete(url);
            throw error;
          })
      );
    }

    return this.productData.get(url);
  }

  onSwatchChange(event) {
    const input = event.target;
    if (!input.matches('input[type="radio"]')) return;

    // A combined listing keeps its option values on separate products, so such a value
    // points the card at that product instead of at a variant of this one.
    const connectedUrl = input.dataset.connectedProductUrl;
    const variantId = parseInt(input.dataset.variantId, 10);
    const targetUrl = connectedUrl || this.productUrl;
    if (!targetUrl || (!connectedUrl && !variantId)) return;

    this.updateLinks(connectedUrl || `${this.productUrl}?variant=${variantId}`);

    // Quick picks across products can resolve out of order; only the latest one
    // may touch the media.
    this.pendingInput = input;

    // The slider already holds every media of this product, so a variant only needs its slide.
    if (this.slider && !connectedUrl) {
      this.restoreSlides();
      this.slideToMedia(input.dataset.mediaId);
      return;
    }

    this.getProductData(targetUrl.split("?")[0])
      .then((product) => {
        if (this.pendingInput !== input) return;

        if (this.slider) {
          this.replaceSlides(product.media);
          return;
        }

        const image = connectedUrl
          ? product.media?.find((item) => item.media_type === "image")
          : product.variants?.find((item) => item.id === variantId)
              ?.featured_image;

        this.updateMedia(image);
      })
      .catch(() => {});
  }

  // Keeps the card on the picked value: the links navigate to it and the quick view
  // opens with it already selected.
  updateLinks(url) {
    this.querySelectorAll(
      ".product-card__media-link, .product-card__name a"
    ).forEach((link) => link.setAttribute("href", url));

    const quickViewOpener = this.querySelector(
      ".product-card__quick-view [data-product-url]"
    );
    if (quickViewOpener) quickViewOpener.dataset.productUrl = url;

    // The modal is moved to <body> on connect, so it is reached through the opener;
    // "View full details" is cloned into it from this template on open.
    const modalSelector =
      quickViewOpener?.closest("modal-opener")?.dataset.modal;
    const modal = modalSelector ? document.querySelector(modalSelector) : null;
    modal
      ?.querySelector("template[data-full-details-button]")
      ?.content.querySelector("a")
      ?.setAttribute("href", url);
  }

  updateMedia(image) {
    const media = this.querySelector(".product-card__media");
    const mainImage = media?.querySelector(
      "img.product-card__media-item:not(.product-card__media-item--second)"
    );
    if (!mainImage) return;

    // Hover effect "Zoom" and "None" leave the card with a single image, so the variant
    // image takes the featured slot and stays there after mouse-out.
    const swapsOnHover =
      media.classList.contains(
        "product-card__media--hover-show_second_image"
      ) && this.canHoverSwap;

    if (!swapsOnHover) {
      this.setMediaImage(mainImage, image);
      return;
    }

    // Hover effect "Second image": the variant image becomes the hover one, so the
    // featured image comes back on mouse-out.
    let secondImage = media.querySelector(".product-card__media-item--second");
    if (!secondImage) {
      if (!image?.src) return;

      secondImage = mainImage.cloneNode();
      secondImage.classList.add("product-card__media-item--second");
      secondImage.loading = "lazy";
      mainImage.after(secondImage);
    }

    this.setMediaImage(secondImage, image);
  }

  // A value without an image of its own restores the rendered one, so the card never
  // keeps showing the previously picked color.
  setMediaImage(element, image) {
    if (!element._renderedImage) {
      element._renderedImage = {
        src: element.getAttribute("src"),
        srcset: element.getAttribute("srcset"),
        alt: element.getAttribute("alt"),
      };
    }

    if (!image?.src) {
      Object.entries(element._renderedImage).forEach(([name, value]) => {
        if (value === null) {
          element.removeAttribute(name);
        } else {
          element.setAttribute(name, value);
        }
      });
      return;
    }

    const separator = image.src.includes("?") ? "&" : "?";
    const maxWidth = image.width || 1600;
    const widths = [360, 540, 720, 990, 1200, 1600, 2000, 2400].filter(
      (width) => width <= maxWidth
    );
    if (!widths.length) widths.push(maxWidth);

    const srcWidth =
      widths.find((width) => width >= 990) || widths[widths.length - 1];

    element.srcset = widths
      .map((width) => `${image.src}${separator}width=${width} ${width}w`)
      .join(", ");
    element.src = `${image.src}${separator}width=${srcWidth}`;
    element.alt = image.alt || element._renderedImage.alt || "";
  }
}

if (!customElements.get("product-card")) {
  customElements.define("product-card", ProductCard);
}

class ProductRecommendations extends HTMLElement {
  constructor() {
    super();
    this.recommendationsSlider = null;
  }

  connectedCallback() {
    if (this._initialized) {
      if (!this.recommendationsSlider) this.initComplementarySlider();
      return;
    }
    this.initProductRecommendations();
  }

  disconnectedCallback() {
    this.recommendationsSlider?.destroy(true, true);
    this.recommendationsSlider = null;
  }

  initProductRecommendations() {
    this.enableLoading();

    fetch(this.dataset.url)
      .then((response) => response.text())
      .then((text) => {
        const html = document.createElement("div");
        html.innerHTML = text;
        const recommendations = html.querySelector("product-recommendations");
        if (!recommendations) return;

        if (recommendations.innerHTML.trim().length) {
          this.replaceChildren(...recommendations.children);
        }

        if (recommendations.hasAttribute("data-section-has-card-slider")) {
          this.setAttribute("data-section-has-card-slider", "true");
          initSectionSliderLayout(this);
        } else if (recommendations.hasAttribute("data-is-complementary")) {
          this.initComplementarySlider();
        }

        if (recommendations.hasAttribute("data-products-count")) {
          this.setAttribute(
            "data-products-count",
            recommendations.getAttribute("data-products-count")
          );
        }
      })
      .catch((e) => {
        console.error(e);
      })
      .finally(() => {
        this.disableLoading();
        this._initialized = true;
      });
  }

  // Complementary products slide from two products on; the edge fade drops at the end.
  initComplementarySlider() {
    const sliderEl = this.querySelector(".js-complementary-slider");
    if (!sliderEl) return;

    const prevBtn = this.querySelector(".slider-nav-button--prev");
    const nextBtn = this.querySelector(".slider-nav-button--next");
    const paginationEl = this.querySelector(".slider-pagination");
    const toggleEdge = (swiper) => {
      sliderEl.classList.toggle(
        "complementary-products__slider--end",
        swiper.isEnd
      );
    };

    const sliderSettings = {
      loop: false,
      slidesPerView: "auto",
      spaceBetween: 8,
      speed: 800,
      allowTouchMove: true,
      watchOverflow: true,
      mousewheel: {
        forceToAxis: true,
      },
      a11y: {
        scrollOnFocus: false,
      },
      navigation:
        prevBtn && nextBtn
          ? {
              nextEl: nextBtn,
              prevEl: prevBtn,
              disabledClass: "swiper-button-disabled",
            }
          : false,
      pagination: paginationEl
        ? {
            el: paginationEl,
            type: "progressbar",
          }
        : false,
      on: {
        init: toggleEdge,
        progress: toggleEdge,
        resize: toggleEdge,
      },
    };

    this.recommendationsSlider?.destroy(true, true);
    this.recommendationsSlider = new Swiper(sliderEl, sliderSettings);
  }

  enableLoading() {
    const loadingEl = this.querySelector(".product-recommendations-loading");
    if (loadingEl) loadingEl.style.display = "flex";
  }

  disableLoading() {
    const loadingEl = this.querySelector(".product-recommendations-loading");
    if (loadingEl) loadingEl.remove();
  }
}

if (!customElements.get("product-recommendations")) {
  customElements.define("product-recommendations", ProductRecommendations);
}

class LocalizationForm extends HTMLElement {
  constructor() {
    super();
    this.elements = {
      input: this.querySelector(
        'input[name="locale_code"], input[name="country_code"]'
      ),
      button: this.querySelector("button"),
      panel: this.querySelector("ul"),
    };
    // a hidden input's value IS its attribute, so the rendered value is kept here for restoreSelection()
    this.initialValue = this.elements.input?.value;

    this.handleDocumentClick = this.handleDocumentClick.bind(this);
    this.elements.button.addEventListener("click", this.togglePanel.bind(this));
    this.addEventListener("keydown", this.onEscapePress.bind(this));
    this.addEventListener("keyup", this.onEscapeRelease.bind(this));
    this.elements.panel.addEventListener(
      "keydown",
      this.onPanelKeyDown.bind(this)
    );

    this.querySelectorAll("a").forEach((item) =>
      item.addEventListener("click", this.onItemClick.bind(this))
    );
  }

  connectedCallback() {
    document.addEventListener("click", this.handleDocumentClick);
  }

  disconnectedCallback() {
    document.removeEventListener("click", this.handleDocumentClick);
  }

  handleDocumentClick(event) {
    if (!this.contains(event.target)) {
      this.hidePanel();
    }
  }

  hidePanel() {
    this.elements.button.setAttribute("aria-expanded", "false");
    this.elements.panel.setAttribute("hidden", true);
  }

  // Focus moves into the list without scrolling anything: Safari centres a focused element in every scroll box around
  // it, so the mobile drawer jumped away from the list opening at its bottom. The list brings its current option into
  // view itself.
  showPanel() {
    this.elements.button.setAttribute("aria-expanded", "true");
    this.elements.panel.removeAttribute("hidden");
    const options = this.getOptions();
    const current =
      options.find((item) => item.hasAttribute("aria-current")) || options[0];
    if (!current) return;
    const panel = this.elements.panel;
    panel.scrollTop =
      current.offsetTop - (panel.clientHeight - current.offsetHeight) / 2;
    current.focus({ preventScroll: true });
  }

  focusOption(option) {
    option.focus({ preventScroll: true });
    option.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  getOptions() {
    return Array.from(this.elements.panel.querySelectorAll("a"));
  }

  // An open list keeps focus: Tab and the arrows cycle through its options until a pick or Escape closes it.
  // The index comes from the event target, because a modal trap around the select (capture phase) may already
  // have moved focus when the last option is also the last control of the modal.
  onPanelKeyDown(event) {
    if (this.elements.panel.hasAttribute("hidden")) return;
    const options = this.getOptions();
    if (!options.length) return;

    const index = options.indexOf(event.target);
    const last = options.length - 1;
    let next = null;

    if (
      event.key === "Tab" ||
      event.key === "ArrowDown" ||
      event.key === "ArrowUp"
    ) {
      const back =
        event.key === "ArrowUp" || (event.key === "Tab" && event.shiftKey);
      if (index === -1) next = back ? last : 0;
      else
        next = back
          ? index === 0
            ? last
            : index - 1
          : index === last
            ? 0
            : index + 1;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = last;
    }

    if (next === null) return;
    event.preventDefault();
    this.focusOption(options[next]);
  }

  togglePanel() {
    if (this.elements.button.getAttribute("aria-expanded") === "true") {
      this.hidePanel();
    } else {
      this.showPanel();
    }
  }

  // Escape closes an open list only; its keyup stops here, so a modal around the select stays open
  onEscapePress(event) {
    if (event.key !== "Escape") return;
    this.escapeClosedPanel =
      this.elements.button.getAttribute("aria-expanded") === "true";
    this.hidePanel();
    if (this.escapeClosedPanel) this.elements.button.focus();
  }

  onEscapeRelease(event) {
    if (event.key !== "Escape" || !this.escapeClosedPanel) return;
    this.escapeClosedPanel = false;
    event.stopPropagation();
  }

  onItemClick(event) {
    event.preventDefault();
    // inside a shared form (the header modal) a pick only selects; the form's submit button applies every select
    if (this.dataset.submit === "manual") {
      this.selectItem(event.currentTarget);
      this.hidePanel();
      this.elements.button.focus();
      return;
    }
    this.elements.input.value = event.currentTarget.dataset.value;
    this.querySelector("form")?.submit();
    this.hidePanel();
  }

  selectItem(link) {
    if (!link) return;
    this.elements.input.value = link.dataset.value;
    this.querySelectorAll(".localization-select__link").forEach((item) => {
      const isActive = item === link;
      item.classList.toggle("localization-select__link--active", isActive);
      if (isActive) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    });

    const value = this.elements.button.querySelector(
      ".localization-select__value"
    );
    const label = link.querySelector(".localization-select__label");
    if (value && label) {
      value.textContent = label.textContent.replace(/\s+/g, " ").trim();
    }

    const flag = this.elements.button.querySelector(
      ".localization-select__flag"
    );
    const linkFlag = link.querySelector(".localization-select__flag");
    if (flag && linkFlag) flag.innerHTML = linkFlag.innerHTML;
  }

  // Drops a pick that was never applied (the header modal closed without submitting)
  restoreSelection() {
    if (this.dataset.submit !== "manual") return;
    const initial = this.initialValue;
    if (this.elements.input.value === initial) return;
    this.selectItem(
      Array.from(this.querySelectorAll(".localization-select__link")).find(
        (item) => item.dataset.value === initial
      )
    );
  }
}

if (!customElements.get("localization-form")) {
  customElements.define("localization-form", LocalizationForm);
}

class CountdownTimer extends HTMLElement {
  constructor() {
    super();

    this.enableMockTimer =
      this.getAttribute("data-enable-mock-timer") === "true";

    if (this.enableMockTimer) {
      // get data for infinite mock timer
      const INFINITE_DAYS = Number(this.getAttribute("data-mock-end-day") || 2);
      const DIFF_HOURS = Number(this.getAttribute("data-mock-end-hour") || 3);
      const now = new Date();
      const futureDate = new Date(
        now.getTime() + (INFINITE_DAYS * 24 + DIFF_HOURS) * 60 * 60 * 1000
      );
      const year = futureDate.getFullYear();
      const month = String(futureDate.getMonth() + 1).padStart(2, "0");
      const day = String(futureDate.getDate()).padStart(2, "0");
      const hours = String(futureDate.getHours()).padStart(2, "0");
      const minutes = String(futureDate.getMinutes()).padStart(2, "0");
      this.endDate = `${year}-${month}-${day}`;
      this.endTime = `${hours}:${minutes}`;
    } else {
      // get data from section settings
      this.endDate = this.getAttribute("data-end-date");
      this.endTime = this.getAttribute("data-end-time");
      const offset = this.getAttribute("data-end-offset") || "";
      this.endOffset = /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : "";
    }
    this.interval;
    this.isStarted = false;
  }

  // Started on connect: a loop slider moves its slides in the DOM, which disconnects the timer.
  connectedCallback() {
    this.setInterval(this.endDate, this.endTime);
  }

  onInit(endDate, endTime) {
    this.completeBehavior = this.getAttribute("data-complete-behavior");
    this.parentEl = this.closest(".block-countdown-timer");
    this.countdownTimerEl = this.querySelector(".countdown-timer__timer");
    this.countdownEndEl = this.querySelector(".countdown-timer__end");
    this.daysEl = this.querySelector(".js-countdown-timer-days");
    this.hoursEl = this.querySelector(".js-countdown-timer-hours");
    this.minutesEl = this.querySelector(".js-countdown-timer-minutes");
    this.secondsEl = this.querySelector(".js-countdown-timer-seconds");
    // ----------------------------------------------------------------
    const countdownDate = new Date(
      `${endDate}T${endTime}:00${this.endOffset || ""}`
    );
    // a date that does not exist (30 February) keeps the digits the page was rendered with
    if (Number.isNaN(countdownDate.getTime())) {
      clearInterval(this.interval);
      return;
    }
    const now = new Date();
    const distance = countdownDate.getTime() - now.getTime();
    const days = Math.floor(distance / (1000 * 60 * 60 * 24));
    const hours = Math.floor(
      (distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)
    );
    const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((distance % (1000 * 60)) / 1000);
    // ----------------------------------------------------------------
    if (distance < 0 && this.completeBehavior === "hide_block") {
      if (this.parentEl) {
        this.parentEl.style.display = "none";
      }
      this.style.display = "none";
      clearInterval(this.interval);
    } else if (distance < 0 && this.completeBehavior === "show_message") {
      if (this.countdownTimerEl) {
        this.countdownTimerEl.style.display = "none";
      }
      if (this.countdownEndEl) {
        this.countdownEndEl.style.display = "flex";
      }
      clearInterval(this.interval);
    } else {
      if (this.daysEl) {
        this.daysEl.textContent = this.getTwoDigitTime(days);
      }

      if (this.hoursEl) {
        this.hoursEl.textContent = this.getTwoDigitTime(hours);
      }

      if (this.minutesEl) {
        this.minutesEl.textContent = this.getTwoDigitTime(minutes);
      }

      if (this.secondsEl) {
        this.secondsEl.textContent = this.getTwoDigitTime(seconds);
      }
    }
  }

  getTwoDigitTime(time) {
    if (String(time).length === 1) {
      return "0" + time;
    }
    if (String(time) === "-1") {
      return "00";
    }
    return time;
  }

  setInterval(endDate, endTime) {
    clearInterval(this.interval);
    this.interval = setInterval(this.onInit.bind(this, endDate, endTime), 1000);
  }

  disconnectedCallback() {
    clearInterval(this.interval);
  }
}

if (!customElements.get("countdown-timer")) {
  customElements.define("countdown-timer", CountdownTimer);
}

// Edge clamp shared by every decor sticker: the rotated box at full scale stays 16px inside
// its frame — the viewport, or the slide / band it rides in, since those sit translated
// off-screen until they are shown. The shift is measured from real rects in physical px and
// applied as `translate` on the positioned element, so it composes with the transform and
// needs no RTL mirroring. One rAF batch, one resize listener, one ResizeObserver for all.
const DECOR_STICKER_GUTTER = 16;
// A panel that travels off-screen (a pinned image-with-text group…) opts in with data-decor-sticker-frame
const DECOR_STICKER_FRAME_SELECTOR =
  ".swiper-slide, [data-decor-sticker-frame]";
const DECOR_STICKER_SHIFT_PROP = "--decor-sticker-shift-x";
// A slide the section switches itself (no Swiper) opts in with data-decor-sticker-scope + is-active
const DECOR_STICKER_SCOPE_SELECTOR =
  ".swiper-slide, [data-decor-sticker-scope]";

const decorStickerClamp = {
  stickers: new Set(),
  pending: new Set(),
  frame: 0,
  resizeObserver: null,
  onResize: null,

  add(sticker) {
    if (this.stickers.has(sticker)) return;

    if (!this.stickers.size) {
      this.onResize = () =>
        this.stickers.forEach((item) => this.schedule(item));
      window.addEventListener("resize", this.onResize);
      window.addEventListener("orientationchange", this.onResize);

      if ("ResizeObserver" in window) {
        this.resizeObserver = new ResizeObserver((entries) => {
          entries.forEach(({ target }) => {
            this.stickers.forEach((item) => {
              if (item === target || item.clampHost === target)
                this.schedule(item);
            });
          });
        });
      }
    }

    this.stickers.add(sticker);

    // the sticker itself (its label changed) and its positioning context (the heading reflowed)
    if (this.resizeObserver) {
      this.resizeObserver.observe(sticker);
      if (sticker.clampHost) this.resizeObserver.observe(sticker.clampHost);
    }

    this.schedule(sticker);
    document.fonts?.ready.then(() => {
      if (this.stickers.has(sticker)) this.schedule(sticker);
    });
  },

  remove(sticker) {
    if (!this.stickers.delete(sticker)) return;

    this.pending.delete(sticker);
    sticker.clampTarget?.style.removeProperty(DECOR_STICKER_SHIFT_PROP);

    if (this.resizeObserver) {
      this.resizeObserver.unobserve(sticker);
      const hostShared = Array.from(this.stickers).some(
        (item) => item.clampHost === sticker.clampHost
      );
      if (sticker.clampHost && !hostShared) {
        this.resizeObserver.unobserve(sticker.clampHost);
      }
    }

    if (this.stickers.size) return;

    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("orientationchange", this.onResize);
    this.onResize = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pending.clear();
  },

  schedule(sticker) {
    this.pending.add(sticker);
    if (this.frame) return;

    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const batch = Array.from(this.pending);
      this.pending.clear();

      // every read first, then every write, so the batch lays out once
      batch
        .map((item) => [item, item.measureClampShift()])
        .forEach(([item, shift]) => item.applyClampShift(shift));
    });
  },
};

// A slide only scopes a reveal when a Swiper actually runs it: a lone slide keeps its
// `.swiper-slide` class but never becomes `swiper-slide-active`, so it falls back to the viewport
function resolveRevealScope(el, selector) {
  const scope = el.closest(selector);
  if (
    scope &&
    scope.classList.contains("swiper-slide") &&
    !scope.closest(".swiper")
  ) {
    return null;
  }
  return scope;
}

// Decor stickers pop in once they pass the middle of the viewport (or, for one that can
// never get there, once it is fully visible). Inside a slider the reveal waits for the
// slide to become active, so it replays on every visit to that slide.
class DecorSticker extends HTMLElement {
  connectedCallback() {
    const wrapper = this.parentElement;
    this.clampTarget = wrapper?.classList.contains("block-decor-sticker")
      ? wrapper
      : this;
    this.clampHost = this.clampTarget.parentElement;
    decorStickerClamp.add(this);

    if (this.observers) return;

    this.slide = resolveRevealScope(this, DECOR_STICKER_SCOPE_SELECTOR);
    this.passedMidline = false;
    this.fullyVisible = false;

    const onEntries = (key) => (entries) => {
      entries.forEach((entry) => {
        this[key] = entry.isIntersecting;
      });
      this.update();
    };

    this.observers = [
      new IntersectionObserver(onEntries("passedMidline"), {
        rootMargin: "0px 0px -25% 0px",
        threshold: 0,
      }),
      new IntersectionObserver(onEntries("fullyVisible"), { threshold: 1 }),
    ];
    this.observers.forEach((observer) => observer.observe(this));

    if (this.slide) {
      this.slideObserver = new MutationObserver(() => {
        this.update();
        decorStickerClamp.schedule(this);
      });
      this.slideObserver.observe(this.slide, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
  }

  disconnectedCallback() {
    decorStickerClamp.remove(this);
    this.stopWatchingViewport();
    this.cancelShrink();

    if (this.slideObserver) {
      this.slideObserver.disconnect();
      this.slideObserver = null;
    }
  }

  stopWatchingViewport() {
    if (!this.observers) return;

    this.observers.forEach((observer) => observer.disconnect());
    this.observers = null;
  }

  update() {
    const inView = this.passedMidline || this.fullyVisible;

    if (this.slide) {
      const isActive =
        this.slide.classList.contains("swiper-slide-active") ||
        (this.slide.hasAttribute("data-decor-sticker-scope") &&
          this.slide.classList.contains("is-active"));
      if (isActive && inView) {
        this.cancelShrink();
        this.classList.add("decor-sticker--revealed");
      } else if (this.classList.contains("decor-sticker--revealed")) {
        this.shrinkOut();
      }
      return;
    }

    if (!inView) return;

    this.classList.add("decor-sticker--revealed");
    this.stopWatchingViewport();
  }

  // A slide leaving shrinks its sticker out. A CSS transition cannot do it: Blink and WebKit
  // start none on a property the pop animation was driving, so it is played from the
  // rendered values (mid-pop included) and ends on the hidden base style (implicit keyframe).
  shrinkOut() {
    const { opacity, transform } = getComputedStyle(this);
    this.classList.remove("decor-sticker--revealed");

    if (
      !this.animate ||
      !Number(opacity) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    this.cancelShrink();
    this.shrinkAnimations = [
      // visible from the start: the hidden base style flips back only once the shrink ends
      this.animate([{ opacity, visibility: "visible", offset: 0 }], {
        duration: 250,
        easing: "ease",
      }),
      this.animate([{ transform, offset: 0 }], {
        duration: 250,
        easing: "cubic-bezier(0.32, 0.86, 0.36, 1)",
      }),
    ];
  }

  cancelShrink() {
    this.shrinkAnimations?.forEach((animation) => animation.cancel());
    this.shrinkAnimations = null;
  }

  // The horizontal shift that keeps the full-scale visual box inside the frame, or null when
  // the sticker (or its frame) is not laid out right now.
  measureClampShift() {
    if (!this.isConnected) return null;

    // judged on the natural label every time, so a shorter label or a wider frame drops the fit
    this.classList.remove("decor-sticker--fit");
    let rect = this.getBoundingClientRect();
    if (!rect.width) return null;

    const frameEl = this.closest(DECOR_STICKER_FRAME_SELECTOR);
    // the root box, not clientWidth: with classic scrollbars the reserved gutter
    // (scrollbar-gutter: stable) still counts in clientWidth
    const page = document.documentElement.getBoundingClientRect();
    let frameStart = page.left + DECOR_STICKER_GUTTER;
    let frameEnd = page.right - DECOR_STICKER_GUTTER;
    if (frameEl) {
      const frameRect = frameEl.getBoundingClientRect();
      if (!frameRect.width) return null;
      frameStart = frameRect.left + DECOR_STICKER_GUTTER;
      frameEnd = frameRect.right - DECOR_STICKER_GUTTER;
    }

    // the pop scales the sticker about its own centre, so the centre holds and the box
    // divides back to full scale
    const scale = this.currentScale();

    // A label wider than the frame (a long unbroken word) breaks inside its column instead
    // of widening the sticker past the screen; a normal label keeps its whole words.
    if (rect.width / scale > frameEnd - frameStart) {
      this.classList.add("decor-sticker--fit");
      rect = this.getBoundingClientRect();
    }

    if (this.insideScroller(frameEl)) return 0;

    // the rendered translate, not the inline value: under reduced motion the global
    // `transition-duration: 0.01ms` makes a fresh shift lag a frame behind the property
    const current =
      parseFloat(getComputedStyle(this.clampTarget).translate) || 0;
    const halfWidth = rect.width / scale / 2;
    const center = rect.left + rect.width / 2 - current;
    const left = center - halfWidth;
    const right = center + halfWidth;

    let shift = 0;
    if (right - left > frameEnd - frameStart) {
      shift = (frameStart + frameEnd) / 2 - center;
    } else if (left < frameStart) {
      shift = frameStart - left;
    } else if (right > frameEnd) {
      shift = frameEnd - right;
    }

    return Math.round(shift * 100) / 100;
  }

  applyClampShift(shift) {
    if (shift === null || !this.clampTarget) return;

    if (shift === 0) {
      this.clampTarget.style.removeProperty(DECOR_STICKER_SHIFT_PROP);
    } else {
      this.clampTarget.style.setProperty(
        DECOR_STICKER_SHIFT_PROP,
        `${shift}px`
      );
    }
  }

  currentScale() {
    const transform = getComputedStyle(this).transform;
    if (!transform || transform === "none" || !window.DOMMatrixReadOnly) {
      return 1;
    }

    try {
      const matrix = new DOMMatrixReadOnly(transform);
      return Math.hypot(matrix.a, matrix.b) || 1;
    } catch (error) {
      return 1;
    }
  }

  // A horizontal scroller (the comparison table) clips its stickers and brings them into view
  // by scrolling, so a viewport clamp would only tear them off their columns. overflow-x alone
  // is not enough: a vertical-only scroller (drawer, modal) computes overflow-x as auto too.
  insideScroller(frameEl) {
    for (
      let el = this.parentElement;
      el && el !== frameEl && el !== document.body;
      el = el.parentElement
    ) {
      const overflowX = getComputedStyle(el).overflowX;
      if (
        (overflowX === "auto" || overflowX === "scroll") &&
        el.scrollWidth > el.clientWidth
      ) {
        return true;
      }
    }

    return false;
  }
}

if (!customElements.get("decor-sticker")) {
  customElements.define("decor-sticker", DecorSticker);
}

const HEADING_ACCENT_SELECTOR = ".heading-accent__text";
// .heading-accent is listed for the fragment merge alone — an accent heading with no
// animation still arrives split around a link
const HEADING_EFFECTS_SELECTOR = ".heading-reveal, .heading-accent";
const HEADING_ANIMATED_SELECTOR = ".heading-reveal, .heading-accent--animate";
// a slide or a block that owns its own reveal trigger: the heading plays when that box
// becomes the active one, and leaves again when it stops being it
const HEADING_SCOPE_SELECTOR = ".swiper-slide, [data-heading-reveal-scope]";
// a heading its owner plays (a menu that raises its items on opening and drops them on
// closing): the split still runs, but no viewport or scope trigger is attached
const HEADING_MANUAL_SELECTOR = "[data-heading-reveal-manual]";
// A marquee row moves its headings on a CSS animation and starts most of its copies
// off-screen, so the row's own box is what reaches the viewport and every copy reveals with
// it. The row remembers that (its nodes are rebuilt), so a copy it adds later starts revealed.
const HEADING_VIEWPORT_SELECTOR = "marquee-ticker";
const revealedHeadingRows = new WeakSet();
// a heading plays once its top passes above the bottom 30% of the viewport
const HEADING_TRIGGER_MARGIN = 30;
// The split turns every letter into an inline-block, which the bidi algorithm treats as a
// neutral object: the atoms are ordered by the container's direction, not by their own script.
// So the split has to carry the heading's own direction, which these ranges resolve the way
// dir="auto" would — first strong character wins.
const HEADING_RTL_CHARS = /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const HEADING_LTR_CHARS =
  /[A-Za-z\u00C0-\u058F\u0900-\u1FFF\u2C00-\uD7FF\uF900-\uFB17\uFDFE-\uFE6F\uFEFD-\uFFFF]/;

document.documentElement.classList.add("js-heading-effects");

function firstStrongDirection(text) {
  const rtl = text.search(HEADING_RTL_CHARS);
  const ltr = text.search(HEADING_LTR_CHARS);

  if (rtl === -1) return ltr === -1 ? null : "ltr";
  if (ltr === -1) return "rtl";
  return rtl < ltr ? "rtl" : "ltr";
}

// A link splits an underlined richtext run into one fragment per mark set, so the accent
// highlight arrives as several spans — separate bars, each with its own padding. Fold
// neighbouring fragments back into one span (lifting a link that wraps a whole fragment
// inside it) so the heading highlights as one continuous piece, link included.
function mergeAccentFragments(el) {
  const isAccent = (node) =>
    node?.nodeType === Node.ELEMENT_NODE &&
    node.matches(HEADING_ACCENT_SELECTOR);
  const isBlank = (node) =>
    node?.nodeType === Node.TEXT_NODE && !node.textContent.trim();

  // <a><span accent>…</span></a> is turned inside out into <span accent><a>…</a></span>,
  // which brings every fragment of one run to the same level. Only an anchor holding nothing
  // but the fragment can be flipped: anywhere else the bar would spread over plain text.
  el.querySelectorAll("a > " + HEADING_ACCENT_SELECTOR).forEach((accent) => {
    const link = accent.parentElement;
    if (link.childNodes.length !== 1) return;

    link.replaceWith(accent);
    link.replaceChildren(...accent.childNodes);
    accent.appendChild(link);
  });

  el.querySelectorAll(HEADING_ACCENT_SELECTOR).forEach((accent) => {
    // the space between two fragments joins the bar, keeping it unbroken
    while (isAccent(accent.nextSibling) || isBlank(accent.nextSibling)) {
      const next = accent.nextSibling;
      if (isBlank(next)) {
        if (!isAccent(next.nextSibling)) return;
        accent.appendChild(next);
        continue;
      }
      accent.append(...next.childNodes);
      next.remove();
    }
  });
}

// Heading effects: .heading-reveal splits the heading into per-line clipped boxes whose
// letters rise into place (every line starts together, the letters inside it follow one
// another, which is what draws the diagonal); .heading-accent--animate sweeps the accent bar
// in, waiting out the letters when both effects sit on the same heading. A heading inside a
// slide or a [data-heading-reveal-scope] block plays on becoming active and leaves on losing
// it, so it replays on every return.
class HeadingEffects {
  constructor(el) {
    this.el = el;
    mergeAccentFragments(el);
    this.originalHTML = el.innerHTML;
    this.originalText = el.textContent.replace(/\s+/g, " ").trim();
    this.baseDir = firstStrongDirection(this.originalText);
    this.hasLink = !!el.querySelector("a[href]");
    this.maxLineLength = 0;
    this.lastWidth = window.innerWidth;
    this.splits = el.classList.contains("heading-reveal");
    this.scope = resolveRevealScope(el, HEADING_SCOPE_SELECTOR);
    this.manual = !!el.closest(HEADING_MANUAL_SELECTOR);
    this.viewportTarget = el.closest(HEADING_VIEWPORT_SELECTOR) || el;
    this._onResize = this.onResize.bind(this);

    if (this.splits) {
      this.splitLines();
      this.observeWidth();
    }

    this.setAccentDelay();

    const plays =
      el.matches(HEADING_ANIMATED_SELECTOR) &&
      !el.classList.contains("is-inview") &&
      !this.manual;

    if (this.splits && document.fonts && document.fonts.status !== "loaded") {
      // A late webfont re-wraps the lines, and a re-split rebuilds the letters and the accent
      // bar already in their end state — so the heading waits for it before it can play.
      document.fonts.ready.then(() => {
        if (this.destroyed) return;
        this.splitLines();
        this.setAccentDelay();
        if (plays) this.observe();
      });
    } else if (plays) {
      this.observe();
    }
  }

  // Every character remembers its whole chain of inline wrappers (accent span > link >
  // strong, ...) so each rebuilt line re-creates that nesting: the accent bar stays continuous
  // and a link inside the heading survives the split.
  collectTokens() {
    const tokens = [];
    // A word is glued to the one before it unless a real space sits between the two, and that
    // space can be on either side of a wrapper boundary — so the separator travels across
    // nodes: a text run hands its trailing space to whatever comes next.
    let pendingSpace = false;

    const walk = (node, chain) => {
      node.childNodes.forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
          const text = child.textContent;
          if (/^\s/.test(text)) pendingSpace = true;
          let firstWord = true;
          text.split(/\s+/).forEach((word) => {
            if (!word) return;
            const spaceBefore = firstWord ? pendingSpace : true;
            // A letter is an inline-block, and a line can break between any two of them — so
            // each word closes over its own wrapper, which keeps a word whole and leaves the
            // spaces between words as the only break points.
            const wordEl = document.createElement("span");
            wordEl.className = "heading-reveal__word";
            // the word owns its direction, so a Latin word keeps reading left to right inside
            // an Arabic heading and the other way round
            const isRtlWord = HEADING_RTL_CHARS.test(word);
            wordEl.setAttribute("dir", isRtlWord ? "rtl" : "ltr");
            const wordChain = chain.concat(wordEl);
            // An RTL word is animated whole: cut into per-letter inline-blocks, a cursive
            // script loses its joining and every letter falls back to its isolated form.
            // Array.from keeps a surrogate pair (emoji) in one piece.
            const parts = isRtlWord ? [word] : Array.from(word);
            parts.forEach((char, index) => {
              tokens.push({
                text: char,
                chain: wordChain,
                spaceBefore: index === 0 && spaceBefore,
              });
            });
            firstWord = false;
          });
          pendingSpace = /\s$/.test(text) || (firstWord && pendingSpace);
          return;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) return;
        if (child.tagName === "BR") {
          // the split drops line breaks, but they still separate words
          pendingSpace = true;
          return;
        }
        walk(child, chain.concat(child));
      });
    };

    walk(this.el, []);

    return tokens;
  }

  // Rebuilds a token run inside `root`, cloning each character's wrapper chain and holding
  // the wrappers two neighbours share open across both — so a chain covering several letters
  // (the accent span, a link) stays one element, and the space between two words lands in the
  // deepest wrapper they have in common.
  buildTokens(root, tokens, createLeaf) {
    const openChain = [];
    const openNodes = [];
    const deepest = () => openNodes[openNodes.length - 1] || root;

    tokens.forEach((token, index) => {
      const chain = token.chain;
      let shared = 0;
      while (
        shared < chain.length &&
        shared < openChain.length &&
        chain[shared] === openChain[shared]
      ) {
        shared += 1;
      }

      if (index > 0 && token.spaceBefore) {
        (openNodes[shared - 1] || root).appendChild(
          document.createTextNode(" ")
        );
      }

      openChain.length = shared;
      openNodes.length = shared;

      chain.slice(shared).forEach((wrapper) => {
        const clone = wrapper.cloneNode(false);
        deepest().appendChild(clone);
        openChain.push(wrapper);
        openNodes.push(clone);
      });

      deepest().appendChild(createLeaf(token));
    });
  }

  // The letters of a line are inline-blocks, i.e. direction-less objects the surrounding
  // paragraph orders — on an RTL page a Latin heading would paint its words and letters
  // mirrored. The run re-states the heading's own base direction over them. It stays INSIDE the
  // line box so the alignment keeps coming from the page direction, exactly as an unsplit
  // heading aligns.
  openRun(parent) {
    if (!this.baseDir) return parent;

    const run = document.createElement("span");
    run.className = "heading-reveal__run";
    run.setAttribute("dir", this.baseDir);
    parent.appendChild(run);

    return run;
  }

  // A word is a nowrap inline-block, so one wider than the column overflows its line box and
  // is clipped by the section instead of wrapping the way an unsplit heading does. Such a word
  // gets its break opportunities back; the caller re-measures once when anything changed.
  relaxOversizedWords(tokens) {
    const available = this.el.clientWidth;
    if (!available) return false;

    const words = [];
    tokens.forEach((token) => {
      const word = token.chain[token.chain.length - 1];
      if (word && word !== words[words.length - 1]) words.push(word);
    });

    const rendered = this.el.querySelectorAll(".heading-reveal__word");
    if (rendered.length !== words.length) return false;

    let changed = false;
    words.forEach((word, index) => {
      const oversized =
        rendered[index].getBoundingClientRect().width > available + 1;
      if (oversized === word.classList.contains("heading-reveal__word--wrap")) {
        return;
      }
      word.classList.toggle("heading-reveal__word--wrap", oversized);
      changed = true;
    });

    return changed;
  }

  splitLines() {
    const el = this.el;

    // A heading inside a hidden box (an inactive tab, a closed popup) has no layout: every
    // letter would measure as a line of its own. It is split once it is shown (observeWidth),
    // and an earlier split is kept as it is meanwhile.
    if (!el.getClientRects().length) {
      this.pendingSplit = true;
      return;
    }
    this.pendingSplit = false;

    el.innerHTML = this.originalHTML;

    const tokens = this.collectTokens();
    if (!tokens.length) {
      // nothing to split, but the heading still has to come back into view
      el.classList.add("heading-reveal--split");
      return;
    }

    const charSpans = new Map();
    tokens.forEach((token) => {
      const span = document.createElement("span");
      span.className = "heading-reveal__char";
      span.textContent = token.text;
      charSpans.set(token, span);
    });

    // Measure in the real flow: the letters are laid out inside the very wrappers the split
    // markup keeps (the accent bar's padding included), so the breaks are the real ones. The
    // measuring class drops the letters' own transform, which would otherwise offset the
    // rects mid-transition and mis-group the lines.
    el.classList.add("heading-reveal--measuring");
    el.innerHTML = "";
    this.buildTokens(this.openRun(el), tokens, (token) => charSpans.get(token));

    if (this.relaxOversizedWords(tokens)) {
      el.innerHTML = "";
      this.buildTokens(this.openRun(el), tokens, (token) =>
        charSpans.get(token)
      );
    }

    // vertical-overlap grouping: a baseline shift (a bold wrapper, a taller glyph) moves a box
    // a few px, so a fixed offsetTop threshold misgroups lines
    const lines = [];
    let lineBottom = null;
    tokens.forEach((token) => {
      const rect = charSpans.get(token).getBoundingClientRect();
      if (lineBottom === null || rect.top >= lineBottom - rect.height / 2) {
        lines.push([]);
        lineBottom = rect.bottom;
      } else {
        lineBottom = Math.max(lineBottom, rect.bottom);
      }
      lines[lines.length - 1].push(token);
    });

    el.innerHTML = "";

    // Split markup is presentation-only: screen readers get the plain heading text instead. A
    // heading holding a link is the exception — hiding the split would leave that link
    // focusable but unreadable.
    if (!this.hasLink) {
      const srText = document.createElement("span");
      srText.className = "visually-hidden";
      srText.textContent = this.originalText;
      el.appendChild(srText);
    }

    const linesWrap = document.createElement("span");
    linesWrap.className = "heading-reveal__lines";
    if (!this.hasLink) linesWrap.setAttribute("aria-hidden", "true");

    this.maxLineLength = 0;
    lines.forEach((lineTokens) => {
      const line = document.createElement("span");
      line.className = "heading-reveal__line";
      let charIndex = 0;

      this.buildTokens(this.openRun(line), lineTokens, (token) => {
        const span = charSpans.get(token);
        span.style.setProperty("--char-index", charIndex);
        charIndex += 1;
        return span;
      });

      this.maxLineLength = Math.max(this.maxLineLength, charIndex);
      linesWrap.appendChild(line);
    });

    el.appendChild(linesWrap);
    el.classList.remove("heading-reveal--measuring");
    el.classList.add("heading-reveal--split");
  }

  // The accent bar waits for the last letter of the longest line to land.
  setAccentDelay() {
    const el = this.el;
    if (!el.classList.contains("heading-accent--animate")) return;

    if (!this.splits || !this.maxLineLength) {
      el.style.removeProperty("--heading-accent-delay");
      return;
    }

    const styles = getComputedStyle(el);
    // Shopify's CSS minifier rewrites 900ms as .9s, so the unit has to be read too
    const readMs = (name, fallback) => {
      const raw = styles.getPropertyValue(name).trim();
      const value = parseFloat(raw);
      if (Number.isNaN(value)) return fallback;
      return /[^m]s$/.test(raw) ? value * 1000 : value;
    };

    const total =
      readMs("--heading-reveal-delay", 0) +
      readMs("--heading-reveal-duration", 900) +
      (this.maxLineLength - 1) * readMs("--heading-reveal-stagger", 24);

    el.style.setProperty("--heading-accent-delay", `${total}ms`);
  }

  observe() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.reveal();
      return;
    }

    this.inView = false;
    this.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          this.inView = entry.isIntersecting;
        });
        this.update();
      },
      { rootMargin: `0px 0px -${HEADING_TRIGGER_MARGIN}% 0px` }
    );
    this.observer.observe(this.viewportTarget);

    // The last screen of the page, a page shorter than the screen and a fixed box (a popup at
    // the bottom) never bring a heading low on screen up to the trigger line: such a heading
    // plays once it is fully on screen instead.
    this.fullyInView = false;
    this.endObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          this.fullyInView =
            entry.intersectionRatio >= 0.99 && !this.canReachTriggerLine();
        });
        this.update();
      },
      { threshold: 0.99 }
    );
    this.endObserver.observe(this.viewportTarget);

    // a heading already scrolled past should not stay hidden
    if (!this.scope && this.viewportTarget.getBoundingClientRect().bottom < 0)
      this.reveal();

    if (this.scope) {
      this.scopeObserver = new MutationObserver(() => this.update());
      this.scopeObserver.observe(this.scope, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
  }

  // Whether scrolling the page can still carry the heading's top up to the trigger line: it is
  // not inside a fixed box, and enough of the page is left below it.
  canReachTriggerLine() {
    for (let node = this.viewportTarget; node; node = node.offsetParent) {
      if (getComputedStyle(node).position === "fixed") return false;
    }

    const scrollLeft =
      document.documentElement.scrollHeight -
      window.innerHeight -
      window.scrollY;
    const line = window.innerHeight * (1 - HEADING_TRIGGER_MARGIN / 100);

    return this.viewportTarget.getBoundingClientRect().top - scrollLeft < line;
  }

  update() {
    const inView = this.inView || this.fullyInView;

    if (!this.scope) {
      if (!inView) return;
      this.reveal();
      this.stopWatchingViewport();
      return;
    }

    const isActive =
      this.scope.classList.contains("swiper-slide-active") ||
      this.scope.classList.contains("is-active");

    if (isActive && inView) {
      this.reveal();
    } else if (!isActive) {
      this.leave();
    }
  }

  reveal() {
    this.el.classList.remove("is-leaving");
    this.el.classList.add("is-inview");
    if (this.viewportTarget !== this.el) {
      revealedHeadingRows.add(this.viewportTarget);
    }
  }

  leave() {
    if (!this.el.classList.contains("is-inview")) return;

    this.el.classList.remove("is-inview");
    this.el.classList.add("is-leaving");
  }

  stopWatchingViewport() {
    this.observer?.disconnect();
    this.endObserver?.disconnect();
    this.observer = null;
    this.endObserver = null;
  }

  // re-split when the heading's width changes (its height changes with every rebuild, so only
  // horizontal resizes count)
  observeWidth() {
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", this._onResize);
      return;
    }

    this.resizeObserver = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1].contentRect.width;
      // hidden: there is nothing to measure until the heading is shown again
      if (!width) {
        this.hidden = true;
        return;
      }

      const shown = this.hidden || this.pendingSplit;
      this.hidden = false;
      if (this.observedWidth === undefined && !shown) {
        this.observedWidth = width;
        return;
      }
      if (!this.pendingSplit && Math.abs(width - this.observedWidth) < 1) {
        return;
      }
      this.observedWidth = width;

      clearTimeout(this._resizeTimer);
      cancelAnimationFrame(this._shownFrame);
      // A heading just shown is split on the next frame — a split inside this callback resizes
      // the page under the observers still to be notified, which is reported as a loop error. A
      // live resize is debounced.
      if (shown) {
        this._shownFrame = requestAnimationFrame(() => this.refresh());
      } else {
        this._resizeTimer = setTimeout(() => this.refresh(), 150);
      }
    });
    this.resizeObserver.observe(this.el);
  }

  onResize() {
    if (window.innerWidth === this.lastWidth) return;
    this.lastWidth = window.innerWidth;

    clearTimeout(this._resizeTimer);
    this._resizeTimer = setTimeout(() => this.refresh(), 150);
  }

  // re-measure the lines once the heading is actually laid out (a slide or a block that was
  // hidden or zero-width during the first split)
  refresh() {
    if (!this.splits || this.destroyed) return;

    // Revealed while it was still waiting for its first split (shown and in view in the same
    // frame): the reveal is held back until the new letters exist, then played from the top.
    const replay = this.pendingSplit && this.el.classList.contains("is-inview");
    if (replay) this.el.classList.remove("is-inview");

    this.splitLines();
    this.setAccentDelay();

    if (replay) {
      // the new letters and the bar have to take their hidden state first, or nothing moves
      void this.el.offsetWidth;
      this.el.classList.add("is-inview");
    }
  }

  destroy() {
    this.destroyed = true;
    this.stopWatchingViewport();

    if (this.scopeObserver) {
      this.scopeObserver.disconnect();
      this.scopeObserver = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    window.removeEventListener("resize", this._onResize);
    clearTimeout(this._resizeTimer);
    cancelAnimationFrame(this._shownFrame);
    this.el.classList.remove(
      "heading-reveal--split",
      "heading-reveal--measuring"
    );
    this.el.classList.remove("is-inview", "is-leaving");
    this.el.style.removeProperty("--heading-accent-delay");
    this.el.innerHTML = this.originalHTML;
  }
}

function initHeadingEffects(root) {
  if (typeof root?.querySelectorAll !== "function") return;

  const headings = [...root.querySelectorAll(HEADING_EFFECTS_SELECTOR)].filter(
    (el) => !el._headingEffects
  );
  // marked before the first split forces a style pass, so a copy joining a revealed row
  // starts in place instead of playing again
  headings.forEach((el) => {
    if (revealedHeadingRows.has(el.closest(HEADING_VIEWPORT_SELECTOR))) {
      el.classList.add("is-inview");
    }
  });
  headings.forEach((el) => {
    el._headingEffects = new HeadingEffects(el);
  });
}

// re-split the headings that were measured while hidden (an inactive slide or block)
function refreshHeadingEffects(root) {
  if (typeof root?.querySelectorAll !== "function") return;

  root.querySelectorAll(HEADING_EFFECTS_SELECTOR).forEach((el) => {
    el._headingEffects?.refresh();
  });
}

function destroyHeadingEffects(root) {
  if (typeof root?.querySelectorAll !== "function") return;

  root.querySelectorAll(HEADING_EFFECTS_SELECTOR).forEach((el) => {
    if (!el._headingEffects) return;
    el._headingEffects.destroy();
    el._headingEffects = null;
  });
}

// a section that lays its headings out itself (slideshow, image with text) reaches them here
window.initHeadingEffects = initHeadingEffects;
window.refreshHeadingEffects = refreshHeadingEffects;
window.destroyHeadingEffects = destroyHeadingEffects;

// Shape morphing (Media tabs, Showcase slideshow): the outline is read back from the shared
// `--shape-mask` of a .shaped-image box, so no section carries its own copy of the artwork.
// Returns { d, box } in the mask's own viewBox, or null when the box is not masked.
function readShapeMaskOutline(box) {
  if (!box || !box.classList.contains("shaped-image--masked")) return null;

  const raw = getComputedStyle(box).getPropertyValue("--shape-mask");
  if (!raw || raw.indexOf("svg+xml") === -1) return null;

  let decoded = "";
  try {
    decoded = decodeURIComponent(raw);
  } catch (error) {
    return null;
  }

  const viewBox = decoded.match(/viewBox=['"]([^'"]+)['"]/);
  const path = decoded.match(/\sd=['"]([^'"]+)['"]/);
  if (!viewBox || !path) return null;

  const numbers = viewBox[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (numbers.length !== 4 || numbers.some((n) => !Number.isFinite(n))) {
    return null;
  }
  if (numbers[2] === 0 || numbers[3] === 0) return null;

  return { d: path[1], box: numbers };
}

// A clip-path is addressed in objectBoundingBox units, so every coordinate of the outline is
// rescaled into 0..1 (with GSAP MorphSVGPlugin's raw-path helpers) before the morph sees it.
function shapeOutlineToObjectBoundingBox(plugin, d, viewBox) {
  let rawPath = null;
  try {
    rawPath = plugin.stringToRawPath(d);
  } catch (error) {
    return null;
  }
  if (!rawPath || !rawPath.length) return null;

  for (const segment of rawPath) {
    for (let i = 0; i < segment.length; i += 2) {
      segment[i] = (segment[i] - viewBox[0]) / viewBox[2];
      segment[i + 1] = (segment[i + 1] - viewBox[1]) / viewBox[3];
    }
  }

  return plugin.rawPathToString(rawPath);
}

const SHAPE_MORPH_SVG_NS = "http://www.w3.org/2000/svg";
const SHAPE_MORPH_DURATION = 0.55;
const SHAPE_MORPH_EASE = "power2.inOut";
// The plugin rounds every rendered coordinate to `precision` decimals (default 2, tuned for
// pixel-space paths); in 0..1 objectBoundingBox units that is a 1/100 grid, so the outline
// stepped by several px per frame and snapped to the exact target on the last one.
const SHAPE_MORPH_PRECISION = 5;
const SHAPE_MORPH_UNMASKED_PATH = "M0 0L1 0L1 1L0 1Z";
const SHAPE_MORPH_UNMASKED_BOX = [0, 0, 1, 1];

function resolveMorphPlugin() {
  const gsap = window.gsap;
  const plugin = window.MorphSVGPlugin;
  if (!gsap || !plugin) return null;
  if (!gsap.plugins?.morphSVG) gsap.registerPlugin(plugin);
  return gsap.plugins?.morphSVG ? plugin : null;
}

// One clip path whose outline GSAP MorphSVGPlugin tweens from shape to shape, read from the
// `.shaped-image` boxes (an unmasked box morphs to the full rectangle). The svg lands in `host`;
// the caller applies `clipPath` to whatever it clips and keeps its own trigger logic.
// Returns null when the browser, the plugin or the boxes cannot morph — the per-box masks stay.
function createShapeMorph(boxes, { host, id, className, activeIndex = 0 }) {
  if (!host || !id || !boxes || boxes.length < 2) return null;
  if (!window.CSS || !CSS.supports("clip-path", "url(#a)")) return null;

  const plugin = resolveMorphPlugin();
  if (!plugin) return null;

  let masked = 0;
  const shapes = boxes.map((box) => {
    const shape = readShapeMaskOutline(box);
    if (shape) {
      masked += 1;
      return shapeOutlineToObjectBoundingBox(plugin, shape.d, shape.box);
    }
    return shapeOutlineToObjectBoundingBox(
      plugin,
      SHAPE_MORPH_UNMASKED_PATH,
      SHAPE_MORPH_UNMASKED_BOX
    );
  });

  if (!masked || shapes.some((d) => !d)) return null;

  const svg = document.createElementNS(SHAPE_MORPH_SVG_NS, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  if (className) svg.classList.add(className);

  const clipPath = document.createElementNS(SHAPE_MORPH_SVG_NS, "clipPath");
  clipPath.setAttribute("id", id);
  clipPath.setAttribute("clipPathUnits", "objectBoundingBox");

  const node = document.createElementNS(SHAPE_MORPH_SVG_NS, "path");
  node.setAttribute("d", shapes[activeIndex] || shapes[0]);
  clipPath.appendChild(node);
  svg.appendChild(clipPath);
  host.appendChild(svg);

  let tween = null;

  return {
    clipPath: "url(#" + id + ")",

    // A hover sweep or a quick bullet change interrupts constantly, so the tween starts from the
    // outline on screen; `shapeIndex: "auto"` keeps two rings from twisting into each other.
    morphTo(index, instant) {
      const target = shapes[index];
      if (!target) return;

      tween?.kill();
      tween = null;

      if (instant) {
        node.setAttribute("d", target);
        return;
      }

      tween = window.gsap.to(node, {
        duration: SHAPE_MORPH_DURATION,
        ease: SHAPE_MORPH_EASE,
        overwrite: true,
        morphSVG: {
          shape: target,
          shapeIndex: "auto",
          precision: SHAPE_MORPH_PRECISION,
        },
      });
    },

    destroy() {
      tween?.kill();
      tween = null;
      svg.remove();
    },
  };
}

window.createShapeMorph = createShapeMorph;

document.addEventListener("DOMContentLoaded", () => {
  initHeadingEffects(document);
});

document.addEventListener("shopify:section:load", (event) => {
  initHeadingEffects(event.target);
});

document.addEventListener("shopify:section:unload", (event) => {
  destroyHeadingEffects(event.target);
});

// Cursor-follow slider navigation: one shared nav button (snippets/cursor-arrow.liquid) takes
// over from the browser cursor inside `zone`. The half the pointer is in picks prev/next, and
// anything interactive underneath hands the native cursor back. Returns a teardown function.
// The pagination row counts as a whole, gaps between the dots included, so the arrow never
// covers the dots and a click between two of them does not change the slide.
const CURSOR_ARROW_INTERACTIVE =
  'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], .slider-pagination, .swiper-pagination-bullet, [tabindex]:not([tabindex="-1"])';

function initCursorArrowZone(zone, options) {
  const root = zone?.querySelector("[data-cursor-arrow]");
  const button = root?.querySelector(".slider-nav-button");
  if (!root || !button) return null;

  const opts = options || {};
  const swiper = opts.swiper;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  let enabled = false;

  button.setAttribute("tabindex", "-1");
  button.setAttribute("aria-hidden", "true");
  if (opts.controls) button.setAttribute("aria-controls", opts.controls);

  // a bounded slider (no loop / rewind) greys the arrow out at its ends, like the standard buttons
  const syncDisabled = () => {
    const bounded = swiper && !swiper.params.loop && !swiper.params.rewind;
    const atEdge =
      root.dataset.direction === "prev" ? swiper?.isBeginning : swiper?.isEnd;
    button.classList.toggle(
      "swiper-button-disabled",
      Boolean(bounded && atEdge)
    );
  };

  const setDirection = (isNext) => {
    button.classList.toggle("slider-nav-button--next", isNext);
    button.classList.toggle("slider-nav-button--prev", !isNext);
    root.dataset.direction = isNext ? "next" : "prev";
    syncDisabled();
  };

  const release = () => {
    zone.classList.remove("has-cursor-arrow");
    root.classList.remove("is-visible");
  };

  const onMove = (event) => {
    if (!enabled) return;
    if (event.pointerType && event.pointerType !== "mouse") return;

    const rect = zone.getBoundingClientRect();
    const x = event.clientX - rect.left;
    root.style.setProperty("--cursor-arrow-x", `${x}px`);
    root.style.setProperty("--cursor-arrow-y", `${event.clientY - rect.top}px`);

    if (event.target?.closest?.(CURSOR_ARROW_INTERACTIVE)) {
      release();
      return;
    }

    const isRtl = getComputedStyle(zone).direction === "rtl";
    const pastCentre = x > rect.width / 2;
    setDirection(isRtl ? !pastCentre : pastCentre);

    zone.classList.add("has-cursor-arrow");
    root.classList.add("is-visible");
  };

  const onClick = (event) => {
    if (!enabled) return;
    if (event.target?.closest?.(CURSOR_ARROW_INTERACTIVE)) return;
    if (root.dataset.direction === "prev") opts.onPrev?.();
    else opts.onNext?.();
  };

  const apply = () => {
    enabled = finePointer.matches;
    root.classList.toggle("is-active", enabled);
    if (!enabled) release();
  };

  zone.addEventListener("pointermove", onMove);
  zone.addEventListener("pointerleave", release);
  zone.addEventListener("click", onClick);
  finePointer.addEventListener("change", apply);
  swiper?.on("slideChange", syncDisabled);
  apply();
  syncDisabled();

  return () => {
    zone.removeEventListener("pointermove", onMove);
    zone.removeEventListener("pointerleave", release);
    zone.removeEventListener("click", onClick);
    finePointer.removeEventListener("change", apply);
    swiper?.off("slideChange", syncDisabled);
    release();
    root.classList.remove("is-active");
  };
}

// a section with a cursor-follow slider reaches the shared zone helper here
window.initCursorArrowZone = initCursorArrowZone;

// GSAP ScrollTrigger reads the document scroll position, but Lenis (Theme settings > Advanced >
// Enable smooth scrolling) is what moves it, so every ScrollTrigger section hooks the same
// instance through this one bridge. Idempotent: call it from any section script that builds a
// ScrollTrigger; the listener survives the section, the instance swap after a reduced-motion
// change is picked up from the theme:smooth-scroll:start event.
let scrollTriggerLenisBridged = false;

function bindScrollTriggerToLenis() {
  if (scrollTriggerLenisBridged) return;
  scrollTriggerLenisBridged = true;

  const update = () => window.ScrollTrigger?.update();
  const hook = (lenis) => {
    if (typeof lenis?.on !== "function") return;
    lenis.on("scroll", update);
  };

  hook(window.lenis);
  document.addEventListener("theme:smooth-scroll:start", (event) => {
    hook(event.detail?.lenis);
  });

  bindScrollTriggerRefresh();
}

window.bindScrollTriggerToLenis = bindScrollTriggerToLenis;

// ScrollTrigger measures every start/end once and keeps it, so anything that moves the page
// below a measured trigger — the theme editor re-rendering ANY section on an unsaved change,
// a late image or font, a lazy block — leaves a pinned section engaging at a stale offset and
// its layer stacked over a neighbour. One shared, debounced refresh covers every consumer.
const SCROLL_TRIGGER_REFRESH_DELAY = 100;
// a refresh may itself change the page height (pin spacers); this caps the resulting rounds
const SCROLL_TRIGGER_REFRESH_BURST = 6;
const SCROLL_TRIGGER_EDITOR_EVENTS = [
  "shopify:section:load",
  "shopify:section:unload",
  "shopify:section:reorder",
  "shopify:section:select",
  "shopify:section:deselect",
  "shopify:block:select",
  "shopify:block:deselect",
];
let scrollTriggerRefreshBound = false;
let scrollTriggerRefreshTimer = null;

function requestScrollTriggerRefresh() {
  // Until the page has loaded, ScrollTrigger's own refresh on load measures everything once: a
  // refresh before it (a section built, a font or an image settling) is a full style and layout
  // pass of the page that load repeats anyway.
  if (document.readyState !== "complete") return;
  if (scrollTriggerRefreshTimer !== null) return;

  scrollTriggerRefreshTimer = window.setTimeout(() => {
    scrollTriggerRefreshTimer = null;
    const ScrollTrigger = window.ScrollTrigger;
    if (!ScrollTrigger || !ScrollTrigger.getAll().length) return;
    ScrollTrigger.refresh();
  }, SCROLL_TRIGGER_REFRESH_DELAY);
}

window.requestScrollTriggerRefresh = requestScrollTriggerRefresh;

function bindScrollTriggerRefresh() {
  if (scrollTriggerRefreshBound) return;
  scrollTriggerRefreshBound = true;

  const refresh = () => requestScrollTriggerRefresh();

  // A refresh re-measures the triggers in creation order, each with only the pin spacing of
  // those before it — one created after a lower one (a section added or re-rendered in the
  // editor, a mode switch) leaves the lower one short of its spacing, engaging early. Sorting
  // by page position first is what GSAP itself does once any trigger sets a refreshPriority.
  window.ScrollTrigger?.addEventListener("refreshInit", () =>
    window.ScrollTrigger.sort()
  );

  SCROLL_TRIGGER_EDITOR_EVENTS.forEach((type) => {
    document.addEventListener(type, refresh);
  });

  // window load + resize are ScrollTrigger's own autoRefreshEvents; fonts and images that
  // settle after a section's first measurement are not
  document.fonts?.ready?.then(refresh);
  document.addEventListener(
    "load",
    (event) => {
      if (event.target?.tagName === "IMG") refresh();
    },
    true
  );

  if (!("ResizeObserver" in window) || !document.body) return;

  const measure = () =>
    Math.round(document.body.getBoundingClientRect().height);
  // the viewport change ScrollTrigger refreshes on by itself: on a touch device it ignores a
  // height-only change (the toolbar sliding in or out, ignoreMobileResize), so only the width counts
  const viewport = () =>
    window.ScrollTrigger?.isTouch === 1
      ? String(window.innerWidth)
      : window.innerWidth + "x" + window.innerHeight;
  let settledHeight = measure();
  let settledViewport = viewport();
  let burst = 0;
  let burstTimer = null;
  let burstCapped = false;

  // the height right after a refresh is the settled one: the observer callback it produces
  // must not schedule the next refresh, or two pinned sections would ping-pong forever
  const settle = () => {
    settledHeight = measure();
    settledViewport = viewport();
  };
  const bindSettle = () => {
    if (!window.ScrollTrigger || bindSettle.done) return;
    bindSettle.done = true;
    window.ScrollTrigger.addEventListener("refresh", settle);
  };
  bindSettle();

  const observer = new ResizeObserver(() => {
    bindSettle();
    if (window.ScrollTrigger?.isRefreshing) return;

    const height = measure();
    if (height === settledHeight) return;
    settledHeight = height;

    // a viewport resize is ScrollTrigger's own refresh; only take the height change here
    if (viewport() !== settledViewport) {
      settledViewport = viewport();
      return;
    }

    burst += 1;
    window.clearTimeout(burstTimer);
    burstTimer = window.setTimeout(() => {
      burst = 0;
      // the changes the cap held back still moved the page: one refresh once it is quiet
      if (burstCapped) {
        burstCapped = false;
        refresh();
      }
    }, SCROLL_TRIGGER_REFRESH_DELAY * 10);
    if (burst > SCROLL_TRIGGER_REFRESH_BURST) {
      burstCapped = true;
      return;
    }

    refresh();
  });
  observer.observe(document.body);
}
