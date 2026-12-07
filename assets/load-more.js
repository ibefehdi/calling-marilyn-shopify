(function () {
  // The theme editor re-runs this script on every section re-render: the first run keeps the
  // shared state and listeners, a later run only binds the new markup.
  if (window.__themeLoadMoreEvents) {
    window.initLoadMore?.();
    return;
  }
  window.__themeLoadMoreEvents = true;

  // The counter, the progress bar and the button follow the number of items actually in the
  // grid, not the page number, so a short last page cannot desync them.
  function updatePaginationUi(button) {
    const grid = document.querySelector(".load-more-grid");
    const totalInput = document.querySelector("[data-total-items]");

    if (!grid || !totalInput) return;

    const total = parseInt(totalInput.value, 10);

    if (!total) return;

    const shown = Math.min(grid.children.length, total);
    const progress = document.querySelector("[data-pagination-progress]");
    const counter = document.querySelector("[data-pagination-counter]");

    if (progress) {
      progress.style.setProperty(
        "--pagination-progress",
        `${Math.round((shown / total) * 100)}%`
      );
    }

    if (counter && counter.dataset.counterTemplate) {
      counter.textContent = counter.dataset.counterTemplate.replace(
        "__shown__",
        shown
      );
    }

    if (shown >= total) removeLoadMoreButton(button);
  }

  // Once every item is in the grid only the button goes: the counter and the full bar stay to
  // show that everything is loaded
  function removeLoadMoreButton(button) {
    if (button && button.isConnected) button.remove();
  }

  // Triggers with a request in flight; the infinite-scroll loader keeps its "loading" class for
  // good, so the class cannot serve as the guard.
  const loadMoreInFlight = new WeakSet();

  function loadItems(button) {
    if (loadMoreInFlight.has(button)) return;

    const totalPagesInput = document.querySelector("[data-total-pages]");
    const currentPageInput = document.querySelector("[data-current-page]");
    const nextUrlInput = document.querySelector("[data-next-url]");
    if (!totalPagesInput || !currentPageInput || !nextUrlInput) return;

    loadMoreInFlight.add(button);

    const totalPages = parseInt(totalPagesInput.value, 10);
    const currentPage = parseInt(currentPageInput.value, 10) + 1;
    const currentPageScroll = currentPage + 1;
    const rawValue = nextUrlInput.value;

    const getUrlWithoutPhcursor = (value, pageValue) => {
      const url = new URL(value, window.location.origin);
      url.searchParams.set("page", pageValue);
      url.searchParams.delete("phcursor");
      return url.pathname + "?" + url.searchParams.toString();
    };

    const nextUrl = getUrlWithoutPhcursor(rawValue, currentPage);
    const nextUrlScroll = getUrlWithoutPhcursor(rawValue, currentPageScroll);

    // Disabling the focused button drops focus to <body>: remember it and bring it back
    const hadFocus = document.activeElement === button;
    let firstNewItem = null;
    let loaded = false;

    button.setAttribute("disabled", "");
    button.classList.add("loading");
    const btnLoader = button.querySelector(".button-loader");
    if (btnLoader) btnLoader.classList.remove("hidden");

    fetch(nextUrl)
      .then((response) => {
        if (!response.ok) {
          throw new Error("Network response was not ok");
        }
        return response.text();
      })
      .then((responseHTML) => {
        const parser = new DOMParser();
        const doc = parser.parseFromString(responseHTML, "text/html");
        const newGrid = doc.querySelector(".load-more-grid");
        const wrapper = document.querySelector(".load-more-grid");

        if (!newGrid || !wrapper) {
          throw new Error("Grid element not found");
        }

        const newItems = newGrid.innerHTML;
        const countBefore = wrapper.children.length;
        // Browser scroll anchoring would keep the button (or the footer) in place and push the new
        // items above the viewport; the page keeps its scroll instead, so the new items take the
        // button's place and the button moves down.
        suspendScrollAnchoring();
        wrapper.insertAdjacentHTML("beforeend", newItems);
        firstNewItem = wrapper.children[countBefore] || null;

        // The page counter moves only once the page is in, so a failed request retries the same page
        currentPageInput.value = currentPage;
        loaded = true;

        updatePaginationUi(button);
      })
      .catch((error) => {
        console.error("Error loading items:", error);
      })
      .finally(() => {
        loadMoreInFlight.delete(button);
        button.removeAttribute("disabled");
        button.classList.remove("loading");
        if (btnLoader) btnLoader.classList.add("hidden");

        if (!loaded) {
          // Re-armed on a scroll after a pause, not at once: a visible loader would repeat a failing
          // (e.g. rate-limited) request on every scroll event
          if (document.querySelector(".infinite-scroll__data")) {
            setTimeout(() => {
              window.addEventListener("scroll", checkVisibility, {
                once: true,
                passive: true,
              });
            }, 3000);
          }
          if (hadFocus) restoreFocus(button, null);
          return;
        }

        if (currentPage <= totalPages) {
          const scrollData = document.querySelector(".infinite-scroll__data");
          if (scrollData && currentPage !== totalPages) {
            const scrollNextUrlInput = scrollData.querySelector(
              "input[data-next-url]"
            );
            const scrollCurrentPageInput = scrollData.querySelector(
              "input[data-current-page]"
            );

            if (scrollNextUrlInput) {
              scrollNextUrlInput.dataset.nextUrl = nextUrlScroll;
              scrollNextUrlInput.value = nextUrlScroll;
            }

            if (scrollCurrentPageInput) {
              scrollCurrentPageInput.dataset.currentPage = currentPage;
              scrollCurrentPageInput.value = currentPage;
            }

            checkVisibility();
          }

          if (currentPage === totalPages) {
            removeLoadMoreButton(button);
          }
        }

        if (hadFocus) restoreFocus(button, firstNewItem);
      });
  }

  function suspendScrollAnchoring() {
    const targets = [document.documentElement, document.body];
    targets.forEach((el) => el.style.setProperty("overflow-anchor", "none"));
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        targets.forEach((el) => el.style.removeProperty("overflow-anchor"));
      });
    });
  }

  // The keyboard user continues from the first loaded item; the button keeps focus only when
  // nothing was loaded. preventScroll keeps the viewport where it was.
  function restoreFocus(button, firstNewItem) {
    const target =
      firstNewItem &&
      [
        ...firstNewItem.querySelectorAll(
          'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), [tabindex="0"]'
        ),
      ].find(
        (el) =>
          el.getClientRects().length && !el.closest('[aria-hidden="true"]')
      );

    if (target) {
      target.focus({ preventScroll: true });
      return;
    }

    if (button.isConnected && !button.disabled) {
      button.focus({ preventScroll: true });
    }
  }

  // Single reusable observer: disconnect prior targets before re-observing so
  // repeated pagination / tag-filter re-renders can't accumulate live observers.
  let infiniteScrollObserver = null;

  function checkVisibility() {
    if (infiniteScrollObserver) {
      infiniteScrollObserver.disconnect();
    } else {
      infiniteScrollObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            loadItems(entry.target);
            infiniteScrollObserver.unobserve(entry.target);
          }
        });
      });
    }

    document.querySelectorAll(".js-infinite-scroll").forEach((spinner) => {
      infiniteScrollObserver.observe(spinner);
    });
  }

  function initLoadMore() {
    document.querySelectorAll(".js-load-more").forEach((button) => {
      button.onclick = () => {
        loadItems(button);
      };
    });

    checkVisibility();
  }

  // facets.js and section-main-blog.js re-bind the new markup after their AJAX renders
  window.initLoadMore = initLoadMore;
  initLoadMore();

  // The theme editor re-renders a whole section: rebind the buttons, and drop the observer
  // only when the removed section held the infinite-scroll loader
  document.addEventListener("shopify:section:load", initLoadMore);

  document.addEventListener("shopify:section:unload", (event) => {
    if (
      infiniteScrollObserver &&
      event.target.querySelector(".js-infinite-scroll")
    ) {
      infiniteScrollObserver.disconnect();
    }
  });
})();
