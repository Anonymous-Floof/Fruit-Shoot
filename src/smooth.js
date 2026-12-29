/* src/smooth.js — draws the moments between simulation steps.
   The game moves in fixed 60 Hz steps, so slow motion (or a screen faster than 60 Hz) would otherwise
   show the same picture several times and look like a stutter. */
import { GameState, VIEW } from './state.js';
import { FX, particles } from './fx.js';

const JUMP = 70; // moved further than this in one step: a blink or a new arena, so don't slide there
// What moves, and one more value to blend besides its position
const lists = () => [
    [GameState.enemies, 'lift'], [GameState.projectiles, 'age'], [GameState.enemyProjectiles, null], [GameState.expOrbs, null],
    [GameState.pickups, null], [GameState.zones, null], [GameState.telegraphs, 't'], [GameState.shockwaves, 'r'], [GameState.beams, 'angle'],
    [particles, 'life'], [FX.texts, null], [FX.pulses, 't'], [FX.edge ? [FX.edge] : [], 't'], [[GameState.player], 'bladeAngle'], [[VIEW], null],
];
const mix = (from, to, k) => from + (to - from) * k;

/** Call just before each step. */
export function remember() {
    for (const [list, extra] of lists()) for (const o of list) { o.wasX = o.x; o.wasY = o.y; if (extra) o.wasE = o[extra]; }
}

/** Run draw() with everything placed k (0–1) of the way through the latest step, then put it all back. */
export function between(k, draw) {
    const all = lists(), m = GameState.mouse, { time } = GameState, mx = m.x, my = m.y, p = GameState.player, px = p.x, py = p.y;
    for (const [list, extra] of all) for (const o of list) {
        o.isX = o.x; o.isY = o.y; if (extra) o.isE = o[extra];
        if (o.wasX !== undefined && Math.abs(o.x - o.wasX) < JUMP && Math.abs(o.y - o.wasY) < JUMP) { o.x = mix(o.wasX, o.x, k); o.y = mix(o.wasY, o.y, k); }
        if (extra && o.wasE !== undefined) o[extra] = mix(o.wasE, o[extra], k);
    }
    GameState.time -= (1 - k) * 1000 / 60;
    m.x = VIEW.x + m.sx / VIEW.cssScale; m.y = VIEW.y + m.sy / VIEW.cssScale; // the blender keeps aiming at the cursor
    try { draw(p.x - px, p.y - py); } finally {
        for (const [list, extra] of all) for (const o of list) { o.x = o.isX; o.y = o.isY; if (extra) o[extra] = o.isE; }
        GameState.time = time; m.x = mx; m.y = my;
    }
}
