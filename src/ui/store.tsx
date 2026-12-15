import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { PlayerState, collectIdle, collectSparks, idleRate, load, save, wipeSave } from '../game/player';

interface Toast { id: number; text: string; kind?: 'good' | 'bad' | 'info' }

interface Store {
  player: PlayerState;
  update: (fn: (p: PlayerState) => PlayerState) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
  welcomeBack: { earned: number; ms: number } | null;
  dismissWelcome: () => void;
  reset: () => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [player, setPlayer] = useState<PlayerState>(() => load(Math.random));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [welcomeBack, setWelcomeBack] = useState<{ earned: number; ms: number } | null>(null);
  const toastId = useRef(0);
  const toastRef = useRef<(text: string, kind?: Toast['kind']) => void>(() => {});
  const first = useRef(true);

  // Offline earnings once on start.
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    setPlayer((p) => {
      const r = collectIdle(p, Date.now());
      if (r.earned > 0 && r.ms > 60_000) setWelcomeBack({ earned: r.earned, ms: r.ms });
      return r.state;
    });
  }, []);

  // Managers tick every second while the app is open.
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      setPlayer((p) => {
        const idle = idleRate(p) > 0 ? collectIdle(p, now).state : { ...p, lastSeen: now };
        const sp = collectSparks(idle, now);
        if (sp.daily || sp.trickle > 1) {
          const parts = [sp.daily ? `+${sp.daily} daily Sparks` : '', sp.trickle > 1 ? `+${sp.trickle} Sparks while you were away` : ''].filter(Boolean);
          setTimeout(() => toastRef.current(parts.join(' and ') + '!', 'good'), 0);
        }
        return sp.state;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Autosave (throttled by React batching; localStorage writes are cheap at this size).
  useEffect(() => {
    save(player);
  }, [player]);

  useEffect(() => {
    const onHide = () => save({ ...player, lastSeen: Date.now() });
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [player]);

  const update = useCallback((fn: (p: PlayerState) => PlayerState) => setPlayer(fn), []);
  const toast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);
  toastRef.current = toast;
  const reset = useCallback(() => {
    wipeSave();
    location.reload();
  }, []);

  return (
    <Ctx.Provider value={{ player, update, toast, toasts, welcomeBack, dismissWelcome: () => setWelcomeBack(null), reset }}>
      {children}
    </Ctx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

export function fmt(n: number): string {
  if (n < 10 && !Number.isInteger(n)) return (Math.floor(n * 10) / 10).toString();
  if (n < 1000) return Math.floor(n).toString();
  const units = ['K', 'M', 'B', 'T'];
  let u = -1;
  let v = n;
  while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  return `${v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0)}${units[u]}`;
}

export function fmtDuration(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}
