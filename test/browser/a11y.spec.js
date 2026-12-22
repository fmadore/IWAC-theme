'use strict';

// Scoped axe checks (WCAG 2.0, 2.1 and 2.2, A and AA) on each surface, in both themes, plus
// the two user settings a stylesheet most often breaks: forced colours and
// enlarged text. Scoped, not whole-page: a finding names the component that
// owns it, and a surface without markup in the fixture cannot pass vacuously.

const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { openFixture, hasNoHorizontalScroll } = require('./fixtures');

// 2.2's one rule axe can check, target-size, is among them.
const WCAG_A_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const SURFACES = [
    // [fixture, width, scope selectors]
    ['item.en', 1280, ['.main-header', '.main-navigation', '#content', '.main-footer']],
    ['item.fr', 390, ['.main-header', '#content']],
    ['items-browse.en', 1280, ['#content']],
    // An authority record: the EU "AI generated" mark on a drafted description.
    ['item-authority.en', 1280, ['#content']],
    ['item-set.en', 1280, ['#linked-resources', '#item-set-resources']],
    ['page-about.en', 390, ['#content']],
    ['page-exhibit.en', 1280, ['#content']],
    // The plate page head with its crumb on a phone, and the longest title.
    ['page-exhibit.en', 390, ['#content']],
    ['page-overview.fr', 390, ['#content']],
    ['error-404.en', 1280, ['#content']],
    ['error-404.fr', 390, ['#content']],
    ['page-home.en', 1280, ['.banner', '#content']],
    ['page-home.en', 390, ['.banner', '#content']],
];

function summarize(violations) {
    return violations.map((violation) => `${violation.id} (${violation.impact}): ${violation.help}\n    `
        + violation.nodes.slice(0, 4)
            .map((node) => `${node.target.join(' ')}  ${(node.any[0] || node.all[0] || {}).message || ''}`)
            .join('\n    ')).join('\n');
}

// The dateline's middots are aria-hidden, decorative separators in the brand
// colour (~4.3:1 at 13px). WCAG 1.4.3 exempts pure decoration; WebKit's axe
// run measures them (the other engines report oklab colours as "incomplete").
const DECORATION = ['.item-dateline__sep'];

// About-page prose copied from the live site, whose links were pasted from
// Obsidian: each kept an aria-label holding its address, so its name is not its
// text (WCAG 2.5.3). An editor removes that in the page editor; the theme
// prints an HTML block as it is stored.
const isPastedLink = (violation, node) => violation.id === 'label-content-name-mismatch'
    && `${node.html} ${node.target}`.includes('data-tooltip-position=');

async function axe(page, include) {
    let builder = new AxeBuilder({ page }).withTags(WCAG_A_AA);
    for (const selector of DECORATION) builder = builder.exclude(selector);
    for (const selector of include) builder = builder.include(selector);
    return (await builder.analyze()).violations
        .map((violation) => ({ ...violation, nodes: violation.nodes.filter((node) => !isPastedLink(violation, node)) }))
        .filter((violation) => violation.nodes.length > 0);
}

for (const [name, width, include] of SURFACES) {
    for (const theme of ['light', 'dark']) {
        test(`axe: ${name} at ${width}px, ${theme}`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
            await openFixture(page, name);
            await expect(page.locator('body')).toHaveAttribute('data-theme', theme);
            for (const selector of include) {
                expect(await page.locator(selector).count(), `${selector} is on the page`).toBeGreaterThan(0);
            }
            const violations = await axe(page, include);
            expect(summarize(violations)).toBe('');
        });
    }
}

test('axe: the pager on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, 'items-browse.en');
    expect(await page.locator('.pagination').count()).toBeGreaterThan(0);
    expect(summarize(await axe(page, ['.pagination']))).toBe('');
});

test('axe: the open menu drawer', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openFixture(page, 'item.en');
    await page.locator('.main-navigation__toggle').click();
    await expect(page.locator('#menu-drawer')).toHaveClass(/toggled/);
    const violations = await axe(page, ['#menu-drawer']);
    expect(summarize(violations)).toBe('');
});

test('forced colours: the focus outline survives and the icon controls keep a visible glyph', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ forcedColors: 'active' });
    await openFixture(page, 'item.en');
    const toggle = page.locator('[data-theme-toggle]');
    await toggle.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(toggle).toBeFocused();
    const outline = await toggle.evaluate((element) => {
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(outline.style).not.toBe('none');
    expect(outline.width).toBeGreaterThan(0);
    // A Lucide mask paints with background-color; forced colours replace
    // backgrounds with Canvas unless the mixin's forced colour applies.
    const glyph = await page.locator('.theme-toggle__icon').evaluateAll((icons) => icons
        .filter((icon) => icon.getBoundingClientRect().width > 0)
        .map((icon) => ({ bg: getComputedStyle(icon).backgroundColor, canvas: getComputedStyle(document.body).backgroundColor })));
    expect(glyph.length).toBe(1);
    expect(glyph[0].bg).not.toBe(glyph[0].canvas);
});

// Core's advanced-search row buttons (application/view/common/advanced-search/
// properties.phtml:53 and :97 in Omeka S 4.2.1), copied as core prints them:
// no fixture renders that form, which only appears without IwacSearch.
const ADVANCED_SEARCH_BUTTONS = '<button type="button" class="add-value o-icon-add button" aria-label="Add new value" title="Add new value"></button>'
    + '<button type="button" class="o-icon-delete remove-value button" aria-label="Remove value" title="Remove value"></button>';

for (const forcedColors of ['none', 'active']) {
    test(`advanced search: the add and remove buttons draw a glyph (forced colours ${forcedColors})`, async ({ page, browserName }) => {
        test.skip(forcedColors === 'active' && browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.emulateMedia({ forcedColors });
        await openFixture(page, 'item.en');
        const glyphs = await page.evaluate((html) => {
            const host = document.createElement('div');
            host.innerHTML = html;
            document.querySelector('main').append(host);
            return [...host.querySelectorAll('button')].map((button) => {
                const before = getComputedStyle(button, '::before');
                return {
                    mask: before.maskImage || before.webkitMaskImage,
                    width: parseFloat(before.width),
                    ink: before.backgroundColor,
                    ground: getComputedStyle(button).backgroundColor,
                };
            });
        }, ADVANCED_SEARCH_BUTTONS);
        expect(glyphs.map((glyph) => glyph.mask)).toEqual([expect.stringContaining('plus.svg'), expect.stringContaining('x-close.svg')]);
        for (const glyph of glyphs) {
            expect(glyph.width).toBeGreaterThan(0);
            expect(glyph.ink).not.toBe(glyph.ground);
        }
    });
}

const enlarged = (scale) => ({ html: (html) => html.replace('</head>', `<style>html{font-size:${scale}%}</style></head>`) });
const masthead = (page) => page.evaluate(() => {
    const top = (selector) => document.querySelector(selector).getBoundingClientRect().top;
    const search = document.querySelector('.main-header__search-form').getBoundingClientRect();
    return { searchBelow: search.top >= document.querySelector('.main-navigation__toggle').getBoundingClientRect().bottom, searchWidth: search.width, menuTop: top('.main-navigation__toggle') };
});

// On a phone the masthead's one row (wordmark, search, language, theme, menu)
// stopped fitting once text was enlarged: 13px of sideways scroll at 150 %,
// 131px at 200 %, and at 200 % "Ouagadougou" alone outgrew the screen as an
// h1. Where the row no longer fits, the search box takes a row of its own.
for (const [width, scale] of [[320, 125], [390, 150], [390, 200], [600, 200]]) {
    test(`${scale}% text keeps the page within the viewport at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openFixture(page, 'item.en', enlarged(scale));
        expect(await hasNoHorizontalScroll(page)).toBe(true);
        const row = await masthead(page);
        expect(row.searchBelow).toBe(true);
        expect(row.searchWidth).toBeGreaterThan(width / 2);
    });
}

// …and only there: at the default size every phone keeps the single row.
for (const width of [320, 390]) {
    test(`default text keeps the one-row masthead at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openFixture(page, 'item.en');
        expect((await masthead(page)).searchBelow).toBe(false);
    });
}

test('the language list opens above the page in the two-row masthead', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await openFixture(page, 'item.en', enlarged(200));
    await page.locator('.language-switcher__toggle').click();
    const item = page.locator('.language-switcher__list a, .language-switcher__list button').last();
    await expect(item).toBeVisible();
    const box = await item.boundingBox();
    const hit = await page.evaluate(([x, y]) => {
        const el = document.elementFromPoint(x, y);
        return Boolean(el && el.closest('.language-switcher__list'));
    }, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(hit).toBe(true);
});

for (const width of [768, 1280]) {
    test(`200% text keeps the page within the viewport at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openFixture(page, 'item.en', { html: (html) => html.replace('</head>', '<style>html{font-size:200%}</style></head>') });
        expect(await hasNoHorizontalScroll(page)).toBe(true);
        const title = await page.locator('h1').first().boundingBox();
        expect(title.x).toBeGreaterThanOrEqual(0);
        expect(title.x + title.width).toBeLessThanOrEqual(width + 1);
    });
}
