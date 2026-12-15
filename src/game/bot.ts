// Bot brains: plays lands, casts what it can, uses special moves, attacks and blocks.
// Smarter at higher tiers, but always with an "oops" chance.
import { CREATURE_BY_ID, FightRule, RarityId, SPECIALS, SpeciesId, SPECIES_LIST } from './data';
import { Card, MobCard, PlayCard, cardCost, rarityPoints, rollGadget, rollMob, rollSpell, totalCost } from './cards';
import {
  DeckList, MatchState, Side, Unit, canAttackWith, canCast, canPlayLand, canUseSpecial, castCard, declareAttack,
  foeOf, playLand, specialTargets, spellTargets, toPlayCards, unitDefense, unitPower, useSpecial,
} from './match';
import { Rng, pick } from './rng';

export type BotTier = 1 | 2 | 3 | 4;
export function botTier(level: number): BotTier {
  if (level <= 6) return 1;
  if (level <= 14) return 2;
  if (level <= 22) return 3;
  return 4;
}
export const BOT_TIER_TEXT: Record<BotTier, string> = {
  1: 'Plays whatever it can and attacks a bit randomly.',
  2: 'Spends its mana well and blocks sensibly.',
  3: 'Makes good trades, uses every special move, and aims removal where it hurts most.',
  4: 'Plays like tier 3 but almost never slips up.',
};
const OOPS: Record<BotTier, number> = { 1: 0.3, 2: 0.15, 3: 0.08, 4: 0.03 };

/** Build a bot deck: 12 lands and 18 cards, kept under the fight's rarity budget. */
export function buildBotDeck(rng: Rng, level: number, opts: { species?: SpeciesId[]; budget?: number; maxRarity?: RarityId } = {}): DeckList {
  const species = opts.species?.length ? opts.species : [pick(rng, SPECIES_LIST), pick(rng, SPECIES_LIST)];
  const cardLevel = Math.min(10, 1 + Math.floor((level - 1) / 3));
  const luck = Math.max(1, level * 2);
  const cards: Card[] = [];
  for (let i = 0; i < 15; i++) {
    const m = rollMob(rng, luck, { species: pick(rng, species), maxRarity: opts.maxRarity });
    m.level = cardLevel;
    cards.push(m);
  }
  for (let i = 0; i < 2; i++) cards.push(rollSpell(rng, luck));
  cards.push(level >= 5 ? rollGadget(rng, luck) : rollSpell(rng, luck));
  if (opts.maxRarity !== undefined) cards.forEach((c) => { if (c.rarity > opts.maxRarity!) c.rarity = opts.maxRarity!; });
  // Trim rarity until it fits the budget.
  const budget = opts.budget ?? 999;
  let pts = cards.reduce((s, c) => s + rarityPoints(c), 0);
  while (pts > budget) {
    const top = cards.reduce((a, b) => (b.rarity > a.rarity ? b : a));
    if (top.rarity === 0) break;
    top.rarity = (top.rarity - 1) as RarityId;
    pts = cards.reduce((s, c) => s + rarityPoints(c), 0);
  }
  const lands: Partial<Record<SpeciesId, number>> = {};
  const counts = new Map<SpeciesId, number>();
  cards.forEach((c) => { if (c.type === 'mob') { const s = CREATURE_BY_ID[c.creature].species; counts.set(s, (counts.get(s) ?? 0) + 1); } });
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  let given = 0;
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  entries.forEach(([s, n], i) => {
    const share = i === entries.length - 1 ? 12 - given : Math.max(1, Math.round((12 * n) / total));
    lands[s] = share;
    given += share;
  });
  return { cards, lands };
}

export function bossRarity(foeLevel: number): RarityId {
  return (foeLevel <= 12 ? 1 : foeLevel <= 18 ? 2 : 3) as RarityId;
}

export function bossCard(rng: Rng, rule: FightRule): MobCard | undefined {
  if (!rule.boss) return undefined;
  const sp = CREATURE_BY_ID[rule.boss].species;
  // Boss rarity grows by floor (Uncommon on floors 1-3, Rare on 4, Epic on 5), at card level 1.
  // A Legendary from turn 1 on Floor 2 won only about 3% of the time in playtests.
  const rarity = bossRarity(rule.foeLevel);
  const m = rollMob(rng, 1, { species: sp, minRarity: rarity, maxRarity: rarity });
  m.creature = rule.boss;
  m.special = 'vibes';
  m.title = 'the Final Boss';
  m.level = 1;
  return m;
}

export function botMatchDeck(rng: Rng, rule: FightRule): PlayCard[] {
  return toPlayCards(buildBotDeck(rng, rule.foeLevel, { species: rule.foe, budget: rule.budget, maxRarity: rule.maxRarity }));
}

// ---------- playing a turn ----------
function value(state: MatchState, u: Unit): number {
  return unitPower(state, u) + unitDefense(state, u);
}

function bestEnemy(state: MatchState, ids: string[]): string | undefined {
  let best: string | undefined;
  let bv = -1;
  for (const id of ids) {
    const u = state.sides[0].units.find((x) => x.uid === id) ?? state.sides[1].units.find((x) => x.uid === id);
    if (!u) continue;
    const v = value(state, u);
    if (v > bv) { bv = v; best = id; }
  }
  return best;
}

/** Smarter bots try each target and keep the one that takes the most off the enemy board. */
function bestBySim(state: MatchState, side: Side, ids: string[], act: (id: string) => MatchState): string | undefined {
  const foe = foeOf(side);
  const boardValue = (s: MatchState) => s.sides[foe].units.reduce((t, u) => t + value(s, u), 0) + s.sides[foe].hand.length;
  let best: string | undefined;
  let bv = -Infinity;
  for (const id of ids) {
    const v = -boardValue(act(id));
    if (v > bv) { bv = v; best = id; }
  }
  return best ?? bestEnemy(state, ids);
}

function pickLand(state: MatchState, side: Side): PlayCard | undefined {
  const s = state.sides[side];
  const lands = s.hand.filter((c) => c.type === 'land');
  if (!lands.length) return undefined;
  // Prefer the species the hand needs most and the board has least of.
  const need = new Map<string, number>();
  s.hand.forEach((c) => { const k = cardCost(c); if (k.species) need.set(k.species, (need.get(k.species) ?? 0) + k.pips); });
  return lands.slice().sort((a, b) => {
    const sa = a.type === 'land' ? a.species : '';
    const sb = b.type === 'land' ? b.species : '';
    const ha = s.lands.filter((l) => l.species === sa).length;
    const hb = s.lands.filter((l) => l.species === sb).length;
    return (need.get(sb) ?? 0) - hb - ((need.get(sa) ?? 0) - ha);
  })[0];
}

/** Lands, casts and special moves for the bot's main phase. */
export function botMain(start: MatchState, side: Side, rng: Rng, tier: BotTier): MatchState {
  let state = start;
  const land = pickLand(state, side);
  if (land && canPlayLand(state, side, land)) state = playLand(state, side, land.id);

  // Mana makers first so they help cast this turn.
  for (let guard = 0; guard < 20; guard++) {
    if (state.phase !== 'main') break;
    const s = state.sides[side];
    let castable = s.hand.filter((c) => canCast(state, side, c));
    if (!castable.length && tier >= 3) {
      // Smarter bots tap a Side Hustle Mob for 1 mana when that unlocks a cast.
      const hustler = s.units.find((u) => u.card.special === 'mojo' && canUseSpecial(state, u));
      if (hustler) {
        const tried = useSpecial(state, hustler.uid);
        if (tried.sides[side].hand.some((c) => canCast(tried, side, c))) { state = tried; castable = state.sides[side].hand.filter((c) => canCast(state, side, c)); }
      }
    }
    if (!castable.length) break;
    if (rng() < OOPS[tier] / 2) break; // forgot to spend mana
    const order = castable.slice().sort((a, b) => {
      const ga = a.type === 'gadget' ? 100 : 0;
      const gb = b.type === 'gadget' ? 100 : 0;
      const ma = a.type === 'mob' ? 10 : 0;
      const mb = b.type === 'mob' ? 10 : 0;
      return gb + mb + totalCost(b) - (ga + ma + totalCost(a));
    });
    const card = order[0];
    const t = spellTargets(state, side, card);
    let target: string | undefined;
    if (t.kind === 'enemyMob') target = tier >= 3 ? bestBySim(state, side, t.valid, (id) => castCard(state, side, card.id, id)) : tier >= 2 ? bestEnemy(state, t.valid) : pick(rng, t.valid);
    if (t.kind === 'ownMob') target = bestEnemy(state, t.valid);
    const next = castCard(state, side, card.id, target);
    if (next === state) break;
    state = next;
  }

  // Special moves.
  for (const u of state.sides[side].units.slice()) {
    const cur = state.sides[side].units.find((x) => x.uid === u.uid);
    if (!cur || !canUseSpecial(state, cur) || state.phase !== 'main') continue;
    const sp = SPECIALS[cur.card.special];
    if (sp.id === 'mojo') continue; // only worth it when it unlocks a cast; skip for simplicity
    if (sp.id === 'rally' && state.sides[side].units.length < 3) continue;
    if (sp.id === 'mimic') {
      // Copycat: smarter bots copy the biggest enemy Power before attacking with this Mob.
      if (tier < 3 || !canAttackWith(state, cur)) continue;
      const t = specialTargets(state, cur);
      const big = t.valid.map((id) => state.sides[foeOf(side)].units.find((x) => x.uid === id)!).sort((a, b) => unitPower(state, b) - unitPower(state, a))[0];
      if (big && unitPower(state, big) > unitPower(state, cur) + 1) state = useSpecial(state, cur.uid, big.uid);
      continue;
    }
    if (rng() < OOPS[tier]) continue;
    const t = specialTargets(state, cur);
    let target: string | undefined;
    if (t.kind === 'enemyMob') target = tier >= 3 ? bestBySim(state, side, t.valid, (id) => useSpecial(state, cur.uid, id)) : pick(rng, t.valid);
    if (t.kind === 'ownMob') target = bestEnemy(state, t.valid);
    state = useSpecial(state, cur.uid, target);
  }
  return state;
}

/** Which Mobs the bot attacks with. */
export function botAttackers(state: MatchState, side: Side, rng: Rng, tier: BotTier): string[] {
  const me = state.sides[side];
  const foe = state.sides[foeOf(side)];
  const ready = me.units.filter((u) => canAttackWith(state, u));
  if (!ready.length) return [];
  const blockers = foe.units.filter((u) => !u.tapped);
  const total = ready.reduce((s, u) => s + unitPower(state, u), 0);
  // Lethal check: assume their best blockers stop our biggest hitters.
  const powers = ready.map((u) => unitPower(state, u)).sort((a, b) => b - a);
  if (powers.slice(blockers.length).reduce((a, b) => a + b, 0) >= foe.life) return ready.map((u) => u.uid);
  if (tier === 1) return ready.filter(() => rng() < 0.55).map((u) => u.uid);
  const ahead = me.life > foe.life + 4 || total >= foe.life;
  return ready
    .filter((a) => {
      const ap = unitPower(state, a);
      const ad = unitDefense(state, a);
      const threats = blockers.filter((b) => unitPower(state, b) >= ad);
      if (!threats.length) return true; // nothing can kill it
      const badTrades = threats.filter((b) => unitDefense(state, b) > ap); // blocker survives and kills us
      if (badTrades.length) return false;
      return ahead || value(state, a) <= Math.min(...threats.map((b) => value(state, b)));
    })
    .map((u) => u.uid);
}

/** How the bot blocks: attacker uid -> blocker uid. */
export function botBlocks(state: MatchState, side: Side, rng: Rng, tier: BotTier): Record<string, string> {
  const me = state.sides[side];
  const atk = state.attackers
    .map((id) => state.sides[foeOf(side)].units.find((u) => u.uid === id))
    .filter((u): u is Unit => !!u)
    .sort((a, b) => unitPower(state, b) - unitPower(state, a));
  const free = me.units.filter((u) => !u.tapped);
  const blocks: Record<string, string> = {};
  let incoming = atk.reduce((s, a) => s + unitPower(state, a), 0);
  const take = (a: Unit, b: Unit) => {
    blocks[a.uid] = b.uid;
    free.splice(free.indexOf(b), 1);
    incoming -= unitPower(state, a);
  };
  for (const a of atk) {
    if (!free.length) break;
    if (rng() < OOPS[tier]) continue;
    const ap = unitPower(state, a);
    const ad = unitDefense(state, a);
    const killAndLive = free.filter((b) => unitPower(state, b) >= ad && unitDefense(state, b) > ap);
    if (killAndLive.length) { take(a, killAndLive.sort((x, y) => value(state, x) - value(state, y))[0]); continue; }
    const wall = free.filter((b) => unitDefense(state, b) > ap);
    if (wall.length && tier >= 2) { take(a, wall.sort((x, y) => value(state, x) - value(state, y))[0]); continue; }
    const trade = free.filter((b) => unitPower(state, b) >= ad && value(state, b) <= value(state, a));
    if (trade.length && tier >= 2) { take(a, trade[0]); continue; }
  }
  // Chump block if the hits would be lethal.
  for (const a of atk) {
    if (incoming < me.life || !free.length) break;
    if (blocks[a.uid]) continue;
    take(a, free.sort((x, y) => value(state, x) - value(state, y))[0]);
  }
  return blocks;
}

/** Run a whole bot turn up to the attack. Returns the state in the block phase if it attacked. */
export function botTurn(state: MatchState, side: Side, rng: Rng, tier: BotTier): MatchState {
  let s = botMain(state, side, rng, tier);
  if (s.phase !== 'main') return s;
  const atk = botAttackers(s, side, rng, tier);
  if (atk.length) s = declareAttack(s, side, atk);
  return s;
}
