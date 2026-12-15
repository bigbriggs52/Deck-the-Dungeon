// Card generation: every card is 5 rolls of 1-99. The rolls pick its parts and set its rarity.
import {
  CREATURES, CREATURE_BY_ID, Creature, GADGETS, GADGET_BY_ID, GadgetTemplate, QUIRKS, QuirkId, RARITIES, RarityId,
  SPECIALS, SPECIES, SPECIES_LIST, SPELLS, SPELL_BY_ID, SpecialId, SpeciesId, SpellTemplate, TITLES, spellText,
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
  special: SpecialId;
  quirk: QuirkId;
  title: string;
}
export interface SpellCard { id: string; type: 'spell'; template: string; rarity: RarityId }
export interface GadgetCard { id: string; type: 'gadget'; template: string; rarity: RarityId }
/** Lands are free and unlimited, so they never sit in the collection. They only exist inside a match. */
export interface LandCard { id: string; type: 'land'; species: SpeciesId; rarity: 0 }

export type Card = MobCard | SpellCard | GadgetCard;
export type PlayCard = Card | LandCard;

export interface ManaCost { generic: number; species: SpeciesId | null; pips: number }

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

/** Make rolls that land exactly on a target rarity (used for merges). */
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
  const tierSpan = Math.floor(TITLES.length / 6);
  const titleIdx = Math.min(TITLES.length - 1, rarity * tierSpan + Math.floor(((rolls[2] - 1) / 99) * (tierSpan + 4)));
  const pool2 = SPECIES[species].specials;
  const special = pool2[Math.floor(((rolls[3] - 1) / 99) * pool2.length)];
  const quirk = QUIRKS[Math.floor(((rolls[4] - 1) / 99) * QUIRKS.length)].id;
  return { id: newId(), type: 'mob', creature: creature.id, rolls, rarity, level: 1, dustSpent: 0, special, quirk, title: TITLES[titleIdx] };
}

export function rollMob(rng: Rng = defaultRng, playerLevel = 1, opts: { minRarity?: RarityId; maxRarity?: RarityId; species?: SpeciesId } = {}): MobCard {
  let rolls = [roll(rng), roll(rng), roll(rng), roll(rng), roll(rng)];
  const r = rarityFromRolls(rolls, playerLevel);
  if (opts.minRarity !== undefined && r < opts.minRarity) rolls = rollsForRarity(rng, opts.minRarity, playerLevel);
  if (opts.maxRarity !== undefined && r > opts.maxRarity) rolls = rollsForRarity(rng, opts.maxRarity, playerLevel);
  return mobFromRolls(rolls, playerLevel, opts.species);
}

function rollRarity(rng: Rng, playerLevel: number): RarityId {
  return rarityFromRolls([roll(rng), roll(rng), roll(rng), roll(rng), roll(rng)], playerLevel);
}

export function rollSpell(rng: Rng = defaultRng, playerLevel = 1): SpellCard {
  return { id: newId(), type: 'spell', template: SPELLS[Math.floor(rng() * SPELLS.length)].id, rarity: rollRarity(rng, playerLevel) };
}
export function rollGadget(rng: Rng = defaultRng, playerLevel = 1): GadgetCard {
  return { id: newId(), type: 'gadget', template: GADGETS[Math.floor(rng() * GADGETS.length)].id, rarity: rollRarity(rng, playerLevel) };
}

/** 72% Mobs, 20% spells, 8% gadgets. */
export function rollCard(rng: Rng = defaultRng, playerLevel = 1): Card {
  const r = rng();
  return r < 0.72 ? rollMob(rng, playerLevel) : r < 0.92 ? rollSpell(rng, playerLevel) : rollGadget(rng, playerLevel);
}

/** A pack is 5 cards with no guaranteed rarity: good pulls are earned by luck and level. */
export function rollPack(rng: Rng = defaultRng, playerLevel = 1): Card[] {
  return Array.from({ length: 5 }, () => rollCard(rng, playerLevel)).sort((a, b) => a.rarity - b.rarity);
}

// ---- Lookups ----
export function creatureOf(card: MobCard): Creature { return CREATURE_BY_ID[card.creature]; }
export function spellOf(card: SpellCard): SpellTemplate { return SPELL_BY_ID[card.template]; }
export function gadgetOf(card: GadgetCard): GadgetTemplate { return GADGET_BY_ID[card.template]; }

/** Special-move strength: grows with rarity, plus 1 at level 5 and level 10. */
export function specialMagnitude(card: MobCard): number {
  return 1 + Math.floor(card.rarity / 2) + (card.level >= 5 ? 1 : 0) + (card.level >= 10 ? 1 : 0);
}

/** Base Power and Defense. Rarity adds or removes stat points; levels add 1 at 4, 7 and 10. */
export function mobStats(card: MobCard): { power: number; defense: number } {
  const c = creatureOf(card);
  const total = c.power + 1 - SPECIALS[card.special].tax + RARITIES[card.rarity].statBonus + Math.floor((card.level - 1) / 3);
  let power = Math.max(0, Math.round(total * SPECIES[c.species].attackShare));
  let defense = Math.max(1, total - power);
  if (card.quirk === 'tough') power++;
  if (card.quirk === 'sturdy') defense++;
  return { power, defense };
}

export function cardCost(card: PlayCard): ManaCost {
  if (card.type === 'land') return { generic: 0, species: null, pips: 0 };
  if (card.type === 'spell') return { generic: spellOf(card).cost, species: null, pips: 0 };
  if (card.type === 'gadget') return { generic: gadgetOf(card).cost, species: null, pips: 0 };
  const c = creatureOf(card);
  const pips = c.cost >= 4 ? 2 : 1;
  let generic = c.cost - pips;
  if (card.quirk === 'thrifty' && generic > 0) generic--;
  return { generic, species: c.species, pips };
}
export function totalCost(card: PlayCard): number {
  const c = cardCost(card);
  return c.generic + c.pips;
}

/** Rarity points this card uses up in a fight's budget. Lands are free. */
export function rarityPoints(card: PlayCard): number {
  return card.type === 'land' ? 0 : RARITIES[card.rarity].points;
}

export function spellMagnitude(card: SpellCard): number {
  return spellOf(card).base + Math.floor((card.rarity + 1) / 2);
}

export function cardName(card: PlayCard): string {
  if (card.type === 'land') return SPECIES[card.species].land.name;
  if (card.type === 'mob') return creatureOf(card).name;
  return card.type === 'spell' ? spellOf(card).name : gadgetOf(card).name;
}
export function cardEmoji(card: PlayCard): string {
  if (card.type === 'land') return SPECIES[card.species].emoji;
  if (card.type === 'mob') return creatureOf(card).emoji;
  return card.type === 'spell' ? spellOf(card).emoji : gadgetOf(card).emoji;
}
export function cardSpecies(card: PlayCard): SpeciesId | null {
  if (card.type === 'land') return card.species;
  return card.type === 'mob' ? creatureOf(card).species : null;
}
export function cardKind(card: PlayCard): string {
  return card.type === 'mob' ? 'Mob' : card.type === 'spell' ? 'Spell' : card.type === 'gadget' ? 'Gadget' : 'Land';
}
export function cardText(card: PlayCard): string {
  if (card.type === 'land') return `Land. Tap for 1 ${SPECIES[card.species].name.replace(/s$/, '')} mana. You can play one land per turn.`;
  if (card.type === 'spell') return spellText(spellOf(card), spellMagnitude(card));
  if (card.type === 'gadget') {
    const g = gadgetOf(card);
    return `Gadget. Tap for ${g.makes} mana of any species.${card.rarity === 0 ? ' Comes out tapped.' : ''}`;
  }
  const sp = SPECIALS[card.special];
  const parts = [`${sp.name}${sp.passive ? '' : ` (${sp.cost} mana)`}: ${sp.text(specialMagnitude(card))}`];
  const q = QUIRKS.find((x) => x.id === card.quirk);
  if (q && q.text) parts.push(q.text);
  return parts.join(' ');
}
export function cardFlavor(card: PlayCard): string {
  if (card.type === 'land') return SPECIES[card.species].land.flavor;
  if (card.type === 'mob') return creatureOf(card).flavor;
  return card.type === 'spell' ? spellOf(card).flavor : gadgetOf(card).flavor;
}
/** Art file name under public/art/. */
export function artKey(card: PlayCard): string {
  if (card.type === 'land') return SPECIES[card.species].land.id;
  return card.type === 'mob' ? card.creature : card.template;
}

// ---- Upgrades, recycling, merging ----
export function upgradeCost(card: MobCard): number {
  if (card.level >= MAX_CARD_LEVEL) return Infinity;
  return Math.round(10 * Math.pow(card.level, 1.3) * (1 + card.rarity * 0.5));
}

/** Dust for recycling a card. */
export function recycleValue(card: Card): number {
  const base = RARITIES[card.rarity].dust;
  return card.type === 'mob' ? base + Math.floor(card.dustSpent * 0.5) : base;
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
  card.rarity = target;
  return { card, keep, keptLevels };
}

export function isMob(c: PlayCard): c is MobCard {
  return c.type === 'mob';
}
