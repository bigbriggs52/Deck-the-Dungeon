import { useMemo, useState } from 'react';
import { CHAPTERS, MAP_BY_ID } from '../game/data';
import { Card, cardText } from '../game/cards';
import { chooseBotPlays } from '../game/bot';
import {
  MatchState, Play as PlayT, TURNS, canPlay, effectiveCost, isHiddenFrom, isMapRevealed, mapLeader, mapPower, mojoLeft,
  resolveTurn, retreat, unitPower,
} from '../game/match';
import { BattleReward, applyBattle, battleReward } from '../game/player';
import jokes from '../content/jokes.json';
import { Art, CardView } from './CardView';
import type { MatchSetup } from './Play';
import { useStore } from './store';
import { MATCH_COACH } from './Tutorial';
import { Icon, uiImage } from './Icon';

export function MatchView({ setup, onExit }: { setup: MatchSetup; onExit: () => void }) {
  const { player, update, toast } = useStore();
  const [state, setState] = useState<MatchState>(setup.state);
  const [pending, setPending] = useState<PlayT[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [events, setEvents] = useState<string[]>(setup.state.lastEvents);
  const [inspect, setInspect] = useState<Card | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [reward, setReward] = useState<{ r: BattleReward; outcome: string; line: string } | null>(null);
  const [confirmRetreat, setConfirmRetreat] = useState(false);
  const [coachHidden, setCoachHidden] = useState(0);

  const hand = state.sides[0].hand;
  const mojo = mojoLeft(state, 0, pending);
  const pendingIds = new Set(pending.map((p) => p.cardId));

  const finishMatch = (s: MatchState) => {
    if (!s.result) return;
    const won = s.result.winner === 0;
    const outcome = s.result.retreated === 0 ? 'retreat' : s.result.winner === 'draw' ? 'draw' : won ? 'win' : 'loss';
    const storyClear = setup.mode === 'story' && won && setup.battle === 5;
    const r = battleReward(player, outcome, setup.mode, Math.random, storyClear);
    const advance = setup.mode === 'story' && won && setup.chapter === player.storyProgress.chapter && setup.battle === player.storyProgress.battle;
    let gained = 0;
    update((p) => { const res = applyBattle(p, r, won, advance); gained = res.levelsGained; return res.state; });
    setTimeout(() => { if (gained) toast(`Level up! The bots just got a little smarter, and your luck got better.`, 'good'); }, 50);
    const lines = outcome === 'win' ? jokes.winLines : outcome === 'draw' ? jokes.drawLines : jokes.lossLines;
    setReward({ r, outcome, line: lines[Math.floor(Math.random() * lines.length)] });
  };

  const tapMap = (i: number) => {
    if (!selected || state.result) return;
    const err = canPlay(state, 0, pending, selected, i);
    if (err) { toast(err, 'bad'); return; }
    setPending([...pending, { cardId: selected, map: i }]);
    setSelected(null);
  };

  const endTurn = () => {
    const botPlays = chooseBotPlays(state, 1, setup.botLevel, Math.random);
    const next = resolveTurn(state, [pending, botPlays]);
    setState(next);
    setPending([]);
    setSelected(null);
    setEvents(next.lastEvents);
    if (next.result) finishMatch(next);
  };

  const doRetreat = () => {
    const next = retreat(state, 0);
    setState(next);
    finishMatch(next);
  };

  const chapter = setup.chapter !== undefined ? CHAPTERS[setup.chapter] : null;
  const title = setup.tutorial ? 'Tutorial Battle' : chapter ? `${chapter.name.split(':')[0]} · ${setup.battle === 5 ? 'BOSS' : `Battle ${(setup.battle ?? 0) + 1}`}` : `Practice · Bot Lv${setup.botLevel}`;

  const selectedCard = useMemo(() => hand.find((c) => c.id === selected) ?? null, [hand, selected]);

  return (
    <div className="match">
      <div className="match-top">
        <button className="btn small ghost" onClick={() => (state.result ? onExit() : setConfirmRetreat(true))}>{state.result ? 'Exit' : 'Retreat'}</button>
        <div className="match-title">{title}</div>
        <div className="turn">Turn {Math.min(state.turn, TURNS)}/{TURNS}</div>
      </div>
      <div className="opp-bar">
        <span>{state.sides[1].name}</span>
        <span className="muted small">🂠 {state.sides[1].hand.length} in hand</span>
      </div>

      <div className="maps">
        {state.maps.map((m, i) => {
          const revealed = isMapRevealed(state, i);
          const def = MAP_BY_ID[m.id];
          const myPow = mapPower(state, i, 0);
          const hidden = isHiddenFrom(state, i, 0, 1);
          const theirPow = hidden ? '?' : mapPower(state, i, 1);
          const leader = mapLeader(state, i);
          const myPending = pending.filter((p) => p.map === i).map((p) => hand.find((c) => c.id === p.cardId)!).filter(Boolean);
          const canDrop = selected ? canPlay(state, 0, pending, selected, i) === null : false;
          return (
            <div key={i} className={`map-col ${canDrop ? 'droppable' : ''}`} onClick={() => tapMap(i)}>
              <div className="slots opp">
                {Array.from({ length: 4 }).map((_, k) => {
                  const u = m.units[1][k];
                  if (!u) return <div key={k} className="slot" />;
                  if (hidden) return <div key={k} className="slot unit facedown"><Icon name="icon-hidden" emoji="🎥" size={30} /></div>;
                  return (
                    <div key={k} className="slot unit" onClick={(e) => { e.stopPropagation(); setInspect(u.card); }}>
                      <Art card={u.card} /><span className="unit-pow">{unitPower(state, i, u)}</span>
                    </div>
                  );
                })}
              </div>
              <div className={`map-tile ${revealed ? '' : 'unrevealed'} ${revealed && uiImage(`map-${m.id}`) ? 'has-art' : ''} ${leader === 0 ? 'lead-me' : leader === 1 ? 'lead-them' : ''}`} style={revealed && uiImage(`map-${m.id}`) ? { backgroundImage: `url(${uiImage(`map-${m.id}`)})` } : undefined}>
                <div className="map-pow them">{theirPow}</div>
                <div className="map-name">{revealed ? def.name : `Reveals turn ${i + 1}`}</div>
                {revealed && <div className="map-text">{m.id === 'mimiccloset' ? `Copying: ${MAP_BY_ID[m.effective].text}` : def.text}</div>}
                {m.tricks[0] && <div className="trick-flag"><Icon name="icon-trick" emoji="🪤" size={14} /> your Trick</div>}
                {m.tricks[1] && <div className="trick-flag them"><Icon name="icon-trick" emoji="🪤" size={14} /> enemy Trick</div>}
                <div className="map-pow me">{myPow}</div>
              </div>
              <div className="slots mine">
                {Array.from({ length: 4 }).map((_, k) => {
                  const u = m.units[0][k];
                  if (u) return (
                    <div key={k} className="slot unit" onClick={(e) => { e.stopPropagation(); setInspect(u.card); }}>
                      <Art card={u.card} /><span className="unit-pow">{unitPower(state, i, u)}</span>
                    </div>
                  );
                  const pc = myPending[k - m.units[0].length];
                  if (pc) return (
                    <div key={k} className="slot unit pending" onClick={(e) => { e.stopPropagation(); setPending(pending.filter((p) => p.cardId !== pc.id)); }}>
                      <Art card={pc} /><span className="unit-pow">↩</span>
                    </div>
                  );
                  return <div key={k} className="slot" />;
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="events" onClick={() => setShowLog(true)}>
        {events.slice(-3).map((e, i) => <div key={i}>{e}</div>)}
        {!events.length && <div className="muted">Pick a card, then tap a map to play it.</div>}
      </div>

      <div className="hand-bar">
        <div className="mojo">{uiImage('icon-mojo') && <img className="mojo-img" src={uiImage('icon-mojo')!} alt="" />}<span className="mojo-num">{mojo}</span><small>Mojo</small></div>
        <div className="hand">
          {hand.filter((c) => !pendingIds.has(c.id)).map((c) => {
            const cheapest = Math.min(...state.maps.map((_, i) => effectiveCost(state, c, i)));
            return (
              <CardView key={c.id} card={c} size="sm" selected={selected === c.id} dim={cheapest > mojo}
                onClick={() => setSelected(selected === c.id ? null : c.id)} />
            );
          })}
        </div>
        <button className="btn end-turn" disabled={!!state.result} onClick={endTurn}>{pending.length ? 'Play!' : 'End turn'}</button>
      </div>
      {setup.tutorial && !state.result && MATCH_COACH[state.turn] && coachHidden !== state.turn && (
        <div className="coach" onClick={() => setCoachHidden(state.turn)}>
          <b>Coach:</b> {MATCH_COACH[state.turn]} <span className="muted small">(tap to hide)</span>
        </div>
      )}
      {selectedCard && <div className="selected-info">{cardText(selectedCard)} <button className="link" onClick={() => setInspect(selectedCard)}>details</button></div>}

      {inspect && (
        <div className="modal-bg" onClick={() => setInspect(null)}>
          <div className="modal center" onClick={(e) => e.stopPropagation()}>
            <CardView card={inspect} size="lg" />
            <button className="btn" onClick={() => setInspect(null)}>Close</button>
          </div>
        </div>
      )}
      {showLog && (
        <div className="modal-bg" onClick={() => setShowLog(false)}>
          <div className="modal log" onClick={(e) => e.stopPropagation()}>
            <h3>Match log</h3>
            <div className="log-lines">{state.log.slice().reverse().map((l, i) => <div key={i} className={l.startsWith('—') ? 'log-turn' : ''}>{l}</div>)}</div>
            <button className="btn" onClick={() => setShowLog(false)}>Close</button>
          </div>
        </div>
      )}
      {confirmRetreat && !state.result && (
        <div className="modal-bg" onClick={() => setConfirmRetreat(false)}>
          <div className="modal center" onClick={(e) => e.stopPropagation()}>
            <h3>Retreat?</h3>
            <p>You'll lose this match but still get a small reward.</p>
            <button className="btn danger" onClick={() => { setConfirmRetreat(false); doRetreat(); }}>Retreat</button>
            <button className="btn ghost" onClick={() => setConfirmRetreat(false)}>Keep fighting</button>
          </div>
        </div>
      )}
      {reward && (
        <div className="modal-bg">
          <div className="modal center result">
            <div className="result-emoji">{reward.outcome === 'win' ? <Icon name="icon-trophy" emoji="🏆" size={96} /> : reward.outcome === 'draw' ? <Icon name="icon-draw" emoji="🤝" size={96} /> : <Icon name="icon-defeat" emoji="💀" size={96} />}</div>
            <h2>{reward.outcome === 'win' ? 'Victory!' : reward.outcome === 'draw' ? 'Draw!' : reward.outcome === 'retreat' ? 'Retreated' : 'Defeat'}</h2>
            <p className="muted">{reward.line}</p>
            {state.result && <p>Maps: {state.result.maps[0]} – {state.result.maps[1]}</p>}
            <div className="reward-list">
              <span><Icon name="icon-coin" emoji="🪙" /> +{reward.r.coins}</span>
              <span><Icon name="icon-xp" emoji="⭐" /> +{reward.r.xp} XP</span>
              {reward.r.freeSpins > 0 && <span><Icon name="icon-free-spin" emoji="🎰" /> +{reward.r.freeSpins} free spin</span>}
              {reward.r.packs.length > 0 && <span><Icon name="icon-pack" emoji="📦" /> Epic pack added to your collection</span>}
            </div>
            {reward.r.note.map((n) => <p key={n} className="good">{n}</p>)}
            <button className="btn big" onClick={onExit}>Continue</button>
            <button className="btn ghost" onClick={() => setReward(null)}>View board</button>
          </div>
        </div>
      )}
    </div>
  );
}
