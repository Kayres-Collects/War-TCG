import { useEffect, useState } from 'react';
import { USERNAME_RE, useAuth } from './context';

// Live "is this username free?" check, debounced while typing.
export function useUsernameCheck(name) {
  const { isUsernameAvailable, configured } = useAuth();
  const [result, setResult] = useState({ name: '', status: 'idle' });
  const trimmed = name.trim();
  const valid = USERNAME_RE.test(trimmed);

  useEffect(() => {
    if (!valid || !configured) return;
    let active = true;
    const t = setTimeout(() => {
      isUsernameAvailable(trimmed)
        .then((ok) => active && setResult({ name: trimmed, status: ok ? 'available' : 'taken' }))
        .catch(() => active && setResult({ name: trimmed, status: 'idle' }));
    }, 400);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [trimmed, valid, configured, isUsernameAvailable]);

  if (!trimmed) return 'idle';
  if (!valid) return 'invalid';
  if (!configured) return 'idle';
  return result.name === trimmed ? result.status : 'checking';
}
