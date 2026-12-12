import { useMemo, useState } from 'react';
import { RARITIES, SPECIES, SPECIES_LIST, SpeciesId } from '../game/data';
import { totalCost } from '../game/cards';
import { Card, MAX_CARD_LEVEL, MobCard, cardFlavor, cardName, cardSpecies, cardText, recycleValue, upgradeCost } from '../game/cards';
import { CARDS_PER_DECK, autoMerge, mergeCards, mergeSafety, planAutoMerge, recycleCards, refillDecks, upgradeCard } from '../game/player';
import { CardView } from './CardView';
import { PackOpening } from './Shop';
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
    if (species === 'stuff') l = l.filter((c) => c.type !== 'mob');
    else if (species !== 'all') l = l.filter((c) => cardSpecies(c) === species);
    if (rarity !== 'all') l = l.filter((c) => c.rarity === rarity);
    if (mode === 'merge') l = l.filter((c) => c.type === 'mob' && c.rarity < 5);
    const idx = new Map(player.collection.map((c, i) => [c.id, i]));
    l.sort((a, b) => {
      if (sort === 'new') return (idx.get(b.id) ?? 0) - (idx.get(a.id) ?? 0);
      if (sort === 'cost') return totalCost(a) - totalCost(b);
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

  const autoPlan = useMemo(() => (mode === 'merge' ? planAutoMerge(player) : null), [mode, player]);
  const safety = useMemo(() => (mode === 'merge' && selected.length === 5 ? mergeSafety(player, selected) : null), [mode, player, selected]);

  const doAutoMerge = () => {
    const res = autoMerge(player, Math.random);
    if (!res.cards.length) { toast('Nothing is safe to merge right now.', 'bad'); return; }
    update(() => res.state);
    setSelected([]);
    setReveal(res.cards);
    toast(`Auto-merged ${res.cards.length} time${res.cards.length > 1 ? 's' : ''}. Your decks were topped back up.`, 'good');
  };

  const doMerge = () => {
    if (safety && !safety.ok) { toast(`Not a good idea: you would not have enough cards left for "${safety.blocks[0]}".`, 'bad'); return; }
    const res = mergeCards(player, selected, Math.random);
    if (!res) { toast('Pick 5 Mobs of the same rarity.', 'bad'); return; }
    update(() => refillDecks(res.state));
    setSelected([]);
    setMode('browse');
    setReveal([res.card]);
    toast(`Merge kept ${Math.round(res.keep * 100)}% of upgrades. Your new card starts at level ${res.card.level}.`, 'good');
  };

  const doRecycle = () => {
    const res = recycleCards(player, selected);
    update(() => res.state);
    toast(`Recycled ${selected.length} cards. +${res.dust} Dust`, 'good');
    setSelected([]);
    setMode('browse');
  };

  const recyclePreview = selected.reduce((s, id) => { const c = player.collection.find((x) => x.id === id); return s + (c ? recycleValue(c) : 0); }, 0);
  const selectedInDeck = selected.filter((id) => inDeck.has(id)).length;

  const detailCard = detail ? player.collection.find((c) => c.id === detail) : null;

  return (
    <div className="screen cards">
      <div className="dust-bar">
        <span className="dust-chip" title="Dust levels up cards"><Icon name="icon-dust" emoji="✨" size={16} /> {fmt(player.dust)} Dust</span>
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
          <option value="stuff">Spells and gadgets</option>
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
              <button className="btn" disabled={selected.length !== 5 || (safety !== null && !safety.ok)} onClick={doMerge}>Merge!</button>
            </>
          ) : (
            <>
              <span>{selected.length} selected · worth {recyclePreview}{selectedInDeck ? ` · ${selectedInDeck} in a deck` : ''}</span>
              <button className="btn danger" disabled={!selected.length} onClick={doRecycle}>Recycle</button>
            </>
          )}
        </div>
      )}
      {mode === 'merge' && safety && !safety.ok && (
        <div className="merge-warn">
          <b>This merge is blocked.</b> You would not have {CARDS_PER_DECK} cards left for {safety.blocks.length > 1 ? `${safety.blocks.length} fights, like` : ''} "{safety.blocks[0]}". A deck is 30 cards: about 12 free lands plus {CARDS_PER_DECK} of your own.
        </div>
      )}
      {mode === 'merge' && autoPlan && (
        <div className="auto-merge">
          <div className="auto-merge-head">
            <b>Auto-merge</b>
            <button className="btn small" disabled={!autoPlan.plan.length} onClick={doAutoMerge}>{autoPlan.plan.length ? `Merge all safe (${autoPlan.plan.length})` : 'Nothing safe yet'}</button>
          </div>
          <p className="muted small">Merges 5 Mobs of the same species and rarity, lowest level first. It never merges cards you still need to build a full deck for practice or any story fight you haven't beaten.</p>
          {(() => {
            const rows = new Map<string, { n: number; rarity: number; species: SpeciesId }>();
            autoPlan.plan.forEach((x) => { const k = `${x.rarity}|${x.species}`; const e = rows.get(k); rows.set(k, { n: (e?.n ?? 0) + 1, rarity: x.rarity, species: x.species }); });
            return [...rows.values()].map((x) => (
              <div key={`${x.rarity}${x.species}`} className="auto-merge-row good">
                <Icon name={`species-${x.species}`} emoji={SPECIES[x.species].emoji} size={18} /> {x.n * 5} {RARITIES[x.rarity].name} {SPECIES[x.species].name} → {x.n} {RARITIES[x.rarity + 1].name}
              </div>
            ));
          })()}
          {autoPlan.held.map((h) => (
            <div key={`h${h.rarity}${h.species}`} className="auto-merge-row muted">
              <Icon name={`species-${h.species}`} emoji={SPECIES[h.species].emoji} size={18} /> {h.count} {RARITIES[h.rarity].name} {SPECIES[h.species].name}: held back, needed for "{h.fight}"
            </div>
          ))}
          {!autoPlan.plan.length && !autoPlan.held.length && <div className="auto-merge-row muted">No species has 5 Mobs of the same rarity yet.</div>}
        </div>
      )}
      <div className="card-grid">
        {list.map((c) => (
          <CardView key={c.id} card={c} size="sm" showPoints onClick={() => toggle(c)} selected={selected.includes(c.id)} badge={inDeck.has(c.id) ? 'deck' : undefined} />
        ))}
        {!list.length && <p className="muted">No cards here yet. Win story fights for coins and buy packs in the Shop.</p>}
      </div>

      {detailCard && (
        <CardDetail
          card={detailCard}
          inDeck={inDeck.has(detailCard.id)}
          onClose={() => setDetail(null)}
          onUpgrade={() => update((p) => upgradeCard(p, detailCard.id) ?? p)}
          onRecycle={() => { const res = recycleCards(player, [detailCard.id]); update(() => res.state); setDetail(null); toast(`Recycled ${cardName(detailCard)}.`, 'good'); }}
          dust={player.dust}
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
        {mob && <p className="muted small">Rolls: {mob.rolls.join(' · ')} · {RARITIES[mob.rarity].name} · uses {RARITIES[mob.rarity].points} rarity pts</p>}
        <div className="detail-actions">
          {mob && (
            mob.level >= MAX_CARD_LEVEL
              ? <button className="btn" disabled>Max level</button>
              : <button className="btn" disabled={dust < cost} onClick={onUpgrade}>Level up · <Icon name="icon-dust" emoji="✨" size={16} /> {fmt(cost)} dust (have {fmt(dust)})</button>
          )}
          {!confirm
            ? <button className="btn ghost" onClick={() => setConfirm(true)}>Recycle for {recycleValue(card)} dust</button>
            : <button className="btn danger" onClick={onRecycle}>Really recycle{inDeck ? ' (it is in a deck)' : ''}?</button>}
          <button className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
