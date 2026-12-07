// Blog tag tabs: a tab swaps the posts (and the tabs) for the tag page without a reload, keeps
// the browser history in step and gives keyboard focus back to the same tab after the swap.
class BlogTagFilter extends HTMLElement {
  constructor() {
    super();

    this.selectorPostsContainer = ".main-blog__posts";
    this.selectorFeaturedContainer = ".main-blog__featured";
    this.selectorTagsContainer = ".blog-tag-filter__items";
    this.selectorBreadcrumbs = "#breadcrumbs";

    this.cachedData = {};
    this.currentUrl = window.location.pathname + window.location.search;

    this.onClick = this.onClick.bind(this);
    this.onPopState = this.onPopState.bind(this);
  }

  connectedCallback() {
    this.addEventListener("click", this.onClick);
    window.addEventListener("popstate", this.onPopState);
  }

  disconnectedCallback() {
    this.removeEventListener("click", this.onClick);
    window.removeEventListener("popstate", this.onPopState);
  }

  onClick(event) {
    const link = event.target.closest(".js-filter-link");
    if (!link || !this.contains(link)) return;
    // a modified click opens the tag page in a new tab as a plain link would
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    this.renderPage(link.getAttribute("href"), link.dataset.tagHandle, true);
  }

  onPopState() {
    const url = window.location.pathname + window.location.search;
    // a hash change fires popstate too, without a new page to render
    if (url === this.currentUrl) return;
    this.renderPage(url, null, false);
  }

  renderPage(url, focusHandle, updateHistory) {
    if (!url) return;
    this.requestedUrl = url;
    const hadFocus = this.contains(document.activeElement);

    const apply = (html) => {
      const parsed = new DOMParser().parseFromString(html, "text/html");
      this.renderBreadcrumbs(parsed);
      this.renderFilters(parsed);
      this.renderFeaturedPost(parsed);
      this.renderBlogContainer(parsed);
      this.updateArticlesCount(parsed);
      this.currentUrl = url;
      if (updateHistory) window.history.pushState({}, "", url);
      if (hadFocus && focusHandle) this.restoreFocus(focusHandle);
    };

    const postsContainer = document.querySelector(this.selectorPostsContainer);

    if (this.cachedData[url]) {
      postsContainer?.classList.remove("loading");
      apply(this.cachedData[url]);
      return;
    }

    postsContainer?.classList.add("loading");

    fetch(url)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP error. Status: ${response.status}`);
        }
        return response.text();
      })
      .then((html) => {
        this.cachedData[url] = html;
        // a later tab click or Back/Forward has already taken over
        if (url !== this.requestedUrl) return;
        apply(html);
      })
      .catch((error) => {
        console.error("Error loading blog posts:", error);
      })
      .finally(() => {
        if (url !== this.requestedUrl) return;
        document
          .querySelector(this.selectorPostsContainer)
          ?.classList.remove("loading");
      });
  }

  restoreFocus(handle) {
    const escaped = window.CSS?.escape ? CSS.escape(handle) : handle;
    this.querySelector(`[data-tag-handle="${escaped}"]`)?.focus();
  }

  renderBreadcrumbs(parsed) {
    const breadcrumbs = document.querySelector(this.selectorBreadcrumbs);
    const source = parsed.querySelector(this.selectorBreadcrumbs);
    if (!breadcrumbs || !source) return;
    breadcrumbs.innerHTML = source.innerHTML;
  }

  renderFilters(parsed) {
    const tagsContainer = this.querySelector(this.selectorTagsContainer);
    const source = parsed.querySelector(this.selectorTagsContainer);
    if (!tagsContainer || !source) return;
    tagsContainer.innerHTML = source.innerHTML;
  }

  updateArticlesCount(parsed) {
    const container = document.getElementById("ArticleCount");
    if (!container) return;
    container.innerHTML =
      parsed.getElementById("ArticleCount")?.innerHTML || "";
    container.classList.remove("loading");
  }

  // The featured post shows on the All tab only, so it is swapped with the grid (empty on a tag page)
  renderFeaturedPost(parsed) {
    const featured = document.querySelector(this.selectorFeaturedContainer);
    const source = parsed.querySelector(this.selectorFeaturedContainer);
    if (!featured || !source) return;
    featured.innerHTML = source.innerHTML;
  }

  renderBlogContainer(parsed) {
    const postsContainer = document.querySelector(this.selectorPostsContainer);
    const source = parsed.querySelector(this.selectorPostsContainer);
    if (!postsContainer || !source) return;
    postsContainer.innerHTML = source.innerHTML;

    if (
      typeof initLoadMore === "function" &&
      (document.querySelector(".js-load-more") ||
        document.querySelector(".js-infinite-scroll"))
    ) {
      initLoadMore();
    }
  }
}

if (!customElements.get("blog-tag-filter")) {
  customElements.define("blog-tag-filter", BlogTagFilter);
}
