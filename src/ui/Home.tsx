import { useState } from 'react';
import { MANAGERS, SPARKS_PER_FIGHT, TAP_UPGRADE } from '../game/data';
import { DAILY_SPARKS, UPGRADE_SPARKS_PER_DAY, buyManager, buyTapUpgrade, hypePerTap, idleRate, managerCost, tap, tapUpgradeCost, upgradeSparks } from '../game/player';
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
    const line = Math.random() < 0.12 ? jokes.tapLines[Math.floor(Math.random() * jokes.tapLines.length)] : `+${hypePerTap(player)}`;
    setPops((p) => [...p.slice(-8), { id, x: e.clientX - rect.left, y: e.clientY - rect.top, text: line }]);
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 900);
    setSquish(true);
    setTimeout(() => setSquish(false), 90);
    update(tap);
  };

  const levelUpToast = (gained: number, sparks: number) => {
    const sp = sparks ? `+${sparks} Sparks!` : 'Level up! (Daily Sparks from level-ups are maxed.)';
    toast(gained ? `${sp} And you're level ${player.level + gained}.` : sp, 'good');
  };

  return (
    <div className="screen home">
      <div className="tapper-card">
        <div className="tapper-title">Fan Mail Desk</div>
        <div className="tapper-sub"><Icon name="icon-hype" emoji="👆" size={18} /> <b>{fmt(player.hype)}</b> Hype · {fmt(hypePerTap(player))} per tap · {fmt(idleRate(player))}/sec from managers</div>
        <div className="tapper-sub muted">Hype buys level-ups below. Level-ups give Sparks <Icon name="icon-mojo" emoji="⚡" size={14} /> (up to {UPGRADE_SPARKS_PER_DAY} a day). You also get {DAILY_SPARKS} free each day and 1 every 45 minutes. Each story fight costs {SPARKS_PER_FIGHT}.</div>
        <div data-tut="tap" className={`tap-zone ${squish ? 'squish' : ''}`} onPointerDown={onTap}>
          <div className="tap-mail"><Icon name="icon-tap" emoji="📬" size={150} /></div>
          <div className="tap-hint">TAP!</div>
          {pops.map((p) => <span key={p.id} className="pop" style={{ left: p.x, top: p.y }}>{p.text}</span>)}
        </div>
      </div>

      <h3 className="section-title">Upgrades</h3>
      <div className="list">
        <UpgradeRow
          emoji="📣" icon="icon-megaphone" name="Louder Fans" detail={`Level ${player.tapLevel} · ${fmt(hypePerTap(player))}/tap now · next level +1/tap`}
          sparks={upgradeSparks(player, TAP_UPGRADE.sparks)} cost={tapUpgradeCost(player)} coins={player.hype}
          onBuy={() => update((p) => { const r = buyTapUpgrade(p); if (!r) return p; levelUpToast(r.levelsGained, r.sparks); return r.state; })}
        />
      </div>

      <h3 className="section-title">Managers <span className="muted">earn Hype while you're away (up to 8h)</span></h3>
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
              sparks={upgradeSparks(player, m.sparks)} cost={managerCost(player, m.id)} coins={player.hype}
              onBuy={() => update((p) => { const r = buyManager(p, m.id); if (!r) return p; levelUpToast(r.levelsGained, r.sparks); return r.state; })}
            />
          );
        })}
      </div>
      <p className="tip">{jokes.loadingTips[Math.floor((player.stats.taps / 50) % jokes.loadingTips.length)]}</p>
    </div>
  );
}

function UpgradeRow({ emoji, icon, img, name, detail, cost, coins, onBuy, tut, sparks }: { emoji: string; icon?: string; img?: string; name: string; detail: string; cost: number; coins: number; onBuy: () => void; tut?: string; sparks: number }) {
  const [imgOk, setImgOk] = useState(true);
  return (
    <div className="row">
      {img && imgOk ? <img className="row-img" src={`art/${img}.webp`} alt="" onError={() => setImgOk(false)} /> : <span className="row-emoji">{icon ? <Icon name={icon} emoji={emoji} size={36} /> : emoji}</span>}
      <div className="row-main">
        <div className="row-name">{name}</div>
        <div className="row-detail">{detail} · {sparks > 0 ? <><b>+{sparks}</b> <Icon name="icon-mojo" emoji="⚡" size={12} /></> : <span className="muted">Sparks maxed today</span>}</div>
      </div>
      <button data-tut={tut} className="btn buy" disabled={coins < cost} onClick={onBuy}><Icon name="icon-hype" emoji="👆" size={16} /> {fmt(cost)}</button>
    </div>
  );
}
