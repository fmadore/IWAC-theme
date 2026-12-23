/**
 * Linked Resources - AJAX-swapped search, sort, facet filtering and
 * pagination.
 *
 * A root element is any `.linked-resources` container (the linked-resources
 * page block on item pages, the item-set ledger on item-set pages — both can
 * coexist, so roots are identified by their unique `id`). Facet chips,
 * pagination nav links, and the pager form all target the current URL with
 * query params; instead of letting the browser do a full reload (which
 * scroll-jumps to the top then back to the fragment), we fetch the new HTML,
 * parse out the replacement root by id, and swap its inner HTML in place.
 * history.pushState keeps the URL bookmarkable.
 *
 * The search and the sort run on the server, over every resource the root
 * lists rather than the rows on screen: each root's `.linked-resources__query`
 * is a plain GET form (it works without this script), which is submitted as
 * the reader types or picks an order, and the answer swaps in like a page.
 *
 * Each root keeps its state in its own query parameters, named in its
 * data-query-params (the block: lr_page, resource_property, lr_q and
 * lr_sort; the item-set ledger: page, its sort and its title row), so one
 * URL renders both roots where they stand. A control's
 * href was rendered with the query as it stood then, so once the other root
 * has swapped it carries that root's old state — followed as-is, it would
 * put the other root back on reload or Back. composeUrl() takes the swapping
 * root's parameters from the control and every other root's from the
 * current address.
 *
 * Status strings arrive as data attributes on the root
 * (data-no-results-text / data-results-found-text / data-page-results-text,
 * with the result count on data-total), never as globals.
 */
(function () {
    'use strict';

    const ROOT_SELECTOR = '.linked-resources';

    // A one-letter title search matches nearly everything and costs a whole
    // query; the search starts at two (or when the field is emptied).
    const MIN_SEARCH = 2;

    // Cache of in-flight and completed prefetch promises keyed by URL, so
    // hovering a pagination link and then clicking it reuses the warmed request.
    const prefetchCache = new Map();
    const requestGenerations = new Map();
    const activeRequests = new Map();
    const currentUrls = new Map();
    // Per root: whether its last history entry was a search ('query') or a
    // page / relation change ('navigation').
    const lastSwapKinds = new Map();

    function linkedResourceHistory() {
        const value = history.state && history.state.linkedResources;
        return value && typeof value === 'object' && !Array.isArray(value)
            ? value
            : {};
    }

    // A reader who asked the browser to save data gets no speculative
    // requests: hovering a pager arrow is not yet asking for its page, and on
    // a metered connection the response is theirs to pay for.
    function saveData() {
        const connection = navigator.connection;
        return Boolean(connection && connection.saveData);
    }

    // A stalled response must not hold a root busy for good: neither request
    // has a deadline of its own, and a swap waiting on a warmed prefetch is
    // not reached by the abort of a superseding click. Past this, the prefetch
    // is dropped (the swap fetches afresh) and the swap falls back to a full
    // page load, as it does on any other failure.
    const REQUEST_TIMEOUT = 15000;

    function namedError(name, message) {
        try {
            return new DOMException(message, name);
        } catch (e) {
            const error = new Error(message);
            error.name = name;
            return error;
        }
    }

    const timeoutError = () => namedError('TimeoutError', 'Request timed out');

    /** Abort `controller` with a TimeoutError after REQUEST_TIMEOUT; returns the canceller. */
    function deadline(controller) {
        const timer = window.setTimeout(() => controller.abort(timeoutError()), REQUEST_TIMEOUT);
        return () => window.clearTimeout(timer);
    }

    /**
     * `promise`, rejected as soon as `signal` aborts. A browser without
     * `signal.reason` reports every abort as superseded (AbortError).
     */
    function untilAborted(promise, signal) {
        const reason = () => signal.reason || namedError('AbortError', 'Request aborted');
        if (signal.aborted) return Promise.reject(reason());
        return new Promise((resolve, reject) => {
            const onAbort = () => reject(reason());
            signal.addEventListener('abort', onAbort, { once: true });
            promise.then(
                (value) => { signal.removeEventListener('abort', onAbort); resolve(value); },
                (error) => { signal.removeEventListener('abort', onAbort); reject(error); }
            );
        });
    }

    /** The query parameters a root keeps its state in. */
    function rootParams(root) {
        return (root.dataset.queryParams || '').split(/\s+/).filter(Boolean);
    }

    /**
     * The URL a swap of `root` to `href` loads and records: `href`, with
     * every other root's parameters as the current address has them. A
     * parameter that already agrees is left alone, so the common case —
     * nothing else has moved — returns `href` as it was (only resolved),
     * and a warmed prefetch of it is found again.
     */
    function composeUrl(root, href) {
        const target = new URL(href, window.location.href);
        const current = new URLSearchParams(window.location.search);
        document.querySelectorAll(ROOT_SELECTOR).forEach((other) => {
            if (other === root) return;
            rootParams(other).forEach((name) => {
                const want = current.getAll(name);
                const have = target.searchParams.getAll(name);
                if (want.length === have.length && want.every((value, i) => value === have[i])) return;
                target.searchParams.delete(name);
                want.forEach((value) => target.searchParams.append(name, value));
            });
        });
        return target.href;
    }

    function prefetch(url) {
        if (!url || prefetchCache.has(url) || saveData()) return;
        // Bound the cache. Pagination only warms a handful of URLs, but cap it so
        // a long browsing session can't retain unbounded response bodies (Map
        // keeps insertion order, so the first key is the oldest).
        if (prefetchCache.size >= 8) {
            prefetchCache.delete(prefetchCache.keys().next().value);
        }
        const controller = new AbortController();
        const cancelDeadline = deadline(controller);
        const promise = untilAborted(fetch(url, {
            credentials: 'same-origin',
            headers: { 'X-Requested-With': 'fetch' },
            signal: controller.signal,
        })
            .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`)))), controller.signal)
            .catch(() => {
                prefetchCache.delete(url);
                return null;
            })
            .finally(cancelDeadline);
        prefetchCache.set(url, promise);
    }

    function bindRoot(root) {
        const form = root.querySelector('form.linked-resources__query');
        if (form) {
            bindQueryForm(root, form);
        }

        // AJAX: facet chips.
        root.querySelectorAll('.linked-resources__facet').forEach((a) => {
            a.addEventListener('click', handleAjaxLink);
        });

        // AJAX: the pager's links. Reaching for one (pointer over it, the start
        // of a touch, keyboard focus) warms its page, so the click reuses a
        // response already on its way. Nothing is fetched before that: warming
        // the next page on every visit cost the server one extra page render
        // per record view, for the few readers who turn the page.
        root.querySelectorAll('.linked-footer a.pagination-nav').forEach((a) => {
            a.addEventListener('click', handleAjaxLink);
            const warm = () => prefetch(composeUrl(root, a.href));
            a.addEventListener('pointerenter', warm);
            a.addEventListener('focus', warm);
        });

        // AJAX: the "go to page N" pager form.
        const pagerForm = root.querySelector('.linked-footer form.pager');
        if (pagerForm) {
            pagerForm.addEventListener('submit', handlePagerSubmit);
        }
    }

    /**
     * The search form: submitted on a pause in typing, on a new order, on
     * Enter, and emptied by Escape. The Apply button is only for readers
     * without this script — a select cannot submit itself.
     */
    function bindQueryForm(root, form) {
        const input = form.querySelector('.linked-resources__search-input');
        const sortSelect = form.querySelector('.linked-resources__sort-select');
        const apply = form.querySelector('.linked-resources__apply');
        if (apply) apply.hidden = true;

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            submitQuery(form);
        });

        if (input) {
            // What the form last asked the server for, so a pause that leaves
            // the search as it was (a typed-then-erased letter) asks nothing.
            form.dataset.submitted = input.value.trim();
            const handleInput = IWACUtils.debounce(() => {
                // A facet or page swap inside the pause replaced this form.
                // Its detached tree still answers closest() with the live
                // id, so a stale search would abort the reader's newer swap.
                if (!form.isConnected) return;
                const value = input.value.trim();
                if (value === form.dataset.submitted) return;
                if (value !== '' && value.length < MIN_SEARCH) return;
                submitQuery(form);
            }, 300);
            input.addEventListener('input', handleInput);
            const emptySearch = () => {
                input.value = '';
                submitQuery(form);
            };
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && input.value !== '') {
                    e.preventDefault();
                    emptySearch();
                }
            });
            // The same for a reader without an Escape key. The stylesheet
            // shows the button only while the field holds text; focus goes to
            // the field first, because the button disappears with the text.
            const clear = form.querySelector('.linked-resources__clear');
            if (clear) {
                clear.hidden = false;
                clear.addEventListener('click', () => {
                    input.focus();
                    emptySearch();
                });
            }
        }

        if (sortSelect) {
            sortSelect.addEventListener('change', () => submitQuery(form));
        }
    }

    /**
     * The URL the form would submit to: its fields, empty ones left out —
     * and with them the hidden fields that only qualify an empty one
     * (data-requires names it: the ledger's "title contains" row is three
     * hidden fields around its text, meaningless without it).
     */
    function formUrl(form) {
        const target = new URL(form.getAttribute('action') || window.location.href, window.location.href);
        const params = new URLSearchParams();
        const filled = (name) => [...form.elements].some((el) => el.name === name && el.value.trim() !== '');
        for (const el of form.elements) {
            if (!el.name || el.disabled || el.type === 'submit') continue;
            const text = el.value.trim();
            if (text === '') continue;
            if (el.dataset.requires && !filled(el.dataset.requires)) continue;
            params.append(el.name, text);
        }
        target.search = params.toString();
        return target.href;
    }

    function submitQuery(form) {
        const root = form.isConnected ? form.closest(ROOT_SELECTOR) : null;
        if (!root) return;
        const input = form.querySelector('.linked-resources__search-input');
        form.dataset.submitted = input ? input.value.trim() : '';
        swapContent(root.id, composeUrl(root, formUrl(form)), { query: true });
    }

    // ---- AJAX swap ----------------------------------------------------------

    function handleAjaxLink(e) {
        // Respect modifier keys so ctrl/cmd/shift-click still open new tabs.
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) {
            return;
        }
        const link = e.currentTarget;
        if (!link.href || link.classList.contains('disabled')) {
            return;
        }
        const root = link.closest(ROOT_SELECTOR);
        if (!root) return;
        e.preventDefault();
        swapContent(root.id, composeUrl(root, link.href));
    }

    function handlePagerSubmit(e) {
        e.preventDefault();
        const form = e.currentTarget;
        const root = form.closest(ROOT_SELECTOR);
        if (!root) return;
        const data = new FormData(form);
        const params = new URLSearchParams();
        for (const [key, value] of data.entries()) {
            if (value !== '') {
                // append, not set: a repeated name (a multi-value filter)
                // keeps every value.
                params.append(key, String(value));
            }
        }
        const fragment = root.dataset.fragment ? `#${root.dataset.fragment}` : '';
        const url = `${window.location.pathname}?${params.toString()}${fragment}`;
        swapContent(root.id, composeUrl(root, url));
    }

    /**
     * Where focus goes after a swap for a control that has no id: a facet
     * chip lands on the chip now active (the one activated), a pager arrow on
     * the same arrow — or, when that came back disabled (no link), the other.
     * Selectors in order of preference; null for anything else.
     */
    function equivalentControls(active) {
        if (!active.matches) return null;
        if (active.matches('.linked-resources__facet')) {
            return ['.linked-resources__facet.is-active', '.linked-resources__facet'];
        }
        if (active.matches('a.pagination-nav.next')) return ['a.pagination-nav.next', 'a.pagination-nav.previous'];
        if (active.matches('a.pagination-nav.previous')) return ['a.pagination-nav.previous', 'a.pagination-nav.next'];
        // The ends turn themselves off by being used.
        if (active.matches('a.pagination-nav.first')) return ['a.pagination-nav.next'];
        if (active.matches('a.pagination-nav.last')) return ['a.pagination-nav.previous'];
        return null;
    }

    /**
     * A full page load of `url`. After Back or Forward the address already IS
     * `url`, and assigning the same address — with its #fragment — only
     * scrolls: the page kept the other entry's rows under this one's URL.
     */
    function loadPage(url) {
        const here = window.location.href.split('#')[0];
        if (new URL(url, window.location.href).href.split('#')[0] === here) {
            window.location.reload();
        } else {
            window.location.assign(url);
        }
    }

    async function swapContent(rootId, url, options) {
        const root = document.getElementById(rootId);
        if (!root) return;
        // Only this page's own listings are fetched and pushed into history;
        // anything else is an ordinary navigation (pushState would throw).
        if (new URL(url, window.location.href).origin !== window.location.origin) {
            window.location.assign(url);
            return;
        }
        const skipHistory = options && options.skipHistory;
        const fromQuery = Boolean(options && options.query);

        const generation = (requestGenerations.get(rootId) || 0) + 1;
        requestGenerations.set(rootId, generation);
        const previousRequest = activeRequests.get(rootId);
        if (previousRequest) previousRequest.abort();
        const controller = new AbortController();
        activeRequests.set(rootId, controller);
        const cancelDeadline = deadline(controller);

        root.setAttribute('aria-busy', 'true');

        try {
            // Reuse a warmed prefetch if one is in flight or already resolved.
            let html;
            if (prefetchCache.has(url)) {
                html = await untilAborted(prefetchCache.get(url), controller.signal);
                prefetchCache.delete(url);
            }
            if (!html) {
                html = await untilAborted(fetch(url, {
                    credentials: 'same-origin',
                    headers: { 'X-Requested-With': 'fetch' },
                    signal: controller.signal,
                }).then((response) => {
                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}`);
                    }
                    return response.text();
                }), controller.signal);
            }
            if (generation !== requestGenerations.get(rootId)) return;
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const newRoot = doc.getElementById(rootId);
            if (!newRoot) {
                throw new Error(`Response did not contain #${rootId}`);
            }

            const current = document.getElementById(rootId);
            if (!current) return;
            // Focus outlives the swap. A reader in the search field may have
            // typed on while the request was out, and the response's field
            // holds what was asked, not what is there now: keep their text
            // and caret, and ask again if it moved on. A reader on the sort
            // select stays on it.
            const active = document.activeElement;
            // Only a swap of the root the reader is in may move focus: a
            // debounced search answering after they tabbed on, or a Back /
            // Forward swap, leaves focus where it is.
            const hadFocus = Boolean(active && current.contains(active));
            const activeId = hadFocus && active !== current && active.id ? active.id : null;
            const focusKey = hadFocus && !activeId ? equivalentControls(active) : null;
            const liveInput = active && active.classList && active.classList.contains('linked-resources__search-input')
                ? active
                : null;
            // The address this swap records: this root's parameters from the
            // request, every other root's from the address as it is NOW. The
            // request URL was composed when it was sent; if the other root
            // committed a swap in the meantime, recording that URL as-is
            // would drop the other root's state from the bookmark.
            const committedUrl = composeUrl(current, url);
            const replacement = document.importNode(newRoot, true);
            current.replaceWith(replacement);
            // A Back/Forward swap records nothing: the entry already holds
            // `url`, and handlePopState compares against it.
            currentUrls.set(rootId, skipHistory ? url : committedUrl);
            if (!skipHistory) {
                const linkedResources = Object.assign(
                    {},
                    linkedResourceHistory(),
                    { [rootId]: committedUrl }
                );
                const state = Object.assign({}, history.state, { linkedResources });
                // One entry per search, not one per pause in typing: a
                // search or sort that follows another replaces it, so Back
                // leaves the search rather than unpicking it letter by letter.
                if (fromQuery && lastSwapKinds.get(rootId) === 'query') {
                    history.replaceState(state, '', committedUrl);
                } else {
                    history.pushState(state, '', committedUrl);
                }
                lastSwapKinds.set(rootId, fromQuery ? 'query' : 'navigation');
            }
            bindRoot(replacement);

            // getElementById, not a `[id="…"]` selector: an id holding a quote
            // or a backslash made querySelector throw after the swap and
            // sent the reader on a full page load.
            const byId = activeId ? document.getElementById(activeId) : null;
            let refocus = byId && replacement.contains(byId) ? byId : null;
            if (!refocus && focusKey) {
                refocus = focusKey.map((selector) => replacement.querySelector(selector)).find(Boolean) || null;
            }
            if (refocus) {
                if (liveInput && refocus.classList.contains('linked-resources__search-input')) {
                    const { selectionStart, selectionEnd } = liveInput;
                    refocus.value = liveInput.value;
                    refocus.focus({ preventScroll: true });
                    try {
                        refocus.setSelectionRange(selectionStart, selectionEnd);
                    } catch {
                        // Where an input type has no selection, the caret
                        // simply lands at the end.
                    }
                    if (refocus.form && refocus.value.trim() !== refocus.form.dataset.submitted) {
                        refocus.dispatchEvent(new Event('input'));
                    }
                } else {
                    refocus.focus({ preventScroll: true });
                }
            } else if (hadFocus) {
                // The clicked control was destroyed by the swap — put
                // keyboard focus back on the region so tabbing resumes in
                // place.
                replacement.setAttribute('tabindex', '-1');
                replacement.focus({ preventScroll: true });
            }

            // Let the live region announce the update: the search's result
            // count after a search or a new order, the rows on screen after
            // a page or a relation.
            const statusRegion = replacement.querySelector('.linked-resources__status');
            const rowCount = replacement.querySelectorAll('.linked-resources-table tbody tr').length;
            if (statusRegion) {
                const total = Number(replacement.dataset.total);
                if (fromQuery && rowCount === 0) {
                    statusRegion.textContent = replacement.dataset.noResultsText || 'No resources found';
                } else if (fromQuery) {
                    statusRegion.textContent = (replacement.dataset.resultsFoundText || '{count} resources found')
                        .replace('{count}', Number.isFinite(total) ? total : rowCount);
                } else {
                    statusRegion.textContent = (replacement.dataset.pageResultsText || '{count} resources on this page')
                        .replace('{count}', rowCount);
                }
            }
        } catch (err) {
            if (err.name === 'AbortError' || generation !== requestGenerations.get(rootId)) {
                return;
            }
            console.warn('[linked-resources] AJAX swap failed, falling back to full reload', err);
            loadPage(url);
        } finally {
            cancelDeadline();
            if (generation === requestGenerations.get(rootId)) {
                const currentRoot = document.getElementById(rootId);
                if (currentRoot) currentRoot.removeAttribute('aria-busy');
                activeRequests.delete(rootId);
            }
        }
    }

    /** Whether two addresses hold the same state for `root`. */
    function sameState(root, a, b) {
        const [one, other] = [a, b].map((url) => new URL(url, window.location.href).searchParams);
        return rootParams(root).every((name) => one.getAll(name).join('\n') === other.getAll(name).join('\n'));
    }

    function handlePopState(event) {
        lastSwapKinds.clear();
        const recorded = event.state && event.state.linkedResources;
        if (recorded) {
            Object.entries(recorded).forEach(([rootId, url]) => {
                if (document.getElementById(rootId) && currentUrls.get(rootId) !== url) {
                    swapContent(rootId, url, { skipHistory: true });
                }
            });
            return;
        }
        // An entry the browser made itself (the skip link, any same-page
        // link) carries no state: its address says what each root showed.
        // Ignored, Back to one changed the address and left the rows.
        // The jump itself lands here too, and moves no root.
        const url = window.location.href;
        document.querySelectorAll(ROOT_SELECTOR).forEach((root) => {
            if (currentUrls.has(root.id) && !sameState(root, currentUrls.get(root.id), url)) {
                swapContent(root.id, url, { skipHistory: true });
            }
        });
    }

    IWACUtils.onReady(() => {
        const roots = document.querySelectorAll(ROOT_SELECTOR);
        if (!roots.length) return;
        const initialUrls = {};
        roots.forEach((root) => {
            bindRoot(root);
            initialUrls[root.id] = window.location.href;
            currentUrls.set(root.id, window.location.href);
        });
        // Mark every root's entry-point so Back from the first AJAX-created
        // entry restores each independently instead of leaving stale DOM.
        history.replaceState(
            Object.assign({}, history.state, {
                linkedResources: initialUrls,
            }),
            '',
            window.location.href
        );
        window.addEventListener('popstate', handlePopState);
    });
})();
