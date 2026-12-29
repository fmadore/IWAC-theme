'use strict';

// Focused regression tests for theme resource pages:
// - PHP helper lazy-loading, cross-helper require_once, escaping and count hygiene
// - Harmonized FR/EN metadata term labels and @translate extraction markers
// - Person authority dossier & relocated Mirador viewer CSS/DOM contracts
// - Mobile compact bibliographic headline step-down

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDom, flush, runAsset } = require('../test-support/dom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('resource templates fetch each theme helper before calling its static methods', () => {
    const checks = [
        ['view/common/breadcrumbs.phtml', 'SitePageBySlug', '\\OmekaTheme\\Helper\\SitePageBySlug::'],
        ['view/common/item-dateline.phtml', 'TypeName', '$typeNameHelper::'],
        ['view/common/resource-values.phtml', 'ResourceValues', '$rv::'],
        ['view/omeka/site/item/show.phtml', 'TypeName', '$typeName::'],
        ['view/common/resource-regions.phtml', 'TypeName', '$typeName::'],
        ['view/common/resource-regions.phtml', 'ResourceValues', '$rvHelper::'],
        ['view/common/resource-regions.phtml', 'MediaKind', '$mediaKind::'],
        ['view/common/resource-regions.phtml', 'LinkedResourcesPaging', '$lrPaging::'],
    ];

    for (const [file, helper, staticCall] of checks) {
        const src = read(file);
        const pluginAt = src.indexOf(`plugin('${helper}')`);
        const callAt = src.indexOf(staticCall);
        assert.notEqual(pluginAt, -1, `${file} must fetch plugin('${helper}')`);
        assert.notEqual(callAt, -1, `${file} must call ${staticCall}`);
        assert.ok(pluginAt < callAt, `${file} calls ${staticCall} before plugin('${helper}')`);
    }

    assert.match(read('helper/SitePageBySlug.php'), /require_once __DIR__ \. '\/TypeName\.php';/);
    assert.match(read('helper/ResourceValues.php'), /require_once __DIR__ \. '\/AiGeneratedTerms\.php';/);
});

test('resource templates escape translations, format counts with Figure, and clear omitted terms in finally', () => {
    const templates = [
        'view/common/breadcrumbs.phtml',
        'view/common/item-dateline.phtml',
        'view/common/resource-values.phtml',
        'view/omeka/site/item/show.phtml',
        'view/common/resource-regions.phtml',
    ];

    for (const file of templates) {
        const src = read(file);
        assert.doesNotMatch(src, /echo\s+\$(?:this->)?translate\s*\(/, `${file} echoes a translation unescaped`);
        assert.doesNotMatch(src, /\bnumber_format\s*\(/, `${file} formats a count without Figure`);
        assert.doesNotMatch(src, /\btranslatePlural\s*\(/, `${file} relies on translatePlural (not registered in FakeView)`);
    }

    const regions = read('view/common/resource-regions.phtml');
    assert.match(regions, /markOmitted\(\$resource,\s*'dcterms:description'\)/);
    assert.match(regions, /finally\s*\{[\s\S]*clearOmitted\(\$resource,\s*'dcterms:description'\)/);
});

test('ResourceValues::TERM_LABELS covers all harmonized metadata terms with @translate markers', () => {
    const src = read('helper/ResourceValues.php');
    const expected = [
        ['dcterms:creator', 'Author(s)'],
        ['bibo:authorList', 'Author(s)'],
        ['bibo:pages', 'Pages'],
        ['bibo:numPages', 'Pages'],
        ['bibo:pageStart', 'First page'],
        ['bibo:pageEnd', 'Last page'],
        ['bibo:doi', 'DOI'],
        ['foaf:gender', 'Gender'],
        ['foaf:birthday', 'Date of birth'],
        ['bibo:editor', 'Editor'],
        ['dcterms:publisher', 'Publisher'],
    ];

    for (const [term, label] of expected) {
        const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`'${term}'\\s*=>\\s*'${escapedLabel}',\\s*// @translate`);
        assert.match(src, re, `missing @translate TERM_LABELS entry for ${term} => ${label}`);
    }
});

test('resource-show stylesheet preserves broadsheet rules, mobile title step-down and Mirador stacking', () => {
    const scss = read('asset/sass/components/resource-show/_resource-show.scss');

    assert.match(
        scss,
        /h1\.resource-title--compact\s*\{\s*@media \(max-width: #\{\$md - 1px\}\)\s*\{\s*font-size:\s*var\(--text-2xl\);/
    );
    assert.match(scss, /&\.resource--person\s*\{[\s\S]*background-color:\s*var\(--type-entity-personnes\);/);
    assert.match(scss, /\.person-dossier\s*\{[\s\S]*border-radius:\s*0;[\s\S]*box-shadow:\s*none;/);
    assert.match(scss, /&__jump\s*\{[\s\S]*&:visited\s*\{[\s\S]*color:\s*var\(--ink-on-primary\);/);
    assert.match(scss, /&__portrait-link\s*\{[\s\S]*&:visited\s*\{[\s\S]*color:\s*var\(--ink\);/);
    assert.match(scss, /&__provenance\s*\{[\s\S]*\.property__ai-eu\s*\{[\s\S]*@include icon-mask\("\.\.\/img\/ai-generated-eu\.svg"\);/);
    assert.match(scss, /prefers-reduced-motion:\s*reduce/);
    assert.match(scss, /forced-colors:\s*active/);

    // .person-viewer must not create a stacking context that traps Mirador's
    // maximized overlay beneath the sticky header.
    const viewerMatch = /\.person-viewer\s*\{([\s\S]*?)\r?\n {4}\}/.exec(scss);
    assert.ok(viewerMatch, '.person-viewer block missing');
    const viewerBlock = viewerMatch[1];
    assert.doesNotMatch(viewerBlock, /\b(?:position|z-index|transform|isolation|contain|opacity)\s*:/);
});

test('person dossier annotations and relocated Mirador viewer stay interactive', async () => {
    const dom = createDom(`<!DOCTYPE html>
<html lang="en-US">
<body class="item resource show resource--person" data-theme="dark">
    <main id="content">
        <section class="person-dossier person-dossier--with-portrait" aria-label="Biographical overview">
            <figure class="person-dossier__portrait">
                <a class="person-dossier__portrait-link" href="#person-viewer">
                    <span class="person-dossier__portrait-frame"><img src="/files/medium/portrait.jpg" alt=""></span>
                    <span class="person-dossier__viewer-cta">Open image viewer</span>
                </a>
                <figcaption class="person-dossier__credit">ZMO Archive</figcaption>
            </figure>
            <div class="person-dossier__body">
                <div class="person-dossier__summary-block">
                    <p class="person-dossier__summary" dir="auto">West African Islamic scholar.</p>
                    <div class="person-dossier__provenance">
                        <span class="property__ai-eu" role="img" aria-label="AI-generated content — verify against the original source."></span>
                        <div class="annotation-btn">
                            <button type="button" class="annotation-trigger" aria-expanded="false" aria-controls="value-annotation-701" aria-label="Show annotation">
                                <span class="o-icon-annotation" aria-hidden="true"></span>
                            </button>
                            <div id="value-annotation-701" class="annotation-tooltip" role="region" aria-labelledby="value-annotation-701-heading" aria-hidden="true">
                                <div class="annotation-tooltip__wrapper">
                                    <p id="value-annotation-701-heading" class="annotation-tooltip__heading">Value Annotations</p>
                                    <dl><div class="property"><dt>AI Model</dt><dd>Claude</dd></div></dl>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="person-dossier__actions">
                    <a class="person-dossier__jump" href="#resources-linked">
                        <span class="person-dossier__jump-label">View linked resources</span>
                        <span class="person-dossier__jump-count">12</span>
                    </a>
                </div>
            </div>
        </section>
        <div class="regions-container regions-container--main">
            <div class="main-region">
                <div class="metadata">
                    <div id="resources-linked" class="resources-linked"></div>
                    <section id="person-viewer" class="person-viewer" aria-labelledby="person-viewer-heading">
                        <h2 id="person-viewer-heading" class="person-viewer__heading">Image viewer</h2>
                        <div class="block resource-block block-mirador">
                            <div id="mirador-1" class="mirador viewer"></div>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    </main>
</body>
</html>`);

    const { window } = dom;
    const doc = window.document;
    window.matchMedia = () => ({ matches: false, addEventListener() {} });
    window.IWACUtils = { onReady: (callback) => callback() };

    const listeners = [];
    const dispatched = [];
    const windows = { w1: { maximized: false } };
    const store = {
        getState: () => ({ windows }),
        subscribe(listener) {
            listeners.push(listener);
            return () => {};
        },
        dispatch(action) {
            dispatched.push(JSON.parse(JSON.stringify(action)));
        },
    };
    window.miradors = { 'mirador-1': { store } };

    runAsset(dom, 'annotations.js');
    runAsset(dom, 'mirador-theme-sync.js');

    // Dossier annotation opens on click and closes on Escape, returning focus.
    const trigger = doc.querySelector('.person-dossier .annotation-trigger');
    const panel = doc.getElementById('value-annotation-701');
    trigger.click();
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(panel.getAttribute('aria-hidden'), 'false');
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(panel.getAttribute('aria-hidden'), 'true');
    assert.equal(doc.activeElement, trigger);

    // Relocated Mirador still receives theme updates and full-page maximize lift.
    assert.deepEqual(dispatched[0], { type: 'mirador/UPDATE_CONFIG', config: { selectedTheme: 'dark' } });
    windows.w1.maximized = true;
    listeners.forEach((listener) => listener());
    await flush();
    assert.ok(doc.getElementById('mirador-1').classList.contains('is-maximized'));
    assert.ok(doc.body.classList.contains('mirador-maximized'));

    dom.window.close();
});
