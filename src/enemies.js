/* src/enemies.js — ordinary fruit: movement, behaviours, elites */
import { ENEMY_BY_ID, ELITES } from './config.js';
import { GameState, WORLD, c, inView } from './state.js';
import { FX, rand, pick, clamp, warnLine, warnCircle } from './fx.js';
import { AudioEngine } from './audio.js';
import { World } from './world.js';
import { spawnEnemyShot, eachNear, creditDamage } from './combat.js';
import { getSprite } from './sprites.js';

const TAU = Math.PI * 2;
let uid = 0;

/** Enemy strength by wave (0-based). Endless keeps climbing. */
// Upgrades multiply each other, so enemy strength compounds from the second arena on.
// Balance goal: a new save falls in the middle arenas; winning takes a full shop and good play.
export const endlessScale = (w, rate) => rate ** Math.max(0, w - 15);
export const hpScale = (w) => (1 + w * 0.13 + w * w * 0.034) * 1.17 ** Math.max(0, w - 4) * 1.25 ** Math.min(4, Math.max(0, w - 11)) * endlessScale(w, 1.1);
export const dmgScale = (w) => (1 + w * 0.12 + w * w * 0.008) * endlessScale(w, 1.05);

export class Enemy {
    constructor(x, y, config) {
        const m = GameState.mutatorEffects, w = GameState.currentWave;
        this.uid = ++uid;
        this.x = x; this.y = y; this.kx = 0; this.ky = 0;
        this.id = config.id; this.config = config;
        this.radius = config.radius; this.color = config.color; this.mass = config.mass || 1;
        this.behavior = config.behavior || null; this.onDeath = config.onDeath || null;
        this.maxHp = config.hp * hpScale(w) * (m.goliath ? 2 : 1) * (m.swarm ? 0.5 : 1);
        this.hp = this.maxHp;
        this.speed = config.speed * rand(0.92, 1.1) * (m.goliath ? 0.75 : 1) * (m.turbo ? 1.4 : 1) * (m.pursuit ? 1.2 : 1) * (1 + Math.min(0.25, w * 0.012));
        this.damage = Math.round((config.damage || 9) * dmgScale(w));
        this.xpValue = config.xp;
        this.flash = 0; this.squash = 0; this.phase = rand(0, TAU); this.face = 1;
        this.timer = rand(0, 1200); this.state = 0;
        this.burnTimer = 0; this.burnTick = 0; this.slowTimer = 0; this.slowAmount = 0;
        this.auraSlow = 1; this.zoneSlow = 1;
        this.untouchable = false; this.alpha = 1; this.spawnT = 0;
    }

    makeElite() {
        const v = pick(ELITES);
        this.elite = v;
        this.maxHp *= v.hp; this.hp = this.maxHp; this.speed *= v.speed;
        this.radius *= 1.18; this.mass *= 1.8; this.xpValue *= 3; this.damage = Math.round(this.damage * 1.25);
    }
    takeHit(damage, kb, angle) {
        this.hp -= damage; this.flash = 70; this.squash = 1;
        const f = Math.min(16, kb / this.mass);
        this.kx += Math.cos(angle) * f; this.ky += Math.sin(angle) * f;
        if (this.behavior === 'shieldBurst' && Math.random() < 0.12 && GameState.time > (this.burstCd || 0)) {
            this.burstCd = GameState.time + 900;
            this.ring(6, 3.6, this.damage, { color: '#c7e36a', needle: true });
        }
    }
    applyBurn(ms) { this.burnTimer = Math.max(this.burnTimer, ms); }
    applySlow(amount, ms) {
        if (this.slowTimer <= 0 || amount >= this.slowAmount) this.slowAmount = amount;
        this.slowTimer = Math.max(this.slowTimer, ms);
    }
    ring(n, speed, dmg, opts, offset = this.phase) {
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU + offset; spawnEnemyShot(this.x + Math.cos(a) * this.radius, this.y + Math.sin(a) * this.radius, a, speed, dmg, opts); }
        AudioEngine.play('enemy_shoot', { x: this.x });
    }
    aim() { const p = GameState.player; return Math.atan2(p.y - this.y, p.x - this.x); }

    /** Burn, slow and flash; shared with bosses. Returns the current speed factor. */
    updateStatus(dt) {
        if (this.flash > 0) this.flash -= dt;
        this.squash *= 0.85;
        if (this.burnTimer > 0) {
            this.burnTimer -= dt; this.burnTick += dt;
            if (this.burnTick >= 500) {
                this.burnTick -= 500;
                const p = GameState.player;
                const tick = 9 * Math.sqrt(hpScale(GameState.currentWave)); // keeps pace with tougher fruit
                const dmg = tick + (p.recipes.has('moonshine') ? 11 * p.damageMult() : 0);
                creditDamage(this, dmg, 'Citrus Burn'); this.hp -= dmg;
                FX.number(this, dmg, '#ff9f43', false); FX.sparks(this.x, this.y - this.radius * 0.5, '#ff7b00', 2, 4);
            }
        }
        let k = this.auraSlow * this.zoneSlow;
        this.auraSlow = 1; this.zoneSlow = 1;
        if (this.slowTimer > 0) { this.slowTimer -= dt; k *= 1 - this.slowAmount; }
        return k;
    }

    update(dt) {
        const p = GameState.player;
        this.spawnT = Math.min(1, this.spawnT + dt / 260);
        const slow = this.updateStatus(dt);
        if (GameState.freezeTimer > 0) return;
        const dist = Math.hypot(p.x - this.x, p.y - this.y), a = this.aim();
        const sp = this.speed * slow;
        this.timer += dt * slow;
        let mx = Math.cos(a), my = Math.sin(a), k = 1;

        switch (this.behavior) {
            case 'zigzag': { const s = Math.sin(GameState.time / 260 + this.phase) * 1.1; mx = Math.cos(a + s); my = Math.sin(a + s); break; }
            case 'ranged':
                if (dist < 270) { k = -0.75; } else if (dist < 370) { mx = Math.cos(a + Math.PI / 2); my = Math.sin(a + Math.PI / 2); k = this.uid % 2 ? 0.6 : -0.6; }
                if (this.timer > 2300 && dist < 640) { this.timer = 0; this.squash = 1; spawnEnemyShot(this.x, this.y, a, 4.4, this.damage, { color: '#ffd23f' }); AudioEngine.play('enemy_shoot', { x: this.x }); }
                break;
            case 'circle': {
                if (this.state === 0) {
                    if (dist < 240) { const side = this.uid % 2 ? 1 : -1; mx = Math.cos(a + side * 1.45); my = Math.sin(a + side * 1.45); if (this.timer > 2600) { this.state = 1; this.timer = 0; } }
                    else this.timer = Math.min(this.timer, 1200);
                } else { k = 1.75; if (this.timer > 900) { this.state = 0; this.timer = 0; } }
                break;
            }
            case 'gravity': if (inView(this.x, this.y, 60)) GameState.gravity.push(this); break;
            case 'ringShoot':
                if (this.timer > 2500) { k = 0; this.squash = Math.max(this.squash, 0.5); }
                if (this.timer > 3000 && dist < 800) { this.timer = 0; this.ring(8, 3.3, this.damage, { color: '#ffb52e', needle: true }); }
                break;
            case 'spikeShoot':
                if (this.timer > 3400) { k = 0; this.squash = Math.max(this.squash, 0.5); }
                if (this.timer > 4000 && dist < 850) { this.timer = 0; this.ring(14, 2.9, this.damage * 1.2, { color: '#ffd97a', needle: true }); }
                break;
            case 'trail':
                if (this.timer > 330) { this.timer = 0; if (GameState.zones.length < 90) GameState.zones.push({ kind: 'goo', x: this.x, y: this.y, r: 27, timer: 2600 }); }
                break;
            case 'fuse': // coconut: stops, blinks, bursts
                if (this.state === 0 && dist < 105) { this.state = 1; this.timer = 0; warnCircle(this.x, this.y, 95, 620, null); }
                if (this.state === 1) { k = 0; if (this.timer > 620) { this.fuseBlown = true; this.hp = 0; return; } }
                break;
            case 'phase': {
                const t = (GameState.time + this.phase * 700) % 4200;
                this.untouchable = t > 2700 && !this.elite;
                this.alpha += ((this.untouchable ? 0.28 : 1) - this.alpha) * 0.12;
                if (this.untouchable) k = 1.35;
                break;
            }
            case 'teleport':
                if (dist > 330 && this.timer > 3200) {
                    this.timer = 0; FX.smoke(this.x, this.y, this.color, 5);
                    const b = rand(0, TAU), d = rand(170, 230);
                    this.x = clamp(p.x + Math.cos(b) * d, 30, WORLD.w - 30); this.y = clamp(p.y + Math.sin(b) * d, 30, WORLD.h - 30);
                    this.spawnT = 0; FX.smoke(this.x, this.y, this.color, 5);
                }
                break;
            case 'spawn':
                if (this.timer > 4200) { this.timer = 0; if (GameState.enemies.length < 80) { const b = rand(0, TAU); GameState.enemies.push(new Enemy(this.x + Math.cos(b) * 34, this.y + Math.sin(b) * 34, ENEMY_BY_ID.minifig)); } }
                break;
            case 'pounce':
                if (this.state === 0 && dist < 330 && this.timer > 2000) { this.state = 1; this.timer = 0; }
                else if (this.state === 1) { k = 0; this.squash = 0.9; if (this.timer > 430) { this.state = 2; this.timer = 0; this.dir = a; } }
                else if (this.state === 2) { mx = Math.cos(this.dir); my = Math.sin(this.dir); k = 3.1; if (this.timer > 380) { this.state = 0; this.timer = 0; } }
                else k = 0.8;
                break;
            case 'charge':
                if (this.state === 0 && dist < 470 && this.timer > 2300) { this.state = 1; this.timer = 0; this.dir = a; warnLine(this.x, this.y, a, 480, this.radius * 1.8, 650, null, { follow: this }); }
                else if (this.state === 1) { k = 0; if (this.timer > 650) { this.state = 2; this.timer = 0; } }
                else if (this.state === 2) { mx = Math.cos(this.dir); my = Math.sin(this.dir); k = 5; if (this.timer > 620) { this.state = 0; this.timer = 0; } }
                break;
            case 'mimic':
                if (dist < 300) k = 0.35;
                if (this.timer > 2600 && dist < 680) {
                    this.timer = 0; const n = 1 + Math.min(4, p.bonusProjectiles);
                    for (let i = 0; i < n; i++) spawnEnemyShot(this.x, this.y, a + (i - (n - 1) / 2) * 0.2, 4.8, this.damage, { color: '#ff8fd0' });
                    AudioEngine.play('enemy_shoot', { x: this.x });
                }
                break;
            case 'shield':
                this.untouchable = this.timer > 3600;
                if (this.timer > 5000) { this.timer = 0; this.untouchable = false; }
                if (this.untouchable) k = 0.5;
                break;
        }

        this.x += mx * sp * k + this.kx; this.y += my * sp * k + this.ky;
        this.kx *= 0.86; this.ky *= 0.86;
        if (Math.abs(mx) > 0.15) this.face = mx * k > 0 ? 1 : -1;

        // Keep fruit apart so a crowd surrounds you instead of stacking on one spot
        let n = 0;
        eachNear(this.x, this.y, this.radius * 0.6, (o, d) => {
            if (o === this || o.isBoss) return false;
            const min = (this.radius + o.radius) * 0.9;
            if (d < min) {
                const push = ((min - d) / min) * 2.4 * (o.mass / (o.mass + this.mass));
                if (d < 0.5) { this.x += rand(-1, 1); this.y += rand(-1, 1); } else { this.x += ((this.x - o.x) / d) * push; this.y += ((this.y - o.y) / d) * push; }
            }
            return ++n > 6;
        });
        const bumper = World.collide(this, this.radius * 0.8);
        if (bumper) { const b = Math.atan2(this.y - bumper.y, this.x - bumper.x); this.kx += Math.cos(b) * 9; this.ky += Math.sin(b) * 9; }

        // Lost the player? Rejoin just outside the view.
        if (dist > 1500) { const b = rand(0, TAU); this.x = clamp(p.x + Math.cos(b) * 1000, 20, WORLD.w - 20); this.y = clamp(p.y + Math.sin(b) * 1000, 20, WORLD.h - 20); }
    }

    drawShadow() {
        if (!inView(this.x, this.y, 70)) return;
        c.beginPath(); c.ellipse(this.x + 2, this.y + this.radius * 0.88, this.radius * 0.88, this.radius * 0.34, 0, 0, TAU); c.fill();
    }
    draw() {
        if (!inView(this.x, this.y, 90)) return;
        const r = this.radius, t = GameState.time, frozen = GameState.freezeTimer > 0;
        const s = getSprite(this.id, Math.round(r), this.color);
        c.save(); c.translate(this.x, this.y);
        if (this.elite) {
            c.globalAlpha = 0.35 + 0.1 * Math.sin(t / 150); c.fillStyle = this.elite.color; c.beginPath(); c.arc(0, 0, r * 1.45, 0, TAU); c.fill();
            c.globalAlpha = 1; c.strokeStyle = this.elite.color; c.lineWidth = 3; c.setLineDash([10, 7]); c.lineDashOffset = -t / 35; c.beginPath(); c.arc(0, 0, r * 1.45, 0, TAU); c.stroke(); c.setLineDash([]);
        }
        const hop = frozen ? 0 : Math.abs(Math.sin(t / 130 * Math.min(1.6, this.speed / 2.4) + this.phase));
        const sq = this.squash * 0.2;
        let scale = 0.3 + 0.7 * this.spawnT;
        if (this.behavior === 'fuse' && this.state === 1) scale *= 1 + 0.18 * (Math.sin(t / 28) + 1);
        c.globalAlpha = this.alpha;
        c.translate(0, -hop * r * 0.2);
        c.rotate(frozen ? 0 : Math.sin(t / 130 * Math.min(1.6, this.speed / 2.4) + this.phase) * 0.11);
        c.scale(this.face * scale * (1 + sq + (1 - hop) * 0.05), scale * (1 - sq + hop * 0.05));
        c.drawImage(this.flash > 0 ? s.flash : s.img, -s.half, -s.half, s.half * 2, s.half * 2);
        c.restore();
        c.globalAlpha = 1;
        if (this.behavior === 'shield' && this.untouchable) { c.strokeStyle = '#eaf6ff'; c.lineWidth = 5; c.beginPath(); c.arc(this.x, this.y, r * 1.35, 0, TAU); c.stroke(); c.globalAlpha = 0.25; c.fillStyle = '#bfe6ff'; c.fill(); c.globalAlpha = 1; }
        if (frozen || this.slowTimer > 0) { c.globalAlpha = frozen ? 0.5 : 0.22; c.fillStyle = '#9fe4ff'; c.beginPath(); c.arc(this.x, this.y, r * 1.08, 0, TAU); c.fill(); c.globalAlpha = 1; }
        if (this.hp < this.maxHp) {
            const w = Math.max(30, r * 1.7), y = this.y - r * 1.5 - 6, k = Math.max(0, this.hp / this.maxHp);
            c.fillStyle = 'rgba(20,10,20,0.8)'; c.fillRect(this.x - w / 2 - 1.5, y - 1.5, w + 3, 7);
            c.fillStyle = this.elite ? this.elite.color : '#ff5d73'; c.fillRect(this.x - w / 2, y, w * k, 4);
        }
    }
}
