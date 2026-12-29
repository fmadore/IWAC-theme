'use strict';

// The masthead, section strip, drawer, theme toggle and language switcher, in
// a real browser with the real stylesheet: layout, focus and keyboard, which
// jsdom (test/navigation.test.js, test/interactions.test.js) cannot see.

const { test, expect } = require('@playwright/test');
const { openFixture, serveFixture, hasNoHorizontalScroll } = require('./fixtures');

const NARROW = [320, 390, 768];
const WIDE = [1024, 1440];

for (const width of [...NARROW, ...WIDE]) {
    test(`masthead and navigation fit at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        const { external } = await openFixture(page, 'item.en');
        expect(await hasNoHorizontalScroll(page)).toBe(true);

        const title = page.locator('.main-header__site-title a').first();
        await expect(title).toBeVisible();
        const box = await title.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);

        const toggle = page.locator('.main-navigation__toggle');
        const strip = page.locator('.main-navigation');
        if (width < 1024) {
            // Below $lg the drawer serves the navigation; the strip collapses
            // to its hairline rule, with none of its links showing.
            await expect(toggle).toBeVisible();
            await expect(strip.getByRole('link').first()).toBeHidden();
        } else {
            await expect(toggle).toBeHidden();
            await expect(strip.getByRole('link').first()).toBeVisible();
        }
        // The theme toggle stays reachable at every width.
        await expect(page.locator('[data-theme-toggle]')).toBeVisible();
        expect(external).toEqual([]);
    });
}

test('the drawer opens, traps focus, closes on Escape and hands focus back', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, 'item.en');
    const toggle = page.locator('.main-navigation__toggle');
    const drawer = page.locator('#menu-drawer');

    await toggle.click();
    await expect(drawer).toHaveClass(/toggled/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#content')).toHaveAttribute('inert', '');
    // Focus moved into the drawer… navigation.js retries it frame by frame
    // until the visibility transition lets it land, so wait rather than read
    // it once (WebKit in CI was still a frame short).
    await expect.poll(() => page.evaluate(() => document.getElementById('menu-drawer').contains(document.activeElement))).toBe(true);
    // …and Tab cannot leave it, either way round.
    for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.getElementById('menu-drawer').contains(document.activeElement))).toBe(true);
    }
    for (let i = 0; i < 5; i++) {
        await page.keyboard.press('Shift+Tab');
        expect(await page.evaluate(() => document.getElementById('menu-drawer').contains(document.activeElement))).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(drawer).not.toHaveClass(/toggled/);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
    await expect(page.locator('#content')).not.toHaveAttribute('inert', '');
});

test('the drawer resets when the viewport reaches the desktop breakpoint', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, 'item.en');
    await page.locator('.main-navigation__toggle').click();
    await expect(page.locator('#menu-drawer')).toHaveClass(/toggled/);
    await page.setViewportSize({ width: 1280, height: 844 });
    await expect(page.locator('#menu-drawer')).not.toHaveClass(/toggled/);
    await expect(page.locator('#content')).not.toHaveAttribute('inert', '');
    await expect(page.locator('.main-navigation').getByRole('link').first()).toBeVisible();
});

test('navigation and search work with JavaScript disabled', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await openFixture(page, 'item.en');
    const strip = page.locator('.main-navigation');
    await expect(strip.getByRole('link').first()).toBeVisible();
    await expect(page.locator('#fulltext-search')).toBeVisible();
    expect(await hasNoHorizontalScroll(page)).toBe(true);
    await context.close();
});

test('the section strip does not move when navigation.js adds the submenu toggles', async ({ browser }) => {
    // navigation.js runs from the end of <body>, after the strip has painted,
    // so what a reader sees first is the strip as the stylesheet alone lays it
    // out — the same as with JavaScript off. Every entry has to sit where it
    // will sit once the toggles are in, or each page load visibly jumps.
    const positions = async (javaScriptEnabled) => {
        const context = await browser.newContext({ javaScriptEnabled, viewport: { width: 1280, height: 900 } });
        const page = await context.newPage();
        await openFixture(page, 'item.en');
        const boxes = await page.locator('.main-navigation .navigation > li').evaluateAll(items => items.map(item => {
            const box = item.getBoundingClientRect();
            return [Math.round(box.left), Math.round(box.width)];
        }));
        await context.close();
        return boxes;
    };
    const before = await positions(false);
    expect(before.length).toBeGreaterThan(1);
    expect(await positions(true)).toEqual(before);
});

test('the theme toggle cycles and persists light and dark across a reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openFixture(page, 'item.en');
    const button = page.locator('[data-theme-toggle]');
    const body = page.locator('body');
    await expect(body).toHaveAttribute('data-theme-mode', 'system');
    const surface = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const lightSurface = await surface();

    await button.click();
    await expect(body).toHaveAttribute('data-theme-mode', 'light');
    await button.click();
    await expect(body).toHaveAttribute('data-theme-mode', 'dark');
    await expect(body).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('[data-theme-status]')).not.toHaveText('');
    expect(await page.evaluate(() => localStorage.getItem('iwac-theme-preference'))).toBe('dark');
    const darkSurface = await surface();
    expect(darkSurface).not.toBe(lightSurface);

    // The head script applies the stored preference before first paint.
    await page.reload();
    await expect(body).toHaveAttribute('data-theme', 'dark');
    expect(await surface()).toBe(darkSurface);

    await button.click();
    await expect(body).toHaveAttribute('data-theme-mode', 'system');
    expect(await page.evaluate(() => localStorage.getItem('iwac-theme-preference'))).toBe(null);
});

test('the theme toggle still works when storage is blocked', async ({ page }) => {
    // What a private window or blocked site data does: every access throws.
    await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openFixture(page, 'item.en');
    const body = page.locator('body');
    await page.locator('[data-theme-toggle]').click();
    await expect(body).toHaveAttribute('data-theme-mode', 'light');
    await page.locator('[data-theme-toggle]').click();
    await expect(body).toHaveAttribute('data-theme', 'dark');
    expect(errors).toEqual([]);
});

test('the pre-paint script applies the system theme when storage is blocked', async ({ page }) => {
    // The inline script alone, with theme-toggle.js withheld: a throwing
    // localStorage must not skip the attributes (it did through 2.38).
    await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    const { url } = await serveFixture(page, 'item.en');
    // Withhold the script at the network rather than editing the page: a
    // route added later takes precedence over the fixture's catch-all.
    let withheld = 0;
    await page.route('**/theme-toggle.min.js', (route) => { withheld++; return route.abort(); });
    await page.goto(url, { waitUntil: 'load' });
    // At least once: Firefox and WebKit ask twice (preload scanner, then parser).
    expect(withheld, 'the page must request theme-toggle.min.js for this test to mean anything').toBeGreaterThan(0);
    const body = page.locator('body');
    await expect(body).toHaveAttribute('data-theme', 'dark');
    await expect(body).toHaveAttribute('data-theme-mode', 'system');
});

test('focusing the masthead after it slid away brings it back on screen (WCAG 2.4.11)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 700 });
    await openFixture(page, 'item.en');
    const header = page.locator('.main-header');
    // Scroll down in steps so the script sees a downward direction.
    for (const y of [200, 400, 600]) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await page.waitForTimeout(50);
    }
    await expect.poll(() => header.evaluate((el) => parseFloat(el.style.top) || 0)).toBeLessThan(0);
    const field = page.locator('.main-header input[type="text"]').first();
    await field.focus();
    await expect.poll(() => header.evaluate((el) => parseFloat(el.style.top) || 0)).toBe(0);
    await page.waitForTimeout(400); // the slide transition
    const box = await field.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    // Still there after another scroll down with focus in the field.
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(400);
    expect((await field.boundingBox()).y).toBeGreaterThanOrEqual(0);
});

test('pressing a submenu link with the mouse leaves the slid-away masthead where it is', async ({ page }) => {
    // A mouse press focuses the link (Chromium, Firefox). Restoring the
    // masthead on that focus slid the strip and its open submenu down under
    // the pointer before the release, so the click missed its entry.
    await page.setViewportSize({ width: 1440, height: 700 });
    await openFixture(page, 'item.en');
    const header = page.locator('.main-header');
    const top = () => header.evaluate((el) => parseFloat(el.style.top) || 0);
    for (const y of [200, 400, 600]) {
        await page.evaluate((offset) => window.scrollTo(0, offset), y);
        await page.waitForTimeout(50);
    }
    await expect.poll(top).toBeLessThan(0);
    await page.waitForTimeout(400); // the slide transition
    const collapsed = await top();

    // The pointer moves by coordinates: locator.hover() scrolls the target
    // into view first, and any scroll up brings the masthead back by design.
    const about = page.locator('.main-navigation .nav-menu > li', { hasText: 'About' }).first();
    const label = await about.locator('a').first().boundingBox();
    await page.mouse.move(label.x + label.width / 2, label.y + label.height / 2);
    const entry = about.locator('ul a').first();
    await expect.poll(async () => (await entry.boundingBox()) !== null).toBe(true);
    const before = await entry.boundingBox();
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(400);

    expect(await top()).toBe(collapsed);
    const after = await entry.boundingBox();
    expect(Math.abs(after.y - before.y)).toBeLessThan(1);
    await page.mouse.up();
});

test('the language switcher is a disclosure: click, Escape, focus back', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item.en');
    const toggle = page.locator('.language-switcher__toggle');
    const list = page.locator('.language-switcher__list');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(list).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(list).toBeVisible();
    const french = list.getByRole('link');
    await expect(french).toHaveAttribute('hreflang', /^fr/);

    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(list).toBeHidden();
    await expect(toggle).toBeFocused();
});

test('a finger opens a submenu on the desktop strip, and closes it (regression: the emulated hover opened it, the click closed it)', async ({ browser, browserName }) => {
    test.skip(browserName === 'firefox', 'Playwright has no touch context for Firefox on a desktop viewport');
    // A tablet on its side: a wide viewport with no mouse.
    const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    const page = await context.newPage();
    await openFixture(page, 'item.en');
    const button = page.locator('.main-navigation .submenu-btn').first();
    const submenu = button.locator('xpath=../ul');
    await expect(submenu).toBeHidden();
    await button.tap();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(submenu).toBeVisible();
    await button.tap();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(submenu).toBeHidden();
    await button.tap();
    await page.locator('#content h1').first().tap();
    await expect(submenu).toBeHidden();
    await context.close();
});

test('the open drawer reaches the bottom of the screen after the masthead moves (regression: a fixed inline height)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, 'item.en');
    await page.locator('.main-navigation__toggle').click();
    const drawer = page.locator('#menu-drawer');
    await expect(drawer).toHaveClass(/toggled/);
    const bottom = () => drawer.evaluate((element) => Math.round(element.getBoundingClientRect().bottom));
    await expect.poll(bottom).toBe(844);
    // The browser's address bar slides away.
    await page.setViewportSize({ width: 390, height: 900 });
    await expect.poll(bottom).toBe(900);
});

test("the browser's own bar takes the chosen theme's colour, before the page's scripts run", async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openFixture(page, 'item.en');
    // What the browser uses: the first theme-color whose media matches.
    const bar = () => page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')]
        .find((meta) => matchMedia(meta.getAttribute('media')).matches).content);
    const light = await bar();
    await page.locator('[data-theme-toggle]').click();
    await page.locator('[data-theme-toggle]').click();
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'dark');
    const dark = await bar();
    expect(dark).not.toBe(light);
    await page.route('**/theme-toggle.min.js', (route) => route.abort());
    await page.reload();
    expect(await bar()).toBe(dark);
});

test('a theme chosen in one tab reaches the other', async ({ context }) => {
    const tabs = [await context.newPage(), await context.newPage()];
    for (const tab of tabs) {
        await tab.emulateMedia({ colorScheme: 'light' });
        await openFixture(tab, 'item.en');
    }
    await tabs[0].evaluate(() => window.IWACTheme.set('dark'));
    await expect(tabs[1].locator('body')).toHaveAttribute('data-theme', 'dark');
});

for (const width of [320, 1280]) {
    test(`homepage shows a compact search loupe linking to #fulltext-search-hero instead of a second field (${width}px)`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openFixture(page, 'page-home.en');
        expect(await hasNoHorizontalScroll(page)).toBe(true);

        const jump = page.locator('.main-header [data-header-search-jump]');
        await expect(jump).toBeVisible();
        await expect(jump).toHaveAttribute('href', '#fulltext-search-hero');
        await expect(page.locator('.main-header #search-form')).toHaveCount(0);

        await jump.click();
        await expect(page.locator('#fulltext-search-hero')).toBeFocused();
    });
}

test('non-home 320px masthead collapses search to an accessible expandable toggle and expands cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await openFixture(page, 'item.en');
    expect(await hasNoHorizontalScroll(page)).toBe(true);

    const toggle = page.locator('[data-header-search-toggle]');
    const input = page.locator('#fulltext-search');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(input).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toBeVisible();
    await expect(input).toBeFocused();
    expect(await hasNoHorizontalScroll(page)).toBe(true);
    expect((await input.boundingBox()).width).toBeGreaterThan(180);

    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(input).toBeHidden();
    await expect(toggle).toBeFocused();

    // Standard phones show the inline field with no toggle button.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(toggle).toBeHidden();
    await expect(input).toBeVisible();
});

test('mobile section tabs reveal the active tab on load and show an overflow cue', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await openFixture(page, 'page-about.en', {
        html: (html) => html.replace(
            /(<nav class="section-tabs"[\s\S]*?<ul class="navigation">)/,
            '$1<li><a href="/s/westafrica/page/explore">Explore</a></li>'
            + '<li><a href="/s/westafrica/page/digital-humanities">Digital humanities</a></li>',
        ),
    });
    expect(await hasNoHorizontalScroll(page)).toBe(true);

    const state = await page.evaluate(() => {
        const tabs = document.querySelector('.section-tabs');
        const scroller = tabs.querySelector('.section-tabs__scroll');
        const active = scroller.querySelector('li.active > a');
        const scrollerRect = scroller.getBoundingClientRect();
        const activeRect = active.getBoundingClientRect();
        return {
            scrollLeft: scroller.scrollLeft,
            visible: activeRect.left >= scrollerRect.left - 1 && activeRect.right <= scrollerRect.right + 1,
            overflowStart: tabs.classList.contains('has-overflow-start'),
        };
    });
    expect(state.scrollLeft).toBeGreaterThan(0);
    expect(state.visible).toBe(true);
    expect(state.overflowStart).toBe(true);
});

test('Explorer dropdown groups links visually while preserving order, keyboard and viewport sizing', async ({ page }) => {
    const exploreMarkup = '<li><a href="/s/westafrica/page/explore">Explore</a><ul>'
        + '<li><a href="/s/westafrica/page/collection-overview">Collection overview</a></li>'
        + '<li><a href="/s/westafrica/page/entity-index-explorer">Entity index explorer</a></li>'
        + '<li><a href="/s/westafrica/page/entity-networks">Entity networks</a></li>'
        + '<li><a href="/s/westafrica/page/spatial-exploration">Spatial exploration</a></li>'
        + '<li><a href="/s/westafrica/page/topic-modelling">Topic modelling</a></li>'
        + '<li><a href="/s/westafrica/page/words-over-time">Words over time</a></li>'
        + '<li><a href="/s/westafrica/page/distinctive-words">Distinctive words</a></li>'
        + '<li><a href="/s/westafrica/page/comparison">Comparison</a></li>'
        + '<li><a href="/s/westafrica/page/press-language">Press language</a></li>'
        + '<li><a href="/s/westafrica/page/sentiment-analysis">Sentiment analysis</a></li>'
        + '<li><a href="/s/westafrica/page/islamic-publications">Islamic publications</a></li>'
        + '<li><a href="/s/westafrica/page/audiovisual">Audiovisual</a></li>'
        + '<li><a href="/s/westafrica/page/references_visualisations">References</a></li>'
        + '</ul></li>';

    await page.setViewportSize({ width: 1280, height: 700 });
    await openFixture(page, 'item.en', {
        html: (html) => html.replace('<ul class="navigation">', `<ul class="navigation">${exploreMarkup}`),
    });

    const exploreBtn = page.locator('.main-navigation .nav-menu > li').first().locator('.submenu-btn');
    await exploreBtn.focus();
    await page.keyboard.press('Enter');

    const panel = page.locator('.main-navigation .nav-menu__panel--grouped');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.nav-group-label')).toHaveCount(5);
    await expect(panel.locator('> li > a')).toHaveCount(13);
    const box = await panel.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    expect(box.y + box.height).toBeLessThanOrEqual(700);
    expect(await hasNoHorizontalScroll(page)).toBe(true);

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(exploreBtn).toBeFocused();
});
