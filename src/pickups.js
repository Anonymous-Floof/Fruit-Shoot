/* src/pickups.js — vitamin orbs and power-ups */
import { random } from './rng.js';
import { GameState, c, inView } from './state.js';
import { PICKUPS } from './config.js';
import { FX, rand, swapRemove, clamp } from './fx.js';
import { WORLD } from './state.js';
import { AudioEngine } from './audio.js';
import { iconImage } from './icons.js';

const TAU = Math.PI * 2;
const MAX_ORBS = 180;

export function dropOrb(x, y, value) {
    const orbs = GameState.expOrbs;
    if (orbs.length >= MAX_ORBS) { orbs[Math.floor(random() * orbs.length)].value += value; return; }
    orbs.push({ x: clamp(x, 14, WORLD.w - 14), y: clamp(y, 14, WORLD.h - 14), vx: rand(-2.4, 2.4), vy: rand(-2.4, 2.4), value, pull: 0, t: rand(0, 6) });
}
export function dropPickup(x, y, kind) {
    if (!kind) {
        const pool = Object.entries(PICKUPS);
        let roll = random() * pool.reduce((s, [, k]) => s + k.weight, 0);
        kind = pool[0][0];
        for (const [id, k] of pool) { if (roll < k.weight) { kind = id; break; } roll -= k.weight; }
    }
    GameState.pickups.push({ x: clamp(x, 30, WORLD.w - 30), y: clamp(y, 30, WORLD.h - 30), kind, life: 16000, t: 0 });
}

export function updatePickups(dt) {
    const p = GameState.player, reach = p.pickupRange * p.rangeMult, orbs = GameState.expOrbs;
    for (let i = orbs.length - 1; i >= 0; i--) {
        const o = orbs[i];
        o.t += dt / 1000;
        const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1;
        if (o.pull || d < reach) {
            o.pull = Math.min(20, (o.pull || 3) + 0.6);
            const s = Math.min(o.pull, d);
            o.x += (dx / d) * s; o.y += (dy / d) * s;
            if (d < p.radius + 10) {
                swapRemove(orbs, i);
                GameState.runStats.orbsCollected++;
                AudioEngine.playOrb();
                p.gainXp(o.value);
            }
        } else { o.x += o.vx; o.y += o.vy; o.vx *= 0.9; o.vy *= 0.9; }
    }
    for (let i = GameState.pickups.length - 1; i >= 0; i--) {
        const k = GameState.pickups[i];
        k.life -= dt; k.t += dt;
        const d = Math.hypot(p.x - k.x, p.y - k.y);
        if (d < Math.min(reach, 150)) { k.x += (p.x - k.x) * 0.07; k.y += (p.y - k.y) * 0.07; }
        if (d < p.radius + 22) { applyPickup(k); swapRemove(GameState.pickups, i); } else if (k.life <= 0) swapRemove(GameState.pickups, i);
    }
}
function applyPickup(k) {
    const p = GameState.player, info = PICKUPS[k.kind];
    if (k.kind === 'smoothie') { p.heal(p.maxHp * 0.25); AudioEngine.play('heal'); }
    else AudioEngine.play(k.kind === 'ice' ? 'freeze' : 'pickup');
    if (k.kind === 'sugar') p.sugarTimer = 8000;
    if (k.kind === 'ice') { GameState.freezeTimer = 3000; FX.flashEdge('frost', 500); }
    if (k.kind === 'magnet') GameState.expOrbs.forEach((o) => { o.pull = o.pull || 5; });
    if (k.kind === 'zest') p.addUlt(35, true);
    FX.text(p.x, p.y - 62, info.name + '!', info.color, 32, 1300);
    FX.pulse(p, info.color, { to: 130, ms: 520, width: 10 });
    FX.sparks(p.x, p.y, info.color, 14, 9);
}

export function drawPickups() {
    for (const o of GameState.expOrbs) {
        if (!inView(o.x, o.y, 14)) continue;
        const big = o.value > 45, r = (big ? 9 : 5.5) + Math.sin(o.t * 5) * 0.7;
        c.fillStyle = '#0d3a24'; c.beginPath(); c.arc(o.x, o.y, r + 1.8, 0, TAU); c.fill();
        c.fillStyle = big ? '#b9ff5a' : '#6bf28f'; c.beginPath(); c.arc(o.x, o.y, r, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.arc(o.x - r * 0.3, o.y - r * 0.35, r * 0.32, 0, TAU); c.fill();
    }
    for (const k of GameState.pickups) {
        if (!inView(k.x, k.y, 40) || (k.life < 3500 && Math.sin(k.t / 70) < -0.25)) continue;
        const info = PICKUPS[k.kind], y = k.y + Math.sin(k.t / 260) * 4;
        c.globalAlpha = 0.25 + 0.12 * Math.sin(k.t / 200); c.fillStyle = info.color; c.beginPath(); c.arc(k.x, y, 32, 0, TAU); c.fill(); c.globalAlpha = 1;
        c.fillStyle = '#1b1424'; c.strokeStyle = info.color; c.lineWidth = 3.5; c.beginPath(); c.arc(k.x, y, 20, 0, TAU); c.fill(); c.stroke();
        const img = iconImage(info.icon, info.color);
        if (img.complete) c.drawImage(img, k.x - 13, y - 13, 26, 26);
    }
}
