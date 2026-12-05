#!/usr/bin/env node
// The release's gate (decision D1 of plany-v2/potyczka/game, made up by an
// agent, not the operator): the game the build just made (`node
// tools/release/build.mjs`, .wisent-output/web) is served at loopback, and the
// program Stado's evaluation family names for potyczka (`stado capabilities
// resolve evaluation --consumer potyczka`, Probierz) loads it in a browser and
// plays one round through the race-battle-draft journey. The release is made
// only when that round was played to its end with no error on the page; this
// script exits as the journey did. No evaluation alternative answering refuses
// the release, naming Stado's refusal.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FamilyUnresolved, WAIT_KIND, familyProgram, waitedOn } from '@wisent-ai/stado-program';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const web = join(root, '.wisent-output', 'web');

function fail(message) {
  process.stderr.write(`${message}\n`);
  // https://pubs.opengroup.org/onlinepubs/9799919799/functions/exit.html
  process.exit(1);
}

if (!existsSync(join(web, 'index.html'))) fail(`${web} holds no built game: run node tools/release/build.mjs first`);

let route;
try {
  // The program Stado's evaluation family names, read as every product reads it.
  route = familyProgram('evaluation', 'potyczka', { purpose: 'it plays one round of the built game before a release is made' });
} catch (error) {
  if (!(error instanceof FamilyUnresolved)) throw error;
  fail(error.message);
}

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

// The journey is a wait kept in Stado's register of open waits; how it ended is its answer.
const words = ['run', 'web', '--app', 'potyczka', '--journey', 'race-battle-draft'];
let status;
try {
  status = await waitedOn({}, WAIT_KIND.process, [route, ...words].join(' '), root, () => new Promise((resolve, reject) => {
    const journey = spawn(route, words, {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, POTYCZKA_BASE_URL: base },
    });
    journey.once('error', reject);
    journey.once('exit', (code) => resolve(code));
  }));
} catch (error) {
  fail(`${route} could not be started: ${error.message}`);
}
server.close();
// fallback: a journey ended by a signal has no exit code and failed.
process.exit(status ?? 1);
