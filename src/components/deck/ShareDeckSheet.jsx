import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Link2, Loader2, Share2, StopCircle } from 'lucide-react';
import { renderSVG } from 'uqr';
import Sheet from '../Sheet';
import { useAuth } from '../../auth/context';
import { useNow } from '../../hooks/useNow';
import { createDeckShare, deckShareLink, stopDeckShare } from '../../lib/deckShare';
import { sendFriendInvites } from '../../lib/friends';
import { timeLeft } from '../../lib/share';
import FriendPicker from '../friends/FriendPicker';
import { ErrorNote } from '../auth/fields';

export default function ShareDeckSheet({ name, leader, leaderArt, cards, onClose }) {
  const { user, profile } = useAuth();
  const now = useNow(15_000);
  const [share, setShare] = useState(null); // { code, expiresAt }
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [stopping, setStopping] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    createDeckShare({ uid: user.uid, username: profile.username, name, leader, leaderArt, cards })
      .then((res) => setShare(res))
      .catch((err) =>
        setError(
          err.code === 'permission-denied'
            ? 'Firestore denied creating a deck share. Publish the updated firestore.rules first.'
            : 'Couldn’t create a deck share. Check your connection and try again.'
        )
      );
  }, [user.uid, profile.username, name, leader, leaderArt, cards]);

  const link = share ? deckShareLink(share.code) : '';
  const qr = useMemo(
    () => (link ? `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(link, { border: 2, ecc: 'M' }))}` : ''),
    [link]
  );

  const copy = async () => {
    if (!link) return;
    await navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const nativeShare = () =>
    navigator.share?.({ title: `${name} — War TCG deck`, text: `Check out my deck on War TCG (code ${share.code})`, url: link }).catch(() => {});

  const revoke = async () => {
    if (!share || stopping) return;
    setStopping(true);
    try {
      await stopDeckShare(share.code).catch(() => {});
      onClose();
    } finally {
      setStopping(false);
    }
  };

  return (
    <Sheet label="Share deck" onClose={onClose}>
      <div className="space-y-5 pt-2 text-center">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Share deck</h2>
          <p className="mt-1 truncate text-sm text-zinc-400">{name}</p>
        </div>

        {!share && !error && (
          <div className="py-12">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-blood-400" />
            <p className="mt-3 text-sm text-zinc-400">Creating share code…</p>
          </div>
        )}

        <ErrorNote>{error}</ErrorNote>

        {share && (
          <div className="space-y-4 animate-fade-in">
            <FriendPicker
              heading="Send deck to friends"
              actionLabel="Send"
              sentLabel="Sent"
              onSend={(toUids) =>
                sendFriendInvites({
                  toUids,
                  fromUid: user.uid,
                  fromName: profile.username,
                  kind: 'deck',
                  code: share.code,
                  title: `${profile.username} shared a deck`,
                  subtitle: name
                })
              }
            />

            <div className="mx-auto w-48 rounded-3xl bg-white p-3 shadow-2xl shadow-blood-600/30">
              <img src={qr} alt={`QR code for deck ${share.code}`} className="h-full w-full" />
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-500">Or share deck code</p>
              <p className="mt-1 font-mono text-3xl font-black tracking-[0.25em] text-white">{share.code}</p>
              <p className="mt-1 text-xs text-zinc-400">
                {timeLeft(share.expiresAt - now)} · valid 24h
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={copy}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
              {navigator.share ? (
                <button
                  type="button"
                  onClick={nativeShare}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3 text-sm font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
                >
                  <Share2 className="h-4 w-4" /> Send
                </button>
              ) : (
                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-800 py-3 text-sm font-bold ring-1 ring-white/10 transition hover:bg-ink-700"
                >
                  <Link2 className="h-4 w-4" /> Open link
                </a>
              )}
            </div>

            <button
              type="button"
              disabled={stopping}
              onClick={revoke}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-ink-850 py-3 text-xs font-bold text-blood-300 ring-1 ring-white/10 transition hover:bg-ink-800 active:scale-[0.98] disabled:opacity-50"
            >
              <StopCircle className="h-4 w-4" /> {stopping ? 'Stopping…' : 'Stop share'}
            </button>

            <p className="text-xs text-zinc-500">
              Friends receive a tap-to-open invite in their notifications — or anyone else can scan the QR or type the code.
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
