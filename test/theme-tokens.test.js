'use strict';

// The token vocabulary (scripts/lib/theme-tokens.js) publishes every name the
// theme defines as `names` in tokens.json, which the sibling modules check
// against. A name read from a stale generated file would stay "defined" after
// its source was gone.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { collectDefinedTokenNames } = require('../scripts/lib/theme-tokens');

test('runtime tokens come from authored scripts, not their minified twins', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iwac-tokens-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const write = (file, src) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), src);
    };
    // The source was renamed; the committed twin has not been rebuilt yet.
    write('asset/js/carousel.js', "track.style.setProperty('--carousel-offset-new', x);");
    write('asset/js/dist/carousel.min.js', 'e.style.setProperty("--carousel-offset-old",t);');
    // A vendored, pre-minified library is not the theme's either.
    write('asset/js/vendor.min.js', 'e.style.setProperty("--vendor-thing",t);');

    const names = collectDefinedTokenNames(root);
    assert.ok(names.has('--carousel-offset-new'));
    assert.ok(!names.has('--carousel-offset-old'), 'a setter removed from source stays out of the vocabulary');
    assert.ok(!names.has('--vendor-thing'));
});
