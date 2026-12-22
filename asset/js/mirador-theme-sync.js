/**
 * Mirador Integration
 * Five jobs, all reached through the same handle:
 *
 *  1. Syncs the site's light/dark toggle with Mirador's built-in theme system.
 *  2. Makes "Maximize window" fill the page instead of the card.
 *  3. Fits Mirador's landmarks into the page's outline (see fitLandmarks).
 *  4. Opens the thumbnail strip on a record with several images.
 *  5. Prints the record's IIIF manifest and PDF under the viewer.
 *
 * The Mirador module stores viewer instances at window.miradors[id], keyed by
 * the id of their container element. Each instance exposes a Redux store —
 * dispatching UPDATE_CONFIG with { selectedTheme: 'light'|'dark' } switches
 * MUI's palette at runtime, and state.windows[id].maximized reports whether a
 * window has been maximized within its workspace. Jobs 4 and 5 read
 * state.manifests[manifestId] (`json` once fetched, `isFetching`, `error`),
 * the surface the module's own `?page=` / `?canvas=` opener waits on.
 */
(function () {
    'use strict';

    const ACTION_TYPE = 'mirador/UPDATE_CONFIG';
    const MINIMIZE_WINDOW = 'mirador/MINIMIZE_WINDOW';
    const MAXIMIZED_CLASS = 'is-maximized';
    const BODY_CLASS = 'mirador-maximized';
    const UPDATE_COMPANION_WINDOW = 'mirador/UPDATE_COMPANION_WINDOW';
    // From $md up. Below it the viewer is a 600px card on a phone, and the
    // strip would take 130px of it; the window menu still offers it there.
    const STRIP_MEDIA = '(min-width: 768px)';
    const COPIED_MS = 2000;

    // English fallbacks: layout.phtml prints the page's translations in a JSON
    // island, and the script stays correct on a page that has none.
    const STRINGS = {
        tools: 'Reuse these images',
        manifest: 'IIIF manifest',
        manifestHint: 'Open the IIIF manifest, or drag this link into another IIIF viewer',
        copy: 'Copy manifest link',
        copied: 'Copied',
        copyFailed: 'Copy failed',
        pdf: 'Download PDF'
    };

    /**
     * Run a callback for every initialized viewer instance.
     */
    function eachViewer(callback) {
        if (!window.miradors) return;
        for (const id of Object.keys(window.miradors)) {
            const viewer = window.miradors[id];
            if (viewer && viewer.store && typeof viewer.store.getState === 'function') {
                callback(id, viewer);
            }
        }
    }

    /**
     * Get the current site theme from the body attribute or system preference.
     */
    function getCurrentTheme() {
        const explicit = document.body.getAttribute('data-theme');
        if (explicit) return explicit;
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
            return 'dark';
        }
        return 'light';
    }

    /**
     * Dispatch a theme change to all Mirador viewer stores.
     */
    function syncMiradorTheme(theme) {
        eachViewer((id, viewer) => {
            viewer.store.dispatch({
                type: ACTION_TYPE,
                config: { selectedTheme: theme }
            });
        });
    }

    /**
     * Whether any window in this viewer's workspace is maximized.
     */
    function hasMaximizedWindow(viewer) {
        const windows = viewer.store.getState().windows;
        if (!windows) return false;
        return Object.keys(windows).some((id) => windows[id].maximized);
    }

    /**
     * Mirror each viewer's maximized state onto its container as a class, so
     * the stylesheet can lift the container itself to the viewport. Mirador
     * maximizes a window *within its workspace*, and the workspace is the
     * module's 600px card — without this the control appears not to work.
     */
    function syncMaximizedState() {
        let anyMaximized = false;

        eachViewer((id, viewer) => {
            const container = document.getElementById(id);
            if (!container) return;

            const maximized = hasMaximizedWindow(viewer);
            if (maximized) anyMaximized = true;

            // This runs on every store action — including a viewport update per
            // animation frame while panning — so do nothing unless it changed.
            if (container.classList.contains(MAXIMIZED_CLASS) === maximized) return;

            // The container leaves the flow, and letting the page collapse
            // behind the overlay clamps the scroll position on the way out.
            const block = container.closest('.block-mirador');
            if (maximized) {
                if (block) block.style.minHeight = container.offsetHeight + 'px';
                container.classList.add(MAXIMIZED_CLASS);
            } else {
                container.classList.remove(MAXIMIZED_CLASS);
                if (block) block.style.minHeight = '';
            }
        });

        document.body.classList.toggle(BODY_CLASS, anyMaximized);
    }

    /**
     * Restore every maximized window. Returns whether anything was restored.
     */
    function minimizeAllWindows() {
        let restored = false;

        eachViewer((id, viewer) => {
            const windows = viewer.store.getState().windows || {};
            for (const windowId of Object.keys(windows)) {
                if (!windows[windowId].maximized) continue;
                viewer.store.dispatch({ type: MINIMIZE_WINDOW, windowId: windowId });
                restored = true;
            }
        });

        return restored;
    }

    const maximizeWatched = new Set();

    /** Track each viewer's maximized state, from its first appearance on. */
    function watchMaximizedState() {
        eachViewer((id, viewer) => {
            if (maximizeWatched.has(id)) return;
            maximizeWatched.add(id);
            viewer.store.subscribe(syncMaximizedState);
        });
        syncMaximizedState();
    }

    /**
     * Give the full-page overlay the exit every overlay is expected to have.
     * MUI stops Escape from propagating out of an open dialog, so this only
     * fires when the viewer itself is on top.
     */
    function bindMaximizedEscape() {
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            if (!document.body.classList.contains(BODY_CLASS)) return;
            if (minimizeAllWindows()) event.preventDefault();
        });
    }

    /**
     * Mirador renders itself as a whole application: a <main class="mirador-
     * viewer" aria-label="Workspace"> and a visually hidden <h1> "Mirador
     * viewer". On an item page both sit inside the theme's own <main
     * id="content">, under the record's h1 — a nested second main landmark
     * and a second h1 (axe on every item with images). Demote them in place:
     * the main becomes a region (its "Workspace" name kept, so it is still a
     * landmark one can jump to) and the h1 a level-2 heading, below the
     * record title it belongs to.
     *
     * ARIA in HTML allows no role on <main>, so axe reports aria-allowed-role
     * (best practice) here instead. That is the chosen trade: browsers honour
     * the override (Chrome's tree shows one `main` and `region "Workspace"`),
     * and the element can't be retagged without breaking React. One
     * conformance note beats two main landmarks for screen-reader users.
     *
     * Mirador is React and may re-render or remount either element (the h1
     * remounts with the workspace), so a MutationObserver on the container
     * re-applies the attributes; each write is skipped when already in place,
     * so the observer settles instead of feeding itself.
     */
    function demote(element, attributes) {
        for (const name of Object.keys(attributes)) {
            if (element.getAttribute(name) !== attributes[name]) {
                element.setAttribute(name, attributes[name]);
            }
        }
    }

    function applyLandmarks(container) {
        container.querySelectorAll('main.mirador-viewer').forEach((main) => {
            demote(main, { role: 'region' });
        });
        container.querySelectorAll('.mirador-workspace-viewport > h1').forEach((heading) => {
            demote(heading, { role: 'heading', 'aria-level': '2' });
        });
    }

    function fitLandmarks() {
        eachViewer((id) => {
            const container = document.getElementById(id);
            if (!container || container.dataset.iwacLandmarks) return;
            container.dataset.iwacLandmarks = 'watched';
            applyLandmarks(container);
            new MutationObserver(() => applyLandmarks(container))
                .observe(container, { childList: true, subtree: true });
        });
    }

    function strings() {
        const island = document.getElementById('iwac-mirador-strings');
        try {
            return Object.assign({}, STRINGS, island ? JSON.parse(island.textContent) : null);
        } catch (error) {
            return STRINGS;
        }
    }

    /**
     * What a fetched manifest holds, in either Presentation version: its own
     * id, how many canvases, and its PDF when it names exactly one (a record
     * with several PDFs keeps them in Mirador's download menu, where each has
     * its label). Null for anything that is not a manifest, such as a
     * collection, whose `items` are manifests.
     */
    function describeManifest(json, fallbackId) {
        const type = json.type || json['@type'];
        if (type !== 'Manifest' && type !== 'sc:Manifest') return null;

        const sequence = Array.isArray(json.sequences) ? json.sequences[0] : null;
        const canvases = Array.isArray(json.items) ? json.items : (sequence && sequence.canvases) || [];

        const pdfs = [json.rendering, sequence && sequence.rendering]
            .reduce((all, entry) => all.concat(entry || []), [])
            .filter((entry) => entry && entry.format === 'application/pdf')
            .map((entry) => entry.id || entry['@id'])
            .filter((url) => typeof url === 'string' && /^https?:\/\//.test(url));

        const id = json.id || json['@id'];
        return {
            id: typeof id === 'string' && /^https?:\/\//.test(id) ? id : fallbackId,
            canvasCount: canvases.length,
            pdf: pdfs.length === 1 ? pdfs[0] : null
        };
    }

    /**
     * A record with several images opens with the thumbnail strip, so the
     * reader sees how many there are and can jump to any of them; the arrows
     * were the only way through an eight-page issue. A setting cannot say
     * this: `thumbnailNavigation.defaultPosition` would also put a strip of
     * one under every single photograph, and on every phone. Only a strip
     * that is still off is opened, so a position set in the module's
     * configuration is left as it is.
     */
    function openThumbnailStrip(viewer, state, windowId, manifest) {
        if (manifest.canvasCount < 2) return;
        if (!window.matchMedia || !window.matchMedia(STRIP_MEDIA).matches) return;
        const strip = (state.companionWindows || {})[state.windows[windowId].thumbnailNavigationId];
        if (!strip || strip.position !== 'off') return;
        viewer.store.dispatch({
            type: UPDATE_COMPANION_WINDOW,
            windowId: windowId,
            id: strip.id,
            payload: { position: 'far-bottom' }
        });
    }

    function toolItem(list, element, className, label) {
        const item = document.createElement('li');
        element.className = 'mirador-tools__action ' + className;
        const text = document.createElement('span');
        text.className = 'mirador-tools__label';
        text.textContent = label;
        element.appendChild(text);
        item.appendChild(element);
        list.appendChild(item);
        return text;
    }

    /**
     * The manifest was three clicks deep in Mirador's own menu (options,
     * Share, Copy) and the PDF two, with nothing on the page saying either
     * existed. This prints them under the viewer: the manifest as a link
     * carrying the IIIF mark (`?manifest=` is the IIIF drag-and-drop
     * convention, so the link can be dropped into another viewer), a button
     * that copies its address, and the PDF. It is a sibling of the module's
     * container, inside the module's block, so React never sees it.
     */
    function addTools(container, manifest) {
        const block = container.closest('.block-mirador');
        if (!block || !manifest.id || block.querySelector('.mirador-tools')) return;

        const text = strings();
        const list = document.createElement('ul');
        list.className = 'mirador-tools';
        list.setAttribute('aria-label', text.tools);

        const link = document.createElement('a');
        link.href = manifest.id + '?manifest=' + manifest.id;
        link.title = text.manifestHint;
        const mark = document.createElement('span');
        mark.className = 'mirador-tools__mark';
        mark.setAttribute('aria-hidden', 'true');
        link.appendChild(mark);
        toolItem(list, link, 'mirador-tools__action--manifest', text.manifest);

        const copy = document.createElement('button');
        copy.type = 'button';
        const copyLabel = toolItem(list, copy, 'mirador-tools__action--copy', text.copy);
        const status = document.createElement('span');
        status.className = 'mirador-tools__status';
        status.setAttribute('role', 'status');
        copy.parentNode.appendChild(status);

        let reset = null;
        copy.addEventListener('click', () => {
            const done = (copied) => {
                copy.classList.toggle('is-copied', copied);
                copyLabel.textContent = copied ? text.copied : text.copyFailed;
                status.textContent = copyLabel.textContent;
                window.clearTimeout(reset);
                reset = window.setTimeout(() => {
                    copy.classList.remove('is-copied');
                    copyLabel.textContent = text.copy;
                    status.textContent = '';
                }, COPIED_MS);
            };
            IWACUtils.copyText(manifest.id).then(() => done(true), () => done(false));
        });

        if (manifest.pdf) {
            const pdf = document.createElement('a');
            pdf.href = manifest.pdf;
            toolItem(list, pdf, 'mirador-tools__action--pdf', text.pdf);
        }

        block.appendChild(list);
    }

    /**
     * Jobs 4 and 5 wait for each window's manifest, which Mirador fetches
     * after the viewer exists. The store notifies on every action (a viewport
     * update per frame while panning), so each viewer is unsubscribed as soon
     * as all of its windows have been answered, loaded or failed.
     */
    function enhanceLoadedManifests() {
        eachViewer((id, viewer) => {
            const container = document.getElementById(id);
            if (!container || container.dataset.iwacManifests) return;
            container.dataset.iwacManifests = 'watched';

            const seen = new Set();
            let settled = false;
            let unsubscribe = null;

            function check() {
                if (settled) return;
                const state = viewer.store.getState();
                const windows = state.windows || {};
                const windowIds = Object.keys(windows);
                if (!windowIds.length) return;

                for (const windowId of windowIds) {
                    if (seen.has(windowId)) continue;
                    const win = windows[windowId];
                    const entry = (state.manifests || {})[win.manifestId];
                    if (!entry || entry.isFetching || (!entry.json && !entry.error)) continue;
                    // Marked before the dispatch below, which notifies this
                    // same subscriber again.
                    seen.add(windowId);
                    const manifest = entry.json ? describeManifest(entry.json, win.manifestId) : null;
                    if (!manifest) continue;
                    openThumbnailStrip(viewer, state, windowId, manifest);
                    // One window is one record. Several windows are a
                    // comparison, and no single manifest is "the" page's.
                    if (windowIds.length === 1) addTools(container, manifest);
                }

                if (seen.size >= windowIds.length) {
                    settled = true;
                    if (typeof unsubscribe === 'function') unsubscribe();
                }
            }

            unsubscribe = viewer.store.subscribe(check);
            check();
        });
    }

    /**
     * Run `callback` each time a viewer has initialized, until all of them
     * have. Mirador loads asynchronously via an ES module. Observe DOM changes
     * and keep a low-frequency fallback check until the stores are available.
     *
     * A page can carry several viewers (an exhibit page's embeds), and they
     * register one by one. Stopping at the first left every later one on the
     * wrong theme, without the full-page lift or the tools.
     */
    // Give up after this long. A viewer that has not registered by then is
    // not coming (a failed module load, a manifest error), and the check
    // used to run every 250ms — plus on every DOM mutation — for as long as
    // the page stayed open.
    const WAIT_LIMIT_MS = 30000;

    function waitForMirador(callback) {
        let interval = null;
        let observer = null;
        let timeout = null;

        function stop() {
            if (interval) window.clearInterval(interval);
            if (observer) observer.disconnect();
            if (timeout) window.clearTimeout(timeout);
            interval = null;
            observer = null;
            timeout = null;
        }

        const ready = new Set();

        function check() {
            const known = ready.size;
            // eachViewer skips an entry with no store: a raw config, whose
            // viewer is still to come.
            eachViewer((id) => ready.add(id));
            if (ready.size === known) return;
            callback();
            const expected = [...document.querySelectorAll('.mirador.viewer[id]')].map((el) => el.id)
                .concat(Object.keys(window.miradors));
            if (expected.every((id) => ready.has(id))) stop();
        }

        interval = window.setInterval(check, 250);
        timeout = window.setTimeout(stop, WAIT_LIMIT_MS);
        observer = new MutationObserver(check);
        observer.observe(document.documentElement, { childList: true, subtree: true });
        window.addEventListener('pagehide', stop, { once: true });
        check();
    }

    /**
     * Observe data-theme attribute changes on <body> to sync Mirador.
     */
    function observeThemeChanges() {
        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (mutation.attributeName === 'data-theme') {
                    syncMiradorTheme(getCurrentTheme());
                    break;
                }
            }
        });
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
    }

    /**
     * Initialize: sync theme once Mirador is ready, then watch for changes.
     * Bail immediately on pages without a Mirador mount point. layout.phtml
     * enqueues this script only where the content mentions "mirador", which
     * can still be a page with no viewer, and polling 50 timers for a viewer
     * that isn't there is pure waste.
     */
    function init() {
        const hasMount = window.miradors
            || document.querySelector('[id^="mirador"], .mirador-viewer, [data-mirador]');
        if (!hasMount) {
            return;
        }
        observeThemeChanges();
        bindMaximizedEscape();
        waitForMirador(() => {
            syncMiradorTheme(getCurrentTheme());
            watchMaximizedState();
            fitLandmarks();
            enhanceLoadedManifests();
        });
    }

    IWACUtils.onReady(init);
})();
