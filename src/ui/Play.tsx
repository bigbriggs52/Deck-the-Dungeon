import { useState } from 'react';
import { CHAPTERS } from '../game/data';
import { BOT_TIER_TEXT, botTier, buildBotDeck, chapterBotLevel } from '../game/bot';
import { createMatch, deckProblems, MatchState } from '../game/match';
import { activeDeck, deckCards } from '../game/player';
import jokes from '../content/jokes.json';
import { MatchView } from './MatchView';
import { currentTutorialStep } from './Tutorial';
import { Icon, uiImage } from './Icon';
import { useStore } from './store';

export interface MatchSetup {
  mode: 'practice' | 'story';
  tutorial?: boolean;
  botLevel: number;
  chapter?: number;
  battle?: number;
  state: MatchState;
}

const BATTLE_NAMES = ['Warm-up', 'Rookie Rumble', 'Midway Mayhem', 'Plot Twist', 'The Gauntlet', 'BOSS'];

export function Play({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { player, toast } = useStore();
  const [match, setMatch] = useState<MatchSetup | null>(null);
  const [practiceLevel, setPracticeLevel] = useState(player.level);

  const deck = deckCards(player, activeDeck(player));
  const problems = deckProblems(deck);

  const start = (mode: 'practice' | 'story', botLevel: number, chapter?: number, battle?: number, tutorial = false) => {
    if (problems.length) { toast(problems[0], 'bad'); onNavigate('decks'); return; }
    const rng = Math.random;
    const ch = chapter !== undefined ? CHAPTERS[chapter] : undefined;
    const isBoss = battle === 5;
    const botDeck = buildBotDeck(rng, botLevel, { species: ch?.theme, boss: isBoss ? ch?.boss : undefined });
    const state = createMatch({
      seed: Math.floor(Math.random() * 2 ** 31),
      playerDeck: deck,
      botDeck,
      playerLevel: player.level,
      playerName: 'You',
      botName: tutorial ? 'Training Dummy' : ch ? (isBoss ? ch.boss.name.split(',')[0] : `${ch.name.split(': ')[1]} Bot`) : `Practice Bot Lv${botLevel}`,
      fixedMap: ch?.fixedMap,
    });
    setMatch({ mode, botLevel, chapter, battle, state, tutorial });
  };

  if (match) return <MatchView setup={match} onExit={() => setMatch(null)} />;

  const prog = player.storyProgress;

  return (
    <div className="screen play">
      {currentTutorialStep(player)?.id === 'battle' && (
        <button data-tut="battle" className="btn big" onClick={() => start('practice', 1, undefined, undefined, true)}>Tutorial Battle</button>
      )}
      <h3 className="section-title">Story mode</h3>
      <div className="list">
        {CHAPTERS.map((ch, ci) => {
          const unlocked = ci <= prog.chapter;
          const done = ci < prog.chapter;
          return (
            <div key={ch.id} className={`chapter ${unlocked ? '' : 'locked'}`}>
              {uiImage(`chapter-${ch.id}`) && <img className="chapter-banner" src={uiImage(`chapter-${ch.id}`)!} alt="" />}
              <div className="chapter-head">
                <div>
                  <div className="row-name">{!unlocked && <Icon name="icon-lock" emoji="🔒" size={18} />} {ch.name}</div>
                  <div className="row-detail">{ch.blurb}</div>
                </div>
                {done && <span className="badge good">Cleared</span>}
              </div>
              {unlocked && (
                <div className="battles">
                  {BATTLE_NAMES.map((b, bi) => {
                    const beaten = done || bi < prog.battle;
                    const current = !done && bi === prog.battle;
                    return (
                      <button key={b} className={`battle ${beaten ? 'beaten' : ''} ${current ? 'current' : ''} ${bi === 5 ? 'boss' : ''}`} disabled={!beaten && !current}
                        onClick={() => start('story', chapterBotLevel(ch, bi), ci, bi)}>
                        <span>{bi === 5 ? <Icon name="icon-crown" emoji="👑" size={22} /> : beaten ? <Icon name="icon-check" emoji="✅" size={22} /> : current ? <Icon name="icon-battle" emoji="⚔️" size={22} /> : '·'}</span>
                        <small>{b}</small>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h3 className="section-title">Practice</h3>
      <div className="practice">
        <label>Bot level: <b>{practiceLevel}</b></label>
        <input type="range" min={1} max={50} value={practiceLevel} onChange={(e) => setPracticeLevel(Number(e.target.value))} />
        <div className="muted small">{BOT_TIER_TEXT[botTier(practiceLevel)]}</div>
        <button className="btn big" onClick={() => start('practice', practiceLevel)}>Practice match</button>
      </div>

      <h3 className="section-title">PvP</h3>
      <div className="pvp-soon">
        <div className="pvp-emoji"><Icon name="icon-pvp" emoji="🥊" size={56} /></div>
        <div>{jokes.pvpComingSoon}</div>
      </div>
      {problems.length > 0 && <p className="warn">Your active deck isn't ready: {problems[0]}</p>}
    </div>
  );
}
