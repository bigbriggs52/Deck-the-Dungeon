// The player's save: economy, collection, decks, progression. All functions return a new state.
import { CHAPTERS, FightRule, MANAGERS, PACK_PRICE, RENAMED_CREATURES, SPARKS_PER_FIGHT, SPELLS, SPECIES, SpeciesId, SPECIES_LIST, TAP_UPGRADE, RarityId } from './data';
import {
  Card, MAX_CARD_LEVEL, MAX_PLAYER_LEVEL, MobCard, cardCost, cardSpecies, creatureOf, mergeMobs, mobStats, rarityPoints,
  recycleValue, rollMob, totalCost, rollPack, upgradeCost,
} from './cards';
import { DECK_SIZE, DeckList, SUGGESTED_LANDS, deckProblems, fightProblems, landCount } from './match';
import { Rng, newId } from './rng';
import { buildBotDeck } from './bot';

export const SAVE_KEY = 'deck-the-dungeon-save-v2';
export const OFFLINE_CAP_MS = 8 * 60 * 60 * 1000;
export const START_SPARKS = 25;

export interface Deck { id: string; name: string; cardIds: string[]; lands: Partial<Record<SpeciesId, number>> }

export interface PlayerState {
  version: 2;
  landFix12?: boolean; // older decks were moved up to 12 lands
  name: string;
  coins: number; // earned in story mode, buys packs
  hype: number; // earned by the tapper, buys tapper level-ups
  sparks: number; // story energy, earned from tapper level-ups
  dust: number; // from recycling, upgrades cards
  tapLevel: number;
  managers: Record<string, number>;
  lastSeen: number;
  level: number;
  xp: number;
  collection: Card[];
  decks: Deck[];
  activeDeck: string;
  storyBeaten: string[]; // "chapter-fight" keys
  storyLosses?: Record<string, number>; // losses per fight, to offer the loaner deck after a couple
  stats: { wins: number; losses: number; taps: number; merges: number; packs: number };
  tutorial: number;
  sparkDay?: string; // local day of the last daily Sparks
  upgradeSparksToday?: number; // Sparks from level-ups today (capped)
  sparkTick?: number; // last time the Spark trickle paid out
}

export const TUTORIAL_DONE = 999;

export function fightKey(chapter: number, fight: number) { return `${chapter}-${fight}`; }

function spellCard(template: string): Card {
  return { id: newId(), type: 'spell', template, rarity: 0 };
}

export function newPlayer(rng: Rng, now = Date.now()): PlayerState {
  const goblins = Array.from({ length: 14 }, () => rollMob(rng, 1, { species: 'goblin', maxRarity: 1 as RarityId }));
  const humans = Array.from({ length: 14 }, () => rollMob(rng, 1, { species: 'human', maxRarity: 1 as RarityId }));
  const spells = [spellCard('banana-peel'), spellCard('touch-grass'), spellCard('suspicious-burrito')];
  const rock: Card = { id: newId(), type: 'gadget', template: 'pet-rock', rarity: 0 };
  const collection: Card[] = [...goblins, ...humans, ...spells, rock];
  const deckCards = [...goblins.slice(0, 9), ...humans.slice(0, 7), spells[0], spells[1]];
  const deck: Deck = { id: newId('d'), name: 'Starter Deck', cardIds: deckCards.map((c) => c.id), lands: { goblin: 6, human: 6 } };
  return {
    version: 2, name: 'Contestant', coins: 0, hype: 0, sparks: START_SPARKS, dust: 0, tapLevel: 0, managers: {},
    lastSeen: now, level: 1, xp: 0, collection, decks: [deck], activeDeck: deck.id, storyBeaten: [],
    stats: { wins: 0, losses: 0, taps: 0, merges: 0, packs: 0 }, tutorial: 0, sparkDay: dayKey(now), upgradeSparksToday: 0, sparkTick: now,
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
  while (level < MAX_PLAYER_LEVEL && xp >= xpToNext(level)) { xp -= xpToNext(level); level++; gained++; }
  if (level >= MAX_PLAYER_LEVEL) xp = Math.min(xp, xpToNext(level));
  return { state: { ...p, level, xp }, levelsGained: gained };
}

// ---------- Sparks pacing ----------
// Sparks come from three places so a player gets roughly 10-15 fights a day, every day:
// a daily gift, a slow trickle over time, and level-ups (capped per day).
export const DAILY_SPARKS = 20;
export const UPGRADE_SPARKS_PER_DAY = 25;
export const TRICKLE_MS = 45 * 60 * 1000;
export const TRICKLE_CAP = 10; // most trickle Sparks paid out at once (about 7.5 hours)

export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** How many Sparks a level-up would give right now, after today's cap. */
export function upgradeSparks(p: PlayerState, want: number, now = Date.now()): number {
  const today = p.sparkDay === dayKey(now) ? p.upgradeSparksToday ?? 0 : 0;
  return Math.max(0, Math.min(want, UPGRADE_SPARKS_PER_DAY - today));
}

function grantUpgradeSparks(p: PlayerState, want: number, now: number): { p: PlayerState; got: number } {
  const got = upgradeSparks(p, want, now);
  const same = p.sparkDay === dayKey(now);
  return { p: { ...p, sparks: p.sparks + got, upgradeSparksToday: (same ? p.upgradeSparksToday ?? 0 : 0) + got }, got };
}

/** Daily gift and time trickle. Safe to call often. */
export function collectSparks(p: PlayerState, now: number): { state: PlayerState; daily: number; trickle: number } {
  const key = dayKey(now);
  const daily = p.sparkDay !== key ? DAILY_SPARKS : 0;
  const tick = p.sparkTick ?? now;
  const n = Math.max(0, Math.floor((now - tick) / TRICKLE_MS));
  const trickle = Math.min(TRICKLE_CAP, n);
  const sparkTick = n > TRICKLE_CAP ? now : tick + n * TRICKLE_MS;
  if (!daily && !trickle && p.sparkTick !== undefined) return { state: p, daily, trickle };
  return {
    state: { ...p, sparks: p.sparks + daily + trickle, sparkDay: key, upgradeSparksToday: daily ? 0 : p.upgradeSparksToday, sparkTick },
    daily, trickle,
  };
}

// ---------- tapper: Hype in, Sparks out ----------
export function hypePerTap(p: PlayerState): number { return 1 + p.tapLevel; }
export function tapUpgradeCost(p: PlayerState): number { return Math.round(TAP_UPGRADE.baseCost * Math.pow(TAP_UPGRADE.growth, p.tapLevel)); }
export function managerCost(p: PlayerState, id: string): number {
  const m = MANAGERS.find((x) => x.id === id)!;
  return Math.round(m.baseCost * Math.pow(1.15, p.managers[id] ?? 0));
}
export function idleRate(p: PlayerState): number {
  return MANAGERS.reduce((s, m) => s + m.rate * (p.managers[m.id] ?? 0), 0);
}
export function tap(p: PlayerState): PlayerState {
  return { ...p, hype: p.hype + hypePerTap(p), stats: { ...p.stats, taps: p.stats.taps + 1 } };
}
export function buyTapUpgrade(p: PlayerState, now = Date.now()): (XpResult & { sparks: number }) | null {
  const cost = tapUpgradeCost(p);
  if (p.hype < cost) return null;
  const g = grantUpgradeSparks({ ...p, hype: p.hype - cost, tapLevel: p.tapLevel + 1 }, TAP_UPGRADE.sparks, now);
  return { ...addXp(g.p, 2), sparks: g.got };
}
export function buyManager(p: PlayerState, id: string, now = Date.now()): (XpResult & { sparks: number }) | null {
  const cost = managerCost(p, id);
  if (p.hype < cost) return null;
  const m = MANAGERS.find((x) => x.id === id)!;
  const g = grantUpgradeSparks({ ...p, hype: p.hype - cost, managers: { ...p.managers, [id]: (p.managers[id] ?? 0) + 1 } }, m.sparks, now);
  return { ...addXp(g.p, m.xp), sparks: g.got };
}
/** Idle Hype since lastSeen, capped at 8 hours, so you have to check in now and then. */
export function collectIdle(p: PlayerState, now: number): { state: PlayerState; earned: number; ms: number } {
  const ms = Math.max(0, Math.min(OFFLINE_CAP_MS, now - p.lastSeen));
  const earned = (idleRate(p) * ms) / 1000;
  return { state: { ...p, hype: p.hype + earned, lastSeen: now }, earned, ms };
}

// ---------- packs ----------
export function buyPack(p: PlayerState, rng: Rng): { state: PlayerState; cards: Card[] } | null {
  if (p.coins < PACK_PRICE) return null;
  const cards = rollPack(rng, p.level);
  return { state: { ...p, coins: p.coins - PACK_PRICE, collection: [...p.collection, ...cards], stats: { ...p.stats, packs: p.stats.packs + 1 } }, cards };
}

// ---------- collection ----------
function removeFromDecks(decks: Deck[], ids: Set<string>): Deck[] {
  return decks.map((d) => ({ ...d, cardIds: d.cardIds.filter((id) => !ids.has(id)) }));
}

export function upgradeCard(p: PlayerState, cardId: string): PlayerState | null {
  const card = p.collection.find((c) => c.id === cardId);
  if (!card || card.type !== 'mob' || card.level >= MAX_CARD_LEVEL) return null;
  const cost = upgradeCost(card);
  if (p.dust < cost) return null;
  const up: MobCard = { ...card, level: card.level + 1, dustSpent: card.dustSpent + cost };
  return { ...p, dust: p.dust - cost, collection: p.collection.map((c) => (c.id === cardId ? up : c)) };
}

export function recycleCards(p: PlayerState, ids: string[]): { state: PlayerState; dust: number } {
  const set = new Set(ids);
  const dust = p.collection.filter((c) => set.has(c.id)).reduce((s, c) => s + recycleValue(c), 0);
  return { state: { ...p, dust: p.dust + dust, collection: p.collection.filter((c) => !set.has(c.id)), decks: removeFromDecks(p.decks, set) }, dust };
}

export function mergeCards(p: PlayerState, ids: string[], rng: Rng): { state: PlayerState; card: MobCard; keep: number; levelsGained: number } | null {
  const cards = ids.map((id) => p.collection.find((c) => c.id === id)).filter((c): c is MobCard => !!c && c.type === 'mob');
  if (cards.length !== 5 || cards.some((c) => c.rarity !== cards[0].rarity) || cards[0].rarity >= 5) return null;
  const res = mergeMobs(cards, rng, p.level);
  const set = new Set(ids);
  const base: PlayerState = {
    ...p, collection: [...p.collection.filter((c) => !set.has(c.id)), res.card], decks: removeFromDecks(p.decks, set),
    stats: { ...p.stats, merges: p.stats.merges + 1 },
  };
  const xp = addXp(base, 25);
  return { state: xp.state, card: res.card, keep: res.keep, levelsGained: xp.levelsGained };
}

// ---------- merge safety + auto-merge ----------
/** Own cards a full deck needs (lands are free): 30 minus 12 lands. */
export const CARDS_PER_DECK = DECK_SIZE - SUGGESTED_LANDS;

/** Can the collection make a full-strength deck for this fight (or practice when no rule)? */
export function canFillDeck(p: PlayerState, rule?: FightRule): boolean {
  const d = autoBuild(p, rule);
  if (d.cardIds.length < CARDS_PER_DECK) return false;
  const list = deckList(p, d);
  return !deckProblems(list).length && !(rule && fightProblems(list, rule).length);
}

/** Fights the player still has to beat, plus practice. */
function fightsToProtect(p: PlayerState): { name: string; rule?: FightRule }[] {
  const out: { name: string; rule?: FightRule }[] = [{ name: 'practice and open fights' }];
  CHAPTERS.forEach((ch, ci) => ch.fights.forEach((f, fi) => { if (!p.storyBeaten.includes(fightKey(ci, fi))) out.push({ name: f.name, rule: f }); }));
  return out;
}

/** Collection after merging these cards, with a stand-in for the new card. */
function simulateMerge(p: PlayerState, cards: MobCard[]): PlayerState {
  const set = new Set(cards.map((c) => c.id));
  const species = cards.every((c) => creatureOf(c).species === creatureOf(cards[0]).species);
  const stand: MobCard = { ...cards[0], id: newId('sim'), level: 1, rarity: Math.min(5, cards[0].rarity + 1) as RarityId };
  // A mixed-species merge can land on any species; assume the worst (it helps no species-only fight).
  const collection = [...p.collection.filter((c) => !set.has(c.id)), ...(species ? [stand] : [])];
  return { ...p, collection };
}

/** Would this merge leave the player unable to build a full deck for something they still need? */
export function mergeSafety(p: PlayerState, ids: string[]): { ok: boolean; blocks: string[] } {
  const cards = ids.map((id) => p.collection.find((c) => c.id === id)).filter((c): c is MobCard => !!c && c.type === 'mob');
  if (cards.length !== 5) return { ok: false, blocks: [] };
  const after = simulateMerge(p, cards);
  const blocks = fightsToProtect(p).filter((f) => canFillDeck(p, f.rule) && !canFillDeck(after, f.rule)).map((f) => f.name);
  return { ok: !blocks.length, blocks };
}

export interface MergePlanItem { ids: string[]; rarity: RarityId; species: SpeciesId }
/** Safe merges only: 5 Mobs of the same species and rarity, lowest level first, never one that breaks a deck you still need. */
export function planAutoMerge(p: PlayerState): { plan: MergePlanItem[]; held: { rarity: RarityId; species: SpeciesId; count: number; fight: string }[] } {
  let sim = p;
  const plan: MergePlanItem[] = [];
  const held: { rarity: RarityId; species: SpeciesId; count: number; fight: string }[] = [];
  const active = new Set(activeDeck(p).cardIds);
  for (let guard = 0; guard < 40; guard++) {
    const groups = new Map<string, MobCard[]>();
    sim.collection.forEach((c) => {
      if (c.type !== 'mob' || c.rarity >= 5 || c.id.startsWith('sim')) return;
      const k = `${c.rarity}|${creatureOf(c).species}`;
      groups.set(k, [...(groups.get(k) ?? []), c]);
    });
    let did = false;
    for (const [k, list] of [...groups.entries()].sort((a, b) => Number(a[0].split('|')[0]) - Number(b[0].split('|')[0]))) {
      if (list.length < 5) continue;
      const pick = list.slice().sort((a, b) => a.level - b.level || Number(active.has(a.id)) - Number(active.has(b.id)) || cardScore(a) - cardScore(b)).slice(0, 5);
      const safe = mergeSafety(sim, pick.map((c) => c.id));
      const [r, sp] = k.split('|');
      if (!safe.ok) {
        if (!held.some((h) => h.rarity === Number(r) && h.species === sp)) held.push({ rarity: Number(r) as RarityId, species: sp as SpeciesId, count: list.length, fight: safe.blocks[0] });
        continue;
      }
      plan.push({ ids: pick.map((c) => c.id), rarity: Number(r) as RarityId, species: sp as SpeciesId });
      sim = simulateMerge(sim, pick);
      did = true;
      break;
    }
    if (!did) break;
  }
  // Groups that were safe at first but got held later are fine to report only if nothing was planned for them.
  return { plan, held: held.filter((h) => !plan.some((x) => x.rarity === h.rarity && x.species === h.species)) };
}

/** Top decks back up to 30 after merges took cards out of them. */
export function refillDecks(p: PlayerState): PlayerState {
  const decks = p.decks.map((d) => {
    const cards = deckCards(p, d);
    const need = DECK_SIZE - landCount(d.lands) - cards.length;
    if (need <= 0) return d;
    const have = new Set(d.cardIds);
    const deckSp = new Set(Object.keys(d.lands));
    const extra = p.collection
      .filter((c) => !have.has(c.id) && (!cardSpecies(c) || deckSp.has(cardSpecies(c)!)))
      .sort((a, b) => cardScore(b) - cardScore(a))
      .slice(0, need);
    return { ...d, cardIds: [...d.cardIds.filter((id) => p.collection.some((c) => c.id === id)), ...extra.map((c) => c.id)] };
  });
  return { ...p, decks };
}

export function autoMerge(p: PlayerState, rng: Rng): { state: PlayerState; cards: MobCard[]; levelsGained: number } {
  const { plan } = planAutoMerge(p);
  let state = p;
  const cards: MobCard[] = [];
  let levelsGained = 0;
  for (const item of plan) {
    const res = mergeCards(state, item.ids, rng);
    if (!res) continue;
    state = res.state;
    cards.push(res.card);
    levelsGained += res.levelsGained;
  }
  return { state: refillDecks(state), cards, levelsGained };
}

// ---------- decks ----------
export function activeDeck(p: PlayerState): Deck {
  return p.decks.find((d) => d.id === p.activeDeck) ?? p.decks[0];
}
export function deckCards(p: PlayerState, deck: Deck): Card[] {
  const byId = new Map(p.collection.map((c) => [c.id, c]));
  return deck.cardIds.map((id) => byId.get(id)).filter((c): c is Card => !!c);
}
export function deckList(p: PlayerState, deck: Deck): DeckList {
  return { cards: deckCards(p, deck), lands: deck.lands };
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

function cardScore(c: Card): number {
  if (c.type === 'mob') { const s = mobStats(c); return s.power + s.defense + c.rarity; }
  return 3 + c.rarity;
}

/** Split land slots between species by how many mana symbols the cards need. */
export function suggestLands(cards: Card[], slots: number, allowed?: SpeciesId[]): Partial<Record<SpeciesId, number>> {
  const need = new Map<SpeciesId, number>();
  cards.forEach((c) => { const k = cardCost(c); if (k.species) need.set(k.species, (need.get(k.species) ?? 0) + k.pips); });
  if (!need.size) (allowed ?? ['human']).forEach((s) => need.set(s, 1));
  const total = [...need.values()].reduce((a, b) => a + b, 0);
  const entries = [...need.entries()].sort((a, b) => b[1] - a[1]);
  const lands: Partial<Record<SpeciesId, number>> = {};
  let given = 0;
  entries.forEach(([s, n], i) => {
    const share = i === entries.length - 1 ? slots - given : Math.max(1, Math.round((slots * n) / total));
    lands[s] = Math.max(0, share);
    given += lands[s]!;
  });
  return lands;
}

/** Build the best legal deck for a fight from the collection (or for practice when no rule is given). */
export function autoBuild(p: PlayerState, rule?: FightRule, base?: Deck): Deck {
  const budget = rule?.budget ?? 999;
  let pool = p.collection.filter((c) => {
    const s = cardSpecies(c);
    if (rule?.species && s && !rule.species.includes(s)) return false;
    if (rule?.maxRarity !== undefined && c.rarity > rule.maxRarity) return false;
    return true;
  });
  // Stick to the strongest 1-2 species so the lands match the cards. Decks spread over 5-6 species
  // kept drawing the wrong lands (playtest: about 25 points of win rate lost). Only widen when the
  // best two species can't fill a deck on their own.
  const target = DECK_SIZE - SUGGESTED_LANDS;
  const strength = new Map<SpeciesId, number>();
  const counts = new Map<SpeciesId, number>();
  pool.forEach((c) => {
    const s = cardSpecies(c);
    if (!s) return;
    counts.set(s, (counts.get(s) ?? 0) + 1);
    strength.set(s, (strength.get(s) ?? 0) + cardScore(c));
  });
  // Rank by the strength of the best cards a deck would actually use.
  const rank = [...strength.keys()].map((s) => {
    const top = pool.filter((c) => cardSpecies(c) === s).map(cardScore).sort((a, b) => b - a).slice(0, target);
    return { s, v: top.reduce((a, b) => a + b, 0) };
  }).sort((a, b) => b.v - a.v).map((x) => x.s);
  const maxSp = Math.min(rule?.maxSpecies ?? 2, 2);
  const nonMobs = pool.filter((c) => !cardSpecies(c)).length;
  let k = Math.min(maxSp, rank.length);
  const fits = (n: number) => rank.slice(0, n).reduce((a, s) => a + (counts.get(s) ?? 0), 0) + Math.min(4, nonMobs) >= target;
  while (k < rank.length && !fits(k) && (rule?.maxSpecies === undefined || k < rule.maxSpecies)) k++;
  const keep = rank.slice(0, Math.max(1, k));
  if (rank.length) pool = pool.filter((c) => { const s = cardSpecies(c); return !s || keep.includes(s); });
  // Mostly Mobs, a few others, each picked by strength while leaving room in the budget.
  const sorted = pool.slice().sort((a, b) => cardScore(b) - cardScore(a));
  const chosen: Card[] = [];
  let pts = 0;
  let others = 0;
  for (const c of sorted) {
    if (chosen.length >= target) break;
    if (c.type !== 'mob' && others >= 4) continue;
    const left = target - chosen.length - 1;
    if (pts + rarityPoints(c) + left > budget) continue;
    chosen.push(c);
    pts += rarityPoints(c);
    if (c.type !== 'mob') others++;
  }
  // Make sure there are enough Mobs.
  const lands = suggestLands(chosen, DECK_SIZE - chosen.length, rule?.species);
  const deck: Deck = base ? { ...base } : { id: newId('d'), name: 'New Deck', cardIds: [], lands: {} };
  return { ...deck, cardIds: chosen.map((c) => c.id), lands };
}

export function deckSize(p: PlayerState, d: Deck): number {
  return deckCards(p, d).length + landCount(d.lands);
}

// ---------- battles ----------
export const SPECIES_GIFT = 6;

/** Card level the story bot's Mobs have at this foe level (see buildBotDeck). */
export function foeCardLevel(foeLevel: number): number {
  return Math.min(10, 1 + Math.floor((foeLevel - 1) / 3));
}

/** Loaner cards are 3 levels above the bot's (one stat step: +1 at levels 4, 7 and 10), so they can actually win. */
export const LOANER_BONUS = 3;
export const LOANER_BOSS_BONUS = 3;

/**
 * A borrowed deck: offered for fights you can't build a full deck for yet (like a species you don't own),
 * and always offered for bosses. Its cards are leveled to match the bot's.
 */
export function rentalDeck(rng: Rng, rule: FightRule): DeckList {
  const species = rule.species ?? loanerSpecies(rule);
  const d = buildBotDeck(rng, rule.foeLevel, { species, budget: rule.budget, maxRarity: rule.maxRarity });
  const want = foeCardLevel(rule.foeLevel) + (rule.boss ? LOANER_BOSS_BONUS : LOANER_BONUS);
  const level = Math.min(10, want);
  // Past the level cap, the loaner's edge comes from rarity instead (up to two steps).
  const maxR = (rule.maxRarity ?? 5) as RarityId;
  d.cards.forEach((c) => {
    if (c.type !== 'mob') return;
    c.level = level;
    if (want > 10) c.rarity = Math.min(maxR, c.rarity + Math.min(2, want - 10)) as RarityId;
  });
  return d;
}

/** Two species that do well against this fight's opponent (from bot-vs-bot playtests). */
function loanerSpecies(rule: FightRule): SpeciesId[] {
  const pairs: Record<SpeciesId, SpeciesId[]> = {
    goblin: ['goblin', 'alien'], human: ['goblin', 'alien'], undead: ['goblin', 'construct'], critter: ['goblin', 'alien'],
    wizard: ['goblin', 'undead'], alien: ['goblin'], construct: ['wizard', 'goblin'],
  };
  return pairs[rule.foe[0]] ?? ['human', 'goblin'];
}

export interface BattleReward { coins: number; xp: number; dust: number; packs: Card[][]; note: string[] }

export function canAffordFight(p: PlayerState): boolean { return p.sparks >= SPARKS_PER_FIGHT; }
export function payFight(p: PlayerState): PlayerState { return { ...p, sparks: p.sparks - SPARKS_PER_FIGHT }; }

export function battleReward(p: PlayerState, won: boolean, mode: 'practice' | 'story', rng: Rng, chapter = 0, fight = 0, rematch = false): BattleReward {
  const note: string[] = [];
  const packs: Card[][] = [];
  if (mode === 'practice') return { coins: 0, xp: won ? 15 : 5, dust: 0, packs, note: ['Practice gives a little XP, but no coins.'] };
  if (!won) return { coins: 15, xp: 15, dust: 5, packs, note };
  let coins = 50 + chapter * 15;
  let xp = 40 + chapter * 10;
  // Dust from every win, so your cards can level up alongside the bot's.
  let dust = 30 + chapter * 20;
  const first = !rematch && !p.storyBeaten.includes(fightKey(chapter, fight));
  if (first) { coins += 100; xp += 40; dust += 50; note.push('First clear bonus: +100 coins and +50 Dust.'); }
  if (rematch) { coins += 100; dust += 60; xp += 30; note.push('Rematch bonus: +100 coins and +60 Dust.'); }
  const rule = CHAPTERS[chapter]?.fights[fight];
  if (first && rule?.species) {
    // Species-only fights hand out a starter set of that species, so you can build your own deck for it later.
    const gift: Card[] = [];
    rule.species.forEach((s) => { for (let i = 0; i < SPECIES_GIFT; i++) gift.push(rollMob(rng, 1, { species: s, maxRarity: 0 as RarityId })); });
    packs.push(gift);
    note.push(`You keep ${SPECIES_GIFT} ${rule.species.map((s) => SPECIES[s].name).join(' and ')} cards from this fight.`);
  }
  if (first && fight === CHAPTERS[chapter].fights.length - 1) {
    packs.push(rollPack(rng, p.level + 10));
    note.push('Boss beaten! Free pack added to your collection.');
  }
  return { coins, xp, dust, packs, note };
}

export function applyBattle(p: PlayerState, r: BattleReward, won: boolean, mode: 'practice' | 'story', chapter = 0, fight = 0): XpResult {
  const key = fightKey(chapter, fight);
  const beaten = mode === 'story' && won && !p.storyBeaten.includes(key) ? [...p.storyBeaten, key] : p.storyBeaten;
  const base: PlayerState = {
    ...p, coins: p.coins + r.coins, dust: p.dust + (r.dust ?? 0), collection: [...p.collection, ...r.packs.flat()], storyBeaten: beaten,
    storyLosses: mode === 'story' && !won ? { ...(p.storyLosses ?? {}), [key]: (p.storyLosses?.[key] ?? 0) + 1 } : p.storyLosses,
    stats: { ...p.stats, wins: p.stats.wins + (won ? 1 : 0), losses: p.stats.losses + (won ? 0 : 1) },
  };
  return addXp(base, r.xp);
}

/** Losses on a fight before its loaner deck is offered (bosses always offer one). */
export const LOANER_AFTER_LOSSES = 2;
export function offerLoaner(p: PlayerState, chapter: number, fight: number): boolean {
  const rule = CHAPTERS[chapter].fights[fight];
  return !!rule.boss || (p.storyLosses?.[fightKey(chapter, fight)] ?? 0) >= LOANER_AFTER_LOSSES || !canFillDeck(p, rule);
}

/** A fight is open once the one before it has been beaten. */
export function fightUnlocked(p: PlayerState, chapter: number, fight: number): boolean {
  if (chapter === 0 && fight === 0) return true;
  if (fight === 0) return p.storyBeaten.includes(fightKey(chapter - 1, CHAPTERS[chapter - 1].fights.length - 1));
  return p.storyBeaten.includes(fightKey(chapter, fight - 1));
}

// ---------- save / load ----------
export function load(rng: Rng): PlayerState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = fromSaveObject(JSON.parse(raw), rng);
      if (p) return p;
    }
  } catch {
    // corrupt save: start fresh
  }
  return newPlayer(rng);
}

/** Turn a parsed save (from this device or a save code) into a current PlayerState, or null if it isn't one. */
export function fromSaveObject(raw: unknown, rng: Rng): PlayerState | null {
  const p = raw as PlayerState;
  {
    {
      if (p && typeof p === 'object' && p.version === 2 && Array.isArray(p.collection) && Array.isArray(p.decks)) {
        const collection = p.collection.map((c) => (c.type === 'mob' && RENAMED_CREATURES[c.creature] ? { ...c, creature: RENAMED_CREATURES[c.creature] } : c));
        const out: PlayerState = { ...newPlayer(rng), ...p, collection };
        if (!out.landFix12) {
          // Decks used to run 10 lands, which caused land droughts. Move older decks up to 12.
          out.decks = out.decks.map((d) => {
            if (landCount(d.lands) >= SUGGESTED_LANDS) return d;
            const cards = deckCards(out, d);
            const keepN = Math.max(0, Math.min(cards.length, DECK_SIZE - SUGGESTED_LANDS));
            const drop = new Set(cards.slice().sort((a, b) => totalCost(b) - totalCost(a)).slice(0, cards.length - keepN).map((c) => c.id));
            const kept = cards.filter((c) => !drop.has(c.id));
            return { ...d, cardIds: kept.map((c) => c.id), lands: suggestLands(kept, DECK_SIZE - kept.length) };
          });
          out.landFix12 = true;
        }
        return out;
      }
    }
  }
  return null;
}
export const SAVE_STORAGE_KEY = SAVE_KEY;
let wiped = false;
/** Erase the save for good. Later save() calls are ignored, so a save on page hide or reload can't write the old data back. */
export function wipeSave() {
  wiped = true;
  try { localStorage.removeItem(SAVE_KEY); } catch { /* storage blocked */ }
}
export function save(p: PlayerState) {
  if (wiped) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(p)); } catch { /* storage full or blocked */ }
}

export { SPECIES_LIST, SPELLS, creatureOf };
