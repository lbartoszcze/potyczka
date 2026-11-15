#!/usr/bin/env node
// race-battle-draft: in a browser with no saved progress, Potyczka offers
// the races to choose from; the first unlocked race picked starts round 1
// against an army of another race, which fights on its own until one side
// is gone. A win offers three cards for the race, and picking one starts
// round 2; a loss shows the defeat with a New Run that offers the races
// again, counting the run. Either way the battle ends without the player
// doing anything, and the page shows no error.
//
// The run names PROBIERZ_TOOLKIT_ROOT and BASE_URL, the page the game is
// served at (a checkout's web/ or its published Pages site).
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
const BATTLE_LIMIT_MS = 240_000;

const broken = [];
const browser = await openBrowser({ locale: process.env.PROBIERZ_LOCALE });
try {
  const page = await browser.page();
  const errors = [];
  await page.goto(base);
  await page.evaluate(`(() => { window.__probierzErrors = []; addEventListener('error', (event) => window.__probierzErrors.push(String(event.message))); return true; })()`);
  await page.waitFor(`!document.getElementById('cardpicker').classList.contains('hidden') && document.getElementById('cardpicker-title').textContent.startsWith('Choose your race')`);
  await page.screen('race-picker');
  const races = await page.evaluate(`[...document.querySelectorAll('#cards .card')].filter((card) => !card.classList.contains('sandbox-tile')).map((card) => ({ name: card.querySelector('.name')?.textContent ?? '', locked: card.classList.contains('locked') }))`);
  if (races.length < 4) broken.push(`the picker offered ${races.length} races, not the four the game has`);
  const choice = races.findIndex((race) => !race.locked);
  if (choice < 0) throw new Error('no race is unlocked in a browser with no saved progress');
  const raceName = races[choice].name;
  await page.evaluate(`(() => { const cards = [...document.querySelectorAll('#cards .card')].filter((card) => !card.classList.contains('sandbox-tile') && !card.classList.contains('locked')); cards[0].setAttribute('data-probierz', 'race'); return true; })()`);
  await page.click('[data-probierz="race"]');

  await page.waitFor(`document.getElementById('cardpicker').classList.contains('hidden') && document.getElementById('round-label').textContent.startsWith('Round 1')`);
  const roundLabel = await page.evaluate(`document.getElementById('round-label').textContent`);
  if (!/Round 1 — vs /.test(roundLabel)) broken.push(`round 1 named no enemy: ${roundLabel}`);
  if (raceName && roundLabel.includes(raceName)) broken.push(`round 1 pits ${raceName} against its own race`);
  await page.screen('battle');

  const outcome = `(() => {
    const picker = document.getElementById('cardpicker');
    if (!picker.classList.contains('hidden') && /cleared/.test(document.getElementById('cardpicker-title').textContent)) return 'win';
    const banner = document.getElementById('banner');
    if (!banner.classList.contains('hidden') && banner.classList.contains('lose')) return 'loss';
    return '';
  })()`;
  let result = '';
  const deadline = Date.now() + BATTLE_LIMIT_MS;
  while (!result && Date.now() < deadline) {
    result = await page.evaluate(outcome);
    if (!result) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  if (!result) throw new Error(`round 1 did not end by itself within ${BATTLE_LIMIT_MS / 1000}s`);
  await page.screen(`round-1-${result}`);

  if (result === 'win') {
    const cards = await page.evaluate(`document.querySelectorAll('#cards .card').length`);
    if (cards !== 3) broken.push(`a win offered ${cards} cards, not three`);
    await page.evaluate(`(() => { document.querySelector('#cards .card').setAttribute('data-probierz', 'card'); return true; })()`);
    await page.click('[data-probierz="card"]');
    await page.waitFor(`document.getElementById('round-label').textContent.startsWith('Round 2')`);
    if (!/1 win|1w/.test(await page.evaluate(`document.getElementById('score-label').textContent`))) broken.push('the win was not counted');
  } else {
    const defeat = await page.evaluate(`document.getElementById('banner').textContent`);
    if (!defeat.startsWith('Defeat — round 1')) broken.push(`the loss was shown as: ${defeat}`);
    await page.click('#retry');
    await page.waitFor(`!document.getElementById('cardpicker').classList.contains('hidden') && document.getElementById('cardpicker-title').textContent.startsWith('Choose your race')`);
    if (!/\b1 runs\b/.test(await page.evaluate(`document.getElementById('cardpicker-title').textContent`))) broken.push('the finished run was not counted');
  }
  errors.push(...(await page.evaluate(`window.__probierzErrors ?? []`)));
  if (errors.length > 0) broken.push(`the page reported errors: ${errors.join('; ')}`);
} catch (failure) {
  broken.push(failure.message);
} finally {
  await browser.close();
}
holds(broken);
