#!/usr/bin/env node
// tests/missing.mjs, the defect register's revision-bound probe of a
// construct a repair must have added, run as a program against this
// checkout's own committed HEAD and held to its whole story:
//
// - a construct HEAD holds answers nothing and exits 0;
// - a construct HEAD lacks answers `missing at HEAD: <pattern> in <paths>`
//   and exits 0;
// - a missing word is refused, exit 1, with the usage;
// - a revision git cannot read, and a pattern git refuses, are refused,
//   exit 1, naming the pattern, the revision, git's status and git's own
//   complaint.
//
// The construct HEAD holds is read here with git itself first, so the probe
// is held to the committed file, not to a copy of it.
//
// Run: node tests/probes/missing.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const FILE = 'web/lib/run/progress.js';
const PATTERN = "META_KEY = 'potyczka-meta-v2'";
const USAGE = 'usage: node tests/missing.mjs <revision> <extended-regex> <path>...';

const missing = (...words) => spawnSync(process.execPath, [resolve(root, 'tests/missing.mjs'), ...words], { cwd: root, encoding: 'utf8' });

/// Refused with exit 1, nothing on standard output, and `sentence` as the
/// message of node's report of the failed assertion.
function refused(answer, sentence, what) {
  assert.equal(answer.status, 1, `${what} exited ${answer.status}: ${answer.stderr}`);
  assert.equal(answer.stdout, '', `${what} answered on standard output`);
  assert.ok(answer.stderr.includes(`AssertionError [ERR_ASSERTION]: ${sentence}`), `${what} did not say ${JSON.stringify(sentence)}:\n${answer.stderr}`);
}

const committed = spawnSync('git', ['-C', root, 'show', `HEAD:${FILE}`], { encoding: 'utf8' });
assert.equal(committed.status, 0, `git show HEAD:${FILE}: ${committed.stderr}`);
assert.ok(committed.stdout.includes(PATTERN), `HEAD's ${FILE} names no ${PATTERN}`);

// The construct is there: nothing is missing.
const present = missing('HEAD', PATTERN, FILE);
assert.equal(present.status, 0, present.stderr);
assert.equal(present.stdout, '');
assert.equal(present.stderr, '');

// The construct is in none of the paths: the sentence naming them all.
const absent = missing('HEAD', 'no-such-construct-in-potyczka', FILE, 'web/game.js');
assert.equal(absent.status, 0, absent.stderr);
assert.equal(absent.stdout, `missing at HEAD: no-such-construct-in-potyczka in ${FILE} web/game.js\n`);

// A missing word: no path, then no word at all.
refused(missing('HEAD', PATTERN), USAGE, 'missing without a path');
refused(missing(), USAGE, 'missing without any word');

// A revision git cannot read.
refused(missing('no-such-revision', PATTERN, FILE), `git grep ${PATTERN} at no-such-revision failed (status 128, signal null): fatal: `, 'missing at an unknown revision');

// A pattern git refuses, with git's reason.
refused(missing('HEAD', '(', FILE), "git grep ( at HEAD failed (status 128, signal null): fatal: -e option, '(': Unmatched ( or \\(", 'missing of an unbalanced pattern');

console.log('missing probe: ok');
