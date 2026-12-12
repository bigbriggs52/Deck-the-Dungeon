// The player's save: economy, collection, decks, progression. All functions return a new state.
import { CHAPTERS, MANAGERS, RENAMED_CREATURES, RarityId, SPECIES_LIST, SpeciesId, TAP_UPGRADE } from './data';
import {
  Card, MAX_CARD_LEVEL, MAX_PLAYER_LEVEL, MobCard, creatureOf, mergeMobs, recycleValue, rollConsumable, rollMob,
  rollPack, upgradeCost,
} from './cards';
import { DECK_SIZE, MIN_MOBS } from './match';
import { Rng, newId, weighted } from './rng';

export const SAVE_KEY = 'deck-the-dungeon-save-v1';
export const OFFLINE_CAP_MS = 8 * 60 * 60 * 1000;
export const PITY_SPINS = 30;

export interface Deck { id: string; name: string; cardIds: string[] }

export interface PlayerState {
  version: 1;
  name: string;
  coins: number;
  tapLevel: number;
  managers: Record<string, number>;
  lastSeen: number;
  level: number;
  xp: number;
  collection: Card[];
  decks: Deck[];
  activeDeck: string;
  dust: Record<SpeciesId, number>;
  freeSpins: number;
  spinsSincePity: number;
  totalSpins: number;
  storyProgress: { chapter: number; battle: number }; // next battle to play (0-based battle)
  stats: { wins: number; losses: number; taps: number; merges: number };
  tutorial: number; // index into the tutorial steps; TUTORIAL_DONE when finished or skipped
}

export const TUTORIAL_DONE = 999;

export function emptyDust(): Record<SpeciesId, number> {
  return Object.fromEntries(SPECIES_LIST.map((s) => [s, 0])) as Record<SpeciesId, number>;
}

export function newPlayer(rng: Rng, now = Date.now()): PlayerState {
  const mobs: Card[] = Array.from({ length: 17 }, () => rollMob(rng, 1));
  const cons: Card[] = Array.from({ length: 8 }, () => rollConsumable(rng, 1));
  const collection = [...mobs, ...cons];
  const deck: Deck = { id: newId('d'), name: 'Starter Deck', cardIds: collection.map((c) => c.id) };
  return {
    version: 1,
    name: 'Contestant',
    coins: 300,
    tapLevel: 0,
    managers: {},
    lastSeen: now,
    level: 1,
    xp: 0,
    collection,
    decks: [deck],
    activeDeck: deck.id,
    dust: emptyDust(),
    freeSpins: 3,
    spinsSincePity: 0,
    totalSpins: 0,
    storyProgress: { chapter: 0, battle: 0 },
    stats: { wins: 0, losses: 0, taps: 0, merges: 0 },
    tutorial: 0,
  };
}

// ---------- leveling ----------
export function xpToNext(level: number): number {
  return Math.round(100 + 40 * Math.pow(level - 1, 1.3));
}

export interface XpResult { state: PlayerState; levelsGained: number }
export function addXp(p: PlayerState, amount: number): XpResult {
  let { level, xp } = p;
  xp += amount;
  let gained = 0;
  while (level < MAX_PLAYER_LEVEL && xp >= xpToNext(level)) {
    xp -= xpToNext(level);
    level++;
    gained++;
  }
  if (level >= MAX_PLAYER_LEVEL) xp = Math.min(xp, xpToNext(level));
  return { state: { ...p, level, xp }, levelsGained: gained };
}

// ---------- tapper ----------
export function coinsPerTap(p: PlayerState): number {
  return (1 + p.tapLevel) * (1 + Math.floor(p.level / 10));
}
export function tapUpgradeCost(p: PlayerState): number {
  return Math.round(TAP_UPGRADE.baseCost * Math.pow(TAP_UPGRADE.growth, p.tapLevel));
}
export function managerCost(p: PlayerState, id: string): number {
  const m = MANAGERS.find((x) => x.id === id)!;
  return Math.round(m.baseCost * Math.pow(1.15, p.managers[id] ?? 0));
}
export function idleRate(p: PlayerState): number {
  return MANAGERS.reduce((s, m) => s + m.rate * (p.managers[m.id] ?? 0), 0);
}

export function tap(p: PlayerState): PlayerState {
  return { ...p, coins: p.coins + coinsPerTap(p), stats: { ...p.stats, taps: p.stats.taps + 1 } };
}
export function buyTapUpgrade(p: PlayerState): XpResult | null {
  const cost = tapUpgradeCost(p);
  if (p.coins < cost) return null;
  return addXp({ ...p, coins: p.coins - cost, tapLevel: p.tapLevel + 1 }, 3);
}
export function buyManager(p: PlayerState, id: string): XpResult | null {
  const cost = managerCost(p, id);
  if (p.coins < cost) return null;
  const m = MANAGERS.find((x) => x.id === id)!;
  return addXp({ ...p, coins: p.coins - cost, managers: { ...p.managers, [id]: (p.managers[id] ?? 0) + 1 } }, m.xp);
}
/** Idle income since lastSeen, capped at 8 hours. */
export function collectIdle(p: PlayerState, now: number): { state: PlayerState; earned: number; ms: number } {
  const ms = Math.max(0, Math.min(OFFLINE_CAP_MS, now - p.lastSeen));
  const earned = Math.floor((idleRate(p) * ms) / 1000);
  return { state: { ...p, coins: p.coins + earned, lastSeen: now }, earned, ms };
}

// ---------- slot machine ----------
export type SlotSymbol = 'pack' | 'gem' | 'dust' | 'coin' | 'spin' | 'skull';
export const SLOT_SYMBOLS: Record<SlotSymbol, { emoji: string; name: string }> = {
  pack: { emoji: '📦', name: 'Pack' },
  gem: { emoji: '💎', name: 'Gem' },
  dust: { emoji: '✨', name: 'Dust' },
  coin: { emoji: '🪙', name: 'Coins' },
  spin: { emoji: '🎰', name: 'Spin' },
  skull: { emoji: '💀', name: 'Skull' },
};

export function spinCost(p: PlayerState): number {
  return 100 + 15 * (p.level - 1);
}
export function luck(p: PlayerState): number {
  return (p.level - 1) / (MAX_PLAYER_LEVEL - 1); // 0..1
}
function reelWeights(p: PlayerState) {
  const L = luck(p);
  return [
    { item: 'pack' as SlotSymbol, w: 28 + 8 * L },
    { item: 'gem' as SlotSymbol, w: 7 + 8 * L },
    { item: 'dust' as SlotSymbol, w: 20 },
    { item: 'coin' as SlotSymbol, w: 20 },
    { item: 'spin' as SlotSymbol, w: 9 },
    { item: 'skull' as SlotSymbol, w: 16 - 10 * L },
  ];
}

export interface SpinPrize {
  label: string;
  packs: Card[][];
  coins: number;
  dust: Partial<Record<SpeciesId, number>>;
  freeSpins: number;
  pity: boolean;
}

export interface SpinResult { state: PlayerState; reels: SlotSymbol[]; prize: SpinPrize }

export function spin(p: PlayerState, rng: Rng): SpinResult | null {
  const useFree = p.freeSpins > 0;
  const cost = spinCost(p);
  if (!useFree && p.coins < cost) return null;
  let reels: SlotSymbol[] = [0, 1, 2].map(() => weighted(rng, reelWeights(p)));
  let pity = false;
  if (p.totalSpins === 0) reels = ['pack', 'pack', 'dust']; // first spin always wins a pack (tutorial)
  if (p.spinsSincePity + 1 >= PITY_SPINS && !(reels[0] === 'gem' && reels[1] === 'gem' && reels[2] === 'gem')) {
    reels = ['gem', 'gem', 'gem'];
    pity = true;
  }
  const counts = new Map<SlotSymbol, number>();
  reels.forEach((r) => counts.set(r, (counts.get(r) ?? 0) + 1));
  let top: SlotSymbol = reels[0];
  let n = 0;
  counts.forEach((c, s) => { if (c > n) { n = c; top = s; } });

  const prize: SpinPrize = { label: 'No match. The audience boos politely.', packs: [], coins: 0, dust: {}, freeSpins: 0, pity };
  const lvl = p.level;
  const dustSplit = (total: number) => {
    const d: Partial<Record<SpeciesId, number>> = {};
    for (let i = 0; i < 3; i++) {
      const s = SPECIES_LIST[Math.floor(rng() * SPECIES_LIST.length)];
      d[s] = (d[s] ?? 0) + Math.round(total / 3);
    }
    return d;
  };
  if (n === 3) {
    switch (top) {
      case 'pack': prize.label = 'JACKPOT! Two packs!'; prize.packs = [rollPack(rng, lvl), rollPack(rng, lvl)]; break;
      case 'gem': prize.label = pity ? 'Pity meter full! Epic pack, on the house.' : 'TRIPLE GEMS! Epic pack!'; prize.packs = [rollPack(rng, lvl, 3 as RarityId)]; break;
      case 'dust': prize.label = 'Dust storm!'; prize.dust = dustSplit(150 * (1 + lvl / 10)); break;
      case 'coin': prize.label = 'Coin jackpot!'; prize.coins = spinCost(p) * 10; break;
      case 'spin': prize.label = '5 free spins!'; prize.freeSpins = 5; break;
      case 'skull': prize.label = 'Cursed! Have some spooky dust.'; prize.dust = dustSplit(100); break;
    }
  } else if (n === 2) {
    switch (top) {
      case 'pack': prize.label = 'A pack!'; prize.packs = [rollPack(rng, lvl)]; break;
      case 'gem': prize.label = 'Shiny! A pack and some dust.'; prize.packs = [rollPack(rng, lvl)]; prize.dust = dustSplit(45); break;
      case 'dust': prize.label = 'A little dust.'; prize.dust = dustSplit(30); break;
      case 'coin': prize.label = 'Coins back, plus some.'; prize.coins = spinCost(p) * 2; break;
      case 'spin': prize.label = 'A free spin!'; prize.freeSpins = 1; break;
      case 'skull': prize.label = 'Two skulls. Spooky, but nothing.'; break;
    }
  } else {
    prize.coins = 10;
  }

  const dust = { ...p.dust };
  for (const [s, v] of Object.entries(prize.dust)) dust[s as SpeciesId] += v ?? 0;
  const gotPity = n === 3 && top === 'gem';
  const state: PlayerState = {
    ...p,
    coins: p.coins - (useFree ? 0 : cost) + prize.coins,
    freeSpins: p.freeSpins - (useFree ? 1 : 0) + prize.freeSpins,
    dust,
    spinsSincePity: gotPity ? 0 : p.spinsSincePity + 1,
    totalSpins: p.totalSpins + 1,
    collection: [...p.collection, ...prize.packs.flat()],
  };
  return { state, reels, prize };
}

// ---------- collection ----------
function removeFromDecks(decks: Deck[], ids: Set<string>): Deck[] {
  return decks.map((d) => ({ ...d, cardIds: d.cardIds.filter((id) => !ids.has(id)) }));
}

export function upgradeCard(p: PlayerState, cardId: string): PlayerState | null {
  const card = p.collection.find((c) => c.id === cardId);
  if (!card || card.type !== 'mob' || card.level >= MAX_CARD_LEVEL) return null;
  const species = creatureOf(card).species;
  const cost = upgradeCost(card);
  if (p.dust[species] < cost) return null;
  const up: MobCard = { ...card, level: card.level + 1, dustSpent: card.dustSpent + cost };
  return {
    ...p,
    dust: { ...p.dust, [species]: p.dust[species] - cost },
    collection: p.collection.map((c) => (c.id === cardId ? up : c)),
  };
}

export function recycleCards(p: PlayerState, ids: string[]): { state: PlayerState; dust: Partial<Record<SpeciesId, number>>; coins: number } {
  const set = new Set(ids);
  const dust = { ...p.dust };
  const gained: Partial<Record<SpeciesId, number>> = {};
  let coins = 0;
  for (const c of p.collection) {
    if (!set.has(c.id)) continue;
    const v = recycleValue(c);
    if (c.type === 'mob') {
      const s = creatureOf(c).species;
      dust[s] += v;
      gained[s] = (gained[s] ?? 0) + v;
    } else coins += v;
  }
  return {
    state: { ...p, dust, coins: p.coins + coins, collection: p.collection.filter((c) => !set.has(c.id)), decks: removeFromDecks(p.decks, set) },
    dust: gained,
    coins,
  };
}

export function mergeCards(p: PlayerState, ids: string[], rng: Rng): { state: PlayerState; card: MobCard; keep: number; levelsGained: number } | null {
  const cards = ids.map((id) => p.collection.find((c) => c.id === id)).filter((c): c is MobCard => !!c && c.type === 'mob');
  if (cards.length !== 5 || cards.some((c) => c.rarity !== cards[0].rarity) || cards[0].rarity >= 5) return null;
  const res = mergeMobs(cards, rng, p.level);
  const set = new Set(ids);
  const base: PlayerState = {
    ...p,
    collection: [...p.collection.filter((c) => !set.has(c.id)), res.card],
    decks: removeFromDecks(p.decks, set),
    stats: { ...p.stats, merges: p.stats.merges + 1 },
  };
  const xp = addXp(base, 25);
  return { state: xp.state, card: res.card, keep: res.keep, levelsGained: xp.levelsGained };
}

// ---------- decks ----------
export function activeDeck(p: PlayerState): Deck {
  return p.decks.find((d) => d.id === p.activeDeck) ?? p.decks[0];
}
export function deckCards(p: PlayerState, deck: Deck): Card[] {
  const byId = new Map(p.collection.map((c) => [c.id, c]));
  return deck.cardIds.map((id) => byId.get(id)).filter((c): c is Card => !!c);
}
export function saveDeck(p: PlayerState, deck: Deck): PlayerState {
  const exists = p.decks.some((d) => d.id === deck.id);
  return { ...p, decks: exists ? p.decks.map((d) => (d.id === deck.id ? deck : d)) : [...p.decks, deck] };
}
export function deleteDeck(p: PlayerState, id: string): PlayerState {
  if (p.decks.length <= 1) return p;
  const decks = p.decks.filter((d) => d.id !== id);
  return { ...p, decks, activeDeck: p.activeDeck === id ? decks[0].id : p.activeDeck };
}
/** Fill a deck to 25 with the strongest cards not already in it, keeping at least 15 Mobs. */
export function autoFill(p: PlayerState, deck: Deck): Deck {
  const ids = new Set(deck.cardIds);
  const score = (c: Card) => c.rarity * 10 + (c.type === 'mob' ? c.level * 2 + 5 : 0);
  const pool = p.collection.filter((c) => !ids.has(c.id)).sort((a, b) => score(b) - score(a));
  const result = deckCards(p, deck);
  let mobs = result.filter((c) => c.type === 'mob').length;
  for (const c of pool) {
    if (result.length >= DECK_SIZE) break;
    const slotsLeft = DECK_SIZE - result.length;
    if (c.type !== 'mob' && MIN_MOBS - mobs >= slotsLeft) continue;
    result.push(c);
    if (c.type === 'mob') mobs++;
  }
  return { ...deck, cardIds: result.map((c) => c.id) };
}

// ---------- battles ----------
export interface BattleReward { coins: number; xp: number; freeSpins: number; packs: Card[][]; note: string[] }

export function battleReward(p: PlayerState, outcome: 'win' | 'loss' | 'draw' | 'retreat', mode: 'practice' | 'story', rng: Rng, storyClear = false): BattleReward {
  const lvl = p.level;
  let coins = 0, xp = 0, freeSpins = 0;
  const packs: Card[][] = [];
  const note: string[] = [];
  if (outcome === 'win') { coins = 150 + lvl * 20; xp = 60; freeSpins = 1; }
  else if (outcome === 'draw') { coins = 80 + lvl * 10; xp = 35; }
  else if (outcome === 'loss') { coins = 40 + lvl * 5; xp = 20; }
  else { coins = 20 + lvl * 2; xp = 10; }
  if (mode === 'practice') { coins = Math.round(coins / 2); xp = Math.round(xp / 2); freeSpins = 0; }
  if (mode === 'story' && outcome === 'win') xp += 20;
  if (storyClear) { packs.push(rollPack(rng, lvl, 3 as RarityId)); xp += 150; note.push('Chapter cleared! Epic pack unlocked.'); }
  return { coins, xp, freeSpins, packs, note };
}

export function applyBattle(p: PlayerState, r: BattleReward, won: boolean, advanceStory: boolean): XpResult {
  let story = p.storyProgress;
  if (advanceStory) {
    story = story.battle >= 5 ? { chapter: Math.min(CHAPTERS.length, story.chapter + 1), battle: 0 } : { ...story, battle: story.battle + 1 };
  }
  const base: PlayerState = {
    ...p,
    coins: p.coins + r.coins,
    freeSpins: p.freeSpins + r.freeSpins,
    collection: [...p.collection, ...r.packs.flat()],
    storyProgress: story,
    stats: { ...p.stats, wins: p.stats.wins + (won ? 1 : 0), losses: p.stats.losses + (won ? 0 : 1) },
  };
  return addXp(base, r.xp);
}

// ---------- save / load ----------
export function load(rng: Rng): PlayerState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as PlayerState;
      if (p.version === 1) {
        const collection = p.collection.map((c) => (c.type === 'mob' && RENAMED_CREATURES[c.creature] ? { ...c, creature: RENAMED_CREATURES[c.creature] } : c));
        return { ...newPlayer(rng), ...p, collection, dust: { ...emptyDust(), ...p.dust } };
      }
    }
  } catch {
    // corrupt save: start fresh
  }
  return newPlayer(rng);
}
export function save(p: PlayerState) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(p));
  } catch {
    // storage full or blocked
  }
}
