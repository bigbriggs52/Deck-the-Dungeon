// The match engine: lands, mana, Mobs with Power/Defense, special moves, attacking and blocking.
// Pure functions on a plain state object, so the same rules can run a bot now and PvP later.
import { RARITIES, SPECIALS, SPECIES, SPECIES_LIST, SpeciesId, FightRule } from './data';
import {
  Card, GadgetCard, LandCard, ManaCost, MobCard, PlayCard, cardCost, cardName, cardSpecies, creatureOf, gadgetOf,
  mobStats, rarityPoints, specialMagnitude, spellMagnitude, spellOf, totalCost,
} from './cards';
import { Rng, mulberry32, newId, shuffle } from './rng';

export const DECK_SIZE = 30;
export const MIN_LANDS = 10;
export const SUGGESTED_LANDS = 12;
export const START_LIFE = 25;
/** Going second draws this many extra cards at the start, to make up for going second. */
export const SECOND_PLAYER_BONUS_CARDS = 1;
export const OPENING_HAND = 7;
export const HAND_LIMIT = 10;
export const BOSS_DRAW = 3; // the boss is the 4th card the boss side draws
export const SUDDEN_DEATH_ROUND = 13; // from this round, both contestants lose 2 life each turn

export type Side = 0 | 1; // 0 = player, 1 = opponent

export interface Unit {
  uid: string;
  card: MobCard;
  owner: Side;
  power: number; // lasting Power (base plus permanent buffs)
  defense: number; // lasting Defense
  damage: number; // wears off at end of turn
  tempPower: number;
  tempDefense: number;
  mimic: number | null; // Copycat: Power override this turn
  tapped: boolean;
  sick: boolean; // came out this turn
  usedSpecial: boolean;
  grown: number;
}
export interface LandUnit { uid: string; species: SpeciesId; tapped: boolean }
export interface GadgetUnit { uid: string; card: GadgetCard; tapped: boolean }

export interface SideState {
  name: string;
  life: number;
  deck: PlayCard[];
  hand: PlayCard[];
  grave: PlayCard[]; // used spells, knocked-out mobs, burned/discarded cards
  units: Unit[];
  lands: LandUnit[];
  gadgets: GadgetUnit[];
  pool: number; // floating mana of any species, gone at end of turn
  landPlayed: boolean;
  attacked: boolean;
}

export type Phase = 'main' | 'block' | 'over';

export interface MatchState {
  seed: number;
  rngState: number;
  turn: number; // counts every turn by either side
  active: Side;
  phase: Phase;
  attackers: string[];
  sides: [SideState, SideState];
  log: string[];
  result: null | { winner: Side | 'draw' };
}

// ---------- deck rules ----------
export interface DeckList { cards: Card[]; lands: Partial<Record<SpeciesId, number>> }

export function landCount(lands: Partial<Record<SpeciesId, number>>): number {
  return Object.values(lands).reduce((s, n) => s + (n ?? 0), 0);
}
export function deckPoints(cards: Card[]): number {
  return cards.reduce((s, c) => s + rarityPoints(c), 0);
}
export function deckSpecies(deck: DeckList): SpeciesId[] {
  const set = new Set<SpeciesId>();
  deck.cards.forEach((c) => { const s = cardSpecies(c); if (s) set.add(s); });
  return SPECIES_LIST.filter((s) => set.has(s));
}

/** Problems that stop a deck from being played at all. */
export function deckProblems(deck: DeckList): string[] {
  const p: string[] = [];
  const total = deck.cards.length + landCount(deck.lands);
  if (total !== DECK_SIZE) p.push(`A deck needs exactly ${DECK_SIZE} cards, lands included (has ${total}).`);
  if (landCount(deck.lands) < MIN_LANDS) p.push(`A deck needs at least ${MIN_LANDS} lands.`);
  if (!deck.cards.some((c) => c.type === 'mob')) p.push('A deck needs at least one Mob.');
  return p;
}

/** Problems with a specific story fight's rules. */
export function fightProblems(deck: DeckList, rule: FightRule): string[] {
  const p: string[] = [];
  const pts = deckPoints(deck.cards);
  if (pts > rule.budget) p.push(`Rarity points: ${pts} of ${rule.budget}. Swap some rare cards for commons.`);
  if (rule.species) {
    const bad = deck.cards.filter((c) => { const s = cardSpecies(c); return s && !rule.species!.includes(s); });
    if (bad.length) p.push(`Only ${rule.species.map((s) => SPECIES[s].name).join(' and ')} allowed (${bad.length} other Mobs in deck).`);
    const badLands = Object.entries(deck.lands).filter(([s, n]) => n && !rule.species!.includes(s as SpeciesId));
    if (badLands.length) p.push('Your deck has lands of a species this fight does not allow.');
  }
  if (rule.maxRarity !== undefined) {
    const over = deck.cards.filter((c) => c.rarity > rule.maxRarity!).length;
    if (over) p.push(`Nothing above ${RARITIES[rule.maxRarity].name} allowed (${over} cards over).`);
  }
  if (rule.maxSpecies !== undefined) {
    const n = deckSpecies(deck).length;
    if (n > rule.maxSpecies) p.push(`At most ${rule.maxSpecies} species allowed (deck has ${n}).`);
  }
  return p;
}

export function toPlayCards(deck: DeckList): PlayCard[] {
  const lands: LandCard[] = [];
  for (const [s, n] of Object.entries(deck.lands)) {
    for (let i = 0; i < (n ?? 0); i++) lands.push({ id: newId('l'), type: 'land', species: s as SpeciesId, rarity: 0 });
  }
  return [...deck.cards.map((c) => ({ ...c })), ...lands];
}

// ---------- setup ----------
function nextRng(state: MatchState): Rng {
  const r = mulberry32(state.rngState);
  state.rngState = Math.floor(r() * 2 ** 31);
  return r;
}

/** Shuffle and deal 7, redealing up to 3 times to get 2-4 lands (keeps games from being decided by bad luck). */
function deal(rng: Rng, cards: PlayCard[]): { hand: PlayCard[]; deck: PlayCard[] } {
  let d = shuffle(rng, cards);
  for (let tries = 0; tries < 3; tries++) {
    const lands = d.slice(0, OPENING_HAND).filter((c) => c.type === 'land').length;
    if (lands >= 2 && lands <= 4) break;
    d = shuffle(rng, cards);
  }
  return { hand: d.slice(0, OPENING_HAND), deck: d.slice(OPENING_HAND) };
}

export function createMatch(opts: {
  seed: number; playerDeck: PlayCard[]; botDeck: PlayCard[]; playerName?: string; botName?: string;
  botStartsWith?: MobCard; first?: Side; botLife?: number;
}): MatchState {
  const rng = mulberry32(opts.seed);
  const mk = (cards: PlayCard[], name: string): SideState => {
    const { hand, deck } = deal(rng, cards);
    return { name, life: START_LIFE, deck, hand, grave: [], units: [], lands: [], gadgets: [], pool: 0, landPlayed: false, attacked: false };
  };
  const sides: [SideState, SideState] = [mk(opts.playerDeck, opts.playerName ?? 'You'), mk(opts.botDeck, opts.botName ?? 'Bot')];
  if (opts.botLife) sides[1].life = opts.botLife;
  const first: Side = opts.first ?? (rng() < 0.5 ? 0 : 1);
  const second = sides[first === 0 ? 1 : 0];
  for (let i = 0; i < SECOND_PLAYER_BONUS_CARDS && second.deck.length; i++) second.hand.push(second.deck.shift()!);
  // The boss shows up a few draws in rather than sitting in the opening hand, so you get a few turns to set up.
  if (opts.botStartsWith) sides[1].deck.splice(Math.min(BOSS_DRAW, sides[1].deck.length), 0, opts.botStartsWith);
  const state: MatchState = {
    seed: opts.seed, rngState: Math.floor(rng() * 2 ** 31), turn: 1, active: first, phase: 'main', attackers: [],
    sides, log: [`${sides[first].name} go${first === 0 ? '' : 'es'} first.`, `${second.name} go${first === 0 ? 'es' : ''} second and draw${first === 0 ? 's' : ''} an extra card.`], result: null,
  };
  return state; // the first player skips their first draw
}

// ---------- reading the board ----------
export function foeOf(side: Side): Side { return (1 - side) as Side; }
export function round(state: MatchState): number { return Math.ceil(state.turn / 2); }

export function findUnit(state: MatchState, uid: string): Unit | undefined {
  return state.sides[0].units.find((u) => u.uid === uid) ?? state.sides[1].units.find((u) => u.uid === uid);
}

export function unitSpecies(u: Unit): SpeciesId { return creatureOf(u.card).species; }

export function unitPower(state: MatchState, u: Unit): number {
  let p = u.power + u.tempPower;
  if (u.card.special === 'swarm') {
    const n = specialMagnitude(u.card);
    p += n * state.sides[u.owner].units.filter((o) => o.uid !== u.uid && unitSpecies(o) === unitSpecies(u)).length;
  }
  if (u.mimic !== null && u.mimic > p) p = u.mimic;
  return Math.max(0, p);
}

export function unitDefense(state: MatchState, u: Unit): number {
  let d = u.defense + u.tempDefense;
  for (const o of state.sides[u.owner].units) {
    if (o.uid !== u.uid && o.card.special === 'bodyguard' && unitSpecies(o) !== unitSpecies(u)) d += Math.max(1, specialMagnitude(o.card) - 1);
  }
  return Math.max(1, d);
}

export function canAttackWith(state: MatchState, u: Unit): boolean {
  return !u.tapped && (!u.sick || u.card.quirk === 'quick') && unitPower(state, u) > 0;
}

// ---------- mana ----------
export function availableMana(s: SideState): number {
  return s.pool + s.lands.filter((l) => !l.tapped).length + s.gadgets.filter((g) => !g.tapped).reduce((n, g) => n + gadgetOf(g.card).makes, 0);
}

export function canAfford(s: SideState, cost: ManaCost): boolean {
  const anyUnits = s.pool + s.gadgets.filter((g) => !g.tapped).reduce((n, g) => n + gadgetOf(g.card).makes, 0);
  const untapped = s.lands.filter((l) => !l.tapped);
  const match = cost.species ? untapped.filter((l) => l.species === cost.species).length : 0;
  const fromLands = Math.min(cost.pips, match);
  const short = cost.pips - fromLands;
  if (short > anyUnits) return false;
  return untapped.length - fromLands + (anyUnits - short) >= cost.generic;
}

function takeAny(s: SideState, n: number) {
  // Use floating mana first, then gadgets (leftover goes to the pool).
  const fromPool = Math.min(s.pool, n);
  s.pool -= fromPool;
  n -= fromPool;
  for (const g of s.gadgets) {
    if (n <= 0) break;
    if (g.tapped) continue;
    g.tapped = true;
    const m = gadgetOf(g.card).makes;
    const used = Math.min(m, n);
    n -= used;
    s.pool += m - used;
  }
}

function pay(s: SideState, cost: ManaCost) {
  let pips = cost.pips;
  for (const l of s.lands) {
    if (pips <= 0) break;
    if (!l.tapped && l.species === cost.species) { l.tapped = true; pips--; }
  }
  if (pips > 0) takeAny(s, pips);
  let g = cost.generic;
  const fromPool = Math.min(s.pool, g);
  s.pool -= fromPool;
  g -= fromPool;
  // Generic: spend lands of other species first, most plentiful first, so matching lands stay open.
  const order = s.lands
    .filter((l) => !l.tapped)
    .sort((a, b) => {
      const am = a.species === cost.species ? 1 : 0;
      const bm = b.species === cost.species ? 1 : 0;
      if (am !== bm) return am - bm;
      const ca = s.lands.filter((x) => !x.tapped && x.species === a.species).length;
      const cb = s.lands.filter((x) => !x.tapped && x.species === b.species).length;
      return cb - ca;
    });
  for (const l of order) {
    if (g <= 0) break;
    l.tapped = true;
    g--;
  }
  if (g > 0) takeAny(s, g);
}

// ---------- targets ----------
export interface TargetInfo { kind: 'none' | 'enemyMob' | 'ownMob'; valid: string[] }

export function specialTargets(state: MatchState, u: Unit): TargetInfo {
  const sp = SPECIALS[u.card.special];
  const n = specialMagnitude(u.card);
  const foe = state.sides[foeOf(u.owner)].units;
  const own = state.sides[u.owner].units;
  if (sp.target === 'enemyMob') {
    let list = foe;
    if (sp.id === 'sneeze') list = foe.filter((t) => totalCost(t.card) <= n + 2);
    if (sp.id === 'squash') list = foe.filter((t) => unitPower(state, t) <= n + 2);
    if (sp.id === 'stare') list = foe.filter((t) => !t.tapped);
    return { kind: 'enemyMob', valid: list.map((t) => t.uid) };
  }
  if (sp.target === 'ownMob') return { kind: 'ownMob', valid: own.filter((t) => t.uid !== u.uid).map((t) => t.uid) };
  return { kind: 'none', valid: [] };
}

export function spellTargets(state: MatchState, side: Side, card: PlayCard): TargetInfo {
  if (card.type !== 'spell') return { kind: 'none', valid: [] };
  const t = spellOf(card);
  if (t.target === 'enemyMob') {
    let list = state.sides[foeOf(side)].units;
    if (t.effect === 'tapDown') list = list.filter((u) => !u.tapped);
    return { kind: 'enemyMob', valid: list.map((u) => u.uid) };
  }
  if (t.target === 'ownMob') return { kind: 'ownMob', valid: state.sides[side].units.map((u) => u.uid) };
  return { kind: 'none', valid: [] };
}

// ---------- what can be done ----------
export function canPlayLand(state: MatchState, side: Side, card: PlayCard): boolean {
  return state.phase === 'main' && state.active === side && card.type === 'land' && !state.sides[side].landPlayed;
}

export function canCast(state: MatchState, side: Side, card: PlayCard): boolean {
  if (state.phase !== 'main' || state.active !== side || card.type === 'land') return false;
  if (!canAfford(state.sides[side], cardCost(card))) return false;
  if (card.type === 'spell') {
    const t = spellTargets(state, side, card);
    if (t.kind !== 'none' && t.valid.length === 0) return false;
    if (spellOf(card).effect === 'buffWeakest' && state.sides[side].units.length === 0) return false;
    if (spellOf(card).effect === 'buffAll' && state.sides[side].units.length === 0) return false;
  }
  return true;
}

export function canUseSpecial(state: MatchState, u: Unit): boolean {
  const sp = SPECIALS[u.card.special];
  if (sp.passive || u.usedSpecial || state.phase !== 'main' || state.active !== u.owner) return false;
  if (sp.id === 'mojo' && (u.tapped || u.sick)) return false;
  if (!canAfford(state.sides[u.owner], { generic: sp.cost, species: null, pips: 0 })) return false;
  const t = specialTargets(state, u);
  return t.kind === 'none' || t.valid.length > 0;
}

// ---------- effects ----------
function log(state: MatchState, text: string) {
  state.log.push(text);
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

function drawCards(state: MatchState, side: Side, n: number) {
  const s = state.sides[side];
  for (let i = 0; i < n; i++) {
    const c = s.deck.shift();
    if (!c) {
      s.life -= 2;
      log(state, `${s.name} reached for a card and found nothing. -2 life.`);
      continue;
    }
    if (s.hand.length >= HAND_LIMIT) { log(state, `${s.name}'s hand is full, so ${cardName(c)} gets burned.`); s.grave.push(c); continue; }
    s.hand.push(c);
  }
}

/**
 * Land luck helper: if you have no land in hand and fewer than 5 on the board,
 * there is a good chance the next card you draw is a land. Stops long land droughts.
 */
function smoothLandDraw(state: MatchState, side: Side) {
  const s = state.sides[side];
  if (!s.deck.length || s.deck[0].type === 'land') return;
  if (s.lands.length >= 5 || s.hand.some((c) => c.type === 'land')) return;
  const i = s.deck.findIndex((c) => c.type === 'land');
  if (i < 0) return;
  const r = nextRng(state);
  if (r() >= 0.6) return;
  const [land] = s.deck.splice(i, 1);
  s.deck.unshift(land);
}

function newUnit(card: MobCard, owner: Side): Unit {
  const { power, defense } = mobStats(card);
  return { uid: newId('u'), card, owner, power, defense, damage: 0, tempPower: 0, tempDefense: 0, mimic: null, tapped: false, sick: true, usedSpecial: false, grown: 0 };
}

function removeUnit(state: MatchState, u: Unit, toGrave = true) {
  const s = state.sides[u.owner];
  s.units = s.units.filter((x) => x.uid !== u.uid);
  if (toGrave) s.grave.push(u.card);
}

/** Remove anything with damage at or above its Defense. Handles Last Words. */
function checkDeaths(state: MatchState) {
  for (let guard = 0; guard < 10; guard++) {
    const dead: Unit[] = [];
    for (const side of [0, 1] as Side[]) {
      for (const u of state.sides[side].units) if (u.damage >= unitDefense(state, u)) dead.push(u);
    }
    if (!dead.length) break;
    for (const u of dead) {
      removeUnit(state, u);
      log(state, `${creatureOf(u.card).name} is knocked out.`);
    }
    for (const u of dead) {
      if (u.card.special !== 'lastword') continue;
      const friends = state.sides[u.owner].units;
      if (!friends.length) continue;
      const n = specialMagnitude(u.card);
      const r = nextRng(state);
      const f = friends[Math.floor(r() * friends.length)];
      f.power += n;
      f.defense += n;
      log(state, `Last Words: ${creatureOf(f.card).name} gets +${n}/+${n}.`);
    }
  }
  checkWinner(state);
}

function checkWinner(state: MatchState) {
  const [a, b] = state.sides;
  if (a.life <= 0 || b.life <= 0) {
    state.result = { winner: a.life <= 0 && b.life <= 0 ? 'draw' : a.life <= 0 ? 1 : 0 };
    state.phase = 'over';
  }
}

function bounceUnit(state: MatchState, u: Unit) {
  removeUnit(state, u, false);
  const s = state.sides[u.owner];
  if (s.hand.length < HAND_LIMIT) s.hand.push(u.card);
  else s.grave.push(u.card);
  log(state, `${creatureOf(u.card).name} goes back to ${s.name}'s hand.`);
}

// ---------- actions ----------
function clone(state: MatchState): MatchState {
  return structuredClone(state);
}

export function playLand(prev: MatchState, side: Side, cardId: string): MatchState {
  const card = prev.sides[side].hand.find((c) => c.id === cardId);
  if (!card || !canPlayLand(prev, side, card) || card.type !== 'land') return prev;
  const state = clone(prev);
  const s = state.sides[side];
  s.hand = s.hand.filter((c) => c.id !== cardId);
  s.lands.push({ uid: card.id, species: card.species, tapped: false });
  s.landPlayed = true;
  log(state, `${s.name} played ${cardName(card)}.`);
  return state;
}

export function castCard(prev: MatchState, side: Side, cardId: string, target?: string): MatchState {
  const card = prev.sides[side].hand.find((c) => c.id === cardId);
  if (!card || !canCast(prev, side, card)) return prev;
  const tInfo = spellTargets(prev, side, card);
  if (tInfo.kind !== 'none' && (!target || !tInfo.valid.includes(target))) return prev;
  const state = clone(prev);
  const s = state.sides[side];
  pay(s, cardCost(card));
  s.hand = s.hand.filter((c) => c.id !== cardId);
  if (card.type === 'mob') {
    s.units.push(newUnit(card, side));
    log(state, `${s.name} cast ${cardName(card)}.`);
  } else if (card.type === 'gadget') {
    s.gadgets.push({ uid: card.id, card, tapped: card.rarity === 0 });
    log(state, `${s.name} set out ${cardName(card)}.`);
  } else if (card.type === 'spell') {
    const n = spellMagnitude(card);
    const t = spellOf(card);
    const tu = target ? findUnit(state, target) : undefined;
    log(state, `${s.name} used ${t.name}.`);
    s.grave.push(card);
    switch (t.effect) {
      case 'buffOne': if (tu) tu.power += n; break;
      case 'buffWeakest': {
        const w = s.units.slice().sort((a, b) => unitPower(state, a) + unitDefense(state, a) - unitPower(state, b) - unitDefense(state, b))[0];
        if (w) { w.power += n; w.defense += n; }
        break;
      }
      case 'draw': drawCards(state, side, n + 1); break;
      case 'heal': s.life += n; break;
      case 'buffAll': s.units.forEach((u) => { u.defense += n; }); break;
      case 'ritual': s.pool += n + 1; break;
      case 'pizza': drawCards(state, side, n); drawCards(state, foeOf(side), 1); break;
      case 'damage': if (tu) tu.damage += n; break;
      case 'bounce': if (tu) bounceUnit(state, tu); break;
      case 'tapDown': if (tu) tu.tapped = true; break;
    }
    checkDeaths(state);
  }
  return state;
}

export function useSpecial(prev: MatchState, uid: string, target?: string): MatchState {
  const pu = findUnit(prev, uid);
  if (!pu || !canUseSpecial(prev, pu)) return prev;
  const tInfo = specialTargets(prev, pu);
  if (tInfo.kind !== 'none' && (!target || !tInfo.valid.includes(target))) return prev;
  const state = clone(prev);
  const u = findUnit(state, uid)!;
  const side = u.owner;
  const s = state.sides[side];
  const foe = state.sides[foeOf(side)];
  const sp = SPECIALS[u.card.special];
  const n = specialMagnitude(u.card);
  pay(s, { generic: sp.cost, species: null, pips: 0 });
  u.usedSpecial = true;
  const tu = target ? findUnit(state, target) : undefined;
  log(state, `${creatureOf(u.card).name} used ${sp.name}${tu ? ` on ${creatureOf(tu.card).name}` : ''}.`);
  switch (sp.id) {
    case 'rally': s.units.forEach((o) => { if (o.uid !== u.uid) o.tempPower += n; }); break;
    case 'heckle': if (tu) tu.tempPower -= n + 2; break;
    case 'draw': drawCards(state, side, 1); break;
    case 'mojo': u.tapped = true; s.pool += 1; break;
    case 'sneeze': if (tu) bounceUnit(state, tu); break;
    case 'leech': if (tu) { tu.power = Math.max(0, tu.power - 1); u.power += 1; } break;
    case 'mimic': if (tu) u.mimic = unitPower(state, tu); break;
    case 'squash': if (tu) { removeUnit(state, tu); log(state, `${creatureOf(tu.card).name} got squashed.`); } break;
    case 'tax': {
      if (foe.hand.length) {
        const r = nextRng(state);
        const i = Math.floor(r() * foe.hand.length);
        log(state, `${foe.name} discarded ${cardName(foe.hand[i])}.`);
        foe.grave.push(...foe.hand.splice(i, 1));
      }
      break;
    }
    case 'stare': if (tu) tu.tapped = true; break;
    case 'hype': if (tu) { tu.tempPower += n + 1; tu.tempDefense += n + 1; } break;
    case 'zap': if (tu) tu.damage += n + 1; break;
    case 'bonk': foe.life -= n; break;
    default: break;
  }
  checkDeaths(state);
  return state;
}

/** Declare attackers. The defender then picks blocks with resolveCombat. */
export function declareAttack(prev: MatchState, side: Side, uids: string[]): MatchState {
  if (prev.phase !== 'main' || prev.active !== side || prev.sides[side].attacked) return prev;
  const valid = uids.filter((id) => { const u = findUnit(prev, id); return u && u.owner === side && canAttackWith(prev, u); });
  if (!valid.length) return prev;
  const state = clone(prev);
  state.sides[side].attacked = true;
  valid.forEach((id) => { findUnit(state, id)!.tapped = true; });
  state.attackers = valid;
  state.phase = 'block';
  log(state, `${state.sides[side].name} attack${side === 0 ? '' : 's'} with ${valid.map((id) => creatureOf(findUnit(state, id)!.card).name).join(', ')}.`);
  return state;
}

export function canBlockWith(state: MatchState, u: Unit): boolean {
  return state.phase === 'block' && u.owner !== state.active && !u.tapped;
}

/** blocks: attacker uid -> blocker uid. Each blocker can block one attacker. */
export interface CombatPreview {
  pairs: { attacker: string; blocker: string | null; attackerDies: boolean; blockerDies: boolean; face: number }[];
  face: number; // total damage to the defending player
  dies: Set<string>;
}
/** What combat would do with these blocks, without changing anything. Used to show outcomes. */
export function previewCombat(state: MatchState, blocks: Record<string, string>): CombatPreview {
  const used = new Set<string>();
  const out: CombatPreview = { pairs: [], face: 0, dies: new Set() };
  for (const aid of state.attackers) {
    const a = findUnit(state, aid);
    if (!a) continue;
    const bid = blocks[aid];
    const b = bid && !used.has(bid) ? findUnit(state, bid) : undefined;
    const ap = unitPower(state, a);
    if (b && !b.tapped) {
      used.add(b.uid);
      const attackerDies = a.damage + unitPower(state, b) >= unitDefense(state, a);
      const blockerDies = b.damage + ap >= unitDefense(state, b);
      if (attackerDies) out.dies.add(a.uid);
      if (blockerDies) out.dies.add(b.uid);
      out.pairs.push({ attacker: a.uid, blocker: b.uid, attackerDies, blockerDies, face: 0 });
    } else {
      out.face += ap;
      out.pairs.push({ attacker: a.uid, blocker: null, attackerDies: false, blockerDies: false, face: ap });
    }
  }
  return out;
}

/** Before attacking: could any untapped enemy block this Mob and knock it out? */
export function attackRisk(state: MatchState, u: Unit): 'safe' | 'trade' | 'risky' {
  const foes = state.sides[foeOf(u.owner)].units.filter((b) => !b.tapped);
  const hp = unitDefense(state, u) - u.damage;
  const killers = foes.filter((b) => unitPower(state, b) >= hp);
  if (!killers.length) return 'safe';
  // A killer that also dies is a trade; a killer that survives is plain risky.
  return killers.some((b) => unitPower(state, u) < unitDefense(state, b) - b.damage) ? 'risky' : 'trade';
}

export function resolveCombat(prev: MatchState, blocks: Record<string, string>): MatchState {
  if (prev.phase !== 'block') return prev;
  const state = clone(prev);
  const atkSide = state.active;
  const defSide = foeOf(atkSide);
  const used = new Set<string>();
  const pairs: [Unit, Unit | null][] = [];
  for (const aid of state.attackers) {
    const a = findUnit(state, aid);
    if (!a) continue;
    const bid = blocks[aid];
    const b = bid && !used.has(bid) ? findUnit(state, bid) : undefined;
    if (b && b.owner === defSide && !b.tapped) { used.add(bid); pairs.push([a, b]); } else pairs.push([a, null]);
  }
  // Work out all damage first so it happens at the same time.
  let toFace = 0;
  let heal = 0;
  const dmg: [Unit, number][] = [];
  for (const [a, b] of pairs) {
    const ap = unitPower(state, a);
    if (b) {
      dmg.push([b, ap], [a, unitPower(state, b)]);
      log(state, `${creatureOf(b.card).name} blocks ${creatureOf(a.card).name}.`);
    } else {
      toFace += ap;
      if (a.card.quirk === 'snacker' && ap > 0) heal++;
    }
  }
  dmg.forEach(([u, d]) => { u.damage += d; });
  if (toFace > 0) {
    state.sides[defSide].life -= toFace;
    log(state, `${state.sides[defSide].name} take${defSide === 0 ? '' : 's'} ${toFace} damage.`);
  }
  state.sides[atkSide].life += heal;
  state.attackers = [];
  state.phase = 'main';
  checkDeaths(state);
  return state;
}

export function endTurn(prev: MatchState): MatchState {
  if (prev.phase !== 'main') return prev;
  const state = clone(prev);
  const me = state.sides[state.active];
  // Glow Up
  for (const u of me.units) {
    if (u.card.special === 'grow' && u.grown < specialMagnitude(u.card) * 2) { u.power++; u.defense++; u.grown++; }
  }
  for (const side of [0, 1] as Side[]) {
    for (const u of state.sides[side].units) { u.damage = 0; u.tempPower = 0; u.tempDefense = 0; u.mimic = null; }
  }
  me.pool = 0;
  // Next turn
  state.turn += 1;
  state.active = foeOf(state.active);
  const s = state.sides[state.active];
  s.landPlayed = false;
  s.attacked = false;
  s.pool = 0;
  s.lands.forEach((l) => { l.tapped = false; });
  s.gadgets.forEach((g) => { g.tapped = false; });
  s.units.forEach((u) => { u.tapped = false; u.sick = false; u.usedSpecial = false; });
  smoothLandDraw(state, state.active);
  drawCards(state, state.active, 1);
  if (round(state) >= SUDDEN_DEATH_ROUND) {
    s.life -= 2;
    log(state, `Overtime! The audience is bored. ${s.name} lose${state.active === 0 ? '' : 's'} 2 life.`);
  }
  checkWinner(state);
  return state;
}

export function concede(prev: MatchState, side: Side): MatchState {
  const state = clone(prev);
  state.result = { winner: foeOf(side) };
  state.phase = 'over';
  log(state, `${state.sides[side].name} walked off the stage.`);
  return state;
}

export { SPECIES_LIST };
