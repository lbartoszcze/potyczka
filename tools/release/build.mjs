#!/usr/bin/env node
// The browser game's release (operator decisions D1, D2 and D4 of
// potyczka/game): `web/` with THREE.js and Glina's art modules beside it,
// each at the version `pins.json` pins, packed as
// `dist/potyczka-web.tar.gz` with its SHA-256 and the commit it was built
// from. Stado's queue runs it as the release's build; a checkout runs it to
// serve the game as a release serves it:
//
//   node tools/release/build.mjs [--out DIR]   (default .wisent-output/web)
//
// three's tarball is checked against the integrity the npm registry
// published before anything of it is written, and Glina is fetched at the
// pinned commit alone, so a release carries exactly what was pinned. Every
// step that fails stops the build naming what failed.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pins = JSON.parse(readFileSync(join(root, 'tools/release/pins.json'), 'utf8'));
const outIndex = process.argv.indexOf('--out');
const out = outIndex >= 0 ? process.argv[outIndex + 1] : join(root, '.wisent-output', 'web');
const work = join(root, '.wisent-output', 'build');

function fail(message) {
  process.stderr.write(`${message}\n`);
  // https://pubs.opengroup.org/onlinepubs/9799919799/functions/exit.html
  process.exit(1);
}

/** `program args` in `cwd`, its output; the build stops naming it when it fails. */
function ran(program, args, cwd, input) {
  const done = spawnSync(program, args, { cwd, input, encoding: input ? undefined : 'utf8', maxBuffer: 1 << 30 });
  if (done.error) fail(`${program} could not be started: ${done.error.message}`);
  if (done.status !== 0) fail(`${program} ${args.join(' ')} exited ${done.status}: ${String(done.stderr).trim()}`);
  return done.stdout;
}

rmSync(out, { recursive: true, force: true });
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
cpSync(join(root, 'web'), out, { recursive: true, filter: (path) => !path.endsWith('.names-template') });

// three, checked against the registry's published integrity before use.
const response = await fetch(pins.three.tarball);
if (!response.ok) fail(`${pins.three.tarball} answered HTTP ${response.status}`);
const tarball = Buffer.from(await response.arrayBuffer());
const [algorithm, expected] = pins.three.integrity.split(/-(.*)/su);
const actual = createHash(algorithm).update(tarball).digest('base64');
if (actual !== expected) fail(`three ${pins.three.version} from ${pins.three.tarball} is not the one pinned: its ${algorithm} is ${actual}, the pin ${expected}`);
const threeDir = join(work, 'three');
mkdirSync(threeDir, { recursive: true });
ran('tar', ['-xzf', '-', ...Object.keys(pins.three.files)], threeDir, tarball);
for (const [from, to] of Object.entries(pins.three.files)) {
  mkdirSync(dirname(join(out, to)), { recursive: true });
  cpSync(join(threeDir, from), join(out, to));
}

// Glina at the pinned commit alone.
const glinaDir = join(work, 'glina');
mkdirSync(glinaDir, { recursive: true });
ran('git', ['init', '--quiet'], glinaDir);
ran('git', ['fetch', '--quiet', '--depth', '1', pins.glina.repository, pins.glina.commit], glinaDir);
ran('git', ['checkout', '--quiet', 'FETCH_HEAD'], glinaDir);
for (const [from, to] of Object.entries(pins.glina.paths)) {
  mkdirSync(dirname(join(out, to)), { recursive: true });
  cpSync(join(glinaDir, from), join(out, to), { recursive: true });
}

// The release's archive, its SHA-256 and the commit it was built from.
const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });
const archive = join(dist, 'potyczka-web.tar.gz');
ran('tar', ['-czf', archive, '-C', out, '.'], root);
const sha256 = createHash('sha256').update(readFileSync(archive)).digest('hex');
writeFileSync(`${archive}.sha256`, `${sha256}  potyczka-web.tar.gz\n`);
writeFileSync(join(dist, 'SOURCE_REVISION'), `${String(ran('git', ['rev-parse', 'HEAD'], root)).trim()}\n`);
rmSync(work, { recursive: true, force: true });
process.stdout.write(`${JSON.stringify({ web: out, archive, sha256, three: pins.three.version, glina: pins.glina.commit })}\n`);
