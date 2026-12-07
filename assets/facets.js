// Filtering and sorting of the Collection and Search pages (snippets/facets.liquid). Every change re-renders the
// section in the background; the filters, the active filters, the counters and the modal footer are swapped in
// place, the disclosures keep their open state and the focus returns to the same control. Opening and closing
// the filters modal belongs to theme-modal.js.
(function () {
  // The theme editor re-runs this script on every section re-render, and the collection hero loads it too;
  // the elements are defined by then and upgrade the new markup themselves.
  if (customElements.get("facet-filters-form")) return;

  class FacetFiltersForm extends HTMLElement {
    constructor() {
      super();
      this.onActiveFilterClick = this.onActiveFilterClick.bind(this);
      this.debouncedOnSubmit = debounce((event) => {
        this.onSubmitHandler(event);
      }, 800);

      this.facetForm = this.querySelector("form");
      this.facetForm?.addEventListener("input", this.debouncedOnSubmit);
    }

    static setListeners() {
      const onHistoryChange = (event) => {
        const searchParams = event.state
          ? event.state.searchParams
          : FacetFiltersForm.searchParamsInitial;
        if (searchParams === FacetFiltersForm.searchParamsPrev) return;
        FacetFiltersForm.renderPage(searchParams, null, false);
      };
      window.addEventListener("popstate", onHistoryChange);
    }

    static setLoading(isLoading) {
      const grid = document
        .getElementById("ProductGridContainer")
        ?.querySelector(".collection");
      grid?.classList.toggle("loading", isLoading);
      grid?.setAttribute("aria-busy", String(isLoading));

      document.querySelectorAll(".facets__reset").forEach((btn) => {
        btn.classList.toggle("loading", isLoading);
      });
    }

    static renderPage(searchParams, event, updateURLHash = true) {
      FacetFiltersForm.searchParamsPrev = searchParams;
      const sections = FacetFiltersForm.getSections();

      FacetFiltersForm.setLoading(true);

      sections.forEach((section) => {
        const url = `${window.location.pathname}?section_id=${section.section}&${searchParams}`;
        const filterDataUrl = (element) => element.url === url;

        FacetFiltersForm.abortController?.abort();
        FacetFiltersForm.abortController = null;

        FacetFiltersForm.filterData.some(filterDataUrl)
          ? FacetFiltersForm.renderSectionFromCache(filterDataUrl, event)
          : FacetFiltersForm.renderSectionFromFetch(url, event);
      });

      if (updateURLHash) FacetFiltersForm.updateURLHash(searchParams);
    }

    static renderSectionFromFetch(url, event) {
      FacetFiltersForm.abortController = new AbortController();

      fetch(url, { signal: FacetFiltersForm.abortController.signal })
        .then((response) => response.text())
        .then((responseText) => {
          const html = responseText;
          FacetFiltersForm.filterData = [
            ...FacetFiltersForm.filterData,
            { html, url },
          ];
          FacetFiltersForm.renderFilters(html, event);
          FacetFiltersForm.renderProductGridContainer(html);
        })
        .catch((error) => {
          if (error.name === "AbortError") return;
          console.error("Error fetching filters:", error);
          FacetFiltersForm.setLoading(false);
        });
    }

    static renderSectionFromCache(filterDataUrl, event) {
      const html = FacetFiltersForm.filterData.find(filterDataUrl).html;
      FacetFiltersForm.renderFilters(html, event);
      FacetFiltersForm.renderProductGridContainer(html);
    }

    static renderProductGridContainer(html) {
      const container = document.getElementById("ProductGridContainer");
      const parsedContainer = new DOMParser()
        .parseFromString(html, "text/html")
        .getElementById("ProductGridContainer");
      if (!container || !parsedContainer) return;
      container.innerHTML = parsedContainer.innerHTML;

      if (
        typeof initLoadMore === "function" &&
        (document.querySelector(".js-load-more") ||
          document.querySelector(".js-infinite-scroll"))
      ) {
        initLoadMore();
      }
    }

    static renderFilters(html, event) {
      const parsedHTML = new DOMParser().parseFromString(html, "text/html");
      const focusState = FacetFiltersForm.captureFocus();

      const facetDetailsElements = parsedHTML.querySelectorAll(
        "#FacetFiltersForm .js-filter, #FacetFiltersFormProductType .js-filter"
      );
      const currentFilter = event?.target?.closest?.(".js-filter") || null;

      facetDetailsElements.forEach((element) => {
        const target = document.querySelector(
          `.js-filter[data-index="${element.dataset.index}"]`
        );
        if (!target) return;

        // the filter being edited keeps its controls (and the caret of a price field); only its summary updates
        const isCurrent =
          currentFilter &&
          target === currentFilter &&
          !element.closest("#FacetFiltersFormProductType");
        if (isCurrent) {
          FacetFiltersForm.updateCurrentFilter(element, target);
          return;
        }

        const openStates = Array.from(target.querySelectorAll("details")).map(
          (details) => details.open
        );
        target.className = element.className;
        target.innerHTML = element.innerHTML;
        target.querySelectorAll("details").forEach((details, index) => {
          if (openStates[index] !== undefined) details.open = openStates[index];
        });
      });

      parsedHTML.querySelectorAll("[data-facets-update]").forEach((source) => {
        document
          .querySelectorAll(
            `[data-facets-update="${source.dataset.facetsUpdate}"]`
          )
          .forEach((target) => {
            target.outerHTML = source.outerHTML;
          });
      });

      FacetFiltersForm.renderProductCount(parsedHTML);
      FacetFiltersForm.restoreFocus(focusState);
      FacetFiltersForm.setLoading(false);
    }

    static renderProductCount(html) {
      const sourceCount = html.getElementById("ProductCount");
      const destinationCount = document.getElementById("ProductCount");
      if (sourceCount && destinationCount) {
        destinationCount.innerHTML = sourceCount.innerHTML;
      }
    }

    static updateCurrentFilter(source, target) {
      target.className = source.className;

      const sourceTitle = source.querySelector(".facets__summary-title");
      const targetTitle = target.querySelector(".facets__summary-title");
      if (sourceTitle && targetTitle) {
        targetTitle.innerHTML = sourceTitle.innerHTML;
      }

      const sourceReset = source.querySelector(".facets__reset-wrapper");
      const targetReset = target.querySelector(".facets__reset-wrapper");
      if (targetReset && sourceReset) {
        targetReset.outerHTML = sourceReset.outerHTML;
      } else if (targetReset) {
        targetReset.remove();
      } else if (sourceReset) {
        target.insertAdjacentHTML("beforeend", sourceReset.outerHTML);
      }
    }

    // Remembers the focused facet control, so the same (or the nearest) control takes the focus back after the swap
    static captureFocus() {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const host = element.closest(
        "facet-filters-form, .facets-top, .collection-quick-filters"
      );
      if (!host) return null;

      return {
        element,
        id: element.id,
        filterIndex: element.closest(".js-filter")?.dataset.index,
        updateKey: element.closest("[data-facets-update]")?.dataset
          .facetsUpdate,
        dialog: element.closest(".theme-modal__dialog"),
      };
    }

    static restoreFocus(state) {
      if (!state || state.element.isConnected) return;

      const firstFocusable = (container) =>
        container ? getFocusableElements(container)[0] : null;

      let next = state.id ? document.getElementById(state.id) : null;
      if (!next && state.filterIndex) {
        next = firstFocusable(
          document.querySelector(
            `.js-filter[data-index="${state.filterIndex}"]`
          )
        );
      }
      if (!next && state.updateKey) {
        next = firstFocusable(
          document.querySelector(`[data-facets-update="${state.updateKey}"]`)
        );
      }
      if (!next && state.dialog?.isConnected) next = state.dialog;
      if (!next) {
        next = firstFocusable(document.getElementById("FacetFiltersForm"));
      }

      next?.focus({ preventScroll: true });
    }

    static updateURLHash(searchParams) {
      history.pushState(
        { searchParams },
        "",
        `${window.location.pathname}${searchParams && "?".concat(searchParams)}`
      );
    }

    static getSections() {
      const productGrid = document.getElementById("product-grid");
      if (!productGrid) return [];
      return [{ section: productGrid.dataset.id }];
    }

    createSearchParams(form) {
      const formData = new FormData(form);
      return new URLSearchParams(formData).toString();
    }

    onSubmitForm(searchParams, event) {
      FacetFiltersForm.renderPage(searchParams, event);
    }

    onSubmitHandler(event) {
      event.preventDefault();
      const sortFilterForms = document.querySelectorAll(
        "facet-filters-form form"
      );
      const isQuickFilter =
        this.facetForm?.id === "FacetFiltersFormProductType";
      // The filters form mirrors the quick filter; sorting alone does not, so the quick filter keeps its own state
      const mirrorsQuickFilter = Boolean(
        document
          .getElementById("FacetFiltersForm")
          ?.querySelector('[name="filter.p.product_type"]')
      );
      const forms = [];

      sortFilterForms.forEach((form) => {
        if (form.id === "FacetFiltersForm") {
          if (isQuickFilter) {
            // the quick filter owns its params: drop them from the main form, so an unchecked value goes too
            const quickParamNames = new Set(
              Array.from(this.facetForm.querySelectorAll("input[name]")).map(
                (input) => input.name
              )
            );
            const mainParams = new URLSearchParams(
              this.createSearchParams(form)
            );
            for (const key of quickParamNames) {
              mainParams.delete(key);
            }
            const paramStr = mainParams.toString();
            if (paramStr) forms.push(paramStr);
          } else {
            forms.push(this.createSearchParams(form));
          }
        }
        if (
          form.id === "FacetFiltersFormProductType" &&
          (isQuickFilter || !mirrorsQuickFilter)
        ) {
          forms.push(this.createSearchParams(form));
        }
      });

      this.onSubmitForm(forms.join("&"), event);
    }

    onActiveFilterClick(event) {
      event.preventDefault();

      const url =
        event.currentTarget.href.indexOf("?") == -1
          ? ""
          : event.currentTarget.href.slice(
              event.currentTarget.href.indexOf("?") + 1
            );
      FacetFiltersForm.renderPage(url);
    }
  }

  FacetFiltersForm.filterData = [];
  FacetFiltersForm.abortController = null;
  FacetFiltersForm.searchParamsInitial = window.location.search.slice(1);
  FacetFiltersForm.searchParamsPrev = window.location.search.slice(1);
  customElements.define("facet-filters-form", FacetFiltersForm);
  FacetFiltersForm.setListeners();

  class PriceRange extends HTMLElement {
    constructor() {
      super();
      this.querySelectorAll("input").forEach((element) =>
        element.addEventListener("change", this.onRangeChange.bind(this))
      );
      this.setMinAndMaxValues();
      this.controlSlider();
      this.controlInput();
    }

    onRangeChange(event) {
      this.adjustToValidValues(event.currentTarget);
      this.setMinAndMaxValues();
    }

    setMinAndMaxValues() {
      const inputs = this.querySelectorAll(".field__input");
      const minInput = inputs[0];
      const maxInput = inputs[1];
      if (maxInput.value) minInput.setAttribute("max", maxInput.value);
      if (minInput.value) maxInput.setAttribute("min", minInput.value);
      if (minInput.value === "") {
        maxInput.setAttribute("min", 0);
      }
      if (maxInput.value === "") {
        minInput.setAttribute("max", maxInput.getAttribute("max"));
      }
    }

    adjustToValidValues(input) {
      const value = Number(input.value);
      const min = Number(input.getAttribute("min"));
      const max = Number(input.getAttribute("max"));

      if (value < min) input.value = min;
      if (value > max) input.value = max;
    }

    fillSlider() {
      const inputRangeWrappers = document.querySelectorAll(
        ".facets__price .facets__range"
      );
      inputRangeWrappers.forEach((inputWrapper) => {
        const inputsRange = inputWrapper.querySelectorAll(".field__range");
        const inputRangeFrom = inputsRange[0];
        const inputRangeTo = inputsRange[1];

        const range = Number(inputRangeTo.max) - Number(inputRangeTo.min);
        const fromCurrent =
          Number(inputRangeFrom.value) - Number(inputRangeTo.min);
        const toCurrent = Number(inputRangeTo.value) - Number(inputRangeTo.min);
        const minRange = (fromCurrent / range) * 100;
        const maxRange = (toCurrent / range) * 100;

        inputWrapper.setAttribute(
          "style",
          `--range-min: ${minRange}%; --range-max: ${maxRange}%`
        );
      });
    }

    controlSlider() {
      const inputRangeWrappers = document.querySelectorAll(
        ".facets__price .facets__range"
      );
      const inputNumberWrappers = document.querySelectorAll(
        ".facets__price .facets__price-wrapper"
      );

      inputRangeWrappers.forEach((inputWrapper, index) => {
        const inputsRange = inputWrapper.querySelectorAll(".field__range");
        const inputRangeFrom = inputsRange[0];
        const inputRangeTo = inputsRange[1];
        const inputNumberFrom =
          inputNumberWrappers[index].querySelectorAll(".field__input")[0];
        const inputNumberTo =
          inputNumberWrappers[index].querySelectorAll(".field__input")[1];

        inputRangeFrom.oninput = () => {
          const from = Number(inputRangeFrom.value);
          const to = Number(inputRangeTo.value);
          if (from > to) {
            inputRangeFrom.value = to;
            inputNumberFrom.value = to;
          } else {
            inputNumberFrom.value = from;
          }

          this.fillSlider();
        };

        if (Number(inputRangeTo.value) <= 0) {
          inputRangeTo.style.zIndex = 2;
        } else {
          inputRangeTo.style.zIndex = 0;
        }

        inputRangeTo.oninput = () => {
          const from = Number(inputRangeFrom.value);
          const to = Number(inputRangeTo.value);
          if (from <= to) {
            inputRangeTo.value = to;
            inputNumberTo.value = to;
          } else {
            inputNumberTo.value = from;
            inputRangeTo.value = from;
          }

          if (Number(inputRangeTo.value) <= 0) {
            inputRangeTo.style.zIndex = 2;
          } else {
            inputRangeTo.style.zIndex = 0;
          }

          this.fillSlider();
        };
      });
    }

    controlInput() {
      const inputRangeWrappers = document.querySelectorAll(
        ".facets__price .facets__range"
      );
      const inputNumberWrappers = document.querySelectorAll(
        ".facets__price .facets__price-wrapper"
      );

      inputNumberWrappers.forEach((inputWrapper, index) => {
        const inputsNumber = inputWrapper.querySelectorAll(".field__input");
        const inputNumberFrom = inputsNumber[0];
        const inputNumberTo = inputsNumber[1];
        const inputRangeFrom =
          inputRangeWrappers[index].querySelectorAll(".field__range")[0];
        const inputRangeTo =
          inputRangeWrappers[index].querySelectorAll(".field__range")[1];

        inputNumberFrom.oninput = () => {
          const from = Number(inputNumberFrom.value);
          const to = Number(inputNumberTo.value);

          if (to && from > to) {
            inputRangeFrom.value = to;
          } else {
            inputRangeFrom.value = from;
          }

          this.fillSlider();
        };

        inputNumberTo.oninput = () => {
          const from = Number(inputNumberFrom.value);
          const to = Number(inputNumberTo.value);

          if (to >= from) {
            inputRangeTo.value = to;
          } else {
            inputRangeTo.value = from;
          }

          this.fillSlider();
        };

        inputNumberFrom.onblur = () => {
          if (inputNumberFrom.value === "") return;
          const from = Number(inputNumberFrom.value);
          const min = Number(inputNumberFrom.getAttribute("min"));
          const max = Number(inputNumberFrom.getAttribute("max"));

          if (from < min) {
            inputRangeFrom.value = min;
            inputNumberFrom.value = min;
          } else {
            inputRangeFrom.value = from;
          }

          this.fillSlider();
        };

        inputNumberTo.onblur = () => {
          if (inputNumberTo.value === "") return;
          const to = Number(inputNumberTo.value);
          const min = Number(inputNumberTo.getAttribute("min"));
          const max = Number(inputNumberTo.getAttribute("max"));

          if (to > max) {
            inputRangeTo.value = max;
            inputNumberTo.value = max;
          } else {
            inputRangeTo.value = to;
          }

          this.fillSlider();
        };
      });
    }
  }

  customElements.define("price-range", PriceRange);

  class FacetRemove extends HTMLElement {
    constructor() {
      super();
      const facetLink = this.querySelector("a");
      if (!facetLink) return;
      facetLink.setAttribute("role", "button");
      facetLink.addEventListener("click", this.closeFilter.bind(this));
      facetLink.addEventListener("keyup", (event) => {
        event.preventDefault();
        if (event.code?.toUpperCase() === "SPACE") this.closeFilter(event);
      });
    }

    closeFilter(event) {
      event.preventDefault();
      const form =
        this.closest("facet-filters-form") ||
        document.querySelector("facet-filters-form");
      form.onActiveFilterClick(event);
    }
  }

  customElements.define("facet-remove", FacetRemove);
})();
