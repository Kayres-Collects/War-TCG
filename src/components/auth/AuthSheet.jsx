import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import Sheet from '../Sheet';
import { useAuth } from '../../auth/context';
import { useUsernameCheck } from '../../auth/useUsernameCheck';
import { friendlyAuthError } from '../../lib/authErrors';
import { ErrorNote, Field, GoogleButton, PasswordInput, PrimaryButton, TextInput, UsernameHint } from './fields';

const TITLES = {
  signup: ['Join the crew', 'Create your War TCG account.'],
  login: ['Welcome back', 'Log in to your War TCG account.'],
  reset: ['Reset password', 'We’ll email you a reset link.']
};

export default function AuthSheet({ initialMode = 'signup', onClose }) {
  const auth = useAuth();
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const usernameStatus = useUsernameCheck(username);

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setResetSent(false);
  };

  const run = async (kind, fn) => {
    setError('');
    setBusy(kind);
    try {
      await fn();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (mode === 'signup') {
      if (usernameStatus === 'taken') return setError(friendlyAuthError({ code: 'username/taken' }));
      if (usernameStatus === 'invalid') return setError(friendlyAuthError({ code: 'username/invalid' }));
      run('email', () => auth.signUpWithEmail({ email, password, username }));
    } else if (mode === 'login') {
      run('email', () => auth.signInWithEmail({ email, password }));
    } else {
      run('email', async () => {
        await auth.resetPassword(email);
        setResetSent(true);
      });
    }
  };

  const [title, subtitle] = TITLES[mode];

  return (
    <Sheet label={title} onClose={onClose}>
      <div className="space-y-5 pt-2">
        <div className="text-center">
          <h2 className="text-2xl font-black tracking-tight">{title}</h2>
          <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>
        </div>

        {mode !== 'reset' && (
          <>
            <GoogleButton loading={busy === 'google'} disabled={!!busy} onClick={() => run('google', auth.signInWithGoogle)} />
            <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-600">
              <span className="h-px flex-1 bg-white/10" />
              or with email
              <span className="h-px flex-1 bg-white/10" />
            </div>
          </>
        )}

        {resetSent ? (
          <div className="rounded-2xl bg-ink-850 p-5 text-center ring-1 ring-white/10 animate-fade-in">
            <MailCheck className="mx-auto h-8 w-8 text-blood-400" />
            <p className="mt-2 text-sm text-zinc-300">
              If an account exists for <span className="font-semibold text-white">{email}</span>, a reset link is on its way.
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            {mode === 'signup' && (
              <Field label="Username" hint={<UsernameHint status={usernameStatus} />}>
                <TextInput
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="StrawHatKing"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={20}
                  required
                />
              </Field>
            )}

            <Field label="Email">
              <TextInput
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                autoCapitalize="none"
                required
              />
            </Field>

            {mode !== 'reset' && (
              <Field label="Password">
                <PasswordInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={6}
                  required
                />
              </Field>
            )}

            {mode === 'login' && (
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="-mt-1 px-1 text-xs font-semibold text-blood-400"
              >
                Forgot password?
              </button>
            )}

            <ErrorNote>{error}</ErrorNote>

            <PrimaryButton type="submit" loading={busy === 'email'} disabled={!!busy}>
              {mode === 'signup' ? 'Create account' : mode === 'login' ? 'Log in' : 'Send reset link'}
            </PrimaryButton>
          </form>
        )}

        <p className="pb-1 text-center text-sm text-zinc-400">
          {mode === 'signup' ? 'Already have an account? ' : mode === 'login' ? 'New to War TCG? ' : 'Remembered it? '}
          <button
            type="button"
            onClick={() => switchMode(mode === 'signup' ? 'login' : mode === 'login' ? 'signup' : 'login')}
            className="font-bold text-blood-400"
          >
            {mode === 'signup' ? 'Log in' : mode === 'login' ? 'Create one' : 'Back to log in'}
          </button>
        </p>
      </div>
    </Sheet>
  );
}
