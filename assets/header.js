// Header: the overlay mode, the desktop dropdowns and mega submenus (hover + keyboard), the drawer levels of the
// mega submenus below 1160px and the Mega menu dialog. Everything is bound per header render and torn down on
// shopify:section:unload, so the theme editor can re-render the header any number of times.
(function () {
  // A re-rendered header can run this file again; the first run already re-inits on shopify:section:load
  if (window.__themeHeaderInit) return;
  window.__themeHeaderInit = true;

  const DESKTOP_QUERY = "(min-width: 1160px)";
  const CLOSE_DELAY = 180;

  const isDesktop = () => window.matchMedia(DESKTOP_QUERY).matches;
  const isRtl = () => document.documentElement.dir === "rtl";
  const remToPx = (rem) =>
    rem * parseFloat(getComputedStyle(document.documentElement).fontSize);

  const focusableSelector =
    'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex^="-"])';

  const getFocusables = (container) =>
    Array.from(container.querySelectorAll(focusableSelector)).filter(
      (el) =>
        !el.matches('[tabindex^="-"]') &&
        el.getClientRects().length > 0 &&
        getComputedStyle(el).visibility !== "hidden"
    );

  // The control that follows `element` in the page order, leaving out everything inside `skip`
  const getNextFocusable = (element, skip) => {
    const all = getFocusables(document.body).filter(
      (el) => !skip || !skip.contains(el)
    );
    const index = all.indexOf(element);
    return index > -1 ? all[index + 1] : null;
  };

  const setHeaderHover = (header) => {
    header
      .querySelector(".header-wrapper")
      ?.dispatchEvent(new CustomEvent("header:hover-sync"));
  };

  const initHeaderOverlay = (header, cleanups) => {
    const main = document.getElementById("MainContent");
    if (!main) return;
    const sections = main.querySelectorAll(".shopify-section");
    const breadcrumbs = document.querySelector("#breadcrumbs");
    const hasOverlayMode = Boolean(
      header.querySelector(".header-wrapper--overlay-mode")
    );
    let isOverlayEnabled = false;

    const removeColorScheme = (element) => {
      if (!element) return;
      let classNames = element.getAttribute("class");
      classNames = classNames.replace(/color-background-\d+/g, "");
      element.setAttribute("class", classNames);
    };

    if (sections.length > 0 && hasOverlayMode) {
      const hasTargetSection =
        sections[0].classList.contains("has-header-overlay");
      const sectionTargetChild = sections[0].querySelector(
        "[data-header-overlay]"
      );
      const headerGroupSections = document.querySelectorAll(
        ".shopify-section-group-header-group"
      );

      if (hasTargetSection && sectionTargetChild) {
        if (headerGroupSections[headerGroupSections.length - 1] === header) {
          isOverlayEnabled = true;
          sections[0].classList.remove("not-margin");
          header.classList.remove("not-mode");
          if (breadcrumbs) {
            removeColorScheme(breadcrumbs);
            const colorScheme = sectionTargetChild.dataset.colorScheme;
            if (colorScheme) breadcrumbs.classList.add(`color-${colorScheme}`);
          }
        } else {
          isOverlayEnabled = false;
          sections[0].classList.add("not-margin");
          header.classList.add("not-mode");
          if (breadcrumbs) removeColorScheme(breadcrumbs);
        }
      } else {
        isOverlayEnabled = false;
        header.classList.add("not-mode");
        if (breadcrumbs) removeColorScheme(breadcrumbs);
      }
    } else {
      isOverlayEnabled = false;
      header.classList.add("not-mode");
      if (breadcrumbs) removeColorScheme(breadcrumbs);
    }

    // The overlay header turns solid while a dropdown or a mega submenu is open, also with the pointer inside it
    const controlHoveredState = () => {
      const headerWrapper = header.querySelector(".header-wrapper");
      if (!headerWrapper) return;

      const triggeredItems = Array.from(
        headerWrapper.querySelectorAll(
          '.header-inline-menu__item[data-show-on-hover="true"]'
        )
      );

      // The text colours swap at once while the background fades (--duration-default, header-styles-overlay-mode), so
      // a fade reversed half-way flashes light text on a half-painted bar. The pointer has to rest on an item first
      // (a quick pass over the menu changes nothing), and a fade that has started plays to its end before it reverses.
      // Keyboard focus and an opened mega submenu turn the bar solid at once.
      const INTENT_DELAY = 100;
      const FADE_DURATION = 300;

      let addTimeout = null;
      let removeHoverTimeout = null;
      let removeAnimateTimeout = null;
      let shownAt = 0;

      const isSolid = () =>
        headerWrapper.classList.contains("header-hover-triggered");

      const isHeld = () =>
        triggeredItems.some(
          (el) => el.matches(":hover") || el.matches(":focus-within")
        ) || Boolean(headerWrapper.querySelector(".mega-panel.is-open"));

      const add = () => {
        clearTimeout(addTimeout);
        clearTimeout(removeHoverTimeout);
        clearTimeout(removeAnimateTimeout);
        if (!isSolid()) shownAt = performance.now();
        headerWrapper.classList.add(
          "header-hover-triggered",
          "header-hover-animate"
        );
      };

      const addWithIntent = () => {
        clearTimeout(removeHoverTimeout);
        if (isSolid() || addTimeout) return;
        addTimeout = setTimeout(() => {
          addTimeout = null;
          if (isHeld()) add();
        }, INTENT_DELAY);
      };

      const remove = () => {
        headerWrapper.classList.remove("header-hover-triggered");
        removeAnimateTimeout = setTimeout(() => {
          headerWrapper.classList.remove("header-hover-animate");
        }, FADE_DURATION);
      };

      const release = () => {
        clearTimeout(removeHoverTimeout);
        removeHoverTimeout = setTimeout(() => {
          if (isHeld()) return;
          clearTimeout(addTimeout);
          addTimeout = null;
          if (!isSolid()) return;
          const fadeLeft = FADE_DURATION - (performance.now() - shownAt);
          removeHoverTimeout = setTimeout(
            () => {
              if (!isHeld()) remove();
            },
            Math.max(0, fadeLeft)
          );
        }, 0);
      };

      const onPanelSync = () => {
        if (headerWrapper.querySelector(".mega-panel.is-open")) add();
        else release();
      };

      triggeredItems.forEach((item) => {
        item.addEventListener("mouseenter", addWithIntent);
        item.addEventListener("focusin", add);
        item.addEventListener("mouseleave", release);
        item.addEventListener("focusout", release);
      });
      headerWrapper.addEventListener("header:hover-sync", onPanelSync);

      cleanups.push(() => {
        clearTimeout(addTimeout);
        clearTimeout(removeHoverTimeout);
        clearTimeout(removeAnimateTimeout);
        triggeredItems.forEach((item) => {
          item.removeEventListener("mouseenter", addWithIntent);
          item.removeEventListener("focusin", add);
          item.removeEventListener("mouseleave", release);
          item.removeEventListener("focusout", release);
        });
        headerWrapper.removeEventListener("header:hover-sync", onPanelSync);
      });
    };

    if (isOverlayEnabled) {
      controlHoveredState();
    }
  };

  // Standard dropdowns: CSS opens them on :hover / :focus-within; this keeps aria-expanded in step, measures the gap
  // from the item to the header bottom (the dropdown hangs from the header, the bridge covers the gap), places the
  // 3rd-level flyouts and lets Escape dismiss a level the pointer or focus still holds open.
  const initDesktopDropdowns = (header, cleanups) => {
    const headerBox = header.querySelector(".header-inner");
    if (!headerBox) return;

    const items = Array.from(
      headerBox.querySelectorAll(".header-inline-menu__item--submenu")
    );
    // a mega submenu item bridges the same gap to its panel, across the menu rows below it
    const bridged = Array.from(
      headerBox.querySelectorAll(
        ".header-inline-menu__item--submenu, .header-inline-menu__item--megasubmenu"
      )
    );
    if (!bridged.length) return;

    const measure = () => {
      const headerRect = headerBox.getBoundingClientRect();
      bridged.forEach((item) => {
        const itemRect = item.getBoundingClientRect();
        const distance = Math.max(
          0,
          Math.ceil(headerRect.bottom - itemRect.bottom)
        );
        item.style.setProperty("--distance-to-menu", `${distance}px`);
        item.style.setProperty(
          "--submenu-top",
          `${Math.ceil(headerRect.bottom)}px`
        );
      });
    };

    const alignDropdown = (item) => {
      const submenu = item.querySelector(":scope > .header-inline-submenu");
      if (!submenu) return;
      item.classList.remove("header-inline-menu__item--end");
      const rect = submenu.getBoundingClientRect();
      const viewport = document.documentElement.clientWidth;
      const overflows = isRtl() ? rect.left < 0 : rect.right > viewport;
      item.classList.toggle("header-inline-menu__item--end", overflows);
    };

    // The flyout starts level with its row; one that would run past the screen bottom (less the strip the dropdown
    // leaves too) rises, at most to the top of its dropdown, which hangs from --submenu-top
    const alignNested = (nestedItem) => {
      const flyout = nestedItem.querySelector(
        ":scope > .header-inline-submenu--nested"
      );
      const list = nestedItem.parentElement;
      if (!flyout || !list) return;
      let top = Math.round(nestedItem.offsetTop - list.scrollTop);
      flyout.style.setProperty("--submenu-nested-top", `${top}px`);
      const dropdownTop = parseFloat(
        getComputedStyle(flyout).getPropertyValue("--submenu-top")
      );
      const overflowY =
        dropdownTop +
        top +
        flyout.offsetHeight -
        (window.innerHeight - remToPx(6.4));
      if (Number.isFinite(overflowY) && overflowY > 0) {
        top = Math.max(0, Math.round(top - overflowY));
        flyout.style.setProperty("--submenu-nested-top", `${top}px`);
      }
      flyout.classList.remove("header-inline-submenu--flip");
      const viewport = document.documentElement.clientWidth;
      const rect = flyout.getBoundingClientRect();
      const overflows = isRtl() ? rect.left < 0 : rect.right > viewport;
      flyout.classList.toggle("header-inline-submenu--flip", overflows);
    };

    const syncExpanded = (item) => {
      const trigger = item.querySelector(
        ":scope > .header-inline-menu__link, :scope > .header-inline-submenu__link"
      );
      if (!trigger) return;
      const open =
        !item.classList.contains("is-dismissed") &&
        (item.matches(":hover") ||
          item.matches(":focus-within") ||
          item.classList.contains("is-touch-open"));
      trigger.setAttribute("aria-expanded", open ? "true" : "false");
    };

    const closeTouchOpen = (root) => {
      root.querySelectorAll(".is-touch-open").forEach((el) => {
        el.classList.remove("is-touch-open");
        syncExpanded(el);
      });
    };

    // From 1160px a touch screen (a tablet in landscape) has no hover: the first tap on an item with a dropdown opens
    // it (.is-touch-open), the second follows its link, a tap outside the menu closes it. A mouse and the keyboard
    // keep the hover and focus behaviour.
    const bindTouchOpen = (item, trigger, enter) => {
      if (!trigger) return;
      let opensOnTap = false;
      const onPointerDown = (event) => {
        opensOnTap =
          event.pointerType === "touch" &&
          !item.classList.contains("is-touch-open");
      };
      const onClick = (event) => {
        if (!opensOnTap) return;
        opensOnTap = false;
        event.preventDefault();
        Array.from(item.parentElement.children).forEach((sibling) => {
          if (sibling === item) return;
          sibling.classList.remove("is-touch-open");
          closeTouchOpen(sibling);
        });
        item.classList.add("is-touch-open");
        enter();
      };
      trigger.addEventListener("pointerdown", onPointerDown);
      trigger.addEventListener("click", onClick);
      cleanups.push(() => {
        trigger.removeEventListener("pointerdown", onPointerDown);
        trigger.removeEventListener("click", onClick);
      });
    };

    const bindItem = (item, onOpen) => {
      const trigger = item.querySelector(
        ":scope > .header-inline-menu__link, :scope > .header-inline-submenu__link"
      );
      const open = () => {
        onOpen(item);
        requestAnimationFrame(() => syncExpanded(item));
      };
      const enter = () => {
        item.classList.remove("is-dismissed");
        open();
      };
      const leave = () => {
        item.classList.remove("is-dismissed");
        requestAnimationFrame(() => syncExpanded(item));
      };
      const focusOut = (event) => {
        if (item.contains(event.relatedTarget)) return;
        leave();
      };
      const keyUp = (event) => {
        if (event.key !== "Escape" || !item.contains(document.activeElement))
          return;
        if (item.classList.contains("is-dismissed")) return;
        // on the trigger of a 3rd level, Escape closes the dropdown it sits in (the item above handles it)
        if (
          document.activeElement === trigger &&
          trigger.classList.contains("header-inline-submenu__link")
        )
          return;
        event.stopPropagation();
        item.classList.add("is-dismissed");
        syncExpanded(item);
        trigger?.focus();
      };

      item.addEventListener("mouseenter", enter);
      item.addEventListener("mouseleave", leave);
      item.addEventListener("focusin", open);
      item.addEventListener("focusout", focusOut);
      item.addEventListener("keyup", keyUp);
      bindTouchOpen(item, trigger, enter);

      cleanups.push(() => {
        item.removeEventListener("mouseenter", enter);
        item.removeEventListener("mouseleave", leave);
        item.removeEventListener("focusin", open);
        item.removeEventListener("focusout", focusOut);
        item.removeEventListener("keyup", keyUp);
      });
    };

    items.forEach((item) => {
      bindItem(item, () => {
        measure();
        alignDropdown(item);
      });
      item
        .querySelectorAll(".header-inline-submenu__item--has-children")
        .forEach((nested) => bindItem(nested, alignNested));
    });

    // a mega submenu item measures its bridge as its panel opens too, so a late font or a re-wrapped row never
    // leaves the bridge short of the panel
    bridged
      .filter((item) =>
        item.classList.contains("header-inline-menu__item--megasubmenu")
      )
      .forEach((item) => {
        item.addEventListener("mouseenter", measure);
        item.addEventListener("focusin", measure);
        cleanups.push(() => {
          item.removeEventListener("mouseenter", measure);
          item.removeEventListener("focusin", measure);
        });
      });

    const onOutsidePointerDown = (event) => {
      if (event.target.closest?.(".header-inline-menu__item--submenu")) return;
      closeTouchOpen(headerBox);
    };
    document.addEventListener("pointerdown", onOutsidePointerDown);
    cleanups.push(() =>
      document.removeEventListener("pointerdown", onOutsidePointerDown)
    );

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(headerBox);
    cleanups.push(() => observer.disconnect());
  };

  // Mega submenus from 1160px: the item opens its panel on hover and keyboard focus, the panel stays open while the
  // pointer moves into it, Tab walks from the item into the panel and out of it to the next item, Escape closes it.
  const initDesktopMega = (header, cleanups) => {
    const triggers = Array.from(
      header.querySelectorAll(
        ".header-inline-menu__item--megasubmenu > .header-inline-menu__link"
      )
    );
    if (!triggers.length) return;

    let current = null;
    let closeTimer = null;
    let touchOpen = false;
    // focus handed back to the item by Escape must not open its panel again
    let skipFocusOpen = false;

    const getPanel = (trigger) =>
      document.getElementById(trigger.getAttribute("aria-controls"));

    // Keyboard order of a panel: every item is followed by its own content (rendered apart, in the content stage),
    // so the products or links of each item are reachable, then the rest (the button, the bottom bar) in page order
    const getPanelOrder = (panel) => {
      const order = [];
      const contents = [];
      panel.querySelectorAll("[data-mega-item]").forEach((item) => {
        order.push(...getFocusables(item));
        const content =
          item.dataset.contentId &&
          document.getElementById(item.dataset.contentId);
        if (!content) return;
        contents.push(content);
        order.push(...getFocusables(content));
      });
      getFocusables(panel).forEach((el) => {
        if (order.includes(el) || contents.some((c) => c.contains(el))) return;
        order.push(el);
      });
      return order;
    };

    const open = (trigger) => {
      clearTimeout(closeTimer);
      if (!isDesktop()) return;
      const panel = getPanel(trigger);
      if (!panel) return;
      if (current && current.trigger !== trigger) close({ immediate: true });
      if (current?.trigger === trigger) return;

      current = { trigger, panel };
      trigger.setAttribute("aria-expanded", "true");
      trigger.parentElement.classList.add("header-inline-menu__item--open");
      panel.openDesktop?.();
      setHeaderHover(header);
    };

    const close = ({ focusTrigger = false, immediate = false } = {}) => {
      clearTimeout(closeTimer);
      if (!current) return;
      const { trigger, panel } = current;
      current = null;
      trigger.setAttribute("aria-expanded", "false");
      trigger.parentElement.classList.remove("header-inline-menu__item--open");
      panel.closeDesktop?.(immediate);
      setHeaderHover(header);
      if (focusTrigger) {
        skipFocusOpen = true;
        trigger.focus();
        skipFocusOpen = false;
      }
    };

    const scheduleClose = () => {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => close(), CLOSE_DELAY);
    };

    const isInside = (node) =>
      current &&
      node &&
      (current.panel.contains(node) ||
        current.trigger.parentElement.contains(node));

    const handlers = [];
    const on = (el, type, fn, options) => {
      el.addEventListener(type, fn, options);
      handlers.push(() => el.removeEventListener(type, fn, options));
    };

    triggers.forEach((trigger) => {
      const item = trigger.parentElement;
      const panel = getPanel(trigger);
      if (!panel) return;

      on(item, "mouseenter", () => open(trigger));
      on(item, "mouseleave", scheduleClose);
      on(trigger, "focus", () => {
        if (!skipFocusOpen) open(trigger);
      });

      // A tap on a touch screen opens the panel first; the second tap follows the link
      on(trigger, "pointerdown", (event) => {
        touchOpen =
          event.pointerType === "touch" && current?.trigger !== trigger;
      });
      on(trigger, "click", (event) => {
        if (!touchOpen) return;
        touchOpen = false;
        event.preventDefault();
        open(trigger);
      });

      on(trigger, "keydown", (event) => {
        if (
          event.key !== "Tab" ||
          event.shiftKey ||
          current?.trigger !== trigger
        )
          return;
        const first = getFocusables(panel)[0];
        if (!first) return;
        event.preventDefault();
        first.focus();
      });

      on(panel, "mouseenter", () => clearTimeout(closeTimer));
      on(panel, "mouseleave", () => {
        if (current?.panel === panel) scheduleClose();
      });

      on(panel, "keydown", (event) => {
        if (event.key !== "Tab" || current?.panel !== panel) return;
        const order = getPanelOrder(panel);
        const index = order.indexOf(document.activeElement);
        if (index < 0) return;
        event.preventDefault();

        if (event.shiftKey) {
          (index === 0 ? trigger : order[index - 1]).focus();
        } else if (index === order.length - 1) {
          const next = getNextFocusable(trigger, panel);
          close();
          next?.focus();
        } else {
          order[index + 1].focus();
        }
      });

      const onFocusOut = (event) => {
        if (current?.trigger !== trigger) return;
        if (isInside(event.relatedTarget)) return;
        setTimeout(() => {
          if (!isInside(document.activeElement)) close();
        });
      };
      on(item, "focusout", onFocusOut);
      on(panel, "focusout", onFocusOut);

      const onKeyUp = (event) => {
        if (event.key !== "Escape" || current?.trigger !== trigger) return;
        event.stopPropagation();
        close({ focusTrigger: true });
      };
      on(item, "keyup", onKeyUp);
      on(panel, "keyup", onKeyUp);
    });

    // Another top-level item takes over at once
    header
      .querySelectorAll(
        ".header-inline-menu__item:not(.header-inline-menu__item--megasubmenu)"
      )
      .forEach((item) => {
        on(item, "mouseenter", () => close({ immediate: true }));
        on(item, "focusin", () => close({ immediate: true }));
      });

    const onBreakpoint = () => close();
    const media = window.matchMedia(DESKTOP_QUERY);
    media.addEventListener("change", onBreakpoint);
    handlers.push(() => media.removeEventListener("change", onBreakpoint));

    // Theme editor: selecting a mega block (or one inside it) shows its panel; a selected Item shows its own content
    const onBlockSelect = (event) => {
      const panel = event.target.closest?.("header-mega-panel");
      if (!panel) return;
      const trigger = triggers.find((t) => getPanel(t) === panel);
      if (!trigger) return;
      open(trigger);
      const item = event.target.closest("[data-mega-item]");
      if (item && current?.panel === panel) panel.activate?.(item);
    };
    const onBlockDeselect = (event) => {
      if (event.target.closest?.("header-mega-panel")) close();
    };
    on(document, "shopify:block:select", onBlockSelect);
    on(document, "shopify:block:deselect", onBlockDeselect);

    cleanups.push(() => {
      close();
      handlers.forEach((off) => off());
    });
  };

  // Below 1160px a mega submenu is a level of the mobile drawer: its drawer item opens it, Back closes it, and an
  // item of a Mega submenu with content opens that content as one more level.
  const initMobileLevels = (header, cleanups) => {
    const drawer = header.querySelector("header-mobile-drawer");
    if (!drawer) return;

    const stack = [];

    const openLevel = (level, opener) => {
      if (!level) return;
      level.classList.add("is-level-open");
      opener?.setAttribute("aria-expanded", "true");
      stack.push({ level, opener });
      requestAnimationFrame(() => {
        const back = level.querySelector(
          ":scope > .mega-level__top [data-mega-level-back], :scope .mega-level__top [data-mega-level-back]"
        );
        trapFocus(level, back || level);
      });
    };

    const closeLevel = () => {
      const entry = stack.pop();
      if (!entry) return;
      entry.level.classList.remove("is-level-open");
      entry.opener?.setAttribute("aria-expanded", "false");
      const parent = stack[stack.length - 1];
      if (parent) {
        trapFocus(parent.level, entry.opener);
      } else {
        const details = drawer.querySelector("details");
        if (details) trapFocus(details, entry.opener);
      }
    };

    const closeAll = () => {
      while (stack.length) {
        const entry = stack.pop();
        entry.level.classList.remove("is-level-open");
        entry.opener?.setAttribute("aria-expanded", "false");
      }
    };

    const onClick = (event) => {
      const opener = event.target.closest("[data-mega-level-open]");
      if (opener && header.contains(opener)) {
        if (isDesktop()) return;
        event.preventDefault();
        const id = opener.getAttribute("aria-controls");
        const target = document.getElementById(id);
        const level = target?.matches(".mega-level")
          ? target
          : target?.querySelector(".mega-level");
        openLevel(level, opener);
        return;
      }

      const back = event.target.closest("[data-mega-level-back]");
      if (back && header.contains(back)) {
        event.preventDefault();
        closeLevel();
      }
    };

    const onKeyUp = (event) => {
      if (event.key !== "Escape" || !stack.length) return;
      event.stopPropagation();
      closeLevel();
    };

    const onDrawerClose = () => closeAll();
    const media = window.matchMedia(DESKTOP_QUERY);

    header.addEventListener("click", onClick);
    header.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("header:drawer-close", onDrawerClose);
    media.addEventListener("change", onDrawerClose);

    cleanups.push(() => {
      closeAll();
      header.removeEventListener("click", onClick);
      header.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("header:drawer-close", onDrawerClose);
      media.removeEventListener("change", onDrawerClose);
    });
  };

  let cleanups = [];

  const destroyHeader = () => {
    cleanups.forEach((fn) => fn());
    cleanups = [];
  };

  const initHeader = () => {
    destroyHeader();
    const header = document.querySelector(".shopify-section-header");
    if (!header) return;

    initHeaderOverlay(header, cleanups);
    initDesktopDropdowns(header, cleanups);
    initDesktopMega(header, cleanups);
    initMobileLevels(header, cleanups);
  };

  initHeader();

  // Any other section can change the overlay mode in the theme editor (added, removed, re-rendered with its Enable
  // header overlay setting): the header checks it again once the editor has finished the change
  let recheckTimer = null;
  const recheckHeader = () => {
    clearTimeout(recheckTimer);
    recheckTimer = setTimeout(initHeader, 0);
  };

  document.addEventListener("shopify:section:load", (event) => {
    if (event.target.classList?.contains("shopify-section-header"))
      initHeader();
    else recheckHeader();
  });
  document.addEventListener("shopify:section:unload", (event) => {
    if (event.target.classList?.contains("shopify-section-header"))
      destroyHeader();
    else recheckHeader();
  });
  document.addEventListener("shopify:section:reorder", initHeader);
})();

// A mega submenu panel (blocks/_header-mega-submenu.liquid, _header-mega-submenu-cards.liquid). From 1160px the
// header opens and closes it (openDesktop / closeDesktop); inside, the hovered or focused item shows its content.
if (!customElements.get("header-mega-panel")) {
  customElements.define(
    "header-mega-panel",
    class HeaderMegaPanel extends HTMLElement {
      connectedCallback() {
        this.media = window.matchMedia("(min-width: 1160px)");
        this.items = Array.from(this.querySelectorAll("[data-mega-item]"));
        this.items.forEach((item, index) =>
          item.style.setProperty("--stagger-index", Math.min(index + 1, 12))
        );

        this.onItemActivate = (event) => this.activate(event.currentTarget);
        this.items.forEach((item) => {
          item.addEventListener("mouseenter", this.onItemActivate);
          item.addEventListener("focusin", this.onItemActivate);
        });

        this.reset();
      }

      disconnectedCallback() {
        this.items?.forEach((item) => {
          item.removeEventListener("mouseenter", this.onItemActivate);
          item.removeEventListener("focusin", this.onItemActivate);
        });
        clearTimeout(this.closeTimer);
      }

      activate(item) {
        if (!this.media?.matches) return;
        this.items.forEach((el) =>
          el.classList.toggle("is-active", el === item)
        );
        const contentId = item.dataset.contentId;
        this.querySelectorAll("[data-mega-item-content]").forEach((content) => {
          content.classList.toggle("is-active", content.id === contentId);
        });
      }

      reset() {
        const first =
          this.items.find((item) => item.dataset.contentId) || this.items[0];
        if (first) this.activate(first);
      }

      openDesktop() {
        clearTimeout(this.closeTimer);
        this.reset();
        this.classList.remove("is-closing");
        this.classList.add("is-open");
      }

      // immediate: another item takes over, so the panel goes at once instead of sliding up under the next one
      closeDesktop(immediate = false) {
        if (!this.classList.contains("is-open")) return;
        if (immediate) {
          this.classList.add("is-instant");
          this.classList.remove("is-open", "is-closing");
          clearTimeout(this.closeTimer);
          requestAnimationFrame(() =>
            requestAnimationFrame(() => this.classList.remove("is-instant"))
          );
          return;
        }
        this.classList.remove("is-open");
        this.classList.add("is-closing");
        clearTimeout(this.closeTimer);
        this.closeTimer = setTimeout(
          () => this.classList.remove("is-closing"),
          600
        );
      }
    }
  );
}

// The Mega menu dialog (blocks/_header-mega-menu.liquid): the Menu button opens it, Close, the overlay and Escape
// close it and hand focus back; the hovered or focused item shows its image; an item with a submenu unfolds it.
if (!customElements.get("header-mega-menu")) {
  customElements.define(
    "header-mega-menu",
    class HeaderMegaMenu extends HTMLElement {
      connectedCallback() {
        this.media = window.matchMedia("(min-width: 1160px)");
        this.header = this.closest(".shopify-section-header");
        this.openers = this.header
          ? Array.from(
              this.header.querySelectorAll(
                `[aria-controls="${this.id}"][data-mega-menu-open]`
              )
            )
          : [];
        this.items = Array.from(this.querySelectorAll("[data-mega-menu-item]"));
        this.items.forEach((item, index) =>
          item.style.setProperty("--stagger-index", Math.min(index + 1, 12))
        );

        this.onOpenClick = (event) => {
          event.preventDefault();
          this.open(event.currentTarget);
        };
        this.onCloseClick = (event) => {
          event.preventDefault();
          this.close();
        };
        this.onKeyUp = (event) => {
          if (event.key !== "Escape" || !this.isOpen) return;
          event.stopPropagation();
          this.close();
        };
        this.onToggleClick = (event) => this.toggleSubmenu(event.currentTarget);
        this.onItemEnter = (event) => this.showMedia(event.currentTarget);
        this.onListLeave = () => this.showMedia(null);
        this.onBreakpoint = () => {
          if (!this.media.matches) this.close({ restoreFocus: false });
        };

        this.openers.forEach((btn) =>
          btn.addEventListener("click", this.onOpenClick)
        );
        this.querySelectorAll(".mega-menu__close").forEach((btn) =>
          btn.addEventListener("click", this.onCloseClick)
        );
        this.addEventListener("keyup", this.onKeyUp);
        this.querySelectorAll("[data-mega-menu-toggle]").forEach((btn) =>
          btn.addEventListener("click", this.onToggleClick)
        );
        this.items.forEach((item) => {
          item.addEventListener("mouseenter", this.onItemEnter);
          item.addEventListener("focusin", this.onItemEnter);
        });
        this.list = this.querySelector(".mega-menu__list");
        this.list?.addEventListener("mouseleave", this.onListLeave);
        this.media.addEventListener("change", this.onBreakpoint);

        // Theme editor: selecting the Mega menu or a block in it opens the dialog; a selected Item shows its image
        this.onBlockSelect = (event) => {
          if (!this.contains(event.target) && event.target !== this) return;
          this.open(this.openers[0], { focus: false });
          const item = event.target.closest?.("[data-mega-menu-item]");
          if (item && this.isOpen) this.showMedia(item);
        };
        this.onBlockDeselect = (event) => {
          if (this.contains(event.target) || event.target === this)
            this.close({ restoreFocus: false });
        };
        document.addEventListener("shopify:block:select", this.onBlockSelect);
        document.addEventListener(
          "shopify:block:deselect",
          this.onBlockDeselect
        );
      }

      disconnectedCallback() {
        this.close({ restoreFocus: false });
        this.openers?.forEach((btn) =>
          btn.removeEventListener("click", this.onOpenClick)
        );
        this.removeEventListener("keyup", this.onKeyUp);
        this.list?.removeEventListener("mouseleave", this.onListLeave);
        this.media?.removeEventListener("change", this.onBreakpoint);
        document.removeEventListener(
          "shopify:block:select",
          this.onBlockSelect
        );
        document.removeEventListener(
          "shopify:block:deselect",
          this.onBlockDeselect
        );
        clearTimeout(this.closeTimer);
      }

      get isOpen() {
        return this.classList.contains("is-open");
      }

      open(opener, { focus = true } = {}) {
        if (this.isOpen || !this.media?.matches) return;
        clearTimeout(this.closeTimer);
        this.opener = opener || this.openers[0];
        // a title split while the row was narrower keeps its extra line break; re-split it at today's width.
        // The reflow lays the new letters out in their closed state, so they still rise; a menu reopened mid-close
        // keeps its letters and reverses instead.
        if (this.list && !this.classList.contains("is-closing")) {
          window.refreshHeadingEffects?.(this.list);
          void this.list.offsetWidth;
        }
        this.classList.remove("is-closing");
        this.classList.add("is-open");
        this.openers.forEach((btn) =>
          btn.setAttribute("aria-expanded", "true")
        );
        this.showMedia(null);
        document.body.classList.add("overflow-hidden-mega-menu");
        window.revealHeaderForModal?.();
        if (this.header?.querySelector("sticky-header")) {
          this.header.querySelector("sticky-header").preventHide = true;
        }

        if (typeof window.lockScrollBodyOnIos === "function") {
          this.openScrollY = window.scrollY;
          window.lockScrollBodyOnIos(this.openScrollY);
        }

        if (focus) {
          const close = this.querySelector(".mega-menu__close");
          trapFocus(this, close || this);
          // the dialog may not take focus while its visibility is still switching (the reduced-motion transitions);
          // without focus inside, Escape would not reach it
          const focusIn = () => {
            if (this.isOpen && !this.contains(document.activeElement))
              (close || this).focus();
          };
          requestAnimationFrame(() => requestAnimationFrame(focusIn));
          setTimeout(focusIn, 100);
        }
      }

      close({ restoreFocus = true } = {}) {
        if (!this.isOpen) return;
        this.classList.remove("is-open");
        this.classList.add("is-closing");
        this.openers.forEach((btn) =>
          btn.setAttribute("aria-expanded", "false")
        );
        document.body.classList.remove("overflow-hidden-mega-menu");
        window.releaseHeaderAfterModal?.();
        if (this.header?.querySelector("sticky-header")) {
          this.header.querySelector("sticky-header").preventHide = false;
        }

        if (typeof window.unlockScrollBodyOnIos === "function") {
          window.unlockScrollBodyOnIos(this.openScrollY);
        }

        // the trap goes first, so it cannot pull the focus back in; focus returns without scrolling, as the header
        // may have just left the top of the screen (pinned)
        removeTrapFocus();
        if (restoreFocus) this.opener?.focus({ preventScroll: true });
        clearTimeout(this.closeTimer);
        this.closeTimer = setTimeout(() => {
          this.classList.remove("is-closing");
          this.querySelectorAll(".mega-menu__item.is-expanded").forEach(
            (item) => {
              item.classList.remove("is-expanded");
              item
                .querySelectorAll("[data-mega-menu-toggle]")
                .forEach((btn) => btn.setAttribute("aria-expanded", "false"));
            }
          );
        }, 900);
      }

      toggleSubmenu(button) {
        const item = button.closest(".mega-menu__item");
        if (!item) return;
        const expanded = !item.classList.contains("is-expanded");
        item.classList.toggle("is-expanded", expanded);
        item
          .querySelectorAll("[data-mega-menu-toggle]")
          .forEach((btn) =>
            btn.setAttribute("aria-expanded", expanded ? "true" : "false")
          );
      }

      showMedia(item) {
        const mediaId = item?.dataset.mediaId || "default";
        const target =
          this.querySelector(`[data-media-for="${mediaId}"]`) ||
          this.querySelector('[data-media-for="default"]');
        this.querySelectorAll(".mega-menu__media-item").forEach((media) =>
          media.classList.toggle("is-active", media === target)
        );
      }
    }
  );
}

if (!customElements.get("header-search")) {
  customElements.define(
    "header-search",
    class HeaderSearch extends HTMLElement {
      constructor() {
        super();

        this.open = this.onOpen.bind(this);
        this.close = this.onClose.bind(this);
        this.onKeyDownBody = this.onKeydownBody.bind(this);
        this.onKeyDownOption = this.onKeydownOption.bind(this);
        this.onKeyUpOption = this.onKeyupOption.bind(this);
        // the trigger is a link with role="button": Space opens the modal too instead of scrolling the page
        this.onTriggerKeyDown = (event) => {
          if (event.key !== " ") return;
          event.preventDefault();
          if (!event.repeat) this.open();
        };
      }

      connectedCallback() {
        this.header = document.querySelector(".header-wrapper");
        this.openBtn = this.querySelector(".js-search-modal-trigger");
        this.modalEl = document.querySelector(".header-search-modal");
        if (!this.modalEl) return;

        this.closeBtn = this.modalEl.querySelector(".js-search-close-trigger");
        this.input = this.modalEl.querySelector("#Search-In-Modal");
        this.overlayEl = this.modalEl.querySelector(
          ".header-search-modal__overlay"
        );
        this.menuEl = this.modalEl.querySelector(".header-search-modal__menu");
        this.predictiveSearchEl =
          this.modalEl.querySelector("predictive-search");

        this.isMac = this.identifyDevice();

        this.openBtn?.addEventListener("click", this.open);
        this.openBtn?.addEventListener("keydown", this.onTriggerKeyDown);
        this.closeBtn?.addEventListener("click", this.close);
        this.overlayEl?.addEventListener("click", this.close);

        document.body.addEventListener("keydown", this.onKeyDownBody);
        this.modalEl.addEventListener("keydown", this.onKeyDownOption);
        this.modalEl.addEventListener("keyup", this.onKeyUpOption);
      }

      // A header re-rendered while the modal is open takes the modal with it: the page lock goes too
      disconnectedCallback() {
        document.body.removeEventListener("keydown", this.onKeyDownBody);
        this.openBtn?.removeEventListener("keydown", this.onTriggerKeyDown);
        if (!this.isOpen) return;
        this.isOpen = false;
        clearTimeout(this._focusTimeout);
        document.body.classList.remove("overflow-hidden-search-open");
        window.releaseHeaderAfterModal?.();
        removeTrapFocus();
        if (typeof window.unlockScrollBodyOnIos === "function") {
          window.unlockScrollBodyOnIos(this.openScrollY);
        }
      }

      onOpen(event) {
        if (event) event.preventDefault();
        if (this.header) this.header.preventHide = true;
        this.isOpen = true;
        this.modalEl.setAttribute("open", true);
        if (this.openBtn) this.openBtn.setAttribute("aria-expanded", "true");

        this.modalEl.addEventListener(
          "transitionend",
          () => {
            if (this.isOpen) {
              // focused first without scrolling, so the trap's own focus() cannot scroll the locked page
              this.modalEl.focus({ preventScroll: true });
              trapFocus(this.modalEl);
            }
          },
          { once: true }
        );

        // using setTimeout makes the modal window appear more smoothly
        this._focusTimeout = setTimeout(() => {
          if (this.input) this.input.focus({ preventScroll: true });
        }, 400);

        document.body.classList.add("overflow-hidden-search-open");
        window.revealHeaderForModal?.();

        // styles for forced disable body scroll on iOS
        if (typeof window.lockScrollBodyOnIos === "function") {
          this.openScrollY = window.scrollY;
          window.lockScrollBodyOnIos(this.openScrollY);
        }
      }

      onClose(event, elementToFocus = null) {
        if (event) event.preventDefault();
        if (!this.isOpen) return;
        clearTimeout(this._focusTimeout);
        this.isOpen = false;
        this.modalEl.removeAttribute("open");
        if (this.openBtn) this.openBtn.setAttribute("aria-expanded", "false");
        if (this.header) this.header.preventHide = false;

        document.body.classList.remove("overflow-hidden-search-open");
        window.releaseHeaderAfterModal?.();

        if (this.input) {
          this.input.setAttribute("aria-activedescendant", "");
        }

        const newFocusElement = elementToFocus ? elementToFocus : this.openBtn;
        removeTrapFocus();
        newFocusElement?.focus({ preventScroll: true });

        // styles for forced disable body scroll on iOS
        if (typeof window.unlockScrollBodyOnIos === "function") {
          window.unlockScrollBodyOnIos(this.openScrollY);
        }
      }

      onKeyupOption(event) {
        const isOpen = this.modalEl.getAttribute("open");
        if (!isOpen || !(this.menuEl || this.predictiveSearchEl)) return;
        if (event.code === "Enter") {
          const target = event.target;

          if (target.tagName.toLowerCase() === "button") {
            return;
          }

          event.preventDefault();
          this.selectOption();
        }
      }

      onKeydownOption(event) {
        const isOpen = this.modalEl.getAttribute("open");
        if (!isOpen || !(this.menuEl || this.predictiveSearchEl)) return;

        if (event.code === "ArrowUp" || event.code === "ArrowDown") {
          const targetTag = event.target.tagName.toLowerCase();
          if (
            targetTag !== "input" &&
            targetTag !== "a" &&
            targetTag !== "div"
          ) {
            return;
          }

          event.preventDefault();
          event.stopImmediatePropagation();
          this.switchOption(event.code === "ArrowUp" ? "up" : "down");
        }
      }

      onKeydownBody(event) {
        const isOpen = this.modalEl.getAttribute("open");

        if (isOpen && event.key === "Escape") {
          this.close();
          return;
        }

        if (!isOpen) {
          const key = event?.key?.toLowerCase();
          const isMac = this.isMac;
          const isCmdK = isMac && event?.metaKey && key === "k";
          const isCtrlK = !isMac && event?.ctrlKey && key === "k";

          if (isCmdK || isCtrlK) {
            event.preventDefault();
            this.open();
          }
        }
      }

      switchOption(direction) {
        if (!this.modalEl.getAttribute("open")) return;

        const moveUp = direction === "up";
        const selectedElement = this.modalEl.querySelector(
          '[aria-selected="true"]'
        );

        const allVisibleElements = Array.from(
          this.modalEl.querySelectorAll("[role='option']")
        ).filter((element) => element.offsetParent !== null);

        if (allVisibleElements.length === 0) return;

        let selectedElementIndex = allVisibleElements.indexOf(selectedElement);
        let activeElementIndex = 0;

        if (selectedElementIndex === -1) {
          activeElementIndex = moveUp ? allVisibleElements.length - 1 : 0;
        } else {
          if (moveUp) {
            activeElementIndex =
              selectedElementIndex === 0
                ? allVisibleElements.length - 1
                : selectedElementIndex - 1;
          } else {
            activeElementIndex =
              selectedElementIndex === allVisibleElements.length - 1
                ? 0
                : selectedElementIndex + 1;
          }
        }

        if (this.predictiveSearchEl && this.predictiveSearchEl.statusElement) {
          this.predictiveSearchEl.statusElement.textContent = "";
        }

        const activeElement = allVisibleElements[activeElementIndex];
        if (!activeElement) return;

        activeElement.setAttribute("aria-selected", true);
        if (selectedElement) {
          selectedElement.setAttribute("aria-selected", false);
        }

        if (this.input) {
          this.input.setAttribute("aria-activedescendant", activeElement.id);
        }

        activeElement.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: "smooth",
        });
      }

      selectOption() {
        const selectedOption = this.modalEl.querySelector(
          '[aria-selected="true"] a, a[aria-selected="true"]'
        );
        if (selectedOption) selectedOption.click();
      }

      identifyDevice() {
        const isMac =
          /Mac/.test(navigator.platform) ||
          navigator.userAgentData?.platform?.toLowerCase() === "macos" ||
          navigator.userAgentData?.platform?.toLowerCase().includes("mac");

        return isMac;
      }
    }
  );
}

// The localization modal of the header: the globe button opens it centered over an overlay; Close, a click outside
// and Escape close it and hand focus back to the button.
if (!customElements.get("header-dropdown")) {
  customElements.define(
    "header-dropdown",
    class HeaderDropdown extends HTMLElement {
      constructor() {
        super();

        this._onOpen = this.openDropdown.bind(this);
        this._onClose = this.closeDropdown.bind(this);
        this._onOutsideClick = this.onOutsideClick.bind(this);
        this._onKeyUp = this.onKeyUp.bind(this);
      }

      connectedCallback() {
        this.openBtn = this.querySelector(".js-dropdown-trigger");
        this.closeBtn = this.querySelector(".js-dropdown-close-trigger");
        this.modalEl = this.querySelector(".header-dropdown__modal");

        this.openBtn?.addEventListener("click", this._onOpen);
        this.closeBtn?.addEventListener("click", this._onClose);
        this.addEventListener("keyup", this._onKeyUp);
        document.addEventListener("click", this._onOutsideClick);
      }

      disconnectedCallback() {
        this.openBtn?.removeEventListener("click", this._onOpen);
        this.closeBtn?.removeEventListener("click", this._onClose);
        this.removeEventListener("keyup", this._onKeyUp);
        document.removeEventListener("click", this._onOutsideClick);
        if (this.getAttribute("open")) {
          document.body.classList.remove("overflow-hidden-dropdown");
          window.releaseHeaderAfterModal?.();
          removeTrapFocus();
          if (typeof window.unlockScrollBodyOnIos === "function") {
            window.unlockScrollBodyOnIos(this.openScrollY);
          }
        }
      }

      openDropdown() {
        if (this.getAttribute("open")) {
          this.closeDropdown();
          return;
        }

        this.setAttribute("open", "true");
        this.openBtn?.setAttribute("aria-expanded", "true");
        document.body.classList.add("overflow-hidden-dropdown");
        window.revealHeaderForModal?.();
        if (typeof window.lockScrollBodyOnIos === "function") {
          this.openScrollY = window.scrollY;
          window.lockScrollBodyOnIos(this.openScrollY);
        }
        // the modal leaves visibility: hidden on its transition, so focus moves in two frames later
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!this.getAttribute("open")) return;
            this.modalEl.focus({ preventScroll: true });
            trapFocus(this.modalEl);
          })
        );
      }

      closeDropdown() {
        if (!this.getAttribute("open")) return;
        this.removeAttribute("open");
        this.openBtn?.setAttribute("aria-expanded", "false");
        document.body.classList.remove("overflow-hidden-dropdown");
        window.releaseHeaderAfterModal?.();
        if (typeof window.unlockScrollBodyOnIos === "function") {
          window.unlockScrollBodyOnIos(this.openScrollY);
        }
        // the selects apply only through the Apply button, so a pick left unapplied is undone
        this.querySelectorAll("localization-form").forEach((form) => {
          form.hidePanel?.();
          form.restoreSelection?.();
        });
        removeTrapFocus();
        this.openBtn?.focus({ preventScroll: true });
      }

      onKeyUp(event) {
        if (event.key !== "Escape" || !this.getAttribute("open")) return;
        // an open custom select closes first (localization-form handles its own Escape)
        if (
          event.target.closest?.(
            '.localization-select__button[aria-expanded="true"], .localization-select__list:not([hidden])'
          )
        ) {
          return;
        }
        event.stopPropagation();
        this.closeDropdown();
      }

      onOutsideClick(event) {
        if (
          !this.getAttribute("open") ||
          this.modalEl.contains(event.target) ||
          this.openBtn.contains(event.target)
        ) {
          return;
        }
        this.closeDropdown();
      }
    }
  );
}
