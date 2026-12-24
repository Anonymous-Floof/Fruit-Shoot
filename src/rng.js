/* src/rng.js — randomness, and the seeds that make a run repeatable.
   Each decision draws from its own named sequence ("spawn:4:12", "pick:level:3:1"), so what one
   player does can't shift what comes later. Crits, spread and other moment-to-moment rolls stay random. */
import { GameState } from './state.js';

let source = Math.random;
export const random = () => source();
export const rand = (a, b) => a + source() * (b - a);
export const pick = (arr) => arr[Math.floor(source() * arr.length)];
export function shuffled(arr) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(source() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
}

function stream(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return () => { // mulberry32
        h = (h + 0x6d2b79f5) | 0;
        let t = Math.imul(h ^ (h >>> 15), 1 | h);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** Runs fn with every roll in it drawn from one named sequence of a seed. */
export function seededBy(seed, name, fn) {
    const before = source;
    source = stream(`${seed}/${name}`);
    try { return fn(); } finally { source = before; }
}
export const seeded = (name, fn) => seededBy(GameState.seed, name, fn);

const WORDS = ['MANGO', 'KIWI', 'LEMON', 'PEACH', 'GRAPE', 'MELON', 'PLUM', 'CHERRY', 'PAPAYA', 'LYCHEE', 'FIG', 'BANANA', 'GUAVA', 'LIME', 'BERRY', 'QUINCE'];
export const newSeed = () => WORDS[Math.floor(Math.random() * WORDS.length)] + Math.floor(1000 + Math.random() * 9000);
export const cleanSeed = (text) => String(text).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

/** A code to send a friend: the seed, whether it's an even start, and the score to beat. */
export const challengeCode = (seed, even, score) => `${seed}-${even ? 'E' : 'N'}-${Math.round(score)}`;
/** Reads a typed seed, a challenge code, or a whole message with a code in it. */
export function readCode(text) {
    const codes = [...String(text).toUpperCase().matchAll(/([A-Z0-9]{1,12})-([EN])-(\d{1,10})(?![A-Z0-9])/g)], m = codes[codes.length - 1];
    return m ? { seed: m[1], even: m[2] === 'E', target: Number(m[3]) } : { seed: cleanSeed(text) };
}
