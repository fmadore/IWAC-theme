'use strict';

// mirador-theme-sync.js carries two behaviours AGENTS.md calls load-bearing and
// easy to drop: the dark-mode sync into Mirador's store, and the full-page lift
// for "Maximize window" (is-maximized on the container, a min-height
// placeholder on the block, the body class, and Escape to restore). Mirador
// itself is not loaded here — the script only ever talks to it through
// `window.miradors[id].store`, so a Redux-shaped fake is the real interface.
//
// The page is the rendered item page (test-support/fixtures.js). Its viewer
// block is the one piece no theme template renders: the Mirador module prints
// it, so the fixture carries a copy of the live markup (miradorBlock() in
// test/php/render-fixtures.php). What sits inside it — Mirador's <main> and
// <h1> — is React's, mounted at runtime, and is mounted here the same way.

const test = require('node:test');
const assert = require('node:assert/strict');
const { flush, runAsset } = require('../test-support/dom');
const { fixtureDom } = require('../test-support/fixtures');

function fakeStore(windows, extra = {}) {
    const listeners = [];
    const dispatched = [];
    const state = { windows, ...extra };
    return {
        dispatched,
        getState: () => state,
        subscribe(listener) {
            listeners.push(listener);
            return () => {
                const index = listeners.indexOf(listener);
                if (index >= 0) listeners.splice(index, 1);
            };
        },
        listeners,
        state,
        dispatch(action) {
            dispatched.push(action);
            if (action.type === 'mirador/MINIMIZE_WINDOW') {
                state.windows[action.windowId].maximized = false;
                listeners.forEach((listener) => listener());
            }
        },
        notify() {
            listeners.forEach((listener) => listener());
        },
    };
}

/** Objects made inside jsdom carry its realm's prototypes; compare them as data. */
const plain = (value) => JSON.parse(JSON.stringify(value));

/** The item page, its body themed as layout.phtml's inline script leaves it. */
function itemPage(theme = 'light') {
    const dom = fixtureDom('item.en');
    dom.window.document.body.setAttribute('data-theme', theme);
    return dom;
}

function mount({ theme = 'light', windows = { w1: { maximized: false } } } = {}) {
    const dom = itemPage(theme);
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    const store = fakeStore(windows);
    dom.window.miradors = { 'mirador-1': { store } };
    // jsdom is still `loading` here, so the real onReady would defer init to
    // DOMContentLoaded; run it now, as the plate-viewer tests do.
    dom.window.IWACUtils = { onReady: (callback) => callback() };
    runAsset(dom, 'mirador-theme-sync.js');
    return { dom, store, doc: dom.window.document };
}

test('the site theme reaches Mirador on load and on every toggle', async () => {
    const { store, doc } = mount({ theme: 'dark' });
    // Actions are built inside the jsdom realm, so compare their shape, not
    // their prototypes.
    assert.deepEqual(plain(store.dispatched[0]), { type: 'mirador/UPDATE_CONFIG', config: { selectedTheme: 'dark' } });

    doc.body.setAttribute('data-theme', 'light');
    await flush();
    const last = store.dispatched[store.dispatched.length - 1];
    assert.deepEqual(plain(last), { type: 'mirador/UPDATE_CONFIG', config: { selectedTheme: 'light' } });
});

test('a second viewer that starts later gets the theme and the full-page lift too (regression: the wait ended at the first)', () => {
    const dom = itemPage('dark');
    const doc = dom.window.document;
    const second = doc.createElement('div');
    second.id = 'mirador-2';
    second.className = 'mirador viewer';
    doc.querySelector('.block-mirador').after(second);
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.IWACUtils = { onReady: (callback) => callback() };
    let check = null;
    dom.window.setInterval = (callback) => { check = callback; return 1; };
    let stopped = false;
    dom.window.clearInterval = () => { stopped = true; };
    const first = fakeStore({ w1: { maximized: false } });
    dom.window.miradors = { 'mirador-1': { store: first } };
    runAsset(dom, 'mirador-theme-sync.js');
    assert.equal(first.dispatched.length, 1);
    assert.equal(stopped, false, 'one viewer on the page is still to come');

    // Registered, then initialized.
    const windows = { w1: { maximized: false } };
    dom.window.miradors['mirador-2'] = { id: 'mirador-2' };
    check();
    assert.equal(stopped, false);
    const late = fakeStore(windows);
    dom.window.miradors['mirador-2'] = { store: late };
    check();
    assert.deepEqual(plain(late.dispatched[0]), { type: 'mirador/UPDATE_CONFIG', config: { selectedTheme: 'dark' } });
    windows.w1.maximized = true;
    late.notify();
    assert.ok(second.classList.contains('is-maximized'));
    assert.equal(stopped, true, 'every viewer has started: nothing left to poll for');
    dom.window.close();
});

test('maximizing a window lifts the container and holds the page open behind it', () => {
    const windows = { w1: { maximized: false } };
    const { store, doc } = mount({ windows });
    const container = doc.getElementById('mirador-1');
    const block = doc.querySelector('.block-mirador');

    windows.w1.maximized = true;
    store.notify();
    assert.ok(container.classList.contains('is-maximized'));
    assert.ok(doc.body.classList.contains('mirador-maximized'));
    assert.match(block.style.minHeight, /px$/, 'the block keeps a placeholder height while the viewer is fixed');

    windows.w1.maximized = false;
    store.notify();
    assert.ok(!container.classList.contains('is-maximized'));
    assert.ok(!doc.body.classList.contains('mirador-maximized'));
    assert.equal(block.style.minHeight, '');
});

test('Escape restores a maximized window, and only while one is maximized', () => {
    const windows = { w1: { maximized: true } };
    const { dom, store, doc } = mount({ windows });
    assert.ok(doc.body.classList.contains('mirador-maximized'));

    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    assert.ok(store.dispatched.some((a) => a.type === 'mirador/MINIMIZE_WINDOW' && a.windowId === 'w1'));
    assert.ok(!doc.body.classList.contains('mirador-maximized'));

    const before = store.dispatched.length;
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    assert.equal(store.dispatched.length, before, 'a second Escape has nothing to restore');
});

test("Mirador's main and h1 are demoted to a region and an h2, and stay so across re-renders", async () => {
    const dom = itemPage();
    // What Mirador mounts into the module's container.
    dom.window.document.getElementById('mirador-1').innerHTML = `
        <main class="mirador-viewer" aria-label="Workspace">
            <div class="mirador-workspace-viewport"><h1 style="position:absolute">Mirador viewer</h1><div class="window"></div></div>
        </main>`;
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.miradors = { 'mirador-1': { store: fakeStore({ w1: { maximized: false } }) } };
    dom.window.IWACUtils = { onReady: (callback) => callback() };
    runAsset(dom, 'mirador-theme-sync.js');
    const doc = dom.window.document;

    const viewerMain = doc.querySelector('main.mirador-viewer');
    assert.equal(viewerMain.getAttribute('role'), 'region');
    assert.equal(viewerMain.getAttribute('aria-label'), 'Workspace', 'the region keeps its name');
    const heading = doc.querySelector('.mirador-workspace-viewport > h1');
    assert.equal(heading.getAttribute('role'), 'heading');
    assert.equal(heading.getAttribute('aria-level'), '2');
    // The page's own h1 — the record's headline — is untouched.
    assert.equal(doc.querySelector('#content > h1').textContent.trim(), 'La Tabaski à Ouagadougou');
    assert.equal(doc.querySelector('#content > h1').hasAttribute('role'), false);

    // React remounts the workspace: a fresh h1 must be demoted too.
    const viewport = doc.querySelector('.mirador-workspace-viewport');
    viewport.innerHTML = '<h1>Mirador viewer</h1><div class="window"></div>';
    await flush();
    const remounted = doc.querySelector('.mirador-workspace-viewport > h1');
    assert.equal(remounted.getAttribute('role'), 'heading');
    assert.equal(remounted.getAttribute('aria-level'), '2');

    dom.window.close();
});

test('waiting for a viewer that never registers stops after 30 seconds', () => {
    const dom = itemPage();
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    // A config with no store yet: the module's raw entry before the viewer starts.
    dom.window.miradors = { 'mirador-1': { id: 'mirador-1' } };
    const timeouts = [];
    const cleared = [];
    dom.window.setInterval = () => 7;
    dom.window.clearInterval = (id) => { cleared.push(id); };
    dom.window.setTimeout = (callback, ms) => { timeouts.push({ callback, ms }); return 9; };
    dom.window.IWACUtils = { onReady: (callback) => callback() };
    runAsset(dom, 'mirador-theme-sync.js');

    const limit = timeouts.find((t) => t.ms === 30000);
    assert.ok(limit, 'no time limit on the wait');
    limit.callback();
    assert.deepEqual(cleared, [7], 'the 250ms check keeps running past the limit');
    dom.window.close();
});

test('a page without a viewer starts no polling at all', () => {
    const dom = fixtureDom('items-browse.en');
    let intervals = 0;
    dom.window.setInterval = () => { intervals++; return 0; };
    dom.window.IWACUtils = { onReady: (callback) => callback() };
    runAsset(dom, 'mirador-theme-sync.js');
    assert.equal(intervals, 0);
});

// ---- The thumbnail strip and the tools under the viewer -----------------------
//
// The state below is the live item page's, cut down: a window naming its
// manifest and its thumbnail companion window, and the manifest entry Mirador
// fills in once it has fetched it.

const MANIFEST_ID = 'https://example.test/iiif/8558/manifest';

function manifestJson({ canvases = 8, pdfs = 1 } = {}) {
    return {
        id: 'https://example.test/iiif/3/8558/manifest',
        type: 'Manifest',
        items: Array.from({ length: canvases }, (_, i) => ({ id: `c${i + 1}`, type: 'Canvas' })),
        rendering: Array.from({ length: pdfs }, (_, i) => ({
            id: `https://example.test/files/original/${i + 1}.pdf`,
            type: 'Text',
            format: 'application/pdf',
        })),
    };
}

function mountViewer({ page = 'item.en', json = manifestJson(), wide = true, strip = 'off', entry } = {}) {
    const dom = fixtureDom(page);
    dom.window.document.body.setAttribute('data-theme', 'light');
    dom.window.matchMedia = (query) => ({
        matches: query === '(min-width: 768px)' ? wide : false,
        addEventListener() {},
    });
    const store = fakeStore(
        { w1: { maximized: false, manifestId: MANIFEST_ID, thumbnailNavigationId: 'cw-thumbs' } },
        {
            companionWindows: { 'cw-thumbs': { id: 'cw-thumbs', content: 'thumbnailNavigation', position: strip } },
            manifests: { [MANIFEST_ID]: entry || { id: MANIFEST_ID, isFetching: false, json } },
        },
    );
    dom.window.miradors = { 'mirador-1': { store } };
    const copied = [];
    dom.window.IWACUtils = {
        onReady: (callback) => callback(),
        copyText: (text) => { copied.push(text); return Promise.resolve(); },
    };
    runAsset(dom, 'mirador-theme-sync.js');
    return { dom, store, doc: dom.window.document, copied };
}

const stripActions = (store) => store.dispatched.filter((a) => a.type === 'mirador/UPDATE_COMPANION_WINDOW');

test('a record with several images opens with the thumbnail strip', () => {
    const { dom, store } = mountViewer();
    assert.deepEqual(plain(stripActions(store)), [{
        type: 'mirador/UPDATE_COMPANION_WINDOW',
        windowId: 'w1',
        id: 'cw-thumbs',
        payload: { position: 'far-bottom' },
    }]);
    assert.equal(store.listeners.length, 1, 'only the maximize watcher stays subscribed once the manifest is in');
    dom.window.close();
});

test('the strip stays off for a single image, on a phone, and where the module already placed it', () => {
    for (const options of [{ json: manifestJson({ canvases: 1 }) }, { wide: false }, { strip: 'far-right' }]) {
        const { dom, store } = mountViewer(options);
        assert.deepEqual(stripActions(store), [], JSON.stringify(Object.keys(options)));
        dom.window.close();
    }
});

test('the manifest, a copy button and the PDF are printed under the viewer', async () => {
    const { dom, doc, copied } = mountViewer();
    const tools = doc.querySelector('.block-mirador > .mirador-tools');
    assert.ok(tools, 'no tools under the viewer');
    assert.equal(tools.previousElementSibling.id, 'mirador-1');
    assert.equal(tools.getAttribute('aria-label'), 'Reuse these images');

    const manifest = tools.querySelector('a.mirador-tools__action--manifest');
    const id = 'https://example.test/iiif/3/8558/manifest';
    assert.equal(manifest.getAttribute('href'), `${id}?manifest=${id}`);
    assert.equal(manifest.textContent, 'IIIF manifest');

    const pdf = tools.querySelector('a.mirador-tools__action--pdf');
    assert.equal(pdf.getAttribute('href'), 'https://example.test/files/original/1.pdf');

    const copy = tools.querySelector('button.mirador-tools__action--copy');
    assert.equal(copy.textContent, 'Copy manifest link');
    copy.click();
    await flush();
    assert.deepEqual(copied, [id]);
    assert.equal(copy.textContent, 'Copied');
    assert.ok(copy.classList.contains('is-copied'));
    assert.equal(tools.querySelector('[role="status"]').textContent, 'Copied');
    dom.window.close();
});

test('the tools speak the page language', () => {
    const { dom, doc } = mountViewer({ page: 'item.fr' });
    assert.equal(doc.querySelector('.mirador-tools__action--copy').textContent, 'Copier le lien du manifeste');
    assert.equal(doc.querySelector('.mirador-tools__action--pdf').textContent, 'Télécharger le PDF');
    dom.window.close();
});

test('no PDF link without exactly one PDF, and a version 2 manifest is read too', () => {
    for (const pdfs of [0, 2]) {
        const { dom, doc } = mountViewer({ json: manifestJson({ pdfs }) });
        assert.ok(doc.querySelector('.mirador-tools__action--manifest'));
        assert.equal(doc.querySelector('.mirador-tools__action--pdf'), null, `${pdfs} PDFs`);
        dom.window.close();
    }

    const { dom, doc, store } = mountViewer({ json: {
        '@id': 'https://example.test/iiif/2/8558/manifest',
        '@type': 'sc:Manifest',
        sequences: [{
            canvases: [{ '@id': 'c1' }, { '@id': 'c2' }],
            rendering: { '@id': 'https://example.test/files/original/v2.pdf', format: 'application/pdf' },
        }],
    } });
    assert.equal(stripActions(store).length, 1);
    assert.equal(doc.querySelector('.mirador-tools__action--pdf').getAttribute('href'), 'https://example.test/files/original/v2.pdf');
    dom.window.close();
});

test('the tools wait for the manifest, and a failed or foreign one prints none', () => {
    const waiting = mountViewer({ entry: { id: MANIFEST_ID, isFetching: true } });
    assert.equal(waiting.doc.querySelector('.mirador-tools'), null);
    Object.assign(waiting.store.state.manifests[MANIFEST_ID], { isFetching: false, json: manifestJson() });
    waiting.store.notify();
    assert.ok(waiting.doc.querySelector('.mirador-tools'));
    assert.equal(stripActions(waiting.store).length, 1);
    waiting.store.notify();
    assert.equal(waiting.doc.querySelectorAll('.mirador-tools').length, 1);
    assert.equal(stripActions(waiting.store).length, 1);
    waiting.dom.window.close();

    for (const entry of [
        { id: MANIFEST_ID, isFetching: false, error: 'HTTP 500' },
        { id: MANIFEST_ID, isFetching: false, json: { id: 'https://example.test/c', type: 'Collection', items: [{}, {}] } },
    ]) {
        const { dom, doc, store } = mountViewer({ entry });
        assert.equal(doc.querySelector('.mirador-tools'), null);
        assert.deepEqual(stripActions(store), []);
        dom.window.close();
    }
});
