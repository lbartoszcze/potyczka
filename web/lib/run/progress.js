// What a player keeps between runs: gold, unlocked races, best rounds and
// experience, saved in this browser's storage, and the levels and unlock
// costs read from it.

const META_KEY = 'potyczka-meta-v2';
const LEGACY_META_KEY = 'simple-rts-meta-v2'; // saves from before the rename, migrated on load
const RACE_COST = { humans: 0, dwarves: 8, elves: 18, skeletons: 32 };

export function levelFor(xp) { return Math.floor(Math.sqrt(((typeof xp === "number" ? xp : 0)) / 25)) + 1; }
export function xpForLevel(lv) { return Math.pow(Math.max(1, lv) - 1, 2) * 25; }

// Where saved progress that could not be read is kept, so the fresh start
// that replaces it does not overwrite the only copy.
const UNREADABLE_META_KEY = `${META_KEY}.unreadable`;

export function loadMeta() {
  let raw = null;
  try {
    raw = localStorage.getItem(META_KEY);
    if (!raw) raw = localStorage.getItem(LEGACY_META_KEY);
  } catch (e) {
    console.error(`Saved progress could not be read from this browser's storage (${e.message}); allow site storage for this page to keep progress, this run starts fresh.`);
  }
  if (raw) {
    try {
      const m = JSON.parse(raw);
      // A save from an earlier version lacks the fields added since; they start as a new player's.
      if (!Array.isArray(m.unlocked)) m.unlocked = ['humans'];
      if (typeof m.best !== 'object' || m.best === null) m.best = {};
      m.gold = (typeof m.gold === "number" ? m.gold : 0);
      m.lifetimeGold = (typeof m.lifetimeGold === "number" ? m.lifetimeGold : 0);
      m.runs = (typeof m.runs === "number" ? m.runs : 0);
      m.userXp = (typeof m.userXp === "number" ? m.userXp : 0);
      if (typeof m.factionXp !== 'object' || m.factionXp === null) m.factionXp = {};
      return m;
    } catch (e) {
      try {
        localStorage.setItem(UNREADABLE_META_KEY, raw);
        console.error(`Saved progress is not valid JSON (${e.message}); it is kept under ${UNREADABLE_META_KEY} and this run starts fresh.`);
      } catch (kept) {
        console.error(`Saved progress is not valid JSON (${e.message}) and could not be kept aside (${kept.message}); this run starts fresh.`);
      }
    }
  }
  return { gold: 0, lifetimeGold: 0, unlocked: ['humans'], best: {}, runs: 0, userXp: 0, factionXp: {} };
}

export function saveMeta(m) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch (e) {
    console.error(`Progress could not be saved in this browser's storage (${e.message}); free site storage or allow it, and the next save keeps it.`);
  }
}

export function awardRoundXp(meta, race, isBoss) {
  const gold = isBoss ? 5 : 1;
  const xp = isBoss ? 25 : 5;
  meta.gold += gold;
  meta.lifetimeGold += gold;
  meta.userXp += xp;
  meta.factionXp[race] = ((typeof meta.factionXp[race] === "number" ? meta.factionXp[race] : 0)) + xp;
  return { gold, xp };
}

export function awardRunEndXp(meta, race) { meta.userXp += 10; meta.factionXp[race] = ((typeof meta.factionXp[race] === "number" ? meta.factionXp[race] : 0)) + 10; }

export function factionLevel(meta, race) {
  return levelFor((typeof meta.factionXp?.[race] === "number" ? meta.factionXp?.[race] : 0));
}

export function recordRunEnd(meta, race, round) {
  meta.runs += 1;
  if (!meta.best[race] || round > meta.best[race]) meta.best[race] = round;
}

export function unlockCost(race) { return (typeof RACE_COST[race] === "number" ? RACE_COST[race] : 0); }
export function isUnlocked(meta, race) { return meta.unlocked.includes(race); }
export function tryUnlock(meta, race) {
  const cost = unlockCost(race);
  if (isUnlocked(meta, race) || meta.gold < cost) return false;
  meta.gold -= cost;
  meta.unlocked.push(race);
  return true;
}

// A save the player takes with them (decision D3 of plany-v2/potyczka/game,
// made up by an agent, not the operator): the game has no accounts, so progress
// moves between browsers as a file the player exports and imports.
const SAVE_FORMAT = 'potyczka-save-v1';

/** The player's progress as the file they keep. */
export function exportedMeta(meta) {
  return JSON.stringify({ format: SAVE_FORMAT, meta }, null, 2);
}

function countOf(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`the save's ${field} is ${JSON.stringify(value)}, not a count of zero or more`);
  }
  return value;
}

function countsOf(value, field) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`the save's ${field} is not a set of races with their counts`);
  }
  const counts = {};
  for (const [race, count] of Object.entries(value)) {
    if (!(race in RACE_COST)) throw new Error(`the save's ${field} names ${JSON.stringify(race)}, which is no race of the game`);
    counts[race] = countOf(count, `${field} of ${race}`);
  }
  return counts;
}

/**
 * The progress a file the player exported holds, checked whole before
 * anything replaces the progress in play: its format, every count a number
 * of zero or more, and every race one the game has. A file that is not such
 * a save is refused with why, and nothing changes.
 */
export function importedMeta(text) {
  let save;
  try {
    save = JSON.parse(text);
  } catch (error) {
    throw new Error(`the file is not a ${SAVE_FORMAT} save: it is not JSON (${error.message})`);
  }
  if (save === null || typeof save !== 'object' || save.format !== SAVE_FORMAT || typeof save.meta !== 'object' || save.meta === null) {
    throw new Error(`the file is not a ${SAVE_FORMAT} save: it names no format ${SAVE_FORMAT} with its progress`);
  }
  const m = save.meta;
  if (!Array.isArray(m.unlocked) || m.unlocked.some((race) => !(race in RACE_COST))) {
    throw new Error("the save's unlocked races are not a list of the game's races");
  }
  return {
    gold: countOf(m.gold, 'gold'),
    lifetimeGold: countOf(m.lifetimeGold, 'lifetime gold'),
    unlocked: [...new Set(['humans', ...m.unlocked])],
    best: countsOf(m.best, 'best rounds'),
    runs: countOf(m.runs, 'runs'),
    userXp: countOf(m.userXp, 'experience'),
    factionXp: countsOf(m.factionXp, 'race experience'),
  };
}
