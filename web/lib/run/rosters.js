// The rosters a round starts with: the player's race at its base strength,
// and the enemy's grown with the round it fights.

import { RACES } from '../cards.js';

export function makeBaseRoster(race) {
  const b = RACES[race].base;
  const out = [];
  for (let i = 0; i < b.count; i++) {
    out.push({ maxHp: b.hp, currentHp: b.hp, damage: b.damage, speed: b.speed, range: b.range });
  }
  return out;
}

export function enemyRosterForRound(n, raceKey) {
  const base = RACES[raceKey].base;
  const hpScale = 0.70 + (n - 1) * 0.12;
  const dmgScale = 0.70 + (n - 1) * 0.10;
  const countScale = 0.65 + (n - 1) * 0.12;
  const count = Math.max(3, Math.round(base.count * countScale));
  const hp = Math.max(20, Math.round(base.hp * hpScale));
  const dmg = Math.max(6, Math.round(base.damage * dmgScale));
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({ maxHp: hp, currentHp: hp, damage: dmg, speed: base.speed * 0.92, range: base.range });
  }
  return out;
}
