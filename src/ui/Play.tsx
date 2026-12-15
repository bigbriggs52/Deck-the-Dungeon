import { useState } from 'react';
import { CHAPTERS, foeLife, rematchRule, FightRule, RARITIES, SPARKS_PER_FIGHT, SPECIES } from '../game/data';
import { BOT_TIER_TEXT, botMatchDeck, botTier, bossCard, buildBotDeck } from '../game/bot';
import { createMatch, deckProblems, fightProblems, MatchState, toPlayCards } from '../game/match';
import { SPECIES_GIFT, activeDeck, autoBuild, canFillDeck, deckList, fightKey, fightUnlocked, offerLoaner, payFight, rentalDeck, saveDeck } from '../game/player';
import { CREATURE_BY_ID } from '../game/data';
import jokes from '../content/jokes.json';
import { MatchView } from './MatchView';
import { currentTutorialStep } from './Tutorial';
import { Icon, uiImage } from './Icon';
import { useStore } from './store';

export interface MatchSetup {
  mode: 'practice' | 'story';
  tutorial?: boolean;
  rematch?: boolean;
  botLevel: number;
  chapter: number;
  fight: number;
  state: MatchState;
}

export function ruleText(rule: FightRule): string[] {
  const out = [`Rarity points: up to ${rule.budget}`];
  if (rule.species) out.push(`Only ${rule.species.map((s) => SPECIES[s].name).join(' and ')}`);
  if (rule.maxRarity !== undefined) out.push(`Nothing above ${RARITIES[rule.maxRarity].name}`);
  if (rule.maxSpecies) out.push(`At most ${rule.maxSpecies} species`);
  return out;
}

export function Play({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { player, update, toast } = useStore();
  const [match, setMatch] = useState<MatchSetup | null>(null);
  const [prep, setPrep] = useState<{ chapter: number; fight: number } | null>(null);
  const [practiceLevel, setPracticeLevel] = useState(player.level);
  const tutorialFight = currentTutorialStep(player)?.id === 'battle';

  const deck = activeDeck(player);
  const list = deckList(player, deck);
  const problems = deckProblems(list);

  const startStory = (chapter: number, fight: number, rental = false, rematch = false) => {
    const base = CHAPTERS[chapter].fights[fight];
    const rule = rematch ? rematchRule(base) : base;
    const issues = rental ? [] : [...deckProblems(list), ...fightProblems(list, rule)];
    if (issues.length) { toast(issues[0], 'bad'); return; }
    const free = tutorialFight && chapter === 0 && fight === 0;
    if (!free && player.sparks < SPARKS_PER_FIGHT) { toast(`You need ${SPARKS_PER_FIGHT} Sparks. Level up your tapper or managers on Home to get more.`, 'bad'); onNavigate('home'); return; }
    if (!free) update(payFight);
    const rng = Math.random;
    const boss = bossCard(rng, rule);
    const state = createMatch({
      seed: Math.floor(Math.random() * 2 ** 31), playerDeck: toPlayCards(rental ? rentalDeck(rng, rule) : list), botDeck: botMatchDeck(rng, rule),
      playerName: 'You', botName: boss ? CREATURE_BY_ID[rule.boss!].name : rule.name.replace(/^.*?: /, ''), botStartsWith: boss,
      first: free ? 0 : undefined, botLife: rematch ? 25 : foeLife(chapter),
    });
    setPrep(null);
    setMatch({ mode: 'story', botLevel: rule.foeLevel, chapter, fight, state, tutorial: free, rematch });
  };

  const startPractice = () => {
    if (problems.length) { toast(problems[0], 'bad'); onNavigate('decks'); return; }
    const rng = Math.random;
    const state = createMatch({ seed: Math.floor(Math.random() * 2 ** 31), playerDeck: toPlayCards(list), botDeck: toPlayCards(buildBotDeck(rng, practiceLevel)), botName: `Practice Bot Lv${practiceLevel}` });
    setMatch({ mode: 'practice', botLevel: practiceLevel, chapter: 0, fight: 0, state });
  };

  if (match) return <MatchView setup={match} onExit={() => setMatch(null)} />;

  const prepRule = prep ? CHAPTERS[prep.chapter].fights[prep.fight] : null;
  const prepIssues = prepRule ? [...problems, ...fightProblems(list, prepRule)] : [];
  const needRental = prepRule ? !canFillDeck(player, prepRule) : false;
  const loaner = prep ? offerLoaner(player, prep.chapter, prep.fight) : false;

  return (
    <div className="screen play">
      <div className="sparks-bar">
        <Icon name="icon-mojo" emoji="⚡" size={22} /> <b>{player.sparks}</b> Sparks · each story fight costs {SPARKS_PER_FIGHT}
      </div>
      <h3 className="section-title">Story mode</h3>
      <div className="list">
        {CHAPTERS.map((ch, ci) => {
          const unlocked = fightUnlocked(player, ci, 0);
          const cleared = player.storyBeaten.includes(fightKey(ci, ch.fights.length - 1));
          return (
            <div key={ch.id} className={`chapter ${unlocked ? '' : 'locked'}`}>
              {uiImage(`chapter-${ch.id}`) && <img className="chapter-banner" src={uiImage(`chapter-${ch.id}`)!} alt="" />}
              <div className="chapter-head">
                <div>
                  <div className="row-name">{!unlocked && <Icon name="icon-lock" emoji="🔒" size={18} />} {ch.name}</div>
                  <div className="row-detail">{ch.blurb}</div>
                </div>
                {cleared && <span className="badge good">Cleared</span>}
              </div>
              {unlocked && (
                <div className="fights">
                  {ch.fights.map((f, fi) => {
                    const open = fightUnlocked(player, ci, fi);
                    const beaten = player.storyBeaten.includes(fightKey(ci, fi));
                    const isBoss = fi === ch.fights.length - 1;
                    return (
                      <button key={fi} data-tut={ci === 0 && fi === 0 ? 'battle' : undefined} className={`fight ${beaten ? 'beaten' : ''} ${open && !beaten ? 'current' : ''} ${isBoss ? 'boss' : ''}`} disabled={!open} onClick={() => setPrep({ chapter: ci, fight: fi })}>
                        <span className="fight-icon">{isBoss ? <Icon name="icon-crown" emoji="👑" size={24} /> : beaten ? <Icon name="icon-check" emoji="✅" size={24} /> : open ? <Icon name="icon-battle" emoji="⚔️" size={24} /> : <Icon name="icon-lock" emoji="🔒" size={20} />}</span>
                        <span className="fight-main"><b>{f.name}</b><small>{ruleText(f).join(' · ')}</small></span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h3 className="section-title">Practice <span className="muted">no Sparks needed, no coins earned</span></h3>
      <div className="practice">
        <label>Bot level: <b>{practiceLevel}</b></label>
        <input type="range" min={1} max={30} value={practiceLevel} onChange={(e) => setPracticeLevel(Number(e.target.value))} />
        <div className="muted small">{BOT_TIER_TEXT[botTier(practiceLevel)]}</div>
        <button className="btn big" onClick={startPractice}>Practice match</button>
      </div>

      <h3 className="section-title">PvP</h3>
      <div className="pvp-soon">
        <div className="pvp-emoji"><Icon name="icon-pvp" emoji="🥊" size={56} /></div>
        <div>{jokes.pvpComingSoon}</div>
      </div>

      {prep && prepRule && (
        <div className="modal-bg" onClick={() => setPrep(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{prepRule.name}</h2>
            <div className="rules">{ruleText(prepRule).map((r) => <div key={r}>{r}</div>)}</div>
            <p className="muted">Opponent: {prepRule.foe.map((s) => SPECIES[s].name).join(' and ')}, level {prepRule.foeLevel}. Their life: {foeLife(prep.chapter)}. {prepRule.boss ? `${CREATURE_BY_ID[prepRule.boss].name} shows up a few turns in.` : ''}</p>
            <p>Deck: <b>{deck.name}</b> · {list.cards.length} cards · {list.cards.reduce((s, c) => s + RARITIES[c.rarity].points, 0)} rarity pts</p>
            {needRental ? (
              <div className="rental-note small">
                <b>You don't have enough cards for this fight yet.</b> Borrow the loaner deck{prepRule.species ? ` of ${prepRule.species.map((s) => SPECIES[s].name).join(' and ')}` : ''} instead.
                {prepRule.species && !player.storyBeaten.includes(fightKey(prep.chapter, prep.fight)) ? ` Win it and you keep ${SPECIES_GIFT} ${prepRule.species.map((s) => SPECIES[s].name).join(' and ')} cards to start your own.` : ''}
              </div>
            ) : (
              <>
                {loaner && <div className="rental-note small"><b>{prepRule.boss ? 'Boss fight.' : 'Tough one?'}</b> Borrow the loaner deck. Its cards are leveled up to beat this fight.</div>}
                {prepIssues.length > 0 && <div className="warn small">{prepIssues.map((x) => <div key={x}>{x}</div>)}</div>}
              </>
            )}
            <div className="detail-actions">
              {loaner && (
                <button className={`btn ${needRental ? 'big' : ''}`} onClick={() => startStory(prep.chapter, prep.fight, true)}>
                  Fight with the loaner deck · <Icon name="icon-mojo" emoji="⚡" size={18} /> {SPARKS_PER_FIGHT}
                </button>
              )}
              {prepIssues.length > 0 && !needRental && (
                <button className="btn" onClick={() => {
                  const name = `For ${prepRule.name.replace(/^.*?: /, '')}`.slice(0, 24);
                  const existing = player.decks.find((x) => x.name === name);
                  const built = autoBuild(player, prepRule, existing);
                  const d = { ...built, name };
                  update((p) => ({ ...saveDeck(p, p.decks.length >= 5 && !existing ? { ...d, id: p.activeDeck } : d), activeDeck: p.decks.length >= 5 && !existing ? p.activeDeck : d.id }));
                  toast('Built a deck that fits this fight and made it your active deck.', 'good');
                }}>Auto-build a deck for this fight</button>
              )}
              <button className={`btn ${needRental ? 'ghost' : 'big'}`} disabled={prepIssues.length > 0} onClick={() => startStory(prep.chapter, prep.fight)}>
                Fight · {tutorialFight && prep.chapter === 0 && prep.fight === 0 ? 'free' : <><Icon name="icon-mojo" emoji="⚡" size={18} /> {SPARKS_PER_FIGHT}</>}
              </button>
              {prepRule.boss && player.storyBeaten.includes(fightKey(prep.chapter, prep.fight)) && (
                <button className="btn" disabled={prepIssues.length > 0} onClick={() => startStory(prep.chapter, prep.fight, false, true)}>
                  Rematch (level {rematchRule(prepRule).foeLevel}, bonus coins and Dust) · <Icon name="icon-mojo" emoji="⚡" size={18} /> {SPARKS_PER_FIGHT}
                </button>
              )}
              <button className="btn ghost" onClick={() => setPrep(null)}>Back</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
