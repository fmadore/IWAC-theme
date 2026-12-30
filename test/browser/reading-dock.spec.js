'use strict';

const { test, expect } = require('@playwright/test');
const { serveFixture, hasNoHorizontalScroll } = require('./fixtures');

async function serveEssay(page, locale, plate = '') {
    const labels = locale === 'fr'
        ? ['Sur cette page', 'Presse', 'Documents', 'Sources', 'Archives']
        : ['On this page', 'Press', 'Documents', 'Sources', 'Archives'];
    const [label, ...sections] = labels;
    const block = 'block block-html grid-span-12 grid-position-auto';
    const introduction = `<div class="${block}"><p>Introduction</p></div>`;
    const essay = sections.map((title, index) => `<div class="${block}">
        <h2>${title}</h2><p>${'Archive. '.repeat(310)}</p>
        ${index === 0 ? plate : ''}
    </div>`).join('');
    const script = '<script src="/themes/IWAC-theme/asset/js/dist/reading-guide.min.js"></script>';
    return serveFixture(page, 'page-about.' + locale, {
        html: html => html
            .replace('<div class="blocks" data-editorial>', `<div class="blocks" data-editorial data-reading-guide="${label}">`)
            .replace(/(<div class="blocks-inner[^>]*>)[\s\S]*?(?=<\/main>)/, `$1${introduction}${essay}</div></div>`)
            .replace('</body>', script + '</body>'),
    });
}

async function jumpTo(page, index) {
    await page.locator('#reading-section-' + index).evaluate(heading => {
        heading.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
}

function gapBelowHeader(target) {
    return target.evaluate(heading => heading.getBoundingClientRect().top
        - document.querySelector('.main-header').getBoundingClientRect().bottom);
}

test('the desktop guide moves from the introduction into the masthead and opens with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    const { url } = await serveEssay(page, 'en');
    await page.goto(url);
    const guide = page.getByRole('navigation', { name: 'On this page' });
    const mastheadGuide = page.locator('.main-header > .reading-index--docked');
    const toggle = guide.getByRole('button', { name: 'On this page' });
    const links = guide.getByRole('link');
    await expect(links.first()).toBeVisible();
    await expect(toggle).toBeHidden();

    await jumpTo(page, 3);
    await expect(mastheadGuide).toBeVisible();
    await expect(toggle).toBeInViewport();
    await expect(guide.locator('.reading-index__toggle-progress')).toHaveText('03/04');
    await expect(links.first()).toBeHidden();
    await toggle.evaluate(button => button.focus({ preventScroll: true }));
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(guide.getByRole('link', { name: 'Sources' })).toHaveAttribute('aria-current', 'location');
    await page.keyboard.press('Tab');
    await expect(links.first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(links.first()).toBeHidden();

    await page.keyboard.press('Enter');
    await guide.getByRole('link', { name: 'Archives' }).press('Enter');
    await expect(page).toHaveURL(/#reading-section-4$/);
    await expect(page.locator('#reading-section-4')).toBeInViewport();
    await expect.poll(() => gapBelowHeader(page.locator('#reading-section-4'))).toBeGreaterThanOrEqual(0);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
});

test('the French guide replaces mobile tabs until Back to top', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    const { url } = await serveEssay(page, 'fr');
    await page.goto(url);
    const tabs = page.locator('.section-tabs');
    const guide = page.getByRole('navigation', { name: 'Sur cette page' });
    const dock = page.locator('.main-header > .reading-index--docked');
    await expect(tabs).toBeVisible();
    await expect(guide.getByRole('button', { name: 'Sur cette page' })).toBeVisible();

    await jumpTo(page, 3);
    await expect(tabs).toBeHidden();
    await expect(dock).toBeVisible();
    await expect(dock.locator('.reading-index__toggle-progress')).toHaveText('03/04');
    const back = page.getByRole('button', { name: 'Haut de page' });
    await expect(back).toBeInViewport();
    expect(await hasNoHorizontalScroll(page)).toBe(true);

    await back.press('Enter');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(tabs).toBeVisible();
    await expect(dock).toHaveCount(0);
    await expect(page.locator('#content')).toBeFocused();
});

test('a generated deep link survives a late plate but releases the page on reader scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    // Disable native scroll anchoring so the test exercises the guide's own
    // correction even on engines that usually hold the heading in place.
    const { url } = await serveEssay(page, 'en',
        '<style>html { overflow-anchor: none; }</style><img id="late-plate" alt="" src="/files/slow.svg">');
    let releasePlate;
    const plateReady = new Promise(resolve => { releasePlate = resolve; });
    let plateRequested;
    const plateRequest = new Promise(resolve => { plateRequested = resolve; });
    await page.route('**/files/slow.svg', async route => {
        plateRequested();
        await plateReady;
        await route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"/>',
        });
    });
    const target = page.locator('#reading-section-3');
    try {
        await page.goto(url + '#reading-section-3', { waitUntil: 'domcontentloaded' });
        await plateRequest;
        await expect(page.locator('.main-header .reading-index__toggle-progress')).toHaveText('03/04');
        await expect.poll(() => gapBelowHeader(target)).toBeGreaterThanOrEqual(0);
    } finally {
        releasePlate();
    }
    await page.waitForLoadState('load');
    await expect.poll(() => gapBelowHeader(target)).toBeLessThan(80);
    await expect.poll(() => gapBelowHeader(target)).toBeGreaterThanOrEqual(0);

    await page.mouse.move(20, 350);
    await page.mouse.wheel(0, 800);
    await expect.poll(() => gapBelowHeader(target)).toBeLessThan(-600);
    await page.locator('#late-plate').evaluate(plate => {
        plate.style.height = '600px';
        return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    expect(await gapBelowHeader(target)).toBeLessThan(-300);
});
