import { useEffect, useRef, useState } from 'react';
import { RARITIES, SPECIES } from '../game/data';
import { Card } from '../game/cards';
import { PITY_SPINS, SLOT_SYMBOLS, SlotSymbol, SpinPrize, luck, spin, spinCost } from '../game/player';
import { CardView } from './CardView';
import { fmt, useStore } from './store';
import { Icon } from './Icon';

const SYMBOL_ICON: Record<SlotSymbol, string> = { pack: 'icon-pack', gem: 'slot-gem', dust: 'slot-dust', coin: 'icon-coin', spin: 'slot-spin', skull: 'slot-skull' };
const Sym = ({ s, size = 22 }: { s: SlotSymbol; size?: number }) => <Icon name={SYMBOL_ICON[s]} emoji={SLOT_SYMBOLS[s].emoji} size={size} />;

const ALL: SlotSymbol[] = ['pack', 'gem', 'dust', 'coin', 'spin', 'skull'];

export function Slots() {
  const { player, update } = useStore();
  const [reels, setReels] = useState<SlotSymbol[]>(['pack', 'gem', 'pack']);
  const [spinning, setSpinning] = useState(false);
  const [prize, setPrize] = useState<SpinPrize | null>(null);
  const [openPack, setOpenPack] = useState<Card[] | null>(null);
  const [queuedPacks, setQueuedPacks] = useState<Card[][]>([]);
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const canSpin = !spinning && (player.freeSpins > 0 || player.coins >= spinCost(player));

  const doSpin = () => {
    if (!canSpin) return;
    const res = spin(player, Math.random);
    if (!res) return;
    setSpinning(true);
    setPrize(null);
    let ticks = 0;
    timer.current = window.setInterval(() => {
      ticks++;
      setReels((r) => r.map((_s, i) => (ticks > 6 + i * 4 ? res.reels[i] : ALL[Math.floor(Math.random() * ALL.length)])) as SlotSymbol[]);
      if (ticks > 16) {
        if (timer.current) clearInterval(timer.current);
        setReels(res.reels);
        setSpinning(false);
        setPrize(res.prize);
        update(() => res.state);
        if (res.prize.packs.length) setQueuedPacks(res.prize.packs);
      }
    }, 70);
  };

  const pity = Math.min(PITY_SPINS, player.spinsSincePity);

  return (
    <div className="screen slots-screen">
      <div className="slot-machine">
        <div className="slot-title">LOOT SLOT</div>
        <div className="slot-reels">
          {reels.map((s, i) => <div key={i} className={`reel ${spinning ? 'spinning' : ''}`}><Sym s={s} size={68} /></div>)}
        </div>
        <div className="slot-prize">{prize ? prize.label : spinning ? 'Spinning…' : 'Match symbols to win packs, dust and coins.'}</div>
        {prize && prizeDetail(prize)}
        <button data-tut="spin" className="btn big spin-btn" disabled={!canSpin} onClick={doSpin}>
          {player.freeSpins > 0 ? `FREE SPIN (${player.freeSpins})` : <>SPIN · <Icon name="icon-coin" emoji="🪙" size={20} /> {fmt(spinCost(player))}</>}
        </button>
        <div className="pity">
          <div className="pity-label">Pity meter: Epic pack in {PITY_SPINS - pity} spins</div>
          <div className="bar"><div className="bar-fill" style={{ width: `${(pity / PITY_SPINS) * 100}%` }} /></div>
        </div>
        <div className="muted small">Luck {Math.round(luck(player) * 100)}% (goes up with your level)</div>
      </div>

      <h3 className="section-title">Prize table</h3>
      <div className="prize-table">
        <div><Sym s="pack" /><Sym s="pack" /><Sym s="pack" /></div><div>Two packs</div>
        <div><Sym s="pack" /><Sym s="pack" /></div><div>One pack</div>
        <div><Sym s="gem" /><Sym s="gem" /><Sym s="gem" /></div><div>Epic pack</div>
        <div><Sym s="gem" /><Sym s="gem" /></div><div>Pack + dust</div>
        <div><Sym s="dust" /><Sym s="dust" /><Sym s="dust" /></div><div>Dust storm</div>
        <div><Sym s="coin" /><Sym s="coin" /><Sym s="coin" /></div><div>10× coin jackpot</div>
        <div><Sym s="spin" /><Sym s="spin" /><Sym s="spin" /></div><div>5 free spins</div>
      </div>

      {queuedPacks.length > 0 && !openPack && (
        <div className="modal-bg">
          <div className="modal center">
            <div className="pack-icon"><Icon name="icon-pack" emoji="📦" size={96} /></div>
            <h2>{queuedPacks.length > 1 ? `${queuedPacks.length} packs!` : 'You won a pack!'}</h2>
            <button className="btn big" onClick={() => { setOpenPack(queuedPacks[0]); setQueuedPacks((q) => q.slice(1)); }}>Open it</button>
          </div>
        </div>
      )}
      {openPack && <PackOpening cards={openPack} onDone={() => setOpenPack(null)} />}
    </div>
  );
}

function prizeDetail(p: SpinPrize) {
  const bits: string[] = [];
  if (p.coins) bits.push(`+${fmt(p.coins)} coins`);
  if (p.freeSpins) bits.push(`+${p.freeSpins} free spin${p.freeSpins > 1 ? 's' : ''}`);
  for (const [s, v] of Object.entries(p.dust)) bits.push(`+${v} ${SPECIES[s as keyof typeof SPECIES].name} Dust`);
  return bits.length ? <div className="slot-detail">{bits.join(' · ')}</div> : null;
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
