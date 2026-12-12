import { useState } from 'react';
import { RARITIES, SPECIES } from '../game/data';
import { Icon } from './Icon';
import { PlayCard, artKey, cardCost, cardEmoji, cardKind, cardName, cardSpecies, cardText, mobStats, rarityPoints } from '../game/cards';

export function Art({ card, className }: { card: PlayCard; className?: string }) {
  const key = artKey(card);
  const [broken, setBroken] = useState(false);
  const species = cardSpecies(card);
  const glow = species ? SPECIES[species].color : '#ffd36b';
  if (!broken) {
    return <img className={`art ${className ?? ''}`} src={`art/${key}.webp`} alt={cardName(card)} loading="lazy" onError={() => setBroken(true)} draggable={false} />;
  }
  return (
    <div className={`art art-placeholder ${className ?? ''}`} style={{ background: `radial-gradient(circle at 50% 45%, ${glow}55, #1b1726 70%)` }}>
      <span>{cardEmoji(card)}</span>
    </div>
  );
}

/** Mana cost: a number for any-species mana plus one species emblem per required species mana. */
export function CostPips({ card, size = 14 }: { card: PlayCard; size?: number }) {
  const c = cardCost(card);
  if (card.type === 'land') return null;
  return (
    <span className="cost-pips">
      {(c.generic > 0 || c.pips === 0) && <span className="cost-generic">{c.generic}</span>}
      {c.species && Array.from({ length: c.pips }, (_, i) => <Icon key={i} name={`species-${c.species}`} emoji={SPECIES[c.species!].emoji} size={size} />)}
    </span>
  );
}

/** Power and Defense as big badges over the bottom corners of the art. */
export function StatPair({ power, defense, damage = 0, big }: { power: number; defense: number; damage?: number; big?: boolean }) {
  const size = big ? 34 : 22;
  return (
    <div className={`stat-pair ${big ? 'big' : ''}`}>
      <span className="stat-badge p" title="Power: damage it deals"><Icon name="icon-power" emoji="💪" size={size} /><b>{power}</b></span>
      <span className={`stat-badge d ${damage ? 'hurt' : ''}`} title="Defense: damage it can take"><Icon name="icon-defense" emoji="🛡️" size={size} /><b>{defense - damage}</b></span>
    </div>
  );
}

export function CardView({ card, size = 'md', onClick, selected, dim, badge, showPoints }: {
  card: PlayCard;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  selected?: boolean;
  dim?: boolean;
  badge?: string;
  showPoints?: boolean;
}) {
  const r = RARITIES[card.rarity];
  const species = cardSpecies(card);
  const stats = card.type === 'mob' ? mobStats(card) : null;
  return (
    <button
      type="button"
      className={`card card-${size} rarity-${card.type === 'land' ? 'land' : card.rarity} ${selected ? 'selected' : ''} ${dim ? 'dim' : ''}`}
      style={{ ['--rarity' as string]: card.type === 'land' && species ? SPECIES[species].color : r.color }}
      onClick={onClick}
    >
      <div className="card-cost"><CostPips card={card} size={size === 'lg' ? 16 : 12} /></div>
      {card.type === 'mob' && card.level > 1 && <div className="card-level">Lv{card.level}</div>}
      {badge && <div className="card-badge">{badge === 'deck' ? <Icon name="icon-star" emoji="⭐" size={14} /> : badge}</div>}
      {showPoints && card.type !== 'land' && <div className="card-points">{rarityPoints(card)}pt</div>}
      <Art card={card} />
      {stats && <StatPair power={stats.power} defense={stats.defense} big={size === 'lg'} />}
      <div className="card-name">{cardName(card)}</div>
      {size !== 'sm' && (
        <div className="card-sub">
          {species && <Icon name={`species-${species}`} emoji={SPECIES[species].emoji} size={14} />} {cardKind(card)}{card.type !== 'land' ? ` · ${r.name}` : ''}
        </div>
      )}
      {size === 'lg' && <div className="card-text">{cardText(card)}</div>}
    </button>
  );
}
