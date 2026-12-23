import { useState } from 'react';
import { MatchClock } from '../components/play/fx';
import { getTvTimerStart } from '../lib/tvCast';

// Mounts only when the TV reaches the live table screen (after intros & phone lock-ins),
// starting the countdown from the latest phone confirmation or the moment the table screen appears.
export default function TvMatchTimer({ liveMatches, actions, minutes, overtime }) {
  const [mountedAt] = useState(() => Date.now());
  const startedAt = getTvTimerStart(liveMatches, actions, mountedAt);
  if (!startedAt || !minutes) return null;
  return <MatchClock dealtAt={startedAt} minutes={minutes} overtime={overtime} alarm />;
}
