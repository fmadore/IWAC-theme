#!/usr/bin/env node
/**
 * build-i18n.js — regenerate the theme's gettext catalog without needing
 * the gettext binaries (xgettext/msgmerge/msgfmt).
 *
 *  1. Extracts every translate('…') literal from view/ and helper/ into
 *     language/template.pot (sorted, stable output).
 *  2. Merges language/fr.po against the new pot: keeps existing
 *     translations, appends new msgids with empty msgstr, drops msgids
 *     that no longer exist in the templates.
 *  3. Compiles language/fr.mo from the merged fr.po (little-endian MO).
 *
 * Untranslated (empty-msgstr) entries are omitted from the .mo, so Omeka
 * falls through to its core French catalog for strings the theme shares
 * with core ("Items", "Search", …). Only theme-specific strings need a
 * translation here.
 *
 * Usage: node scripts/build-i18n.js [--check]
 *   --check  exit non-zero if template.pot / fr.mo would change (CI guard)
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LANG_DIR = path.join(ROOT, 'language');
const SOURCE_DIRS = ['view', 'helper'];
const CHECK = process.argv.includes('--check');

// ---------------------------------------------------------------------------
// 1. Extraction
// ---------------------------------------------------------------------------

function* walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            yield* walk(full);
        } else if (/\.(phtml|php)$/.test(entry.name)) {
            yield full;
        }
    }
}

// translate('…') / translate("…") — including the plugin-variable forms
// $translate('…') used throughout the templates.
const CALL_RE = /translate\s*\(\s*('((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const PLURAL_RE = /translatePlural\s*\(\s*('((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")\s*,\s*('((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const PHP_STRING_RE = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g;

// One pass, so an escaped backslash is consumed before the character after it
// is looked at: chained replaces read `\\n` (a backslash, then n) as a newline.
const PHP_DOUBLE_ESCAPES = { n: '\n', t: '\t', '"': '"', '\\': '\\', $: '$' };

function unescapePhp(str, quote) {
    if (quote === "'") {
        return str.replace(/\\(['\\])/g, '$1');
    }
    return str.replace(/\\([nt"\\$])/g, (_, ch) => PHP_DOUBLE_ESCAPES[ch]);
}

function extract() {
    const messages = new Map(); // msgid -> Set of "file:line" refs
    const plurals = new Map(); // singular msgid -> plural msgid
    for (const dir of SOURCE_DIRS) {
        for (const file of walk(path.join(ROOT, dir))) {
            const src = fs.readFileSync(file, 'utf8');
            // Gettext references conventionally use `/`, including when the
            // catalog is rebuilt on Windows.
            const rel = path.relative(ROOT, file).split(path.sep).join('/');
            let m;
            while ((m = CALL_RE.exec(src)) !== null) {
                const quote = m[1][0];
                const raw = quote === "'" ? m[2] : m[3];
                const msgid = unescapePhp(raw, quote);
                if (!msgid) continue;
                const line = src.slice(0, m.index).split('\n').length;
                if (!messages.has(msgid)) messages.set(msgid, new Set());
                messages.get(msgid).add(`${rel}:${line}`);
            }

            while ((m = PLURAL_RE.exec(src)) !== null) {
                const singularQuote = m[1][0];
                const pluralQuote = m[4][0];
                const singular = unescapePhp(singularQuote === "'" ? m[2] : m[3], singularQuote);
                const plural = unescapePhp(pluralQuote === "'" ? m[5] : m[6], pluralQuote);
                if (!singular || !plural) continue;
                const line = src.slice(0, m.index).split('\n').length;
                if (!messages.has(singular)) messages.set(singular, new Set());
                messages.get(singular).add(`${rel}:${line}`);
                plurals.set(singular, plural);
            }

            // Dynamic lookup tables cannot call translate() at declaration
            // time. A trailing `// @translate` marks the final literal on
            // that line for extraction.
            src.split('\n').forEach((sourceLine, index) => {
                const marker = sourceLine.indexOf('// @translate');
                if (-1 === marker) return;

                const candidates = Array.from(
                    sourceLine.slice(0, marker).matchAll(PHP_STRING_RE)
                );
                const candidate = candidates.at(-1);
                if (!candidate) return;

                const quote = candidate[0][0];
                const raw = "'" === quote ? candidate[1] : candidate[2];
                const msgid = unescapePhp(raw, quote);
                if (!msgid) return;

                if (!messages.has(msgid)) messages.set(msgid, new Set());
                messages.get(msgid).add(`${rel}:${index + 1}`);
            });
        }
    }
    return { messages, plurals };
}

// ---------------------------------------------------------------------------
// 2. PO read/write
// ---------------------------------------------------------------------------

function poEscape(str) {
    return str
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\n/g, '\\n')
        .replace(/\t/g, '\\t');
}

const PO_ESCAPES = { n: '\n', t: '\t', '"': '"', '\\': '\\' };

function poUnescape(str) {
    return str.replace(/\\([nt"\\])/g, (_, ch) => PO_ESCAPES[ch]);
}

/** Minimal PO parser: returns { header, entries: Map<msgid, msgstr> }. */
function parsePo(text) {
    const entries = new Map();
    const plurals = new Map();
    let header = '';

    function readDirective(block, directive) {
        const lines = block.split('\n');
        const prefix = `${directive} `;
        const index = lines.findIndex((line) => line.startsWith(prefix));
        if (index === -1) return null;
        const parts = [];
        const first = lines[index].slice(prefix.length).trim();
        if (first.startsWith('"')) parts.push(first);
        for (let i = index + 1; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line.startsWith('"')) break;
            parts.push(line);
        }
        return parts
            .map((part) => poUnescape(part.slice(1, -1)))
            .join('');
    }

    // Split on blank lines; each block is one entry.
    for (const block of text.split(/\n\s*\n/)) {
        const msgid = readDirective(block, 'msgid');
        if (msgid === null) continue;
        const pluralId = readDirective(block, 'msgid_plural');
        if (pluralId !== null) {
            const normalized = [
                readDirective(block, 'msgstr[0]') || '',
                readDirective(block, 'msgstr[1]') || '',
            ];
            entries.set(msgid, normalized[0]);
            plurals.set(msgid, {
                msgid: pluralId,
                translations: normalized,
            });
            continue;
        }
        const msgstr = readDirective(block, 'msgstr');
        if (msgstr === null) continue;
        if (msgid === '') {
            header = msgstr;
        } else {
            entries.set(msgid, msgstr);
        }
    }
    return { header, entries, plurals };
}

function formatEntry(msgid, msgstr, refs, pluralId, pluralTranslations) {
    let out = '';
    if (refs && refs.size) {
        out += `#: ${Array.from(refs).sort().join(' ')}\n`;
    }
    out += `msgid "${poEscape(msgid)}"\n`;
    if (pluralId) {
        const translations = pluralTranslations || ['', ''];
        out += `msgid_plural "${poEscape(pluralId)}"\n`;
        out += `msgstr[0] "${poEscape(translations[0] || '')}"\n`;
        out += `msgstr[1] "${poEscape(translations[1] || '')}"\n`;
    } else {
        out += `msgstr "${poEscape(msgstr)}"\n`;
    }
    return out;
}

// ---------------------------------------------------------------------------
// 3. MO compilation (GNU gettext binary format, little-endian)
// ---------------------------------------------------------------------------

function compileMo(header, entries, plurals) {
    // Only translated entries ship; include the header (empty msgid).
    const pairs = [['', header]];
    // A .mo is binary-searched in byte order, so sort on the UTF-8 bytes, not
    // on UTF-16 code units (the two disagree past the BMP).
    for (const [id, str] of Array.from(entries.entries()).sort((a, b) =>
        Buffer.compare(Buffer.from(a[0], 'utf8'), Buffer.from(b[0], 'utf8')))) {
        const plural = plurals.get(id);
        if (plural) {
            // Every form or none: a missing form would print as an empty
            // string rather than fall back to the English.
            if (plural.translations.length && plural.translations.every(Boolean)) {
                pairs.push([
                    `${id}\0${plural.msgid}`,
                    plural.translations.join('\0'),
                ]);
            }
        } else if (str) {
            pairs.push([id, str]);
        }
    }

    const n = pairs.length;
    const origs = pairs.map(([id]) => Buffer.from(id, 'utf8'));
    const trans = pairs.map(([, str]) => Buffer.from(str, 'utf8'));

    const headerSize = 28;
    const tableSize = n * 8;
    let offset = headerSize + tableSize * 2;

    const origTable = Buffer.alloc(tableSize);
    const transTable = Buffer.alloc(tableSize);
    const strings = [];

    origs.forEach((buf, i) => {
        origTable.writeUInt32LE(buf.length, i * 8);
        origTable.writeUInt32LE(offset, i * 8 + 4);
        strings.push(buf, Buffer.from([0]));
        offset += buf.length + 1;
    });
    trans.forEach((buf, i) => {
        transTable.writeUInt32LE(buf.length, i * 8);
        transTable.writeUInt32LE(offset, i * 8 + 4);
        strings.push(buf, Buffer.from([0]));
        offset += buf.length + 1;
    });

    const head = Buffer.alloc(headerSize);
    head.writeUInt32LE(0x950412de, 0); // magic
    head.writeUInt32LE(0, 4); // revision
    head.writeUInt32LE(n, 8); // number of strings
    head.writeUInt32LE(headerSize, 12); // offset of original table
    head.writeUInt32LE(headerSize + tableSize, 16); // offset of translation table
    head.writeUInt32LE(0, 20); // hash table size
    head.writeUInt32LE(headerSize + tableSize * 2, 24); // hash table offset

    return Buffer.concat([head, origTable, transTable, ...strings]);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const { messages, plurals } = extract();
const sortedIds = Array.from(messages.keys()).sort();

// template.pot
let pot = `# IWAC-theme translation template.
# Regenerate with: npm run build:i18n
msgid ""
msgstr ""
"Project-Id-Version: IWAC-theme\\n"
"Report-Msgid-Bugs-To: https://github.com/fmadore/IWAC-theme/issues\\n"
"MIME-Version: 1.0\\n"
"Content-Type: text/plain; charset=UTF-8\\n"
"Content-Transfer-Encoding: 8bit\\n"

`;
pot += sortedIds.map((id) => formatEntry(id, '', messages.get(id), plurals.get(id))).join('\n');

// fr.po — merge
const frPath = path.join(LANG_DIR, 'fr.po');
const fr = parsePo(fs.readFileSync(frPath, 'utf8'));
const dropped = Array.from(fr.entries.keys()).filter((id) => !messages.has(id));

let po = `msgid ""
msgstr ""
"Project-Id-Version: IWAC-theme\\n"
"Language: fr\\n"
"MIME-Version: 1.0\\n"
"Content-Type: text/plain; charset=UTF-8\\n"
"Content-Transfer-Encoding: 8bit\\n"
"Plural-Forms: nplurals=2; plural=(n > 1);\\n"

`;
po += sortedIds
    .map((id) => {
        const pluralId = plurals.get(id);
        const existingPlural = fr.plurals.get(id);
        const translations = existingPlural && existingPlural.msgid === pluralId
            ? existingPlural.translations
            : ['', ''];
        return formatEntry(id, fr.entries.get(id) || '', messages.get(id), pluralId, translations);
    })
    .join('\n');

const mo = compileMo(
    'Project-Id-Version: IWAC-theme\nLanguage: fr\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nPlural-Forms: nplurals=2; plural=(n > 1);\n',
    new Map(sortedIds.map((id) => [id, fr.entries.get(id) || ''])),
    new Map(sortedIds
        .filter((id) => plurals.has(id))
        .map((id) => {
            const pluralId = plurals.get(id);
            const existing = fr.plurals.get(id);
            return [id, {
                msgid: pluralId,
                translations: existing && existing.msgid === pluralId
                    ? existing.translations
                    : ['', ''],
            }];
        }))
);

const outputs = [
    [path.join(LANG_DIR, 'template.pot'), pot],
    [frPath, po],
    [path.join(LANG_DIR, 'fr.mo'), mo],
];

let changed = false;
for (const [file, content] of outputs) {
    // One read, no existence check first: nothing can change in between.
    let current;
    try {
        current = fs.readFileSync(file);
    } catch (err) {
        if (err.code !== 'ENOENT') throw err;
        current = Buffer.alloc(0);
    }
    const next = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    // Git may check text catalogs out as CRLF on Windows. Compare their
    // normalized text so `--check` reports content drift, not platform EOLs.
    const comparableCurrent = Buffer.isBuffer(content)
        ? current
        : Buffer.from(current.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
    if (!comparableCurrent.equals(next)) {
        changed = true;
        if (!CHECK) fs.writeFileSync(file, next);
        console.log(`${CHECK ? 'would update' : 'wrote'} ${path.relative(ROOT, file)}`);
    }
}

const untranslated = sortedIds.filter((id) => {
    if (plurals.has(id)) {
        const entry = fr.plurals.get(id);
        return !entry || entry.msgid !== plurals.get(id) || !entry.translations.every(Boolean);
    }
    return !fr.entries.get(id);
});
console.log(`✓ ${sortedIds.length} msgids (${untranslated.length} untranslated in fr)`);
if (dropped.length) console.log(`  dropped stale: ${dropped.join(' | ')}`);
if (untranslated.length) {
    console.log('  untranslated (core catalog may cover them):');
    untranslated.forEach((id) => console.log(`    - ${id}`));
}
if (CHECK && changed) {
    console.error('✗ i18n catalog is stale — run `npm run build:i18n`');
    process.exit(1);
}
