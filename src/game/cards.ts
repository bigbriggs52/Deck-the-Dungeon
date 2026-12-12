// Card generation: every card is 5 rolls of 1-99. The rolls pick its parts and set its rarity.
import {
  ABILITIES, AbilityId, CONSUMABLES, CONSUMABLE_BY_ID, CREATURES, CREATURE_BY_ID, ConsumableTemplate, Creature,
  QUIRKS, QuirkId, RARITIES, RarityId, SPECIES, SPECIES_LIST, SpeciesId, TITLES, consumableText,
} from './data';
import { Rng, defaultRng, newId, randInt } from './rng';

export const MAX_CARD_LEVEL = 10;
export const MAX_PLAYER_LEVEL = 50;

export interface MobCard {
  id: string;
  type: 'mob';
  creature: string;
  rolls: number[]; // 5 rolls, 1-99
  rarity: RarityId;
  level: number;
  dustSpent: number;
  ability: AbilityId;
  quirk: QuirkId;
  title: string;
  history?: string[];
}

export interface ConsumableCard {
  id: string;
  type: 'consumable';
  template: string;
  rarity: RarityId;
}

export type Card = MobCard | ConsumableCard;

/** Hot zone starts at 90+ and widens to 80+ at max player level. */
export function hotZone(playerLevel: number): number {
  const lvl = Math.max(1, Math.min(MAX_PLAYER_LEVEL, playerLevel));
  return 90 - Math.floor((10 * (lvl - 1)) / (MAX_PLAYER_LEVEL - 1));
}

export function rarityFromRolls(rolls: number[], playerLevel: number): RarityId {
  const hz = hotZone(playerLevel);
  return Math.min(5, rolls.filter((r) => r >= hz).length) as RarityId;
}

function roll(rng: Rng) {
  return randInt(rng, 1, 99);
}

/** Make rolls that land exactly on a target rarity (used for merges and guaranteed pulls). */
export function rollsForRarity(rng: Rng, rarity: RarityId, playerLevel: number): number[] {
  const hz = hotZone(playerLevel);
  const slots = [0, 1, 2, 3, 4].sort(() => rng() - 0.5).slice(0, rarity);
  return [0, 1, 2, 3, 4].map((i) => (slots.includes(i) ? randInt(rng, hz, 99) : randInt(rng, 1, hz - 1)));
}

export function mobFromRolls(rolls: number[], playerLevel: number, forcedSpecies?: SpeciesId): MobCard {
  const species = forcedSpecies ?? SPECIES_LIST[Math.floor(((rolls[0] - 1) / 99) * SPECIES_LIST.length)];
  const pool = CREATURES.filter((c) => c.species === species);
  const creature = pool[Math.floor(((rolls[1] - 1) / 99) * pool.length)];
  const rarity = rarityFromRolls(rolls, playerLevel);
  // Title: rarer cards reach further into the fancy end of the list.
  const tierSpan = Math.floor(TITLES.length / 6);
  const titleIdx = Math.min(TITLES.length - 1, rarity * tierSpan + Math.floor(((rolls[2] - 1) / 99) * (tierSpan + 4)));
  const abilityPool = SPECIES[species].abilities;
  const ability = abilityPool[Math.floor(((rolls[3] - 1) / 99) * abilityPool.length)];
  const quirk = QUIRKS[Math.floor(((rolls[4] - 1) / 99) * QUIRKS.length)].id;
  return {
    id: newId(), type: 'mob', creature: creature.id, rolls, rarity, level: 1, dustSpent: 0,
    ability, quirk, title: TITLES[titleIdx],
  };
}

export function rollMob(rng: Rng = defaultRng, playerLevel = 1, opts: { minRarity?: RarityId; species?: SpeciesId } = {}): MobCard {
  let rolls = [roll(rng), roll(rng), roll(rng), roll(rng), roll(rng)];
  if (opts.minRarity !== undefined && rarityFromRolls(rolls, playerLevel) < opts.minRarity) {
    rolls = rollsForRarity(rng, opts.minRarity, playerLevel);
  }
  return mobFromRolls(rolls, playerLevel, opts.species);
}

export function rollConsumable(rng: Rng = defaultRng, playerLevel = 1, minRarity: RarityId = 0): ConsumableCard {
  const t = CONSUMABLES[Math.floor(rng() * CONSUMABLES.length)];
  const rolls = [roll(rng), roll(rng), roll(rng), roll(rng), roll(rng)];
  const rarity = Math.max(minRarity, rarityFromRolls(rolls, playerLevel)) as RarityId;
  return { id: newId(), type: 'consumable', template: t.id, rarity };
}

/** 75% Mobs, 25% consumables. */
export function rollCard(rng: Rng = defaultRng, playerLevel = 1, minRarity: RarityId = 0): Card {
  return rng() < 0.75 ? rollMob(rng, playerLevel, { minRarity }) : rollConsumable(rng, playerLevel, minRarity);
}

export function rollPack(rng: Rng = defaultRng, playerLevel = 1, guarantee: RarityId = 2): Card[] {
  const cards = Array.from({ length: 5 }, () => rollCard(rng, playerLevel));
  if (!cards.some((c) => c.rarity >= guarantee)) {
    cards[4] = rng() < 0.8 ? rollMob(rng, playerLevel, { minRarity: guarantee }) : rollConsumable(rng, playerLevel, guarantee);
  }
  return cards.sort((a, b) => a.rarity - b.rarity); // rarest last for the reveal
}

// ---- Stats ----
export function creatureOf(card: MobCard): Creature {
  return CREATURE_BY_ID[card.creature];
}
export function templateOf(card: ConsumableCard): ConsumableTemplate {
  return CONSUMABLE_BY_ID[card.template];
}

/** Ability strength: grows with rarity, plus 1 at level 5 and level 10. */
export function abilityMagnitude(card: MobCard): number {
  return 1 + Math.floor(card.rarity / 2) + (card.level >= 5 ? 1 : 0) + (card.level >= 10 ? 1 : 0);
}

export function mobBasePower(card: MobCard): number {
  const c = creatureOf(card);
  const tax = ABILITIES[card.ability].tax;
  const p = c.power - tax + card.rarity + Math.floor(card.level / 2) + (card.quirk === 'tough' ? 1 : 0);
  return Math.max(0, p);
}

export function cardCost(card: Card): number {
  return card.type === 'mob' ? creatureOf(card).cost : templateOf(card).cost;
}

export function consumableMagnitude(card: ConsumableCard): number {
  const t = templateOf(card);
  return t.base + Math.floor(card.rarity / 2);
}

export function cardName(card: Card): string {
  return card.type === 'mob' ? creatureOf(card).name : templateOf(card).name;
}

export function cardEmoji(card: Card): string {
  return card.type === 'mob' ? creatureOf(card).emoji : templateOf(card).emoji;
}

export function cardSpecies(card: Card): SpeciesId | null {
  return card.type === 'mob' ? creatureOf(card).species : null;
}

export function cardText(card: Card): string {
  if (card.type === 'consumable') return consumableText(templateOf(card), consumableMagnitude(card));
  const parts = [ABILITIES[card.ability].text(abilityMagnitude(card))];
  const q = QUIRKS.find((x) => x.id === card.quirk);
  if (q && q.text) parts.push(q.text);
  return parts.join(' ');
}

export function cardFlavor(card: Card): string {
  return card.type === 'mob' ? creatureOf(card).flavor : templateOf(card).flavor;
}

export function artKey(card: Card): string | null {
  return card.type === 'mob' ? card.creature : card.template;
}

// ---- Upgrades, recycling, merging ----
export function upgradeCost(card: MobCard): number {
  if (card.level >= MAX_CARD_LEVEL) return Infinity;
  return Math.round(10 * Math.pow(card.level, 1.6) * (1 + card.rarity * 0.5));
}

/** Dust for recycling a Mob, or Coins for a consumable. */
export function recycleValue(card: Card): number {
  const base = RARITIES[card.rarity].dust;
  if (card.type === 'consumable') return base * 4; // coins
  return base + Math.floor(card.dustSpent * 0.5);
}

/** Keep roll: 20% + up to 40%, tilted toward the top at higher player levels. */
export function mergeKeepRoll(rng: Rng, playerLevel: number): number {
  const exponent = 1.5 - Math.min(MAX_PLAYER_LEVEL, playerLevel) / MAX_PLAYER_LEVEL;
  return 0.2 + 0.4 * Math.pow(rng(), exponent);
}

export interface MergeResult { card: MobCard; keep: number; keptLevels: number }

export function mergeMobs(cards: MobCard[], rng: Rng, playerLevel: number): MergeResult {
  if (cards.length !== 5) throw new Error('Merging needs exactly 5 cards');
  const rarity = cards[0].rarity;
  if (cards.some((c) => c.rarity !== rarity)) throw new Error('All 5 cards must share a rarity');
  if (rarity >= 5) throw new Error('Mythic cards cannot be merged higher');
  const species = cards.map((c) => creatureOf(c).species);
  const sameSpecies = species.every((s) => s === species[0]) ? species[0] : undefined;
  const target = (rarity + 1) as RarityId;
  const card = mobFromRolls(rollsForRarity(rng, target, playerLevel), playerLevel, sameSpecies);
  const keep = mergeKeepRoll(rng, playerLevel);
  const keptLevels = Math.round(cards.reduce((s, c) => s + (c.level - 1), 0) * keep);
  card.level = Math.min(MAX_CARD_LEVEL, 1 + keptLevels);
  // Rarity is a property of the rolls; force it in case the hot zone moved.
  card.rarity = target;
  return { card, keep, keptLevels };
}

export function isMob(c: Card): c is MobCard {
  return c.type === 'mob';
}
