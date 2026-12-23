#!/usr/bin/env node
/**
 * Every file the templates and helpers ask assetUrl() for is there.
 *
 * assetUrl() prints an address without looking at the disk, so a renamed
 * stylesheet or a script left out of the release ZIP is a 404 on the live site
 * and nothing before it. `npm run verify` checks the working tree;
 * release.yml passes the unpacked ZIP, where .gitattributes has already
 * removed what it removes.
 *
 * Read: calls with a literal path and no module (assetUrl('x', 'Omeka') is
 * somebody else's file). A path built from parts is not read.
 *
 * Usage: node scripts/check-asset-refs.js [theme directory]
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const CALL = /assetUrl\(\s*(['"])([^'"$]+)\1\s*(?:,\s*([^,)]+?)\s*)?[,)]/g;

/** @returns {{file: string, line: number, asset: string}[]} the theme assets `text` names */
function assetRefs(text, file = '') {
    const refs = [];
    for (const m of text.matchAll(CALL)) {
        if (m[3] && m[3] !== 'null') continue;
        refs.push({ file, line: text.slice(0, m.index).split('\n').length, asset: m[2] });
    }
    return refs;
}

function check(root) {
    const refs = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const target = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(target);
            else if (/\.(phtml|php)$/.test(entry.name)) {
                refs.push(...assetRefs(fs.readFileSync(target, 'utf8'), path.relative(root, target)));
            }
        }
    };
    ['view', 'helper'].forEach((dir) => walk(path.join(root, dir)));
    return { refs, missing: refs.filter((r) => !fs.existsSync(path.join(root, 'asset', r.asset))) };
}

if (require.main === module) {
    const { refs, missing } = check(path.resolve(process.argv[2] || path.join(__dirname, '..')));
    if (!refs.length) {
        console.error('✗ found no assetUrl() call: this check would pass whatever is missing');
        process.exit(1);
    }
    if (missing.length) {
        console.error('✗ the theme links assets that do not exist:');
        missing.forEach((r) => console.error(`  ${r.file}:${r.line} asset/${r.asset}`));
        process.exit(1);
    }
    console.log(`✓ all ${refs.length} theme assets named in view/ and helper/ exist`);
}

module.exports = { assetRefs, check };
