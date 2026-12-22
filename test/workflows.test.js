'use strict';

// What the workflows repeat from the tree, held to it. A mistake here is
// otherwise found when a release fails, or not at all.
//
// test/php/omeka-releases.json is the list of Omeka S releases the theme is
// tested on. The workflow's matrix, the override manifest and the declared
// constraint each repeat part of it; this is what keeps them one list.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const releases = Object.keys(JSON.parse(read('test', 'php', 'omeka-releases.json')));

test('CI tests every listed Omeka S release', () => {
    const matrix = read('.github', 'workflows', 'build.yml').match(/^\s+omeka: \[(.+)\]\r?$/m);
    assert.ok(matrix, 'build.yml has no omeka matrix');
    assert.deepEqual(matrix[1].split(',').map((version) => version.trim().replace(/'/g, '')), releases);
});

test("core's template hashes are recorded for every listed release", () => {
    const recorded = JSON.parse(read('test', 'php', 'core-overrides.json'));
    assert.deepEqual(Object.keys(recorded), releases);
});

test('the oldest listed release is the floor theme.ini declares', () => {
    const [, floor] = read('config', 'theme.ini').match(/^omeka_version_constraint = "\^(.+)"\r?$/m);
    assert.equal(releases[0], floor);
});

test('every file the release workflow requires in the archive exists', () => {
    const [, list] = read('.github', 'workflows', 'release.yml').match(/for f in (config\/theme\.ini[^;]+); do/);
    const files = list.replace(/\\\r?\n/g, ' ').trim().split(/\s+/);
    assert.ok(files.length > 10);
    assert.deepEqual(files.filter((file) => !fs.existsSync(path.join(__dirname, '..', file))), []);
});
