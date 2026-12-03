import { useCallback, useMemo, useRef, useState } from 'react';
import { useCardDb } from '../hooks/useCardDb';
import { useAuth } from '../auth/context';
import CardWallRow from '../components/CardWallRow';
import AuthSheet from '../components/auth/AuthSheet';
import { clearPendingShare } from '../share/pendingShare';
import { closeGame } from '../play/pendingGame';

const SHOWCASE_RARITIES = new Set(['Leader', 'SuperRare', 'SecretRare', 'Special', 'TreasureRare']);
// Speeds in px/second; slightly different so the rows drift against each other.
const ROWS = [{ speed: 22 }, { speed: 15 }, { speed: 28 }];
const CARD_WIDTH = 96;

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function WelcomeScreen({ invite = null }) {
  const { cards } = useCardDb();
  const { continueAsGuest, redirectError } = useAuth();
  const [sheet, setSheet] = useState(null);

  const pool = useMemo(
    () => shuffle(cards.filter((c) => SHOWCASE_RARITIES.has(c.rarity) && c.img)),
    [cards]
  );

  // Deals cards from the shuffled pool in order, so nothing repeats until the whole pool is used.
  const cursor = useRef(0);
  const pickCard = useCallback(() => pool[cursor.current++ % pool.length], [pool]);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      <div className="relative min-h-0 flex-1 overflow-hidden pt-[env(safe-area-inset-top)]">
        <div className="-mx-6 mt-8 -rotate-6 space-y-3 animate-fade-in">
          {pool.length > 0
            ? ROWS.map((row, i) => (
                <CardWallRow key={i} pickCard={pickCard} speed={row.speed} cardWidth={CARD_WIDTH} reverseStart={i % 2 === 1} />
              ))
            : ROWS.map((_, i) => (
                <div key={i} className="flex gap-3">
                  {Array.from({ length: 6 }).map((__, j) => (
                    <div key={j} className="skeleton aspect-[63/88] w-[96px] shrink-0 rounded-xl" />
                  ))}
                </div>
              ))}
        </div>
        {/* Fade the card wall into the background */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-ink-900 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-b from-transparent via-ink-900/85 to-ink-900" />
      </div>

      <div className="relative -mt-24 shrink-0 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center animate-rise">
        <img
          src={`${import.meta.env.BASE_URL}logo.webp`}
          alt=""
          width={80}
          height={80}
          className="mx-auto h-20 w-20 object-contain drop-shadow-[0_8px_30px_rgba(239,43,45,0.55)]"
        />
        <h1 className="mt-3 text-4xl font-black tracking-tight">
          WAR <span className="text-blood-500">TCG</span>
        </h1>
        <p className="mx-auto mt-2 max-w-xs text-[15px] leading-snug text-zinc-400">
          Every One Piece card, your decks, and tournaments, all in your pocket.
        </p>

        {invite && (
          <div className="mx-auto mt-4 max-w-sm rounded-2xl bg-blood-500/10 px-4 py-3 text-sm text-zinc-200 ring-1 ring-blood-500/30 animate-fade-in">
            <p>
              <span className="font-bold text-white">
                {invite === 'game' ? 'You’ve been invited to a game.' : 'A friend shared their inventory with you.'}
              </span>{' '}
              Log in or create an account to {invite === 'game' ? 'join' : 'see it'}.
            </p>
            <button onClick={() => (invite === 'game' ? closeGame() : clearPendingShare())} className="mt-1 text-xs font-bold text-zinc-400">
              Not now
            </button>
          </div>
        )}

        {redirectError && (
          <p className="mx-auto mt-4 max-w-sm rounded-2xl bg-blood-500/10 px-4 py-3 text-sm text-blood-300 ring-1 ring-blood-500/30">
            Google sign-in didn’t finish. Please try again.
          </p>
        )}

        <div className="mx-auto mt-6 max-w-sm space-y-2.5">
          <button
            onClick={() => setSheet('signup')}
            className="w-full rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-4 text-base font-black text-white shadow-xl shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-[0.98]"
          >
            Create account
          </button>
          <button
            onClick={() => setSheet('login')}
            className="w-full rounded-2xl bg-ink-800 py-4 text-base font-bold text-white ring-1 ring-white/10 transition active:scale-[0.98]"
          >
            Log in
          </button>
          <button
            onClick={continueAsGuest}
            className="w-full py-2 text-sm font-semibold text-zinc-500 transition active:text-zinc-300"
          >
            Just browse cards as a guest
          </button>
        </div>
      </div>

      {sheet && <AuthSheet key={sheet} initialMode={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
