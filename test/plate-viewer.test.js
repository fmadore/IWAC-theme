'use strict';

// The French About page, rendered from the real templates: three Asset blocks
// (common/block-layout/asset.phtml) — one image named by its caption, one by
// its alt text, one linked to a page — inside core's page-block grid. French,
// so every string the viewer shows is one the template's island supplied, not
// the script's English fallback.

const test = require('node:test');
const assert = require('node:assert/strict');
const { runAsset } = require('../test-support/dom');
const { fixtureDom } = require('../test-support/fixtures');

// jsdom ships no <dialog> behaviour, no Web Animations and no scrollIntoView.
// The script guards `animate` itself (that guard is what makes it degrade on an
// older engine), so only the other two are stubbed — and showModal/close are
// stubbed as the real thing behaves: toggling `open`.
function prepare(dom) {
    dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
    dom.window.IWACUtils = {
        debounce: (callback) => callback,
        onReady: (callback) => callback(),
    };
    const dialogProto = dom.window.HTMLDialogElement.prototype;
    dialogProto.showModal = function showModal() { this.open = true; };
    dialogProto.close = function close() { this.open = false; };
    dom.window.Element.prototype.scrollIntoView = function scrollIntoView() {};
}

function aboutPage(edit = () => {}) {
    const dom = fixtureDom('page-about.fr');
    prepare(dom);
    edit(dom.window.document);
    runAsset(dom, 'plate-viewer.js');
    return { dom, doc: dom.window.document };
}

test('an asset that links to a page keeps its link and is not enhanced', () => {
    const { dom, doc } = aboutPage();
    assert.equal(doc.querySelectorAll('.plate-trigger').length, 2);
    const linked = doc.querySelector('.block-asset .asset a img');
    assert.ok(linked, 'the page-linked asset is missing from the fixture');
    assert.equal(linked.closest('.plate-trigger'), null);
    dom.window.close();
});

test('triggers take their translated name from the caption, falling back to alt', () => {
    const { dom, doc } = aboutPage();
    const triggers = doc.querySelectorAll('.plate-trigger');
    assert.equal(triggers[0].getAttribute('aria-label'), 'Afficher en plein écran : Bibliothèque nationale du Togo');
    assert.equal(triggers[1].getAttribute('aria-label'), 'Afficher en plein écran : Frédérick Madore');
    assert.equal(triggers[0].getAttribute('aria-haspopup'), 'dialog');
    // The image itself is preserved, not replaced.
    assert.equal(triggers[0].querySelector('img').getAttribute('alt'), 'Bibliothèque nationale du Togo');
    dom.window.close();
});

test('the series steps, bounds its ends, and announces position', () => {
    const { dom, doc } = aboutPage();
    doc.querySelectorAll('.plate-trigger')[0].click();

    const dialog = doc.querySelector('dialog.plate-viewer');
    const status = dialog.querySelector('[role="status"]');
    const prev = dialog.querySelector('.plate-viewer__step--prev');
    const next = dialog.querySelector('.plate-viewer__step--next');

    assert.equal(dialog.open, true);
    assert.equal(dialog.getAttribute('aria-label'), 'Visionneuse d’images');
    assert.equal(prev.getAttribute('aria-label'), 'Image précédente');
    const ends = () => [prev, next].map((button) => button.getAttribute('aria-disabled'));
    assert.deepEqual(ends(), ['true', 'false']);
    assert.equal(status.textContent, 'Image 1 sur 2. Bibliothèque nationale du Togo');
    assert.equal(dialog.querySelector('.plate-viewer__counter').textContent, '12');

    // Reaching the last image keeps focus on the button that did it
    // (regression: it was disabled, focus fell to <body> and the keys died).
    next.focus();
    next.click();
    assert.equal(status.textContent, 'Image 2 sur 2');
    assert.deepEqual(ends(), ['false', 'true']);
    assert.equal(doc.activeElement, next);
    next.click();
    assert.equal(status.textContent, 'Image 2 sur 2', 'a press at the end does nothing');
    // No caption on the second asset — the line is removed, not left blank.
    assert.equal(dialog.querySelector('.plate-viewer__caption').hidden, true);
    dom.window.close();
});

test('zoomed in, the keys pan the plate instead of leaving it; Home and End are its top and bottom', () => {
    const { dom, doc } = aboutPage();
    doc.querySelectorAll('.plate-trigger img').forEach((img) => {
        Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1200 });
        Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 800 });
    });
    doc.querySelectorAll('.plate-trigger')[0].click();
    const dialog = doc.querySelector('dialog.plate-viewer');
    const frame = dialog.querySelector('.plate-viewer__frame');
    dialog.querySelector('.plate-viewer__plate').getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });
    Object.defineProperty(frame, 'clientHeight', { configurable: true, value: 200 });
    Object.defineProperty(frame, 'scrollHeight', { configurable: true, value: 800 });
    const counter = dialog.querySelector('.plate-viewer__counter-now');
    const press = (key) => {
        const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        dialog.dispatchEvent(event);
        return event.defaultPrevented;
    };

    dialog.querySelector('.plate-viewer__tool--zoom').click();
    assert.ok(dialog.classList.contains('is-zoomed'));
    frame.scrollLeft = 100;
    frame.scrollTop = 100;
    assert.equal(press('ArrowRight'), true);
    assert.equal(frame.scrollLeft, 180);
    press('ArrowUp');
    assert.equal(frame.scrollTop, 20);
    press('End');
    assert.equal(frame.scrollTop, 820, 'the browser clamps it to the bottom');
    assert.equal(counter.textContent, '1', 'still the same image');
    assert.equal(press('Enter'), false, 'other keys are left alone');

    dialog.querySelector('.plate-viewer__tool--zoom').click();
    press('ArrowRight');
    assert.equal(counter.textContent, '2', 'fitted, the arrows step again');
    dom.window.close();
});

test('closing scrolls the page only when the reader stepped to another image', async () => {
    const { dom, doc } = aboutPage();
    const scrolled = [];
    dom.window.Element.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this); };
    const triggers = doc.querySelectorAll('.plate-trigger');
    const close = async () => {
        doc.querySelector('dialog.plate-viewer .plate-viewer__tool--close').click();
        await new Promise((resolve) => { dom.window.setTimeout(resolve, 350); });
    };
    triggers[0].click();
    await close();
    assert.deepEqual(scrolled, []);
    triggers[0].click();
    doc.querySelector('.plate-viewer__step--next').click();
    await close();
    assert.deepEqual(scrolled, [triggers[1]]);
    dom.window.close();
});

// Regression: the close flight fills forwards, so the next open cancels it to
// clear the transform. An un-guarded oncancel handler ran finish() there and
// closed the dialog milliseconds after showModal() opened it.
test('the viewer survives repeated open/close cycles', async () => {
    const { dom, doc } = aboutPage();
    const trigger = doc.querySelectorAll('.plate-trigger')[0];

    for (let pass = 0; pass < 3; pass += 1) {
        trigger.click();
        const dialog = doc.querySelector('dialog.plate-viewer');
        assert.equal(dialog.open, true, `pass ${pass}: dialog opened`);

        dialog.dispatchEvent(new dom.window.Event('cancel', { cancelable: true }));
        await new Promise((resolve) => { dom.window.setTimeout(resolve, 350); });
        assert.equal(dialog.open, false, `pass ${pass}: dialog closed`);
        assert.equal(doc.documentElement.classList.contains('has-plate-viewer'), false);
        assert.equal(doc.activeElement, trigger, `pass ${pass}: focus returned`);
    }
    dom.window.close();
});

test('English fallbacks apply when the template has not shipped its string island', () => {
    // Today's asset.phtml always ships the island; an older deployed one did
    // not. Take today's page back to that: strip the island, and keep only
    // the first image.
    const { dom, doc } = aboutPage((doc) => {
        doc.querySelectorAll('.assets').forEach((assets) => {
            [...assets.attributes].filter((a) => a.name.startsWith('data-plate-')).forEach((a) => assets.removeAttribute(a.name));
        });
        doc.querySelectorAll('.block-asset').forEach((block, index) => { if (index > 0) block.remove(); });
    });

    assert.equal(
        doc.querySelector('.plate-trigger').getAttribute('aria-label'),
        'View full screen: Bibliothèque nationale du Togo',
    );
    doc.querySelector('.plate-trigger').click();
    const dialog = doc.querySelector('dialog.plate-viewer');
    // A single plate is not a series: no counter, no step controls.
    assert.ok(dialog.classList.contains('plate-viewer--single'));
    assert.equal(dialog.querySelector('[role="status"]').textContent, 'Image 1 of 1. Bibliothèque nationale du Togo');
    dom.window.close();
});

// Regression: a second close during the 220 ms close flight measured the moving
// plate and started another flight, cancelling the first — whose oncancel shut
// the dialog at once instead of letting the plate land.
test('a second close while the plate flies home does not cut the flight short', () => {
    const { dom, doc } = aboutPage();
    const animations = [];
    dom.window.Element.prototype.animate = function animate() {
        const animation = {
            onfinish: null,
            oncancel: null,
            cancel() { if (this.oncancel) this.oncancel(); },
            finish() { if (this.onfinish) this.onfinish(); },
        };
        if (this.matches('.plate-viewer *') && this.tagName === 'IMG') animations.push(animation);
        return animation;
    };
    // jsdom does no layout; a flight needs boxes with a size.
    dom.window.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
    const trigger = doc.querySelectorAll('.plate-trigger')[0];
    trigger.click();
    const dialog = doc.querySelector('dialog.plate-viewer');
    const cancel = () => dialog.dispatchEvent(new dom.window.Event('cancel', { cancelable: true }));

    cancel();
    const started = animations.length;
    cancel();
    assert.equal(dialog.open, true, 'still flying home');
    assert.equal(animations.length, started, 'no second flight');
    animations[animations.length - 1].finish();
    assert.equal(dialog.open, false);
    dom.window.close();
});

test('a plate whose thumbnail never loaded drops the last box and offers zoom once its copy arrives', () => {
    const { dom, doc } = aboutPage((document) => {
        const thumbs = document.querySelectorAll('.block-asset .asset img');
        // The first thumbnail is decoded, the second is lazy and never was.
        Object.defineProperty(thumbs[0], 'naturalWidth', { configurable: true, value: 2400 });
        Object.defineProperty(thumbs[0], 'naturalHeight', { configurable: true, value: 1600 });
    });
    dom.window.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 400 });
    doc.querySelectorAll('.plate-trigger')[0].click();
    const dialog = doc.querySelector('dialog.plate-viewer');
    const plate = dialog.querySelector('.plate-viewer__plate');
    const zoom = dialog.querySelector('.plate-viewer__tool--zoom');
    assert.equal(plate.getAttribute('width'), '2400');
    assert.equal(zoom.hidden, false);

    dialog.querySelector('.plate-viewer__step--next').click();
    assert.equal(plate.hasAttribute('width'), false, "the previous plate's width is not kept");
    assert.equal(plate.hasAttribute('height'), false);
    assert.equal(zoom.hidden, true, 'no size yet, no zoom');

    // The viewer's own copy of the image arrives.
    Object.defineProperty(plate, 'naturalWidth', { configurable: true, value: 3000 });
    plate.dispatchEvent(new dom.window.Event('load'));
    assert.equal(zoom.hidden, false, 'zoom is offered once the size is known');
    dom.window.close();
});

test('the series does not step while the plate flies home', () => {
    const { dom, doc } = aboutPage();
    dom.window.Element.prototype.animate = function animate() {
        return { onfinish: null, oncancel: null, cancel() {}, finish() {} };
    };
    dom.window.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
    doc.querySelectorAll('.plate-trigger')[0].click();
    const dialog = doc.querySelector('dialog.plate-viewer');
    const status = dialog.querySelector('[role="status"]');
    const before = status.textContent;
    dialog.dispatchEvent(new dom.window.Event('cancel', { cancelable: true }));
    dialog.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    dialog.querySelector('.plate-viewer__step--next').click();
    assert.equal(status.textContent, before, 'no step under the departing plate');
    dom.window.close();
});
