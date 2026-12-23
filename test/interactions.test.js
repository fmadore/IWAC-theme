'use strict';

// Every page here is rendered from the real templates (test-support/fixtures.js):
// the annotation disclosure and the citation panel from the item page, the
// theme toggle from the masthead, the layout toggle from the item browse, the
// carousel from the About page.

const test = require('node:test');
const assert = require('node:assert/strict');
const { flush, runAsset } = require('../test-support/dom');
const { fixtureDom } = require('../test-support/fixtures');

/** The item page with annotations.js running: its annotation disclosures bound. */
function annotatedItem(prepare = () => {}) {
    const dom = fixtureDom('item.en');
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.IWACUtils = {
        debounce: (callback) => callback,
        onReady: (callback) => callback(),
    };
    prepare(dom);
    runAsset(dom, 'annotations.js');
    return dom;
}

test('Escape closes an annotation disclosure and restores trigger focus', () => {
    // The AI summary's model note (common/resource-values.phtml).
    const dom = annotatedItem();
    const trigger = dom.window.document.querySelector('.annotation-trigger');
    const tooltip = dom.window.document.getElementById(trigger.getAttribute('aria-controls'));
    trigger.click();
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(tooltip.getAttribute('aria-hidden'), 'false');

    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(tooltip.getAttribute('aria-hidden'), 'true');
    assert.equal(dom.window.document.activeElement, trigger);

    dom.window.close();
});

test('Escape puts away a hovered annotation, and its attributes follow what shows (WCAG 1.4.13)', () => {
    const dom = annotatedItem();
    const { document, PointerEvent, KeyboardEvent } = dom.window;
    const annotation = document.querySelector('.annotation-btn');
    const trigger = annotation.querySelector('.annotation-trigger');
    const tooltip = document.getElementById(trigger.getAttribute('aria-controls'));
    const pointer = (type, pointerType) => annotation.dispatchEvent(new PointerEvent(type, { pointerType }));
    const shown = () => [trigger.getAttribute('aria-expanded'), tooltip.getAttribute('aria-hidden')].join(' ');
    const elsewhere = document.querySelector('.main-header a');
    elsewhere.focus();

    pointer('pointerenter', 'mouse');
    assert.equal(shown(), 'true false', 'a panel on screen is not hidden from assistive tech');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(shown(), 'false true');
    assert.ok(annotation.classList.contains('is-dismissed'), 'the stylesheet must stop showing it under the pointer');
    assert.equal(document.activeElement, elsewhere, 'the reader was somewhere else');

    // The pointer leaves and comes back: it shows again.
    pointer('pointerleave', 'mouse');
    assert.equal(annotation.classList.contains('is-dismissed'), false);
    pointer('pointerenter', 'mouse');
    assert.equal(shown(), 'true false');
    // A click pins it: it outlives the pointer.
    trigger.click();
    pointer('pointerleave', 'mouse');
    assert.equal(shown(), 'true false');
    // A click elsewhere unpins it.
    elsewhere.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.equal(shown(), 'false true');

    dom.window.close();
});

test('a tap opens an annotation and a second tap closes it (regression: a touch :hover held it open)', () => {
    const dom = annotatedItem();
    const annotation = dom.window.document.querySelector('.annotation-btn');
    const trigger = annotation.querySelector('.annotation-trigger');
    const tap = () => {
        annotation.dispatchEvent(new dom.window.PointerEvent('pointerenter', { pointerType: 'touch' }));
        annotation.dispatchEvent(new dom.window.PointerEvent('pointerleave', { pointerType: 'touch' }));
        trigger.click();
    };
    tap();
    assert.ok(annotation.classList.contains('is-active'));
    tap();
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.ok(annotation.classList.contains('is-dismissed'));
    tap();
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(annotation.classList.contains('is-dismissed'), false);

    dom.window.close();
});

test('annotation disclosure stays inside a narrow viewport', () => {
    const dom = annotatedItem((dom) => {
        Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 320 });
        Object.defineProperty(dom.window.document.documentElement, 'clientWidth', { configurable: true, value: 320 });
        // jsdom does no layout: place the trigger near the right edge by hand.
        const annotation = dom.window.document.querySelector('.annotation-btn');
        const wrapper = annotation.querySelector('.annotation-tooltip__wrapper');
        annotation.getBoundingClientRect = () => ({ top: 300, left: 305, right: 329, bottom: 324, width: 24, height: 24 });
        Object.defineProperty(wrapper, 'offsetWidth', { configurable: true, value: 288 });
        Object.defineProperty(wrapper, 'offsetHeight', { configurable: true, value: 100 });
    });
    const annotation = dom.window.document.querySelector('.annotation-btn');
    const tooltip = annotation.querySelector('.annotation-tooltip');
    const wrapper = annotation.querySelector('.annotation-tooltip__wrapper');
    annotation.querySelector('.annotation-trigger').click();

    assert.equal(tooltip.style.left, '-289px');
    assert.equal(305 + parseFloat(tooltip.style.left), 16);
    assert.equal(305 + parseFloat(tooltip.style.left) + wrapper.offsetWidth, 304);

    dom.window.close();
});

test('an annotation panel opening above its trigger leaves the offset to the stylesheet (regression: inline 10px covered the trigger)', () => {
    const dom = annotatedItem((dom) => {
        const annotation = dom.window.document.querySelector('.annotation-btn');
        const wrapper = annotation.querySelector('.annotation-tooltip__wrapper');
        // Far down the page: room above, so the panel opens upward.
        annotation.getBoundingClientRect = () => ({ top: 600, left: 40, right: 64, bottom: 624, width: 24, height: 24 });
        Object.defineProperty(wrapper, 'offsetWidth', { configurable: true, value: 288 });
        Object.defineProperty(wrapper, 'offsetHeight', { configurable: true, value: 100 });
    });
    const annotation = dom.window.document.querySelector('.annotation-btn');
    annotation.querySelector('.annotation-trigger').click();
    assert.equal(annotation.querySelector('.annotation-tooltip').style.bottom, '');
    assert.equal(annotation.querySelector('.below-button'), null);

    dom.window.close();
});

/** A rendered page with theme-toggle.js running against an in-memory store. */
function themed(name, { prefersDark = false } = {}) {
    const dom = fixtureDom(name);
    const values = new Map();
    dom.window.matchMedia = () => ({ matches: prefersDark, addEventListener() {} });
    dom.window.IWACUtils = {
        onReady: (callback) => callback(),
        localStore: {
            get: (key) => values.get(key) || null,
            set: (key, value) => { values.set(key, value); return true; },
            remove: (key) => values.delete(key),
        },
    };
    runAsset(dom, 'theme-toggle.js');
    return { dom, values };
}

test('public theme API rejects unsupported modes', () => {
    const { dom } = themed('item.en');
    assert.equal(dom.window.IWACTheme.set('sepia'), false);
    assert.equal(dom.window.document.body.dataset.themeMode, 'system');
    assert.equal(dom.window.IWACTheme.set('dark'), true);
    assert.equal(dom.window.document.body.dataset.themeMode, 'dark');

    dom.window.close();
});

test('the theme toggle cycles system → light → dark → system, persisting and announcing each', () => {
    // The French masthead: the English labels are also the script's
    // fallbacks, so only translated ones prove the button's own are read.
    // The OS prefers dark, so "system" must resolve to dark.
    const { dom, values } = themed('item.fr', { prefersDark: true });
    const { body } = dom.window.document;
    const button = dom.window.document.querySelector('[data-theme-toggle]');
    const status = dom.window.document.querySelector('[data-theme-status]');

    // Initial load: the system mode, named on the button, announced to no one.
    assert.equal(body.dataset.themeMode, 'system');
    assert.equal(body.dataset.theme, 'dark');
    assert.equal(button.getAttribute('aria-label'), 'Thème système actif. Activer pour passer au mode clair.');
    assert.equal(status.textContent, '');

    const steps = [
        ['light', 'light', 'Thème clair actif. Activer pour passer au mode sombre.', 'Thème clair', 'light'],
        ['dark', 'dark', 'Thème sombre actif. Activer pour passer au thème système.', 'Thème sombre', 'dark'],
        ['system', 'dark', 'Thème système actif. Activer pour passer au mode clair.', 'Thème système', null],
    ];
    for (const [mode, theme, label, announced, stored] of steps) {
        button.click();
        assert.equal(body.dataset.themeMode, mode);
        assert.equal(body.dataset.theme, theme);
        assert.equal(button.getAttribute('aria-label'), label);
        assert.equal(status.textContent, announced);
        // "system" is the absence of a stored preference.
        assert.equal(values.get('iwac-theme-preference') || null, stored);
    }

    dom.window.close();
});

test("an explicit theme colours the browser's own bar, and system gives it back (regression: a white bar over a dark page)", () => {
    const { dom } = themed('item.en');
    const colours = () => [...dom.window.document.querySelectorAll('meta[name="theme-color"]')].map((meta) => meta.content);
    const [light, dark] = colours();
    assert.notEqual(light, dark);
    dom.window.IWACTheme.set('dark');
    assert.deepEqual(colours(), [dark, dark]);
    dom.window.IWACTheme.set('light');
    assert.deepEqual(colours(), [light, light]);
    dom.window.IWACTheme.set('system');
    assert.deepEqual(colours(), [light, dark]);

    dom.window.close();
});

test('a theme chosen in another tab, or before a return through the back/forward cache, is taken up', () => {
    const { dom, values } = themed('item.en');
    const { body } = dom.window.document;
    const KEY = 'iwac-theme-preference';
    const storage = (key) => dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key }));

    values.set(KEY, 'dark');
    storage('something-else');
    assert.equal(body.dataset.theme, 'light');
    storage(KEY);
    assert.equal(body.dataset.theme, 'dark');
    assert.equal(body.dataset.themeMode, 'dark');
    assert.equal(dom.window.document.querySelector('[data-theme-status]').textContent, '', 'nobody pressed anything here');

    values.set(KEY, 'light');
    const show = new dom.window.Event('pageshow');
    Object.defineProperty(show, 'persisted', { value: true });
    dom.window.dispatchEvent(show);
    assert.equal(body.dataset.theme, 'light');

    dom.window.close();
});

test('without storage the toggle still cycles through all three modes (regression: stuck on light)', () => {
    // What utils.js's safe store does where storage throws: reads come back
    // empty, writes are dropped.
    const dom = fixtureDom('item.en');
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.IWACUtils = {
        onReady: (callback) => callback(),
        localStore: { get: () => null, set: () => false, remove: () => false },
    };
    runAsset(dom, 'theme-toggle.js');
    const { body } = dom.window.document;
    const button = dom.window.document.querySelector('[data-theme-toggle]');
    const modes = [];
    for (let i = 0; i < 4; i++) {
        button.click();
        modes.push(body.dataset.themeMode);
    }
    assert.deepEqual(modes, ['light', 'dark', 'system', 'light']);
    assert.equal(body.dataset.theme, 'light');

    dom.window.close();
});

/** The item browse (grid by default, ?sort_by=title) with browse.js and a fake MiniMasonry. */
function browsed(prepare = () => {}) {
    const dom = fixtureDom('items-browse.en');
    const instances = [];
    dom.window.IWACUtils = { onReady: (callback) => callback() };
    dom.window.MiniMasonry = class {
        constructor(options) {
            this.options = options;
            this.destroyed = false;
            instances.push(this);
        }
        layout() {}
        destroy() { this.destroyed = true; }
    };
    prepare(dom);
    runAsset(dom, 'browse.js');
    return { dom, instances };
}

test('browse layout preference does not add history entries and cleans up Masonry', () => {
    let initialHistoryLength;
    const { dom, instances } = browsed((dom) => { initialHistoryLength = dom.window.history.length; });
    const document = dom.window.document;
    // No stylesheet here, so the gutter falls back to --space-6's 24px.
    assert.equal(instances[0].options.gutter, 24);
    const listButton = document.querySelector('[data-view="list"]');
    const gridButton = document.querySelector('[data-view="grid"]');
    // Choosing the current layout again is a no-op.
    gridButton.click();
    assert.equal(instances[0].destroyed, false);
    assert.equal(new URL(dom.window.location.href).searchParams.get('view'), null);

    listButton.focus();
    listButton.click();

    const resources = document.querySelector('.resources');
    // aria-pressed moves; neither button is ever disabled, so focus stays put.
    assert.equal(listButton.getAttribute('aria-pressed'), 'true');
    assert.equal(gridButton.getAttribute('aria-pressed'), 'false');
    assert.equal(listButton.disabled || gridButton.disabled, false);
    assert.equal(document.activeElement, listButton);
    assert.equal(instances[0].destroyed, true);
    assert.equal(resources.classList.contains('resource-list'), true);
    assert.ok([...resources.querySelectorAll('.resource')].every((card) => card.classList.contains('media-object')));
    assert.equal(dom.window.history.length, initialHistoryLength);
    assert.equal(new URL(dom.window.location.href).searchParams.get('view'), 'list');
    // Both ways to change page keep the chosen layout — and the sort.
    const next = document.querySelector('.pagination a.next');
    assert.equal(new URL(next.href).searchParams.get('view'), 'list');
    assert.equal(new URL(next.href).searchParams.get('sort_by'), 'title');
    const last = document.querySelector('.pagination a.last');
    assert.equal(new URL(last.href).searchParams.get('view'), 'list', 'the last-page link lost the layout');
    const pager = document.querySelector('.pagination form.pager');
    assert.equal(new dom.window.URLSearchParams(new dom.window.FormData(pager)).get('view'), 'list');
    // A new order keeps the layout too (regression: the sort form dropped it).
    const sorting = document.querySelector('form.sorting');
    assert.equal(new dom.window.URLSearchParams(new dom.window.FormData(sorting)).get('view'), 'list');
    assert.equal(new dom.window.URLSearchParams(new dom.window.FormData(pager)).get('sort_by'), 'title');

    gridButton.click();
    assert.equal(instances.length, 2);
    assert.equal(resources.classList.contains('resource-grid'), true);
    assert.equal(dom.window.history.length, initialHistoryLength);
    // Toggling back updates the input it added rather than adding a second.
    assert.equal(pager.querySelectorAll('input[name="view"]').length, 1);
    assert.equal(pager.querySelector('input[name="view"]').value, 'grid');

    dom.window.close();
});

test('without MiniMasonry the browse grid keeps its static layout and the toggle still works', () => {
    const { dom } = browsed((dom) => { delete dom.window.MiniMasonry; });
    const document = dom.window.document;
    const resources = document.querySelector('.resources');
    // [data-masonry-ready] is what positions the cards absolutely.
    assert.equal(resources.dataset.masonryReady, undefined);
    document.querySelector('[data-view="list"]').click();
    assert.equal(resources.classList.contains('resource-list'), true);
    document.querySelector('[data-view="grid"]').click();
    assert.equal(resources.classList.contains('resource-grid'), true);
    assert.equal(resources.dataset.masonryReady, undefined);
    dom.window.close();
});

test('carousel silences position announcements while the slideshow rotates', () => {
    // The About page's conference carousel, which auto-advances every 5s.
    const dom = fixtureDom('page-about.en');
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.IWACUtils = { onReady: (callback) => callback(), debounce: (callback) => callback };
    dom.window.Element.prototype.scrollBy = function () {};
    const track = dom.window.document.querySelector('[data-carousel-track]');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 1200 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 400 });

    // The autoplay interval would keep node alive past a failed assertion;
    // close the window (which clears it) whatever happens.
    try {
        runAsset(dom, 'carousel.js');
        const status = dom.window.document.querySelector('[data-carousel-status]');
        const toggle = dom.window.document.querySelector('[data-carousel-toggle]');

        // Rotating: the run is moving itself, so the region must not narrate it.
        assert.equal(status.getAttribute('aria-live'), 'off');
        assert.equal(toggle.textContent.trim(), 'Stop automatic slideshow');
        // The label carries the state; aria-pressed on top would contradict it.
        assert.equal(toggle.hasAttribute('aria-pressed'), false);

        // The reader takes over: rotation stops and announcements resume.
        dom.window.document.querySelector('[data-carousel-next]').click();
        assert.equal(status.getAttribute('aria-live'), 'polite');
        assert.equal(toggle.textContent.trim(), 'Start automatic slideshow');
        assert.equal(toggle.hasAttribute('aria-pressed'), false);
    } finally {
        dom.window.close();
    }
});

test('a slideshow the reader restarts resumes after a hover, and the toggle is never undone by its own focus', () => {
    const dom = fixtureDom('page-about.en');
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.IWACUtils = { onReady: (callback) => callback(), debounce: (callback) => callback };
    dom.window.Element.prototype.scrollBy = function () {};
    const track = dom.window.document.querySelector('[data-carousel-track]');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 1200 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 400 });
    // Count the live autoplay timers.
    const live = new Set();
    const setInterval = dom.window.setInterval.bind(dom.window);
    const clearInterval = dom.window.clearInterval.bind(dom.window);
    dom.window.setInterval = (fn, ms) => { const id = setInterval(fn, ms); live.add(id); return id; };
    dom.window.clearInterval = (id) => { live.delete(id); clearInterval(id); };

    try {
        runAsset(dom, 'carousel.js');
        const root = dom.window.document.querySelector('[data-carousel]');
        const toggle = dom.window.document.querySelector('[data-carousel-toggle]');
        const label = () => toggle.textContent.trim();
        const fire = (type) => root.dispatchEvent(new dom.window.MouseEvent(type));
        assert.equal(live.size, 1);

        // A mouse click focuses the button before it activates it: "Stop" stops.
        toggle.focus();
        toggle.click();
        assert.equal(label(), 'Start automatic slideshow');
        assert.equal(live.size, 0);

        // The reader restarts it, then the pointer crosses the run and leaves.
        toggle.click();
        assert.equal(label(), 'Stop automatic slideshow');
        fire('mouseenter');
        assert.equal(live.size, 0, 'hover pauses');
        fire('mouseleave');
        assert.equal(live.size, 1, 'leaving resumes the run the reader restarted');
        assert.equal(label(), 'Stop automatic slideshow');

        // A hidden tab pauses the timer; showing it again resumes exactly one,
        // and a visible event with the timer still live adds no second one.
        let hidden = false;
        Object.defineProperty(dom.window.document, 'hidden', { configurable: true, get: () => hidden });
        const visibility = () => dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange'));
        hidden = true;
        visibility();
        assert.equal(live.size, 0, 'hidden pauses');
        hidden = false;
        visibility();
        assert.equal(live.size, 1, 'visible resumes');
        visibility();
        assert.equal(live.size, 1, 'a live timer is not doubled');
        assert.equal(label(), 'Stop automatic slideshow');

        // Focus moving into the slides is still a reader taking over.
        dom.window.document.querySelector('[data-carousel-next]').focus();
        assert.equal(live.size, 0);
        assert.equal(label(), 'Start automatic slideshow');
    } finally {
        dom.window.close();
    }
});

test('carousel steps scroll the track by the measured delta, never an ancestor (regression: #37)', () => {
    const dom = fixtureDom('page-about.en');
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.IWACUtils = { onReady: (callback) => callback(), debounce: (callback) => callback };
    const calls = [];
    dom.window.Element.prototype.scrollBy = function (options) { calls.push({ element: this, options }); };
    // scrollIntoView scrolls the document too; the script must not reach for it.
    dom.window.Element.prototype.scrollIntoView = function () { throw new Error('scrollIntoView called'); };
    const track = dom.window.document.querySelector('[data-carousel-track]');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 1200 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 400 });
    const slides = [...track.querySelectorAll('[data-carousel-slide]')];
    assert.ok(slides.length > 2);
    // Lay the slides out 300px apart from a track at x = 50.
    const rect = (left, width) => () => ({ left, right: left + width, top: 0, bottom: 100, width, height: 100 });
    track.getBoundingClientRect = rect(50, 400);
    slides.forEach((slide, i) => { slide.getBoundingClientRect = rect(50 + i * 300, 280); });

    try {
        runAsset(dom, 'carousel.js');
        dom.window.document.querySelector('[data-carousel-next]').click();
        assert.equal(calls.length, 1);
        assert.equal(calls[0].element, track);
        assert.equal(calls[0].options.left, 300);
        assert.equal(calls[0].options.behavior, 'smooth');

        // Right to left: the run advances leftward, so the delta is negative.
        track.style.direction = 'rtl';
        track.getBoundingClientRect = rect(50, 400);
        slides.forEach((slide, i) => { slide.getBoundingClientRect = rect(170 - i * 300, 280); });
        dom.window.document.querySelector('[data-carousel-next]').click();
        assert.equal(calls.length, 2);
        assert.equal(calls[1].element, track);
        assert.equal(calls[1].options.left, -300);
    } finally {
        dom.window.close();
    }
});

test('masonry gutter comes from the stylesheet, not a number in the script', () => {
    const { dom, instances } = browsed((dom) => {
        const style = dom.window.document.createElement('style');
        style.textContent = '.resource-grid { column-gap: 20px; }';
        dom.window.document.head.append(style);
    });
    assert.equal(instances[0].options.gutter, 20);
    assert.equal(instances[0].options.ultimateGutter, 20);

    dom.window.close();
});

// Item 8558's "How to cite" panel; Chicago is the style shown by default.
const CHICAGO_HTML = '“La Tabaski à Ouagadougou.” <em>Carrefour africain</em>, April 9, 1966. '
    + '<a href="https://islam.zmo.de/s/westafrica/item/8558">https://islam.zmo.de/s/westafrica/item/8558</a>.';
const CHICAGO_TEXT = '“La Tabaski à Ouagadougou.” Carrefour africain, April 9, 1966. https://islam.zmo.de/s/westafrica/item/8558.';

/**
 * The panel's Copy button, found the way a reader finds it — by its name —
 * not by the data-citation-copy hook citation.js binds. Rename the hook in
 * citation.phtml and the button is still found, the script no longer binds
 * it, and the assertions below say so.
 */
function copyButton(dom) {
    const button = [...dom.window.document.querySelectorAll('.citation button')]
        .find((candidate) => candidate.textContent.trim() === 'Copy');
    assert.ok(button, 'no Copy button in the citation panel');
    return button;
}

function citationDom() {
    const dom = fixtureDom('item.en');
    // The real copyText(): citation.js has none of its own.
    runAsset(dom, 'utils.js');
    dom.window.IWACUtils.onReady = (callback) => callback();
    return dom;
}

test('citation copy writes rich text alongside plain text', async () => {
    const dom = citationDom();
    const writes = [];
    dom.window.ClipboardItem = class {
        constructor(items) { this.items = items; }
    };
    Object.defineProperty(dom.window.navigator, 'clipboard', {
        configurable: true,
        value: {
            write: async (items) => { writes.push(items[0].items); },
            writeText: async () => { throw new Error('plain path should not run'); },
        },
    });

    try {
        runAsset(dom, 'citation.js');
        copyButton(dom).click();
        await flush();

        assert.equal(writes.length, 1);
        const html = await writes[0]['text/html'].text();
        const text = await writes[0]['text/plain'].text();
        assert.equal(html, CHICAGO_HTML);
        assert.equal(text, CHICAGO_TEXT);
        assert.equal(dom.window.document.querySelector('.citation__status').textContent, 'Copied');
    } finally {
        dom.window.close();
    }
});

test('citation copy falls back to plain text without ClipboardItem', async () => {
    const dom = citationDom();
    const texts = [];
    Object.defineProperty(dom.window.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text) => { texts.push(text); } },
    });

    try {
        runAsset(dom, 'citation.js');
        copyButton(dom).click();
        await flush();
        assert.deepEqual(texts, [CHICAGO_TEXT]);
    } finally {
        dom.window.close();
    }
});

test('a refused clipboard falls back to the copy command, and focus stays on the button', async () => {
    const dom = citationDom();
    Object.defineProperty(dom.window.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async () => { throw new Error('denied'); } },
    });
    const copied = [];
    dom.window.document.execCommand = (command) => {
        copied.push([command, dom.window.document.activeElement.value]);
        return true;
    };

    try {
        runAsset(dom, 'citation.js');
        const button = copyButton(dom);
        button.focus();
        button.click();
        await flush();
        assert.deepEqual(copied, [['copy', CHICAGO_TEXT]]);
        assert.equal(dom.window.document.querySelector('.citation__status').textContent, 'Copied');
        assert.equal(dom.window.document.activeElement, button);
    } finally {
        dom.window.close();
    }
});

test('a refused copy selects the citation and says how to finish', async () => {
    const dom = citationDom();
    Object.defineProperty(dom.window.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async () => { throw new Error('denied'); } },
    });

    try {
        runAsset(dom, 'citation.js');
        copyButton(dom).click();
        await flush();
        const selected = dom.window.getSelection().toString().replace(/\s+/g, ' ').trim();
        assert.equal(selected, CHICAGO_TEXT);
        const status = dom.window.document.querySelector('.citation__status').textContent;
        assert.match(status, /Text selected/);
        assert.match(status, /⌘C/);
        assert.equal(dom.window.document.querySelector('.citation').classList.contains('is-copied'), false);
    } finally {
        dom.window.close();
    }
});

test('carousel arrows disable within a pixel of either end (regression: exact 0 and 1 ignored EPSILON)', () => {
    const dom = fixtureDom('page-about.en');
    dom.window.matchMedia = () => ({ matches: true, addEventListener() {} });
    dom.window.IWACUtils = { onReady: (callback) => callback(), debounce: (callback) => callback };
    dom.window.Element.prototype.scrollBy = function () {};
    dom.window.requestAnimationFrame = (callback) => { callback(); return 1; };
    const track = dom.window.document.querySelector('[data-carousel-track]');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 1200 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 400 });
    try {
        runAsset(dom, 'carousel.js');
        const prev = dom.window.document.querySelector('[data-carousel-prev]');
        const next = dom.window.document.querySelector('[data-carousel-next]');
        const landAt = (left) => {
            track.scrollLeft = left;
            track.dispatchEvent(new dom.window.Event('scroll'));
        };
        // A snap that stops 0.4px short of the end is the end.
        landAt(799.6);
        assert.equal(next.getAttribute('aria-disabled'), 'true', 'next stays enabled a fraction short of the end');
        assert.equal(prev.getAttribute('aria-disabled'), 'false');
        // ...and 0.4px past the start is the start.
        landAt(0.4);
        assert.equal(prev.getAttribute('aria-disabled'), 'true', 'previous stays enabled a fraction past the start');
        assert.equal(next.getAttribute('aria-disabled'), 'false');
    } finally {
        dom.window.close();
    }
});
