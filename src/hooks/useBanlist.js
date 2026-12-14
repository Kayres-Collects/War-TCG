import { useEffect, useState } from 'react';
import { EMPTY_BANLIST, normalizeBanlist } from '../lib/regulation';

const BASE = import.meta.env.BASE_URL;

let currentReg = normalizeBanlist(EMPTY_BANLIST);
let loadPromise = null;
const listeners = new Set();

function fetchBanlist() {
  if (!loadPromise) {
    loadPromise = fetch(`${BASE}data/banlist.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : EMPTY_BANLIST))
      .then((data) => {
        currentReg = normalizeBanlist(data);
        listeners.forEach((fn) => fn(currentReg));
        return currentReg;
      })
      .catch(() => currentReg);
  }
  return loadPromise;
}

export function useBanlist() {
  const [reg, setReg] = useState(currentReg);

  useEffect(() => {
    let active = true;
    const onUpdate = (next) => active && setReg(next);
    listeners.add(onUpdate);
    fetchBanlist().then((next) => {
      if (active) setReg(next);
    });
    return () => {
      active = false;
      listeners.delete(onUpdate);
    };
  }, []);

  return reg;
}
