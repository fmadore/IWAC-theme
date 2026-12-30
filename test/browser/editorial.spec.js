'use strict';

const { test, expect } = require('@playwright/test');
const { openFixture, hasNoHorizontalScroll } = require('./fixtures');

async function openEssay(page, locale) {
    await openFixture(page, 'page-about.' + locale);
    await page.locator('.blocks[data-editorial]').evaluate((blocks, lang) => {
        const grid = blocks.querySelector('.blocks-inner');
        const section = (name) => `<div class="block block-html grid-span-12 grid-position-auto">
            <div class="prose-split"><div class="prose-split__head"><h2>${name}</h2></div>
            <div class="prose-split__body"><p>${'Archive. '.repeat(130)}</p></div></div></div>`;
        const group = (html) => `<div class="block block-blockGroup block-group-grid grid-span-12">${html}</div>`;
        const intro = '<div class="block block-html grid-span-12 grid-position-auto"><p>Introduction</p></div>';
        const continuation = '<div class="block block-html grid-span-12 grid-position-auto"><h3>Alif</h3><p>Suite.</p></div>';
        const media = '<div class="block block-media"><div class="media-embed layout-horizontal attachment-count-2">'
            + '<div class="item resource">A</div><div class="item resource">B</div></div></div>';
        grid.innerHTML = group(intro) + group(section('Presse') + media + continuation)
            + group(section('Documents') + '<div class="block-carousel"></div>' + section('Sources'))
            + group(section('Archives') + '<aside><h2>Widget</h2></aside>');
        blocks.dataset.readingGuide = lang === 'fr' ? 'Sur cette page' : 'On this page';
    }, locale);
    await page.addScriptTag({ url: '/themes/IWAC-theme/asset/js/dist/reading-guide.min.js' });
}

test('editorial prose keeps its measure through nested groups and media, with equal gallery tracks', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await openEssay(page, 'en');
    const body = page.locator('.prose-split__body p').first();
    const next = page.locator('.block-html > h3 + p');
    const [first, second] = await Promise.all([body.boundingBox(), next.boundingBox()]);
    expect(Math.abs(first.x - second.x)).toBeLessThan(1);
    expect(Math.abs(first.width - second.width)).toBeLessThan(1);
    expect(Math.round(first.width)).toBeLessThanOrEqual(760);
    await expect(body).toHaveCSS('font-family', /Source Serif 4/);
    await expect(next).toHaveCSS('font-size', '19px');
    await expect(page.locator('.block-html > h3')).toHaveCSS('font-size', '24px');
    await expect(page.locator('.block-carousel')).toBeHidden();
    const gallery = page.locator('.media-embed');
    const row = await gallery.boundingBox();
    const last = await gallery.locator('.item').last().boundingBox();
    expect(last.width).toBeGreaterThan(row.width * 0.45);
    expect(Math.abs(last.x + last.width - row.x - row.width)).toBeLessThan(1);
});

test('the guide indexes only prose, follows the reader and folds on phones', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await openEssay(page, 'fr');
    const guide = page.locator('nav.reading-index');
    const links = guide.locator('a');
    await expect(links).toHaveCount(4);
    await expect(links.first()).toBeVisible();
    await links.nth(1).click();
    await expect(links.nth(1)).toHaveAttribute('aria-current', 'location');
    await expect(page.locator('.block-html h2').nth(1)).toBeInViewport();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.setViewportSize({ width: 320, height: 700 });
    await expect(links.first()).toBeHidden();
    const toggle = guide.locator('button, summary').first();
    await expect(toggle).toBeVisible();
    await toggle.press('Enter');
    await expect(links.first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(links.first()).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(page.locator('.block-html > h3 + p')).toHaveCSS('font-size', '17px');
    expect(await hasNoHorizontalScroll(page)).toBe(true);
});

test('one to three documents fill their row and a fourth document keeps horizontal navigation', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await openFixture(page, 'page-about.en');
    const track = page.locator('[data-carousel-track]');
    for (const count of [1, 2, 3, 4]) {
        await track.evaluate((el, total) => {
            const slide = el.querySelector('[data-carousel-slide]');
            el.replaceChildren(...Array.from({ length: total }, () => slide.cloneNode(true)));
        }, count);
        const sizes = await track.evaluate((el) => {
            const boxes = [...el.querySelectorAll('[data-carousel-slide]')].map(e => e.getBoundingClientRect());
            return { filled: boxes.at(-1).right - boxes[0].left, width: el.clientWidth, overflow: el.scrollWidth - el.clientWidth };
        });
        if (count < 4) {
            expect(Math.abs(sizes.filled - sizes.width)).toBeLessThan(2);
            expect(sizes.overflow).toBeLessThanOrEqual(1);
        } else {
            expect(sizes.overflow).toBeGreaterThan(0);
        }
    }
});
