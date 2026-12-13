import { Settings } from './Settings';
import { buildLabel } from '../game/device';
import { useState } from 'react';
import { botTier, BOT_TIER_TEXT } from '../game/bot';
import { hotZone } from '../game/cards';
import { hypePerTap, xpToNext } from '../game/player';
import { PACK_PRICE, SPARKS_PER_FIGHT } from '../game/data';
import { Tutorial } from './Tutorial';
import { Icon } from './Icon';
import { Cards } from './Cards';
import { Decks } from './Decks';
import { Home } from './Home';
import { Play } from './Play';
import { Shop } from './Shop';
import { fmt, fmtDuration, useStore } from './store';

const TABS = [
  { id: 'home', label: 'Home', icon: '📬', img: 'tab-home' },
  { id: 'shop', label: 'Shop', icon: '📦', img: 'icon-pack' },
  { id: 'cards', label: 'Cards', icon: '🃏', img: 'tab-cards' },
  { id: 'decks', label: 'Decks', icon: '📚', img: 'tab-decks' },
  { id: 'play', label: 'Play', icon: '⚔️', img: 'tab-play' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function App() {
  const { player, toasts, welcomeBack, dismissWelcome } = useStore();
  const [tab, setTab] = useState<TabId>('home');
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const need = xpToNext(player.level);

  return (
    <div className="app">
      <header className="topbar">
        <button className="level" onClick={() => setMenu(true)} aria-label="Profile">
          <span className="level-num">{player.level}</span>
          <span className="xp"><span className="xp-fill" style={{ width: `${Math.min(100, (player.xp / need) * 100)}%` }} /></span>
        </button>
        <div className="brand">Deck the Dungeon</div>
        <div className="wallet">
          <span title="Coins: buy packs"><Icon name="icon-coin" emoji="🪙" size={28} /> {fmt(player.coins)}</span>
          <span title="Sparks: play story fights" className="free"><Icon name="icon-mojo" emoji="⚡" size={28} /> {fmt(player.sparks)}</span>
        </div>
      </header>

      <main className="content">
        {tab === 'home' && <Home />}
        {tab === 'shop' && <Shop />}
        {tab === 'cards' && <Cards />}
        {tab === 'decks' && <Decks />}
        {tab === 'play' && <Play onNavigate={(t) => setTab(t as TabId)} />}
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} data-tab={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
            <span className="tab-icon"><Icon name={t.img} emoji={t.icon} size={42} /></span>
            <span className="tab-label">{t.label}</span>
          </button>
        ))}
      </nav>

      <Tutorial tab={tab} />

      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind ?? ''}`}>{t.text}</div>)}
      </div>

      {welcomeBack && (
        <div className="modal-bg" onClick={dismissWelcome}>
          <div className="modal center">
            <div className="pack-icon"><Icon name="icon-letter" emoji="💌" size={84} /></div>
            <h2>Welcome back!</h2>
            <p>Your managers earned <b><Icon name="icon-hype" emoji="👆" /> {fmt(welcomeBack.earned)} Hype</b> while you were gone for {fmtDuration(welcomeBack.ms)}. Spend it on level-ups to get Sparks.</p>
            <button className="btn big" onClick={dismissWelcome}>Collect</button>
          </div>
        </div>
      )}

      {settings && <Settings onClose={() => setSettings(false)} />}

      {menu && (
        <div className="modal-bg" onClick={() => setMenu(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Level {player.level}</h2>
            <p className="muted">{player.xp} / {need} XP to the next level. Earn XP from story fights, practice, tapper level-ups and merging cards.</p>
            <div className="perks">
              <div className="perk-title">What your level does right now</div>
              <div>Rarity hot zone: rolls of <b>{hotZone(player.level)}+</b> count toward rarity (90+ at level 1, 80+ at level 50), so packs get luckier</div>
              <div>Practice bots at your level: {BOT_TIER_TEXT[botTier(player.level)]}</div>
              <div>Tapper: <b>{hypePerTap(player)}</b> Hype per tap</div>
              <div>Story fights cost <b>{SPARKS_PER_FIGHT}</b> Sparks · packs cost <b>{PACK_PRICE}</b> coins</div>
            </div>
            <div className="stats">
              <div><b>{player.stats.wins}</b><span>Wins</span></div>
              <div><b>{player.stats.losses}</b><span>Losses</span></div>
              <div><b>{player.collection.length}</b><span>Cards</span></div>
              <div><b>{fmt(player.stats.taps)}</b><span>Taps</span></div>
              <div><b>{player.stats.packs}</b><span>Packs</span></div>
              <div><b>{player.stats.merges}</b><span>Merges</span></div>
            </div>
            <p className="muted small">Your progress saves on this device. Use Settings to move it to another one. Trading, gifting and PvP arrive with online accounts in a future update.</p>
            <button className="btn" onClick={() => { setMenu(false); setSettings(true); }}>Settings, suggestions and save transfer</button>
            <p className="muted small center-text">{buildLabel()}</p>
            <button className="btn ghost" onClick={() => setMenu(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

