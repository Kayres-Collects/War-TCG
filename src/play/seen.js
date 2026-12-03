// Remembers which animations this phone already played (per game), so reveals and eliminations play once.
const key = (code) => `wartcg:seen:${code}`;

function load(code) {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(key(code)) ?? '[]'));
  } catch {
    return new Set();
  }
}

export function hasSeen(code, id) {
  return load(code).has(id);
}

export function markSeen(code, id) {
  const set = load(code);
  if (set.has(id)) return;
  set.add(id);
  try {
    sessionStorage.setItem(key(code), JSON.stringify([...set].slice(-400)));
  } catch {
    // storage full or unavailable
  }
}
