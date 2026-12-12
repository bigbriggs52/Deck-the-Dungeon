// Build number, device ID and save codes (move a save to another device by copy and paste).
import { PlayerState, fromSaveObject } from './player';
import { Rng } from './rng';

export const BUILD = { number: __BUILD__, commit: __COMMIT__, date: __BUILD_DATE__ };
export function buildLabel(): string {
  return BUILD.number === 'dev' ? `dev (${BUILD.commit})` : `Build ${BUILD.number} (${BUILD.commit}, ${BUILD.date})`;
}

const DEVICE_KEY = 'deck-the-dungeon-device';
/** A random ID made once per device, like DTD-7K3P-Q9XA. Kept even if the save is reset. */
export function deviceId(): string {
  try {
    const have = localStorage.getItem(DEVICE_KEY);
    if (have) return have;
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const s = Array.from(bytes, (b) => abc[b % abc.length]).join('');
    const id = `DTD-${s.slice(0, 4)}-${s.slice(4)}`;
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return 'DTD-UNKNOWN';
  }
}

const PREFIX = 'DTD1-';
function toB64(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export interface SaveCodeInfo { from: string; build: string; savedAt: number }

/** A save code: the whole save, zipped, as text you can paste on another device. */
export async function makeSaveCode(p: PlayerState): Promise<string> {
  const json = JSON.stringify({ v: 1, from: deviceId(), build: BUILD.number, savedAt: Date.now(), player: p });
  const zipped = await pipe(new TextEncoder().encode(json), new CompressionStream('gzip'));
  return PREFIX + toB64(zipped);
}

export async function readSaveCode(code: string, rng: Rng): Promise<{ player: PlayerState; info: SaveCodeInfo } | null> {
  try {
    const clean = code.trim().replace(/\s+/g, '');
    if (!clean.startsWith(PREFIX)) return null;
    const json = new TextDecoder().decode(await pipe(fromB64(clean.slice(PREFIX.length)), new DecompressionStream('gzip')));
    const obj = JSON.parse(json);
    const player = fromSaveObject(obj.player, rng);
    if (!player) return null;
    return { player, info: { from: obj.from, build: obj.build, savedAt: obj.savedAt } };
  } catch {
    return null;
  }
}

/** Ask the server for the newest build. If it's newer, fetch it and reload. */
export async function checkForUpdate(): Promise<{ status: 'latest' | 'updating' | 'offline'; latest?: string }> {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const { build } = (await r.json()) as { build: string };
    if (build === BUILD.number) return { status: 'latest', latest: build };
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update().catch(() => undefined);
    // The service worker reloads the page when the new build is ready; reload anyway as a fallback.
    setTimeout(() => location.reload(), 4000);
    return { status: 'updating', latest: build };
  } catch {
    return { status: 'offline' };
  }
}
