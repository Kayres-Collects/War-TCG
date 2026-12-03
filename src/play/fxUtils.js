import { useEffect, useState } from 'react';

export const LEADER_HEX = { Red: '#dc2626', Green: '#16a34a', Blue: '#2563eb', Yellow: '#eab308', Black: '#3f3f46', Purple: '#9333ea' };

export function leaderGradient(card) {
  const cols = (card?.colors ?? []).map((c) => LEADER_HEX[c]).filter(Boolean);
  if (!cols.length) return { backgroundColor: '#18181b' };
  if (cols.length === 1) return { background: `linear-gradient(160deg, ${cols[0]} 0%, #0a0a0b 115%)` };
  return {
    background: `linear-gradient(135deg, ${cols[0]} 40%, ${cols[1]} 60%)`,
    backgroundSize: '200% 200%',
    animation: 'gradientShift 5s ease-in-out infinite'
  };
}

export const fmtClock = (sec) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;

// Countdown from when the match was dealt; runs into overtime, then shows TIME.
export function useMatchClock(dealtAt, minutes, overtime) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!minutes) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [minutes]);
  if (!minutes || !dealtAt) return null;
  const elapsed = Math.floor((now - dealtAt) / 1000);
  const main = minutes * 60;
  if (elapsed < main) return { left: main - elapsed, phase: 'main' };
  if (elapsed < main + overtime * 60) return { left: main + overtime * 60 - elapsed, phase: 'overtime' };
  return { left: 0, phase: 'time' };
}


const WHEEL_KEY = 'wartcg:movieWheel';
export function loadSavedWheel() {
  try {
    return JSON.parse(localStorage.getItem(WHEEL_KEY)) ?? [];
  } catch {
    return [];
  }
}
export const saveWheel = (list) => localStorage.setItem(WHEEL_KEY, JSON.stringify(list));
