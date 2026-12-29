'use strict';

// Browse layouts, masonry walls, the Linked resources pager, the citation
// panel and the carousel, laid out by a real engine with the real stylesheet.

const { test, expect } = require('@playwright/test');
const { openFixture, serveFixture, hasNoHorizontalScroll } = require('./fixtures');

/** Boxes of the visible elements matching `selector`. */
function boxes(page, selector) {
    return page.locator(selector).evaluateAll((elements) => elements
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map(({ x, y, width, height }) => ({ x, y, width, height })));
}

function overlaps(list) {
    for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
            const a = list[i];
            const b = list[j];
            if (a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width && a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height) {
                return [a, b];
            }
        }
    }
    return null;
}

test('browse: the grid is packed without overlaps, the list toggle swaps layouts in place', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'items-browse.en');
    const cards = '.resources .resource';
    const grid = page.locator('[data-view="grid"]');
    const list = page.locator('[data-view="list"]');
    await expect(grid).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.resources')).toHaveClass(/resource-grid/);

    const gridBoxes = await boxes(page, cards);
    expect(gridBoxes.length).toBeGreaterThan(1);
    expect(overlaps(gridBoxes)).toBeNull();
    // More than one column: masonry (or the CSS-columns fallback) is laid out.
    expect(new Set(gridBoxes.map((box) => Math.round(box.x))).size).toBeGreaterThan(1);

    const historyLength = await page.evaluate(() => history.length);
    await list.focus();
    await page.keyboard.press('Enter');
    await expect(list).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.resources')).toHaveClass(/resource-list/);
    await expect(list).toBeFocused();
    expect(new URL(page.url()).searchParams.get('view')).toBe('list');
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    const listBoxes = await boxes(page, cards);
    expect(overlaps(listBoxes)).toBeNull();
    // One column: every card starts at the same x.
    expect(new Set(listBoxes.map((box) => Math.round(box.x))).size).toBe(1);

    await grid.click();
    await expect(page.locator('.resources')).toHaveClass(/resource-grid/);
    expect(overlaps(await boxes(page, cards))).toBeNull();
});

test('browse fits a phone without horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openFixture(page, 'items-browse.en');
    expect(await hasNoHorizontalScroll(page)).toBe(true);
    expect(overlaps(await boxes(page, '.resources .resource'))).toBeNull();
});

test('browse card titles are the cards\' heading: larger than the description, aligned with the tags (regression: styled through a .title that is never printed)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'items-browse.en');
    for (const view of ['grid', 'list']) {
        if (view === 'list') {
            await page.locator('[data-view="list"]').click();
            await expect(page.locator('.resources')).toHaveClass(/resource-list/);
        }
        const cards = await page.locator('.resources .resource:has(.resource__meta > .description)').evaluateAll((elements) => elements.map((card) => {
            const title = card.querySelector('.resource__meta > a');
            const description = card.querySelector('.resource__meta > .description');
            const tags = card.querySelector('.resource__content > :first-child:not(.resource__meta)');
            return {
                title: parseFloat(getComputedStyle(title).fontSize),
                description: parseFloat(getComputedStyle(description).fontSize),
                titleX: Math.round(title.getBoundingClientRect().left),
                tagsX: tags ? Math.round(tags.getBoundingClientRect().left) : null,
            };
        }));
        expect(cards.length, view).toBeGreaterThan(0);
        for (const card of cards) {
            expect(card.title, view).toBeGreaterThan(card.description);
            if (card.tagsX !== null) expect(card.titleX, view).toBe(card.tagsX);
        }
    }
});

test('a browse card sets its label, title and text apart', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'items-browse.en');
    const card = page.locator('.resource-grid .resource', { has: page.locator('.description') }).first();
    const box = (selector) => card.locator(selector).boundingBox();
    const [tags, title, text] = [await box('.resource-tags'), await box('.resource__meta > a'), await box('.description')];
    expect(title.y - (tags.y + tags.height)).toBeGreaterThanOrEqual(8);
    expect(text.y - (title.y + title.height)).toBeGreaterThanOrEqual(4);
});

test('browse grid cards do not overlap when the masonry script is blocked', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const served = await serveFixture(page, 'items-browse.en');
    // Registered after serveFixture's catch-all, so it wins for this file.
    await page.route('**/minimasonry.min.js', (route) => route.abort());
    await page.goto(served.url, { waitUntil: 'load' });
    const resources = page.locator('.resources');
    await expect(resources).toHaveClass(/resource-grid/);
    expect(await resources.getAttribute('data-masonry-ready')).toBeNull();
    const gridBoxes = await boxes(page, '.resources .resource');
    expect(gridBoxes.length).toBeGreaterThan(1);
    expect(overlaps(gridBoxes)).toBeNull();
    expect(new Set(gridBoxes.map((box) => Math.round(box.x))).size).toBeGreaterThan(1);
    // The list toggle still works without it, and back.
    await page.locator('[data-view="list"]').click();
    await expect(resources).toHaveClass(/resource-list/);
    expect(new Set((await boxes(page, '.resources .resource')).map((box) => Math.round(box.x))).size).toBe(1);
    await page.locator('[data-view="grid"]').click();
    await expect(resources).toHaveClass(/resource-grid/);
    expect(overlaps(await boxes(page, '.resources .resource'))).toBeNull();
});

test('a masonry Media block fills its row in several columns (regression: 2.27.1 one-column strip)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'page-exhibit.en');
    const walls = page.locator('.layout-masonry');
    expect(await walls.count()).toBeGreaterThan(0);
    for (let i = 0; i < await walls.count(); i++) {
        const wall = walls.nth(i);
        const cardBoxes = await wall.locator(':scope > *').evaluateAll((elements) => elements
            .map((element) => element.getBoundingClientRect())
            .filter((rect) => rect.width > 0)
            .map(({ x, y, width, height }) => ({ x, y, width, height })));
        expect(overlaps(cardBoxes)).toBeNull();
        if (cardBoxes.length > 1) {
            expect(new Set(cardBoxes.map((box) => Math.round(box.x))).size).toBeGreaterThan(1);
        }
    }
});

test('Linked resources: an AJAX page turn keeps keyboard focus in the listing and updates the address', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item-set.en');
    const ledger = page.locator('#item-set-resources');
    const rows = () => ledger.locator('.linked-resources-table tbody tr').evaluateAll((trs) => trs.map((tr) => tr.dataset.title));
    const before = await rows();
    // A full load would drop this; a same-document swap keeps it.
    await page.evaluate(() => { window.__sameDocument = true; });
    const sameDocument = () => page.evaluate(() => window.__sameDocument === true);

    const next = ledger.locator('.linked-footer a.pagination-nav.next');
    await next.focus();
    await page.keyboard.press('Enter');
    await expect.poll(rows).not.toEqual(before);

    // No reload: the swap happened in place, and the address names page 2.
    expect(await sameDocument()).toBe(true);
    expect(new URL(page.url()).searchParams.get('page')).toBe('2');
    // The activated link was replaced; focus resumes inside the same listing,
    // not on <body> at the top of the page.
    expect(await page.evaluate(() => {
        const root = document.getElementById('item-set-resources');
        return root.contains(document.activeElement) || root === document.activeElement;
    })).toBe(true);
    await expect(page.locator('#item-set-resources')).not.toHaveAttribute('aria-busy', 'true');

    // Back restores the first page without a reload.
    await page.goBack();
    await expect.poll(rows).toEqual(before);
    expect(await sameDocument()).toBe(true);
});

test('Back reloads the page when the listing cannot be fetched (regression: the address moved, the rows did not)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { url } = await openFixture(page, 'item-set.en');
    const ledger = page.locator('#item-set-resources');
    const rows = () => ledger.locator('.linked-resources-table tbody tr').evaluateAll((trs) => trs.map((tr) => tr.dataset.title));
    const first = await rows();
    await ledger.locator('.linked-footer a.pagination-nav.next').click();
    await expect.poll(rows).not.toEqual(first);
    await page.evaluate(() => { window.__sameDocument = true; });
    // From here every AJAX answer is an error; whole pages still load.
    await page.route('**/*', async (route) => {
        const headers = await route.request().allHeaders();
        return headers['x-requested-with'] ? route.fulfill({ status: 500, body: '' }) : route.fallback();
    });
    await page.goBack();
    await expect.poll(() => page.evaluate(() => window.__sameDocument === undefined).catch(() => false)).toBe(true);
    await expect.poll(rows).toEqual(first);
    expect(page.url()).toBe(url);
});

test('Linked resources: visiting fetches nothing more; reaching for Next does', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const asked = [];
    page.on('request', (request) => { if (request.headers()['x-requested-with']) asked.push(new URL(request.url()).search); });
    await openFixture(page, 'item-set.en');
    await page.waitForTimeout(700);
    expect(asked).toEqual([]);
    await page.locator('#item-set-resources .linked-footer a.pagination-nav.next').hover();
    await expect.poll(() => asked).toEqual(['?page=2']);
});

test('Linked resources: the clear button empties the search without leaving the field', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, 'item-set.en');
    const block = page.locator('#linked-resources');
    const input = block.locator('.linked-resources__search-input');
    const clear = block.locator('.linked-resources__clear');
    await expect(clear).toBeHidden();
    // The search the pause sends stays unanswered: its reply replaced the
    // button between two steps of this test, about one run in five.
    await page.route((url) => url.searchParams.has('lr_q'), () => {});
    await input.fill('ramadan');
    await expect(clear).toBeVisible();
    const target = await clear.boundingBox();
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(24);
    await clear.click();
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect(clear).toBeHidden();
});

for (const width of [390, 1280]) test(`browse: the heading stands clear of the breadcrumb and the controls share one height (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openFixture(page, 'items-browse.en');
    const gap = await page.evaluate(() => {
        const heading = document.querySelector('#content > h1').getBoundingClientRect();
        const above = [...document.querySelectorAll('.breadcrumbs, .main-navigation, .main-header')]
            .map((element) => element.getBoundingClientRect()).filter((box) => box.height && box.bottom <= heading.top + 1);
        return heading.top - Math.max(...above.map((box) => box.bottom));
    });
    expect(gap).toBeGreaterThanOrEqual(16);
    const heights = await boxes(page, '.browse-controls select, .browse-controls button[type=submit]');
    expect(heights.length).toBeGreaterThan(1);
    const all = heights.map((box) => box.height);
    expect(Math.max(...all) - Math.min(...all), all.join(', ')).toBeLessThanOrEqual(1);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
});

test('the pager reaches the first and last pages from $sm up', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'items-browse.en');
    const last = page.locator('.pagination a.last').first();
    await expect(last).toBeVisible();
    await expect(last).toHaveAccessibleName('Last page');
    expect(new URL(await last.evaluate((link) => link.href)).searchParams.get('page')).toBe('3');
    const arrows = await boxes(page, '.pagination:first-of-type .pagination-nav');
    expect(overlaps(arrows)).toBe(null);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(last).toBeHidden();
    await expect(page.locator('.pagination a.next').first()).toBeVisible();
});

for (const width of [320, 1280]) test(`the 404 page offers a search, the browse page and the homepage (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openFixture(page, 'error-404.en');
    const error = page.locator('.error-page');
    await expect(error.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(error.getByRole('search').getByRole('textbox')).toBeVisible();
    const targets = await error.locator('a').evaluateAll((links) => links.map((link) => new URL(link.href).pathname));
    expect(targets).toEqual(['/s/westafrica/page/browse', '/s/westafrica']);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
    // The language can be changed here too, to the other site's homepage.
    await page.locator('.language-switcher__toggle').click();
    await expect(page.locator('.language-switcher__link[hreflang="fr"]')).toHaveAttribute('href', '/s/afrique_ouest');
    await page.keyboard.press('Escape');
    const [heading, search] = [await error.locator('h1').boundingBox(), await error.getByRole('search').boundingBox()];
    expect(Math.abs(heading.x - search.x), 'one left edge').toBeLessThanOrEqual(1);
});

test('Linked resources: the search glyph takes the text colour in dark mode (regression: a black <img>)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await openFixture(page, 'item-set.en');
    const icon = page.locator('#item-set-resources .linked-resources__search-icon');
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    const { tag, mask, ink, muted } = await icon.evaluate((element) => {
        const style = getComputedStyle(element);
        const probe = document.createElement('i');
        probe.style.color = 'var(--muted)';
        document.body.append(probe);
        return {
            tag: element.tagName,
            mask: style.maskImage || style.webkitMaskImage,
            ink: style.backgroundColor,
            muted: getComputedStyle(probe).color,
        };
    });
    expect(tag).toBe('SPAN');
    expect(mask).toContain('search.svg');
    expect(ink).toBe(muted);
});

test('Linked resources on a phone: meta lines carry no orphan dot, empty cells take no row', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, 'item-set.en');
    const cells = await page.locator('#item-set-resources .linked-resources-table__cell--type, #item-set-resources .linked-resources-table__cell--date')
        .evaluateAll((list) => list.map((cell) => ({
            before: getComputedStyle(cell, '::before').content,
            empty: cell.children.length === 0,
            display: getComputedStyle(cell).display,
        })));
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
        expect(cell.before).toBe('none');
        if (cell.empty) expect(cell.display).toBe('none');
    }
});

test('the citation panel: arrow keys move between styles, Copy reports its result', async ({ page, browserName }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item.en');
    // IWAC-SEO enqueues citation.js on the live site; the fixture page does not.
    await page.addScriptTag({ url: '/themes/IWAC-theme/asset/js/dist/citation.min.js' });
    await page.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));

    const panel = page.locator('.citation');
    const tabs = panel.getByRole('tab');
    expect(await tabs.count()).toBeGreaterThan(1);
    const first = tabs.nth(0);
    const second = tabs.nth(1);
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await expect(second).toBeFocused();
    await expect(panel.locator('[data-citation-panel]:visible')).toHaveCount(1);
    await expect(panel.locator(`[data-citation-panel="${await second.getAttribute('data-citation-style')}"]`)).toBeVisible();

    if (browserName === 'chromium') {
        await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    }
    await panel.getByRole('button', { name: /Copy/ }).click();
    // Copied, or — where the clipboard is refused — the citation selected
    // with instructions. Either way the reader is told.
    await expect(panel.locator('.citation__status')).not.toHaveText('');
});

test('the carousel does not rotate on its own under reduced motion', async ({ browser }) => {
    for (const reducedMotion of ['reduce', 'no-preference']) {
        const context = await browser.newContext({ reducedMotion, viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        await openFixture(page, 'page-about.en');
        const toggle = page.locator('.carousel [data-label-play]');
        await expect(toggle).toBeVisible();
        const label = toggle.locator('.carousel__btn-label');
        if (reducedMotion === 'reduce') {
            await expect(label).toHaveText('Start automatic slideshow');
        } else {
            await expect(label).toHaveText('Stop automatic slideshow');
        }
        await context.close();
    }
});

test('an autoplay tick moves the carousel track, never the page (regression: #37)', async ({ page }) => {
    // The fixture rotates every 5s; Playwright's clock fires the tick without
    // waiting it out. The smooth scroll itself still runs in real time.
    await page.clock.install();
    await page.setViewportSize({ width: 390, height: 600 });
    await openFixture(page, 'page-about.en');
    const toggle = page.locator('.carousel [data-label-play] .carousel__btn-label');
    await expect(toggle).toHaveText('Stop automatic slideshow');
    const track = page.locator('[data-carousel-track]');
    expect(await track.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    expect(await track.evaluate((element) => element.scrollLeft)).toBe(0);

    // Read past the carousel: its bottom edge above the top of the viewport.
    // The fixture ends soon after it, so give the page room to scroll.
    await page.evaluate(() => { document.body.style.paddingBottom = '200vh'; });
    const below = await track.evaluate((element) => element.getBoundingClientRect().bottom + window.scrollY + 200);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), below);
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBeGreaterThan(0);
    expect(await track.evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThan(0);

    await page.clock.runFor(5000);
    await expect.poll(() => track.evaluate((element) => Math.abs(element.scrollLeft))).toBeGreaterThan(0);
    // Let the smooth scroll finish before reading the page position.
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
});

// ---- Ruled sections, asymmetric prose split, calibrated reading measure ----

test('headed HTML block places h2 in a left rail beside one unbroken prose column and stacks on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFixture(page, 'page-home.en');
    const split = page.locator('.block-html .prose-split');
    await expect(split).toHaveCount(1);
    const wide = await split.evaluate((element) => {
        const head = element.querySelector('.prose-split__head').getBoundingClientRect();
        const body = element.querySelector('.prose-split__body').getBoundingClientRect();
        const paragraphs = [...element.querySelectorAll('.prose-split__body p')];
        const lefts = new Set(paragraphs.flatMap((p) => [...p.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.left))));
        return {
            headLeft: Math.round(head.left),
            headRight: Math.round(head.right),
            headTop: Math.round(head.top),
            bodyLeft: Math.round(body.left),
            bodyTop: Math.round(body.top),
            bodyWidth: Math.round(body.width),
            columnCount: lefts.size,
        };
    });
    // Heading sits in the left rail; body flows to its right in ONE unbroken column capped at --measure-base (~840px).
    expect(wide.bodyLeft).toBeGreaterThan(wide.headRight);
    expect(Math.abs(wide.bodyTop - wide.headTop)).toBeLessThanOrEqual(8);
    expect(wide.columnCount).toBe(1);
    expect(wide.bodyWidth).toBeLessThanOrEqual(845);
    expect(wide.bodyWidth).toBeGreaterThan(600);

    await page.setViewportSize({ width: 390, height: 844 });
    const narrow = await split.evaluate((element) => {
        const head = element.querySelector('.prose-split__head').getBoundingClientRect();
        const body = element.querySelector('.prose-split__body').getBoundingClientRect();
        return { headBottom: Math.round(head.bottom), bodyTop: Math.round(body.top) };
    });
    expect(narrow.bodyTop).toBeGreaterThanOrEqual(narrow.headBottom);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
});

test('guide sections align across groups and stack in partial-width groups', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFixture(page, 'page-home.en');
    await page.locator('.blocks-inner').evaluate((grid) => {
        const section = grid.querySelector('.prose-split').outerHTML;
        const group = (span, content) => `<div class="block block-blockGroup block-group-grid grid-span-${span}">
            <div class="block block-html grid-span-12">${content}</div></div>`;
        grid.innerHTML = group(12, section + section) + group(12, section) + group(6, section);
    });
    const [first, second, single, narrow] = await boxes(page, '.blocks-inner .prose-split__body');
    expect(first.x).toBe(second.x);
    expect(first.x).toBe(single.x);
    expect(narrow.x).toBeLessThan(single.x);
});

test('illustrated groups align continuation text and keep portraits paired with biographies', async ({ page }) => {
    await openFixture(page, 'page-home.en');
    // Reproduce core page-grid.css, loaded after the theme on public pages.
    await page.addStyleTag({ content: `
        .grid-template-columns-12 { grid-template-columns: repeat(12, 1fr) }
        .block-group-grid { display: grid; grid-template-columns: inherit }
        .grid-span-12 { grid-column-end: span 12 }
        .grid-span-9 { grid-column-end: span 9 }
        .grid-span-4 { grid-column-end: span 4 }
        .grid-span-3 { grid-column-end: span 3 }
        .grid-span-2 { grid-column-end: span 2 }
    ` });
    await page.locator('.blocks-inner').evaluate((grid) => {
        grid.classList.add('grid-template-columns-12');
        const pair = '<div class="block block-asset grid-position-auto grid-span-2">Portrait</div>'
            + '<div class="block block-html grid-position-auto grid-span-4"><h3>Name</h3>Bio</div>';
        grid.innerHTML = `<div class="block block-blockGroup block-group-grid grid-span-12">
            <div class="block block-asset grid-position-auto grid-span-3">Photos</div>
            <div class="block block-html grid-position-auto grid-span-9"><p>History</p></div>
            <div class="block block-html grid-position-auto grid-span-12"><p>Continuation</p></div>
            ${pair}${pair}</div>`;
    });
    for (const width of [1440, 1024, 390]) {
        await page.setViewportSize({ width, height: 900 });
        const [photos, history, rest, first, bio, second] = await boxes(page, '.block-group-grid > .block');
        expect(rest.x).toBe(history.x);
        expect(rest.width).toBe(history.width);
        expect(history.x > photos.x).toBe(width !== 390);
        expect(first.y === bio.y).toBe(width !== 390);
        expect(second.y).toBeGreaterThan(first.y);
    }
});

test('unheaded prose blocks, AI summaries and footer legal copy stay in one calibrated column', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFixture(page, 'page-about.en');
    const steps = page.locator('.blocks-inner > .block-html').filter({ has: page.locator('ol') });
    await expect(steps).toHaveCount(1);
    await expect(steps.locator('.prose-split')).toHaveCount(0);
    const widths = await steps.evaluate((block) => ({
        block: block.getBoundingClientRect().width,
        paragraphs: [...block.querySelectorAll('p')].map((p) => p.getBoundingClientRect().width),
    }));
    expect(widths.paragraphs.length).toBeGreaterThan(1);
    for (const width of widths.paragraphs) {
        expect(width).toBeLessThanOrEqual(845);
        expect(width).toBeLessThan(widths.block);
    }

    // Item page: AI summary and footer copyright stay single-column at --measure-base.
    await openFixture(page, 'item.en');
    const itemMeasures = await page.evaluate(() => {
        const ai = document.querySelector('[data-property-term="bibo:shortDescription"] > dd');
        const copy = document.querySelector('.main-footer__copyright');
        return {
            aiColCount: getComputedStyle(ai).columnCount,
            aiColWidth: getComputedStyle(ai).columnWidth,
            aiWidth: Math.round(ai.getBoundingClientRect().width),
            copyColCount: getComputedStyle(copy).columnCount,
            copyWidth: Math.round(copy.getBoundingClientRect().width),
        };
    });
    expect(itemMeasures.aiColCount).toBe('auto');
    expect(itemMeasures.aiColWidth).toBe('auto');
    expect(itemMeasures.aiWidth).toBeLessThanOrEqual(845);
    expect(itemMeasures.copyColCount).toBe('auto');
    expect(itemMeasures.copyWidth).toBeLessThanOrEqual(845);
});

test('page blocks are ruled sections on one flat surface, not cards', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'page-about.en');
    const blocks = await page.locator('.blocks-inner > .block').evaluateAll((elements) => elements.map((element) => {
        const style = getComputedStyle(element);
        return {
            cls: element.className,
            ruleTop: `${style.borderTopWidth} ${style.borderTopStyle}`,
            bg: style.backgroundColor,
            shadow: style.boxShadow,
            radius: style.borderTopLeftRadius,
            paddingInline: style.paddingLeft,
        };
    }));
    for (const block of blocks) {
        expect(block.bg, block.cls).toBe('rgba(0, 0, 0, 0)');
        expect(block.shadow, block.cls).toBe('none');
        expect(block.radius, block.cls).toBe('0px');
        expect(block.paddingInline, block.cls).toBe('0px');
    }
    // The title opens the page (as the plate here); the section under it
    // does not open on a rule against it; every later section opens on the
    // 2px ink rule.
    expect(blocks[1].ruleTop).toBe('0px none');
    expect(blocks[2].ruleTop).toBe('2px solid');
    // One flat --surface: the body paints it, nothing between it and the blocks.
    const ground = await page.evaluate(() => {
        const probe = document.createElement('i');
        probe.style.color = 'var(--surface)';
        document.body.append(probe);
        return {
            body: getComputedStyle(document.body).backgroundColor,
            surface: getComputedStyle(probe).color,
            main: getComputedStyle(document.querySelector('#content')).backgroundColor,
        };
    });
    expect(ground.body).toBe(ground.surface);
    expect(ground.main).toBe('rgba(0, 0, 0, 0)');
});

test('a carousel further down a page opens on one rule, not two (regression: section rule + its own)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'page-about.en');
    const rules = await page.locator('.blocks-inner > .block-carousel:not(:first-child)').evaluateAll((elements) => elements.map((block) => ({
        block: getComputedStyle(block).borderTopWidth,
        carousel: getComputedStyle(block.querySelector(':scope > .carousel')).borderTopWidth,
    })));
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
        expect(rule.block).toBe('2px');
        expect(rule.carousel).toBe('0px');
    }
    // The space under an asset block is the block's alone.
    const assetMargins = await page.locator('.block-asset > .assets').evaluateAll((elements) => elements.map((element) => getComputedStyle(element).marginBottom));
    expect(assetMargins.length).toBeGreaterThan(0);
    for (const margin of assetMargins) expect(margin).toBe('0px');
});

test('inner pages open on the breadcrumb under the masthead; the hero is the homepage\'s alone', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item.en');
    await expect(page.locator('.banner')).toHaveCount(0);
    const gap = await page.evaluate(() => document.querySelector('#content .breadcrumbs').getBoundingClientRect().top
        - document.querySelector('.main-header').getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(80);

    await openFixture(page, 'page-home.en');
    const hero = await page.locator('.banner').evaluate((banner) => ({
        screen: getComputedStyle(banner.querySelector('.banner__media'), '::after').backgroundImage,
        blend: getComputedStyle(banner.querySelector('.banner__media'), '::after').mixBlendMode,
        searchRadius: getComputedStyle(banner.querySelector('.banner__search form')).borderTopLeftRadius,
    }));
    expect(hero.screen).toContain('radial-gradient');
    expect(hero.blend).toBe('multiply');
    expect(hero.searchRadius).toBe('0px');
});

// ---- The plate page head of section pages -------------------------------------

/**
 * Classic scrollbars. Headless engines draw overlay scrollbars, which take no
 * width, so a band sized in vw cannot overflow in them; WebKit honours a
 * styled scrollbar and draws a 15px one, which is how a desktop visitor on
 * Windows sees the page — and where `100vw` is wider than the page.
 */
const classicScrollbars = { html: (html) => html.replace('</head>', '<style>::-webkit-scrollbar{width:15px;height:15px;background:#ccc}</style></head>') };

/** No sideways scroll, measured against the width the page can use (scrollbar excluded). */
const fitsWithoutSidewaysScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const plateGeometry = (page) => page.evaluate(() => {
    const head = document.querySelector('.page-head');
    const box = head.getBoundingClientRect();
    const title = head.querySelector('h1');
    const grid = document.querySelector('.blocks-inner').getBoundingClientRect();
    const image = getComputedStyle(head, '::before');
    return {
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height,
        page: document.documentElement.clientWidth,
        masthead: document.querySelector('.main-header').getBoundingClientRect().bottom,
        titleLeft: title.getBoundingClientRect().left,
        contentLeft: grid.left,
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        titleColour: getComputedStyle(title).color,
        titleRule: getComputedStyle(title).borderTopStyle,
        image: image.content === 'none' ? 'none' : image.backgroundImage,
        screen: getComputedStyle(head, '::after').backgroundImage,
    };
});

test('a section page opens on the plate: flush under the masthead, edge to edge, title on the content edge', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFixture(page, 'page-about.en');
    await expect(page.locator('.page-head')).toHaveCount(1);
    await expect(page.locator('.blocks-inner > .block-pageTitle:first-child > header.page-head > h1.title')).toHaveText('About');
    const plate = await plateGeometry(page);
    expect(Math.abs(plate.top - plate.masthead)).toBeLessThan(1);
    expect(plate.left).toBe(0);
    expect(Math.abs(plate.width - plate.page)).toBeLessThan(1);
    expect(Math.abs(plate.titleLeft - plate.contentLeft)).toBeLessThan(1);
    // A band, not a hero: ~160px with a one-line title at this width, and a
    // display title one step under the hero's.
    expect(plate.height).toBeGreaterThan(120);
    expect(plate.height).toBeLessThan(200);
    expect(plate.titleSize).toBeGreaterThan(48);
    expect(plate.titleColour).toBe('rgb(255, 255, 255)');
    expect(plate.titleRule).toBe('none');
    expect(plate.image).toContain('banner-1400.webp');
    expect(plate.screen).toContain('radial-gradient');

    // The homepage keeps its hero and gets no plate.
    await openFixture(page, 'page-home.en');
    await expect(page.locator('.page-head')).toHaveCount(0);
    await expect(page.locator('.banner')).toHaveCount(1);
});

test('the plate prints no image below $md: a phone downloads nothing for it', async ({ page }) => {
    const images = [];
    page.on('request', (request) => {
        if (/\/asset\/img\/banner/.test(request.url())) images.push(request.url());
    });
    for (const width of [390, 767]) {
        await page.setViewportSize({ width, height: 844 });
        await openFixture(page, 'page-overview.fr');
        const plate = await plateGeometry(page);
        expect(plate.image, `${width}px`).toBe('none');
        expect(plate.screen, `${width}px: the halftone stays`).toContain('radial-gradient');
        expect(Math.abs(plate.top - plate.masthead)).toBeLessThan(1);
    }
    expect(images).toEqual([]);

    await page.setViewportSize({ width: 768, height: 900 });
    await openFixture(page, 'page-overview.fr');
    expect((await plateGeometry(page)).image).toContain('banner-1024.webp');
});

for (const width of [360, 768, 1280, 1920]) {
    test(`the full-bleed plate adds no sideways scroll at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        for (const name of ['page-overview.fr', 'page-exhibit.en']) {
            await openFixture(page, name, classicScrollbars);
            expect(await fitsWithoutSidewaysScroll(page), name).toBe(true);
            const plate = await plateGeometry(page);
            // Edge to edge of the page the visitor sees (the band's box is
            // wider by the scrollbar; the body clips it).
            expect(plate.width, `${name}: edge to edge`).toBeGreaterThanOrEqual(plate.page - 1);
            // The long French title wraps inside the page.
            const title = await page.locator('.page-head h1').boundingBox();
            expect(title.x + title.width, name).toBeLessThanOrEqual(plate.page + 1);
        }
    });
}

test('the masthead still sticks over a plate page (the clip makes no scroll container)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await openFixture(page, 'page-exhibit.en');
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowX)).toBe('clip');
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
    // Sticky: still at the top of the viewport (the nav strip may slide up
    // under it), not scrolled away with the page.
    const header = await page.evaluate(() => document.querySelector('.main-header').getBoundingClientRect());
    expect(header.bottom).toBeGreaterThan(0);
});

test('a child page carries its breadcrumb inside the plate, above the title, in white', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'page-exhibit.en');
    // One trail, inside the plate: none stranded between masthead and band.
    await expect(page.locator('nav.breadcrumbs')).toHaveCount(1);
    const crumbs = page.locator('.page-head > nav.breadcrumbs');
    await expect(crumbs).toHaveAttribute('aria-label', 'Breadcrumb');
    await expect(crumbs.locator('a')).toHaveText(['Exhibits']);
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText('Hajj in Burkina Faso');
    const layout = await page.evaluate(() => {
        const head = document.querySelector('.page-head');
        const nav = head.querySelector('.breadcrumbs').getBoundingClientRect();
        return {
            navTop: nav.top,
            navBottom: nav.bottom,
            titleTop: head.querySelector('h1').getBoundingClientRect().top,
            plateTop: head.getBoundingClientRect().top,
        };
    });
    expect(layout.navBottom).toBeLessThanOrEqual(layout.titleTop);
    expect(layout.navTop).toBeGreaterThan(layout.plateTop);

    // The focus ring is white on the plate, where the primary ring would vanish.
    // (WebKit's Tab skips links unless the OS setting says otherwise, so the
    // ring is asked for by a key press, then focus.)
    const link = crumbs.locator('a');
    await page.keyboard.press('Shift');
    await link.focus();
    await expect(link).toBeFocused();
    const ring = await link.evaluate((element) => {
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, colour: style.outlineColor };
    });
    expect(ring.style).toBe('solid');
    expect(ring.colour).toBe('rgb(255, 255, 255)');
});

test('forced colours: the plate drops its layers and the title and crumbs keep system colours', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ forcedColors: 'active' });
    await openFixture(page, 'page-exhibit.en');
    const plate = await page.evaluate(() => {
        const head = document.querySelector('.page-head');
        return {
            image: getComputedStyle(head, '::before').display,
            screen: getComputedStyle(head, '::after').display,
            title: getComputedStyle(head.querySelector('h1')).color,
            canvas: getComputedStyle(document.body).backgroundColor,
            ground: getComputedStyle(head).backgroundColor,
        };
    });
    expect(plate.image).toBe('none');
    expect(plate.screen).toBe('none');
    expect(plate.ground).toBe(plate.canvas);
    expect(plate.title).not.toBe(plate.canvas);
});

for (const colorScheme of ['light', 'dark']) test(`forced colours: the hero drops its photograph, screen and scrim (${colorScheme})`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ forcedColors: 'active', colorScheme });
    await openFixture(page, 'page-home.en');
    const hero = await page.evaluate(() => {
        const banner = document.querySelector('.banner');
        return {
            media: getComputedStyle(banner.querySelector('.banner__media')).display,
            scrim: getComputedStyle(banner, '::before').display,
            ground: getComputedStyle(banner).backgroundColor,
            canvas: getComputedStyle(document.body).backgroundColor,
            text: getComputedStyle(banner.querySelector('.banner__description')).color,
        };
    });
    expect(hero.media).toBe('none');
    expect(hero.scrim).toBe('none');
    expect(hero.ground).toBe(hero.canvas);
    expect(hero.text).not.toBe(hero.canvas);
});

// Light, the OS dark preference, and the manual toggle: the dark plate ground
// is painted at (0,2,1) in the last two, which a bare print reset lost to.
const PLATE_PRINT_CASES = [['light', 'light', null], ['dark preference', 'dark', null], ['dark toggle', 'light', 'dark']];
for (const [label, colorScheme, manual] of PLATE_PRINT_CASES) test(`print: the plate prints as ink, with no blue band (${label})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme });
    if (manual) await page.addInitScript((mode) => localStorage.setItem('iwac-theme-preference', mode), manual);
    await openFixture(page, 'page-exhibit.en');
    if (manual) await expect(page.locator('body')).toHaveAttribute('data-theme', manual);
    await page.emulateMedia({ media: 'print', colorScheme });
    const plate = await page.evaluate(() => {
        const head = document.querySelector('.page-head');
        const style = getComputedStyle(head);
        return {
            ground: style.backgroundColor,
            layers: style.backgroundImage,
            screen: getComputedStyle(head, '::after').display,
            title: getComputedStyle(head.querySelector('h1')).color,
        };
    });
    expect(plate.ground).toBe('rgba(0, 0, 0, 0)');
    expect(plate.layers).toBe('none');
    expect(plate.screen).toBe('none');
    expect(plate.title).not.toBe('rgb(255, 255, 255)');
});

test('print: a record breaks between rows, internal links print no address, the light set applies from dark mode', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
    await openFixture(page, 'item-set.en');
    const sheet = await page.evaluate(() => {
        const css = (element, property, pseudo) => getComputedStyle(element, pseudo).getPropertyValue(property);
        const main = document.querySelector('main');
        const internal = [...main.querySelectorAll('a[href^="/"]')][0];
        const table = main.querySelector('.linked-resources-table');
        const probe = document.createElement('i');
        probe.style.color = 'var(--panel-bg)';
        document.body.append(probe);
        const context = document.createElement('canvas').getContext('2d');
        context.fillStyle = getComputedStyle(probe).color;
        context.fillRect(0, 0, 1, 1);
        return {
            internalAfter: css(internal, 'content', '::after'),
            tableBreak: css(table, 'break-inside'),
            rowBreak: css(table.querySelector('tbody tr'), 'break-inside'),
            controls: [...document.querySelectorAll('.linked-resources__controls')].map((el) => css(el, 'display')),
            panel: [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)],
            rootScheme: css(document.documentElement, 'color-scheme'),
        };
    });
    // The root too: a bare `:root` lost to the OS-dark block (regression).
    expect(sheet.rootScheme).toBe('light');
    expect(sheet.internalAfter).toBe('none');
    expect(sheet.tableBreak).toBe('auto');
    expect(sheet.rowBreak).toBe('avoid');
    expect(sheet.controls.length).toBeGreaterThan(0);
    expect(new Set(sheet.controls)).toEqual(new Set(['none']));
    // --panel-bg composes --surface: on paper it is the light ground, not the lamplit one.
    expect(Math.min(...sheet.panel), `panel ground rgb(${sheet.panel})`).toBeGreaterThan(240);
});

test('print: item metadata rows stay whole while the sheet may break, and the annotation buttons are gone', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ media: 'print' });
    await openFixture(page, 'item.en');
    const sheet = await page.evaluate(() => {
        const property = document.querySelector('main dl > .property');
        return {
            dl: getComputedStyle(property.parentElement).breakInside,
            property: getComputedStyle(property).breakInside,
            buttons: [...document.querySelectorAll('.annotation-btn')].map((el) => getComputedStyle(el).display),
            external: getComputedStyle(document.querySelector('main a[href^="https://"]:not([aria-hidden="true"]):not(.citation__text a)'), '::after').content,
            // The citation prints its URL as the link text already.
            cited: getComputedStyle(document.querySelector('.citation__text a[href^="https://"]'), '::after').content,
        };
    });
    expect(sheet.dl).toBe('auto');
    expect(sheet.property).toBe('avoid');
    expect(sheet.buttons.length).toBeGreaterThan(0);
    expect(new Set(sheet.buttons)).toEqual(new Set(['none']));
    expect(sheet.external).toContain('https://');
    expect(sheet.cited).toBe('none');
});

test('the hero ground stays a deep seed blue in dark mode, never the re-lit dark primary', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const theme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: theme });
        await openFixture(page, 'page-home.en');
        const [ground, primary] = await page.evaluate(() => {
            const probe = document.createElement('i');
            document.body.append(probe);
            const rgb = (value) => { probe.style.color = value; return getComputedStyle(probe).color; };
            return [getComputedStyle(document.querySelector('.banner')).backgroundColor, rgb('var(--primary)')];
        });
        // A ground white type reads on: dark enough in both themes.
        const luminance = await page.evaluate((colour) => {
            const c = document.createElement('canvas').getContext('2d');
            c.fillStyle = colour; c.fillRect(0, 0, 1, 1);
            const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
            const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
            return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
        }, ground);
        expect(1.05 / (luminance + 0.05), `${theme}: white on the hero ground`).toBeGreaterThan(4.5);
        if (theme === 'dark') expect(ground).not.toBe(primary);
    }
});

for (const colorScheme of ['light', 'dark']) {
    test(`the plate viewer's focus ring clears 3:1 on its scrim (${colorScheme})`, async ({ page }) => {
        // --plate-accent is composed from the admin seed, so no token guard
        // sees it; through 2.38 it was the seed + 12% white, 2.69:1 here.
        await page.emulateMedia({ colorScheme });
        await openFixture(page, 'page-about.en');
        await page.locator('.plate-trigger').first().focus();
        await page.keyboard.press('Enter');
        const dialog = page.locator('dialog.plate-viewer[open]');
        await expect(dialog).toBeVisible();
        const ratio = await page.evaluate(() => {
            const rgb = (css) => {
                const ctx = document.createElement('canvas').getContext('2d');
                ctx.fillStyle = css;
                ctx.fillRect(0, 0, 1, 1);
                return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
            };
            const lum = (c) => {
                const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            const focused = document.activeElement;
            const ring = lum(rgb(getComputedStyle(focused).outlineColor));
            const scrim = lum(rgb(getComputedStyle(focused.closest('dialog')).backgroundColor));
            if (getComputedStyle(focused).outlineStyle === 'none') return 0;
            return (Math.max(ring, scrim) + 0.05) / (Math.min(ring, scrim) + 0.05);
        });
        expect(ratio).toBeGreaterThanOrEqual(3);
    });
}

test('print: an external identifier link spells out its address, not clipped to the arrow glyph', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item-authority.en');
    await page.emulateMedia({ media: 'print' });
    const after = await page.locator('main a.ext-id[href^="http"]').first().evaluate((link) => {
        const style = getComputedStyle(link, '::after');
        return { content: style.content, mask: style.maskImage || style.webkitMaskImage, width: style.width, display: style.display };
    });
    // Engines serialise `" (" attr(href) ")"` differently — one string in
    // Chromium, three in Firefox and WebKit — but each resolves the address.
    expect(after.content).toContain('https://www.wikidata.org/wiki/Q131234567');
    expect(after.content).toContain('(');
    expect(after.mask).toBe('none');
    expect(after.display).toBe('inline');
});

test('print: screen-only controls stay off the sheet', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item-set.en');
    await page.emulateMedia({ media: 'print' });
    const controls = await page.evaluate(() => [...document.querySelectorAll('.linked-resources__facets, .item-dateline__cite')]
        .map((element) => [element.className, getComputedStyle(element).display]));
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter(([, display]) => display !== 'none')).toEqual([]);
});

test('Escape hides an annotation the pointer is on (WCAG 1.4.13)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item.en');
    const trigger = page.locator('.annotation-trigger').first();
    const panel = page.locator('.annotation-btn').first().locator('.annotation-tooltip__wrapper');
    await trigger.hover();
    await expect(panel).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('an annotation panel opening upward does not cover its own trigger', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item.en');
    const trigger = page.locator('.annotation-trigger').first();
    // Put the trigger low in the viewport, so the panel has room above it.
    await trigger.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 700));
    // Open it without Playwright's actionability scrolling: on the old script
    // the panel covered the trigger on hover, and the retrying click scrolled
    // the page until it opened downward instead — passing for the wrong reason.
    await trigger.evaluate((el) => el.click());
    const panel = page.locator('.annotation-btn.is-active .annotation-tooltip__wrapper');
    await expect(panel).toBeVisible();
    await page.waitForTimeout(300);
    const result = await trigger.evaluate((el) => {
        const t = el.getBoundingClientRect();
        const p = el.closest('.annotation-btn').querySelector('.annotation-tooltip__wrapper').getBoundingClientRect();
        // "Covers" asked of what is painted, not of the boxes: inside the
        // balanced multi-column description WebKit paints the panel in another
        // column, while getBoundingClientRect() still reports both elements in
        // one-column flow coordinates, so a box-overlap test misfires there.
        const hit = document.elementFromPoint(t.x + t.width / 2, t.y + t.height / 2);
        return { reachable: el.contains(hit), above: p.top < t.top };
    });
    expect(result.above, 'the trigger sits low enough for the panel to open upward').toBe(true);
    expect(result.reachable, 'the trigger is still the element under its own centre').toBe(true);
});

for (const colorScheme of ['light', 'dark']) test(`restyled submit buttons keep their own focus and hover colours (${colorScheme}; regression: button-filled at (0,4,1))`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'items-browse.en');
    const go = page.locator('.pagination .gotopage-btn');
    const restColour = await go.evaluate((el) => getComputedStyle(el).color);

    // Keyboard focus: the chevron is painted in currentColor on a transparent
    // ground, so the filled submit's ink-on-primary made it vanish.
    await go.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(go).toBeFocused();
    const focused = await go.evaluate((el) => ({
        focusVisible: el.matches(':focus-visible'),
        color: getComputedStyle(el).color,
        background: getComputedStyle(el).backgroundColor,
    }));
    expect(focused.focusVisible).toBe(true);
    expect(focused.color, 'the focused Go chevron keeps the pager colour').toBe(restColour);
    expect(focused.background).toBe('rgba(0, 0, 0, 0)');

    // Hover: the designed quiet wash, never the solid primary fill.
    const primaryHover = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = 'var(--primary-hover)';
        document.body.append(probe);
        const value = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return value;
    });
    for (const selector of ['.pagination .gotopage-btn', '.main-header__search-form button[type="submit"]']) {
        const button = page.locator(selector);
        await button.hover();
        const background = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(background, `${selector} hovers quietly`).not.toBe(primaryHover);
    }
});

test('an annotation panel still opens upward after the page has scrolled (regression: document-relative header clearance)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await openFixture(page, 'item.en');
    const trigger = page.locator('.annotation-trigger').first();
    // Scroll well past the first screen, then put the trigger near the bottom
    // of the viewport: plenty of room above it, little below.
    await trigger.evaluate((el) => {
        const docTop = el.getBoundingClientRect().top + window.scrollY;
        // Instant: the stylesheet scrolls smoothly, and scrollY would still read 0.
        window.scrollTo({ top: Math.max(0, docTop - 340), behavior: 'instant' });
    });
    const scrolled = await page.evaluate(() => window.scrollY);
    test.skip(scrolled < 150, 'the fixture is too short to scroll the trigger this far');
    await trigger.evaluate((el) => el.click());
    await expect(page.locator('.annotation-btn.is-active .annotation-tooltip__wrapper')).toBeVisible();
    // The script's decision, not the boxes: inside the balanced multi-column
    // description WebKit reports the panel in one-column flow coordinates.
    // An inline `bottom` is the "open below" branch; upward clears it.
    const inlineBottom = await trigger.evaluate((el) => el.closest('.annotation-btn').querySelector('.annotation-tooltip').style.bottom);
    expect(inlineBottom, 'a trigger low in a scrolled viewport opens its panel upward').toBe('');
});

test('print from the dark toggle: the root takes the light scheme too', async ({ page }) => {
    await page.emulateMedia({ media: 'print', colorScheme: 'light' });
    await openFixture(page, 'item.en');
    await page.evaluate(() => document.body.setAttribute('data-theme', 'dark'));
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
});

test('a quotation of several paragraphs stacks them, on screen and in print', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'item.en');
    const probe = () => page.evaluate(() => {
        const quote = document.createElement('blockquote');
        quote.innerHTML = '<p>First paragraph of the quotation.</p><p>Second paragraph.</p>';
        document.querySelector('main').append(quote);
        const [a, b] = [...quote.querySelectorAll('p')].map((p) => p.getBoundingClientRect());
        const glyph = getComputedStyle(quote, '::before').display;
        quote.remove();
        return { stacked: b.top >= a.bottom - 1, glyph };
    });
    expect((await probe()).stacked).toBe(true);
    await page.emulateMedia({ media: 'print' });
    const printed = await probe();
    expect(printed.stacked).toBe(true);
    expect(printed.glyph, 'the quote glyph stays off the sheet').toBe('none');
});

test('forced colours: the active section marker and the carousel rule stay painted', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ forcedColors: 'active' });
    await openFixture(page, 'page-about.en');
    const painted = await page.evaluate(() => {
        const canvas = getComputedStyle(document.body).backgroundColor;
        const marker = document.querySelector('.main-navigation li.active > a');
        const mark = document.querySelector('.carousel__rule-mark');
        return {
            canvas,
            marker: marker ? getComputedStyle(marker, '::after').backgroundColor : null,
            mark: mark ? getComputedStyle(mark).backgroundColor : null,
        };
    });
    expect(painted.marker, 'the About page has an active section').not.toBeNull();
    expect(painted.marker).not.toBe(painted.canvas);
    expect(painted.mark).not.toBe(painted.canvas);
});

test('forced colours: the current tab, relation, layout and citation style differ from the others', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
    await page.emulateMedia({ forcedColors: 'active' });
    const paints = (selector, pseudo = null) => page.locator(selector).first()
        .evaluate((el, part) => getComputedStyle(el, part).backgroundColor, pseudo);

    await openFixture(page, 'item-set.en');
    expect(await paints('.linked-resources__facet.is-active')).not.toBe(await paints('.linked-resources__facet:not(.is-active)'));
    await openFixture(page, 'items-browse.en');
    expect(await paints('.layout-toggle [aria-pressed="true"]')).not.toBe(await paints('.layout-toggle [aria-pressed="false"]'));
    expect(await paints('.layout-toggle [aria-pressed="true"]', '::before')).not.toBe(await paints('.layout-toggle [aria-pressed="true"]'));
    await openFixture(page, 'item.en');
    expect(await paints('.citation__style.is-active')).not.toBe(await paints('.citation__style:not(.is-active)'));

    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, 'page-about.en');
    const canvas = await paints('body');
    expect(await paints('.section-tabs li.active > a', '::after')).not.toBe(canvas);
});

test('a focused button carries the theme ring, not the browser one (regression: Firefox dotted it)', async ({ page }) => {
    await openFixture(page, 'items-browse.en');
    const button = page.locator('.layout-toggle [data-view="list"]');
    // Focus by keyboard, so :focus-visible applies in every engine.
    await button.evaluate((el) => {
        const before = document.createElement('input');
        el.parentElement.insertBefore(before, el);
        before.focus();
    });
    await page.keyboard.press(test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(button).toBeFocused();
    const outline = await button.evaluate((el) => {
        const style = getComputedStyle(el);
        return `${style.outlineStyle} ${style.outlineWidth}`;
    });
    expect(outline).toBe('solid 2px');
});

test('the image viewer keeps the keyboard at the last image (regression: focus fell to the page)', async ({ page }) => {
    await openFixture(page, 'page-about.fr');
    await page.locator('.plate-trigger').first().click();
    const next = page.locator('.plate-viewer__step--next');
    await next.focus();
    for (let i = 0; i < 12; i += 1) await page.keyboard.press('Enter');
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(next).toHaveAttribute('aria-disabled', 'false');
});

test('the Media embed video fills its card at 16:9, from the cookie-less player', async ({ page }) => {
    await openFixture(page, 'page-exhibit.en');
    const frame = page.locator('.video-embed__frame iframe');
    await expect(frame).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
    const { width, height, card } = await frame.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return { width: box.width, height: box.height, card: el.closest('.item.resource').getBoundingClientRect().width };
    });
    expect(width / height).toBeCloseTo(16 / 9, 1);
    expect(width).toBeGreaterThan(card * 0.8);
});

for (const colorScheme of ['light', 'dark']) test(`italic text inside a link in an HTML block takes the link hover colour (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await openFixture(page, 'page-about.en');
    const colors = await page.evaluate(() => {
        const block = document.querySelector('.block-html');
        const list = document.createElement('ul');
        list.innerHTML = '<li><a href="#italic-hover-test">Author, <em>Journal Title</em> and <i>Subtitle</i>.</a></li>';
        block.append(list);
        const probe = document.createElement('span');
        document.body.append(probe);
        const resolve = (token) => {
            probe.style.color = `var(${token})`;
            return getComputedStyle(probe).color;
        };
        const out = { ink: resolve('--ink'), primary: resolve('--primary') };
        probe.remove();
        return out;
    });
    expect(colors.primary).not.toBe(colors.ink);

    const link = page.locator('.block-html a[href="#italic-hover-test"]');
    await link.hover();
    await expect.poll(() => link.evaluate((el) => ({
        link: getComputedStyle(el).color,
        em: getComputedStyle(el.querySelector('em')).color,
        i: getComputedStyle(el.querySelector('i')).color,
        emStyle: getComputedStyle(el.querySelector('em')).fontStyle,
        iStyle: getComputedStyle(el.querySelector('i')).fontStyle,
    }))).toEqual({
        link: colors.primary,
        em: colors.primary,
        i: colors.primary,
        emStyle: 'italic',
        iStyle: 'italic',
    });
});
