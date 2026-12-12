// The match engine. Pure functions on a plain state object, so the same rules can run a bot now
// and a human opponent (PvP) later.
import {
  ABILITIES, CONSUMABLES, MAPS, MAP_BY_ID, MapId,
} from './data';
import {
  Card, ConsumableCard, MobCard, abilityMagnitude, cardCost, cardName, consumableMagnitude, creatureOf,
  mobBasePower, rollConsumable, templateOf,
} from './cards';
import { Rng, mulberry32, pick, shuffle } from './rng';

export const TURNS = 8;
export const MAP_SLOTS = 4;
export const HAND_LIMIT = 8;
export const DECK_SIZE = 25;
export const MIN_MOBS = 15;

export type Side = 0 | 1; // 0 = player, 1 = opponent

export interface UnitState {
  uid: string;
  card: MobCard;
  owner: Side;
  power: number; // current power before ongoing effects
  turnPlayed: number;
  bounce: boolean; // played on the bouncy map this turn
  stuck: boolean; // can't be moved
}

export interface TrickState { card: ConsumableCard; owner: Side }

export interface MapState {
  id: MapId;
  effective: MapId; // differs only for the Mimic Closet
  units: [UnitState[], UnitState[]];
  tricks: [TrickState | null, TrickState | null];
  firstPlayed: [boolean, boolean];
}

export interface SideState {
  deck: Card[];
  hand: Card[];
  mojoNext: number; // one-time bonus next turn
  mojoPerm: number; // bonus every turn (Audience Pit)
  mojo: number; // available this turn
  name: string;
}

export interface Play { cardId: string; map: number }

export interface MatchState {
  seed: number;
  rngState: number; // advanced every resolve so results stay deterministic
  turn: number; // 1..8, 9 = finished
  maps: MapState[];
  sides: [SideState, SideState];
  log: string[];
  lastEvents: string[];
  result: null | { winner: Side | 'draw'; maps: [number, number]; retreated?: Side };
  crowdFavorite: Side | null;
}

// ---------- validation ----------
export function deckProblems(cards: Card[]): string[] {
  const p: string[] = [];
  if (cards.length !== DECK_SIZE) p.push(`Deck needs exactly ${DECK_SIZE} cards (has ${cards.length}).`);
  const mobs = cards.filter((c) => c.type === 'mob').length;
  if (mobs < MIN_MOBS) p.push(`Deck needs at least ${MIN_MOBS} Mobs (has ${mobs}).`);
  return p;
}

// ---------- setup ----------
export function createMatch(opts: {
  seed: number;
  playerDeck: Card[];
  botDeck: Card[];
  playerName?: string;
  botName?: string;
  playerLevel: number;
  fixedMap?: MapId;
}): MatchState {
  const rng = mulberry32(opts.seed);
  const pool = MAPS.filter((m) => m.unlockLevel <= Math.max(1, opts.playerLevel) && m.id !== opts.fixedMap);
  const chosen = shuffle(rng, pool).slice(0, opts.fixedMap ? 2 : 3).map((m) => m.id);
  if (opts.fixedMap) chosen.unshift(opts.fixedMap);
  const maps: MapState[] = chosen.map((id) => {
    let effective: MapId = id;
    if (id === 'mimiccloset') effective = pick(rng, MAPS.filter((m) => m.id !== 'mimiccloset')).id;
    return { id, effective, units: [[], []], tricks: [null, null], firstPlayed: [false, false] };
  });
  const mkSide = (deck: Card[], name: string): SideState => {
    const d = shuffle(rng, deck.map((c) => ({ ...c })));
    return { deck: d.slice(3), hand: d.slice(0, 3), mojoNext: 0, mojoPerm: 0, mojo: 0, name };
  };
  const state: MatchState = {
    seed: opts.seed,
    rngState: Math.floor(rng() * 2 ** 31),
    turn: 0,
    maps,
    sides: [mkSide(opts.playerDeck, opts.playerName ?? 'You'), mkSide(opts.botDeck, opts.botName ?? 'Bot')],
    log: [],
    lastEvents: [],
    result: null,
    crowdFavorite: null,
  };
  return startTurn(state);
}

function nextRng(state: MatchState): Rng {
  const r = mulberry32(state.rngState);
  state.rngState = Math.floor(r() * 2 ** 31);
  return r;
}

export function isMapRevealed(state: MatchState, i: number): boolean {
  return state.turn >= i + 1;
}

function mapEffect(state: MatchState, i: number): MapId | null {
  return isMapRevealed(state, i) ? state.maps[i].effective : null;
}

function draw(state: MatchState, side: Side, n: number, events: string[]) {
  const s = state.sides[side];
  for (let k = 0; k < n; k++) {
    const c = s.deck.shift();
    if (!c) return;
    if (s.hand.length >= HAND_LIMIT) {
      events.push(`${s.name}'s hand is full, so ${cardName(c)} gets burned.`);
      continue;
    }
    s.hand.push(c);
  }
}

function startTurn(prev: MatchState): MatchState {
  const state: MatchState = structuredClone(prev);
  state.turn += 1;
  const events: string[] = [];
  if (state.turn > TURNS) return finish(state, events);
  if (state.turn <= state.maps.length) {
    const m = state.maps[state.turn - 1];
    const def = MAP_BY_ID[m.id];
    events.push(`Map revealed: ${def.name}. ${def.text}${m.id === 'mimiccloset' ? ` (Copying ${MAP_BY_ID[m.effective].name}.)` : ''}`);
  }
  for (const side of [0, 1] as Side[]) {
    draw(state, side, 1, events);
    const s = state.sides[side];
    s.mojo = Math.min(state.turn, TURNS) + s.mojoPerm + s.mojoNext;
    s.mojoNext = 0;
    for (const m of state.maps) m.firstPlayed[side] = false;
  }
  if (state.turn === 5) {
    const [a, b] = mapsLed(state);
    const behind: Side | null = a < b ? 0 : b < a ? 1 : null;
    if (behind !== null) {
      const rng = nextRng(state);
      const gift = sponsorGift(rng);
      const s = state.sides[behind];
      if (s.hand.length < HAND_LIMIT) s.hand.push(gift);
      state.crowdFavorite = behind;
      events.push(`Crowd Favorite! The audience feels bad for ${s.name} and sends a Sponsor Gift: ${cardName(gift)}.`);
    }
  }
  state.lastEvents = events;
  state.log.push(`— Turn ${state.turn} —`, ...events);
  return state;
}

function sponsorGift(rng: Rng): ConsumableCard {
  const options = CONSUMABLES.filter((c) => c.kind !== 'trick');
  const t = pick(rng, options);
  return { ...rollConsumable(rng, 1, 2), template: t.id };
}

// ---------- costs and legality ----------
export function effectiveCost(state: MatchState, card: Card, mapIndex: number): number {
  let cost = cardCost(card);
  if (mapEffect(state, mapIndex) === 'breakroom') cost -= 1;
  if (card.type === 'mob' && card.quirk === 'earlybird' && state.turn <= 3) cost -= 1;
  return Math.max(0, cost);
}

export function canPlay(state: MatchState, side: Side, pending: Play[], cardId: string, mapIndex: number): string | null {
  if (state.result) return 'The match is over.';
  const s = state.sides[side];
  const card = s.hand.find((c) => c.id === cardId);
  if (!card) return 'That card is not in your hand.';
  if (pending.some((p) => p.cardId === cardId)) return 'Already played.';
  if (mapEffect(state, mapIndex) === 'escalator' && state.turn > 4) return 'The Escalator to Nowhere is closed after turn 4.';
  const spent = pending.reduce((sum, p) => {
    const c = s.hand.find((h) => h.id === p.cardId);
    return sum + (c ? effectiveCost(state, c, p.map) : 0);
  }, 0);
  if (spent + effectiveCost(state, card, mapIndex) > s.mojo) return 'Not enough Mojo.';
  const map = state.maps[mapIndex];
  if (card.type === 'mob') {
    const pendingMobs = pending.filter((p) => p.map === mapIndex && s.hand.find((h) => h.id === p.cardId)?.type === 'mob').length;
    if (map.units[side].length + pendingMobs >= MAP_SLOTS) return 'That map is full.';
  } else if (templateOf(card).kind === 'trick') {
    const pendingTricks = pending.filter((p) => {
      const c = s.hand.find((h) => h.id === p.cardId);
      return p.map === mapIndex && c?.type === 'consumable' && templateOf(c).kind === 'trick';
    }).length;
    if (map.tricks[side] || pendingTricks) return 'You already have a Trick on that map.';
  }
  return null;
}

export function mojoLeft(state: MatchState, side: Side, pending: Play[]): number {
  const s = state.sides[side];
  return s.mojo - pending.reduce((sum, p) => {
    const c = s.hand.find((h) => h.id === p.cardId);
    return sum + (c ? effectiveCost(state, c, p.map) : 0);
  }, 0);
}

// ---------- scoring ----------
export function unitPower(state: MatchState, mapIndex: number, u: UnitState): number {
  let p = u.power;
  const map = state.maps[mapIndex];
  const c = creatureOf(u.card);
  if (u.card.ability === 'swarm') {
    const n = abilityMagnitude(u.card);
    let same = 0;
    for (const m of state.maps) for (const o of m.units[u.owner]) if (o.uid !== u.uid && creatureOf(o.card).species === c.species) same++;
    p += n * same;
  }
  if (u.card.quirk === 'homebody' && map.units[u.owner].length === 1) p += 1;
  if (mapEffect(state, mapIndex) === 'laundromat' && c.species === 'wizard') p *= 2;
  return Math.max(0, p);
}

export function mapPower(state: MatchState, mapIndex: number, side: Side): number {
  return state.maps[mapIndex].units[side].reduce((s, u) => s + unitPower(state, mapIndex, u), 0);
}

/** Who holds a map: 0, 1 or null for a tie (more cards wins a power tie). */
export function mapLeader(state: MatchState, i: number): Side | null {
  const a = mapPower(state, i, 0);
  const b = mapPower(state, i, 1);
  if (a > b) return 0;
  if (b > a) return 1;
  if (a === 0) return null;
  const ca = state.maps[i].units[0].length;
  const cb = state.maps[i].units[1].length;
  return ca > cb ? 0 : cb > ca ? 1 : null;
}

export function mapsLed(state: MatchState): [number, number] {
  const r: [number, number] = [0, 0];
  state.maps.forEach((_, i) => {
    const l = mapLeader(state, i);
    if (l !== null) r[l]++;
  });
  return r;
}

// ---------- resolving a turn ----------
let uidCounter = 0;
function mkUnit(card: MobCard, owner: Side, turn: number): UnitState {
  uidCounter++;
  return { uid: `u${turn}-${owner}-${uidCounter}-${card.id}`, card, owner, power: mobBasePower(card), turnPlayed: turn, bounce: false, stuck: false };
}

function otherMapWithRoom(state: MatchState, from: number, side: Side, rng: Rng): number | null {
  const options = state.maps.map((_, i) => i).filter((i) => i !== from && state.maps[i].units[side].length < MAP_SLOTS);
  return options.length ? pick(rng, options) : null;
}

function moveUnit(state: MatchState, u: UnitState, from: number, to: number) {
  const list = state.maps[from].units[u.owner];
  const idx = list.findIndex((x) => x.uid === u.uid);
  if (idx >= 0) list.splice(idx, 1);
  state.maps[to].units[u.owner].push(u);
}

function destroyUnit(state: MatchState, u: UnitState, mapIndex: number, rng: Rng, events: string[]) {
  const list = state.maps[mapIndex].units[u.owner];
  const idx = list.findIndex((x) => x.uid === u.uid);
  if (idx < 0) return;
  list.splice(idx, 1);
  events.push(`${creatureOf(u.card).name} was destroyed!`);
  if (u.card.ability === 'lastword') {
    const allies = state.maps.flatMap((m) => m.units[u.owner]);
    if (allies.length) {
      const t = pick(rng, allies);
      const n = abilityMagnitude(u.card) * 2;
      t.power += n;
      events.push(`Last Words: ${creatureOf(t.card).name} gets +${n}.`);
    }
  }
  if (mapEffect(state, mapIndex) === 'lostfound') {
    const s = state.sides[u.owner];
    const cheap = s.deck.findIndex((c) => cardCost(c) === 1);
    if (cheap >= 0 && s.hand.length < HAND_LIMIT) {
      s.hand.push(s.deck.splice(cheap, 1)[0]);
      events.push(`Lost and Found returns a 1-cost card to ${s.name}.`);
    }
  }
}

function revealCard(state: MatchState, side: Side, card: Card, mapIndex: number, rng: Rng, events: string[]) {
  const s = state.sides[side];
  const foe = (1 - side) as Side;
  const map = state.maps[mapIndex];
  const mapName = MAP_BY_ID[map.id].name;

  // Gift shop: first card here each turn gives its owner a random snack.
  if (mapEffect(state, mapIndex) === 'giftshop' && !map.firstPlayed[side]) {
    const snacks = CONSUMABLES.filter((c) => c.kind === 'snack');
    const t = pick(rng, snacks);
    if (s.hand.length < HAND_LIMIT) {
      s.hand.push({ ...rollConsumable(rng, 1), template: t.id });
      events.push(`Gift Shop of Regret hands ${s.name} a ${t.name}.`);
    }
  }
  map.firstPlayed[side] = true;

  // Enemy trick springs on the first card played here.
  const trick = map.tricks[foe];
  if (trick) {
    const t = templateOf(trick.card);
    const isMobCard = card.type === 'mob';
    if (t.effect === 'trickBounce') {
      map.tricks[foe] = null;
      if (s.hand.length < HAND_LIMIT) s.hand.push(card);
      events.push(`Trick! ${t.name} sends ${cardName(card)} back to ${s.name}'s hand.`);
      return;
    }
    if (isMobCard) {
      map.tricks[foe] = null;
      const unit = mkUnit(card, side, state.turn);
      if (t.effect === 'trickPeel') {
        const n = consumableMagnitude(trick.card);
        unit.power = Math.max(0, unit.power - n);
        events.push(`Trick! ${cardName(card)} slips on a ${t.name} (-${n}).`);
        placeUnit(state, unit, mapIndex, rng, events);
        return;
      }
      if (t.effect === 'trickWetFloor') {
        const to = otherMapWithRoom(state, mapIndex, side, rng);
        if (to !== null) {
          events.push(`Trick! ${cardName(card)} slides away to ${MAP_BY_ID[state.maps[to].id].name}.`);
          placeUnit(state, unit, to, rng, events);
          return;
        }
        events.push(`Trick! ${t.name}, but there's nowhere to slide.`);
        placeUnit(state, unit, mapIndex, rng, events);
        return;
      }
    }
  }

  if (card.type === 'mob') {
    placeUnit(state, mkUnit(card, side, state.turn), mapIndex, rng, events);
    return;
  }

  const t = templateOf(card);
  const n = consumableMagnitude(card);
  const mine = map.units[side];
  switch (t.effect) {
    case 'gearPower': {
      if (!mine.length) { events.push(`${s.name}'s ${t.name} has nobody to equip at ${mapName}.`); break; }
      const target = mine.reduce((a, b) => (unitPower(state, mapIndex, b) > unitPower(state, mapIndex, a) ? b : a));
      target.power += n;
      events.push(`${creatureOf(target.card).name} equips ${t.name} (+${n}).`);
      break;
    }
    case 'gearWeakest': {
      if (!mine.length) { events.push(`${s.name}'s ${t.name} has nobody to equip at ${mapName}.`); break; }
      const target = mine.reduce((a, b) => (unitPower(state, mapIndex, b) < unitPower(state, mapIndex, a) ? b : a));
      target.power += n * 2;
      events.push(`${creatureOf(target.card).name} gets a ${t.name} (+${n * 2}).`);
      break;
    }
    case 'snackDraw': draw(state, side, n, events); events.push(`${s.name} eats a ${t.name} and draws ${n}.`); break;
    case 'snackLocalBuff': mine.forEach((u) => (u.power += n)); events.push(`${s.name}'s Mobs at ${mapName} ${t.name.toLowerCase()} (+${n}).`); break;
    case 'snackGlobalBuff': state.maps.forEach((m) => m.units[side].forEach((u) => (u.power += n))); events.push(`${s.name}'s whole team enjoys a ${t.name} (+${n}).`); break;
    case 'snackMojo': s.mojoNext += n; events.push(`${s.name} chugs a ${t.name}: +${n} Mojo next turn.`); break;
    case 'snackPizza': draw(state, side, n, events); draw(state, foe, 1, events); events.push(`${t.name}! ${s.name} draws ${n}, ${state.sides[foe].name} draws 1.`); break;
    default:
      map.tricks[side] = { card, owner: side };
      events.push(`${s.name} sets a face-down Trick at ${mapName}.`);
  }
}

function placeUnit(state: MatchState, unit: UnitState, mapIndex: number, rng: Rng, events: string[]) {
  const side = unit.owner;
  const foe = (1 - side) as Side;
  const map = state.maps[mapIndex];
  if (map.units[side].length >= MAP_SLOTS) {
    const to = otherMapWithRoom(state, mapIndex, side, rng);
    if (to === null) { events.push(`${creatureOf(unit.card).name} found no room and wandered off.`); return; }
    mapIndex = to;
  }
  const target = state.maps[mapIndex];
  const name = creatureOf(unit.card).name;
  const eff = mapEffect(state, mapIndex);
  if (unit.card.quirk === 'closer' && state.turn >= 7) unit.power += 2;
  if (unit.card.quirk === 'breakroom' && eff === 'breakroom') unit.power += 2;
  const starers = target.units[foe].filter((u) => u.card.ability === 'stare').length;
  if (starers) { unit.power = Math.max(0, unit.power - starers); unit.stuck = true; events.push(`${name} gets stared at (-${starers}).`); }
  if (eff === 'bouncy') unit.bounce = true;
  target.units[side].push(unit);
  events.push(`${state.sides[side].name} plays ${name} at ${MAP_BY_ID[target.id].name}.`);

  const n = abilityMagnitude(unit.card);
  const enemies = target.units[foe];
  switch (unit.card.ability) {
    case 'rally': target.units[side].forEach((u) => { if (u.uid !== unit.uid) u.power += n; }); if (target.units[side].length > 1) events.push(`Team Huddle: allies here +${n}.`); break;
    case 'heckle': enemies.forEach((u) => (u.power = Math.max(0, u.power - n))); if (enemies.length) events.push(`Heckle: enemies here -${n}.`); break;
    case 'draw': draw(state, side, 1, events); break;
    case 'mojo': state.sides[side].mojoNext += 1; break;
    case 'sneeze': {
      const movable = enemies.filter((u) => !u.stuck);
      if (movable.length) {
        const victim = pick(rng, movable);
        const to = otherMapWithRoom(state, mapIndex, foe, rng);
        if (to !== null) { moveUnit(state, victim, mapIndex, to); events.push(`ACHOO! ${creatureOf(victim.card).name} is blown to ${MAP_BY_ID[state.maps[to].id].name}.`); }
      }
      break;
    }
    case 'leech': {
      let stolen = 0;
      enemies.forEach((u) => { if (u.power > 0) { u.power -= 1; stolen++; } });
      unit.power += stolen;
      if (stolen) events.push(`${name} borrows ${stolen} Power. Forever.`);
      break;
    }
    case 'mimic': {
      if (enemies.length) {
        const best = Math.max(...enemies.map((u) => unitPower(state, mapIndex, u)));
        if (best > unit.power) { unit.power = best; events.push(`${name} copies ${best} Power.`); }
      }
      break;
    }
    case 'squash': {
      if (enemies.length) {
        const weakest = enemies.reduce((a, b) => (unitPower(state, mapIndex, b) < unitPower(state, mapIndex, a) ? b : a));
        destroyUnit(state, weakest, mapIndex, rng, events);
      }
      break;
    }
    case 'tax': {
      const h = state.sides[foe].hand;
      if (h.length) { const i = Math.floor(rng() * h.length); const [c] = h.splice(i, 1); events.push(`Audit! ${state.sides[foe].name} discards ${cardName(c)}.`); }
      break;
    }
    default: break;
  }
  void ABILITIES;
}

function endOfTurn(state: MatchState, rng: Rng, events: string[]) {
  state.maps.forEach((m, i) => {
    const eff = mapEffect(state, i);
    for (const side of [0, 1] as Side[]) {
      for (const u of m.units[side].slice()) {
        if (u.card.ability === 'grow') u.power += abilityMagnitude(u.card);
        if (eff === 'slimespa') u.power += 1;
        if (eff === 'lava') u.power = Math.max(0, u.power - 1);
      }
    }
  });
  // Bouncy castle: units played there this turn bounce away.
  state.maps.forEach((m, i) => {
    for (const side of [0, 1] as Side[]) {
      for (const u of m.units[side].slice()) {
        if (!u.bounce) continue;
        u.bounce = false;
        if (u.stuck) continue;
        const to = otherMapWithRoom(state, i, side, rng);
        if (to !== null) { moveUnit(state, u, i, to); events.push(`Boing! ${creatureOf(u.card).name} bounces to ${MAP_BY_ID[state.maps[to].id].name}.`); }
      }
    }
  });
  state.maps.forEach((m, i) => {
    const eff = mapEffect(state, i);
    if (eff === 'audience' && state.turn === 5) {
      const l = mapLeader(state, i);
      if (l !== null) { state.sides[l].mojoPerm += 1; events.push(`The Audience Pit loves ${state.sides[l].name}: +1 Mojo every turn.`); }
    }
    if (eff === 'parking' && state.turn === 6) {
      const a = m.units[0].length ? m.units[0].reduce((x, y) => (y.power > x.power ? y : x)) : null;
      const b = m.units[1].length ? m.units[1].reduce((x, y) => (y.power > x.power ? y : x)) : null;
      if (a && b) { const t = a.power; a.power = b.power; b.power = t; events.push('Alien Parking Lot: the two strongest Mobs swap Power!'); }
    }
  });
}

function finish(state: MatchState, events: string[]): MatchState {
  const led = mapsLed(state);
  let winner: Side | 'draw';
  if (led[0] > led[1]) winner = 0;
  else if (led[1] > led[0]) winner = 1;
  else {
    const total = (s: Side) => state.maps.reduce((sum, _, i) => sum + mapPower(state, i, s), 0);
    const a = total(0), b = total(1);
    winner = a > b ? 0 : b > a ? 1 : 'draw';
  }
  state.turn = TURNS + 1;
  state.result = { winner, maps: led };
  events.push(winner === 'draw' ? "It's a draw!" : `${state.sides[winner].name} wins!`);
  state.lastEvents = events;
  state.log.push(...events);
  return state;
}

/** Resolve a turn. Both sides' plays reveal; the side leading on maps reveals first. */
export function resolveTurn(prev: MatchState, plays: [Play[], Play[]]): MatchState {
  if (prev.result) return prev;
  const state: MatchState = structuredClone(prev);
  const rng = nextRng(state);
  const events: string[] = [];
  const [a, b] = mapsLed(state);
  const first: Side = a > b ? 0 : b > a ? 1 : rng() < 0.5 ? 0 : 1;
  const order: Side[] = [first, (1 - first) as Side];

  // Lock in legal plays and pay for them before anything reveals.
  const locked: [Array<{ card: Card; map: number }>, Array<{ card: Card; map: number }>] = [[], []];
  for (const side of [0, 1] as Side[]) {
    const ok: Play[] = [];
    for (const p of plays[side]) {
      if (canPlay(state, side, ok, p.cardId, p.map) === null) ok.push(p);
    }
    const s = state.sides[side];
    for (const p of ok) {
      const idx = s.hand.findIndex((c) => c.id === p.cardId);
      const [card] = s.hand.splice(idx, 1);
      locked[side].push({ card, map: p.map });
    }
  }
  for (const side of order) {
    for (const { card, map } of locked[side]) revealCard(state, side, card, map, rng, events);
  }
  endOfTurn(state, rng, events);
  state.log.push(...events);
  if (state.turn >= TURNS) return finish(state, events);
  const next = startTurn(state);
  next.lastEvents = [...events, ...next.lastEvents];
  return next;
}

export function retreat(prev: MatchState, side: Side): MatchState {
  const state: MatchState = structuredClone(prev);
  const winner = (1 - side) as Side;
  state.result = { winner, maps: mapsLed(state), retreated: side };
  state.turn = TURNS + 1;
  state.log.push(`${state.sides[side].name} retreated.`);
  return state;
}

/** Hide opponent cards on the Confessional map until turn 8. */
export function isHiddenFrom(state: MatchState, mapIndex: number, viewer: Side, owner: Side): boolean {
  return owner !== viewer && mapEffect(state, mapIndex) === 'confessional' && state.turn < TURNS && !state.result;
}
