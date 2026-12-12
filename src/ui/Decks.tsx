import { useState } from 'react';
import { SPECIES, SPECIES_LIST, SpeciesId } from '../game/data';
import { Card, cardName, cardSpecies, totalCost } from '../game/cards';
import { DECK_SIZE, MIN_LANDS, deckPoints, deckProblems, landCount } from '../game/match';
import { Deck, autoBuild, deckCards, deckList, deleteDeck, saveDeck, suggestLands } from '../game/player';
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
          const list = deckList(player, d);
          const problems = deckProblems(list);
          const active = d.id === player.activeDeck;
          return (
            <div key={d.id} className={`row deck-row ${active ? 'active' : ''}`}>
              <span className="row-emoji">{active ? <Icon name="icon-star" emoji="⭐" size={36} /> : <Icon name="tab-decks" emoji="🃏" size={36} />}</span>
              <div className="row-main" onClick={() => setEditing(d)}>
                <div className="row-name">{d.name}</div>
                <div className={`row-detail ${problems.length ? 'warn' : ''}`}>
                  {problems.length ? problems[0] : `${list.cards.length} cards + ${landCount(d.lands)} lands · ${deckPoints(list.cards)} rarity pts`}
                </div>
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
          const d = autoBuild(player, undefined, { id: newId('d'), name: `Deck ${player.decks.length + 1}`, cardIds: [], lands: {} });
          update((p) => saveDeck(p, d));
          toast('New deck built from your best cards.', 'good');
          setEditing(d);
        }}
      >
        + New deck
      </button>
      <p className="tip">A deck is exactly {DECK_SIZE} cards, lands included. Lands are free and unlimited. Around 10 to 12 lands (about a third) works well. Each story fight has a rarity point limit, shown on the fight.</p>
    </div>
  );
}

function DeckEditor({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const { player, update, toast } = useStore();
  const [d, setD] = useState<Deck>(deck);
  const ids = new Set(d.cardIds);
  const cards = deckCards(player, d);
  const list = { cards, lands: d.lands };
  const problems = deckProblems(list);
  const lands = landCount(d.lands);
  const total = cards.length + lands;
  const points = deckPoints(cards);
  const pool = player.collection.filter((c) => !ids.has(c.id)).sort((a, b) => b.rarity - a.rarity || cardName(a).localeCompare(cardName(b)));

  const add = (c: Card) => {
    if (total >= DECK_SIZE) { toast(`Deck is full (${DECK_SIZE}). Remove a card or a land first.`, 'bad'); return; }
    setD({ ...d, cardIds: [...d.cardIds, c.id] });
  };
  const remove = (c: Card) => setD({ ...d, cardIds: d.cardIds.filter((x) => x !== c.id) });
  const setLand = (s: SpeciesId, delta: number) => {
    const cur = d.lands[s] ?? 0;
    if (delta > 0 && total >= DECK_SIZE) { toast('Deck is full. Remove a card first.', 'bad'); return; }
    const next = Math.max(0, cur + delta);
    setD({ ...d, lands: { ...d.lands, [s]: next } });
  };
  const fillLands = () => setD({ ...d, lands: suggestLands(cards, Math.max(MIN_LANDS, DECK_SIZE - cards.length)) });
  const commit = () => { update((p) => saveDeck(p, d)); toast('Deck saved.', 'good'); onClose(); };
  const used = new Set(cards.map((c) => cardSpecies(c)).filter(Boolean));
  const landOrder = SPECIES_LIST.slice().sort((a, b) => Number(used.has(b) || (d.lands[b] ?? 0) > 0) - Number(used.has(a) || (d.lands[a] ?? 0) > 0));

  return (
    <div className="screen deck-editor">
      <div className="editor-head">
        <input className="deck-name" value={d.name} maxLength={24} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <div className={`deck-count ${problems.length ? 'warn' : 'ok'}`}>{total}/{DECK_SIZE}</div>
      </div>
      <div className="deck-summary">
        <span>{cards.length} cards</span><span>{lands} lands</span><span>{points} rarity pts</span>
      </div>
      {problems.length > 0 && <div className="warn small">{problems.join(' ')}</div>}
      <div className="editor-actions">
        <button className="btn small ghost" onClick={() => setD(autoBuild(player, undefined, d))}>Auto-build</button>
        <button className="btn small ghost" onClick={fillLands}>Fix lands</button>
        <button className="btn small ghost" onClick={() => setD({ ...d, cardIds: [], lands: {} })}>Clear</button>
        {player.decks.length > 1 && <button className="btn small danger" onClick={() => { update((p) => deleteDeck(p, d.id)); onClose(); }}>Delete</button>}
        <button className="btn small ghost" onClick={onClose}>Cancel</button>
        <button className="btn small" onClick={commit}>Save</button>
      </div>
      <h3 className="section-title">Lands <span className="muted">free and unlimited</span></h3>
      <div className="land-list">
        {landOrder.map((s) => (
          <div key={s} className="land-row">
            <Icon name={`species-${s}`} emoji={SPECIES[s].emoji} size={26} />
            <span className="land-name">{SPECIES[s].land.name}</span>
            <button className="btn small ghost" onClick={() => setLand(s, -1)}>−</button>
            <b>{d.lands[s] ?? 0}</b>
            <button className="btn small ghost" onClick={() => setLand(s, 1)}>+</button>
          </div>
        ))}
      </div>
      <h3 className="section-title">In deck <span className="muted">tap to remove</span></h3>
      <div className="card-grid">
        {cards.slice().sort((a, b) => totalCost(a) - totalCost(b)).map((c) => <CardView key={c.id} card={c} size="sm" showPoints onClick={() => remove(c)} />)}
      </div>
      <h3 className="section-title">Collection <span className="muted">tap to add</span></h3>
      <div className="card-grid">
        {pool.map((c) => <CardView key={c.id} card={c} size="sm" showPoints onClick={() => add(c)} dim={total >= DECK_SIZE} />)}
      </div>
    </div>
  );
}

