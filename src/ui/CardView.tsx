import { useState } from 'react';
import { RARITIES, SPECIES } from '../game/data';
import { Icon } from './Icon';
import { Card, artKey, cardCost, cardEmoji, cardName, cardSpecies, cardText, mobBasePower, templateOf } from '../game/cards';

const KIND_LABEL = { gear: 'Gear', snack: 'Snack', trick: 'Trick' } as const;

export function Art({ card, className }: { card: Card; className?: string }) {
  const key = artKey(card);
  const [broken, setBroken] = useState(false);
  const species = cardSpecies(card);
  const glow = species ? SPECIES[species].color : '#ffd36b';
  if (key && !broken) {
    return <img className={`art ${className ?? ''}`} src={`art/${key}.webp`} alt={cardName(card)} loading="lazy" onError={() => setBroken(true)} draggable={false} />;
  }
  return (
    <div className={`art art-placeholder ${className ?? ''}`} style={{ background: `radial-gradient(circle at 50% 45%, ${glow}55, #1b1726 70%)` }}>
      <span>{cardEmoji(card)}</span>
    </div>
  );
}

export function CardView({ card, power, size = 'md', onClick, selected, dim, badge }: {
  card: Card;
  power?: number;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  selected?: boolean;
  dim?: boolean;
  badge?: string;
}) {
  const r = RARITIES[card.rarity];
  const species = cardSpecies(card);
  const isMob = card.type === 'mob';
  const p = power ?? (isMob ? mobBasePower(card) : undefined);
  return (
    <button
      type="button"
      className={`card card-${size} rarity-${card.rarity} ${selected ? 'selected' : ''} ${dim ? 'dim' : ''}`}
      style={{ ['--rarity' as string]: r.color }}
      onClick={onClick}
    >
      <div className="card-cost">{cardCost(card)}</div>
      {p !== undefined && <div className="card-power">{p}</div>}
      {isMob && card.level > 1 && <div className="card-level">Lv{card.level}</div>}
      {badge && <div className="card-badge">{badge === 'deck' ? <Icon name="icon-star" emoji="⭐" size={14} /> : badge}</div>}
      <Art card={card} />
      <div className="card-name">{cardName(card)}</div>
      {size !== 'sm' && (
        <div className="card-sub">
          {card.type === 'consumable' ? `${KIND_LABEL[templateOf(card).kind]} · ${r.name}` : <>{species && <Icon name={`species-${species}`} emoji={SPECIES[species].emoji} size={14} />} {r.name}</>}
        </div>
      )}
      {size === 'lg' && <div className="card-text">{cardText(card)}</div>}
    </button>
  );
}
