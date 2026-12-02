import { useState } from 'react';
import { Check, Eye, EyeOff, Loader2, X } from 'lucide-react';

const inputClass =
  'w-full rounded-2xl bg-ink-800/90 px-4 py-3.5 text-base ring-1 ring-white/10 transition placeholder:text-zinc-500 focus:bg-ink-800 focus:outline-none focus:ring-2 focus:ring-blood-500/70';

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block px-1 text-xs font-bold uppercase tracking-[0.12em] text-zinc-400">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block px-1 text-xs">{hint}</span>}
    </label>
  );
}

export function TextInput(props) {
  return <input {...props} className={inputClass} />;
}

export function PasswordInput({ autoComplete, ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        className={`${inputClass} pr-12`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 active:scale-90 transition"
      >
        {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </div>
  );
}

export function UsernameHint({ status }) {
  const map = {
    idle: ['text-zinc-500', null, '3–20 letters, numbers, or underscores'],
    invalid: ['text-blood-300', X, '3–20 letters, numbers, or underscores'],
    checking: ['text-zinc-400', Loader2, 'Checking…'],
    available: ['text-emerald-400', Check, 'Available'],
    taken: ['text-blood-300', X, 'Already taken']
  };
  const [color, Icon, text] = map[status];
  return (
    <span className={`flex items-center gap-1 ${color}`}>
      {Icon && <Icon className={`h-3.5 w-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />}
      {text}
    </span>
  );
}

export function PrimaryButton({ loading, children, ...props }) {
  return (
    <button
      {...props}
      disabled={loading || props.disabled}
      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-blood-500 to-blood-600 py-3.5 text-[15px] font-black text-white shadow-lg shadow-blood-600/40 ring-1 ring-white/15 transition active:scale-[0.98] disabled:opacity-60"
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function GoogleButton({ loading, ...props }) {
  return (
    <button
      type="button"
      {...props}
      disabled={loading || props.disabled}
      className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-white py-3.5 text-[15px] font-bold text-zinc-900 transition active:scale-[0.98] disabled:opacity-60"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
      )}
      Continue with Google
    </button>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-2xl bg-blood-500/10 px-4 py-3 text-sm text-blood-300 ring-1 ring-blood-500/30 animate-fade-in">
      {children}
    </p>
  );
}
