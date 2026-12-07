import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, KeyRound, Link2, QrCode, Share2, StopCircle } from 'lucide-react';
import { renderSVG } from 'uqr';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import Sheet from '../Sheet';
import QrScanner from '../QrScanner';
import { db } from '../../lib/firebase';
import { useAuth } from '../../auth/context';
import { useInventory } from '../../inventory/context';
import { useNow } from '../../hooks/useNow';
import {
  CODE_LENGTH,
  SHARE_HOURS,
  codeFromScan,
  createShare,
  isValidCode,
  normalizeCode,
  shareLink,
  stopShare,
  timeLeft
} from '../../lib/share';
import { setPendingShare } from '../../share/pendingShare';
import { sendFriendInvites } from '../../lib/friends';
import FriendPicker from '../friends/FriendPicker';
import { ErrorNote, PrimaryButton } from '../auth/fields';
import { ChoicePills, FieldLabel } from '../inventory/parts';

function useMyShares(uid) {
  const [shares, setShares] = useState([]);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'shares'), where('owner', '==', uid)),
        (snap) => setShares(snap.docs.map((d) => ({ code: d.id, ...d.data() }))),
        () => setShares([])
      ),
    [uid]
  );
  return shares;
}

function ShareResult({ code, expiresAt, sectionCount, uid, username }) {
  const now = useNow(15_000);
  const [copied, setCopied] = useState(false);
  const link = shareLink(code);
  const qr = useMemo(
    () => `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(link, { border: 2, ecc: 'M' }))}`,
    [link]
  );

  const copy = async () => {
    await navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const share = () =>
    navigator.share?.({ title: 'My War TCG inventory', text: `Browse my cards on War TCG (code ${code})`, url: link }).catch(() => {});

  return (
    <div className="space-y-4 text-center animate-fade-in">
      <FriendPicker
        heading="Send directly to friends"
        actionLabel="Send"
        sentLabel="Sent"
        onSend={(toUids) =>
          sendFriendInvites({
            toUids,
            fromUid: uid,
            fromName: username,
            kind: 'inventory',
            code,
            title: `${username} shared their inventory`,
            subtitle: `${sectionCount} ${sectionCount === 1 ? 'section' : 'sections'} ready to browse`
          })
        }
      />
      <div className="mx-auto w-48 rounded-3xl bg-white p-3 shadow-2xl shadow-blood-600/30">
        <img src={qr} alt={`QR code for share ${code}`} className="h-full w-full" />
      </div>
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-500">Or share code</p>
        <p className="mt-1 font-mono text-3xl font-black tracking-[0.25em] text-white">{code}</p>
        <p className="mt-1 text-xs text-zinc-400">
          {sectionCount} {sectionCount === 1 ? 'section' : 'sections'} · {timeLeft(expiresAt - now)}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={copy}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 active:scale-[0.98] transition"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
        {navigator.share ? (
          <button
            type="button"
            onClick={share}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3 text-sm font-black text-white ring-1 ring-white/15 shadow-lg shadow-blood-600/40 active:scale-[0.98] transition"
          >
            <Share2 className="h-4 w-4" /> Send
          </button>
        ) : (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10"
          >
            <Link2 className="h-4 w-4" /> Open link
          </a>
        )}
      </div>
      <p className="text-xs text-zinc-500">
        Friends get a direct link in their notifications — or anyone else can scan the QR or type the code.
      </p>
    </div>
  );
}

export default function ShareSheet({ initialTab = 'share', onClose }) {
  const { user, profile } = useAuth();
  const inv = useInventory();
  const hasSections = inv.sections.length > 0;
  const [tab, setTab] = useState(hasSections ? initialTab : 'friend');
  const shares = useMyShares(user.uid);
  const now = useNow(15_000);
  const [picked, setPicked] = useState(() => inv.sections.map((s) => s.id));
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);

  // Friend's code tab state
  const [friendCode, setFriendCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const validFriendCode = isValidCode(friendCode);

  const onScan = (text) => {
    const scanned = codeFromScan(text, 's');
    setScanning(false);
    if (isValidCode(scanned)) {
      setPendingShare(scanned);
      onClose();
    } else {
      setScanError('That QR code isn’t a War TCG share. Try again or type the code.');
    }
  };

  const openFriendCode = (e) => {
    e.preventDefault();
    if (!validFriendCode) return;
    setPendingShare(friendCode);
    onClose();
  };

  const active = shares
    .filter((s) => s.expiresAt.toMillis() > now)
    .sort((a, b) => b.expiresAt.toMillis() - a.expiresAt.toMillis());
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const sectionNames = (ids) =>
    ids.map((id) => inv.sections.find((s) => s.id === id)?.name).filter(Boolean).join(', ') || 'Deleted sections';

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const sectionIds = inv.sections.filter((s) => picked.includes(s.id)).map((s) => s.id);
      const code = await createShare({ uid: user.uid, username: profile.username, sectionIds, hours });
      setCreated({ code, expiresAt: Date.now() + hours * 3600_000, sectionCount: sectionIds.length });
    } catch {
      setError('Couldn’t create a share. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet label="Share & Friends" onClose={onClose}>
      {scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}
      <div className="space-y-5 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">
            {tab === 'friend' ? 'Friend’s inventory' : 'Share inventory'}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            {tab === 'friend'
              ? `Scan their QR code, or type the ${CODE_LENGTH}-character code they gave you.`
              : 'A friend can browse these cards and tell you which ones they want.'}
          </p>
        </div>

        {hasSections && (
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink-850 p-1 ring-1 ring-white/10">
            {[
              { id: 'share', label: 'Share mine', icon: Share2 },
              { id: 'friend', label: 'Friend’s code', icon: KeyRound }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-black transition ${
                  tab === id
                    ? 'bg-gradient-to-b from-blood-500 to-blood-600 text-white shadow'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        )}

        {tab === 'friend' ? (
          <form onSubmit={openFriendCode} className="space-y-5 text-center animate-fade-in">
            <button
              type="button"
              onClick={() => {
                setScanError('');
                setScanning(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-4 text-base font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-[0.98]"
            >
              <QrCode className="h-5 w-5" /> Scan QR code
            </button>
            {scanError && <p className="text-sm text-amber-300">{scanError}</p>}
            <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
              <span className="h-px flex-1 bg-white/10" /> or enter code <span className="h-px flex-1 bg-white/10" />
            </div>
            <input
              value={friendCode}
              onChange={(e) => setFriendCode(normalizeCode(e.target.value))}
              placeholder="ABC234"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              aria-label="Share code"
              className="w-full rounded-2xl bg-ink-800/90 py-4 text-center font-mono text-3xl font-black uppercase tracking-[0.35em] ring-1 ring-white/10 placeholder:text-zinc-700 focus:outline-none focus:ring-2 focus:ring-blood-500/70"
            />
            <PrimaryButton type="submit" disabled={!validFriendCode}>
              View cards
            </PrimaryButton>
          </form>
        ) : (
          <>
            {created ? (
              <>
                <ShareResult {...created} uid={user.uid} username={profile.username} />
                <button type="button" onClick={() => setCreated(null)} className="w-full py-1 text-sm font-bold text-blood-400">
                  Create another share
                </button>
              </>
            ) : (
              <>
                <div>
                  <FieldLabel>Sections to share</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {inv.sections.map((s) => {
                  const on = picked.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggle(s.id)}
                      aria-pressed={on}
                      className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold ring-1 transition active:scale-95 ${
                        on ? 'bg-white text-ink-900 ring-white' : 'bg-ink-800 text-zinc-400 ring-white/10'
                      }`}
                    >
                      {on && <Check className="h-3.5 w-3.5" />}
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <FieldLabel>Link lasts</FieldLabel>
              <ChoicePills
                options={SHARE_HOURS.map((h) => ({ value: h, label: h === 1 ? '1 hour' : `${h} hours` }))}
                value={hours}
                onChange={setHours}
              />
            </div>
            <ErrorNote>{error}</ErrorNote>
            <PrimaryButton type="button" loading={busy} disabled={!picked.length} onClick={create}>
              Create share & send to friends
            </PrimaryButton>
          </>
        )}

        {active.length > 0 && (
          <div>
            <FieldLabel>Active shares</FieldLabel>
            <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-white/10">
              {active.map((s) => (
                <li key={s.code} className="flex items-center gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setCreated({
                        code: s.code,
                        expiresAt: s.expiresAt.toMillis(),
                        sectionCount: s.sectionIds?.length ?? 0
                      })
                    }
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="font-mono text-base font-black tracking-[0.2em]">{s.code}</p>
                    <p className="truncate text-xs text-zinc-500">
                      {timeLeft(s.expiresAt.toMillis() - now)} · {sectionNames(s.sectionIds)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCreated({
                        code: s.code,
                        expiresAt: s.expiresAt.toMillis(),
                        sectionCount: s.sectionIds?.length ?? 0
                      })
                    }
                    className="rounded-full bg-ink-800 px-3 py-1.5 text-xs font-bold text-zinc-200 ring-1 ring-white/10 hover:bg-ink-700 active:scale-95"
                  >
                    Send
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopShare(s.code).catch(() => {});
                      if (created?.code === s.code) setCreated(null);
                    }}
                    className="flex items-center gap-1 rounded-full bg-ink-800 px-3 py-1.5 text-xs font-bold text-blood-300 ring-1 ring-white/10 active:scale-95"
                  >
                    <StopCircle className="h-3.5 w-3.5" /> Stop
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
          </>
        )}
      </div>
    </Sheet>
  );
}
