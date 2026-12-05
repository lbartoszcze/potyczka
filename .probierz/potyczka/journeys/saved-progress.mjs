#!/usr/bin/env node
// saved-progress: what a browser keeps between visits decides what Potyczka
// offers. Each case opens the game in a browser of its own, which starts
// with the saved progress the case names (the record the game itself
// writes, `potyczka-meta-v2` in the page's localStorage):
//
// - 10 gold: Dwarves (8 gold) are unlocked by picking them, which spends
//   their cost, keeps the Sandbox beside the races, and is still so after a
//   reload; Elves (18 gold) stay locked when picked, and nothing is spent;
// - 625 Humans XP: the Humans are level 6 with every card open, while the
//   Dwarves, at no XP, have their 8 combo and rare cards locked;
// - progress saved under the name the game had before it was renamed
//   (`simple-rts-meta-v2`) is read as the player's;
// - progress that is not JSON is kept aside under
//   `potyczka-meta-v2.unreadable`, the console says so, and the run starts
//   fresh.
//
// The run names PROBIERZ_TOOLKIT_ROOT, PROBIERZ_ARTIFACTS and BASE_URL, the
// page the game is served at (a checkout's built .wisent-output/web, or a released site).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    process.stderr.write(`${name} is not set: run this journey through \`probierz run web --app potyczka\`\n`);
    // https://www.gnu.org/software/bash/manual/html_node/Exit-Status.html
    process.exit(2);
  }
  return value;
}

const { openBrowser, holds } = await import(pathToFileURL(join(required('PROBIERZ_TOOLKIT_ROOT'), 'packages/web/journey.mjs')).href);
const base = required('BASE_URL');
const states = join(required('PROBIERZ_ARTIFACTS'), 'storage');
mkdirSync(states, { recursive: true });

const PICKER_SHOWN = `!document.getElementById('cardpicker').classList.contains('hidden') && document.getElementById('cardpicker-title').textContent.startsWith('Choose your race')`;
const TITLE = `document.getElementById('cardpicker-title').textContent`;
// Each race tile as the picker shows it, and whether the Sandbox is offered.
const TILES = `(() => ({
  // fallback: a tile with no name or description element states none.
  races: Object.fromEntries([...document.querySelectorAll('#cards .card')].filter((card) => !card.classList.contains('sandbox-tile')).map((card) => [card.querySelector('.name')?.textContent ?? '', { locked: card.classList.contains('locked'), desc: card.querySelector('.desc')?.textContent ?? '' }])),
  sandbox: document.querySelectorAll('#cards .sandbox-tile').length,
}))()`;
const SAVED = (key) => `localStorage.getItem(${JSON.stringify(key)})`;

const broken = [];

/// The game opened in a browser whose localStorage for BASE_URL's origin
/// holds `saved` (name → text), the race picker shown; `body(page)` runs.
async function visit(name, saved, body) {
  const browser = await openBrowser({ locale: process.env.PROBIERZ_LOCALE });
  try {
    const state = join(states, `${name}.json`);
    writeFileSync(state, `${JSON.stringify({ cookies: [], origins: [{ origin: new URL(base).origin, localStorage: Object.entries(saved).map(([key, value]) => ({ name: key, value })) }] })}\n`);
    await browser.storage(state);
    const page = await browser.page();
    await page.goto(base);
    await page.waitFor(PICKER_SHOWN);
    await page.screen(name);
    await body(page);
  } catch (failure) {
    broken.push(`${name}: ${failure.message}`);
  } finally {
    await browser.close();
  }
}

/// The text of every console error the page reported.
async function consoleErrors(page) {
  const events = await page.call('weles_page_events', {});
  // fallback: page events with no consoleErrors list report none; an error is said by its text, else its message, else whole.
  return ((Array.isArray(events?.consoleErrors) ? events?.consoleErrors : [])).map((each) => (typeof each === 'string' ? each : each.text ?? each.message ?? JSON.stringify(each)));
}

const progress = (fields) => JSON.stringify({ gold: 0, lifetimeGold: 0, unlocked: ['humans'], best: {}, runs: 0, userXp: 0, factionXp: {}, ...fields });

await visit('unlock', { 'potyczka-meta-v2': progress({ gold: 10, lifetimeGold: 10 }) }, async (page) => {
  if (!(await page.evaluate(TITLE)).endsWith('User L1 · 10 🪙 · 0 runs')) broken.push(`unlock: the picker did not show the saved 10 gold: ${await page.evaluate(TITLE)}`);
  let tiles = await page.evaluate(TILES);
  if (!tiles.races.Dwarves?.locked || !tiles.races.Dwarves.desc.includes('🔒 8 🪙 to unlock')) broken.push(`unlock: Dwarves were not offered locked at 8 gold: ${JSON.stringify(tiles.races.Dwarves)}`);
  if (!tiles.races.Elves?.locked || !tiles.races.Elves.desc.includes('🔒 18 🪙 to unlock')) broken.push(`unlock: Elves were not offered locked at 18 gold: ${JSON.stringify(tiles.races.Elves)}`);

  // Elves cost more than is saved: picking them changes nothing.
  await page.evaluate(`(() => { [...document.querySelectorAll('#cards .card')].find((card) => card.querySelector('.name')?.textContent === 'Elves').setAttribute('data-probierz', 'elves'); return true; })()`);
  await page.click('[data-probierz="elves"]');
  tiles = await page.evaluate(TILES);
  if (!tiles.races.Elves.locked) broken.push('unlock: Elves were unlocked with 10 of their 18 gold');
  if (JSON.parse(await page.evaluate(SAVED('potyczka-meta-v2'))).gold !== 10) broken.push('unlock: a refused unlock spent gold');

  // Dwarves cost 8: picking them unlocks them and spends it, and the
  // Sandbox is still offered beside the races.
  await page.evaluate(`(() => { [...document.querySelectorAll('#cards .card')].find((card) => card.querySelector('.name')?.textContent === 'Dwarves').setAttribute('data-probierz', 'dwarves'); return true; })()`);
  await page.click('[data-probierz="dwarves"]');
  await page.waitFor(`!([...document.querySelectorAll('#cards .card')].find((card) => card.querySelector('.name')?.textContent === 'Dwarves')?.classList.contains('locked'))`);
  await page.screen('unlocked');
  tiles = await page.evaluate(TILES);
  if (tiles.sandbox !== 1) broken.push(`unlock: after the unlock the picker offered ${tiles.sandbox} Sandbox tiles, not one`);
  if (!(await page.evaluate(TITLE)).endsWith('User L1 · 2 🪙 · 0 runs')) broken.push(`unlock: the picker did not show 2 gold left: ${await page.evaluate(TITLE)}`);
  const saved = JSON.parse(await page.evaluate(SAVED('potyczka-meta-v2')));
  if (saved.gold !== 2 || JSON.stringify(saved.unlocked) !== JSON.stringify(['humans', 'dwarves'])) broken.push(`unlock: the saved progress is ${JSON.stringify(saved)}, not 2 gold with humans and dwarves unlocked`);

  // The unlock is the browser's from now on.
  await page.reload();
  await page.waitFor(PICKER_SHOWN);
  tiles = await page.evaluate(TILES);
  if (tiles.races.Dwarves.locked) broken.push('unlock: after a reload the Dwarves were locked again');
  if (!(await page.evaluate(TITLE)).endsWith('User L1 · 2 🪙 · 0 runs')) broken.push(`unlock: after a reload the picker showed: ${await page.evaluate(TITLE)}`);
  const errors = await consoleErrors(page);
  if (errors.length > 0) broken.push(`unlock: the page reported errors: ${errors.join('; ')}`);
});

// A race's cards open with its level: at no XP the Dwarves' four combo and
// four rare cards are locked; at 625 XP the Humans are level 6 and draw from
// every card.
await visit('veteran', { 'potyczka-meta-v2': progress({ factionXp: { humans: 625 } }) }, async (page) => {
  const tiles = await page.evaluate(TILES);
  if (!tiles.races.Humans?.desc.includes('XP 625/900 · all cards unlocked')) broken.push(`veteran: level-6 Humans were not offered every card: ${JSON.stringify(tiles.races.Humans)}`);
  if (!tiles.races.Dwarves?.desc.includes('XP 0/25 · 8 cards locked')) broken.push(`veteran: Dwarves at no XP did not have their combo and rare cards locked: ${JSON.stringify(tiles.races.Dwarves)}`);
  const tag = await page.evaluate(`[...document.querySelectorAll('#cards .card')].find((card) => card.querySelector('.name')?.textContent === 'Humans')?.querySelector('.tag')?.textContent ?? ''`);
  if (!tag.startsWith('L6 · humans')) broken.push(`veteran: the Humans were not shown at level 6: ${tag}`);
});

await visit('renamed', { 'simple-rts-meta-v2': progress({ gold: 5, lifetimeGold: 5, runs: 3 }) }, async (page) => {
  if (!(await page.evaluate(TITLE)).endsWith('User L1 · 5 🪙 · 3 runs')) broken.push(`renamed: progress saved before the rename was not read: ${await page.evaluate(TITLE)}`);
});

await visit('unreadable', { 'potyczka-meta-v2': 'not json' }, async (page) => {
  if (!(await page.evaluate(TITLE)).endsWith('User L1 · 0 🪙 · 0 runs')) broken.push(`unreadable: the run did not start fresh: ${await page.evaluate(TITLE)}`);
  if ((await page.evaluate(SAVED('potyczka-meta-v2.unreadable'))) !== 'not json') broken.push('unreadable: the unreadable progress was not kept aside under potyczka-meta-v2.unreadable');
  const said = (await consoleErrors(page)).find((text) => text.startsWith('Saved progress is not valid JSON ('));
  if (!said?.endsWith('); it is kept under potyczka-meta-v2.unreadable and this run starts fresh.')) broken.push(`unreadable: the console did not say the progress was kept aside and the run starts fresh: ${said}`);
});

holds(broken);
