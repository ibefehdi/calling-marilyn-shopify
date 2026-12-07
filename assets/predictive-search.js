// Predictive search is only rendered inside the header search modal
// (snippets/header-search-modal.liquid). No other template enables it.
// The modal card grows and shrinks with the results through a height animation.
if (!customElements.get("predictive-search")) {
  customElements.define(
    "predictive-search",
    class PredictiveSearch extends SearchForm {
      constructor() {
        super();
        this.cachedResults = {};
        this.predictiveSearchEl = this.querySelector(
          "[data-predictive-search]"
        );
        this.allPredictInstances =
          document.querySelectorAll("predictive-search");
        this.isOpen = false;
        this.abortController = new AbortController();
        this.searchTerm = "";
        this.resizeBox = this.closest(".header-search-modal__content");
        this.heightAnimation = null;

        this.setupEventListeners();
      }

      // Runs a DOM update and animates the modal card from its previous height to the new one
      animateHeight(update) {
        const box = this.resizeBox;
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;

        if (
          !box ||
          typeof box.animate !== "function" ||
          reduceMotion ||
          !box.offsetHeight
        ) {
          update();
          return;
        }

        // offsetHeight ignores the opening scale and includes a running animation
        const fromHeight = box.offsetHeight;
        if (this.heightAnimation) this.heightAnimation.cancel();
        update();
        const toHeight = box.offsetHeight;

        if (Math.abs(toHeight - fromHeight) < 2) return;

        this.heightAnimation = box.animate(
          { height: [`${fromHeight}px`, `${toHeight}px`] },
          { duration: 400, easing: "cubic-bezier(0.25, 0.1, 0.25, 1)" }
        );
        this.heightAnimation.onfinish = () => {
          this.heightAnimation = null;
        };
      }

      setupEventListeners() {
        this.input.form.addEventListener(
          "submit",
          this.onFormSubmit.bind(this)
        );

        this.input.addEventListener("focus", this.onFocus.bind(this));
        // Autofocus swallows the first focus event, so a click on an already-focused input opens too.
        this.input.addEventListener("click", this.onFocus.bind(this));
        this.addEventListener("keyup", this.onKeyup.bind(this));
      }

      getQuery() {
        return this.input.value.trim();
      }

      onChange() {
        const newSearchTerm = this.getQuery();

        if (!this.searchTerm || !newSearchTerm.startsWith(this.searchTerm)) {
          // Remove the results when they are no longer relevant for the new search term
          // so they don't show up when the dropdown opens again
          this.querySelector("#predictive-search-results")?.remove();
        }

        // Update the term asap, don't wait for the predictive search query to finish loading
        this.updateSearchForTerm(this.searchTerm, newSearchTerm);

        this.searchTerm = newSearchTerm;

        if (!this.searchTerm.length) {
          this.close(true);
          return;
        }

        this.getSearchResults(this.searchTerm);
      }

      onFormSubmit(event) {
        if (
          !this.getQuery().length ||
          this.querySelector('[aria-selected="true"] .predictive-search__link')
        ) {
          event.preventDefault();
        }
      }

      onFormReset(event) {
        event.preventDefault();

        this.searchTerm = "";
        this.abortController.abort();
        this.abortController = new AbortController();
        this.animateHeight(() => this.closeResults(true));
        this.input.focus();
      }

      onFocus() {
        const currentSearchTerm = this.getQuery();
        if (!currentSearchTerm.length) return;

        if (this.searchTerm !== currentSearchTerm) {
          // Search term was changed from other search input, treat it as a user change
          this.onChange();
        } else if (this.getAttribute("results") === "true") {
          this.open();
        } else {
          this.getSearchResults(this.searchTerm);
        }
      }

      // Only an emptied field closes the results: any keyup bubbles here, including the Tab that moves focus on
      // from an empty input
      onKeyup(event) {
        if (
          !this.getQuery().length &&
          (this.isOpen || this.hasAttribute("results"))
        ) {
          this.close(true);
        }
        event.preventDefault();
      }

      updateSearchForTerm(previousTerm, newTerm) {
        const searchForTextElement = this.querySelector(
          "[data-predictive-search-search-for-text]"
        );
        const currentText = searchForTextElement?.innerText;
        if (currentText) {
          // the typed term is matched literally: ( or ? must not break the pattern
          const termPattern = new RegExp(
            previousTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "g"
          );
          if (
            !previousTerm ||
            (currentText.match(termPattern) || []).length > 1
          ) {
            // The new term matches part of the text and not just the search term, do not replace to avoid mistakes
            return;
          }
          const newText = currentText.replace(previousTerm, newTerm);
          searchForTextElement.innerText = newText;
        }
      }

      getSearchResults(searchTerm) {
        const queryKey = searchTerm.replace(" ", "-").toLowerCase();
        this.animateHeight(() => this.setLiveRegionLoadingState());

        if (this.cachedResults[queryKey]) {
          this.renderSearchResults(this.cachedResults[queryKey]);
          this.clickSearchTabs();
          return;
        }

        const baseUrl = routes.predictive_search_url;
        const qParam = `q=${encodeURIComponent(searchTerm)}`;
        const limitValue = this.getAttribute("data-results-limit") || 4;
        const limitParam = `resources[limit]=${limitValue}`;
        const scopeParam = `resources[limit_scope]=each`;
        const requestUrl = `${baseUrl}?${qParam}&${limitParam}&${scopeParam}&section_id=predictive-search`;

        fetch(requestUrl, { signal: this.abortController.signal })
          .then((response) => {
            if (!response.ok) {
              const error = new Error(response.status);
              this.close();
              throw error;
            }
            return response.text();
          })
          .then((text) => {
            const resultsMarkup = new DOMParser()
              .parseFromString(text, "text/html")
              .querySelector("#shopify-section-predictive-search").innerHTML;
            // Save bandwidth keeping the cache in all instances synced
            this.allPredictInstances.forEach((predictiveSearchInstance) => {
              predictiveSearchInstance.cachedResults[queryKey] = resultsMarkup;
            });
            this.renderSearchResults(resultsMarkup);
            this.clickSearchTabs();
          })
          .catch((error) => {
            if (error?.code === 20) {
              // Code 20 means the call was aborted
              return;
            }
            this.close();
            throw error;
          });
      }

      setLiveRegionLoadingState() {
        this.statusElement =
          this.statusElement || this.querySelector(".predictive-search-status");
        this.loadingText =
          this.loadingText || this.getAttribute("data-loading-text");

        this.setLiveRegionText(this.loadingText);
        this.setAttribute("loading", true);
      }

      setLiveRegionText(statusText) {
        this.statusElement.setAttribute("aria-hidden", "false");
        this.statusElement.textContent = statusText;

        setTimeout(() => {
          this.statusElement.setAttribute("aria-hidden", "true");
        }, 1000);
      }

      renderSearchResults(resultsMarkup) {
        this.animateHeight(() => {
          this.predictiveSearchEl.innerHTML = resultsMarkup;
          this.setAttribute("results", true);

          this.setLiveRegionResults();
          this.open();
        });

        this.keepFocusInModal();
      }

      // The search modal keeps its own trap: only focus lost with the replaced results falls back to the input, focus
      // anywhere else stays where it is
      keepFocusInModal() {
        const modal = this.closest(".header-search-modal");
        if (!modal?.hasAttribute("open")) return;
        const active = document.activeElement;
        if (!active || active === document.body || !modal.contains(active)) {
          this.input.focus({ preventScroll: true });
        }
      }

      clickSearchTabs() {
        const tabs = this.querySelectorAll(".predictive-search__tab");
        const results = this.querySelectorAll(".predictive-search__list");
        if (tabs.length === 0 || results.length === 0) return;

        const activate = (tab) => {
          const typeTarget = tab.dataset.typeTarget;

          tabs.forEach((element) => {
            const isActive = element === tab;
            element.classList.toggle("tab-button--active", isActive);
            element.setAttribute("aria-pressed", isActive ? "true" : "false");
          });

          results.forEach((element) => {
            element.classList.toggle(
              "active",
              element.dataset.type === typeTarget
            );
          });
        };

        tabs.forEach((tab) => {
          tab.addEventListener("click", (event) => {
            event.preventDefault();
            this.animateHeight(() => activate(tab));
          });
        });
      }

      setLiveRegionResults() {
        this.removeAttribute("loading");
        this.setLiveRegionText(
          this.querySelector("[data-predictive-search-live-region-count-value]")
            .textContent
        );
      }

      open() {
        this.setAttribute("open", true);
        this.input.setAttribute("aria-expanded", true);
        this.isOpen = true;
      }

      close(clearSearchTerm = false) {
        this.animateHeight(() => this.closeResults(clearSearchTerm));
        this.isOpen = false;
        this.keepFocusInModal();
      }

      closeResults(clearSearchTerm = false) {
        if (clearSearchTerm) {
          this.input.value = "";
          this.removeAttribute("results");
          if (this.resetBtn) this.resetBtn.removeAttribute("style");
        }
        const selected = this.querySelector('[aria-selected="true"]');

        if (selected) selected.setAttribute("aria-selected", false);

        this.input.setAttribute("aria-activedescendant", "");
        this.removeAttribute("loading");
        this.removeAttribute("open");
        this.input.setAttribute("aria-expanded", false);
        this.predictiveSearchEl.removeAttribute("style");
      }
    }
  );
}
