import { useEffect } from 'react';
import { PlayerState, TUTORIAL_DONE } from '../game/player';
import { useStore } from './store';

export type TabId = 'home' | 'slots' | 'cards' | 'decks' | 'play';

interface Step {
  id: string;
  tab: TabId | null;
  title: string;
  text: string;
  target?: string; // data-tut value to highlight
  button?: string; // manual advance
  done?: (p: PlayerState) => boolean;
}

export const TUTORIAL_STEPS: Step[] = [
  {
    id: 'welcome', tab: null, title: 'Welcome to the show!',
    text: "You've been dropped into a dungeon that's also a reality show. The audience pays you in fan mail, you spin for cards, and you battle bots for glory. Let's learn the ropes.",
    button: "Let's go",
  },
  {
    id: 'tap', tab: 'home', title: 'Get some fan mail', target: 'tap',
    text: 'Tap the mailbox. Every tap earns Coins. Give it 10 taps.',
    done: (p) => p.stats.taps >= 10,
  },
  {
    id: 'hire', tab: 'home', title: 'Hire a manager', target: 'hire',
    text: 'Hire a Goblin Intern. Managers earn Coins every second, even while the app is closed (up to 8 hours).',
    done: (p) => (p.managers.intern ?? 0) >= 1,
  },
  {
    id: 'spin', tab: 'slots', title: 'Spin the Loot Slot', target: 'spin',
    text: 'Coins buy spins on the Loot Slot. Match symbols to win card packs, Dust and more. Your first spin is free.',
    done: (p) => p.totalSpins >= 1,
  },
  {
    id: 'cards', tab: 'cards', title: 'Your collection',
    text: 'Every card rolls its own rarity, from Common to Mythic. Tap a card to level it up with Dust. Recycle extras into Dust, or merge 5 cards of the same rarity for one rarer card.',
    button: 'Got it',
  },
  {
    id: 'decks', tab: 'decks', title: 'Decks',
    text: 'A deck has exactly 25 cards, and at least 15 must be Mobs. Your Starter Deck is ready to go, and you can build up to 5 decks.',
    button: 'Got it',
  },
  {
    id: 'battle', tab: 'play', title: 'Your first battle', target: 'battle',
    text: "Start the Tutorial Battle. I'll coach you through it.",
    done: (p) => p.stats.wins + p.stats.losses >= 1,
  },
  {
    id: 'done', tab: null, title: "You're a natural!",
    text: 'Level up by winning battles, hiring managers and merging cards. Higher levels mean luckier spins and smarter bots. Here are 2 free spins and 200 Coins to get you started.',
    button: 'Claim reward',
  },
];

export function tutorialActive(p: PlayerState): boolean {
  return p.tutorial < TUTORIAL_STEPS.length;
}
export function currentTutorialStep(p: PlayerState): Step | null {
  return tutorialActive(p) ? TUTORIAL_STEPS[p.tutorial] : null;
}

const TAB_NAMES: Record<TabId, string> = { home: 'Home', slots: 'Slots', cards: 'Cards', decks: 'Decks', play: 'Play' };

export function Tutorial({ tab }: { tab: TabId }) {
  const { player, update, toast } = useStore();
  const step = currentTutorialStep(player);

  // Auto-advance when the step's goal is met.
  useEffect(() => {
    if (step?.done && step.done(player)) update((p) => ({ ...p, tutorial: p.tutorial + 1 }));
  }, [player, step, update]);

  // Highlight the tab or the target element.
  useEffect(() => {
    if (!step) return;
    const sel = step.tab && step.tab !== tab ? `[data-tab="${step.tab}"]` : step.target ? `[data-tut="${step.target}"]` : null;
    if (!sel) return;
    let el: Element | null = null;
    const t = setInterval(() => {
      const found = document.querySelector(sel);
      if (found !== el) { el?.classList.remove('tut-pulse'); el = found; el?.classList.add('tut-pulse'); }
    }, 250);
    return () => { clearInterval(t); el?.classList.remove('tut-pulse'); };
  }, [step, tab]);

  if (!step) return null;
  const wrongTab = step.tab && step.tab !== tab;
  const isLast = step.id === 'done';

  const advance = () => {
    if (isLast) {
      update((p) => ({ ...p, tutorial: TUTORIAL_DONE, freeSpins: p.freeSpins + 2, coins: p.coins + 200 }));
      toast('Tutorial complete! +2 free spins, +200 Coins', 'good');
    } else update((p) => ({ ...p, tutorial: p.tutorial + 1 }));
  };

  return (
    <div className={`tutorial ${step.tab === null ? 'center' : ''}`}>
      <div className="tut-card">
        <div className="tut-progress">{player.tutorial + 1}/{TUTORIAL_STEPS.length}</div>
        <div className="tut-title">{step.title}</div>
        <div className="tut-text">{wrongTab ? `Tap the ${TAB_NAMES[step.tab!]} tab below.` : step.text}</div>
        <div className="tut-actions">
          {!isLast && <button className="btn small ghost" onClick={() => update((p) => ({ ...p, tutorial: TUTORIAL_DONE }))}>Skip tutorial</button>}
          {step.button && !wrongTab && <button className="btn small" onClick={advance}>{step.button}</button>}
        </div>
      </div>
    </div>
  );
}

/** Coach tips shown inside the tutorial battle, by turn. */
export const MATCH_COACH: Record<number, string> = {
  1: 'Your hand is at the bottom. Tap a card, then tap a map to play it. Each card costs Mojo, the blue orb on the left.',
  2: 'You get more Mojo every turn. A new map is revealed on each of the first 3 turns, and each map has its own weird rule.',
  3: 'To win, have more Power than the bot on 2 of the 3 maps when turn 8 ends. You don\'t need all three!',
  4: 'Tap any card on the board to read what it does. Tap the event box to see the full match log.',
  5: "If you're behind on turn 5, the audience sends you a free Sponsor Gift. Nobody stays down for long.",
  7: 'Last two turns! Big cards played now can swing a map.',
};
