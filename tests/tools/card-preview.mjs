#!/usr/bin/env node
// The card artwork preview tool (tools/card-preview/render_card_preview.mjs)
// run as a program: it draws every sample race's six cards into
// tools/card-preview/card_preview.svg and says what it wrote. The drawing is
// the committed one, byte for byte, so the preview in the checkout is what
// the art draws now. It names no machine's checkout, and every piece of art
// it references is a file of the release built in this checkout: the cards
// are drawn with the 3D product's modules at the commit tools/release/pins.json pins,
// which `node tools/release/build.mjs` puts under .wisent-output/web. The
// committed preview is put back whatever the run wrote.
//
// Run: node tools/release/build.mjs && node tests/tools/card-preview.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const tool = resolve(root, 'tools/card-preview/render_card_preview.mjs');
const preview = resolve(root, 'tools/card-preview/card_preview.svg');
const committed = readFileSync(preview, 'utf8');
assert.ok(
  existsSync(resolve(root, '.wisent-output/web/glina/art/card-art.js')),
  'the release is not built: run node tools/release/build.mjs, which puts Glina\'s card art beside the game',
);

try {
  const run = spawnSync(process.execPath, [tool], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `the preview tool failed: ${run.stderr}`);
  assert.equal(run.stderr, '');
  const written = readFileSync(preview, 'utf8');
  const size = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(?<width>\d+)" height="(?<height>\d+)"/.exec(written);
  assert.ok(size, `the preview is no SVG of a stated size: ${written.slice(0, 120)}`);
  assert.equal(run.stdout, `wrote ${preview}  ${size.groups.width}x${size.groups.height}  4 races x 6 cards\n`);
  assert.equal(written, committed, 'the committed preview is not what the art draws now; run the tool and commit its preview');
  assert.ok(!written.includes(root), 'the preview names the checkout it was drawn in');
  const art = [...written.matchAll(/href="(?<href>[^"]+)"/g)].map((found) => found.groups.href);
  assert.equal(art.length, 24, `the preview references ${art.length} pieces of art, not one per card`);
  for (const href of art) {
    assert.ok(existsSync(resolve(dirname(preview), href)), `the preview references ${href}, which is no file of this checkout`);
  }
  console.log('card preview: ok');
} finally {
  writeFileSync(preview, committed);
}
