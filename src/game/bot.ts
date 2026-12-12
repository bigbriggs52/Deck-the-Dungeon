// Bot brains. Smarter as the player levels up, but always with an "oops" chance.
import { CHAPTERS, ChapterDef, CREATURE_BY_ID, MapId, RarityId, SpeciesId } from './data';
import { Card, MobCard, cardCost, creatureOf, mobBasePower, rollConsumable, rollMob, templateOf } from './cards';
import {
  MAP_SLOTS, MatchState, Play, Side, TURNS, canPlay, effectiveCost, isMapRevealed, mapPower, mojoLeft,
} from './match';
import { Rng, pick, shuffle } from './rng';

export type BotTier = 1 | 2 | 3 | 4;
export function botTier(level: number): BotTier {
  if (level <= 10) return 1;
  if (level <= 20) return 2;
  if (level <= 35) return 3;
  return 4;
}
export const BOT_TIER_TEXT: Record<BotTier, string> = {
  1: 'Plays random cards and often wastes Mojo.',
  2: 'Spends its Mojo well and plays to map strengths.',
  3: 'Reads map effects, spreads out to win 2 of 3 maps, uses Tricks.',
  4: 'Plans ahead, baits, and saves big plays for the last turn.',
};

const OOPS = 0.1;

/** Build a bot deck whose rarity and levels scale with the player's level. */
export function buildBotDeck(rng: Rng, level: number, opts: { species?: SpeciesId[]; boss?: ChapterDef['boss'] } = {}): Card[] {
  const deck: Card[] = [];
  const botLevel = Math.max(1, level);
  for (let i = 0; i < 18; i++) {
    const species = opts.species?.length ? pick(rng, opts.species) : undefined;
    const m = rollMob(rng, Math.max(1, botLevel - 5), { species });
    m.level = Math.min(10, 1 + Math.floor((botLevel - 1) / 5) + (rng() < 0.3 ? 1 : 0));
    deck.push(m);
  }
  for (let i = 0; i < 7; i++) deck.push(rollConsumable(rng, Math.max(1, botLevel - 5)));
  if (opts.boss) {
    const boss: MobCard = rollMob(rng, botLevel, { minRarity: 4 as RarityId, species: CREATURE_BY_ID[opts.boss.creature].species });
    boss.creature = opts.boss.creature;
    boss.ability = 'none';
    boss.title = 'the Final Boss';
    boss.level = Math.min(10, 2 + Math.floor(botLevel / 5));
    deck[0] = boss;
  }
  return deck;
}

export function chapterBotLevel(chapter: ChapterDef, battle: number): number {
  return chapter.botLevel + battle + (battle === 5 ? 2 : 0);
}
export { CHAPTERS };

function mapScore(state: MatchState, map: number, side: Side, card: Card, tier: BotTier): number {
  const foe = (1 - side) as Side;
  const mine = mapPower(state, map, side);
  const theirs = mapPower(state, map, foe);
  const eff: MapId | null = isMapRevealed(state, map) ? state.maps[map].effective : null;
  let power = card.type === 'mob' ? mobBasePower(card) : 0;
  if (card.type === 'mob') {
    if (eff === 'laundromat' && creatureOf(card).species === 'wizard') power *= 2;
    if (tier >= 3) {
      if (eff === 'slimespa') power += Math.max(0, TURNS - state.turn);
      if (eff === 'lava') power -= Math.max(0, TURNS - state.turn);
      if (eff === 'bouncy') power -= 2;
    }
  }
  const gap = theirs - mine;
  let score = 0;
  if (card.type === 'mob') {
    if (gap >= 0 && power > gap) score += 20; // flips or wins the map
    else if (gap < 0 && gap > -6) score += 8; // shore up a close lead
    else if (gap < -12) score -= 6; // already winning big
    else score += 4;
    score += power * 0.5;
    if (card.ability === 'heckle' || card.ability === 'squash' || card.ability === 'leech' || card.ability === 'mimic' || card.ability === 'sneeze') score += state.maps[map].units[foe].length * 2;
    if (card.ability === 'rally') score += state.maps[map].units[side].length * 2;
  } else {
    const t = templateOf(card);
    if (t.kind === 'gear' || t.effect === 'snackLocalBuff') score += state.maps[map].units[side].length ? 10 + (gap >= 0 ? 6 : 0) : -20;
    else if (t.kind === 'trick') score += 6 + (MAP_SLOTS - state.maps[map].units[foe].length);
    else score += 5;
  }
  return score;
}

/** Choose this turn's plays for the bot. */
export function chooseBotPlays(state: MatchState, side: Side, level: number, rng: Rng): Play[] {
  const tier = botTier(level);
  const hand = state.sides[side].hand.slice();
  const plays: Play[] = [];
  const mapIdx = state.maps.map((_, i) => i);

  if (tier === 1) {
    for (const c of shuffle(rng, hand)) {
      if (rng() < 0.4) continue; // wastes mojo
      const m = pick(rng, mapIdx);
      if (canPlay(state, side, plays, c.id, m) === null) plays.push({ cardId: c.id, map: m });
    }
    return plays;
  }

  // Tier 4 holds its biggest card for the last turn sometimes.
  let candidates = hand.slice().sort((a, b) => cardCost(b) - cardCost(a));
  if (tier === 4 && state.turn === TURNS - 1 && candidates.length > 1 && rng() < 0.5) candidates = candidates.slice(1);

  for (const c of candidates) {
    if (mojoLeft(state, side, plays) <= 0) break;
    let best: number | null = null;
    let bestScore = -Infinity;
    for (const m of mapIdx) {
      if (canPlay(state, side, plays, c.id, m) !== null) continue;
      let s = tier === 2 ? (c.type === 'mob' ? 5 + rng() * 6 : mapScore(state, m, side, c, tier)) : mapScore(state, m, side, c, tier);
      if (tier === 2 && isMapRevealed(state, m) && state.maps[m].effective === 'laundromat' && c.type === 'mob' && creatureOf(c).species === 'wizard') s += 10;
      s -= effectiveCost(state, c, m) * 0.1;
      if (s > bestScore) { bestScore = s; best = m; }
    }
    if (best === null || bestScore < -5) continue;
    if (rng() < OOPS) {
      const legal = mapIdx.filter((m) => canPlay(state, side, plays, c.id, m) === null);
      if (legal.length) best = pick(rng, legal);
    }
    plays.push({ cardId: c.id, map: best });
  }
  return plays;
}
