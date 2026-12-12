import { useState } from 'react';
import { MANAGERS } from '../game/data';
import { buyManager, buyTapUpgrade, coinsPerTap, idleRate, managerCost, tap, tapUpgradeCost } from '../game/player';
import jokes from '../content/jokes.json';
import { fmt, useStore } from './store';
import { Icon } from './Icon';

interface Pop { id: number; x: number; y: number; text: string }

export function Home() {
  const { player, update, toast } = useStore();
  const [pops, setPops] = useState<Pop[]>([]);
  const [squish, setSquish] = useState(false);

  const onTap = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const id = Date.now() + Math.random();
    const line = Math.random() < 0.12 ? jokes.tapLines[Math.floor(Math.random() * jokes.tapLines.length)] : `+${coinsPerTap(player)}`;
    setPops((p) => [...p.slice(-8), { id, x: e.clientX - rect.left, y: e.clientY - rect.top, text: line }]);
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 900);
    setSquish(true);
    setTimeout(() => setSquish(false), 90);
    update(tap);
  };

  const levelUpToast = (gained: number) => { if (gained) toast(`Level up! You're level ${player.level + gained}.`, 'good'); };

  return (
    <div className="screen home">
      <div className="tapper-card">
        <div className="tapper-title">Fan Mail Desk</div>
        <div className="tapper-sub">{fmt(coinsPerTap(player))} per tap · {fmt(idleRate(player))}/sec from managers</div>
        <div data-tut="tap" className={`tap-zone ${squish ? 'squish' : ''}`} onPointerDown={onTap}>
          <div className="tap-mail"><Icon name="icon-tap" emoji="📬" size={150} /></div>
          <div className="tap-hint">TAP!</div>
          {pops.map((p) => <span key={p.id} className="pop" style={{ left: p.x, top: p.y }}>{p.text}</span>)}
        </div>
      </div>

      <h3 className="section-title">Upgrades</h3>
      <div className="list">
        <UpgradeRow
          emoji="📣" icon="icon-megaphone" name="Louder Fans" detail={`Level ${player.tapLevel} · ${fmt(coinsPerTap(player))}/tap now · next level +${fmt(1 + Math.floor(player.level / 10))}/tap`}
          cost={tapUpgradeCost(player)} coins={player.coins}
          onBuy={() => update((p) => { const r = buyTapUpgrade(p); if (!r) return p; levelUpToast(r.levelsGained); return r.state; })}
        />
      </div>

      <h3 className="section-title">Managers <span className="muted">earn while you're away (up to 8h)</span></h3>
      <div className="list">
        {MANAGERS.map((m, i) => {
          const owned = player.managers[m.id] ?? 0;
          const prevOwned = i === 0 || (player.managers[MANAGERS[i - 1].id] ?? 0) > 0;
          if (!prevOwned && owned === 0) {
            return <div key={m.id} className="row locked"><span className="row-emoji"><Icon name="icon-lock" emoji="🔒" size={36} /></span><div className="row-main"><div className="row-name">???</div><div className="row-detail">Hire the manager above to unlock</div></div></div>;
          }
          return (
            <UpgradeRow
              key={m.id} img={m.art} emoji={m.emoji} name={m.name} tut={m.id === 'intern' ? 'hire' : undefined}
              detail={owned ? `Level ${owned} · earns ${fmt(m.rate * owned)}/sec · next level +${fmt(m.rate)}/sec` : `Hire to earn ${fmt(m.rate)}/sec, even while you're away`}
              cost={managerCost(player, m.id)} coins={player.coins}
              onBuy={() => update((p) => { const r = buyManager(p, m.id); if (!r) return p; levelUpToast(r.levelsGained); return r.state; })}
            />
          );
        })}
      </div>
      <p className="tip">{jokes.loadingTips[Math.floor((player.stats.taps / 50) % jokes.loadingTips.length)]}</p>
    </div>
  );
}

function UpgradeRow({ emoji, icon, img, name, detail, cost, coins, onBuy, tut }: { emoji: string; icon?: string; img?: string; name: string; detail: string; cost: number; coins: number; onBuy: () => void; tut?: string }) {
  const [imgOk, setImgOk] = useState(true);
  return (
    <div className="row">
      {img && imgOk ? <img className="row-img" src={`art/${img}.webp`} alt="" onError={() => setImgOk(false)} /> : <span className="row-emoji">{icon ? <Icon name={icon} emoji={emoji} size={36} /> : emoji}</span>}
      <div className="row-main">
        <div className="row-name">{name}</div>
        <div className="row-detail">{detail}</div>
      </div>
      <button data-tut={tut} className="btn buy" disabled={coins < cost} onClick={onBuy}><Icon name="icon-coin" emoji="🪙" size={16} /> {fmt(cost)}</button>
    </div>
  );
}
