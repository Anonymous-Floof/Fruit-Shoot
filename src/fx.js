/* src/fx.js — particles, splats, floating text, warnings and shockwaves */
import { GameState, WORLD, c, inView } from './state.js';
import { Settings } from './settings.js';
import { AudioEngine } from './audio.js';

const TAU = Math.PI * 2;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Remove index i without shifting the array. */
export function swapRemove(arr, i) {
    const last = arr.pop();
    if (i < arr.length) arr[i] = last;
}

// ─── Particles: one fixed pool, no allocation while playing ─────────────────
const MAX_PARTICLES = 420;
const pool = Array.from({ length: MAX_PARTICLES }, () => ({ life: 0, max: 1, x: 0, y: 0, vx: 0, vy: 0, r: 0, color: '#fff', kind: 0 }));
let cursor = 0;
const DROP = 0, SPARK = 1, SMOKE = 2;

function emit(x, y, vx, vy, r, color, life, kind) {
    const p = pool[cursor];
    cursor = (cursor + 1) % MAX_PARTICLES;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.r = r; p.color = color; p.life = p.max = life; p.kind = kind;
}

// One meaning per colour, everywhere: in the arena, around the blender and in the HUD
export const SIGNAL = { danger: '#ff2e4d', heal: '#6bf28f', dash: '#5fd9ff', puree: '#c77dff', reward: '#ffd23f' };

export const FX = {
    texts: [],
    splats: [],
    pulses: [],
    edge: null, // coloured glow at the screen's edge for the biggest moments

    reset() { pool.forEach((p) => { p.life = 0; }); this.texts = []; this.splats = []; this.pulses = []; this.edge = null; },

    /** A ring that snaps outward from `at` (it follows if that moves). Use with SIGNAL colours. */
    pulse(at, color, { from = 26, to = 95, ms = 420, width = 7 } = {}) {
        if (this.pulses.length > 24) this.pulses.shift();
        this.pulses.push({ at, color, from, to, ms, width, t: 0 });
    },
    /** Short-lived tint around the screen's edge. */
    flashEdge(name, ms = 500, strength = 0.75) { if (Settings.get('screenFlashes')) this.edge = { name, ms, strength, t: 0 }; },
    /** Which way a hit came from. */
    hitFrom(at, angle) { this.pulses.push({ at, angle, color: SIGNAL.danger, ms: 700, t: 0 }); },

    /** Juice droplets flying out of a point. */
    burst(x, y, color, count, speed = 4, size = 3.5) {
        if (!inView(x, y, 80)) return;
        for (let i = 0; i < count; i++) {
            const a = Math.random() * TAU, s = Math.random() * speed + speed * 0.25;
            emit(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(size * 0.45, size), color, rand(260, 520), DROP);
        }
    },
    sparks(x, y, color, count, speed = 7) {
        if (!inView(x, y, 80)) return;
        for (let i = 0; i < count; i++) {
            const a = Math.random() * TAU, s = rand(speed * 0.4, speed);
            emit(x, y, Math.cos(a) * s, Math.sin(a) * s, 2.2, color, rand(140, 300), SPARK);
        }
    },
    smoke(x, y, color, count, size = 14) {
        for (let i = 0; i < count; i++) emit(x + rand(-10, 10), y + rand(-10, 10), rand(-0.8, 0.8), rand(-1, 0.3), rand(size * 0.5, size), color, rand(400, 800), SMOKE);
    },
    /** A stain on the floor that fades. */
    splat(x, y, color, r) {
        if (this.splats.length > 70) this.splats.shift();
        const drops = [];
        for (let i = 0; i < 6; i++) { const a = Math.random() * TAU, d = rand(r * 0.5, r * 1.3); drops.push(Math.cos(a) * d, Math.sin(a) * d, rand(r * 0.12, r * 0.42)); }
        this.splats.push({ x, y, r: r * 0.75, color, drops, life: 9000 });
    },

    /** Damage numbers; quick repeats on one target add up instead of stacking. */
    number(target, amount, color, crit) {
        if (!Settings.get('damageNumbers') || !inView(target.x, target.y, 20)) return;
        const last = target.dmgText;
        if (last && last.age < 380 && last.life > 0) {
            last.value += amount; last.text = String(Math.max(1, Math.round(last.value)));
            if (crit) { last.color = color; last.size = 27; }
            last.pop = 1;
            return;
        }
        // In a crowd, plain hits stop getting numbers so crits and warnings stand out
        let shown = 0;
        for (const q of this.texts) if (q.value > 0) shown++;
        if (shown > (crit ? 26 : 16)) return;
        const t = this.text(target.x + rand(-9, 9), target.y - target.radius - 6, String(Math.max(1, Math.round(amount))), color, crit ? 27 : 17);
        if (t) { t.value = amount; target.dmgText = t; }
    },
    text(x, y, text, color = '#fff', size = 20, life = 720) {
        if (this.texts.length > 60) this.texts.shift();
        const t = { x, y, text, color, size, life, max: life, age: 0, vy: -1.5, pop: 1, value: 0 };
        this.texts.push(t);
        return t;
    },

    update(dt) {
        const k = dt / 16.667;
        for (const p of pool) {
            if (p.life <= 0) continue;
            p.life -= dt; p.x += p.vx * k; p.y += p.vy * k;
            const drag = p.kind === SMOKE ? 0.97 : 0.92;
            p.vx *= drag; p.vy *= drag;
        }
        for (let i = this.texts.length - 1; i >= 0; i--) {
            const t = this.texts[i];
            t.life -= dt; t.age += dt; t.y += t.vy * k; t.vy *= 0.94; t.pop *= 0.82;
            if (t.life <= 0) this.texts.splice(i, 1);
        }
        for (let i = this.pulses.length - 1; i >= 0; i--) if ((this.pulses[i].t += dt) >= this.pulses[i].ms) this.pulses.splice(i, 1);
        if (this.edge && (this.edge.t += dt) >= this.edge.ms) this.edge = null;
        for (let i = this.splats.length - 1; i >= 0; i--) {
            this.splats[i].life -= dt;
            if (this.splats[i].life <= 0) this.splats.splice(i, 1);
        }
    },

    drawSplats() {
        for (const s of this.splats) {
            if (!inView(s.x, s.y, 80)) continue;
            c.globalAlpha = Math.min(0.42, s.life / 4000);
            c.fillStyle = s.color;
            c.beginPath(); c.ellipse(s.x, s.y, s.r, s.r * 0.72, 0, 0, TAU); c.fill();
            for (let i = 0; i < s.drops.length; i += 3) { c.beginPath(); c.arc(s.x + s.drops[i], s.y + s.drops[i + 1] * 0.75, s.drops[i + 2], 0, TAU); c.fill(); }
        }
        c.globalAlpha = 1;
    },
    drawParticles() {
        for (const p of pool) {
            if (p.life <= 0) continue;
            const t = p.life / p.max;
            c.globalAlpha = p.kind === SMOKE ? t * 0.35 : Math.min(1, t * 1.6);
            if (p.kind === SPARK) {
                c.strokeStyle = p.color; c.lineWidth = p.r * t;
                c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 2.6, p.y - p.vy * 2.6); c.stroke();
            } else {
                c.fillStyle = p.color;
                c.beginPath(); c.arc(p.x, p.y, p.kind === SMOKE ? p.r * (1.6 - t) : p.r * (0.4 + t * 0.6), 0, TAU); c.fill();
            }
        }
        c.globalAlpha = 1;
    },
    drawPulses() {
        for (const p of this.pulses) {
            const k = p.t / p.ms, ease = 1 - (1 - k) ** 3;
            c.lineCap = 'round';
            if (p.angle !== undefined) { // a wedge pointing back at whatever hit you
                c.save(); c.translate(p.at.x, p.at.y); c.rotate(p.angle); c.globalAlpha = 1 - k * k;
                for (const [col, w] of [['#2a0d1a', 15], [p.color, 9]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(0, 0, 74, -0.42, 0.42); c.stroke(); }
                c.fillStyle = p.color; c.beginPath(); c.moveTo(98, 0); c.lineTo(80, -11); c.lineTo(80, 11); c.closePath(); c.fill();
                c.restore(); continue;
            }
            const r = p.from + (p.to - p.from) * ease;
            c.globalAlpha = (1 - k) * 0.8; c.strokeStyle = '#1d1226'; c.lineWidth = p.width * (1 - k * 0.6) + 5; c.beginPath(); c.arc(p.at.x, p.at.y, r, 0, TAU); c.stroke();
            c.globalAlpha = 1 - k; c.strokeStyle = p.color; c.lineWidth = p.width * (1 - k * 0.6); c.beginPath(); c.arc(p.at.x, p.at.y, r, 0, TAU); c.stroke();
        }
        c.globalAlpha = 1;
    },
    /** Damage numbers sit under the player; messages sit on top of everything. */
    drawTexts(numbers) {
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        for (const t of this.texts) {
            if (numbers !== t.value > 0) continue;
            c.globalAlpha = Math.min(numbers ? 0.8 : 1, t.life / 260);
            c.font = `700 ${Math.round(t.size * (1 + t.pop * 0.35))}px Fredoka, sans-serif`;
            c.lineWidth = 4; c.strokeStyle = 'rgba(20,10,20,0.75)';
            c.strokeText(t.text, t.x, t.y);
            c.fillStyle = t.color; c.fillText(t.text, t.x, t.y);
        }
        c.globalAlpha = 1;
    },
};

// ─── Telegraphs: every dangerous thing is shown before it happens ───────────
/** Circle that fills over `ms`, then calls done(). */
export function warnCircle(x, y, radius, ms, done, color = '#ff2e4d') {
    GameState.telegraphs.push({ kind: 'circle', x, y, radius, t: 0, ms, done, color, by: GameState.acting });
}
/** Lane from x,y at `angle`. With `follow`, it stays attached to that object. */
export function warnLine(x, y, angle, length, width, ms, done, { color = '#ff2e4d', follow = null } = {}) {
    const t = { kind: 'line', x, y, angle, length, width, t: 0, ms, done, color, by: GameState.acting, follow };
    GameState.telegraphs.push(t);
    return t;
}
export function warnCone(owner, angle, spread, length, ms, done, color = '#ff7b00') {
    const t = { kind: 'cone', x: owner.x, y: owner.y, angle, spread, length, t: 0, ms, done, color, by: GameState.acting, follow: owner };
    GameState.telegraphs.push(t);
    return t;
}
/** Ring that expands over the floor. Dash through it. */
export function shockwave(x, y, { max = 420, speed = 6.5, damage = 12, width = 16, color = '#ffffff', harmless = false } = {}) {
    GameState.shockwaves.push({ x, y, r: 10, max, speed, damage, width, color, harmless, hit: false, by: GameState.acting });
}

export function updateTelegraphs(dt) {
    const list = GameState.telegraphs;
    for (let i = list.length - 1; i >= 0; i--) {
        const t = list[i];
        t.t += dt;
        if (t.follow) {
            if (t.follow.hp <= 0) { swapRemove(list, i); continue; }
            t.x = t.follow.x; t.y = t.follow.y;
        }
        if (t.t >= t.ms) { swapRemove(list, i); if (t.done) { GameState.acting = t.by; t.done(t); GameState.acting = null; } }
    }
    const p = GameState.player, waves = GameState.shockwaves;
    for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        w.r += w.speed;
        if (!w.harmless && !w.hit && Math.abs(Math.hypot(p.x - w.x, p.y - w.y) - w.r) < w.width / 2 + p.radius * 0.6) {
            if (p.takeDamage(w.damage, { from: w })) w.hit = true;
        }
        if (w.r >= w.max) swapRemove(waves, i);
    }
}

export function drawTelegraphs() {
    for (const t of GameState.telegraphs) {
        const k = Math.min(1, t.t / t.ms);
        const pulse = 0.75 + 0.25 * Math.sin(t.t / 45), last = t.ms - t.t < 170; // turns white just before it lands
        c.fillStyle = last ? '#ffffff' : t.color; c.strokeStyle = last ? '#ffffff' : t.color; c.lineWidth = 4;
        if (t.kind === 'circle') {
            c.globalAlpha = 0.16; c.beginPath(); c.arc(t.x, t.y, t.radius, 0, TAU); c.fill();
            c.globalAlpha = 0.34; c.beginPath(); c.arc(t.x, t.y, t.radius * k, 0, TAU); c.fill();
            c.globalAlpha = 0.85; c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.beginPath(); c.arc(t.x, t.y, t.radius, 0, TAU); c.stroke();
            c.globalAlpha = pulse; c.strokeStyle = t.color; c.lineWidth = 4.5; c.stroke();
        } else if (t.kind === 'line') {
            c.save(); c.translate(t.x, t.y); c.rotate(t.angle);
            c.globalAlpha = 0.15; c.fillRect(0, -t.width / 2, t.length, t.width);
            c.globalAlpha = 0.32; c.fillRect(0, -t.width / 2, t.length * k, t.width);
            c.globalAlpha = 0.8 * pulse; c.beginPath(); c.moveTo(0, -t.width / 2); c.lineTo(t.length, -t.width / 2); c.moveTo(0, t.width / 2); c.lineTo(t.length, t.width / 2); c.stroke();
            c.restore();
        } else {
            c.globalAlpha = 0.15; c.beginPath(); c.moveTo(t.x, t.y); c.arc(t.x, t.y, t.length, t.angle - t.spread, t.angle + t.spread); c.closePath(); c.fill();
            c.globalAlpha = 0.32; c.beginPath(); c.moveTo(t.x, t.y); c.arc(t.x, t.y, t.length * k, t.angle - t.spread, t.angle + t.spread); c.closePath(); c.fill();
        }
    }
    for (const w of GameState.shockwaves) {
        c.globalAlpha = Math.min(1, (1 - w.r / w.max) * 2) * 0.85;
        c.strokeStyle = w.color; c.lineWidth = w.width; c.beginPath(); c.arc(w.x, w.y, w.r, 0, TAU); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 3; c.beginPath(); c.arc(w.x, w.y, w.r + w.width / 2, 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
}

// ─── Beams: sweeping lasers owned by a boss ─────────────────────────────────
export function updateBeams(dt) {
    const p = GameState.player;
    for (let i = GameState.beams.length - 1; i >= 0; i--) {
        const b = GameState.beams[i];
        b.t += dt; b.angle += b.spin;
        if (b.t >= b.ms || b.owner.hp <= 0) { swapRemove(GameState.beams, i); continue; }
        const dx = p.x - b.owner.x, dy = p.y - b.owner.y;
        const along = dx * Math.cos(b.angle) + dy * Math.sin(b.angle);
        const off = Math.abs(-dx * Math.sin(b.angle) + dy * Math.cos(b.angle));
        if (along > 0 && along < b.length && off < b.width / 2 + p.radius * 0.6) p.takeDamage(b.damage, { from: b.owner });
    }
}
export function drawBeams() {
    for (const b of GameState.beams) {
        const grow = Math.min(1, b.t / 120, (b.ms - b.t) / 160);
        c.save(); c.translate(b.owner.x, b.owner.y); c.rotate(b.angle);
        c.globalAlpha = 0.35; c.fillStyle = b.color; c.fillRect(0, -b.width * 0.8 * grow, b.length, b.width * 1.6 * grow);
        c.globalAlpha = 0.95; c.fillRect(0, -b.width * 0.45 * grow, b.length, b.width * 0.9 * grow);
        c.fillStyle = '#fffbe6'; c.fillRect(0, -b.width * 0.18 * grow, b.length, b.width * 0.36 * grow);
        c.restore();
    }
    c.globalAlpha = 1;
}

export function explosionFx(x, y, r, color) {
    FX.burst(x, y, color, 16, 7, 5); FX.sparks(x, y, '#fff3b0', 8, 9);
    shockwave(x, y, { max: r, speed: r / 9, harmless: true, color, width: 10 });
    FX.splat(x, y, color, Math.min(60, r * 0.45));
    AudioEngine.play('explode', { x, throttle: 60 });
}
export const insideWorld = (x, y, m = 0) => x > -m && y > -m && x < WORLD.w + m && y < WORLD.h + m;
