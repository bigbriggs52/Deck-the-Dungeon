import { useState } from 'react';
import { PACK_PRICE, RARITIES } from '../game/data';
import { Card, hotZone } from '../game/cards';
import { buyPack } from '../game/player';
import { CardView } from './CardView';
import { Icon } from './Icon';
import { fmt, useStore } from './store';

export function Shop() {
  const { player, update, toast } = useStore();
  const [open, setOpen] = useState<Card[] | null>(null);
  const short = PACK_PRICE - player.coins;
  const buy = () => {
    const r = buyPack(player, Math.random);
    if (!r) { toast(`You need ${short} more coins. Win story fights to earn them.`, 'bad'); return; }
    update(() => r.state);
    setOpen(r.cards);
  };
  return (
    <div className="screen shop">
      <div className="shop-card">
        <div className="pack-icon"><Icon name="icon-pack" emoji="📦" size={120} /></div>
        <h2>Mystery Pack</h2>
        <p className="muted">5 random cards. Every card rolls its own rarity, and there's no guaranteed rare. Your level makes rare rolls a bit more likely.</p>
        <button data-tut="buy" className="btn big" disabled={player.coins < PACK_PRICE} onClick={buy}>
          Buy · <Icon name="icon-coin" emoji="🪙" size={20} /> {fmt(PACK_PRICE)}
        </button>
        {short > 0 && <p className="muted small">You need {fmt(short)} more coins. Coins only come from story fights.</p>}
      </div>
      <h3 className="section-title">Odds per card</h3>
      <div className="odds">
        {RARITIES.map((r) => <div key={r.id}><span style={{ color: r.color }}>{r.name}</span><span>{r.points} rarity pt{r.points > 1 ? 's' : ''}</span></div>)}
      </div>
      <p className="muted small">Each card makes 5 rolls from 1 to 99. Every roll of {hotZone(player.level)}+ bumps it up one rarity, so Mythic needs all five.</p>
      {open && <PackOpening cards={open} onDone={() => setOpen(null)} />}
    </div>
  );
}

export function PackOpening({ cards, onDone }: { cards: Card[]; onDone: () => void }) {
  const [shown, setShown] = useState(0);
  const all = shown >= cards.length;
  const current = cards[Math.min(shown, cards.length - 1)];
  return (
    <div className="modal-bg" onClick={() => (all ? onDone() : setShown((s) => s + 1))}>
      <div className="pack-open" onClick={(e) => e.stopPropagation()}>
        {!all ? (
          <>
            <div className={`flip-wrap rarity-glow-${current.rarity}`} key={shown} onClick={() => setShown((s) => s + 1)}>
              <CardView card={current} size="lg" />
            </div>
            <div className="shout" style={{ color: RARITIES[current.rarity].color }}>{RARITIES[current.rarity].shout}</div>
            <div className="muted">Card {shown + 1} of {cards.length} · tap to continue</div>
          </>
        ) : (
          <>
            <h2>Pack opened!</h2>
            <div className="pack-grid">{cards.map((c) => <CardView key={c.id} card={c} size="sm" />)}</div>
            <button className="btn big" onClick={onDone}>Nice</button>
          </>
        )}
      </div>
    </div>
  );
}
