'use strict';

// The masthead's homepage search loupe, non-home narrow-mobile expandable
// search, and sticky header offset, tested against rendered template fixtures.

const test = require('node:test');
const assert = require('node:assert/strict');
const { runAsset } = require('../test-support/dom');
const { fixtureDom } = require('../test-support/fixtures');

function installMatchMedia(window, { desktop = false, reducedMotion = false } = {}) {
    window.matchMedia = (query) => ({
        matches: query.includes('prefers-reduced-motion')
            ? reducedMotion
            : (query.includes('1024px') ? desktop : false),
        media: query,
        addEventListener() {},
        removeEventListener() {},
    });
}

/** A rendered page with header.js running (synchronous debounce, stubbed scrollTo). */
function withHeader(name, { desktop = false, reducedMotion = false, prepare = () => {} } = {}) {
    const dom = fixtureDom(name);
    const scrolls = [];
    installMatchMedia(dom.window, { desktop, reducedMotion });
    dom.window.scrollTo = (options) => { scrolls.push(options); };
    prepare(dom);
    runAsset(dom, 'utils.js');
    dom.window.IWACUtils.debounce = (fn) => fn;
    runAsset(dom, 'header.js');
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
    return { dom, document: dom.window.document, scrolls };
}

test('homepage masthead shows a compact search loupe linking to #fulltext-search-hero instead of a second field', () => {
    const { dom, document, scrolls } = withHeader('page-home.en', {
        prepare(dom) {
            const header = dom.window.document.querySelector('.main-header');
            const heroSearch = dom.window.document.querySelector('.banner__search');
            Object.defineProperty(header, 'offsetHeight', { configurable: true, value: 112 });
            Object.defineProperty(dom.window, 'scrollY', { configurable: true, value: 480 });
            Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: 800 });
            heroSearch.getBoundingClientRect = () => ({ top: -220, bottom: -160, left: 0, right: 400, width: 400, height: 60 });
        },
    });

    try {
        const jump = document.querySelector('.main-header [data-header-search-jump]');
        const heroInput = document.getElementById('fulltext-search-hero');
        assert.ok(jump, 'homepage header should render the compact search loupe');
        assert.ok(heroInput, 'homepage hero search input should exist');
        assert.equal(jump.getAttribute('href'), '#fulltext-search-hero');
        assert.equal(document.querySelector('.main-header #search-form'), null, 'no duplicate search form in homepage header');
        assert.equal(document.documentElement.style.scrollPaddingTop, '128px', 'sticky offset is header height + 16px');

        jump.click();
        assert.equal(document.activeElement, heroInput, 'clicking the loupe focuses #fulltext-search-hero');
        assert.equal(scrolls.length, 1);
        assert.equal(scrolls[0].top, 480 - 220 - 128, 'scroll lands below the sticky header offset');
        assert.equal(scrolls[0].behavior, 'smooth');
    } finally {
        dom.window.close();
    }
});

test('homepage search loupe respects prefers-reduced-motion and falls back when #fulltext-search-hero is absent', () => {
    const reduced = withHeader('page-home.en', {
        reducedMotion: true,
        prepare(dom) {
            const header = dom.window.document.querySelector('.main-header');
            const heroSearch = dom.window.document.querySelector('.banner__search');
            Object.defineProperty(header, 'offsetHeight', { configurable: true, value: 100 });
            Object.defineProperty(dom.window, 'scrollY', { configurable: true, value: 500 });
            Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: 800 });
            heroSearch.getBoundingClientRect = () => ({ top: -180, bottom: -120, left: 0, right: 400, width: 400, height: 60 });
        },
    });
    try {
        reduced.document.querySelector('[data-header-search-jump]').click();
        assert.equal(reduced.scrolls.length, 1);
        assert.equal(reduced.scrolls[0].behavior, 'auto');
    } finally {
        reduced.dom.window.close();
    }

    const noHero = withHeader('page-home.en', {
        prepare(dom) {
            const banner = dom.window.document.querySelector('.banner');
            if (banner) banner.remove();
        },
    });
    try {
        const jump = noHero.document.querySelector('[data-header-search-jump]');
        assert.equal(jump.getAttribute('href'), '/s/westafrica/search/everything');
    } finally {
        noHero.dom.window.close();
    }
});

test('non-home header keeps the search form and supports accessible expandable search toggle, Escape, outside click and resize', () => {
    const { dom, document } = withHeader('item.en', {
        prepare(dom) {
            const header = dom.window.document.querySelector('.main-header');
            Object.defineProperty(header, 'offsetHeight', { configurable: true, value: 104 });
        },
    });

    try {
        const root = document.querySelector('[data-header-search]');
        const toggle = document.querySelector('[data-header-search-toggle]');
        const panel = document.getElementById('header-search-panel');
        const input = document.getElementById('fulltext-search');
        const langToggle = document.querySelector('.language-switcher__toggle');

        assert.equal(document.querySelector('[data-header-search-jump]'), null, 'non-home page has no hero jump loupe');
        assert.ok(root && toggle && panel && input);
        assert.equal(root.classList.contains('js-enhanced'), true);
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(toggle.getAttribute('aria-controls'), 'header-search-panel');
        assert.equal(toggle.getAttribute('aria-label'), 'Open search');

        // Open search: panel marks open, label swaps, input receives focus.
        toggle.click();
        assert.equal(root.classList.contains('is-open'), true);
        assert.equal(toggle.getAttribute('aria-expanded'), 'true');
        assert.equal(toggle.getAttribute('aria-label'), 'Close search');
        assert.equal(document.activeElement, input);
        assert.equal(document.documentElement.style.scrollPaddingTop, '0px', 'typing avoids caret scroll corrections');

        // A prevented Escape (e.g. typeahead popup closing) leaves the search bar open.
        const preventedEsc = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        preventedEsc.preventDefault();
        document.dispatchEvent(preventedEsc);
        assert.equal(root.classList.contains('is-open'), true);

        // Unhandled Escape closes search and returns focus to the toggle.
        document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        assert.equal(root.classList.contains('is-open'), false);
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(toggle.getAttribute('aria-label'), 'Open search');
        assert.equal(document.activeElement, toggle);
        assert.equal(document.documentElement.style.scrollPaddingTop, '120px', 'header controls retain the anchor offset');

        // Clicking the language switcher (which stops propagation) closes open search.
        toggle.click();
        assert.equal(root.classList.contains('is-open'), true);
        langToggle.click();
        assert.equal(root.classList.contains('is-open'), false);
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');

        // Resizing past the compact threshold (toggle hidden) resets open search.
        toggle.click();
        assert.equal(root.classList.contains('is-open'), true);
        toggle.style.display = 'none';
        dom.window.dispatchEvent(new dom.window.Event('resize'));
        assert.equal(root.classList.contains('is-open'), false);
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    } finally {
        dom.window.close();
    }
});

test('non-home expandable search uses translated labels and closes when the menu drawer opens', async () => {
    const { dom, document } = withHeader('item.fr', {
        prepare(dom) {
            const toggle = dom.window.document.querySelector('[data-header-search-toggle]');
            toggle.dataset.labelOpen = 'Ouvrir la recherche';
            toggle.dataset.labelClose = 'Fermer la recherche';
            toggle.setAttribute('aria-label', 'Ouvrir la recherche');
        },
    });

    try {
        const root = document.querySelector('[data-header-search]');
        const toggle = document.querySelector('[data-header-search-toggle]');
        const drawer = document.getElementById('menu-drawer');

        toggle.click();
        assert.equal(toggle.getAttribute('aria-label'), 'Fermer la recherche');
        assert.equal(root.classList.contains('is-open'), true);

        drawer.classList.add('toggled');
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(root.classList.contains('is-open'), false);
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(toggle.getAttribute('aria-label'), 'Ouvrir la recherche');
    } finally {
        dom.window.close();
    }
});
