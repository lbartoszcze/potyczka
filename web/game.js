import * as THREE from 'three';
import { scene, camera, renderer, updateFx, trackCamera, resetCameraTarget, spawnFx, setMap, mapForRound, MAPS, applyTerrain } from './scene.js';
import { setProjectiles } from './render/projectiles.js';
import { makeUnit, updateUnitVisuals } from './units.js';
import { RACES, applyCard, showCardPicker, showRacePicker } from './lib/cards.js';
import { loadMeta, saveMeta, awardRoundXp, awardRunEndXp, recordRunEnd,
         levelFor, factionLevel, exportedMeta, importedMeta } from './lib/run/progress.js';
import { runAllSpells } from './lib/spells.js';
import { applyBuildings, buildingHealBonus, placeBuildings } from './lib/buildings.js';
import { isBossRound, bossRoster, bossForRound, swapToBossMesh } from './lib/bosses.js';
import { showSandboxBuilder, showSandboxResult } from './lib/modes/sandbox.js';
import { applyVariantHit, tickRaceClass, applyRaceBuffsAtSpawn } from './lib/modes/race-class.js';
import { PHASE, nextPhase } from './lib/run/phase.js';
import { enemyRosterForRound, makeBaseRoster } from './lib/run/rosters.js';

const TEAM_BLUE = 0;
const TEAM_RED = 1;
const SPACING = 2.6;
const BASE_Z = 22;
const HEAL_FRACTION = 0.4;

const banner = document.getElementById('banner');
const roundLabel = document.getElementById('round-label');
const scoreLabel = document.getElementById('score-label');
const rosterLabel = document.getElementById('roster-label');
const spellsBar = document.getElementById('spells');
const buildingsBar = document.getElementById('buildings');

const ENEMY_RACES = ['skeletons', 'dwarves', 'elves', 'humans'];
const meta = loadMeta();
let currentMapKey = 'meadow', playerRace = 'humans', enemyRace = 'skeletons';
let playerRoster = [], playerSpells = [], playerBuildings = [];
let round = 1, wins = 0, phase = PHASE.SELECT, sandboxMode = false, sandboxEnemyRoster = null;
const enterPhase = (next) => { phase = nextPhase(phase, next); };
const buildingMeshes = [], units = [], projectiles = [];
const PROJ_TTL = 0.12, RANGED_THRESHOLD = 3.0;

function clearArmies() {
  for (const u of units) scene.remove(u.mesh);
  units.length = 0;
  projectiles.length = 0;
  setProjectiles([]);
}

function spawnRoster(teamIdx, roster, baseZ, raceKey) {
  const cols = Math.min(6, Math.ceil(Math.sqrt(roster.length * 1.5)));
  for (let i = 0; i < roster.length; i++) {
    const w = roster[i];
    const row = Math.floor(i / cols);
    const col = i % cols;
    const x = (col - (cols - 1) * 0.5) * SPACING;
    const z = baseZ + row * SPACING * (baseZ > 0 ? 1 : -1);
    applyRaceBuffsAtSpawn(w, raceKey);
    const u = makeUnit(teamIdx, x, z, w, raceKey);
    u.maxHp = w.maxHp; u.hp = Math.max(1, w.currentHp);
    u.damage = w.damage; u.baseSpeed = u.speed = w.speed; u.baseRange = u.range = w.range;
    u.kiteRatio = w.kiteRatio;
    u.rosterIdx = i; u.bossId = w.bossId; u.isBoss = !!w.isBoss;
    u.mesh.position.y = (typeof w.hoverY === "number" ? w.hoverY : 0);
    units.push(u);
    scene.add(u.mesh);
    if (u.isBoss) swapToBossMesh(u, scene);
  }
}

const _renderBar = (bar, items, cls) => { bar.innerHTML = ''; for (const it of items) { const el = document.createElement('div'); el.className = cls; el.title = it.name; el.textContent = it.icon; bar.appendChild(el); } };
function refreshHud() {
  let alive = 0, totalHp = 0, maxHp = 0, reds = 0;
  if (phase === PHASE.BATTLE) for (const u of units) { if (u.team === TEAM_BLUE) { maxHp += u.maxHp; if (u.hp > 0) { alive++; totalHp += u.hp; } } else if (u.hp > 0) reds++; }
  else { alive = playerRoster.length; for (const w of playerRoster) { totalHp += w.currentHp; maxHp += w.maxHp; } }
  rosterLabel.textContent = `${alive} alive · ${Math.round(totalHp)}/${maxHp} HP${phase === PHASE.BATTLE ? ` · ${reds} enemies` : ''}`;
  _renderBar(spellsBar, playerSpells, 'spell');
  _renderBar(buildingsBar, playerBuildings, 'building');
}

function startRound() {
  if (round > 1) applyBuildings(playerRoster, playerBuildings, playerRace);
  clearArmies();
  const mapKey = currentMapKey = mapForRound(round); setMap(mapKey); resetCameraTarget();
  placeBuildings(scene, buildingMeshes, playerBuildings, BASE_Z + 18);
  const boss = isBossRound(round);
  if (!sandboxMode) { enemyRace = ENEMY_RACES[(round - 1) % ENEMY_RACES.length]; if (enemyRace === playerRace) enemyRace = ENEMY_RACES[(round) % ENEMY_RACES.length]; }
  spawnRoster(TEAM_BLUE, playerRoster, BASE_Z, playerRace);
  const enemyList = sandboxMode ? sandboxEnemyRoster : boss ? bossRoster(round, RACES[enemyRace].base) : enemyRosterForRound(round, enemyRace);
  spawnRoster(TEAM_RED, enemyList, -BASE_Z, enemyRace);
  enterPhase(PHASE.BATTLE);
  const enemyLabel = boss ? bossForRound(round).name : RACES[enemyRace].name;
  roundLabel.textContent = `Round ${round} — vs ${enemyLabel}`;
  scoreLabel.textContent = `${RACES[playerRace].icon} ${RACES[playerRace].name} · ${wins} ${wins === 1 ? 'win' : 'wins'}`;
  refreshHud();
  banner.classList.add('hidden');
  const toast = document.getElementById('round-toast');
  if (toast) {
    const eIcon = boss ? bossForRound(round).icon : RACES[enemyRace].icon;
    const eName = boss ? bossForRound(round).name.toUpperCase() : RACES[enemyRace].name;
    toast.innerHTML = `${boss ? 'BOSS — ' : ''}Round ${round}<small>${MAPS[mapKey].icon} ${MAPS[mapKey].name}<br>${RACES[playerRace].icon} ${RACES[playerRace].name} vs ${eIcon} ${eName}</small>`;
    toast.classList.toggle('boss', boss);
    // The toast's own CSS animation shows it, holds it and fades it; it
    // leaves the screen when that animation ends.
    toast.classList.remove('show');
    void toast.offsetWidth;
    toast.classList.add('show');
    toast.addEventListener('animationend', () => toast.classList.remove('show'), { once: true });
  }
  runAllSpells(playerSpells, units); playerSpells.length = 0; refreshHud();
}

function pickTarget(u) {
  let best = null, bestScore = Infinity;
  for (const v of units) {
    if (v.team === u.team || v.hp <= 0) continue;
    const d2 = (u.x - v.x) ** 2 + (u.z - v.z) ** 2;
    let s = d2;
    if (u.klass === 'cavalry' || u.klass === 'flyer') s = v.range >= 3 ? d2 * 0.35 : d2;
    else if (u.klass === 'archer' || u.klass === 'mage') s = (d2 < u.range * u.range) ? v.hp - 1000 : v.hp + d2 * 0.5;
    else if (u.klass === 'beast') s = d2 + (v.range >= 3 ? d2 * 0.5 : 0);
    if (s < bestScore) { bestScore = s; best = v; }
  }
  return best;
}

/** `u` standing still. */
function halt(u) { u.vx = 0; u.vz = 0; }

/** `u`'s swing started over, no hit dealt yet. */
function restartSwing(u) { u.swingT = 0; u.hitDealt = false; }

function step(dt, t) {
  applyTerrain(units, currentMapKey, dt, t, spawnFx);
  tickRaceClass(units, dt, t, spawnFx);
  for (const u of units) {
    if (u.hp <= 0) continue;
    if (!u.attackTarget || u.attackTarget.hp <= 0) u.attackTarget = pickTarget(u);
    if (!u.attackTarget) { u.vx = 0; u.vz = 0; continue; }
    if ((u.silenceUntil && t < u.silenceUntil) || (u.stunUntil && t < u.stunUntil)) { u.vx = 0; u.vz = 0; u.swingT = 0; u.hitDealt = false; continue; }
    const dx = u.attackTarget.x - u.x;
    const dz = u.attackTarget.z - u.z, dist = Math.hypot(dx, dz);
    const kr = u.kiteRatio != null ? u.kiteRatio : ((u.klass === 'archer' || u.klass === 'mage' || u.klass === 'flyer') ? 0.7 : 0);
    const kiteAt = u.range * kr;
    if (dist < u.range) {
      if (kiteAt && dist < kiteAt) { u.vx = -(dx/dist) * u.speed * 0.75; u.vz = -(dz/dist) * u.speed * 0.75; }
      else halt(u);
      u.swingT += dt;
      if (u.swingT >= u.swingPeriod) restartSwing(u);
      const sp = u.swingT / u.swingPeriod;
      if (sp > 0.55 && !u.hitDealt) {
        u.hitDealt = true;
        const tgt = u.attackTarget;
        if (tgt && tgt.hp > 0) {
          const ctx = { units, t, dx, dz, dist, scene, spawnFx, addUnit: (nu) => { units.push(nu); scene.add(nu.mesh); } };
          if (!applyVariantHit(u, tgt, ctx)) {
            tgt.hp -= u.damage * u.swingPeriod;
            tgt.recoilStart = t; tgt.recoilDirX = -dx / dist; tgt.recoilDirZ = -dz / dist;
            spawnFx(tgt.x, tgt.z, 0.55, 0xffe066, 0.15);
          }
          if (u.range >= RANGED_THRESHOLD) projectiles.push({ x1: u.x, y1: 1.6, z1: u.z, x2: tgt.x, y2: 1.6, z2: tgt.z, ttl: PROJ_TTL });
        }
      }
    } else {
      restartSwing(u);
      u.vx = (dx / dist) * u.speed;
      u.vz = (dz / dist) * u.speed;
    }
    u.x += u.vx * dt;
    u.z += u.vz * dt;
  }
  for (let i = projectiles.length - 1; i >= 0; i--) {
    projectiles[i].ttl -= dt;
    if (projectiles[i].ttl <= 0) projectiles.splice(i, 1);
  }
  setProjectiles(projectiles.map(p => [p.x1, p.y1, p.z1, p.x2, p.y2, p.z2]));
  for (let i = 0; i < units.length; i++) {
    const a = units[i]; if (a.hp <= 0) continue;
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j]; if (b.hp <= 0) continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const minD = 1.4;
      if (d > 0 && d < minD) {
        const push = (minD - d) / 2;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
      }
    }
    a.x = Math.max(-100, Math.min(100, a.x));
    a.z = Math.max(-100, Math.min(100, a.z));
  }
  let blue = 0, red = 0;
  for (const u of units) {
    if (u.hp <= 0) continue;
    if (u.team === TEAM_BLUE) blue++; else red++;
  }
  if (phase === PHASE.BATTLE) {
    refreshHud();
    if (red === 0 && blue > 0) onWin();
    else if (blue === 0) onLoss();
  }
}

function syncRosterFromUnits() {
  const survivors = [];
  for (const u of units) {
    if (u.team !== TEAM_BLUE || u.hp <= 0) continue;
    const w = playerRoster[u.rosterIdx];
    if (!w) continue;
    w.currentHp = Math.min(w.maxHp, u.hp);
    survivors.push(w);
  }
  playerRoster = survivors;
  const fraction = HEAL_FRACTION + buildingHealBonus(playerBuildings);
  for (const w of playerRoster) {
    w.currentHp = Math.min(w.maxHp, w.currentHp + (w.maxHp - w.currentHp) * fraction);
  }
}

function onWin() {
  if (sandboxMode) { enterPhase(PHASE.GAMEOVER); showSandboxResult(true, () => startSandboxFromBuilder(), () => startGame()); return; }
  enterPhase(PHASE.CARDPICK);
  wins++;
  syncRosterFromUnits();
  const { gold, xp } = awardRoundXp(meta, playerRace, isBossRound(round));
  saveMeta(meta);
  scoreLabel.textContent = `${RACES[playerRace].icon} L${factionLevel(meta, playerRace)} · ${wins}w · ${meta.gold} 🪙 (+${gold}) · +${xp} XP`;
  refreshHud();
  showCardPicker(playerRace, round, meta, (card) => {
    applyCard(card, playerRoster, playerSpells, playerRace, playerBuildings);
    refreshHud();
    round++;
    startRound();
  });
}

function onLoss() {
  if (sandboxMode) { enterPhase(PHASE.GAMEOVER); showSandboxResult(false, () => startSandboxFromBuilder(), () => startGame()); return; }
  enterPhase(PHASE.GAMEOVER);
  syncRosterFromUnits();
  recordRunEnd(meta, playerRace, round);
  awardRunEndXp(meta, playerRace);
  saveMeta(meta);
  banner.innerHTML = `Defeat — round ${round}<small>User L${levelFor(meta.userXp)} · ${RACES[playerRace].name} L${factionLevel(meta, playerRace)} · ${wins}w · ${meta.gold} 🪙 · best R${meta.best[playerRace] || round}</small><button id="retry">New Run</button>`;
  banner.className = 'lose';
  banner.classList.remove('hidden');
  const btn = document.getElementById('retry');
  if (btn) btn.addEventListener('click', () => { banner.classList.add('hidden'); startGame(); });
}

function startSandboxFromBuilder() {
  showSandboxBuilder((prace, proster, erace, eroster) => {
    sandboxMode = true; playerRace = prace; enemyRace = erace;
    if (phase !== PHASE.SELECT) enterPhase(PHASE.SELECT);
    playerRoster = proster; sandboxEnemyRoster = eroster;
    playerSpells = []; playerBuildings = []; round = 1; wins = 0;
    startRound();
  }, () => startGame());
}
function startGame() {
  sandboxMode = false;
  if (phase !== PHASE.SELECT) enterPhase(PHASE.SELECT);
  showRacePicker(meta, (raceKey) => {
    playerRace = raceKey; playerRoster = makeBaseRoster(raceKey);
    playerSpells = []; playerBuildings = []; round = 1; wins = 0;
    startRound();
  }, () => saveMeta(meta), () => startSandboxFromBuilder());
}

// The player's progress as a file (operator decision D3 of potyczka/game):
// Export save downloads it; Import save reads one back, checks it whole and
// only then replaces the progress in play, refusing in the banner a file
// that is no save. An import between rounds starts over at the race picker
// with what the file holds.
document.getElementById('save-export').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([exportedMeta(meta)], { type: 'application/json' }));
  link.download = 'potyczka-save.json';
  link.click();
  URL.revokeObjectURL(link.href);
});
const saveFile = document.getElementById('save-file');
document.getElementById('save-import').addEventListener('click', () => saveFile.click());
saveFile.addEventListener('change', async () => {
  const [file] = saveFile.files;
  saveFile.value = '';
  if (!file) return;
  try {
    const imported = importedMeta(await file.text());
    for (const key of Object.keys(meta)) delete meta[key];
    Object.assign(meta, imported);
    saveMeta(meta);
    startGame();
  } catch (error) {
    banner.textContent = `The save was not imported: ${error.message}`;
    banner.classList.remove('hidden');
  }
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // https://www.bipm.org/en/measurement-units/si-prefixes
  const t = now / 1000;
  if (phase === PHASE.BATTLE) step(dt, t);
  updateFx(dt);
  trackCamera(units);
  for (const u of units) updateUnitVisuals(u, camera, t);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

startGame();
requestAnimationFrame(frame);
