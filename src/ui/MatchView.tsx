import { useEffect, useRef, useState } from 'react';
import { SPECIALS, SPECIES, SPECIES_LIST } from '../game/data';
import { PlayCard, cardName, cardText, creatureOf } from '../game/cards';
import { botBlocks, botTier, botTurn, botMain } from '../game/bot';
import {
  MatchState, Side, TargetInfo, Unit, availableMana, canAttackWith, canBlockWith, canCast, canPlayLand, canUseSpecial,
  attackRisk, foeOf, previewCombat, castCard, concede, declareAttack, endTurn, playLand, resolveCombat, round, specialTargets, spellTargets, unitDefense,
  unitPower, useSpecial,
} from '../game/match';
import { BattleReward, applyBattle, battleReward } from '../game/player';
import jokes from '../content/jokes.json';
import { Art, CardView, CostPips, StatPair } from './CardView';
import type { MatchSetup } from './Play';
import { useStore } from './store';
import { matchCoach } from './Tutorial';
import { Icon } from './Icon';

type Mode =
  | { kind: 'idle' }
  | { kind: 'target'; info: TargetInfo; source: { spell: string } | { special: string }; label: string }
  | { kind: 'attack'; picked: string[] }
  | { kind: 'block'; blocker: string | null; blocks: Record<string, string> };

const BOT_DELAY = 650;

export function MatchView({ setup, onExit }: { setup: MatchSetup; onExit: () => void }) {
  const { player, update, toast } = useStore();
  const [state, setState] = useState<MatchState>(setup.state);
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [reveal, setReveal] = useState<Record<string, string> | null>(null);
  const handRef = useRef<HTMLDivElement>(null);
  const [showGrave, setShowGrave] = useState<Side | null>(null);
  const [inspect, setInspect] = useState<{ card: PlayCard; unit?: Unit; fromHand?: boolean } | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [reward, setReward] = useState<{ r: BattleReward; won: boolean; line: string } | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [coachOff, setCoachOff] = useState<string | null>(null);
  const rng = useRef(Math.random);
  const tier = botTier(setup.botLevel);
  const finished = useRef(false);

  const me = state.sides[0];
  const foe = state.sides[1];
  const myTurn = state.active === 0 && state.phase === 'main';

  // Finish once.
  useEffect(() => {
    if (!state.result || finished.current) return;
    finished.current = true;
    const won = state.result.winner === 0;
    const r = battleReward(player, won, setup.mode, Math.random, setup.chapter, setup.fight, setup.rematch);
    let gained = 0;
    update((p) => { const res = applyBattle(p, r, won, setup.mode, setup.chapter, setup.fight); gained = res.levelsGained; return res.state; });
    setTimeout(() => { if (gained) toast('Level up! Your pack luck just got better.', 'good'); }, 50);
    const lines = won ? jokes.winLines : state.result.winner === 'draw' ? jokes.drawLines : jokes.lossLines;
    setTimeout(() => setReward({ r, won, line: lines[Math.floor(Math.random() * lines.length)] }), 700);
  }, [state.result]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bot turn, step by step so the player can follow it.
  useEffect(() => {
    if (state.result || state.active !== 1) return;
    if (state.phase === 'main' && !state.sides[1].attacked) {
      const t = setTimeout(() => {
        const s = botTurn(state, 1, rng.current, tier);
        if (s.phase === 'block') {
          const canBlock = s.sides[0].units.some((u) => !u.tapped);
          if (canBlock) { setState(s); setMode({ kind: 'block', blocker: null, blocks: {} }); return; }
          setState(s);
          setReveal({});
          setTimeout(() => { setReveal(null); setState(resolveCombat(s, {})); }, 1600);
          return;
        }
        setState(endTurn(s));
      }, BOT_DELAY);
      return () => clearTimeout(t);
    }
    if (state.phase === 'main' && state.sides[1].attacked) {
      const t = setTimeout(() => {
        const s = botMain(state, 1, rng.current, tier); // spend leftover mana after combat
        setState(s.phase === 'main' ? endTurn(s) : s);
      }, BOT_DELAY);
      return () => clearTimeout(t);
    }
  }, [state, tier]);

  const apply = (next: MatchState) => {
    if (next === state) return false;
    setState(next);
    return true;
  };

  // ---------- taps ----------
  const tapHand = (c: PlayCard) => {
    if (state.result) return;
    if (c.type === 'land' && canPlayLand(state, 0, c)) { apply(playLand(state, 0, c.id)); return; }
    setInspect({ card: c, fromHand: true });
  };

  const cast = (c: PlayCard) => {
    setInspect(null);
    const info = spellTargets(state, 0, c);
    if (info.kind !== 'none') { setMode({ kind: 'target', info, source: { spell: c.id }, label: `Pick ${info.kind === 'enemyMob' ? 'an enemy' : 'one of your'} Mobs for ${cardName(c)}` }); return; }
    apply(castCard(state, 0, c.id));
  };

  const special = (u: Unit) => {
    setInspect(null);
    const info = specialTargets(state, u);
    const sp = SPECIALS[u.card.special];
    if (info.kind !== 'none') { setMode({ kind: 'target', info, source: { special: u.uid }, label: `Pick ${info.kind === 'enemyMob' ? 'an enemy' : 'another of your'} Mobs for ${sp.name}` }); return; }
    apply(useSpecial(state, u.uid));
  };

  const tapUnit = (u: Unit) => {
    if (state.result) return;
    if (mode.kind === 'target') {
      if (!mode.info.valid.includes(u.uid)) { toast("That one can't be picked.", 'bad'); return; }
      const next = 'spell' in mode.source ? castCard(state, 0, mode.source.spell, u.uid) : useSpecial(state, mode.source.special, u.uid);
      apply(next);
      setMode({ kind: 'idle' });
      return;
    }
    if (mode.kind === 'attack') {
      if (u.owner !== 0) { setInspect({ card: u.card, unit: u }); return; }
      if (!canAttackWith(state, u)) { toast(u.sick ? 'It just came out. It can attack next turn.' : "It can't attack right now.", 'bad'); return; }
      setMode({ kind: 'attack', picked: mode.picked.includes(u.uid) ? mode.picked.filter((x) => x !== u.uid) : [...mode.picked, u.uid] });
      return;
    }
    if (mode.kind === 'block') {
      if (u.owner === 0) {
        if (!canBlockWith(state, u)) { toast('Tapped Mobs cannot block.', 'bad'); return; }
        // Tapping a blocker that is already assigned removes its block.
        const assigned = Object.entries(mode.blocks).find(([, b]) => b === u.uid);
        if (assigned) { const nb = { ...mode.blocks }; delete nb[assigned[0]]; setMode({ ...mode, blocks: nb, blocker: null }); return; }
        setMode({ ...mode, blocker: mode.blocker === u.uid ? null : u.uid });
        return;
      }
      if (state.attackers.includes(u.uid) && mode.blocker) {
        setMode({ kind: 'block', blocker: null, blocks: { ...mode.blocks, [u.uid]: mode.blocker } });
        return;
      }
      setInspect({ card: u.card, unit: u });
      return;
    }
    setInspect({ card: u.card, unit: u });
  };

  const startAttack = () => {
    const ready = me.units.filter((u) => canAttackWith(state, u));
    if (!ready.length) { toast('None of your Mobs can attack yet. New Mobs wait a turn.', 'bad'); return; }
    setMode({ kind: 'attack', picked: ready.map((u) => u.uid) });
  };
  const goAttack = () => {
    if (mode.kind !== 'attack' || !mode.picked.length) { setMode({ kind: 'idle' }); return; }
    const s = declareAttack(state, 0, mode.picked);
    setMode({ kind: 'idle' });
    if (s === state) return;
    setState(s);
    // Show who blocks whom and what will happen, then resolve.
    setTimeout(() => {
      const blocks = botBlocks(s, 1, rng.current, tier);
      setReveal(blocks);
      setTimeout(() => { setReveal(null); setState(resolveCombat(s, blocks)); }, 2300);
    }, 450);
  };
  const doneBlocking = () => {
    if (mode.kind !== 'block') return;
    const s = resolveCombat(state, mode.blocks);
    setMode({ kind: 'idle' });
    setState(s);
  };
  const doEndTurn = () => { setMode({ kind: 'idle' }); apply(endTurn(state)); };

  // Auto end turn once nothing is left to do (not in the tutorial fight, which teaches the button).
  const noMovesLeft = myTurn && !state.result && !me.hand.some((c) => (c.type === 'land' ? canPlayLand(state, 0, c) : canCast(state, 0, c)))
    && !me.units.some((u) => canUseSpecial(state, u))
    && (me.attacked || !me.units.some((u) => canAttackWith(state, u)));
  useEffect(() => {
    if (!noMovesLeft || setup.tutorial || mode.kind !== 'idle' || inspect || reveal) return;
    const t = setTimeout(() => { toast('No moves left, so your turn ends.'); setMode({ kind: 'idle' }); setState((s) => endTurn(s)); }, 1100);
    return () => clearTimeout(t);
  }, [noMovesLeft, state, mode.kind, inspect, reveal]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- render helpers ----------
  const coach = setup.tutorial ? matchCoach(state, mode.kind) : null;
  const lastLog = state.log.slice(-2);
  const isAttacker = (u: Unit) => state.phase === 'block' && state.attackers.includes(u.uid);
  const blockOf = (u: Unit) => (mode.kind === 'block' ? Object.entries(mode.blocks).find(([a, b]) => a === u.uid || b === u.uid) : undefined);

  const preview = mode.kind === 'block' ? previewCombat(state, mode.blocks) : reveal ? previewCombat(state, reveal) : null;
  const pairNo = (u: Unit) => {
    if (!preview) return 0;
    const i = preview.pairs.filter((p) => p.blocker).findIndex((p) => p.attacker === u.uid || p.blocker === u.uid);
    return i + 1;
  };
  const outcome = (u: Unit) => {
    if (preview) {
      const p = preview.pairs.find((x) => x.attacker === u.uid || x.blocker === u.uid);
      if (!p) return null;
      if (preview.dies.has(u.uid)) return <span className="unit-outcome ko">KO</span>;
      if (!p.blocker) return <span className="unit-outcome hit">Hits {p.face}</span>;
      return <span className="unit-outcome ok">Lives</span>;
    }
    if (mode.kind === 'attack' && mode.picked.includes(u.uid)) {
      const risk = attackRisk(state, u);
      return <span className={`unit-outcome ${risk === 'safe' ? 'ok' : risk === 'trade' ? 'trade' : 'ko'}`}>{risk === 'safe' ? 'Safe' : risk === 'trade' ? 'Trade' : 'Risky'}</span>;
    }
    return null;
  };

  const renderUnit = (u: Unit) => {
    const selectable =
      (mode.kind === 'target' && mode.info.valid.includes(u.uid)) ||
      (mode.kind === 'attack' && u.owner === 0 && canAttackWith(state, u)) ||
      (mode.kind === 'block' && ((u.owner === 0 && !u.tapped) || (u.owner === 1 && isAttacker(u) && !!mode.blocker)));
    const picked = (mode.kind === 'attack' && mode.picked.includes(u.uid)) || (mode.kind === 'block' && mode.blocker === u.uid);
    const pairing = blockOf(u) || (reveal && pairNo(u) > 0);
    return (
      <button key={u.uid} className={`unit ${u.tapped ? 'tapped' : ''} ${selectable ? 'selectable' : ''} ${picked ? 'picked' : ''} ${isAttacker(u) ? 'attacking' : ''} ${pairing ? 'paired' : ''}`} onClick={() => tapUnit(u)}>
        <Art card={u.card} />
        {u.sick && u.owner === state.active && <span className="unit-tag">new</span>}
        {!SPECIALS[u.card.special].passive && <span className={`unit-special ${u.usedSpecial ? 'used' : ''}`}><Icon name="icon-special" emoji="✨" size={14} /></span>}
        <StatPair power={unitPower(state, u)} defense={unitDefense(state, u)} damage={u.damage} />
        <span className="unit-name">{creatureOf(u.card).name}</span>
        {pairNo(u) > 0 && <span className="unit-pairno">{pairNo(u)}</span>}
        {outcome(u)}
      </button>
    );
  };

  const piles = (side: Side) => {
    const s = state.sides[side];
    const top = s.grave[s.grave.length - 1];
    return (
      <div className="piles">
        <div className="pile deck" key={`d${s.deck.length}`} title="Deck">
          <img src="icons/icon-192.png" alt="Deck" draggable={false} />
          <span className="pile-label">Deck</span>
          <span className="pile-n">{s.deck.length}</span>
        </div>
        <button type="button" className={`pile grave ${top ? 'bump' : 'empty'}`} key={`g${s.grave.length}`} onClick={() => setShowGrave(side)} title="Graveyard">
          {top && <Art card={top} />}
          <span className="pile-label">Grave</span>
          <span className="pile-n">{s.grave.length}</span>
        </button>
      </div>
    );
  };

  const manaRow = (side: Side) => {
    const s = state.sides[side];
    return (
      <div className="mana-row">
        {SPECIES_LIST.filter((sp) => s.lands.some((l) => l.species === sp)).map((sp) => {
          const all = s.lands.filter((l) => l.species === sp).length;
          const open = s.lands.filter((l) => l.species === sp && !l.tapped).length;
          return <span key={sp} className={`mana-chip ${open ? '' : 'spent'}`} style={{ borderColor: SPECIES[sp].color }}><Icon name={`species-${sp}`} emoji={SPECIES[sp].emoji} size={16} />{open}/{all}</span>;
        })}
        {s.gadgets.length > 0 && <span className="mana-chip any"><Icon name="icon-anymana" emoji="🌈" size={16} />{s.gadgets.filter((g) => !g.tapped).length}/{s.gadgets.length}</span>}
        {s.pool > 0 && <span className="mana-chip any">+{s.pool} floating</span>}
        {!s.lands.length && !s.gadgets.length && <span className="muted small">No lands yet</span>}
      </div>
    );
  };

  const legend = mode.kind === 'attack' ? <div className="risk-legend"><span className="unit-outcome ok">Safe</span> no blocker can KO it <span className="unit-outcome trade">Trade</span> both KO'd <span className="unit-outcome ko">Risky</span> it loses</div> : null;

  const prompt =
    state.result ? 'Match over!' :
    state.phase === 'block' && state.active === 1 ? (mode.kind === 'block' && mode.blocker ? 'Now tap the attacker to block it.' : 'They attack! Tap your Mob, then the attacker, to block. Or take the hits.') :
    state.active === 1 ? `${foe.name} is thinking...` :
    mode.kind === 'target' ? mode.label :
    reveal ? 'Combat!' :
    mode.kind === 'attack' ? `Tap Mobs to add or remove them. Up to ${mode.picked.reduce((n, id) => { const u = me.units.find((x) => x.uid === id); return n + (u ? unitPower(state, u) : 0); }, 0)} damage if nobody blocks.` :
    !me.landPlayed && me.hand.some((c) => c.type === 'land') ? 'Your turn. Play a land, then cast Mobs.' :
    'Your turn. Cast cards, use special moves, or attack.';

  return (
    <div className="match">
      <div className="match-top">
        <button className="btn small ghost" onClick={() => setConfirmQuit(true)}>Quit</button>
        <div className="match-title">Round {round(state)} · {state.active === 0 ? 'Your turn' : `${foe.name}'s turn`}</div>
        <button className="btn small ghost" onClick={() => setShowLog(true)}>Log</button>
      </div>

      <div className="side-info foe">
        <span className="who">{foe.name}</span>
        <span className="life"><Icon name="icon-life" emoji="❤️" size={20} />{foe.life}</span>
        <span className="muted small">Hand {foe.hand.length}</span>
        {piles(1)}
      </div>
      {manaRow(1)}
      <div className="board foe-board">{foe.units.map(renderUnit)}{!foe.units.length && <span className="board-empty">No Mobs</span>}</div>

      <div className="match-mid" onClick={() => setShowLog(true)}>
        <div className="prompt">{prompt}</div>
        {legend}
        {preview ? (
          <>
            {preview.pairs.filter((p) => p.blocker).map((p, i) => {
              const a = state.sides[state.active].units.find((x) => x.uid === p.attacker);
              const b = state.sides[foeOf(state.active)].units.find((x) => x.uid === p.blocker);
              if (!a || !b) return null;
              const res = p.attackerDies && p.blockerDies ? 'both get knocked out' : p.attackerDies ? `${creatureOf(a.card).name} gets knocked out` : p.blockerDies ? `${creatureOf(b.card).name} gets knocked out` : 'nobody gets knocked out';
              return <div key={p.attacker} className="log-line combat-line"><b className="pairno">{i + 1}</b> {creatureOf(a.card).name} vs {creatureOf(b.card).name}: {res}.</div>;
            })}
            <div className="log-line combat-line">{preview.face > 0 ? `${preview.face} damage gets through to ${state.active === 0 ? foe.name : 'you'}.` : 'No damage gets through.'}</div>
          </>
        ) : lastLog.map((l, i) => <div key={i} className="log-line">{l}</div>)}
      </div>

      <div className="board my-board">{me.units.map(renderUnit)}{!me.units.length && <span className="board-empty">Your Mobs go here</span>}</div>
      {manaRow(0)}
      <div className="side-info me">
        <span className="who">You</span>
        <span className="life"><Icon name="icon-life" emoji="❤️" size={20} />{me.life}</span>
        <span className="muted small">Mana {availableMana(me)}</span>
        {piles(0)}
      </div>

      <div className="hand-bar">
        <div className="hand-wrap">
        <button type="button" className="hand-arrow left" aria-label="Scroll hand left" onClick={() => handRef.current?.scrollBy({ left: -240, behavior: 'smooth' })}>‹</button>
        <div className="hand" ref={handRef}>
          {me.hand.map((c) => {
            const playable = myTurn && (c.type === 'land' ? canPlayLand(state, 0, c) : canCast(state, 0, c));
            return <div key={c.id} className={`hand-card ${playable ? 'playable' : ''}`}><CardView card={c} size="sm" onClick={() => tapHand(c)} /></div>;
          })}
        </div>
        <button type="button" className="hand-arrow right" aria-label="Scroll hand right" onClick={() => handRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}>›</button>
        </div>
        <div className="match-actions">
          {state.phase === 'block' && state.active === 1 && mode.kind === 'block' && (
            <button className="btn" onClick={doneBlocking}>{Object.keys(mode.blocks).length ? 'Done blocking' : 'No blocks'}</button>
          )}
          {myTurn && mode.kind === 'idle' && !me.attacked && me.units.some((u) => canAttackWith(state, u)) && <button data-tut="attack" className="btn" onClick={startAttack}><Icon name="tab-play" emoji="⚔️" size={18} /> Attack</button>}
          {myTurn && mode.kind === 'attack' && <><button className="btn" onClick={goAttack}>Go ({mode.picked.length})</button><button className="btn ghost small" onClick={() => setMode({ kind: 'idle' })}>Cancel</button></>}
          {myTurn && mode.kind === 'target' && <button className="btn ghost small" onClick={() => setMode({ kind: 'idle' })}>Cancel</button>}
          {myTurn && mode.kind === 'idle' && <button data-tut="end" className="btn ghost" onClick={doEndTurn}><Icon name="icon-endturn" emoji="⏳" size={18} /> End turn</button>}
        </div>
      </div>

      {coach && coach !== coachOff && (
        <div className="coach" onClick={() => setCoachOff(coach)}>
          <b>Coach:</b> {coach} <span className="muted small">(tap to hide)</span>
        </div>
      )}

      {inspect && (
        <div className="modal-bg" onClick={() => setInspect(null)}>
          <div className="modal center" onClick={(e) => e.stopPropagation()}>
            <CardView card={inspect.card} size="lg" />
            {inspect.unit && <p className="muted small">On the board: {unitPower(state, inspect.unit)} Power, {unitDefense(state, inspect.unit) - inspect.unit.damage} Defense left{inspect.unit.tapped ? ', tapped' : ''}{inspect.unit.sick ? ', just arrived' : ''}.</p>}
            {inspect.fromHand && inspect.card.type !== 'land' && (
              <div className="cost-line">Cost: <CostPips card={inspect.card} size={18} /></div>
            )}
            <div className="detail-actions">
              {inspect.fromHand && inspect.card.type !== 'land' && (
                <button className="btn big" disabled={!myTurn || !canCast(state, 0, inspect.card)} onClick={() => cast(inspect.card)}>
                  {!myTurn ? 'Wait for your turn' : canCast(state, 0, inspect.card) ? 'Cast it' : 'Not enough mana'}
                </button>
              )}
              {inspect.fromHand && inspect.card.type === 'land' && <p className="muted">{state.sides[0].landPlayed ? 'You already played a land this turn.' : 'Wait for your turn to play it.'}</p>}
              {inspect.unit && inspect.unit.owner === 0 && !SPECIALS[inspect.unit.card.special].passive && (
                <button className="btn big" disabled={!canUseSpecial(state, inspect.unit)} onClick={() => special(inspect.unit!)}>
                  <Icon name="icon-special" emoji="✨" size={18} /> {SPECIALS[inspect.unit.card.special].name} ({SPECIALS[inspect.unit.card.special].cost} mana)
                </button>
              )}
              <button className="btn ghost" onClick={() => setInspect(null)}>Close</button>
            </div>
            <p className="muted small">{cardText(inspect.card)}</p>
          </div>
        </div>
      )}

      {showGrave !== null && (
        <div className="modal-bg" onClick={() => setShowGrave(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{showGrave === 0 ? 'Your graveyard' : `${foe.name}'s graveyard`}</h2>
            <p className="muted small">Used spells, knocked-out Mobs, and burned or discarded cards end up here. Newest first.</p>
            {state.sides[showGrave].grave.length ? (
              <div className="grave-grid">{state.sides[showGrave].grave.slice().reverse().map((c, i) => <CardView key={`${c.id}-${i}`} card={c} size="sm" onClick={() => { setShowGrave(null); setInspect({ card: c }); }} />)}</div>
            ) : <p>Nothing here yet.</p>}
            <button className="btn ghost" onClick={() => setShowGrave(null)}>Close</button>
          </div>
        </div>
      )}

      {showLog && (
        <div className="modal-bg" onClick={() => setShowLog(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Match log</h2>
            <div className="log">{state.log.slice().reverse().map((l, i) => <div key={i}>{l}</div>)}</div>
            <button className="btn ghost" onClick={() => setShowLog(false)}>Close</button>
          </div>
        </div>
      )}

      {confirmQuit && !state.result && (
        <div className="modal-bg" onClick={() => setConfirmQuit(false)}>
          <div className="modal center" onClick={(e) => e.stopPropagation()}>
            <h2>Walk off the stage?</h2>
            <p>This counts as a loss.{setup.mode === 'story' ? ' The Sparks you spent are gone.' : ''}</p>
            <button className="btn danger" onClick={() => { setConfirmQuit(false); setMode({ kind: 'idle' }); setState(concede(state, 0)); }}>Quit match</button>
            <button className="btn ghost" onClick={() => setConfirmQuit(false)}>Keep playing</button>
          </div>
        </div>
      )}

      {reward && (
        <div className="modal-bg">
          <div className="modal center">
            <div className="result-emoji">{reward.won ? <Icon name="icon-trophy" emoji="🏆" size={96} /> : state.result?.winner === 'draw' ? <Icon name="icon-draw" emoji="🤝" size={96} /> : <Icon name="icon-defeat" emoji="💀" size={96} />}</div>
            <h2>{reward.won ? 'Victory!' : state.result?.winner === 'draw' ? 'Draw!' : 'Defeat'}</h2>
            <p className="muted">{reward.line}</p>
            <div className="reward-list">
              {reward.r.coins > 0 && <span><Icon name="icon-coin" emoji="🪙" /> +{reward.r.coins}</span>}
              <span><Icon name="icon-star" emoji="⭐" /> +{reward.r.xp} XP</span>
              {reward.r.dust > 0 && <span><Icon name="icon-dust" emoji="✨" /> +{reward.r.dust} Dust</span>}
              {reward.r.packs.length > 0 && <span><Icon name="icon-pack" emoji="📦" /> Free pack added to your collection</span>}
            </div>
            {reward.r.note.map((n) => <p key={n} className="good">{n}</p>)}
            <button className="btn big" onClick={onExit}>Continue</button>
          </div>
        </div>
      )}
    </div>
  );
}
