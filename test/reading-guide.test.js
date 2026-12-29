'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDom, runAsset } = require('../test-support/dom');

function guide(count) {
    const dom = createDom(`
        <div class="blocks" data-reading-guide="Sommaire">
          <div class="blocks-inner">
            <div class="block-html"><p>Introduction</p></div>
            <div class="block-html">
              <h2 id="été">Été <em>1965</em></h2>
              ${'<h2>Archives</h2>'.repeat(count - 1)}
              <aside><h2>Note</h2></aside>
            </div>
            <div id="reading-section-1"><h2>Chart</h2></div>
          </div>
        </div>`);
    dom.window.IWACUtils = { onReady: callback => callback() };
    runAsset(dom, 'reading-guide.js');
    return dom;
}

test('guide links only prose headings, preserves existing fragments and avoids collisions', t => {
    const dom = guide(4);
    t.after(() => dom.window.close());
    const doc = dom.window.document;
    const nav = doc.querySelector('nav[aria-label="Sommaire"]');
    const links = [...nav.querySelectorAll('a')];
    assert.equal(links.length, 4);
    assert.equal(links[0].textContent, 'Été 1965');
    assert.equal(links[0].hash, '#%C3%A9t%C3%A9');
    assert.equal(links[1].hash, '#reading-section-2');
    assert.equal(new Set(links.map(a => a.hash)).size, 4);
    for (const link of links) {
        assert.equal(doc.getElementById(decodeURIComponent(link.hash.slice(1))).textContent, link.textContent);
    }
});

test('a chart and a footnote do not turn a short page into a guide', t => {
    const dom = guide(3);
    t.after(() => dom.window.close());
    assert.equal(dom.window.document.querySelector('nav'), null);
});
