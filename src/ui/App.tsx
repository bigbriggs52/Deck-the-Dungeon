import { useState } from 'react';
import { botTier, BOT_TIER_TEXT } from '../game/bot';
import { hotZone } from '../game/cards';
import { coinsPerTap, spinCost, xpToNext } from '../game/player';
import { Tutorial } from './Tutorial';
import { Icon } from './Icon';
import { Cards } from './Cards';
import { Decks } from './Decks';
import { Home } from './Home';
import { Play } from './Play';
import { Slots } from './Slots';
import { fmt, fmtDuration, useStore } from './store';

const TABS = [
  { id: 'home', label: 'Home', icon: '📬', img: 'tab-home' },
  { id: 'slots', label: 'Slots', icon: '🎰', img: 'tab-slots' },
  { id: 'cards', label: 'Cards', icon: '🃏', img: 'tab-cards' },
  { id: 'decks', label: 'Decks', icon: '📚', img: 'tab-decks' },
  { id: 'play', label: 'Play', icon: '⚔️', img: 'tab-play' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function App() {
  const { player, toasts, welcomeBack, dismissWelcome, reset } = useStore();
  const [tab, setTab] = useState<TabId>('home');
  const [menu, setMenu] = useState(false);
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
          <span><Icon name="icon-coin" emoji="🪙" /> {fmt(player.coins)}</span>
          {player.freeSpins > 0 && <span className="free"><Icon name="icon-free-spin" emoji="🎰" /> {player.freeSpins}</span>}
        </div>
      </header>

      <main className="content">
        {tab === 'home' && <Home />}
        {tab === 'slots' && <Slots />}
        {tab === 'cards' && <Cards />}
        {tab === 'decks' && <Decks />}
        {tab === 'play' && <Play onNavigate={(t) => setTab(t as TabId)} />}
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} data-tab={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
            <span className="tab-icon"><Icon name={t.img} emoji={t.icon} size={28} /></span>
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
            <p>Your managers earned <b><Icon name="icon-coin" emoji="🪙" /> {fmt(welcomeBack.earned)}</b> while you were gone for {fmtDuration(welcomeBack.ms)}.</p>
            <button className="btn big" onClick={dismissWelcome}>Collect</button>
          </div>
        </div>
      )}

      {menu && (
        <div className="modal-bg" onClick={() => setMenu(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Level {player.level}</h2>
            <p className="muted">{player.xp} / {need} XP to the next level. Earn XP by winning battles (60), losing battles (20), hiring managers, merging cards and clearing story chapters.</p>
            <div className="perks">
              <div className="perk-title">What your level does right now</div>
              <div>Rarity hot zone: rolls of <b>{hotZone(player.level)}+</b> count toward rarity (90+ at level 1, 80+ at level 50)</div>
              <div>Tap bonus: <b>×{1 + Math.floor(player.level / 10)}</b> coins per tap (goes up every 10 levels)</div>
              <div>Bots: {BOT_TIER_TEXT[botTier(player.level)]}</div>
              <div>Spin cost: <b>{spinCost(player)}</b> coins · {coinsPerTap(player)} per tap</div>
              <div>New maps unlock at levels 3, 5, 8, 12, 16 and 20</div>
            </div>
            <div className="stats">
              <div><b>{player.stats.wins}</b><span>Wins</span></div>
              <div><b>{player.stats.losses}</b><span>Losses</span></div>
              <div><b>{player.collection.length}</b><span>Cards</span></div>
              <div><b>{fmt(player.stats.taps)}</b><span>Taps</span></div>
              <div><b>{player.totalSpins}</b><span>Spins</span></div>
              <div><b>{player.stats.merges}</b><span>Merges</span></div>
            </div>
            <p className="muted small">Your progress saves on this device. Trading, gifting and PvP arrive with online accounts in a future update.</p>
            <ResetButton onReset={reset} />
            <button className="btn ghost" onClick={() => setMenu(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ResetButton({ onReset }: { onReset: () => void }) {
  const [sure, setSure] = useState(false);
  return sure
    ? <button className="btn danger" onClick={onReset}>Yes, erase everything</button>
    : <button className="btn ghost" onClick={() => setSure(true)}>Reset save…</button>;
}
