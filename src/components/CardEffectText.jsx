// Renders One Piece TCG card effect / trigger text with authentic color-coded inline flag pills
// for official OPTCG keywords (e.g. [On Play], [Blocker], [Once Per Turn], [Counter], [DON!! x1]),
// while intentionally leaving card names in brackets (e.g. [Monkey.D.Luffy] on searchers) as plain text.

const PILL_STYLES = {
  blue: 'bg-sky-600 text-white ring-sky-400/45',
  orange: 'bg-orange-500 text-white ring-orange-300/50',
  pink: 'bg-pink-600 text-white ring-pink-400/45',
  red: 'bg-red-600 text-white ring-red-400/45',
  black: 'bg-zinc-950 text-white ring-white/35',
  yellow: 'bg-amber-400 text-zinc-950 ring-amber-200/70'
};

// Exact canonical OPTCG flag lookup (normalized key -> { label, color }).
const FLAG_MAP = new Map([
  // Blue: triggered / timing / turn abilities
  ['on play', { label: 'On Play', color: 'blue' }],
  ['activate: main', { label: 'Activate: Main', color: 'blue' }],
  ['activate:main', { label: 'Activate: Main', color: 'blue' }],
  ['when attacking', { label: 'When Attacking', color: 'blue' }],
  ['on k.o.', { label: 'On K.O.', color: 'blue' }],
  ['your turn', { label: 'Your Turn', color: 'blue' }],
  ["opponent's turn", { label: "Opponent's Turn", color: 'blue' }],
  ['end of your turn', { label: 'End of Your Turn', color: 'blue' }],
  ["on your opponent's attack", { label: "On Your Opponent's Attack", color: 'blue' }],
  ['on block', { label: 'On Block', color: 'blue' }],
  ['main', { label: 'Main', color: 'blue' }],

  // Orange: combat / keyword traits
  ['blocker', { label: 'Blocker', color: 'orange' }],
  ['rush', { label: 'Rush', color: 'orange' }],
  ['rush: character', { label: 'Rush: Character', color: 'orange' }],
  ['rush:character', { label: 'Rush: Character', color: 'orange' }],
  ['double attack', { label: 'Double Attack', color: 'orange' }],
  ['banish', { label: 'Banish', color: 'orange' }],
  ['unblockable', { label: 'Unblockable', color: 'orange' }],

  // Pink: usage limit
  ['once per turn', { label: 'Once Per Turn', color: 'pink' }],

  // Red: counter event timing
  ['counter', { label: 'Counter', color: 'red' }],

  // Yellow: trigger
  ['trigger', { label: 'Trigger', color: 'yellow' }]
]);

const DON_FLAG_RE = /^don!!\s*([x×]|[-−–])\s*(\d+)$/i;

function matchOptcgFlag(innerText) {
  const norm = innerText
    .trim()
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .toLowerCase();

  const known = FLAG_MAP.get(norm);
  if (known) return known;

  const donMatch = norm.match(DON_FLAG_RE);
  if (donMatch) {
    const op = /[x×]/i.test(donMatch[1]) ? 'x' : '-';
    return { label: `DON!! ${op}${donMatch[2]}`, color: 'black' };
  }

  return null;
}

export default function CardEffectText({ text }) {
  if (!text) return null;

  const parts = [];
  const re = /\[([^[\]\n]+)\]/g;
  let lastIdx = 0;
  let match;

  while ((match = re.exec(text)) !== null) {
    const flag = matchOptcgFlag(match[1]);
    if (!flag) continue; // Ignore card names like [Monkey.D.Luffy] or [Nami]

    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    parts.push({ flag, key: `${match.index}-${flag.label}` });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }

  return (
    <>
      {parts.map((part, i) =>
        typeof part === 'string' ? (
          <span key={i}>{part}</span>
        ) : (
          <span
            key={part.key}
            className={`mx-0.5 inline-flex items-center rounded-md px-1.5 py-[1px] align-baseline text-[11px] font-black leading-tight tracking-wide shadow-sm ring-1 first:ml-0 ${PILL_STYLES[part.flag.color]}`}
          >
            {part.flag.label}
          </span>
        )
      )}
    </>
  );
}
