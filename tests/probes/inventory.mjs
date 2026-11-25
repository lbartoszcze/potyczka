#!/usr/bin/env node
// tests/inventory.mjs, the defect register's revision-bound probe of a
// construct that must go, run as a program against this checkout's own
// committed HEAD and held to its whole story:
//
// - it lists every committed line matching a pattern as `HEAD:path:line:text`
//   and exits 0;
// - a pattern no line holds answers nothing and exits 0;
// - a missing word is refused, exit 1, with the usage;
// - a revision git cannot read, and a pattern git refuses, are refused,
//   exit 1, naming the pattern, the revision, git's status and git's own
//   complaint.
//
// What a line of HEAD holds is read here with git itself, so the expected
// lines are the committed ones, not a copy of them.
//
// Run: node tests/probes/inventory.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const FILE = 'web/lib/run/progress.js';
const PATTERN = "META_KEY = 'potyczka-meta-v2'";
const USAGE = 'usage: node tests/inventory.mjs <revision> <extended-regex> <path>...';

const inventory = (...words) => spawnSync(process.execPath, [resolve(root, 'tests/inventory.mjs'), ...words], { cwd: root, encoding: 'utf8' });

/// Refused with exit 1, nothing on standard output, and `sentence` as the
/// message of node's report of the failed assertion.
function refused(answer, sentence, what) {
  assert.equal(answer.status, 1, `${what} exited ${answer.status}: ${answer.stderr}`);
  assert.equal(answer.stdout, '', `${what} answered on standard output`);
  assert.ok(answer.stderr.includes(`AssertionError [ERR_ASSERTION]: ${sentence}`), `${what} did not say ${JSON.stringify(sentence)}:\n${answer.stderr}`);
}

const committed = spawnSync('git', ['-C', root, 'show', `HEAD:${FILE}`], { encoding: 'utf8' });
assert.equal(committed.status, 0, `git show HEAD:${FILE}: ${committed.stderr}`);
const matching = committed.stdout.split('\n').flatMap((text, index) => (text.includes(PATTERN) ? [`HEAD:${FILE}:${index + 1}:${text}`] : []));
assert.ok(matching.length > 0, `HEAD's ${FILE} names no ${PATTERN}`);

// The committed lines that match, each once, with their place.
const found = inventory('HEAD', PATTERN, FILE);
assert.equal(found.status, 0, found.stderr);
assert.equal(found.stdout, `${matching.join('\n')}\n`);

// Nothing remains: the empty inventory, not a failure.
const none = inventory('HEAD', 'no-such-construct-in-potyczka', FILE);
assert.equal(none.status, 0, none.stderr);
assert.equal(none.stdout, '');
assert.equal(none.stderr, '');

// A missing word: no path, then no word at all.
refused(inventory('HEAD', PATTERN), USAGE, 'inventory without a path');
refused(inventory(), USAGE, 'inventory without any word');

// A revision git cannot read.
refused(inventory('no-such-revision', PATTERN, FILE), `git grep ${PATTERN} at no-such-revision failed (status 128, signal null): fatal: `, 'inventory of an unknown revision');

// A pattern git refuses, with git's reason.
refused(inventory('HEAD', '(', FILE), "git grep ( at HEAD failed (status 128, signal null): fatal: -e option, '(': Unmatched ( or \\(", 'inventory of an unbalanced pattern');

console.log('inventory probe: ok');
