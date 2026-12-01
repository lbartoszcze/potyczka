#!/usr/bin/env node
// demos: the two showcase pages the game publishes beside itself. The status
// effects page shows its six auto-playing demos, each a GIF that loads and
// links to itself, and a link back to the game; the tier page builds each of
// the four races' procedural characters and says how many triangles each
// has. Neither page fails a request or reports an error.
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
const at = (path) => new URL(path, base.endsWith('/') ? base : `${base}/`).href;

const EFFECTS = ['burn', 'poison', 'bleed', 'stun', 'silence', 'shield'];
const RACES = ['humans', 'dwarves', 'elves', 'skeletons'];

const broken = [];
const browser = await openBrowser({ locale: process.env.PROBIERZ_LOCALE });
try {
  const page = await browser.page();

  await page.goto(at('demos/'));
  await page.waitFor(`document.readyState === 'complete'`);
  await page.screen('status-effects');
  const title = await page.evaluate(`document.querySelector('h1')?.textContent ?? ''`);
  if (title !== '🎬 Status effects — auto-playing demos') broken.push(`the status effects page is headed ${JSON.stringify(title)}`);
  const demos = await page.evaluate(`[...document.querySelectorAll('img')].map((image) => ({ src: image.getAttribute('src'), loaded: image.complete && image.naturalWidth > 0, link: image.closest('a')?.getAttribute('href') ?? null }))`);
  for (const effect of EFFECTS) {
    const demo = demos.find((each) => each.src === `anim/${effect}.gif`);
    if (!demo) broken.push(`the ${effect} demo is not shown`);
    else if (!demo.loaded) broken.push(`the ${effect} demo's GIF did not load`);
    else if (demo.link !== `anim/${effect}.gif`) broken.push(`the ${effect} demo links to ${demo.link}, not its GIF`);
  }
  if (!(await page.evaluate(`[...document.querySelectorAll('a')].some((link) => link.getAttribute('href') === '../')`))) broken.push('the status effects page has no link back to the game');

  await page.goto(at('demos/tiers.html'));
  await page.waitFor(`[...document.querySelectorAll('p[data-poly]')].every((tag) => tag.textContent.endsWith(' triangles'))`);
  await page.screen('tiers');
  for (const race of RACES) {
    const said = await page.evaluate(`document.querySelector('p[data-poly="${race}"]')?.textContent ?? ''`);
    if (!/^[\d,.\u00a0\u202f ]+ triangles$/.test(said) || /^0 triangles$/.test(said)) broken.push(`the ${race} character says ${JSON.stringify(said)}, not how many triangles it has`);
  }

  const events = await page.call('weles_page_events', {});
  // fallback: page events with no failedRequests or consoleErrors list report none of them.
  for (const failed of (Array.isArray(events?.failedRequests) ? events?.failedRequests : [])) broken.push(`a request failed: ${JSON.stringify(failed)}`);
  for (const error of (Array.isArray(events?.consoleErrors) ? events?.consoleErrors : [])) broken.push(`the page reported an error: ${typeof error === 'string' ? error : JSON.stringify(error)}`);
} catch (failure) {
  broken.push(failure.message);
} finally {
  await browser.close();
}
holds(broken);
