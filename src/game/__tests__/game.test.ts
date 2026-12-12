import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../rng';
import { hotZone, mergeMobs, rarityFromRolls, rollMob, rollPack, rollsForRarity, MobCard } from '../cards';
import { createMatch, resolveTurn, deckProblems, TURNS } from '../match';
import { buildBotDeck, chooseBotPlays } from '../bot';
import { newPlayer, spin, autoFill, activeDeck, deckCards, recycleCards, upgradeCard, mergeCards, addXp } from '../player';

describe('cards', () => {
  it('hot zone widens from 90 to 80', () => {
    expect(hotZone(1)).toBe(90);
    expect(hotZone(50)).toBe(80);
  });
  it('rarity counts hot-zone hits', () => {
    expect(rarityFromRolls([1, 2, 3, 4, 5], 1)).toBe(0);
    expect(rarityFromRolls([90, 2, 95, 4, 99], 1)).toBe(3);
    expect(rarityFromRolls([85, 85, 85, 85, 85], 50)).toBe(5);
  });
  it('rollsForRarity lands exactly', () => {
    const rng = mulberry32(1);
    for (let r = 0; r <= 5; r++) expect(rarityFromRolls(rollsForRarity(rng, r as 0, 1), 1)).toBe(r);
  });
  it('packs have 5 cards and a Rare+', () => {
    const rng = mulberry32(2);
    for (let i = 0; i < 50; i++) {
      const p = rollPack(rng, 1);
      expect(p).toHaveLength(5);
      expect(p.some((c) => c.rarity >= 2)).toBe(true);
    }
  });
  it('merge makes next rarity and keeps 20-60% of levels', () => {
    const rng = mulberry32(3);
    const cards: MobCard[] = Array.from({ length: 5 }, () => ({ ...rollMob(rng, 1, { minRarity: 2 }), rarity: 2, level: 6 } as MobCard));
    for (let i = 0; i < 20; i++) {
      const r = mergeMobs(cards, rng, 1);
      expect(r.card.rarity).toBe(3);
      expect(r.keep).toBeGreaterThanOrEqual(0.2);
      expect(r.keep).toBeLessThanOrEqual(0.6);
      expect(r.card.level).toBeLessThanOrEqual(10);
    }
  });
});

describe('match', () => {
  it('plays a full bot vs bot match to a result', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const rng = mulberry32(seed);
      const a = buildBotDeck(rng, 15);
      const b = buildBotDeck(rng, 40);
      expect(deckProblems(a)).toEqual([]);
      let m = createMatch({ seed, playerDeck: a, botDeck: b, playerLevel: 50 });
      let guard = 0;
      while (!m.result && guard++ < 20) {
        m = resolveTurn(m, [chooseBotPlays(m, 0, 15, rng), chooseBotPlays(m, 1, 40, rng)]);
      }
      expect(m.result).not.toBeNull();
      expect(m.turn).toBe(TURNS + 1);
    }
  });
  it('smarter bot wins more often than the level-1 bot', () => {
    let smartWins = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = mulberry32(seed * 7);
      const deckA = buildBotDeck(rng, 20);
      const deckB = buildBotDeck(rng, 20);
      let m = createMatch({ seed, playerDeck: deckA, botDeck: deckB, playerLevel: 50 });
      while (!m.result) m = resolveTurn(m, [chooseBotPlays(m, 0, 1, rng), chooseBotPlays(m, 1, 45, rng)]);
      if (m.result!.winner === 1) smartWins++;
    }
    expect(smartWins).toBeGreaterThan(36);
  });
});

describe('player', () => {
  it('starter deck is legal and spins work', () => {
    const rng = mulberry32(9);
    let p = newPlayer(rng);
    expect(deckProblems(deckCards(p, activeDeck(p)))).toEqual([]);
    p = { ...p, coins: 100000 };
    let packs = 0;
    for (let i = 0; i < 100; i++) {
      const r = spin(p, rng)!;
      packs += r.prize.packs.length;
      p = r.state;
    }
    expect(packs).toBeGreaterThan(5);
    expect(p.totalSpins).toBe(100);
  });
  it('recycle, upgrade, merge, autofill', () => {
    const rng = mulberry32(10);
    let p = newPlayer(rng);
    const mob = p.collection.find((c) => c.type === 'mob') as MobCard;
    const r = recycleCards(p, [mob.id]);
    expect(r.state.collection).toHaveLength(24);
    expect(activeDeck(r.state).cardIds).toHaveLength(24);
    p = { ...r.state, dust: Object.fromEntries(Object.keys(r.state.dust).map((k) => [k, 99999])) as typeof p.dust };
    const target = p.collection.find((c) => c.type === 'mob')!;
    p = upgradeCard(p, target.id)!;
    expect((p.collection.find((c) => c.id === target.id) as MobCard).level).toBe(2);
    const five = Array.from({ length: 5 }, () => ({ ...rollMob(rng, 1), rarity: 0 } as MobCard));
    p = { ...p, collection: [...p.collection, ...five] };
    const m = mergeCards(p, five.map((c) => c.id), rng)!;
    expect(m.card.rarity).toBe(1);
    const filled = autoFill(m.state, activeDeck(m.state));
    expect(filled.cardIds).toHaveLength(25);
  });
  it('xp levels up', () => {
    const p = newPlayer(mulberry32(1));
    expect(addXp(p, 1000).state.level).toBeGreaterThan(3);
  });
});
