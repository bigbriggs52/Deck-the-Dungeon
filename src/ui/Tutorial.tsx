import { useEffect } from 'react';
import { PlayerState, TUTORIAL_DONE } from '../game/player';
import { MatchState } from '../game/match';
import { useStore } from './store';

export type TabId = 'home' | 'shop' | 'cards' | 'decks' | 'play';

interface Step {
  id: string;
  tab: TabId | null;
  title: string;
  text: string;
  target?: string;
  button?: string;
  done?: (p: PlayerState) => boolean;
}

export const TUTORIAL_STEPS: Step[] = [
  {
    id: 'welcome', tab: null, title: 'Welcome to the show!',
    text: "You've been dropped into a dungeon that's also a reality show. Win fights with your deck of goofy Mobs to earn coins, buy packs, and climb five floors. Let's learn the ropes.",
    button: "Let's go",
  },
  {
    id: 'tap', tab: 'home', title: 'Build some Hype', target: 'tap',
    text: 'Tap the mailbox. Every tap earns Hype. Give it 15 taps.',
    done: (p) => p.stats.taps >= 15,
  },
  {
    id: 'hire', tab: 'home', title: 'Hire a manager', target: 'hire',
    text: 'Spend Hype to hire a Goblin Intern. Every level-up you buy here gives Sparks, and Sparks let you play story fights. Managers keep earning Hype for up to 8 hours while you are away, so check in now and then.',
    done: (p) => (p.managers.intern ?? 0) >= 1,
  },
  {
    id: 'cards', tab: 'cards', title: 'Your collection',
    text: 'Every card rolls its own rarity, from Common to Mythic. Rarer Mobs have more Power and Defense, but they use more rarity points, and each fight has a limit. Tap a card to see what it does.',
    button: 'Got it',
  },
  {
    id: 'decks', tab: 'decks', title: 'Decks and lands',
    text: 'A deck is 30 cards. About a third should be lands, which are free and unlimited. Each land makes mana of one species, and you play one land per turn. Your Starter Deck is ready: Goblins and Humans with 10 lands.',
    button: 'Got it',
  },
  {
    id: 'battle', tab: 'play', title: 'Your first fight', target: 'battle',
    text: "Tap the first story fight, Orientation Day. This one is free, and I'll coach you through it.",
    done: (p) => p.stats.wins + p.stats.losses >= 1,
  },
  {
    id: 'shop', tab: 'shop', title: 'The Shop',
    text: 'Story fights pay coins, and only story fights do. Spend 200 coins here on a pack of 5 cards. Good cards are rare, so every pack is a gamble.',
    button: 'Got it',
  },
  {
    id: 'done', tab: null, title: "You're a natural!",
    text: 'Keep your managers busy for Sparks, win story fights for coins, and build decks that fit each fight. Here are 10 bonus Sparks to get you going.',
    button: 'Claim reward',
  },
];

export function tutorialActive(p: PlayerState): boolean {
  return p.tutorial < TUTORIAL_STEPS.length;
}
export function currentTutorialStep(p: PlayerState): Step | null {
  return tutorialActive(p) ? TUTORIAL_STEPS[p.tutorial] : null;
}

const TAB_NAMES: Record<TabId, string> = { home: 'Home', shop: 'Shop', cards: 'Cards', decks: 'Decks', play: 'Play' };

export function Tutorial({ tab }: { tab: TabId }) {
  const { player, update, toast } = useStore();
  const step = currentTutorialStep(player);

  useEffect(() => {
    if (step?.done && step.done(player)) update((p) => ({ ...p, tutorial: p.tutorial + 1 }));
  }, [player, step, update]);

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
      update((p) => ({ ...p, tutorial: TUTORIAL_DONE, sparks: p.sparks + 10 }));
      toast('Tutorial complete! +10 Sparks', 'good');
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

/** Coach tips inside the tutorial fight, based on what is happening. */
export function matchCoach(s: MatchState, mode: string): string | null {
  const me = s.sides[0];
  if (s.result) return null;
  if (s.phase === 'block' && s.active === 1) return 'They are attacking! To block, tap one of your untapped Mobs, then tap the attacker. A blocked attacker hits your Mob instead of you. Damage at or above a Mob\'s Defense knocks it out.';
  if (s.active !== 0) return null;
  if (mode === 'attack') return 'Tap Mobs to add or remove them, then press Go. The bot can block with its untapped Mobs. Anything not blocked hits the bot\'s life.';
  if (mode === 'target') return 'Tap a glowing Mob to choose the target.';
  if (!me.landPlayed && me.hand.some((c) => c.type === 'land')) return 'Tap a land in your hand to play it. You can play one land each turn. Lands make the mana that pays for everything else.';
  if (me.units.length === 0) return 'Tap a glowing card in your hand to cast it. The number on a card is mana of any kind. Each species emblem needs mana from that species\' land.';
  if (me.units.some((u) => !u.sick && !u.tapped) && !me.attacked) return 'Your Mobs are ready. Press Attack to send them at the bot. Mobs that just came out have to wait a turn.';
  if (me.units.some((u) => !u.usedSpecial && u.card.special !== 'vibes')) return 'Tap one of your Mobs on the board to read it. Many have a special move you can use once per turn for some mana.';
  return 'When you are done, press End turn. First to knock the other down to 0 life wins.';
}
