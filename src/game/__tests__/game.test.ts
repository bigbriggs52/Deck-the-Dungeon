import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../rng';
import { hotZone, mergeMobs, rarityFromRolls, rollMob, rollPack, rollsForRarity, MobCard, mobStats, cardCost, rarityPoints } from '../cards';
import { CHAPTERS, CREATURE_BY_ID, foeLife, rematchRule } from '../data';
import {
  BOSS_DRAW, createMatch, deckProblems, fightProblems, toPlayCards, endTurn, resolveCombat, playLand, castCard, canAfford, MatchState,
} from '../match';
import { buildBotDeck, botTurn, botBlocks, BotTier, bossCard, botMatchDeck } from '../bot';
import { newPlayer, activeDeck, deckList, autoBuild, buyPack, tap, buyTapUpgrade, battleReward, applyBattle, fightUnlocked, recycleCards, addXp, planAutoMerge, autoMerge, mergeSafety, CARDS_PER_DECK, canFillDeck, rentalDeck, SPECIES_GIFT, foeCardLevel, collectSparks, DAILY_SPARKS, TRICKLE_MS, TRICKLE_CAP, UPGRADE_SPARKS_PER_DAY, fightKey } from '../player';

describe('cards', () => {
  it('hot zone widens from 90 to 80', () => {
    expect(hotZone(1)).toBe(90);
    expect(hotZone(50)).toBe(80);
  });
  it('rarity counts hot-zone hits', () => {
    expect(rarityFromRolls([1, 2, 3, 4, 5], 1)).toBe(0);
    expect(rarityFromRolls([90, 2, 95, 4, 99], 1)).toBe(3);
  });
  it('rollsForRarity lands exactly', () => {
    const rng = mulberry32(1);
    for (let r = 0; r <= 5; r++) expect(rarityFromRolls(rollsForRarity(rng, r as 0, 1), 1)).toBe(r);
  });
  it('rarity makes the same mob stronger or weaker', () => {
    const rng = mulberry32(5);
    const m = rollMob(rng, 1);
    const common = mobStats({ ...m, rarity: 0 });
    const mythic = mobStats({ ...m, rarity: 5 });
    expect(mythic.power + mythic.defense).toBeGreaterThan(common.power + common.defense + 4);
    expect(rarityPoints({ ...m, rarity: 0 })).toBe(1);
    expect(rarityPoints({ ...m, rarity: 5 })).toBe(10);
  });
  it('mob costs need species mana', () => {
    const rng = mulberry32(6);
    for (let i = 0; i < 50; i++) {
      const c = cardCost(rollMob(rng, 1));
      expect(c.species).not.toBeNull();
      expect(c.pips).toBeGreaterThanOrEqual(1);
    }
  });
  it('packs have 5 cards', () => {
    const rng = mulberry32(2);
    expect(rollPack(rng, 1)).toHaveLength(5);
  });
  it('merge makes next rarity and keeps 20-60% of levels', () => {
    const rng = mulberry32(3);
    const cards: MobCard[] = Array.from({ length: 5 }, () => ({ ...rollMob(rng, 1), rarity: 2, level: 6 } as MobCard));
    const r = mergeMobs(cards, rng, 1);
    expect(r.card.rarity).toBe(3);
    expect(r.keep).toBeGreaterThanOrEqual(0.2);
    expect(r.keep).toBeLessThanOrEqual(0.6);
  });
});

describe('match', () => {
  it('one land per turn and lands pay for mobs', () => {
    const rng = mulberry32(7);
    const p = newPlayer(rng);
    let s = createMatch({ seed: 1, playerDeck: toPlayCards(deckList(p, activeDeck(p))), botDeck: toPlayCards(buildBotDeck(rng, 1, { species: ['goblin'] })), first: 0 });
    const lands = s.sides[0].hand.filter((c) => c.type === 'land');
    expect(lands.length).toBeGreaterThanOrEqual(2);
    s = playLand(s, 0, lands[0].id);
    const again = playLand(s, 0, lands[1].id);
    expect(again).toBe(s); // second land refused
    expect(s.sides[0].lands).toHaveLength(1);
    expect(canAfford(s.sides[0], { generic: 1, species: null, pips: 0 })).toBe(true);
    expect(canAfford(s.sides[0], { generic: 1, species: null, pips: 1 })).toBe(false);
  });

  function playOut(seed: number, tierA: BotTier, tierB: BotTier, levelA = 1, levelB = 1): MatchState {
    const rng = mulberry32(seed);
    const a = toPlayCards(buildBotDeck(rng, levelA, { budget: 60 }));
    const b = toPlayCards(buildBotDeck(rng, levelB, { budget: 60 }));
    let s = createMatch({ seed, playerDeck: a, botDeck: b });
    for (let guard = 0; guard < 80 && !s.result; guard++) {
      const side = s.active;
      const tier = side === 0 ? tierA : tierB;
      s = botTurn(s, side, rng, tier);
      if (s.phase === 'block') s = resolveCombat(s, botBlocks(s, (1 - side) as 0 | 1, rng, side === 0 ? tierB : tierA));
      if (s.result) break;
      s = endTurn(s);
    }
    return s;
  }

  it('bot vs bot matches finish in a sensible number of turns', () => {
    let totalRounds = 0;
    for (let i = 0; i < 40; i++) {
      const s = playOut(100 + i, 2, 2);
      expect(s.result).not.toBeNull();
      totalRounds += Math.ceil(s.turn / 2);
    }
    const avg = totalRounds / 40;
    expect(avg).toBeGreaterThan(4);
    expect(avg).toBeLessThan(14);
  });

  it('smarter bot with better cards usually wins', () => {
    let wins = 0;
    for (let i = 0; i < 40; i++) if (playOut(500 + i, 4, 1, 15, 1).result?.winner === 0) wins++;
    expect(wins).toBeGreaterThan(26);
  });

  it('cast a mob after playing a matching land', () => {
    const rng = mulberry32(9);
    const p = newPlayer(rng);
    let s = createMatch({ seed: 3, playerDeck: toPlayCards(deckList(p, activeDeck(p))), botDeck: toPlayCards(buildBotDeck(rng, 1)), first: 0 });
    for (let t = 0; t < 8 && s.sides[0].units.length === 0; t++) {
      if (s.active === 0) {
        const land = s.sides[0].hand.find((c) => c.type === 'land');
        if (land) s = playLand(s, 0, land.id);
        for (const c of s.sides[0].hand) s = castCard(s, 0, c.id);
      }
      s = endTurn(s);
    }
    expect(s.sides[0].units.length).toBeGreaterThan(0);
  });
});

describe('player', () => {
  it('starter deck is legal and fits the first fight', () => {
    const p = newPlayer(mulberry32(4));
    const d = deckList(p, activeDeck(p));
    expect(deckProblems(d)).toEqual([]);
    expect(fightProblems(d, CHAPTERS[0].fights[0])).toEqual([]);
  });
  it('auto-build makes a legal deck for every chapter 1 fight', () => {
    const p = newPlayer(mulberry32(8));
    for (const rule of CHAPTERS[0].fights) {
      const d = deckList(p, autoBuild(p, rule));
      expect(deckProblems(d)).toEqual([]);
      expect(fightProblems(d, rule)).toEqual([]);
    }
  });
  it('tapper earns hype, level-ups give sparks, coins only from story', () => {
    let p = newPlayer(mulberry32(10));
    for (let i = 0; i < 30; i++) p = tap(p);
    expect(p.coins).toBe(0);
    const sparks = p.sparks;
    p = buyTapUpgrade(p)!.state;
    expect(p.sparks).toBeGreaterThan(sparks);
    expect(buyPack(p, mulberry32(1))).toBeNull();
    const r = battleReward(p, true, 'story', mulberry32(2), 0, 0);
    expect(r.coins).toBeGreaterThan(100);
    p = applyBattle(p, r, true, 'story', 0, 0).state;
    expect(fightUnlocked(p, 0, 1)).toBe(true);
    expect(battleReward(p, true, 'practice', mulberry32(2)).coins).toBe(0);
  });
  it('recycle gives dust and xp levels up', () => {
    const p = newPlayer(mulberry32(11));
    const r = recycleCards(p, [p.collection[0].id]);
    expect(r.dust).toBeGreaterThan(0);
    expect(addXp(p, 1000).state.level).toBeGreaterThan(1);
  });
  it('auto-merge refuses merges that would break a deck, and merges spares', () => {
    const rng = mulberry32(9);
    const p = newPlayer(rng);
    // Starter has exactly enough goblins and humans for the species-only fights: no safe merges.
    expect(planAutoMerge(p).plan.length).toBe(0);
    const gobs = p.collection.filter((c) => c.type === 'mob' && c.rarity === 0 && c.id && (c as MobCard).creature && true) as MobCard[];
    expect(mergeSafety(p, gobs.slice(0, 5).map((c) => c.id)).ok).toBe(false);
    // Give 15 spare common goblins: some merges become safe, and every deck stays full.
    const extra = Array.from({ length: 15 }, () => { const m = rollMob(rng, 1, { species: 'goblin', maxRarity: 0 }); m.rarity = 0; return m; });
    const rich = { ...p, collection: [...p.collection, ...extra] };
    const plan = planAutoMerge(rich).plan;
    expect(plan.length).toBeGreaterThan(0);
    const res = autoMerge(rich, rng);
    expect(res.cards.length).toBe(plan.length);
    expect(deckList(res.state, activeDeck(res.state)).cards.length).toBeGreaterThanOrEqual(CARDS_PER_DECK);
    expect(planAutoMerge(res.state).plan.length).toBe(0);
  });
  it('species fights you cannot build get a legal rental deck, and first clear gifts that species', () => {
    const rng = mulberry32(4);
    const p = newPlayer(rng);
    const critterFight = CHAPTERS[1].fights[1];
    expect(critterFight.species).toEqual(['critter']);
    expect(canFillDeck(p, critterFight)).toBe(false);
    CHAPTERS.forEach((ch) => ch.fights.forEach((f) => {
      const d = rentalDeck(rng, f);
      expect([...deckProblems(d), ...fightProblems(d, f)]).toEqual([]);
    }));
    const r = battleReward(p, true, 'story', rng, 1, 1);
    const gift = r.packs.flat();
    expect(gift.length).toBe(SPECIES_GIFT);
  });
});

describe('playtest fixes', () => {
  it('auto-build keeps to at most 2 species when it can fill a deck', () => {
    const rng = mulberry32(21);
    let p = { ...newPlayer(rng), coins: 3000, level: 6 };
    for (let i = 0; i < 10; i++) p = buyPack(p, rng)!.state;
    const list = deckList(p, autoBuild(p));
    const species = new Set(list.cards.filter((c) => c.type === 'mob').map((c) => (c as MobCard).creature).map((id) => CREATURE_BY_ID[id].species));
    expect(species.size).toBeLessThanOrEqual(2);
    expect(Object.keys(list.lands).length).toBeLessThanOrEqual(2);
    expect(deckProblems(list)).toEqual([]);
  });
  it('bosses are Uncommon early and arrive a few draws in, not in the opening hand', () => {
    const rng = mulberry32(3);
    const rule = CHAPTERS[1].fights[5];
    const boss = bossCard(rng, rule)!;
    expect(boss.rarity).toBe(1);
    const s = createMatch({ seed: 5, playerDeck: toPlayCards(buildBotDeck(rng, 3)), botDeck: botMatchDeck(rng, rule), botStartsWith: boss });
    expect(s.sides[1].hand.some((c) => c.id === boss.id)).toBe(false);
    expect(s.sides[1].deck[BOSS_DRAW].id).toBe(boss.id);
  });
  it('boss loaner decks are leveled above the bot and every story win gives Dust', () => {
    const rng = mulberry32(9);
    const rule = CHAPTERS[2].fights[5];
    const loaner = rentalDeck(rng, rule);
    const mobs = loaner.cards.filter((c) => c.type === 'mob') as MobCard[];
    expect(mobs.every((c) => c.level === Math.min(10, foeCardLevel(rule.foeLevel) + 3))).toBe(true);
    expect(deckProblems(loaner)).toEqual([]);
    const p = newPlayer(rng);
    const r = battleReward(p, true, 'story', rng, 0, 0);
    expect(r.dust).toBeGreaterThan(0);
    expect(applyBattle(p, r, true, 'story', 0, 0).state.dust).toBe(r.dust);
  });
  it('early floors give the bot less life', () => {
    expect(foeLife(0)).toBeLessThan(foeLife(4));
    const rng = mulberry32(1);
    const s = createMatch({ seed: 1, playerDeck: toPlayCards(buildBotDeck(rng, 1)), botDeck: toPlayCards(buildBotDeck(rng, 1)), botLife: foeLife(0) });
    expect(s.sides[1].life).toBe(foeLife(0));
  });
  it('the player who goes second draws an extra card', () => {
    const rng = mulberry32(2);
    const s = createMatch({ seed: 2, playerDeck: toPlayCards(buildBotDeck(rng, 1)), botDeck: toPlayCards(buildBotDeck(rng, 1)), first: 0 });
    expect(s.sides[0].hand.length).toBe(7);
    expect(s.sides[1].hand.length).toBe(8);
  });
  it('Sparks: daily gift once a day, slow trickle, capped level-up Sparks', () => {
    const t0 = new Date(2026, 0, 1, 9).getTime();
    let p = newPlayer(mulberry32(4), t0);
    const start = p.sparks;
    expect(collectSparks(p, t0 + 1000).daily).toBe(0); // same day as the save was made
    const later = collectSparks(p, t0 + 2 * TRICKLE_MS + 5);
    expect(later.trickle).toBe(2);
    const nextDay = collectSparks(later.state, t0 + 24 * 3600 * 1000);
    expect(nextDay.daily).toBe(DAILY_SPARKS);
    expect(nextDay.trickle).toBe(TRICKLE_CAP);
    p = { ...p, hype: 1e12 };
    let got = 0;
    for (let i = 0; i < 20; i++) { const r = buyTapUpgrade(p, t0)!; got += r.sparks; p = r.state; }
    expect(got).toBe(UPGRADE_SPARKS_PER_DAY);
    expect(p.sparks).toBe(start + UPGRADE_SPARKS_PER_DAY);
  });
  it('Floor 6 exists and boss rematches pay a bonus', () => {
    expect(CHAPTERS.length).toBe(6);
    const rng = mulberry32(6);
    let p = newPlayer(rng);
    p = { ...p, storyBeaten: [fightKey(0, 5)] };
    const normal = battleReward(p, true, 'story', rng, 0, 5);
    const rematch = battleReward(p, true, 'story', rng, 0, 5, true);
    expect(rematch.coins).toBeGreaterThan(normal.coins);
    expect(rematch.dust).toBeGreaterThan(normal.dust);
    expect(rematchRule(CHAPTERS[0].fights[5]).foeLevel).toBeGreaterThan(CHAPTERS[0].fights[5].foeLevel);
  });
});
