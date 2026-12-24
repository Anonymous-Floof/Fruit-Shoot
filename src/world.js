/* src/world.js — arenas: floor art, obstacles, crates, hazards and ground zones */
import { random, seeded } from './rng.js';
import { GameState, WORLD, VIEW, c, inView } from './state.js';
import { STAGES } from './config.js';
import { FX, SIGNAL, rand, pick, swapRemove, warnCircle, explosionFx } from './fx.js';
import { AudioEngine } from './audio.js';
import { shade } from './sprites.js';
import { spawnEnemyShot, damageArea } from './combat.js';
import { dropPickup, dropOrb } from './pickups.js';

const TAU = Math.PI * 2;
const MARGIN = 80; // border drawn around the arena

export const World = {
    stage: STAGES[0],
    obstacles: [],   // {kind, x, y, r, hp?, hit}
    hazards: [],     // permanent ground features for this arena
    floor: null,
    hazardTimer: 0,

    build(index) { seeded(`arena:${index}`, () => this.layOut(index)); this.paintFloor(); },
    layOut(index) {
        this.stage = STAGES[index % STAGES.length];
        this.obstacles = []; this.hazards = []; this.hazardTimer = 5000;
        const id = this.stage.id;
        const solid = { orchard: 'stump', kitchen: 'board', freezer: 'iceblock', dunes: 'rock', cauldron: 'pillar' }[id];
        this.scatter(9, 34, 52, (x, y, r) => this.obstacles.push({ kind: solid, x, y, r, hit: 0, seed: random() }));
        if (id === 'orchard') this.scatter(7, 30, 36, (x, y, r) => this.obstacles.push({ kind: 'bumper', x, y, r, hit: 0 }));
        if (id === 'kitchen') this.scatter(6, 78, 92, (x, y, r) => this.hazards.push({ kind: 'burner', x, y, r, t: rand(0, 7000), tick: 0 }));
        if (id === 'freezer') this.scatter(7, 105, 160, (x, y, r) => this.hazards.push({ kind: 'ice', x, y, r }));
        if (id === 'dunes') this.scatter(6, 90, 130, (x, y, r) => this.hazards.push({ kind: 'quicksand', x, y, r }));
        if (id === 'cauldron') this.scatter(5, 60, 95, (x, y, r) => this.hazards.push({ kind: 'lava', x, y, r, tick: 0 }));
        this.addCrates(5);
    },

    /** Calls make(x, y, r) at up to `count` random spots clear of everything else. */
    scatter(count, rMin, rMax, make, clear = 230) {
        for (let n = 0, tries = 0; n < count && tries < count * 40; tries++) {
            const r = rand(rMin, rMax), x = rand(r + 70, WORLD.w - r - 70), y = rand(r + 70, WORLD.h - r - 70);
            if (Math.hypot(x - WORLD.w / 2, y - WORLD.h / 2) < clear + r) continue;
            const p = GameState.player;
            if (p && Math.hypot(x - p.x, y - p.y) < r + 160) continue;
            if ([...this.obstacles, ...this.hazards].some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 55)) continue;
            make(x, y, r); n++;
        }
    },
    addCrates(count) { seeded(`crates:${GameState.nth('crates')}`, () => this.placeCrates(count)); },
    placeCrates(count) {
        const live = this.obstacles.filter((o) => o.kind === 'crate' || o.kind === 'fizz').length;
        this.scatter(Math.min(count, 9 - live), 22, 22, (x, y, r) =>
            this.obstacles.push(random() < 0.42 ? { kind: 'fizz', x, y, r: 20, hp: 30, hit: 0 } : { kind: 'crate', x, y, r, hp: 40, hit: 0 }));
    },

    hurtObstacle(o, dmg) {
        if (o.hp === undefined || o.hp <= 0) return;
        o.hp -= dmg; o.hit = 1;
        if (o.hp > 0) return;
        const i = this.obstacles.indexOf(o);
        if (i >= 0) this.obstacles.splice(i, 1);
        if (o.kind === 'fizz') {
            explosionFx(o.x, o.y, 150, '#ff8c42');
            GameState.shake(8, 180);
            damageArea(o.x, o.y, 150, 70 + GameState.currentWave * 22, 9);
            const p = GameState.player;
            if (Math.hypot(p.x - o.x, p.y - o.y) < 120) p.takeDamage(12, { by: 'A fizz barrel' });
        } else {
            AudioEngine.play('crate', { x: o.x });
            FX.burst(o.x, o.y, '#b07a45', 14, 6, 5);
            seeded(`crate:${Math.round(o.x)}:${Math.round(o.y)}`, () => {
                if (random() < 0.6) dropPickup(o.x, o.y);
                else for (let k = 0; k < 4; k++) dropOrb(o.x + rand(-20, 20), o.y + rand(-20, 20), 8 + GameState.currentWave * 3);
            });
        }
    },
    /** Bosses are too big to walk around things: they break them. */
    smash(x, y, r) {
        for (let i = this.obstacles.length - 1; i >= 0; i--) {
            const o = this.obstacles[i];
            if (Math.hypot(o.x - x, o.y - y) > o.r + r * 0.8) continue;
            if (o.hp !== undefined) { this.hurtObstacle(o, 1e9); continue; }
            this.obstacles.splice(i, 1);
            FX.burst(o.x, o.y, this.stage.rim, 18, 7, 7); FX.smoke(o.x, o.y, '#ffffff', 5, 20);
            AudioEngine.play('crate', { x: o.x, rate: 0.7 }); GameState.shake(5, 120);
        }
    },

    /** Push a circle out of solid things. Returns the bumper it touched, if any. */
    collide(e, r) {
        let bumper = null;
        for (const o of this.obstacles) {
            const dx = e.x - o.x, dy = e.y - o.y, min = o.r + r;
            if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d >= min) continue;
            e.x = o.x + (dx / d) * min; e.y = o.y + (dy / d) * min;
            if (o.kind === 'bumper') { bumper = o; o.hit = 1; }
        }
        return bumper;
    },
    obstacleAt(x, y, r) {
        for (const o of this.obstacles) if (Math.abs(o.x - x) < o.r + r && Math.hypot(o.x - x, o.y - y) < o.r + r) return o;
        return null;
    },

    update(dt) {
        for (const o of this.obstacles) if (o.hit > 0) o.hit = Math.max(0, o.hit - dt / 180);
        const p = GameState.player;
        p.onIce = false;
        for (const h of this.hazards) {
            const on = Math.hypot(p.x - h.x, p.y - h.y) < h.r;
            if (h.kind === 'burner') {
                h.t = (h.t + dt) % 7000;
                h.state = h.t < 3400 ? 'off' : h.t < 4500 ? 'warn' : 'on';
                if (h.state === 'on') {
                    if (on) p.takeDamage(12, { by: 'A hot hob' });
                    h.tick += dt;
                    if (h.tick > 400) { h.tick = 0; damageArea(h.x, h.y, h.r, 12 + GameState.currentWave * 4, 0, { quiet: true, color: '#ff8c1a' }); if (inView(h.x, h.y, h.r)) AudioEngine.play('fire', { x: h.x, gain: 0.35, throttle: 900 }); }
                }
            } else if (h.kind === 'lava') {
                if (on) p.takeDamage(12, { by: 'Lava' });
                h.tick += dt;
                if (h.tick > 400) { h.tick = 0; damageArea(h.x, h.y, h.r, 14 + GameState.currentWave * 3, 0, { quiet: true, color: '#ff8c1a' }); }
            } else if (h.kind === 'ice') { if (on) p.onIce = true; }
            else if (h.kind === 'quicksand') {
                if (on) { p.zoneSlow = Math.min(p.zoneSlow, 0.58); if (!p.isDashing) { p.x += (h.x - p.x) * 0.006; p.y += (h.y - p.y) * 0.006; } }
                for (const e of GameState.enemies) if (!e.isBoss && Math.abs(e.x - h.x) < h.r && Math.hypot(e.x - h.x, e.y - h.y) < h.r) e.zoneSlow = 0.5;
            }
        }
        // Things that fall or erupt near the player
        this.hazardTimer -= dt;
        if (this.hazardTimer <= 0 && GameState.phase !== 'travel') seeded(`hazard:${GameState.nth('hazard')}`, () => {
            const id = this.stage.id;
            this.hazardTimer = rand(3800, 6200);
            if (id === 'freezer' || id === 'cauldron') {
                const n = id === 'freezer' ? 3 : 2;
                for (let i = 0; i < n; i++) {
                    const x = p.x + (i ? rand(-330, 330) : p.vx * 25), y = p.y + (i ? rand(-250, 250) : p.vy * 25);
                    if (id === 'freezer') warnCircle(x, y, 62, 1150, () => { this.impact(x, y, 62, 14, '#d8f3ff'); }, SIGNAL.danger);
                    else warnCircle(x, y, 72, 1250, () => {
                        this.impact(x, y, 72, 16, '#ff6b35');
                        GameState.zones.push({ kind: 'lava', x, y, r: 46, timer: 3500, damage: 12, tick: 0 });
                    }, SIGNAL.danger);
                }
                AudioEngine.play('hazard_warn', { x: p.x });
            }
        });
    },
    impact(x, y, r, dmg, color) {
        const p = GameState.player;
        if (Math.hypot(p.x - x, p.y - y) < r + p.radius * 0.5) p.takeDamage(dmg, { by: GameState.acting || (this.stage.id === 'freezer' ? 'A falling icicle' : 'A lava geyser') });
        damageArea(x, y, r, 40 + GameState.currentWave * 12, 5);
        FX.burst(x, y, color, 14, 7, 6); FX.smoke(x, y, color, 3, 18);
        AudioEngine.play('splat_big', { x, gain: 0.7 });
    },

    // ── Floor bitmap ────────────────────────────────────────────────────────
    paintFloor() {
        const s = this.stage, cv = this.floor || document.createElement('canvas');
        cv.width = WORLD.w + MARGIN * 2; cv.height = WORLD.h + MARGIN * 2;
        const g = cv.getContext('2d');
        g.fillStyle = s.edge; g.fillRect(0, 0, cv.width, cv.height);
        g.translate(MARGIN, MARGIN);
        g.save();
        g.beginPath(); g.roundRect(0, 0, WORLD.w, WORLD.h, 46); g.clip();
        const tile = { orchard: 160, kitchen: 200, freezer: 220, dunes: 400, cauldron: 180 }[s.id];
        for (let x = 0; x < WORLD.w; x += tile) for (let y = 0; y < WORLD.h; y += tile) { g.fillStyle = s.floor[((x + y) / tile) % 2]; g.fillRect(x, y, tile, tile); }
        for (let i = 0; i < 46; i++) { // broad soft patches
            const x = rand(0, WORLD.w), y = rand(0, WORLD.h), r = rand(70, 230);
            const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, i % 2 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.1)'); k.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        this['decor_' + s.id](g);
        for (const h of this.hazards) this.paintHazard(g, h);
        g.restore();
        // Rim
        g.lineWidth = 20; g.strokeStyle = shade(s.edge, -0.25); g.beginPath(); g.roundRect(-6, -6, WORLD.w + 12, WORLD.h + 12, 52); g.stroke();
        g.lineWidth = 9; g.strokeStyle = s.rim; g.beginPath(); g.roundRect(-4, -4, WORLD.w + 8, WORLD.h + 8, 50); g.stroke();
        this.floor = cv;
    },
    decor_orchard(g) {
        g.lineCap = 'round';
        for (let i = 0; i < 520; i++) {
            const x = rand(0, WORLD.w), y = rand(0, WORLD.h), h = rand(8, 16);
            g.strokeStyle = pick(['#3f9a50', '#256b3a', '#57b159']); g.lineWidth = 2.5;
            for (const k of [-0.45, 0, 0.45]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + k * h * 0.4, y - h * 0.6, x + k * h * 1.4, y - h); g.stroke(); }
        }
        for (let i = 0; i < 90; i++) {
            const x = rand(0, WORLD.w), y = rand(0, WORLD.h), col = pick(['#fff', '#ffd6e8', '#ffe89a']);
            g.fillStyle = col; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.256) * 5, y + Math.sin(k * 1.256) * 5, 3.6, 0, TAU); g.fill(); }
            g.fillStyle = '#ffb703'; g.beginPath(); g.arc(x, y, 2.8, 0, TAU); g.fill();
        }
    },
    decor_kitchen(g) {
        g.strokeStyle = 'rgba(80,55,30,0.35)'; g.lineWidth = 5;
        for (let x = 0; x <= WORLD.w; x += 200) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, WORLD.h); g.stroke(); }
        for (let y = 0; y <= WORLD.h; y += 200) { g.beginPath(); g.moveTo(0, y); g.lineTo(WORLD.w, y); g.stroke(); }
        g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.25)';
        for (let i = 0; i < 60; i++) { const x = rand(0, WORLD.w), y = rand(0, WORLD.h); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 40, y + rand(-30, 30), x + 80, y + rand(-30, 30), x + rand(90, 170), y + rand(-40, 40)); g.stroke(); }
        for (let i = 0; i < 26; i++) { const x = rand(0, WORLD.w), y = rand(0, WORLD.h), col = pick(['#ff8fa3', '#ffd23f', '#9ad36a']); g.globalAlpha = 0.35; g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rand(14, 34), rand(10, 22), rand(0, 3), 0, TAU); g.fill(); g.globalAlpha = 1; }
        for (let i = 0; i < 240; i++) { g.fillStyle = 'rgba(90,60,30,0.35)'; g.beginPath(); g.arc(rand(0, WORLD.w), rand(0, WORLD.h), rand(1.5, 4), 0, TAU); g.fill(); }
    },
    decor_freezer(g) {
        g.lineWidth = 2;
        for (let i = 0; i < 70; i++) { // cracks
            let x = rand(0, WORLD.w), y = rand(0, WORLD.h), a = rand(0, TAU); g.strokeStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.moveTo(x, y);
            for (let k = 0; k < 5; k++) { a += rand(-0.8, 0.8); x += Math.cos(a) * 28; y += Math.sin(a) * 28; g.lineTo(x, y); } g.stroke();
        }
        for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(rand(0, WORLD.w), rand(0, WORLD.h), rand(12, 46), rand(8, 22), rand(0, 3), 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2.2;
        for (let i = 0; i < 60; i++) { const x = rand(0, WORLD.w), y = rand(0, WORLD.h), r = rand(5, 10); for (let k = 0; k < 3; k++) { const a = k * 1.047; g.beginPath(); g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke(); } }
    },
    decor_dunes(g) {
        g.lineWidth = 4;
        for (let i = 0; i < 150; i++) { const x = rand(-60, WORLD.w), y = rand(0, WORLD.h), w = rand(90, 260); g.strokeStyle = i % 2 ? 'rgba(255,235,190,0.3)' : 'rgba(130,75,25,0.2)'; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + w * 0.3, y - 18, x + w * 0.65, y + 18, x + w, y); g.stroke(); }
        for (let i = 0; i < 130; i++) { const x = rand(0, WORLD.w), y = rand(0, WORLD.h), r = rand(3, 9); g.fillStyle = pick(['#b27b3e', '#c9924f', '#9c6731']); g.beginPath(); g.ellipse(x, y, r, r * 0.7, 0, 0, TAU); g.fill(); }
        g.strokeStyle = '#f4e3c0'; g.lineWidth = 5; g.lineCap = 'round'; // fish bones: a bin once lived here
        for (let i = 0; i < 9; i++) { const x = rand(60, WORLD.w - 60), y = rand(60, WORLD.h - 60); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 46, y); for (let k = 0; k < 4; k++) { g.moveTo(x + 8 + k * 11, y - 9); g.lineTo(x + 8 + k * 11, y + 9); } g.stroke(); g.fillStyle = '#f4e3c0'; g.beginPath(); g.arc(x + 54, y, 9, 0, TAU); g.fill(); }
    },
    decor_cauldron(g) {
        for (let i = 0; i < 95; i++) { // glowing cracks
            let x = rand(0, WORLD.w), y = rand(0, WORLD.h), a = rand(0, TAU); const pts = [[x, y]];
            for (let k = 0; k < 6; k++) { a += rand(-0.9, 0.9); x += Math.cos(a) * 26; y += Math.sin(a) * 26; pts.push([x, y]); }
            for (const [w, col] of [[8, 'rgba(255,80,20,0.2)'], [2.5, 'rgba(255,160,60,0.65)']]) { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); pts.forEach(([px, py]) => g.lineTo(px, py)); g.stroke(); }
        }
        for (let i = 0; i < 160; i++) { g.fillStyle = pick(['#35192a', '#5b2a40']); const r = rand(4, 15), x = rand(0, WORLD.w), y = rand(0, WORLD.h); g.beginPath(); g.moveTo(x - r, y); g.lineTo(x - r * 0.3, y - r * 0.8); g.lineTo(x + r, y - r * 0.2); g.lineTo(x + r * 0.5, y + r * 0.7); g.closePath(); g.fill(); }
    },
    paintHazard(g, h) {
        g.save(); g.translate(h.x, h.y);
        const wob = (r, amp, n) => { g.beginPath(); for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU; const k = r + Math.sin(a * n + h.x) * amp; g.lineTo(Math.cos(a) * k, Math.sin(a) * k); } g.closePath(); };
        if (h.kind === 'burner') {
            g.fillStyle = '#2b2d35'; g.beginPath(); g.arc(0, 0, h.r + 9, 0, TAU); g.fill(); g.strokeStyle = '#8d93a1'; g.lineWidth = 5; g.stroke();
            g.strokeStyle = '#4b4f5c'; g.lineWidth = 9; for (let r = h.r - 8; r > 10; r -= 19) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
        } else if (h.kind === 'ice') {
            wob(h.r, 9, 5); g.fillStyle = 'rgba(225,248,255,0.85)'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke();
            g.strokeStyle = 'rgba(120,190,225,0.65)'; g.lineWidth = 5; g.lineCap = 'round'; for (const [x, y, l] of [[-0.5, -0.3, 0.5], [-0.1, 0.05, 0.6], [-0.45, 0.45, 0.35]]) { g.beginPath(); g.moveTo(x * h.r, y * h.r); g.lineTo((x + l) * h.r, (y - l * 0.35) * h.r); g.stroke(); }
        } else if (h.kind === 'quicksand') {
            for (const [k, col] of [[1, '#b98342'], [0.74, '#a5712f'], [0.48, '#8f5f25'], [0.22, '#744a19']]) { wob(h.r * k, 6 * k, 4); g.fillStyle = col; g.fill(); }
        } else if (h.kind === 'lava') {
            wob(h.r + 10, 7, 6); g.fillStyle = '#1b0a10'; g.fill(); wob(h.r, 7, 6); g.fillStyle = '#ff5400'; g.fill(); wob(h.r * 0.66, 6, 5); g.fillStyle = '#ffa62b'; g.fill();
        }
        g.restore();
    },

    // ── Per-frame drawing ───────────────────────────────────────────────────
    drawFloor() {
        c.fillStyle = this.stage.edge; c.fillRect(VIEW.x - 40, VIEW.y - 40, VIEW.w + 80, VIEW.h + 80);
        const f = this.floor;
        const sx = Math.max(0, VIEW.x - 40 + MARGIN), sy = Math.max(0, VIEW.y - 40 + MARGIN);
        const sw = Math.min(f.width - sx, VIEW.w + 80), sh = Math.min(f.height - sy, VIEW.h + 80);
        if (sw > 0 && sh > 0) c.drawImage(f, sx, sy, sw, sh, sx - MARGIN, sy - MARGIN, sw, sh);
        for (const h of this.hazards) {
            if (!inView(h.x, h.y, h.r + 20)) continue;
            if (h.kind === 'burner' && h.state !== 'off') {
                const on = h.state === 'on';
                c.globalAlpha = on ? 0.75 + 0.2 * Math.sin(GameState.time / 70) : 0.25 + 0.25 * Math.sin(GameState.time / 60);
                c.strokeStyle = on ? '#ff5400' : '#ffb347'; c.lineWidth = 9;
                for (let r = h.r - 8; r > 10; r -= 19) { c.beginPath(); c.arc(h.x, h.y, r, 0, TAU); c.stroke(); }
                if (on) { c.globalAlpha = 0.2; c.fillStyle = '#ff7b00'; c.beginPath(); c.arc(h.x, h.y, h.r, 0, TAU); c.fill(); }
                c.globalAlpha = 1;
            } else if (h.kind === 'lava') {
                c.fillStyle = '#ffe14d';
                for (let i = 0; i < 3; i++) { const t = (GameState.time / 1100 + i * 0.37 + h.x) % 1; c.globalAlpha = 1 - t; c.beginPath(); c.arc(h.x + Math.cos(i * 2.3 + h.y) * h.r * 0.5, h.y + Math.sin(i * 2.3 + h.y) * h.r * 0.45, 3 + t * 9, 0, TAU); c.fill(); }
                c.globalAlpha = 1;
            }
        }
    },
    drawObstacles() {
        for (const o of this.obstacles) {
            if (!inView(o.x, o.y, 90)) continue;
            c.save(); c.translate(o.x, o.y);
            c.globalAlpha = 0.28; c.fillStyle = '#000'; c.beginPath(); c.ellipse(4, o.r * 0.42, o.r * 1.08, o.r * 0.78, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
            const sq = 1 + o.hit * 0.13; c.scale(sq, 2 - sq);
            this['ob_' + o.kind](o, o.r);
            c.restore();
        }
    },
    outlined(fill, width = 4) { c.fillStyle = fill; c.fill(); c.strokeStyle = 'rgba(25,14,20,0.85)'; c.lineWidth = width; c.lineJoin = 'round'; c.stroke(); },
    ob_stump(o, r) {
        c.beginPath(); c.ellipse(0, r * 0.18, r, r * 0.92, 0, 0, TAU); this.outlined('#6d4526');
        c.beginPath(); c.ellipse(0, -r * 0.12, r * 0.92, r * 0.8, 0, 0, TAU); this.outlined('#d6a368', 3);
        c.strokeStyle = '#a9743f'; c.lineWidth = 2.5; for (const k of [0.66, 0.42, 0.18]) { c.beginPath(); c.ellipse(r * 0.05, -r * 0.12, r * k, r * k * 0.86, 0, 0, TAU); c.stroke(); }
        c.fillStyle = '#6dbf4b'; c.beginPath(); c.arc(-r * 0.72, r * 0.5, r * 0.2, 0, TAU); c.arc(-r * 0.5, r * 0.66, r * 0.16, 0, TAU); c.fill();
    },
    ob_bumper(o, r) {
        c.beginPath(); c.roundRect(-r * 0.36, 0, r * 0.72, r * 0.8, 8); this.outlined('#f4e6cf');
        c.beginPath(); c.moveTo(-r, r * 0.2); c.bezierCurveTo(-r, -r * 1.15, r, -r * 1.15, r, r * 0.2); c.quadraticCurveTo(0, r * 0.52, -r, r * 0.2); c.closePath(); this.outlined(o.hit > 0 ? '#ff7a92' : '#e63950');
        c.fillStyle = '#fff'; for (const [x, y, s] of [[-0.48, -0.18, 0.18], [0.08, -0.45, 0.2], [0.52, -0.08, 0.15], [-0.05, 0.1, 0.13]]) { c.beginPath(); c.arc(x * r, y * r, s * r, 0, TAU); c.fill(); }
    },
    ob_board(o, r) {
        c.beginPath(); c.arc(0, 0, r, 0, TAU); this.outlined(o.seed > 0.5 ? '#f3f5f8' : '#ffe8d6');
        c.strokeStyle = o.seed > 0.5 ? '#4c9be8' : '#ef6f6c'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, r * 0.82, 0, TAU); c.stroke();
        c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r * 0.56, 0, TAU); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, r * 0.68, 3.6, 4.4); c.stroke();
    },
    ob_iceblock(o, r) {
        c.beginPath(); c.roundRect(-r * 0.86, -r * 0.9, r * 1.72, r * 1.75, r * 0.24); this.outlined('#a8ddf2');
        c.beginPath(); c.roundRect(-r * 0.66, -r * 0.72, r * 1.32, r * 0.95, r * 0.18); c.fillStyle = '#dff6ff'; c.fill();
        c.strokeStyle = '#fff'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-r * 0.46, -r * 0.16); c.lineTo(-r * 0.1, -r * 0.54); c.moveTo(-r * 0.18, -r * 0.08); c.lineTo(0, -r * 0.27); c.stroke();
    },
    ob_rock(o, r) {
        c.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + o.seed * 6; const k = r * (0.88 + 0.14 * Math.sin(i * 2.7 + o.seed * 9)); c.lineTo(Math.cos(a) * k, Math.sin(a) * k * 0.95); } c.closePath(); this.outlined('#a8713b');
        c.fillStyle = 'rgba(255,225,170,0.45)'; c.beginPath(); c.ellipse(-r * 0.24, -r * 0.32, r * 0.46, r * 0.26, -0.5, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(60,30,10,0.45)'; c.lineWidth = 3; c.beginPath(); c.moveTo(r * 0.1, r * 0.1); c.lineTo(r * 0.4, r * 0.32); c.lineTo(r * 0.36, r * 0.62); c.stroke();
    },
    ob_pillar(o, r) {
        c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); this.outlined('#2a141f');
        c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.5; c.lineTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74 - r * 0.1); } c.closePath(); c.fillStyle = '#573040'; c.fill();
        c.strokeStyle = '#ff7b2e'; c.lineWidth = 3; c.beginPath(); c.moveTo(-r * 0.4, -r * 0.3); c.lineTo(-r * 0.05, r * 0.05); c.lineTo(-r * 0.2, r * 0.36); c.moveTo(-r * 0.05, r * 0.05); c.lineTo(r * 0.36, -r * 0.1); c.stroke();
    },
    ob_crate(o, r) {
        c.beginPath(); c.roundRect(-r, -r, r * 2, r * 2, 5); this.outlined('#c98d4e');
        c.strokeStyle = '#8a5a2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(-r, -r * 0.33); c.lineTo(r, -r * 0.33); c.moveTo(-r, r * 0.33); c.lineTo(r, r * 0.33); c.stroke();
        c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(0, 0, r * 0.52, 0, TAU); c.fill(); c.fillStyle = '#ff4757'; c.beginPath(); c.arc(0, r * 0.06, r * 0.3, 0, TAU); c.fill();
        c.fillStyle = '#5fc24a'; c.beginPath(); c.ellipse(r * 0.1, -r * 0.3, r * 0.17, r * 0.08, -0.5, 0, TAU); c.fill();
    },
    ob_fizz(o, r) {
        c.beginPath(); c.roundRect(-r * 0.76, -r * 0.95, r * 1.52, r * 1.95, 7); this.outlined('#ff7a2f');
        c.fillStyle = '#e8edf4'; c.fillRect(-r * 0.76, -r * 0.95, r * 1.52, r * 0.28); c.fillRect(-r * 0.76, r * 0.74, r * 1.52, r * 0.24);
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(r * 0.16, -r * 0.56); c.lineTo(-r * 0.36, r * 0.14); c.lineTo(-r * 0.03, r * 0.14); c.lineTo(-r * 0.18, r * 0.64); c.lineTo(r * 0.36, -r * 0.1); c.lineTo(r * 0.05, -r * 0.1); c.closePath(); c.fill();
    },
};

// ─── Temporary ground zones ─────────────────────────────────────────────────
// kinds: acid, goo, lava, nest (hp), pod (hp), berry (cage)
export function updateZones(dt, spawnMinion) {
    const p = GameState.player, zones = GameState.zones;
    for (let i = zones.length - 1; i >= 0; i--) {
        const z = zones[i];
        z.timer -= dt;
        if (z.hitFlash > 0) z.hitFlash -= dt;
        const d = Math.hypot(p.x - z.x, p.y - z.y);
        const on = d < z.r + p.radius * 0.5;
        let dead = z.timer <= 0;
        switch (z.kind) {
            case 'acid': if (on) { p.zoneSlow = Math.min(p.zoneSlow, 0.65); p.takeDamage(z.damage, { by: 'Citrus acid' }); } break;
            case 'goo': if (on) p.zoneSlow = Math.min(p.zoneSlow, 0.6); break;
            case 'lava':
                if (on) p.takeDamage(z.damage, { by: 'Lava' });
                z.tick += dt; if (z.tick > 400) { z.tick = 0; damageArea(z.x, z.y, z.r, 15 + GameState.currentWave * 3, 0, { quiet: true, color: '#ff8c1a' }); }
                break;
            case 'nest':
                z.spawnTimer -= dt;
                if (z.spawnTimer <= 0) { z.spawnTimer = 2200; spawnMinion('swarmer', z.x, z.y); }
                break;
            case 'berry': {
                const cd = Math.hypot(z.x - z.cx, z.y - z.cy);
                if (cd > 34) { z.x += ((z.cx - z.x) / cd) * z.speed; z.y += ((z.cy - z.y) / cd) * z.speed; } else dead = true;
                z.angle += z.spin; const nd = Math.hypot(z.x - z.cx, z.y - z.cy); z.x = z.cx + Math.cos(z.angle) * nd; z.y = z.cy + Math.sin(z.angle) * nd;
                if (d < z.r + p.radius * 0.7 && p.takeDamage(z.damage, { by: GameState.activeBoss })) dead = true;
                break;
            }
            case 'pod':
                z.r = Math.min(z.maxR, z.r + dt * 0.012);
                if (dead && !z.popped) { // left alone, it bursts into needles
                    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + z.x; spawnEnemyShot(z.x, z.y, a, 3.6, z.damage, { color: '#d8f29a', r: 6, needle: true, tag: 'pod' }); }
                    explosionFx(z.x, z.y, 70, '#6fcf5f');
                }
                break;
        }
        if (dead) swapRemove(zones, i);
    }
}
/** Player shots can clear nests and pods. */
export function hurtZone(z, dmg) {
    z.hp -= dmg; z.hitFlash = 80;
    if (z.hp > 0) return;
    z.popped = true; z.timer = 0;
    FX.burst(z.x, z.y, z.kind === 'pod' ? '#6fcf5f' : '#ff8fa3', 14, 6, 5);
    AudioEngine.play('splat_big', { x: z.x });
    GameState.player.addUlt(2);
}
export function drawZones() {
    for (const z of GameState.zones) {
        if (!inView(z.x, z.y, z.r + 30)) continue;
        const fade = Math.min(1, z.timer / 400);
        const t = GameState.time;
        if (z.kind === 'acid' || z.kind === 'goo' || z.kind === 'lava') {
            const [a, b] = { acid: ['#c9e265', '#f3ff9a'], goo: ['#ff8f5a', '#ffc27a'], lava: ['#ff5400', '#ffd23f'] }[z.kind];
            c.globalAlpha = (z.kind === 'goo' ? 0.42 : 0.78) * fade;
            c.fillStyle = a; c.beginPath(); c.arc(z.x, z.y, z.r + Math.sin(t / 220 + z.x) * 2, 0, TAU); c.fill();
            c.fillStyle = b; c.globalAlpha *= 0.65;
            c.beginPath(); c.arc(z.x - z.r * 0.2, z.y + z.r * 0.1, z.r * (0.42 + 0.05 * Math.sin(t / 180)), 0, TAU); c.fill();
            if (z.kind !== 'goo') { c.beginPath(); c.arc(z.x + z.r * 0.45, z.y - z.r * 0.35, z.r * 0.14 * (1 + Math.sin(t / 130 + z.y)), 0, TAU); c.fill(); }
        } else {
            c.save(); c.translate(z.x, z.y); c.globalAlpha = 1;
            if (z.kind === 'berry') { c.beginPath(); c.arc(0, 0, z.r, 0, TAU); World.outlined('#b14fd8', 3); c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.arc(-z.r * 0.3, -z.r * 0.35, z.r * 0.22, 0, TAU); c.fill(); }
            else if (z.kind === 'nest') { c.beginPath(); c.ellipse(0, 4, z.r, z.r * 0.7, 0, 0, TAU); World.outlined(z.hitFlash > 0 ? '#fff' : '#8a6a3a'); for (const [x, y] of [[-9, -2], [8, 0], [0, 6], [0, -8]]) { c.beginPath(); c.arc(x, y, 7, 0, TAU); World.outlined('#9b7bff', 2); } }
            else { // pod: swells, then blinks before bursting
                const hot = z.timer < 1200 && Math.sin(t / 50) > 0;
                c.lineCap = 'round'; c.strokeStyle = '#f6ffd9'; c.lineWidth = 3;
                for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + t / 2600; c.beginPath(); c.moveTo(Math.cos(a) * z.r * 0.8, Math.sin(a) * z.r * 0.8); c.lineTo(Math.cos(a) * (z.r + 9), Math.sin(a) * (z.r + 9)); c.stroke(); }
                c.beginPath(); c.arc(0, 0, z.r, 0, TAU); World.outlined(z.hitFlash > 0 ? '#fff' : hot ? '#ff6b5e' : '#4fae52');
                c.fillStyle = '#ff5c9a'; c.beginPath(); c.arc(0, -z.r * 0.6, z.r * 0.25, 0, TAU); c.fill();
            }
            c.restore();
        }
        c.globalAlpha = 1;
    }
}
