#!/usr/bin/env node
// The release's two refusals before any round is played, run as the queue
// runs them, and the round itself:
// - a three tarball whose bytes do not match the integrity pinned stops the
//   build naming both digests, and nothing of it is written into the game;
// - with no evaluation alternative the installed authority names for the
//   product, run in a home and an empty configuration of this run's own, the
//   gate makes no release and names the authority's refusal;
// - the round, played by the evaluation alternative the authority names, is
//   reached only for a test identity of the case's own, so that case stops
//   as blocked.
// The tarball is a data: URL of bytes that are not three, under a copy of
// tools/release/pins.json. Everything this run writes is under
// .wisent-output/tests/release-refusals.
//
// Run: node tools/release/build.mjs && node tests/tools/release-refusals.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { authority, own } from '../support/names.mjs';
import { unwaited } from '../support/waits.mjs';

const root = resolve(import.meta.dirname, '../..');
const place = join(root, '.wisent-output', 'tests', 'release-refusals');
/** A directory of the case `name` under the run's place, made fresh and removed when the case ends. */
function caseDir(t, name) {
  const dir = join(place, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a_three_tarball_that_is_not_the_pinned_one_stops_the_build_and_writes_nothing_of_it', (t) => {
  const here = caseDir(t, 'tampered');
  // A tarball that is not the pinned three.
  const pins = JSON.parse(readFileSync(join(root, 'tools/release/pins.json'), 'utf8'));
  const tampered = Buffer.from('these bytes are not three\n');
  const [algorithm, pinned] = pins.three.integrity.split(/-(.*)/su);
  const actual = createHash(algorithm).update(tampered).digest('base64');
  const tarball = `data:application/octet-stream;base64,${tampered.toString('base64')}`;
  const pinsFile = join(here, 'pins.json');
  writeFileSync(pinsFile, JSON.stringify({ ...pins, three: { ...pins.three, tarball } }));
  const out = join(here, 'web');

  const build = spawnSync(process.execPath, [join(root, 'tools/release/build.mjs'), '--out', out, '--pins', pinsFile], { cwd: root, encoding: 'utf8' });

  assert.equal(build.status, 1, `a tampered tarball did not stop the build: ${build.stderr}`);
  assert.equal(unwaited(build.stderr), `three ${pins.three.version} from ${tarball} is not the one pinned: its ${algorithm} is ${actual}, the pin ${pinned}\n`);
  assert.equal(existsSync(join(out, 'vendor', 'three', 'three.module.js')), false, 'nothing of the tarball is written into the game');
});

test('with_no_evaluation_alternative_the_gate_plays_no_round_and_makes_no_release', (t) => {
  const here = caseDir(t, 'unevaluated');
  // The installed authority in a home and configuration of this case's own,
  // where no evaluation alternative is declared: the gate names its refusal.
  const installed = (process.env.PATH ?? '').split(':').map((folder) => join(folder, authority.program)).find((path) => existsSync(path));
  if (!installed) throw new Error(`blocked: ${authority.program} is not installed on PATH, so the gate's refusal cannot be read from the real authority`);
  if (!existsSync(join(root, '.wisent-output', 'web', 'index.html'))) throw new Error('blocked: the release is not built; run node tools/release/build.mjs first');
  const home = join(here, 'home');
  mkdirSync(home, { recursive: true });
  const config = join(here, 'authority-config.json');
  writeFileSync(config, '{}\n');

  const gate = spawnSync(process.execPath, [join(root, 'tools/release/one-round.mjs')], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: home,
      [`${authority.environment_prefix}BIN`]: installed,
      [`${authority.environment_prefix}CONFIG`]: config,
      WC_STORAGE_BACKEND: 'local',
      WC_LOCAL_STORAGE_PATH: join(here, 'storage'),
    },
  });

  assert.equal(gate.status, 1, `the gate went on without an evaluation alternative: ${gate.stderr}`);
  // The gate's own words, then the authority's, whose sentence is its own (the rest of the one line).
  const opening = `${authority.name} names no evaluation alternative for ${own.id}, so no round is played and no release made: `;
  const said = unwaited(gate.stderr);
  const words = said.startsWith(opening) ? said.slice(opening.length) : '';
  assert.ok(words.length > 1 && words.endsWith('\n') && !words.slice(0, -1).includes('\n'), `the gate's refusal is not its one sentence: ${gate.stderr}`);
});

test('the_gate_plays_one_round_through_the_evaluation_alternative_and_releases_only_after_it', () => {
  // The round is played by the evaluation alternative the real authority names
  // for the product, in a browser of its own, for an identity of the case's own;
  // nothing stands in for it (the test contract, rule 4).
  throw new Error(`blocked: the case needs the evaluation alternative ${authority.name} names for ${own.id} playing a round for a test identity of the case's own, which takes that identity in ${authority.name}'s vault; none is held on this machine`);
});
