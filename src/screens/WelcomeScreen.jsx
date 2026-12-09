import { useCallback, useMemo, useRef, useState } from 'react';
import { Archive, Layers, Swords } from 'lucide-react';
import { useCardDb } from '../hooks/useCardDb';
import { useAuth } from '../auth/context';
import CardWallRow from '../components/CardWallRow';
import AuthSheet from '../components/auth/AuthSheet';
import { clearPendingShare } from '../share/pendingShare';
import { clearPendingDeckShare } from '../share/pendingDeckShare';
import { closeGame } from '../play/pendingGame';
import { useTheme } from '../lib/themes';

const SHOWCASE_RARITIES = new Set(['Leader', 'SuperRare', 'SecretRare', 'Special', 'TreasureRare']);
// Speeds in px/second; slightly different so the rows drift against each other.
const ROWS = [{ speed: 22 }, { speed: 15 }, { speed: 28 }];
const DESKTOP_ROWS = [{ speed: 20 }, { speed: 14 }, { speed: 26 }, { speed: 17 }, { speed: 23 }];
const CARD_WIDTH = 96;
const DESKTOP_CARD_WIDTH = 132;

const HIGHLIGHTS = [
  { icon: Layers, title: 'Smart Deck Builder', desc: 'Leader legality rules, cost curves, and live inventory ownership.' },
  { icon: Archive, title: 'Collection & Sharing', desc: 'Organize by binder or box, import Collectr CSVs, and share live lists.' },
  { icon: Swords, title: 'Play & Matchup Stats', desc: 'Host live brackets, Swiss, or bounties, and log local leader matchups.' }
];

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
  const { logoSrc } = useTheme();
  const [sheet, setSheet] = useState(null);

  const pool = useMemo(
    () => shuffle(cards.filter((c) => SHOWCASE_RARITIES.has(c.rarity) && c.img)),
    [cards]
  );

  // Deals cards from the shuffled pool in order, so nothing repeats until the whole pool is used.
  const cursor = useRef(0);
  const pickCard = useCallback(() => pool[cursor.current++ % pool.length], [pool]);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden lg:grid lg:grid-cols-12">
      {/* Mobile card wall (unchanged) */}
      <div className="relative min-h-0 flex-1 overflow-hidden pt-[env(safe-area-inset-top)] lg:hidden">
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

      {/* Left editorial hero / Mobile bottom panel */}
      <div className="relative -mt-24 shrink-0 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center animate-rise lg:z-10 lg:col-span-5 xl:col-span-5 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:px-12 xl:px-16 lg:pb-0 lg:text-left">
        <div className="lg:mx-auto lg:w-full lg:max-w-md">
          <div className="lg:flex lg:items-center lg:gap-4">
            <img
              src={logoSrc}
              alt=""
              width={80}
              height={80}
              className="mx-auto h-20 w-20 lg:mx-0 lg:h-16 lg:w-16 object-contain drop-shadow-[0_8px_30px_color-mix(in_srgb,var(--color-blood-500)_55%,transparent)]"
            />
            <div>
              <h1 className="mt-3 lg:mt-0 text-4xl lg:text-5xl font-black tracking-tight">
                WAR <span className="text-blood-500">TCG</span>
              </h1>
              <p className="hidden lg:block mt-0.5 text-xs font-bold uppercase tracking-[0.18em] text-zinc-500">
                One Piece TCG Companion
              </p>
            </div>
          </div>

          <p className="mx-auto mt-2 max-w-xs text-[15px] leading-snug text-zinc-400 lg:mx-0 lg:mt-5 lg:max-w-md lg:text-lg lg:leading-relaxed lg:text-zinc-300">
            Every One Piece card, your decks, and tournaments, all in one place.
          </p>

          <ul className="hidden lg:mt-7 lg:block lg:space-y-3.5">
            {HIGHLIGHTS.map(({ icon: Icon, title, desc }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-850 text-blood-400 ring-1 ring-white/10">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{title}</p>
                  <p className="text-xs leading-relaxed text-zinc-400">{desc}</p>
                </div>
              </li>
            ))}
          </ul>

          {invite && (
            <div className="mx-auto mt-4 max-w-sm lg:mx-0 lg:mt-6 lg:max-w-md rounded-2xl bg-blood-500/10 px-4 py-3 text-sm text-zinc-200 ring-1 ring-blood-500/30 animate-fade-in">
              <p>
                <span className="font-bold text-white">
                  {invite === 'game'
                    ? 'You’ve been invited to a game.'
                    : invite === 'deck'
                      ? 'A friend shared a deck with you.'
                      : 'A friend shared their inventory with you.'}
                </span>{' '}
                Log in or create an account to {invite === 'game' ? 'join' : 'see it'}.
              </p>
              <button
                onClick={() => (invite === 'game' ? closeGame() : invite === 'deck' ? clearPendingDeckShare() : clearPendingShare())}
                className="mt-1 text-xs font-bold text-zinc-400 hover:text-white"
              >
                Not now
              </button>
            </div>
          )}

          {redirectError && (
            <p className="mx-auto mt-4 max-w-sm lg:mx-0 lg:max-w-md rounded-2xl bg-blood-500/10 px-4 py-3 text-sm text-blood-300 ring-1 ring-blood-500/30">
              Google sign-in didn’t finish. Please try again.
            </p>
          )}

          <div className="mx-auto mt-6 max-w-sm space-y-2.5 lg:mx-0 lg:mt-8 lg:max-w-md">
            <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              <button
                onClick={() => setSheet('signup')}
                className="w-full rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-4 lg:py-3.5 text-base font-black text-white shadow-xl shadow-blood-600/40 ring-1 ring-white/15 transition hover:brightness-110 active:scale-[0.98]"
              >
                Create account
              </button>
              <button
                onClick={() => setSheet('login')}
                className="w-full rounded-2xl bg-ink-800 py-4 lg:py-3.5 text-base font-bold text-white ring-1 ring-white/10 transition hover:bg-ink-700 active:scale-[0.98]"
              >
                Log in
              </button>
            </div>
            <button
              onClick={continueAsGuest}
              className="w-full py-2 text-sm font-semibold text-zinc-500 transition hover:text-zinc-200 active:text-zinc-300 lg:text-left"
            >
              Just browse cards as a guest →
            </button>
          </div>
        </div>
      </div>

      {/* Desktop right-side kinetic card showcase */}
      <div className="relative hidden lg:block lg:col-span-7 xl:col-span-7 overflow-hidden">
        <div className="absolute -inset-x-12 -inset-y-12 flex flex-col justify-center gap-4 -rotate-6 animate-fade-in">
          {pool.length > 0
            ? DESKTOP_ROWS.map((row, i) => (
                <CardWallRow key={i} pickCard={pickCard} speed={row.speed} cardWidth={DESKTOP_CARD_WIDTH} reverseStart={i % 2 === 1} />
              ))
            : DESKTOP_ROWS.map((_, i) => (
                <div key={i} className="flex gap-4">
                  {Array.from({ length: 8 }).map((__, j) => (
                    <div key={j} className="skeleton aspect-[63/88] w-[132px] shrink-0 rounded-xl" />
                  ))}
                </div>
              ))}
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-44 bg-gradient-to-r from-ink-900 via-ink-900/75 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-ink-900 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-ink-900 to-transparent" />
      </div>

      {sheet && <AuthSheet key={sheet} initialMode={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
