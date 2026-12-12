import { useMemo, useState } from 'react';
import { RARITIES, SPECIES, SPECIES_LIST, SpeciesId } from '../game/data';
import { Card, MAX_CARD_LEVEL, MobCard, cardFlavor, cardName, cardSpecies, cardText, creatureOf, recycleValue, upgradeCost } from '../game/cards';
import { mergeCards, recycleCards, upgradeCard } from '../game/player';
import { CardView } from './CardView';
import { PackOpening } from './Slots';
import { fmt, useStore } from './store';
import { Icon } from './Icon';

type Mode = 'browse' | 'merge' | 'recycle';

export function Cards() {
  const { player, update, toast } = useStore();
  const [species, setSpecies] = useState<SpeciesId | 'all' | 'stuff'>('all');
  const [rarity, setRarity] = useState<number | 'all'>('all');
  const [sort, setSort] = useState<'rarity' | 'power' | 'cost' | 'new'>('rarity');
  const [mode, setMode] = useState<Mode>('browse');
  const [selected, setSelected] = useState<string[]>([]);
  const [detail, setDetail] = useState<string | null>(null);
  const [reveal, setReveal] = useState<Card[] | null>(null);

  const inDeck = useMemo(() => new Set(player.decks.flatMap((d) => d.cardIds)), [player.decks]);

  const list = useMemo(() => {
    let l = player.collection.slice();
    if (species === 'stuff') l = l.filter((c) => c.type === 'consumable');
    else if (species !== 'all') l = l.filter((c) => cardSpecies(c) === species);
    if (rarity !== 'all') l = l.filter((c) => c.rarity === rarity);
    if (mode === 'merge') l = l.filter((c) => c.type === 'mob' && c.rarity < 5);
    const idx = new Map(player.collection.map((c, i) => [c.id, i]));
    l.sort((a, b) => {
      if (sort === 'new') return (idx.get(b.id) ?? 0) - (idx.get(a.id) ?? 0);
      if (sort === 'cost') return (a.type === 'mob' ? creatureOf(a).cost : 0) - (b.type === 'mob' ? creatureOf(b).cost : 0);
      if (sort === 'power') return (b.type === 'mob' ? b.level : 0) - (a.type === 'mob' ? a.level : 0) || b.rarity - a.rarity;
      return b.rarity - a.rarity || cardName(a).localeCompare(cardName(b));
    });
    return l;
  }, [player.collection, species, rarity, sort, mode]);

  const toggle = (c: Card) => {
    if (mode === 'browse') { setDetail(c.id); return; }
    setSelected((s) => {
      if (s.includes(c.id)) return s.filter((x) => x !== c.id);
      if (mode === 'merge') {
        if (s.length >= 5) return s;
        const first = player.collection.find((x) => x.id === s[0]);
        if (first && first.rarity !== c.rarity) { toast('Merge needs 5 cards of the same rarity.', 'bad'); return s; }
      }
      return [...s, c.id];
    });
  };

  const doMerge = () => {
    const res = mergeCards(player, selected, Math.random);
    if (!res) { toast('Pick 5 Mobs of the same rarity.', 'bad'); return; }
    update(() => res.state);
    setSelected([]);
    setMode('browse');
    setReveal([res.card]);
    toast(`Merge kept ${Math.round(res.keep * 100)}% of upgrades. Your new card starts at level ${res.card.level}.`, 'good');
  };

  const doRecycle = () => {
    const res = recycleCards(player, selected);
    update(() => res.state);
    const parts = Object.entries(res.dust).map(([s, v]) => `+${v} ${SPECIES[s as SpeciesId].name} Dust`);
    if (res.coins) parts.push(`+${res.coins} coins`);
    toast(`Recycled ${selected.length} cards. ${parts.join(', ')}`, 'good');
    setSelected([]);
    setMode('browse');
  };

  const recyclePreview = selected.reduce((s, id) => { const c = player.collection.find((x) => x.id === id); return s + (c ? recycleValue(c) : 0); }, 0);
  const selectedInDeck = selected.filter((id) => inDeck.has(id)).length;

  const detailCard = detail ? player.collection.find((c) => c.id === detail) : null;

  return (
    <div className="screen cards">
      <div className="dust-bar">
        {SPECIES_LIST.map((s) => <span key={s} className="dust-chip" style={{ borderColor: SPECIES[s].color }} title={`${SPECIES[s].name} Dust`}><Icon name={`species-${s}`} emoji={SPECIES[s].emoji} size={16} /> {fmt(player.dust[s])}</span>)}
      </div>
      <div className="mode-tabs">
        {(['browse', 'merge', 'recycle'] as Mode[]).map((m) => (
          <button key={m} className={`pill ${mode === m ? 'on' : ''}`} onClick={() => { setMode(m); setSelected([]); }}>
            {m === 'browse' ? `Collection (${player.collection.length})` : m === 'merge' ? 'Merge 5' : 'Recycle'}
          </button>
        ))}
      </div>
      <div className="filters">
        <select value={species} onChange={(e) => setSpecies(e.target.value as SpeciesId)}>
          <option value="all">All species</option>
          {SPECIES_LIST.map((s) => <option key={s} value={s}>{SPECIES[s].name}</option>)}
          <option value="stuff">Consumables</option>
        </select>
        <select value={rarity} onChange={(e) => setRarity(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">All rarities</option>
          {RARITIES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="rarity">Sort: rarity</option>
          <option value="power">Sort: level</option>
          <option value="cost">Sort: cost</option>
          <option value="new">Sort: newest</option>
        </select>
      </div>
      {mode !== 'browse' && (
        <div className="action-bar">
          {mode === 'merge' ? (
            <>
              <span>{selected.length}/5 selected{selected.length ? ` · ${RARITIES[player.collection.find((c) => c.id === selected[0])!.rarity].name} → ${RARITIES[Math.min(5, player.collection.find((c) => c.id === selected[0])!.rarity + 1)].name}` : ''}</span>
              <button className="btn" disabled={selected.length !== 5} onClick={doMerge}>Merge!</button>
            </>
          ) : (
            <>
              <span>{selected.length} selected · worth {recyclePreview}{selectedInDeck ? ` · ${selectedInDeck} in a deck` : ''}</span>
              <button className="btn danger" disabled={!selected.length} onClick={doRecycle}>Recycle</button>
            </>
          )}
        </div>
      )}
      <div className="card-grid">
        {list.map((c) => (
          <CardView key={c.id} card={c} size="sm" onClick={() => toggle(c)} selected={selected.includes(c.id)} badge={inDeck.has(c.id) ? 'deck' : undefined} />
        ))}
        {!list.length && <p className="muted">No cards here yet. Spin the Loot Slot!</p>}
      </div>

      {detailCard && (
        <CardDetail
          card={detailCard}
          inDeck={inDeck.has(detailCard.id)}
          onClose={() => setDetail(null)}
          onUpgrade={() => update((p) => upgradeCard(p, detailCard.id) ?? p)}
          onRecycle={() => { const res = recycleCards(player, [detailCard.id]); update(() => res.state); setDetail(null); toast(`Recycled ${cardName(detailCard)}.`, 'good'); }}
          dust={detailCard.type === 'mob' ? player.dust[creatureOf(detailCard).species] : 0}
        />
      )}
      {reveal && <PackOpening cards={reveal} onDone={() => setReveal(null)} />}
    </div>
  );
}

function CardDetail({ card, inDeck, onClose, onUpgrade, onRecycle, dust }: { card: Card; inDeck: boolean; onClose: () => void; onUpgrade: () => void; onRecycle: () => void; dust: number }) {
  const [confirm, setConfirm] = useState(false);
  const mob = card.type === 'mob' ? (card as MobCard) : null;
  const cost = mob ? upgradeCost(mob) : 0;
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="detail-top">
          <CardView card={card} size="lg" />
        </div>
        {mob && <div className="detail-title">{cardName(card)} <span className="muted">{mob.title}</span></div>}
        <p className="detail-text">{cardText(card)}</p>
        <p className="flavor">“{cardFlavor(card)}”</p>
        {mob && <p className="muted small">Rolls: {mob.rolls.join(' · ')} · {RARITIES[mob.rarity].name}</p>}
        <div className="detail-actions">
          {mob && (
            mob.level >= MAX_CARD_LEVEL
              ? <button className="btn" disabled>Max level</button>
              : <button className="btn" disabled={dust < cost} onClick={onUpgrade}>Level up · <Icon name={`species-${creatureOf(mob).species}`} emoji={SPECIES[creatureOf(mob).species].emoji} size={16} /> {fmt(cost)} dust (have {fmt(dust)})</button>
          )}
          {!confirm
            ? <button className="btn ghost" onClick={() => setConfirm(true)}>Recycle for {recycleValue(card)} {card.type === 'mob' ? 'dust' : 'coins'}</button>
            : <button className="btn danger" onClick={onRecycle}>Really recycle{inDeck ? ' (it is in a deck)' : ''}?</button>}
          <button className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
