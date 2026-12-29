'use strict';

// The masthead, section strip and drawer are the real ones: common/header.phtml
// and common/menu-drawer.phtml inside layout.phtml, around a site navigation
// rendered the way Laminas renders it (test-support/fixtures.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const { runAsset } = require('../test-support/dom');
const { fixtureDom } = require('../test-support/fixtures');

function installMatchMedia(window) {
    const listeners = new Set();
    const query = {
        matches: false,
        media: '(min-width: 1024px)',
        addEventListener(type, listener) {
            if (type === 'change') listeners.add(listener);
        },
        removeEventListener(type, listener) {
            if (type === 'change') listeners.delete(listener);
        },
        setMatches(matches) {
            this.matches = matches;
            listeners.forEach((listener) => listener({ matches, media: this.media }));
        },
    };
    window.matchMedia = () => query;
    return query;
}

/** A rendered page with navigation.js running at phone width. */
function navigated(name, prepare = () => {}) {
    const dom = fixtureDom(name);
    const media = installMatchMedia(dom.window);
    prepare(dom);
    runAsset(dom, 'utils.js');
    runAsset(dom, 'navigation.js');
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
    return { dom, media, document: dom.window.document };
}

test('mobile drawer owns focus and resets cleanly at the desktop breakpoint', () => {
    const { dom, media, document } = navigated('item.en', (dom) => {
        // Inert state that predates the drawer (another modal's, say).
        dom.window.document.querySelector('.main-footer').setAttribute('inert', '');
    });

    const toggle = document.querySelector('.main-navigation__toggle');
    const drawer = document.getElementById('menu-drawer');
    const backer = document.getElementById('menu-backer');
    const desktopSubmenuButton = document.querySelector('.main-navigation .submenu-btn');

    assert.equal(desktopSubmenuButton.type, 'button');
    assert.equal(document.querySelector('.mobile-dropdown-toggle').type, 'button');

    desktopSubmenuButton.click();
    assert.equal(desktopSubmenuButton.nextElementSibling.style.opacity, '1');
    desktopSubmenuButton.click();
    assert.equal(desktopSubmenuButton.nextElementSibling.style.opacity, '0');

    toggle.click();
    assert.equal(drawer.classList.contains('toggled'), true);
    assert.equal(document.activeElement, backer);
    assert.equal(document.getElementById('content').hasAttribute('inert'), true);
    assert.equal(document.querySelector('.main-header__search-form').hasAttribute('inert'), true);

    media.setMatches(true);
    assert.equal(drawer.classList.contains('toggled'), false);
    assert.equal(document.body.classList.contains('menu-drawer-toggled'), false);
    assert.equal(document.getElementById('content').hasAttribute('inert'), false);
    assert.equal(document.querySelector('.main-header__search-form').hasAttribute('inert'), false);
    // Inert state that predated the drawer remains untouched.
    assert.equal(document.querySelector('.main-footer').hasAttribute('inert'), true);

    dom.window.close();
});

test('a tap opens a submenu, and a click keeps the one hovering opened (regression: the emulated hover opened it, the click closed it)', () => {
    const { dom, document } = navigated('item.en');
    const { PointerEvent, MouseEvent } = dom.window;
    const button = document.querySelector('.main-navigation .submenu-btn');
    const item = button.parentElement;
    const pointer = (type, pointerType) => item.dispatchEvent(new PointerEvent(type, { pointerType }));
    // A pointer's click counts its presses; the keyboard's counts none.
    const click = () => button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    const tap = () => {
        pointer('pointerenter', 'touch');
        pointer('pointerleave', 'touch');
        // What a browser emulates for a tap, before its click.
        item.dispatchEvent(new MouseEvent('mouseenter'));
        click();
    };
    const open = () => item.classList.contains('open') && button.getAttribute('aria-expanded') === 'true';

    tap();
    assert.equal(open(), true, 'the first tap opens');
    tap();
    assert.equal(open(), false, 'the second closes');
    tap();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    assert.equal(open(), false, 'a tap elsewhere closes');

    pointer('pointerenter', 'mouse');
    assert.equal(open(), true);
    click();
    assert.equal(open(), true, 'the click after a hover means open');
    click();
    assert.equal(open(), false);
    pointer('pointerleave', 'mouse');
    pointer('pointerenter', 'mouse');
    // The keyboard toggles what aria-expanded says, wherever the mouse lies.
    button.click();
    assert.equal(open(), false);
    pointer('pointerleave', 'mouse');

    dom.window.close();
});

test('every submenu toggle is named after its own entry, desktop and drawer alike', () => {
    // The French site: the English name pattern is also the script's
    // fallback, so only a translated one proves the drawer's own is read.
    const { dom, document } = navigated('item.fr');

    const drawerNames = [...document.querySelectorAll('#menu-drawer .mobile-dropdown-toggle')]
        .map((button) => button.getAttribute('aria-label'));
    assert.deepEqual(drawerNames, [
        'afficher le sous-menu de « Parcourir »',
        'afficher le sous-menu de « Expositions »',
        'afficher le sous-menu de « À propos »',
    ]);
    const desktopNames = [...document.querySelectorAll('.main-navigation .submenu-btn')]
        .map((button) => button.textContent.trim());
    assert.deepEqual(desktopNames, drawerNames);

    dom.window.close();
});

test('the open drawer traps Tab and Shift+Tab, and Escape hands focus back to the toggle', () => {
    const { dom, document } = navigated('item.en', (dom) => {
        // jsdom does no layout, so every offsetParent is null and the trap would
        // see nothing focusable; stand in "attached" for "rendered".
        Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetParent', {
            configurable: true,
            get() { return this.isConnected ? this.parentNode : null; },
        });
    });
    const toggle = document.querySelector('.main-navigation__toggle');
    const backer = document.getElementById('menu-backer');
    const press = (key, shiftKey = false) => document.dispatchEvent(
        new dom.window.KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })
    );

    toggle.click();
    backer.focus();
    assert.equal(document.activeElement, backer);
    const focusable = [...document.querySelectorAll('#menu-drawer a, #menu-drawer button')]
        .filter((el) => !el.closest('[inert]') && el.tabIndex >= 0);
    const last = focusable[focusable.length - 1];

    // Shift+Tab on the first control wraps to the last…
    press('Tab', true);
    assert.equal(document.activeElement, last);
    // …and Tab on the last wraps to the first.
    press('Tab');
    assert.equal(document.activeElement, backer);

    press('Escape');
    assert.equal(document.getElementById('menu-drawer').classList.contains('toggled'), false);
    assert.equal(document.activeElement, toggle);
    assert.equal(document.getElementById('content').hasAttribute('inert'), false);

    dom.window.close();
});

test('closing the drawer collapses its submenus and their toggles say so (regression: aria-expanded stayed true)', () => {
    const { dom, document } = navigated('item.en');
    const toggle = document.querySelector('.main-navigation__toggle');
    const backer = document.getElementById('menu-backer');

    toggle.click();
    const submenu = document.querySelector('#menu-drawer .mobile-dropdown-toggle');
    submenu.click();
    assert.equal(submenu.getAttribute('aria-expanded'), 'true');
    assert.equal(submenu.parentElement.classList.contains('expanded'), true);

    backer.click();
    toggle.click();
    assert.equal(submenu.parentElement.classList.contains('expanded'), false);
    assert.equal(submenu.getAttribute('aria-expanded'), 'false');
    assert.equal(document.querySelectorAll('#menu-drawer [aria-expanded="true"]').length, 0);

    dom.window.close();
});

test('leaving the page closes the drawer, so Back does not restore it open (regression: bfcache)', () => {
    const { dom, document } = navigated('item.en');
    const drawer = document.getElementById('menu-drawer');
    const toggle = document.querySelector('.main-navigation__toggle');
    toggle.click();
    assert.ok(drawer.classList.contains('toggled'));
    assert.ok(document.querySelector('[data-menu-inert]'));

    dom.window.dispatchEvent(new dom.window.Event('pagehide'));
    assert.equal(drawer.classList.contains('toggled'), false);
    assert.equal(document.body.classList.contains('menu-drawer-toggled'), false);
    assert.equal(document.querySelector('[data-menu-inert]'), null);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    dom.window.close();
});

test('mobile section tabs reveal the active tab on load without scrolling the document and update overflow cues', () => {
    const { dom, document } = navigated('page-about.en', (dom) => {
        dom.window.Element.prototype.scrollIntoView = function () {
            throw new Error('scrollIntoView must not be called on section tabs');
        };
        const scroller = dom.window.document.querySelector('.section-tabs__scroll');
        const activeLink = scroller.querySelector('li.active > a');
        Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 600 });
        Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 320 });
        scroller.getBoundingClientRect = () => ({ left: 0, right: 320, top: 0, bottom: 44, width: 320, height: 44 });
        activeLink.getBoundingClientRect = () => ({ left: 460, right: 540, top: 0, bottom: 44, width: 80, height: 44 });
    });

    try {
        const tabs = document.querySelector('.section-tabs');
        const scroller = tabs.querySelector('.section-tabs__scroll');

        // Active tab was past the right edge (centre 500 vs scroller centre 160 -> clamped to maxScroll 280).
        assert.equal(scroller.scrollLeft, 280);
        assert.equal(tabs.classList.contains('has-overflow-start'), true);
        assert.equal(tabs.classList.contains('has-overflow-end'), false);

        // Scroll to the middle: both edge cues active.
        scroller.scrollLeft = 120;
        scroller.dispatchEvent(new dom.window.Event('scroll'));
        assert.equal(tabs.classList.contains('has-overflow-start'), true);
        assert.equal(tabs.classList.contains('has-overflow-end'), true);

        // Scroll back to start: only trailing cue active.
        scroller.scrollLeft = 0;
        scroller.dispatchEvent(new dom.window.Event('scroll'));
        assert.equal(tabs.classList.contains('has-overflow-start'), false);
        assert.equal(tabs.classList.contains('has-overflow-end'), true);

        // When tabs fit without overflow, both cues clear.
        Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 320 });
        scroller.dispatchEvent(new dom.window.Event('scroll'));
        assert.equal(tabs.classList.contains('has-overflow-start'), false);
        assert.equal(tabs.classList.contains('has-overflow-end'), false);
    } finally {
        dom.window.close();
    }
});

const EN_EXPLORE_ITEMS = [
    ['collection-overview', 'Collection overview'],
    ['entity-networks', 'Entity networks'],
    ['spatial-exploration', 'Spatial exploration'],
    ['topic-modelling', 'Topic modelling'],
    ['words-over-time', 'Words over time'],
    ['comparison', 'Compare newspapers'],
    ['press-language', 'Languages'],
    ['sentiment-analysis', 'Sentiment analysis'],
    ['islamic-publications', 'Islamic publications'],
    ['audiovisual', 'Audiovisual'],
    ['references_visualisations', 'References'],
];

const FR_EXPLORE_ITEMS = [
    ['vue-d-ensemble', 'Vue d’ensemble de la collection'],
    ['reseaux-entites', 'Réseaux d’entités'],
    ['exploration-spatiale', 'Exploration spatiale'],
    ['topic-modelling', 'Modélisation thématique'],
    ['mots-dans-le-temps', 'Mots dans le temps'],
    ['comparaison', 'Comparer les journaux'],
    ['langue-presse', 'Langues'],
    ['analyse-sentiment', 'Analyse de sentiment'],
    ['periodiques-islamiques', 'Publications islamiques'],
    ['audiovisuel', 'Audiovisuel'],
    ['references_visualisations', 'Références'],
];

function injectExploreMenu(document, sitePrefix, topSlug, topLabel, entries) {
    const ul = document.querySelector('.main-navigation ul.navigation');
    const li = document.createElement('li');
    const topLink = document.createElement('a');
    topLink.href = `${sitePrefix}/page/${topSlug}`;
    topLink.textContent = topLabel;
    const sub = document.createElement('ul');
    for (const [slug, label] of entries) {
        const subLi = document.createElement('li');
        const a = document.createElement('a');
        a.href = `${sitePrefix}/page/${slug}`;
        a.textContent = label;
        subLi.appendChild(a);
        sub.appendChild(subLi);
    }
    li.append(topLink, sub);
    ul.prepend(li);
}

test('Explorer dropdown is visually grouped in current page order on EN and FR sites, desktop and drawer alike', () => {
    const en = navigated('item.en', (dom) => {
        injectExploreMenu(dom.window.document, '/s/westafrica', 'explore', 'Explore', EN_EXPLORE_ITEMS);
    });
    try {
        const { document } = en;
        const desktopSub = document.querySelector('.main-navigation .nav-menu > li > ul');
        const drawerSub = document.querySelector('#menu-drawer .navigation > li > ul');

        for (const sub of [desktopSub, drawerSub]) {
            assert.equal(sub.classList.contains('nav-menu__panel--grouped'), true);
            assert.deepEqual(
                [...sub.querySelectorAll(':scope > li > a')].map((a) => a.textContent.trim()),
                EN_EXPLORE_ITEMS.map(([, label]) => label),
                'every link stays in its exact current page order',
            );
            assert.deepEqual(
                [...sub.querySelectorAll(':scope > li.nav-group-start')].map((li) => [
                    li.querySelector('.nav-group-label').textContent.trim(),
                    li.querySelector(':scope > a').textContent.trim(),
                ]),
                [
                    ['Overview', 'Collection overview'],
                    ['Entities & geography', 'Entity networks'],
                    ['Themes & words', 'Topic modelling'],
                    ['Comparisons, language & sentiment', 'Compare newspapers'],
                    ['Publications, audiovisual & references', 'Islamic publications'],
                ],
            );
        }

        // Other dropdowns (Browse, Exhibits, About) stay untouched.
        assert.equal(document.querySelectorAll('.main-navigation .nav-menu__panel--grouped').length, 1);

        // Keyboard submenu button and Escape still work on the grouped Explorer item.
        const exploreItem = desktopSub.parentElement;
        const exploreBtn = exploreItem.querySelector('.submenu-btn');
        exploreBtn.click();
        assert.equal(exploreItem.classList.contains('open'), true);
        assert.equal(exploreBtn.getAttribute('aria-expanded'), 'true');
        exploreItem.dispatchEvent(new en.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.equal(exploreItem.classList.contains('open'), false);
        assert.equal(document.activeElement, exploreBtn);
    } finally {
        en.dom.window.close();
    }

    const fr = navigated('item.fr', (dom) => {
        const nav = dom.window.document.querySelector('.main-navigation');
        nav.dataset.exploreGroupOverview = 'Vue d’ensemble';
        nav.dataset.exploreGroupEntities = 'Entités et géographie';
        nav.dataset.exploreGroupThemes = 'Thèmes et mots';
        nav.dataset.exploreGroupComparisons = 'Comparaisons, langue et sentiment';
        nav.dataset.exploreGroupSources = 'Publications, audiovisuel et références';
        injectExploreMenu(dom.window.document, '/s/afrique_ouest', 'visualisations', 'Explorer', FR_EXPLORE_ITEMS);
    });
    try {
        const { document } = fr;
        const desktopSub = document.querySelector('.main-navigation .nav-menu > li > ul');
        assert.equal(desktopSub.classList.contains('nav-menu__panel--grouped'), true);
        assert.deepEqual(
            [...desktopSub.querySelectorAll(':scope > li > a')].map((a) => a.textContent.trim()),
            FR_EXPLORE_ITEMS.map(([, label]) => label),
        );
        assert.deepEqual(
            [...desktopSub.querySelectorAll(':scope > li.nav-group-start > .nav-group-label')].map((el) => el.textContent.trim()),
            [
                'Vue d’ensemble',
                'Entités et géographie',
                'Thèmes et mots',
                'Comparaisons, langue et sentiment',
                'Publications, audiovisuel et références',
            ],
        );
    } finally {
        fr.dom.window.close();
    }
});

test('a non-IWAC Explore dropdown with only a few generic links is left ungrouped', () => {
    const { dom, document } = navigated('item.en', (dom) => {
        injectExploreMenu(dom.window.document, '/s/other', 'explore', 'Explore', [
            ['collections', 'Collections'],
            ['map', 'Map'],
            ['gallery', 'Gallery'],
        ]);
    });
    try {
        assert.equal(document.querySelectorAll('.nav-menu__panel--grouped').length, 0);
        assert.equal(document.querySelectorAll('.nav-group-label').length, 0);
    } finally {
        dom.window.close();
    }
});
