/* src/combat.js — spatial grid, damage rules and every projectile */
import { Cursor } from './cursor.js';
import { GameState, WORLD, c, inView } from './state.js';
import { FX, SIGNAL, swapRemove, explosionFx, insideWorld } from './fx.js';
import { AudioEngine } from './audio.js';
import { World, hurtZone } from './world.js';

const TAU = Math.PI * 2;

// ─── Spatial grid: only nearby fruit are ever tested ────────────────────────
const CELL = 100, OFF = 3;
const COLS = Math.ceil(WORLD.w / CELL) + OFF * 2, ROWS = Math.ceil(WORLD.h / CELL) + OFF * 2;
const cells = Array.from({ length: COLS * ROWS }, () => []);
let bigOnes = []; // bosses: larger than a cell, always tested
const col = (x) => Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL) + OFF));
const row = (y) => Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL) + OFF));

export function rebuildGrid() {
    for (const cell of cells) cell.length = 0;
    bigOnes = [];
    for (const e of GameState.enemies) {
        if (e.hp <= 0) continue;
        if (e.isBoss) bigOnes.push(e);
        else cells[row(e.y) * COLS + col(e.x)].push(e);
    }
}
/** fn(enemy, distance) for each living enemy whose body is within r. Return true to stop. */
export function eachNear(x, y, r, fn) {
    for (const e of bigOnes) {
        const d = Math.hypot(e.x - x, e.y - y);
        if (e.hp > 0 && d < r + e.radius && fn(e, d)) return;
    }
    const m = r + 48; // largest ordinary fruit
    const x0 = col(x - m), x1 = col(x + m), y0 = row(y - m), y1 = row(y + m);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const cell = cells[j * COLS + i];
        for (let k = 0; k < cell.length; k++) {
            const e = cell[k];
            if (e.hp <= 0) continue;
            const dx = e.x - x, dy = e.y - y, reach = r + e.radius;
            if (dx > reach || dx < -reach || dy > reach || dy < -reach) continue;
            const d = Math.hypot(dx, dy);
            if (d < reach && fn(e, d)) return;
        }
    }
}
export function nearestEnemy(x, y, r, skip) {
    let best = null, bd = Infinity;
    eachNear(x, y, r, (e, d) => { if (d < bd && !(skip && skip.has(e)) && !e.untouchable) { bd = d; best = e; } });
    return best;
}

// ─── Damage ─────────────────────────────────────────────────────────────────
const arcs = []; // lightning

/** Tallies damage for the results screen; overkill doesn't count. */
export function creditDamage(e, dmg, src) {
    const n = Math.max(0, Math.min(dmg, e.hp)), s = GameState.runStats;
    s.damageDealt += n; s.sources[src] = (s.sources[src] || 0) + n;
}

/** A hit from the player. Rolls crits and applies every on-hit effect. */
export function hitEnemy(e, base, { kb = 0, angle = 0, color = '#ffffff', proc = true, quiet = false, canCrit = true, src = 'Weapon' } = {}) {
    if (e.hp <= 0) return false;
    if (e.untouchable) {
        if (!quiet) { FX.sparks(e.x - Math.cos(angle) * e.radius, e.y - Math.sin(angle) * e.radius, '#e8f1ff', 3, 5); AudioEngine.play('shield_block', { x: e.x, gain: 0.6 }); }
        return false;
    }
    const p = GameState.player;
    let dmg = base;
    const crit = canCrit && p.critChance > 0 && Math.random() < Math.min(0.5, p.critChance);
    if (crit) dmg *= 2;
    if (e.burnTimer > 0 && e.slowTimer > 0 && p.recipes.has('thermal_shock')) dmg *= 1.4;

    creditDamage(e, dmg, src);
    e.takeHit(dmg, kb * p.knockbackMult, angle);
    if (e.isBoss) p.addUlt((dmg / e.maxHp) * 90);
    FX.number(e, dmg, crit ? '#ffe14d' : color, crit);
    if (!quiet) AudioEngine.play(crit ? 'crit' : 'hit', { x: e.x });
    if (src === 'Weapon') Cursor.landed(crit);

    if (proc) {
        if (p.hasBurn) e.applyBurn(3000);
        if (p.hasChill) e.applySlow(0.3, 2000);
        if (p.hasVampiric) p.siphon(dmg * 0.02 * (crit && p.recipes.has('blood_punch') ? 3 : 1));
        if (p.hasStaticField && Math.random() < 0.2) lightning(e, base * 0.5);
    }
    return true;
}
function lightning(from, dmg) {
    let n = 0;
    eachNear(from.x, from.y, 170, (e) => {
        if (e === from) return false;
        arc(from.x, from.y, e.x, e.y);
        hitEnemy(e, dmg, { color: '#7fefff', proc: false, quiet: true, canCrit: false, src: 'Electric Zest' });
        return ++n >= 4;
    });
}
export function arc(x1, y1, x2, y2, color = '#9ff4ff') {
    if (arcs.length < 40) arcs.push({ x1, y1, x2, y2, color, life: 130, j: Math.random() * 20 - 10 });
}
export function damageArea(x, y, r, dmg, kb = 0, { quiet = false, color = '#ffd8a8', proc = false, src = 'Arena' } = {}) {
    eachNear(x, y, r, (e) => { hitEnemy(e, dmg, { kb, angle: Math.atan2(e.y - y, e.x - x), color, proc, quiet: true, canCrit: false, src }); });
    if (!quiet) for (let i = World.obstacles.length - 1; i >= 0; i--) {
        const o = World.obstacles[i];
        if (o && o.hp !== undefined && Math.hypot(o.x - x, o.y - y) < r + o.r) chainQueue.push([o, dmg]);
    }
}
// Barrels set each other off a beat later, which reads better and avoids deep recursion
const chainQueue = [];

// ─── Player shots ───────────────────────────────────────────────────────────
export function spawnProjectile(o) {
    const s = { pierce: 1, bounces: 0, aoe: 0, kb: 1, life: 3000, hits: new Set(), age: 0, bumps: 0, ...o };
    GameState.projectiles.push(s);
    return s;
}
function explodeShot(s) {
    explosionFx(s.x, s.y, s.aoe, s.color);
    GameState.shake(3, 90);
    damageArea(s.x, s.y, s.aoe, s.damage, s.kb * 2, { proc: true, color: '#ffffff', src: 'Weapon' });
}
function redirect(s) {
    s.bounces--; s.pierce = Math.max(1, s.basePierce || 1);
    if (GameState.player.recipes.has('pinball_pulp')) s.damage *= 1.5;
    const next = nearestEnemy(s.x, s.y, 380, s.hits);
    const sp = Math.hypot(s.vx, s.vy);
    const a = next ? Math.atan2(next.y - s.y, next.x - s.x) : Math.atan2(s.vy, s.vx) + Math.PI + (Math.random() - 0.5);
    s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
    const last = s.lastHit; s.hits.clear(); if (last) s.hits.add(last);
}

export function updateProjectiles(dt) {
    const p = GameState.player, list = GameState.projectiles;
    while (chainQueue.length) { const [o, dmg] = chainQueue.pop(); World.hurtObstacle(o, dmg); }

    for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.age += dt;
        let dead = s.age > s.life;

        if (s.boomerang) {
            s.travel += Math.hypot(s.vx, s.vy);
            const back = Math.atan2(p.y - s.y, p.x - s.x);
            if (!s.returning && s.travel > s.boomerang) { s.returning = true; s.hits.clear(); }
            if (s.returning) { s.vx = Math.cos(back) * s.speed * 1.25; s.vy = Math.sin(back) * s.speed * 1.25; if (Math.hypot(p.x - s.x, p.y - s.y) < p.radius + s.r) dead = true; }
        } else if (p.hasHoming) {
            const t = nearestEnemy(s.x, s.y, 150, s.hits);
            if (t) {
                const cur = Math.atan2(s.vy, s.vx), sp = Math.hypot(s.vx, s.vy);
                let da = Math.atan2(t.y - s.y, t.x - s.x) - cur;
                da = Math.atan2(Math.sin(da), Math.cos(da));
                if (Math.abs(da) < 1.7) { const a = cur + Math.sign(da) * Math.min(Math.abs(da), 0.085); s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp; }
            }
        }
        for (const g of GameState.gravity) { // persimmons
            const dx = g.x - s.x, dy = g.y - s.y, d = Math.hypot(dx, dy);
            if (d < 160 && d > 1) { s.vx += (dx / d) * 0.32; s.vy += (dy / d) * 0.32; }
        }
        s.x += s.vx; s.y += s.vy;

        // Arena edge
        if (!dead && !insideWorld(s.x, s.y)) {
            if (s.bounces > 0) {
                if (s.x < 0 || s.x > WORLD.w) s.vx *= -1; if (s.y < 0 || s.y > WORLD.h) s.vy *= -1;
                s.x = Math.max(1, Math.min(WORLD.w - 1, s.x)); s.y = Math.max(1, Math.min(WORLD.h - 1, s.y));
                s.bounces--; s.hits.clear();
                if (p.recipes.has('pinball_pulp')) s.damage *= 1.5;
            } else if (s.boomerang) s.returning = true;
            else if (!insideWorld(s.x, s.y, 60)) dead = true;
        }
        // Props
        if (!dead) {
            const o = World.obstacleAt(s.x, s.y, s.r * 0.6);
            if (o && o.hp !== undefined) { World.hurtObstacle(o, s.damage); if (s.aoe) explodeShot(s); if (!s.boomerang) dead = true; }
            else if (o && !s.boomerang) {
                if (o.kind === 'bumper' && s.bumps < 3) {
                    const nx = (s.x - o.x) / (Math.hypot(s.x - o.x, s.y - o.y) || 1), ny = (s.y - o.y) / (Math.hypot(s.x - o.x, s.y - o.y) || 1);
                    const dot = s.vx * nx + s.vy * ny; if (dot < 0) { s.vx -= 2 * dot * nx; s.vy -= 2 * dot * ny; }
                    s.x = o.x + nx * (o.r + s.r); s.y = o.y + ny * (o.r + s.r); s.bumps++; o.hit = 1; s.hits.clear();
                } else { if (s.aoe) explodeShot(s); else FX.burst(s.x, s.y, s.color, 3, 3, 2.5); dead = true; }
            }
        }
        if (!dead) for (const z of GameState.zones) if (z.hp > 0 && Math.hypot(z.x - s.x, z.y - s.y) < z.r + s.r) { hurtZone(z, s.damage); if (!s.boomerang && --s.pierce <= 0) { dead = true; break; } }

        // Fruit
        if (!dead) eachNear(s.x, s.y, s.r, (e) => {
            if (s.hits.has(e)) return false;
            const a = Math.atan2(s.vy, s.vx);
            if (s.aoe) { explodeShot(s); dead = true; return true; }
            s.hits.add(e); s.lastHit = e;
            if (e.behavior === 'reflect' && !s.boomerang && Math.random() < 0.3) {
                spawnEnemyShot(s.x, s.y, Math.atan2(p.y - s.y, p.x - s.x) + (Math.random() - 0.5) * 0.4, 4.5, 10, { color: '#dfe66b' });
                FX.sparks(s.x, s.y, '#dfe66b', 4); AudioEngine.play('shield_block', { x: s.x });
                dead = true; return true;
            }
            hitEnemy(e, s.damage, { kb: s.kb, angle: a, src: s.src });
            FX.burst(s.x, s.y, e.color, 3, 4, 3);
            if (--s.pierce <= 0) { if (s.bounces > 0) redirect(s); else dead = true; return true; }
            return false;
        });
        if (dead) swapRemove(list, i);
    }
    for (let i = arcs.length - 1; i >= 0; i--) { arcs[i].life -= dt; if (arcs[i].life <= 0) swapRemove(arcs, i); }
}

export function drawProjectiles() {
    for (const s of GameState.projectiles) {
        if (!inView(s.x, s.y, 40)) continue;
        if (s.boomerang) {
            c.save(); c.translate(s.x, s.y); c.rotate(s.age / 45);
            c.lineCap = 'round'; c.lineJoin = 'round';
            c.beginPath(); c.moveTo(-s.r * 1.25, s.r * 0.7); c.quadraticCurveTo(0, -s.r * 1.5, s.r * 1.25, s.r * 0.7);
            c.lineWidth = s.r * 0.95; c.strokeStyle = '#4a1240'; c.stroke(); c.lineWidth = s.r * 0.56; c.strokeStyle = s.color; c.stroke();
            c.restore(); continue;
        }
        const sp = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / sp, uy = s.vy / sp, tail = Math.min(34, sp * 2.2);
        c.globalAlpha = 0.35; c.strokeStyle = s.color; c.lineWidth = s.r * 1.3; c.lineCap = 'round';
        c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - ux * tail, s.y - uy * tail); c.stroke();
        c.globalAlpha = 1;
        c.fillStyle = s.color; c.strokeStyle = 'rgba(30,12,25,0.8)'; c.lineWidth = 1.6;
        c.beginPath(); c.ellipse(s.x, s.y, s.r * 1.3, s.r * 0.88, Math.atan2(uy, ux), 0, TAU); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.arc(s.x + ux * s.r * 0.35, s.y + uy * s.r * 0.35 - s.r * 0.2, s.r * 0.3, 0, TAU); c.fill();
    }
    for (const a of arcs) {
        c.globalAlpha = a.life / 130; c.strokeStyle = a.color; c.lineWidth = 3; c.lineJoin = 'round';
        const mx = (a.x1 + a.x2) / 2, my = (a.y1 + a.y2) / 2, nx = (a.y2 - a.y1) * 0.02 * a.j, ny = -(a.x2 - a.x1) * 0.02 * a.j;
        c.beginPath(); c.moveTo(a.x1, a.y1); c.lineTo(mx + nx * 0.7, my + ny * 0.7); c.lineTo(mx - nx * 0.3, my - ny * 0.3); c.lineTo(a.x2, a.y2); c.stroke();
    }
    c.globalAlpha = 1;
}
export function clearArcs() { arcs.length = 0; chainQueue.length = 0; }

// ─── Enemy shots: always red with a pale core, whoever fired them ──────────
const MAX_ENEMY_SHOTS = 360;
export function spawnEnemyShot(x, y, angle, speed, damage, { r = 7, color = '#ff5d73', needle = false, tag = null, accel = 0, turn = 0, life = 7000 } = {}) {
    if (GameState.enemyProjectiles.length >= MAX_ENEMY_SHOTS) return;
    speed *= 1 + Math.min(0.5, GameState.currentWave * 0.012);
    GameState.enemyProjectiles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r, damage, color, needle, tag, accel, turn, life, by: GameState.acting });
}
export function updateEnemyShots(dt) {
    const p = GameState.player, list = GameState.enemyProjectiles, slow = GameState.freezeTimer > 0 ? 0.25 : 1;
    for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i];
        s.life -= dt;
        if (s.turn) { const a = s.turn * slow, cs = Math.cos(a), sn = Math.sin(a), vx = s.vx; s.vx = vx * cs - s.vy * sn; s.vy = vx * sn + s.vy * cs; }
        if (s.accel) { s.vx *= 1 + s.accel; s.vy *= 1 + s.accel; }
        s.x += (s.vx + GameState.wind.x) * slow; s.y += (s.vy + GameState.wind.y) * slow;
        let dead = s.life <= 0 || !insideWorld(s.x, s.y, 20);
        if (!dead) {
            const o = World.obstacleAt(s.x, s.y, s.r * 0.3);
            if (o) { if (o.hp !== undefined) World.hurtObstacle(o, 8); FX.burst(s.x, s.y, s.color, 2, 3, 2.5); dead = true; }
        }
        if (!dead && p.orbitalCount > 0) {
            for (const q of p.orbitals()) if (Math.hypot(q.x - s.x, q.y - s.y) < 15 + s.r) {
                dead = true; FX.sparks(s.x, s.y, '#ffe14d', 6); FX.pulse({ x: q.x, y: q.y }, '#ffe14d', { from: 10, to: 34, ms: 260, width: 5 }); AudioEngine.play('shield_block', { x: s.x });
                if (p.recipes.has('cactus_smoothie')) { const a = Math.atan2(s.y - p.y, s.x - p.x); spawnProjectile({ x: s.x, y: s.y, vx: Math.cos(a) * 12, vy: Math.sin(a) * 12, r: 6, color: '#c7e36a', damage: 22 * p.damageMult(), pierce: 2, src: 'Peel Shield' }); }
                break;
            }
        }
        if (!dead && Math.hypot(s.x - p.x, s.y - p.y) < p.hitRadius + s.r) {
            const hurt = p.takeDamage(s.damage, { from: { x: s.x - s.vx * 6, y: s.y - s.vy * 6 }, by: s.by });
            if (hurt && s.tag === 'pod') GameState.runStats.podHits++;
            if (!p.isDashing) dead = true;
        }
        if (dead) swapRemove(list, i);
    }
}
export function drawEnemyShots() {
    for (const s of GameState.enemyProjectiles) {
        if (!inView(s.x, s.y, 20)) continue;
        if (s.needle) {
            const a = Math.atan2(s.vy, s.vx), ux = Math.cos(a), uy = Math.sin(a);
            c.lineCap = 'round'; c.strokeStyle = '#2a0d1a'; c.lineWidth = s.r * 1.75; c.beginPath(); c.moveTo(s.x + ux * 10, s.y + uy * 10); c.lineTo(s.x - ux * 10, s.y - uy * 10); c.stroke();
            c.strokeStyle = SIGNAL.danger; c.lineWidth = s.r * 1.2; c.stroke(); c.strokeStyle = '#fff3d6'; c.lineWidth = s.r * 0.45; c.stroke();
            continue;
        }
        c.fillStyle = '#2a0d1a'; c.beginPath(); c.arc(s.x, s.y, s.r + 4, 0, TAU); c.fill();
        c.fillStyle = SIGNAL.danger; c.beginPath(); c.arc(s.x, s.y, s.r + 1.5, 0, TAU); c.fill();
        c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(s.x, s.y, s.r * 0.5, 0, TAU); c.fill();
    }
}
/** Turn every enemy shot within r into a harmless splash. */
export function clearEnemyShots(x = 0, y = 0, r = Infinity) {
    const list = GameState.enemyProjectiles;
    for (let i = list.length - 1; i >= 0; i--) if (r === Infinity || Math.hypot(list[i].x - x, list[i].y - y) < r) { FX.burst(list[i].x, list[i].y, list[i].color, 1, 2, 3); swapRemove(list, i); }
}
