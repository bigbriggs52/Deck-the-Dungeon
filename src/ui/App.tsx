import { useState } from 'react';
import { xpToNext } from '../game/player';
import { Cards } from './Cards';
import { Decks } from './Decks';
import { Home } from './Home';
import { Play } from './Play';
import { Slots } from './Slots';
import { fmt, fmtDuration, useStore } from './store';

const TABS = [
  { id: 'home', label: 'Home', icon: '📬' },
  { id: 'slots', label: 'Slots', icon: '🎰' },
  { id: 'cards', label: 'Cards', icon: '🃏' },
  { id: 'decks', label: 'Decks', icon: '📚' },
  { id: 'play', label: 'Play', icon: '⚔️' },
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
          <span>🪙 {fmt(player.coins)}</span>
          {player.freeSpins > 0 && <span className="free">🎰{player.freeSpins}</span>}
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
          <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            <span className="tab-label">{t.label}</span>
          </button>
        ))}
      </nav>

      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind ?? ''}`}>{t.text}</div>)}
      </div>

      {welcomeBack && (
        <div className="modal-bg" onClick={dismissWelcome}>
          <div className="modal center">
            <div className="pack-icon">💌</div>
            <h2>Welcome back!</h2>
            <p>Your managers earned <b>🪙 {fmt(welcomeBack.earned)}</b> while you were gone for {fmtDuration(welcomeBack.ms)}.</p>
            <button className="btn big" onClick={dismissWelcome}>Collect</button>
          </div>
        </div>
      )}

      {menu && (
        <div className="modal-bg" onClick={() => setMenu(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Level {player.level}</h2>
            <p className="muted">{player.xp} / {need} XP to the next level. Level up by winning battles, hiring managers and merging cards. Higher levels make the bots smarter and your spins luckier.</p>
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
