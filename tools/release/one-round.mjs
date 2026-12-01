#!/usr/bin/env node
// The release's gate (operator decision D1 of potyczka/game): the game the
// build just made (`node tools/release/build.mjs`, .wisent-output/web) is
// served at loopback, and the program Stado's evaluation family names for
// potyczka (`stado capabilities resolve evaluation --consumer potyczka`,
// Probierz) loads it in a browser and plays one round through the
// race-battle-draft journey. The release is made only when that round was
// played to its end with no error on the page; this script exits as the
// journey did. No evaluation alternative answering refuses the release,
// naming Stado's refusal.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stadoProgram } from '@wisent-ai/stado-program';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const web = join(root, '.wisent-output', 'web');

function fail(message) {
  process.stderr.write(`${message}\n`);
  // https://pubs.opengroup.org/onlinepubs/9799919799/functions/exit.html
  process.exit(1);
}

if (!existsSync(join(web, 'index.html'))) fail(`${web} holds no built game: run node tools/release/build.mjs first`);

const resolved = spawnSync(stadoProgram(), ['capabilities', 'resolve', 'evaluation', '--consumer', 'potyczka', '--json'], { encoding: 'utf8' });
if (resolved.error) fail(`Stado could not be started: ${resolved.error.message}`);
if (resolved.status !== 0) fail(`Stado names no evaluation alternative for potyczka, so no round is played and no release made: ${resolved.stderr.trim()}`);
const { route } = JSON.parse(resolved.stdout);

// The media types a browser needs to run modules and draw the game:
// https://html.spec.whatwg.org/multipage/scripting.html#scriptingLanguages
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.json': 'application/json' };
const server = createServer((request, response) => {
  const path = normalize(join(web, decodeURIComponent(new URL(request.url, 'http://loopback').pathname)));
  const file = path.endsWith(sep) || (existsSync(path) && statSync(path).isDirectory()) ? join(path, 'index.html') : path;
  if (!file.startsWith(web + sep) || !existsSync(file)) {
    response.writeHead(404).end();
    return;
  }
  // fallback: a file of a type not listed is served as bytes, which no page of the game loads.
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
// Port 0 asks the operating system for an unused port:
// https://nodejs.org/api/net.html#serverlistenport-host-backlog-callback
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const journey = spawn(route, ['run', 'web', '--app', 'potyczka', '--journey', 'race-battle-draft'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, POTYCZKA_BASE_URL: base },
});
journey.once('error', (error) => fail(`${route} could not be started: ${error.message}`));
const status = await new Promise((resolve) => journey.once('exit', (code) => resolve(code)));
server.close();
// fallback: a journey ended by a signal has no exit code and failed.
process.exit(status ?? 1);
