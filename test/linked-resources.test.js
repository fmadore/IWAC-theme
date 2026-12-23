'use strict';

// The two `.linked-resources` roots linked-resources.js keeps apart, as the
// item-set page renders them (test/php/render-fixtures.php): the set's own
// Linked resources block (#linked-resources — a title search and a sort,
// facet chips, 25 a page) above the ledger of its items
// (#item-set-resources — a title search, five a page, with a pager).
// Every AJAX response is that page rendered for the request the script sends
// (X-Requested-With: fetch, so layout.phtml's chrome-less fast path), at the
// URL the clicked control names.

const test = require('node:test');
const assert = require('node:assert/strict');
const { flush, runAsset } = require('../test-support/dom');
const { fixtureDom, fixtureHtml, fixtureUrl } = require('../test-support/fixtures');

/** The row titles a root lists, in order. */
function titles(root) {
    return [...root.querySelectorAll('.linked-resources-table tbody tr')].map((row) => row.dataset.title);
}

/** The row titles root #id lists in a rendered response. */
function titlesIn(window, name, id) {
    const doc = new window.DOMParser().parseFromString(fixtureHtml(name), 'text/html');
    return titles(doc.getElementById(id));
}

test('latest linked-resource request wins and history tracks every root', async () => {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    const doc = window.document;
    window.IWACUtils = {
        debounce: (callback) => callback,
        onReady: (callback) => callback(),
    };

    const pending = [];
    window.fetch = (url) => new Promise((resolve) => pending.push({ url: String(url), resolve }));
    const respond = (request, name) => request.resolve({ ok: true, text: async () => fixtureHtml(name) });
    runAsset(dom, 'linked-resources.js');

    assert.deepEqual(
        Object.keys(window.history.state.linkedResources).sort(),
        ['item-set-resources', 'linked-resources']
    );

    const chip = (label) => [...doc.querySelectorAll('#linked-resources .linked-resources__facet')]
        .find((a) => a.querySelector('.linked-resources__facet-label').textContent.trim() === label);
    chip('Publisher').click();
    chip('Subject').click();
    assert.deepEqual(pending.map((request) => request.url), [
        fixtureUrl('item-set.xhr-publisher.en') + '#resources-linked',
        fixtureUrl('item-set.xhr-subject.en') + '#resources-linked',
    ]);

    const subject = titlesIn(window, 'item-set.xhr-subject.en', 'linked-resources');
    const publisher = titlesIn(window, 'item-set.xhr-publisher.en', 'linked-resources');
    assert.notDeepEqual(subject, publisher, 'the two filters must list different rows for this test to mean anything');

    respond(pending[1], 'item-set.xhr-subject.en');
    await flush();
    await flush();
    assert.deepEqual(titles(doc.getElementById('linked-resources')), subject);

    // The earlier request answers late: it must not overwrite the later one.
    respond(pending[0], 'item-set.xhr-publisher.en');
    await flush();
    await flush();
    assert.deepEqual(titles(doc.getElementById('linked-resources')), subject);
    assert.equal(
        doc.querySelector('#linked-resources .linked-resources__status').textContent,
        `${subject.length} resources on this page`
    );

    // The ledger pages on its own, leaving the block's filter as it is. Its
    // Next link was rendered before the chip was used, so the request takes
    // the filter from the address: a reload of the new URL shows both roots
    // where they stand.
    const ledgerBefore = titles(doc.getElementById('item-set-resources'));
    doc.querySelector('#item-set-resources .linked-footer a.pagination-nav.next').click();
    assert.equal(pending[2].url, fixtureUrl('item-set.xhr-page-2-subject.en'));
    respond(pending[2], 'item-set.xhr-page-2-subject.en');
    await flush();
    await flush();
    const ledger = titles(doc.getElementById('item-set-resources'));
    assert.deepEqual(ledger, titlesIn(window, 'item-set.xhr-page-2.en', 'item-set-resources'));
    assert.notDeepEqual(ledger, ledgerBefore);
    assert.deepEqual(titles(doc.getElementById('linked-resources')), subject);
    // ...and that URL renders the block as it is on screen.
    assert.deepEqual(titlesIn(window, 'item-set.xhr-page-2-subject.en', 'linked-resources'), subject);

    assert.match(window.history.state.linkedResources['linked-resources'], /resource_property=items%3A3(&|$|#)/);
    assert.match(window.history.state.linkedResources['item-set-resources'], /[?&]page=2/);
    assert.equal(window.location.href, fixtureUrl('item-set.xhr-page-2-subject.en'));

    dom.window.close();
});

test("the ledger's page 2 leaves the block on its own first page (regression: one shared ?page=)", () => {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    const first = titlesIn(window, 'item-set.en', 'linked-resources');
    assert.equal(first.length, 25, 'the block needs a page 2 for this test to mean anything');

    // Through 2.24 the block read ?page= as well, so the ledger's page 2
    // rendered the block's page 2 beside it — past the last row on most sets.
    assert.deepEqual(titlesIn(window, 'item-set.xhr-page-2.en', 'linked-resources'), first);
    // And the block's page 2 leaves the ledger on the page the address names.
    assert.notDeepEqual(titlesIn(window, 'item-set.xhr-both-page-2.en', 'linked-resources'), first);
    assert.deepEqual(
        titlesIn(window, 'item-set.xhr-both-page-2.en', 'item-set-resources'),
        titlesIn(window, 'item-set.xhr-page-2.en', 'item-set-resources')
    );

    // Each pager writes its own parameter and carries the other one along.
    const doc = new window.DOMParser().parseFromString(fixtureHtml('item-set.xhr-page-2.en'), 'text/html');
    const footer = (id) => doc.querySelector(`#${id} .linked-footer`);
    const nextQuery = (id) => new URL(
        footer(id).querySelector('a.pagination-nav.next').getAttribute('href'),
        fixtureUrl('item-set.en')
    ).searchParams;
    assert.equal(nextQuery('linked-resources').get('lr_page'), '2');
    assert.equal(nextQuery('linked-resources').get('page'), '2', "the ledger's page rides along");
    assert.equal(nextQuery('item-set-resources').get('page'), '3');
    assert.equal(nextQuery('item-set-resources').get('lr_page'), null);

    const pageField = (id) => footer(id).querySelector('form.pager input[type="text"]');
    const hidden = (id) => [...footer(id).querySelectorAll('form.pager input[type="hidden"]')]
        .map((input) => `${input.name}=${input.value}`);
    assert.deepEqual([pageField('linked-resources').name, pageField('linked-resources').value], ['lr_page', '1']);
    assert.deepEqual(hidden('linked-resources'), ['page=2']);
    assert.deepEqual([pageField('item-set-resources').name, pageField('item-set-resources').value], ['page', '2']);
    assert.deepEqual(hidden('item-set-resources'), []);

    dom.window.close();
});

test("each pager counts its own listing (regression: core's pagination helper is shared)", () => {
    // Core hands every pagination() call one helper, configured by the browse
    // controller for the ledger; the block configuring it with its own
    // figures left the ledger printing the block's count and fragment.
    // fake-omeka.php shares it the same way, so that shows up here.
    const dom = fixtureDom('item-set.en');
    const doc = dom.window.document;
    const footer = (id) => doc.querySelector(`#${id} .linked-footer`);
    assert.equal(footer('linked-resources').querySelector('.row-count').textContent, '1–25 of 26');
    assert.equal(footer('item-set-resources').querySelector('.row-count').textContent, '1–5 of 25');
    assert.equal(footer('item-set-resources').querySelector('.page-count').textContent, 'of 5');
    assert.doesNotMatch(
        footer('item-set-resources').querySelector('a.pagination-nav.next').getAttribute('href'),
        /#/,
        "the block's #resources-linked must not land on the ledger's links"
    );
    dom.window.close();
});

test('each root pages on its own, and Back and Forward restore each', async () => {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    const doc = window.document;
    window.IWACUtils = {
        debounce: (callback) => callback,
        onReady: (callback) => callback(),
    };

    const pending = [];
    window.fetch = (url) => new Promise((resolve) => pending.push({ url: String(url), resolve }));
    const requested = () => pending.map((request) => request.url);
    const respond = async (name) => {
        pending.shift().resolve({ ok: true, text: async () => fixtureHtml(name) });
        await flush();
        await flush();
    };
    // History traversal runs as a task after go() returns.
    const traverse = async (delta) => {
        window.history.go(delta);
        await new Promise((resolve) => setTimeout(resolve, 20));
    };
    runAsset(dom, 'linked-resources.js');

    const block = () => titles(doc.getElementById('linked-resources'));
    const ledger = () => titles(doc.getElementById('item-set-resources'));
    const next = (id) => doc.querySelector(`#${id} .linked-footer a.pagination-nav.next`).click();
    const start = { block: block(), ledger: ledger() };
    const page2 = {
        block: titlesIn(window, 'item-set.xhr-both-page-2.en', 'linked-resources'),
        ledger: titlesIn(window, 'item-set.xhr-page-2.en', 'item-set-resources'),
    };
    const both = fixtureUrl('item-set.xhr-both-page-2.en') + '#resources-linked';

    next('item-set-resources');
    assert.deepEqual(requested(), [fixtureUrl('item-set.xhr-page-2.en')]);
    await respond('item-set.xhr-page-2.en');
    assert.deepEqual([block(), ledger()], [start.block, page2.ledger]);

    // The block's Next was rendered with the ledger on page 1; the request
    // takes the ledger's page from the address instead.
    next('linked-resources');
    assert.deepEqual(requested(), [both]);
    await respond('item-set.xhr-both-page-2.en');
    assert.deepEqual([block(), ledger()], [page2.block, page2.ledger]);
    assert.equal(window.location.href, both);

    // Back undoes one root per entry, and only that one is fetched.
    await traverse(-1);
    assert.deepEqual(requested(), [fixtureUrl('item-set.en')]);
    await respond('item-set.en');
    assert.deepEqual([block(), ledger()], [start.block, page2.ledger]);

    await traverse(-1);
    assert.deepEqual(requested(), [fixtureUrl('item-set.en')]);
    await respond('item-set.en');
    assert.deepEqual([block(), ledger()], [start.block, start.ledger]);

    // Forward redoes them in order.
    await traverse(1);
    assert.deepEqual(requested(), [fixtureUrl('item-set.xhr-page-2.en')]);
    await respond('item-set.xhr-page-2.en');
    assert.deepEqual([block(), ledger()], [start.block, page2.ledger]);

    await traverse(1);
    assert.deepEqual(requested(), [both]);
    await respond('item-set.xhr-both-page-2.en');
    assert.deepEqual([block(), ledger()], [page2.block, page2.ledger]);

    dom.window.close();
});

test('Back to an entry a same-page link made brings its rows back (regression: only the address moved)', async () => {
    const { dom, window, doc, pending, respond } = heldFetchRun();
    const ledger = () => titles(doc.getElementById('item-set-resources'));
    const start = ledger();
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

    // The skip link: an entry with no state, which moves no listing.
    window.location.hash = '#content';
    await settle();
    assert.ok(!window.history.state);
    assert.equal(pending.length, 0);

    doc.querySelector('#item-set-resources .linked-footer a.pagination-nav.next').click();
    await respond(fixtureUrl('item-set.xhr-page-2.en'), 'item-set.xhr-page-2.en');
    assert.notDeepEqual(ledger(), start);

    window.history.back();
    await settle();
    await respond(fixtureUrl('item-set.en') + '#content', 'item-set.en');
    assert.deepEqual(ledger(), start);
    dom.window.close();
});

/** item-set.en with linked-resources.js running and every fetch held until answered. */
function heldFetchRun() {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    window.IWACUtils = {
        debounce: (callback) => callback,
        onReady: (callback) => callback(),
    };
    const pending = [];
    window.fetch = (url) => new Promise((resolve) => pending.push({ url: String(url), resolve }));
    const respond = async (url, name) => {
        const index = pending.findIndex((request) => request.url === url);
        assert.notEqual(index, -1, `no request for ${url}`);
        pending.splice(index, 1)[0].resolve({ ok: true, text: async () => fixtureHtml(name) });
        await flush();
        await flush();
    };
    runAsset(dom, 'linked-resources.js');
    return { dom, window, doc: window.document, pending, respond };
}

for (const order of ['ledger first', 'block first']) {
    test(`two pagers used at once keep both pages in the address (${order})`, async () => {
        const { dom, window, doc, respond } = heldFetchRun();
        const next = (id) => doc.querySelector(`#${id} .linked-footer a.pagination-nav.next`).click();
        const ledgerUrl = fixtureUrl('item-set.xhr-page-2.en');
        const blockUrl = fixtureUrl('item-set.xhr-block-page-2.en') + '#resources-linked';

        // Both are clicked before either answers, so each request was
        // composed from the address as it stood at page 1.
        next('item-set-resources');
        next('linked-resources');
        const answers = [
            [ledgerUrl, 'item-set.xhr-page-2.en'],
            [blockUrl, 'item-set.xhr-block-page-2.en'],
        ];
        if (order === 'block first') answers.reverse();
        for (const [url, name] of answers) await respond(url, name);

        const params = new URL(window.location.href).searchParams;
        assert.equal(params.get('page'), '2', "the ledger's page survives");
        assert.equal(params.get('lr_page'), '2', "the block's page survives");
        // Reopening that address renders both tables where they are on screen.
        assert.deepEqual(
            titles(doc.getElementById('linked-resources')),
            titlesIn(window, 'item-set.xhr-both-page-2.en', 'linked-resources')
        );
        assert.deepEqual(
            titles(doc.getElementById('item-set-resources')),
            titlesIn(window, 'item-set.xhr-both-page-2.en', 'item-set-resources')
        );

        dom.window.close();
    });
}

function prefetchRun(saveData, reach = () => {}) {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    window.IWACUtils = { debounce: (callback) => callback, onReady: (callback) => callback() };
    if (saveData !== undefined) {
        Object.defineProperty(window.navigator, 'connection', { configurable: true, value: { saveData } });
    }
    const fetched = [];
    window.fetch = (url) => {
        fetched.push(String(url));
        return new Promise(() => {});
    };
    // A browser with idle time to give must not be asked for any.
    window.requestIdleCallback = (callback) => callback();
    runAsset(dom, 'linked-resources.js');
    window.document.querySelectorAll('.linked-footer a.next').forEach((next) => reach(next, window));
    dom.window.close();
    return fetched;
}

const hover = (next, window) => next.dispatchEvent(new window.PointerEvent('pointerenter'));

test('a page is warmed when the reader reaches for its link, not before (regression: one extra render per visit)', () => {
    assert.deepEqual(prefetchRun(undefined), [], 'a visit alone fetches nothing');
    // Each root's own next page, once: the block's is ?lr_page=, not the ledger's.
    const warmed = [
        `${fixtureUrl('item-set.en')}?lr_page=2#resources-linked`,
        fixtureUrl('item-set.xhr-page-2.en'),
    ];
    assert.deepEqual(prefetchRun(false, hover), warmed);
    assert.deepEqual(prefetchRun(undefined, hover), warmed);
    assert.deepEqual(prefetchRun(undefined, (next) => next.focus()), warmed);
    assert.deepEqual(prefetchRun(undefined, (next, window) => { hover(next, window); next.focus(); }), warmed);
});

test('Save-Data turns off speculative page fetches', () => {
    assert.deepEqual(prefetchRun(true, hover), []);
});

// ---- The search and the sort ------------------------------------------------

/** item-set.en with linked-resources.js running and every fetch held. */
function searchRun() {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    window.IWACUtils = { debounce: (callback) => callback, onReady: (callback) => callback() };
    const pending = [];
    window.fetch = (url) => new Promise((resolve) => pending.push({ url: String(url), resolve }));
    const respond = async (name) => {
        pending.shift().resolve({ ok: true, text: async () => fixtureHtml(name) });
        await flush();
        await flush();
    };
    runAsset(dom, 'linked-resources.js');
    const doc = window.document;
    const type = (rootId, text) => {
        const input = doc.querySelector(`#${rootId} .linked-resources__search-input`);
        input.focus();
        input.value = text;
        input.dispatchEvent(new window.Event('input'));
        return input;
    };
    return { dom, window, doc, pending, respond, type };
}

test('the block searches every linked item, and the field keeps the reader in it', async () => {
    const { dom, window, doc, pending, respond, type } = searchRun();
    const before = titles(doc.getElementById('linked-resources'));

    // One letter is not a search yet.
    type('linked-resources', 'r');
    assert.equal(pending.length, 0);

    type('linked-resources', 'ramadan');
    assert.deepEqual(pending.map((request) => request.url), [fixtureUrl('item-set.xhr-search.en') + '#resources-linked']);
    // The reader types on while the request is out.
    doc.querySelector('#linked-resources .linked-resources__search-input').value = 'ramadan à';
    await respond('item-set.xhr-search.en');

    const found = titles(doc.getElementById('linked-resources'));
    assert.deepEqual(found, titlesIn(window, 'item-set.xhr-search.en', 'linked-resources'));
    assert.equal(found.length, 4);
    assert.ok(found.every((title) => /ramadan/i.test(title)), 'every row matches');
    // The oldest article is on the block's page 2 (newest first, 26 rows):
    // finding it means the search ran over every linked item, not the rows
    // on screen.
    const oldest = 'Le Ramadan à Bobo-Dioulasso';
    assert.ok(!before.includes(oldest), 'the oldest article must be off the first page for this test to mean anything');
    assert.ok(found.includes(oldest));

    const input = doc.querySelector('#linked-resources .linked-resources__search-input');
    assert.equal(doc.activeElement, input, 'focus stays in the field');
    assert.equal(input.value, 'ramadan à', "the reader's later keystrokes survive the swap");
    // ...and are asked for in turn.
    assert.equal(pending.length, 1);
    assert.match(pending[0].url, /lr_q=ramadan\+%C3%A0/);
    assert.equal(
        doc.querySelector('#linked-resources .linked-resources__status').textContent,
        '4 resources found'
    );
    assert.ok(doc.querySelector('#linked-resources .linked-resources__apply').hidden, 'Apply is for readers without the script');
    dom.window.close();
});

test('a new order re-sorts every linked item, and one search is one history entry', async () => {
    const { dom, window, doc, pending, respond, type } = searchRun();
    const startLength = window.history.length;

    const select = doc.querySelector('#linked-resources .linked-resources__sort-select');
    select.focus();
    select.value = 'title-asc';
    select.dispatchEvent(new window.Event('change'));
    assert.deepEqual(pending.map((request) => request.url), [fixtureUrl('item-set.xhr-sort-title.en') + '#resources-linked']);
    await respond('item-set.xhr-sort-title.en');

    const sorted = titles(doc.getElementById('linked-resources'));
    assert.deepEqual(sorted, titlesIn(window, 'item-set.xhr-sort-title.en', 'linked-resources'));
    const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
    assert.deepEqual([...sorted].sort(collator.compare), sorted, 'A–Z');
    assert.equal(doc.activeElement.id, 'linked-resources-sort', 'focus stays on the select');
    assert.equal(window.history.length, startLength + 1);

    // A search after it replaces that entry rather than adding one.
    type('linked-resources', 'ramadan');
    assert.match(pending[0].url, /[?&]lr_q=ramadan&lr_sort=title-asc#resources-linked$/);
    await respond('item-set.xhr-search.en');
    assert.equal(window.history.length, startLength + 1);
    dom.window.close();
});

test('the ledger searches the whole set through core\'s title row, and Escape clears it', async () => {
    const { dom, window, doc, pending, respond, type } = searchRun();

    type('item-set-resources', 'ramadan');
    assert.deepEqual(pending.map((request) => request.url), [fixtureUrl('item-set.xhr-ledger-search.en')]);
    await respond('item-set.xhr-ledger-search.en');
    const found = titles(doc.getElementById('item-set-resources'));
    assert.deepEqual(found, titlesIn(window, 'item-set.xhr-ledger-search.en', 'item-set-resources'));
    assert.equal(found.length, 4);
    // The block is untouched.
    assert.deepEqual(titles(doc.getElementById('linked-resources')), titlesIn(window, 'item-set.en', 'linked-resources'));

    // Emptied, the search drops its whole title row from the address.
    const input = doc.querySelector('#item-set-resources .linked-resources__search-input');
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(input.value, '');
    assert.equal(pending[0].url, fixtureUrl('item-set.en'));
    dom.window.close();
});

test('a search that finds nothing says so', async () => {
    const { dom, doc, pending, respond, type } = searchRun();
    type('linked-resources', 'zzz');
    assert.equal(pending.length, 1);
    await respond('item-set.xhr-search-none.en');
    const root = doc.getElementById('linked-resources');
    assert.equal(titles(root).length, 0);
    assert.equal(root.querySelector('.linked-resources__no-results p').textContent, 'No resources match your search.');
    assert.equal(root.querySelector('.linked-resources__status').textContent, 'No resources match your search.');
    dom.window.close();
});

test('the clear button empties the search and leaves the reader in the field', async () => {
    const { dom, doc, pending, respond, type } = searchRun();
    const clear = () => doc.querySelector('#linked-resources .linked-resources__clear');
    assert.equal(clear().hidden, false, 'the script turns the button on');
    type('linked-resources', 'ramadan');
    await respond('item-set.xhr-search.en');
    clear().click();
    const input = doc.querySelector('#linked-resources .linked-resources__search-input');
    assert.equal(doc.activeElement, input);
    assert.equal(input.value, '');
    assert.equal(pending.length, 1);
    assert.equal(new URL(pending[0].url).searchParams.has('lr_q'), false);
    dom.window.close();
});

test("where IwacSearch covers the set, its surface replaces the ledger and the block still works", async () => {
    const dom = fixtureDom('item-set.search.en');
    const { window } = dom;
    const doc = window.document;
    window.IWACUtils = { debounce: (callback) => callback, onReady: (callback) => callback() };
    const pending = [];
    window.fetch = (url) => new Promise((resolve) => pending.push({ url: String(url), resolve }));
    runAsset(dom, 'linked-resources.js');

    assert.equal(doc.getElementById('item-set-resources'), null, 'no ledger');
    assert.ok(doc.querySelector('.item-set-items [data-iwac-search-root][data-iwac-block-id="set"]'), "the module's mount");
    assert.equal(doc.querySelector('.item-set-items .browse-controls'), null, "core's sort and filters go with the ledger");
    assert.deepEqual(Object.keys(window.history.state.linkedResources), ['linked-resources']);

    const input = doc.querySelector('#linked-resources .linked-resources__search-input');
    input.focus();
    input.value = 'ramadan';
    input.dispatchEvent(new window.Event('input'));
    assert.equal(pending[0].url, fixtureUrl('item-set.xhr-search.en') + '#resources-linked');
    dom.window.close();
});

/** The item-set page with linked-resources.js running and every fetch held for respond(). */
function heldPage() {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    window.IWACUtils = { debounce: (callback) => callback, onReady: (callback) => callback() };
    const pending = [];
    window.fetch = (url) => new Promise((resolve) => pending.push({ url: String(url), resolve }));
    const respond = async (request, name) => {
        request.resolve({ ok: true, text: async () => fixtureHtml(name) });
        await flush();
        await flush();
    };
    runAsset(dom, 'linked-resources.js');
    return { dom, doc: window.document, pending, respond };
}

test('a facet chip activated from the keyboard keeps focus on that chip after the swap', async () => {
    const { dom, doc, pending, respond } = heldPage();
    const chip = [...doc.querySelectorAll('#linked-resources .linked-resources__facet')]
        .find((a) => a.querySelector('.linked-resources__facet-label').textContent.trim() === 'Subject');
    chip.focus();
    chip.click();
    await respond(pending[0], 'item-set.xhr-subject.en');
    const focused = doc.activeElement;
    assert.ok(focused.matches('#linked-resources .linked-resources__facet.is-active'), `focus on ${focused.outerHTML.slice(0, 80)}`);
    assert.equal(focused.querySelector('.linked-resources__facet-label').textContent.trim(), 'Subject');
    dom.window.close();
});

test('a pager arrow activated from the keyboard keeps focus on that arrow after the swap', async () => {
    const { dom, doc, pending, respond } = heldPage();
    const next = doc.querySelector('#item-set-resources a.pagination-nav.next');
    next.focus();
    next.click();
    await respond(pending[0], 'item-set.xhr-page-2.en');
    assert.ok(doc.activeElement.matches('#item-set-resources a.pagination-nav.next'), `focus on ${doc.activeElement.outerHTML.slice(0, 80)}`);
    dom.window.close();
});

test('a swap that answers after focus left the block does not pull focus back', async () => {
    const { dom, doc, pending, respond } = heldPage();
    const next = doc.querySelector('#item-set-resources a.pagination-nav.next');
    next.focus();
    next.click();
    // The reader tabs on, out of the listing, before the response lands.
    const elsewhere = doc.querySelector('#linked-resources .linked-resources__facet');
    elsewhere.focus();
    await respond(pending[0], 'item-set.xhr-page-2.en');
    assert.equal(doc.activeElement, elsewhere);
    dom.window.close();
});

// ---- Stalled responses -------------------------------------------------------

/**
 * item-set.en with both next pages warmed by hover, every fetch held (aborting
 * when its signal does), and the 15-second request deadlines captured so a
 * test can let them expire.
 */
function stalledRun() {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    window.IWACUtils = { debounce: (callback) => callback, onReady: (callback) => callback() };
    const deadlines = new Map();
    let nextTimer = 1;
    window.setTimeout = (callback, delay) => {
        const id = nextTimer++;
        if (delay >= 15000) deadlines.set(id, callback);
        return id;
    };
    window.clearTimeout = (id) => deadlines.delete(id);
    // Let the `count` oldest deadlines run (all of them by default).
    const expire = async (count = Infinity) => {
        const due = [...deadlines.entries()].slice(0, count);
        due.forEach(([id]) => deadlines.delete(id));
        due.forEach(([, callback]) => callback());
        await flush();
        await flush();
    };
    const pending = [];
    window.fetch = (url, init = {}) => new Promise((resolve, reject) => {
        pending.push({ url: String(url), resolve });
        if (init.signal) init.signal.addEventListener('abort', () => reject(init.signal.reason));
    });
    const warnings = [];
    window.console.warn = (...args) => warnings.push(args.join(' '));
    runAsset(dom, 'linked-resources.js');
    window.document.querySelectorAll('.linked-footer a.next').forEach((next) => hover(next, window));
    return { dom, window, doc: window.document, pending, expire, deadlines, warnings };
}

test('a stalled prefetch gives way to a fresh request', async () => {
    const { dom, doc, pending, expire } = stalledRun();
    const ledger = () => doc.getElementById('item-set-resources');
    const url = fixtureUrl('item-set.xhr-page-2.en');
    assert.equal(pending.filter((request) => request.url === url).length, 1, 'the next page is warmed');

    // The click waits on the warmed request, which never answers.
    ledger().querySelector('.linked-footer a.pagination-nav.next').click();
    await flush();
    assert.equal(ledger().getAttribute('aria-busy'), 'true');

    // Both roots' next pages were warmed first; their two deadlines run
    // out, the swap's (set at the click) has time left.
    await expire(2);
    const fresh = pending.filter((request) => request.url === url);
    assert.equal(fresh.length, 2, 'the swap asks again once the prefetch is dropped');
    fresh[1].resolve({ ok: true, text: async () => fixtureHtml('item-set.xhr-page-2.en') });
    await flush();
    await flush();

    assert.equal(ledger().hasAttribute('aria-busy'), false);
    assert.deepEqual(titles(ledger()), titlesIn(dom.window, 'item-set.xhr-page-2.en', 'item-set-resources'));
    dom.window.close();
});

test('a stalled swap stops being busy and falls back to a page load', async () => {
    const { dom, doc, expire, deadlines, warnings } = stalledRun();
    const ledger = () => doc.getElementById('item-set-resources');
    ledger().querySelector('.linked-footer a.pagination-nav.next').click();
    await flush();
    // The prefetch and the swap both run out: the swap gives up rather than
    // asking again, and reloads.
    await expire();

    assert.equal(ledger().hasAttribute('aria-busy'), false, 'the region is not left busy');
    assert.ok(warnings.some((line) => line.includes('falling back to full reload')));
    assert.equal(deadlines.size, 0, 'no deadline outlives its request');
    dom.window.close();
});

test('a search still pausing when a facet swap lands does not undo that swap (regression: detached form)', async () => {
    const dom = fixtureDom('item-set.en');
    const { window } = dom;
    const held = [];
    window.IWACUtils = {
        debounce: (callback) => (...args) => held.push(() => callback(...args)),
        onReady: (callback) => callback(),
    };
    const pending = [];
    window.fetch = (url) => new Promise((resolve) => pending.push({ url: String(url), resolve }));
    runAsset(dom, 'linked-resources.js');
    const doc = window.document;

    const input = doc.querySelector('#linked-resources .linked-resources__search-input');
    input.focus();
    input.value = 'ramadan';
    input.dispatchEvent(new window.Event('input'));
    assert.equal(held.length, 1, 'the search waits out its pause');

    const chip = [...doc.querySelectorAll('#linked-resources .linked-resources__facet')]
        .find((a) => a.querySelector('.linked-resources__facet-label').textContent.trim() === 'Subject');
    // Focus leaves the field for the chip (were it still in the field, the
    // swap would carry the text over and rightly search again).
    chip.focus();
    chip.click();
    assert.equal(pending.length, 1);
    pending.shift().resolve({ ok: true, text: async () => fixtureHtml('item-set.xhr-subject.en') });
    await flush();
    await flush();
    assert.ok(doc.querySelector('#linked-resources .linked-resources__facet.is-active'), 'the facet swap landed');

    // The pause ends on the form the swap replaced.
    held.forEach((fire) => fire());
    assert.equal(pending.length, 0, 'the replaced form asks for nothing');
    dom.window.close();
});
