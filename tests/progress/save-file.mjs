#!/usr/bin/env node
// A player's progress leaves one browser as a file and comes back in
// another whole: what Export save writes, Import save reads back as the
// same progress. A file that is no save, or a save with a count below zero
// or a race the game does not have, is refused with why, before any of it
// replaces the progress in play.
//
// Run: node tests/progress/save-file.mjs
import assert from 'node:assert/strict';
import { exportedMeta, importedMeta, tryUnlock } from '../../web/lib/run/progress.js';

const played = { gold: 12, lifetimeGold: 40, unlocked: ['humans'], best: { humans: 7 }, runs: 3, userXp: 625, factionXp: { humans: 625 } };
assert.ok(tryUnlock(played, 'dwarves'), 'a player with 12 gold unlocks the Dwarves (8 gold)');
assert.deepEqual(importedMeta(exportedMeta(played)), played, 'the exported progress does not come back as it left');

const refused = (text, why) => assert.throws(() => importedMeta(text), (error) => error.message.includes(why), `a file was not refused for ${why}`);
refused('not json', 'it is not JSON');
refused(JSON.stringify(played), 'names no format');
refused(exportedMeta({ ...played, gold: -1 }), "the save's gold is -1");
refused(exportedMeta({ ...played, unlocked: ['humans', 'dragons'] }), 'unlocked races');
refused(exportedMeta({ ...played, factionXp: { dragons: 5 } }), '"dragons", which is no race');

console.log('save file: ok');
