import { useMemo, useState } from 'react';
import { Card, cardCost, cardName } from '../game/cards';
import { DECK_SIZE, MIN_MOBS, deckProblems } from '../game/match';
import { Deck, autoFill, deckCards, deleteDeck, saveDeck } from '../game/player';
import { newId } from '../game/rng';
import { CardView } from './CardView';
import { useStore } from './store';
import { Icon } from './Icon';

const MAX_DECKS = 5;

export function Decks() {
  const { player, update, toast } = useStore();
  const [editing, setEditing] = useState<Deck | null>(null);

  if (editing) return <DeckEditor deck={editing} onClose={() => setEditing(null)} />;

  return (
    <div className="screen decks">
      <h3 className="section-title">Your decks <span className="muted">{player.decks.length}/{MAX_DECKS}</span></h3>
      <div className="list">
        {player.decks.map((d) => {
          const cards = deckCards(player, d);
          const problems = deckProblems(cards);
          const active = d.id === player.activeDeck;
          return (
            <div key={d.id} className={`row deck-row ${active ? 'active' : ''}`}>
              <span className="row-emoji">{active ? <Icon name="icon-star" emoji="⭐" size={36} /> : <Icon name="tab-decks" emoji="🃏" size={36} />}</span>
              <div className="row-main" onClick={() => setEditing(d)}>
                <div className="row-name">{d.name}</div>
                <div className={`row-detail ${problems.length ? 'warn' : ''}`}>{problems.length ? problems[0] : `${cards.length} cards · ready`}</div>
              </div>
              {!active && <button className="btn small" onClick={() => update((p) => ({ ...p, activeDeck: d.id }))}>Use</button>}
              <button className="btn small ghost" onClick={() => setEditing(d)}>Edit</button>
            </div>
          );
        })}
      </div>
      <button
        className="btn big"
        disabled={player.decks.length >= MAX_DECKS}
        onClick={() => {
          const d = autoFill(player, { id: newId('d'), name: `Deck ${player.decks.length + 1}`, cardIds: [] });
          update((p) => saveDeck(p, d));
          toast('New deck auto-filled with your best cards.', 'good');
          setEditing(d);
        }}
      >
        + New deck
      </button>
      <p className="tip">A deck has exactly {DECK_SIZE} cards, and at least {MIN_MOBS} must be Mobs.</p>
    </div>
  );
}

function DeckEditor({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const { player, update, toast } = useStore();
  const [d, setD] = useState<Deck>(deck);
  const ids = new Set(d.cardIds);
  const cards = deckCards(player, d);
  const problems = deckProblems(cards);
  const mobs = cards.filter((c) => c.type === 'mob').length;
  const curve = useMemo(() => {
    const c = Array(7).fill(0);
    cards.forEach((x) => { c[Math.min(6, cardCost(x))]++; });
    return c;
  }, [cards]);
  const pool = player.collection.filter((c) => !ids.has(c.id)).sort((a, b) => b.rarity - a.rarity || cardName(a).localeCompare(cardName(b)));

  const add = (c: Card) => {
    if (d.cardIds.length >= DECK_SIZE) { toast('Deck is full (25). Remove a card first.', 'bad'); return; }
    setD({ ...d, cardIds: [...d.cardIds, c.id] });
  };
  const remove = (c: Card) => setD({ ...d, cardIds: d.cardIds.filter((x) => x !== c.id) });
  const commit = () => { update((p) => saveDeck(p, d)); toast('Deck saved.', 'good'); onClose(); };
  const max = Math.max(1, ...curve);

  return (
    <div className="screen deck-editor">
      <div className="editor-head">
        <input className="deck-name" value={d.name} maxLength={24} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <div className={`deck-count ${problems.length ? 'warn' : 'ok'}`}>{cards.length}/{DECK_SIZE} · {mobs} Mobs</div>
      </div>
      <div className="curve">
        {curve.map((n, i) => (
          <div key={i} className="curve-col"><div className="curve-bar" style={{ height: `${(n / max) * 100}%` }}>{n || ''}</div><div className="curve-label">{i === 6 ? '6+' : i}</div></div>
        ))}
      </div>
      {problems.length > 0 && <div className="warn small">{problems.join(' ')}</div>}
      <div className="editor-actions">
        <button className="btn small ghost" onClick={() => setD(autoFill(player, d))}>Auto-fill</button>
        <button className="btn small ghost" onClick={() => setD({ ...d, cardIds: [] })}>Clear</button>
        {player.decks.length > 1 && <button className="btn small danger" onClick={() => { update((p) => deleteDeck(p, d.id)); onClose(); }}>Delete</button>}
        <button className="btn small ghost" onClick={onClose}>Cancel</button>
        <button className="btn small" onClick={commit}>Save</button>
      </div>
      <h3 className="section-title">In deck <span className="muted">tap to remove</span></h3>
      <div className="card-grid">
        {cards.slice().sort((a, b) => cardCost(a) - cardCost(b)).map((c) => <CardView key={c.id} card={c} size="sm" onClick={() => remove(c)} />)}
      </div>
      <h3 className="section-title">Collection <span className="muted">tap to add</span></h3>
      <div className="card-grid">
        {pool.map((c) => <CardView key={c.id} card={c} size="sm" onClick={() => add(c)} dim={d.cardIds.length >= DECK_SIZE} />)}
      </div>
    </div>
  );
}
