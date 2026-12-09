import { useState } from 'react';
import { useAuth } from '../auth/context';
import { useUsernameCheck } from '../auth/useUsernameCheck';
import { friendlyAuthError } from '../lib/authErrors';
import { ErrorNote, Field, PrimaryButton, TextInput, UsernameHint } from '../components/auth/fields';
import { useTheme } from '../lib/themes';

export default function UsernameScreen() {
  const { user, claimUsername, signOut } = useAuth();
  const { logoSrc } = useTheme();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = useUsernameCheck(username);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await claimUsername(username);
    } catch (err) {
      setError(friendlyAuthError(err));
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-center px-6 py-[max(2rem,env(safe-area-inset-top))] animate-rise">
      <div className="mx-auto w-full max-w-sm">
        <img
          src={logoSrc}
          alt=""
          className="mx-auto h-16 w-16 object-contain drop-shadow-[0_8px_30px_color-mix(in_srgb,var(--color-blood-500)_55%,transparent)]"
        />
        <h1 className="mt-4 text-center text-2xl font-black tracking-tight">Pick your pirate name</h1>
        <p className="mt-1 text-center text-sm text-zinc-400">
          This is how other players will see you in tournaments.
        </p>

        <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
          <Field label="Username" hint={<UsernameHint status={status} />}>
            <TextInput
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="StrawHatKing"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={20}
              autoFocus
            />
          </Field>
          <ErrorNote>{error}</ErrorNote>
          <PrimaryButton type="submit" loading={busy} disabled={status === 'taken' || status === 'invalid'}>
            Set sail
          </PrimaryButton>
        </form>

        <p className="mt-6 text-center text-xs text-zinc-500">
          Signed in as {user?.email}.{' '}
          <button onClick={signOut} className="font-bold text-blood-400">
            Use a different account
          </button>
        </p>
      </div>
    </div>
  );
}
