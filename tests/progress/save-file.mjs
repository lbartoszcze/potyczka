#!/usr/bin/env node
// A player's progress leaves one browser as a file and comes back in another
// whole, through the game itself: the release `node tools/release/build.mjs`
// puts under .wisent-output/web is served on this machine's loopback and
// opened in the Chromium the product's TEST_BROWSER variable names, driven
// over its DevTools protocol. In one browser profile holding a player's
// progress, Export save downloads a potyczka-save-v1 file of it; in a second,
// fresh profile, Import save reads that file and the game keeps the same
// progress. A file that is no save, or a save with a count below zero or a
// race the game does not have, is refused in the banner with why, and the
// progress in play stays as it was.
//
// Run: node tools/release/build.mjs && POTYCZKA_TEST_BROWSER=<chromium> node tests/progress/save-file.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { own } from '../support/names.mjs';

const root = resolve(import.meta.dirname, '../..');
const site = join(root, '.wisent-output', 'web');
assert.ok(existsSync(join(site, 'index.html')), 'the release is not built: run node tools/release/build.mjs, which puts the game under .wisent-output/web');
const variable = `${own.environment_prefix}TEST_BROWSER`;
const browserProgram = process.env[variable];
assert.ok(browserProgram, `${variable} is unset: set it to the Chromium program this test opens the game in`);

// The progress as the game keeps it in the browser's storage (web/lib/run/progress.js).
const STORAGE_KEY = 'potyczka-meta-v2';
const FORMAT = 'potyczka-save-v1';
const played = { gold: 12, lifetimeGold: 40, unlocked: ['humans', 'dwarves'], best: { humans: 7 }, runs: 3, userXp: 625, factionXp: { humans: 625 } };

const run = mkdtempSync(join(tmpdir(), `${own.id}-save-file-`));
const downloads = join(run, 'downloads');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://loopback').pathname)).replace(/^\/+/, '');
  const file = join(site, path === '' ? 'index.html' : path);
  if (!file.startsWith(site) || !existsSync(file)) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const origin = `http://127.0.0.1:${server.address().port}/`;

// The browser, on a profile of the run's own; it names its DevTools port in DevToolsActivePort.
const profile = join(run, 'profile');
const browser = spawn(browserProgram, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
const portFile = join(profile, 'DevToolsActivePort');
await new Promise((written, failed) => {
  browser.once('exit', (code) => failed(new Error(`${browserProgram} ended (${code}) before naming its DevTools port`)));
  const seen = () => existsSync(portFile) && readFileSync(portFile, 'utf8').includes('\n');
  const watching = watch(run, { recursive: true }, () => {
    if (seen()) {
      watching.close();
      written();
    }
  });
  if (seen()) {
    watching.close();
    written();
  }
});
const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
await new Promise((open, failed) => {
  socket.addEventListener('open', open, { once: true });
  socket.addEventListener('error', () => failed(new Error(`the DevTools socket at port ${port} did not open`)), { once: true });
});
let next = 0;
const pending = new Map();
const listeners = new Set();
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.id !== undefined && pending.has(message.id)) {
    const { answered, failed } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) failed(new Error(`${message.error.message}: ${JSON.stringify(message.error)}`));
    else answered(message.result);
    return;
  }
  for (const listener of listeners) listener(message);
});
/** `method` with `params`, on the page `sessionId` names or on the browser. */
const send = (method, params = {}, sessionId) =>
  new Promise((answered, failed) => {
    const id = ++next;
    pending.set(id, { answered, failed });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }));
  });
/** The first event `method` that `accepts`. */
const event = (method, accepts = () => true) =>
  new Promise((seen) => {
    const listener = (message) => {
      if (message.method === method && accepts(message)) {
        listeners.delete(listener);
        seen(message.params);
      }
    };
    listeners.add(listener);
  });
/** The value `expression` evaluates to in the page, awaited when it is a promise. */
const evaluate = async (sessionId, expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  assert.equal(exceptionDetails, undefined, `${expression}: ${JSON.stringify(exceptionDetails)}`);
  return result.value;
};

/** A page of the game in a browser profile of its own, `before` run in it before the game's scripts. */
async function game(before) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before }, sessionId);
  const loaded = event('Page.loadEventFired', (message) => message.sessionId === sessionId);
  await send('Page.navigate', { url: origin }, sessionId);
  await loaded;
  return { sessionId, browserContextId };
}
const kept = (sessionId) => evaluate(sessionId, `JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)}))`);
const holdingPlayed = `localStorage.setItem(${JSON.stringify(STORAGE_KEY)}, ${JSON.stringify(JSON.stringify(played))})`;
const banner = (sessionId) => evaluate(sessionId, `document.getElementById('banner').textContent`);

after(() => {
  socket.close();
  browser.kill();
  server.close();
  rmSync(run, { recursive: true, force: true });
});

/** Export save pressed in a browser holding the player's progress; the file it downloaded. */
async function exported() {
  const first = await game(holdingPlayed);
  await send('Browser.setDownloadBehavior', { behavior: 'allowAndName', browserContextId: first.browserContextId, downloadPath: downloads, eventsEnabled: true });
  const done = event('Browser.downloadProgress', (message) => message.params.state === 'completed');
  await evaluate(first.sessionId, `document.getElementById('save-export').click()`);
  const { guid } = await done;
  return join(downloads, guid);
}

/** A page of the game in a profile of its own, `before` run first, and how to pick a file in its Import save. */
async function importer(before) {
  const page = await game(before);
  const { root: document } = await send('DOM.getDocument', {}, page.sessionId);
  const { nodeId } = await send('DOM.querySelector', { nodeId: document.nodeId, selector: '#save-file' }, page.sessionId);
  return { ...page, choose: (path) => send('DOM.setFileInputFiles', { files: [path], nodeId }, page.sessionId) };
}

/** What the banner says once a file named `name` holding `text` is picked in a browser holding the player's progress, which it is held to keep. */
async function refused(name, text) {
  const page = await importer(holdingPlayed);
  const path = join(run, name);
  writeFileSync(path, text);
  const said = evaluate(
    page.sessionId,
    `new Promise((said) => new MutationObserver((_, observer) => { observer.disconnect(); said(document.getElementById('banner').textContent); }).observe(document.getElementById('banner'), { childList: true, characterData: true, subtree: true }))`,
  );
  await page.choose(path);
  const shown = await said;
  assert.deepEqual(await kept(page.sessionId), played, `${name} changed the progress in play`);
  return shown;
}
const save = (meta) => JSON.stringify({ format: FORMAT, meta });

test('export_save_downloads_the_progress_in_play_and_a_blocked_export_changes_nothing', async () => {
  assert.deepEqual(JSON.parse(readFileSync(await exported(), 'utf8')), { format: FORMAT, meta: played }, 'Export save did not write the progress in play');

  // The page cannot see a blocked download, so the progress stays as it was
  // and the player is told nothing.
  const blocked = await game(holdingPlayed);
  await send('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId: blocked.browserContextId, eventsEnabled: true });
  const before = await banner(blocked.sessionId);
  const cancelled = event('Browser.downloadProgress', (message) => message.params.state === 'canceled');
  await evaluate(blocked.sessionId, `document.getElementById('save-export').click()`);
  await cancelled;
  assert.deepEqual(await kept(blocked.sessionId), played, 'a blocked export changed the progress in play');
  assert.equal(await banner(blocked.sessionId), before, 'a blocked export told the player something');
});

test('import_save_keeps_the_progress_that_left_another_browser_and_refuses_a_file_that_is_no_save', async () => {
  const file = await exported();
  const second = await importer();
  const storedAgain = evaluate(
    second.sessionId,
    `new Promise((stored) => { const was = localStorage.getItem(${JSON.stringify(STORAGE_KEY)}); const look = () => localStorage.getItem(${JSON.stringify(STORAGE_KEY)}) !== was ? stored(true) : requestAnimationFrame(look); look(); })`,
  );
  await second.choose(file);
  await storedAgain;
  assert.deepEqual(await kept(second.sessionId), played, 'the imported progress is not the one that left');

  // Files that are no save are refused in the banner, the progress in play kept.
  const notJson = await refused('not-json.json', 'not json');
  const opening = `The save was not imported: the file is not a ${FORMAT} save: it is not JSON (`;
  // The parser's own words for why `not json` is no JSON are the browser's.
  assert.ok(notJson.startsWith(opening) && notJson.endsWith(')') && notJson.length > opening.length + 1, notJson);
  assert.equal(await refused('no-format.json', JSON.stringify(played)), `The save was not imported: the file is not a ${FORMAT} save: it names no format ${FORMAT} with its progress`);
  assert.equal(await refused('gold-below-zero.json', save({ ...played, gold: -1 })), "The save was not imported: the save's gold is -1, not a count of zero or more");
  assert.equal(await refused('unlocked-dragons.json', save({ ...played, unlocked: ['humans', 'dragons'] })), "The save was not imported: the save's unlocked races are not a list of the game's races");
  assert.equal(await refused('experience-dragons.json', save({ ...played, factionXp: { dragons: 5 } })), `The save was not imported: the save's race experience names "dragons", which is no race of the game`);
});
