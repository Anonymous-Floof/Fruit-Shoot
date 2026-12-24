/* src/storage.js — localStorage, or memory when the browser refuses it, so the game still runs. */
let real = null;
try { const t = 'fruitshoot_test'; window.localStorage.setItem(t, '1'); window.localStorage.removeItem(t); real = window.localStorage; }
catch (e) { console.warn('This browser is blocking saved data; progress will not be kept.'); }

const memory = new Map();
export const Storage = {
    persistent: !!real,
    getItem: (k) => (real ? real.getItem(k) : memory.get(k) ?? null),
    setItem(k, v) { if (real) real.setItem(k, v); else memory.set(k, String(v)); },
    removeItem(k) { if (real) real.removeItem(k); else memory.delete(k); },
};
