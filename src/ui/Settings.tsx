import { useState } from 'react';
import { SUGGESTION_URL } from '../config';
import { BUILD, buildLabel, checkForUpdate, deviceId, makeSaveCode, readSaveCode } from '../game/device';
import type { PlayerState } from '../game/player';
import { useStore } from './store';

export function Settings({ onClose }: { onClose: () => void }) {
  const { player, update, toast, reset } = useStore();
  const [code, setCode] = useState('');
  const [paste, setPaste] = useState('');
  const [pending, setPending] = useState<{ player: PlayerState; from: string; build: string; savedAt: number } | null>(null);
  const [idea, setIdea] = useState('');
  const [sending, setSending] = useState(false);
  const [sure, setSure] = useState(false);
  const [checking, setChecking] = useState(false);
  const doCheck = async () => {
    setChecking(true);
    const res = await checkForUpdate();
    if (res.status === 'latest') { toast(`You're on the newest version (build ${res.latest}).`, 'good'); setChecking(false); }
    else if (res.status === 'offline') { toast("Couldn't reach the server. Check your connection.", 'bad'); setChecking(false); }
    else toast(`Updating to build ${res.latest}... the game will restart.`, 'good');
  };
  const dev = deviceId();

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${what} copied.`, 'good'); } catch { toast('Could not copy. Press and hold the text to copy it.', 'bad'); }
  };

  const exportSave = async () => {
    const c = await makeSaveCode(player);
    setCode(c);
    copy(c, 'Save code');
  };

  const checkImport = async () => {
    const res = await readSaveCode(paste, Math.random);
    if (!res) { toast("That doesn't look like a save code.", 'bad'); return; }
    setPending({ player: res.player, ...res.info });
  };

  const sendIdea = async () => {
    const text = idea.trim();
    if (!text) return;
    const note = `${text}\n\n(${buildLabel()}, device ${dev}, level ${player.level})`;
    if (SUGGESTION_URL) {
      setSending(true);
      try {
        const r = await fetch(SUGGESTION_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ message: text, build: BUILD.number, commit: BUILD.commit, device: dev, level: player.level }) });
        if (!r.ok) throw new Error(String(r.status));
        toast('Thanks! Suggestion sent.', 'good');
        setIdea('');
      } catch {
        toast('Could not send right now. Try again later.', 'bad');
      } finally {
        setSending(false);
      }
      return;
    }
    if (navigator.share) {
      try { await navigator.share({ title: 'Deck the Dungeon suggestion', text: note }); setIdea(''); return; } catch { /* cancelled */ }
    }
    copy(note, 'Suggestion');
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal settings" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>

        <section>
          <h3>Suggestion box</h3>
          <textarea value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Ideas, bugs, cards you want, anything." rows={4} maxLength={2000} />
          <button className="btn" disabled={!idea.trim() || sending} onClick={sendIdea}>{sending ? 'Sending...' : 'Send suggestion'}</button>
          {!SUGGESTION_URL && <p className="muted small">For now this opens your share menu (or copies the message) so you can send it however you like.</p>}
        </section>

        <section>
          <h3>Move your save to another device</h3>
          <p className="muted small">Copy a save code here, send it to yourself, then paste it on the other device. Real online saves come with accounts in the PvP update.</p>
          <button className="btn" onClick={exportSave}>Copy save code</button>
          {code && <textarea readOnly value={code} rows={3} onFocus={(e) => e.currentTarget.select()} />}
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste a save code from another device" rows={3} />
          <button className="btn ghost" disabled={!paste.trim()} onClick={checkImport}>Load save code</button>
          {pending && (
            <div className="merge-warn">
              <p>This save is level <b>{pending.player.level}</b> with <b>{pending.player.collection.length}</b> cards, from device {pending.from} on build {pending.build}, saved {new Date(pending.savedAt).toLocaleString()}.</p>
              <p>Loading it <b>replaces everything on this device</b>.</p>
              <button className="btn danger" onClick={() => { update(() => pending.player); setPending(null); setPaste(''); toast('Save loaded.', 'good'); onClose(); }}>Replace my save</button>
              <button className="btn ghost" onClick={() => setPending(null)}>Cancel</button>
            </div>
          )}
        </section>

        <section>
          <h3>About</h3>
          <div className="about-row"><span>Game version</span><b>{buildLabel()}</b></div>
          <button className="btn" disabled={checking} onClick={doCheck}>{checking ? 'Checking...' : 'Check for update'}</button>
          <div className="about-row"><span>Device ID</span><b onClick={() => copy(dev, 'Device ID')}>{dev}</b></div>
          {sure
            ? <button className="btn danger" onClick={reset}>Yes, erase everything</button>
            : <button className="btn ghost" onClick={() => setSure(true)}>Reset save...</button>}
        </section>

        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
