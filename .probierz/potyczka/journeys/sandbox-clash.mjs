#!/usr/bin/env node
// sandbox-clash: from the race picker a player opens the sandbox, sets both
// armies from a pasted JSON setup, is told an empty army cannot fight, and
// fights: the battle plays out on its own to a Victory or Defeat marked as a
// sandbox match, and the saved progress is the same as before it (no XP, no
// gold). Refight reopens the builder with the same armies; Cancel returns to
// the race picker. The page shows no error.
//
// The run names PROBIERZ_TOOLKIT_ROOT and BASE_URL, the page the game is
// served at (a checkout's built .wisent-output/web, or a released site).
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
// Eight dwarven infantry and two archers against one elf: a setup a player
// pastes, one the dwarves win. A class the setup does not name keeps the
// builder's default, so the enemy's archers are named as none.
const SETUP = { player: { race: 'dwarves', infantry: 8, archer: 2 }, enemy: { race: 'elves', infantry: 1, archer: 0 } };

const broken = [];
const browser = await openBrowser({ locale: process.env.PROBIERZ_LOCALE });
try {
  const page = await browser.page();
  await page.goto(base);
  await page.evaluate(`(() => { window.__probierzErrors = []; addEventListener('error', (event) => window.__probierzErrors.push(String(event.message))); return true; })()`);
  const picker = `!document.getElementById('cardpicker').classList.contains('hidden') && document.getElementById('cardpicker-title').textContent.startsWith('Choose your race')`;
  await page.waitFor(picker);
  const saved = await page.evaluate(`localStorage.getItem('potyczka-meta-v2')`);

  await page.click('#cards .sandbox-tile');
  const builder = `!document.getElementById('sandbox').classList.contains('hidden') && document.getElementById('sb-fight') !== null`;
  await page.waitFor(builder);
  await page.screen('sandbox-builder');

  await page.evaluate(`(() => { document.getElementById('sb-json').value = ${JSON.stringify(JSON.stringify(SETUP))}; return true; })()`);
  await page.click('#sb-load');
  const army = `(() => {
    const count = (side, klass) => Number(document.querySelector('input[data-side="' + side + '"][data-klass="' + klass + '"]').value);
    return {
      player: { race: document.querySelector('[data-side="p-race"]').value, infantry: count('p', 'infantry'), archer: count('p', 'archer') },
      enemy: { race: document.querySelector('[data-side="e-race"]').value, infantry: count('e', 'infantry'), archer: count('e', 'archer') },
    };
  })()`;
  const applied = await page.evaluate(army);
  if (JSON.stringify(applied) !== JSON.stringify(SETUP)) broken.push(`the pasted setup became ${JSON.stringify(applied)}`);

  // An empty enemy army is refused on the button, and the builder stays open.
  await page.evaluate(`(() => { const input = document.querySelector('input[data-side="e"][data-klass="infantry"]'); input.value = '0'; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await page.click('#sb-fight');
  const refusal = await page.evaluate(`document.getElementById('sb-fight').textContent`);
  if (refusal !== 'Enemy army is empty') broken.push(`an empty enemy army was answered: ${refusal}`);
  if (!(await page.evaluate(builder))) broken.push('an empty enemy army closed the builder');
  await page.evaluate(`(() => { const input = document.querySelector('input[data-side="e"][data-klass="infantry"]'); input.value = '1'; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  if (!(await page.evaluate(`document.getElementById('sb-fight').textContent.includes('Fight')`))) broken.push('changing the army did not lift the refusal');

  await page.click('#sb-fight');
  await page.waitFor(`document.getElementById('sandbox').classList.contains('hidden')`);
  await page.screen('sandbox-battle');
  // The battle ends by itself; the journey waits on its banner, not on a length of time.
  const ended = `(() => { const banner = document.getElementById('banner'); return !banner.classList.contains('hidden') && banner.textContent.includes('Sandbox match'); })()`;
  await page.waitFor(ended);
  await page.screen('sandbox-result');
  const result = await page.evaluate(`document.getElementById('banner').textContent`);
  if (!result.startsWith('Victory')) broken.push(`ten dwarves did not beat one elf: ${result}`);
  if (!result.includes('no XP awarded')) broken.push(`the result did not say no XP was awarded: ${result}`);
  const after = await page.evaluate(`localStorage.getItem('potyczka-meta-v2')`);
  if (after !== saved) broken.push(`a sandbox match changed the saved progress from ${saved} to ${after}`);

  await page.click('#sb-again');
  await page.waitFor(builder);
  const again = await page.evaluate(army);
  if (JSON.stringify(again) !== JSON.stringify(SETUP)) broken.push(`Refight reopened the builder with ${JSON.stringify(again)}`);
  await page.click('#sb-cancel');
  await page.waitFor(picker);

  const errors = await page.evaluate(`window.__probierzErrors ?? []`);
  if (errors.length > 0) broken.push(`the page reported errors: ${errors.join('; ')}`);
} catch (failure) {
  broken.push(failure.message);
} finally {
  await browser.close();
}
holds(broken);
