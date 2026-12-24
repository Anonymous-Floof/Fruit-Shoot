/* src/bosses.js — five bosses.
 *
 * Every boss runs a script: a generator that starts an attack and yields how
 * many ms to wait. Attacks are always telegraphed. At 66% and 33% health the
 * boss changes phase, its bullets are cleared, and its attack list grows.
 */
import { random, seeded } from './rng.js';
import { BOSS_INFO, ENEMY_BY_ID, STAGES, WAVES_PER_STAGE } from './config.js';
import { GameState, WORLD, VIEW, c } from './state.js';
import { FX, SIGNAL, rand, clamp, warnCircle, warnLine, warnCone, shockwave } from './fx.js';
import { AudioEngine } from './audio.js';
import { World } from './world.js';
import { spawnEnemyShot, clearEnemyShots, damageArea } from './combat.js';
import { Enemy, endlessScale } from './enemies.js';
import { getSprite } from './sprites.js';

const TAU = Math.PI * 2;
// Health by stage. Endless loops multiply it again.
const BOSS_HP = [2100, 9500, 38000, 130000, 650000];

export class Boss extends Enemy {
    constructor(id, x, y, { radius, speed, hpMult = 1 }) {
        const info = BOSS_INFO.find((b) => b.id === id);
        super(x, y, { id, radius, speed, color: info.color, hp: 1, xp: 0, mass: 60 });
        this.isBoss = true; this.bossName = info.name; this.title = info.title;
        const stage = STAGES.findIndex((s) => s.boss === id);
        const tier = Math.min(4, Math.max(stage, GameState.stageIndex));
        this.maxHp = this.hp = Math.round(BOSS_HP[tier] * hpMult * endlessScale(GameState.currentWave, 1.2) * (GameState.mutatorEffects.goliath ? 1.6 : 1));
        this.tier = tier;
        this.damage = Math.round((12 + tier * 5) * endlessScale(GameState.currentWave, 1.05));
        this.speed = speed * (GameState.mutatorEffects.turbo ? 1.25 : 1); // stage scaling lives in the attacks
        this.phaseNo = 1; this.move = 'chase'; this.wait = 900; this.script = null; this.each = null; this.last = null;
        this.lift = 0; this.spin = 0; this.gen = this.run();
    }
    // ── Script driver ───────────────────────────────────────────────────────
    *run() {
        while (true) {
            const list = this.attacks().filter((n) => n !== this.last);
            const name = seeded(`attack:${GameState.nth('attack')}`, () => list[Math.floor(random() * list.length)]);
            this.last = name;
            yield* this[name]();
            this.each = null; this.move = 'chase'; this.spin = 0;
            yield [1500, 1150, 850][this.phaseNo - 1] / (1 + 0.3 * Math.min(3, this.rage || 0));
        }
    }
    update(dt) {
        const slow = this.updateStatus(dt);
        const k = GameState.freezeTimer > 0 ? 0.35 : 0.6 + slow * 0.4; // bosses resist most of a slow
        dt *= k;
        this.spawnT = Math.min(1, this.spawnT + dt / 500);
        // Fights can't be stalled forever: past 100 seconds it hits harder and harder
        this.age = (this.age || 0) + dt;
        if (this.age > 100000) {
            this.age -= 25000; this.damage = Math.round(this.damage * 1.4); this.rage = (this.rage || 0) + 1;
            FX.text(this.x, this.y - this.radius - 40, 'OVERRIPE!', SIGNAL.danger, 40, 1800); FX.pulse(this, SIGNAL.danger, { from: 60, to: 260, ms: 800, width: 16 });
            AudioEngine.play('boss_phase', { gain: 0.7 });
        }
        const want = this.hp / this.maxHp <= 0.33 ? 3 : this.hp / this.maxHp <= 0.66 ? 2 : 1;
        if (want > this.phaseNo) this.enterPhase(want);

        this.wait -= dt;
        for (let guard = 0; this.wait <= 0 && guard < 8; guard++) this.wait += this.gen.next().value || 16;
        if (this.each) this.each(dt);

        const p = GameState.player, d = Math.hypot(p.x - this.x, p.y - this.y), a = this.aim();
        const sp = this.speed * k * (1 + (this.phaseNo - 1) * 0.15);
        if (this.move === 'chase' && d > this.radius + 30) { this.x += Math.cos(a) * sp; this.y += Math.sin(a) * sp; }
        else if (this.move === 'orbit') {
            const side = Math.sin(GameState.time / 2600) > 0 ? 1.5 : -1.5;
            const b = d > 380 ? a : d < 260 ? a + Math.PI : a + side;
            this.x += Math.cos(b) * sp; this.y += Math.sin(b) * sp;
        }
        const m = this.radius * 0.8;
        this.x = clamp(this.x, m, WORLD.w - m); this.y = clamp(this.y, m, WORLD.h - m);
        if (this.lift < 20 && !this.buried) World.smash(this.x, this.y, this.radius);
        if (this.move !== 'still') this.face = p.x > this.x ? 1 : -1;
        this.rot = (this.rot || 0) + this.spin * k;
        if (!this.spin) this.rot *= 0.85;
    }
    takeHit(damage) { this.hp -= damage; this.flash = 45; }
    enterPhase(n) {
        this.phaseNo = n; this.each = null; this.tell = null; this.lift = 0; this.buried = false; this.spin = 0; this.alpha = 1;
        this.untouchable = true; this.move = 'still';
        GameState.beams = []; GameState.telegraphs = GameState.telegraphs.filter((t) => t.follow !== this); GameState.wind = { x: 0, y: 0 };
        clearEnemyShots();
        shockwave(this.x, this.y, { max: 520, speed: 12, harmless: true, color: this.color, width: 20 });
        FX.burst(this.x, this.y, this.color, 26, 11, 8);
        GameState.shake(14, 500); GameState.slowMo(0.35, 350);
        AudioEngine.play('boss_phase');
        FX.text(this.x, this.y - this.radius - 40, n === 3 ? 'ENRAGED!' : 'Getting angry…', '#ffd23f', 32, 1500);
        const self = this;
        this.gen = (function* () { yield 1300; self.untouchable = false; self.move = 'chase'; yield 350; yield* self.run(); })();
        this.wait = 0;
    }
    // ── Building blocks ─────────────────────────────────────────────────────
    shot(angle, speed, opts = {}) { spawnEnemyShot(this.x + Math.cos(angle) * this.radius * 0.8, this.y + Math.sin(angle) * this.radius * 0.8, angle, speed, opts.damage || this.damage * 0.75, opts); }
    ringShot(n, speed, offset, opts) { for (let i = 0; i < n; i++) this.shot((i / n) * TAU + offset, speed, opts); AudioEngine.play('volley', { x: this.x }); }
    /** A ring with a gap facing roughly toward the player, so there is always a way out. */
    gapRing(n, speed, opts, gap = 0.42) {
        const hole = this.aim() + rand(-0.7, 0.7);
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU; if (Math.abs(Math.atan2(Math.sin(a - hole), Math.cos(a - hole))) > gap) this.shot(a, speed, opts); }
        AudioEngine.play('volley', { x: this.x });
    }
    minions(id, n, cap = 14) {
        for (let i = 0; i < n && GameState.enemies.length < cap; i++) { const a = rand(0, TAU); GameState.enemies.push(new Enemy(this.x + Math.cos(a) * (this.radius + 26), this.y + Math.sin(a) * (this.radius + 26), ENEMY_BY_ID[id])); }
        FX.burst(this.x, this.y, this.color, 10, 6);
    }
    /** Something is coming: a ring closes on the boss and lands as the attack starts. */
    windup(ms) { this.tell = { from: GameState.time, ms }; AudioEngine.play('charge', { x: this.x, rate: 600 / Math.max(300, ms) }); }
    /** Jump to a marked spot; the landing sends out a ring to dash through. */
    *leap(x, y, ms, r, waveOpts) {
        this.move = 'still'; this.windup(ms);
        x = clamp(x, 90, WORLD.w - 90); y = clamp(y, 90, WORLD.h - 90);
        const sx = this.x, sy = this.y; let t = 0;
        this.untouchable = true;
        warnCircle(x, y, r, ms, null);
        this.each = (dt) => { t = Math.min(1, t + dt / ms); const e = t * t * (3 - 2 * t); this.x = sx + (x - sx) * e; this.y = sy + (y - sy) * e; this.lift = Math.sin(t * Math.PI) * 190; };
        yield ms;
        this.each = null; this.lift = 0; this.x = x; this.y = y; this.untouchable = false; this.squash = 2;
        const p = GameState.player;
        if (Math.hypot(p.x - x, p.y - y) < r + 10) p.takeDamage(this.damage * 1.3);
        damageArea(x, y, r, 60, 8, { quiet: true });
        GameState.shake(14, 320); AudioEngine.play('slam', { x });
        FX.smoke(x, y, '#ffffff', 8, 26); FX.burst(x, y, World.stage.rim, 16, 9, 6);
        if (waveOpts) shockwave(x, y, { damage: this.damage, ...waveOpts });
    }
    /** Marked dash along a lane, `reach` units long. */
    *lunge(angle, reach, warn, speed) {
        this.move = 'still'; this.windup(warn); this.face = Math.cos(angle) > 0 ? 1 : -1;
        warnLine(this.x, this.y, angle, reach + this.radius, this.radius * 1.7, warn, null, { follow: this });
        yield warn;
        AudioEngine.play('dash', { x: this.x, rate: 0.6 });
        let left = reach;
        this.each = (dt) => { const s = Math.min(left, speed * dt / 16.67); left -= s; this.x += Math.cos(angle) * s; this.y += Math.sin(angle) * s; if (random() < 0.5) FX.smoke(this.x, this.y + this.radius * 0.5, '#ffffff', 1, 18); };
        yield (reach / speed) * 16.67;
        this.each = null;
    }

    draw() {
        const s = getSprite(this.id, this.radius, this.color, this.phaseNo), t = GameState.time, r = this.radius;
        if (this.buried) { // a moving mound of sand
            c.fillStyle = '#a8712f'; c.beginPath(); c.ellipse(this.x, this.y, r * 1.05, r * 0.6, 0, 0, TAU); c.fill();
            c.fillStyle = '#d9a559'; c.beginPath(); c.ellipse(this.x, this.y - 7 + Math.sin(t / 40) * 3, r * 0.75, r * 0.4, 0, 0, TAU); c.fill();
            return;
        }
        c.save(); c.translate(this.x, this.y - this.lift);
        if (this.phaseNo === 3) { c.globalAlpha = 0.22 + 0.1 * Math.sin(t / 90); c.fillStyle = '#ff3b1f'; c.beginPath(); c.arc(0, 0, r * 1.5, 0, TAU); c.fill(); }
        c.globalAlpha = this.alpha * (this.untouchable && this.lift < 5 ? 0.65 + 0.35 * Math.sin(t / 45) : 1);
        const breathe = Math.sin(t / 260) * 0.035, sq = Math.min(0.35, this.squash * 0.2), k = 0.4 + this.spawnT * 0.6;
        c.rotate((this.rot || 0) + (this.spin ? 0 : Math.sin(t / 340) * 0.06));
        c.scale(this.face * k * (1 + breathe + sq), k * (1 - breathe - sq));
        c.drawImage(this.flash > 0 && Math.floor(t / 40) % 2 ? s.flash : s.img, -s.half, -s.half, s.half * 2, s.half * 2);
        c.restore(); c.globalAlpha = 1;
        const tell = this.tell, near = tell ? (t - tell.from) / tell.ms : 1;
        if (near < 1) {
            const R = r * (2.3 - 1.15 * near), y = this.y - this.lift;
            c.strokeStyle = '#ffffff'; c.globalAlpha = 0.35 + 0.5 * near; c.lineWidth = 11; c.beginPath(); c.arc(this.x, y, R, 0, TAU); c.stroke();
            c.strokeStyle = SIGNAL.danger; c.globalAlpha = 0.6 + 0.4 * near; c.lineWidth = 6; c.stroke();
            c.globalAlpha = 1; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.font = `700 ${Math.round(46 + 14 * near)}px Fredoka, sans-serif`;
            c.lineWidth = 10; c.strokeStyle = '#2a0d1a'; c.strokeText('!', this.x, y - r * 1.55); c.fillStyle = SIGNAL.danger; c.fillText('!', this.x, y - r * 1.55);
        }
    }
    drawShadow() {
        if (this.buried) return;
        const k = 1 - Math.min(0.6, this.lift / 330);
        c.beginPath(); c.ellipse(this.x, this.y + this.radius * 0.9, this.radius * k, this.radius * 0.35 * k, 0, 0, TAU); c.fill();
    }
}

// ─── 1. Melon Monarch — rolls, leaps, spits ─────────────────────────────────
export class MelonMonarch extends Boss {
    constructor(x, y, o) { super('melon_monarch', x, y, { radius: 62, speed: 1.35, ...o }); }
    attacks() { return [['roll', 'leaps', 'spit'], ['roll', 'leaps', 'spit', 'court'], ['roll', 'leaps', 'spit', 'court']][this.phaseNo - 1]; }
    *roll() { // rolls to the wall, bounces, comes back
        const n = 1 + this.phaseNo;
        for (let i = 0; i < n; i++) {
            const a = this.aim();
            this.spin = 0.32 * (Math.cos(a) > 0 ? 1 : -1);
            yield* this.lunge(a, 620, i ? 420 : 800, 13 + this.phaseNo);
            GameState.shake(8, 180); AudioEngine.play('slam', { x: this.x, gain: 0.6 });
            this.ringShot(5 + this.phaseNo * 2, 3.2, rand(0, 1), { color: '#ff6f8a' });
            yield 140;
        }
    }
    *leaps() {
        for (let i = 0; i < this.phaseNo; i++) {
            const p = GameState.player;
            yield* this.leap(p.x + p.vx * 18, p.y + p.vy * 18, 820 - this.phaseNo * 60, 115, { max: 480, speed: 5.4 + this.phaseNo * 0.5, color: '#ff8fa3' });
            yield 420;
        }
    }
    *spit() {
        this.move = 'orbit';
        for (let i = 0; i < 2 + this.phaseNo; i++) {
            const a = this.aim(), n = 5 + this.phaseNo;
            for (let k = 0; k < n; k++) this.shot(a + (k - (n - 1) / 2) * 0.17, 4.6, { color: '#ff6f8a', r: 8 });
            AudioEngine.play('volley', { x: this.x }); this.squash = 1;
            yield 520;
        }
    }
    *court() { this.move = 'still'; this.windup(500); yield 500; this.minions('mini_melon', 2 + this.phaseNo * 2, 13); this.gapRing(20, 3, { color: '#8be28b' }); yield 500; }
}

// ─── 2. Citrus King — acid, juice jet, spirals, a thrown crown ──────────────
export class CitrusKing extends Boss {
    constructor(x, y, o) { super('citrus_king', x, y, { radius: 56, speed: 2, ...o }); }
    attacks() { return [['spiral', 'rain', 'crown'], ['spiral', 'rain', 'crown', 'jet'], ['spiral', 'rain', 'crown', 'jet']][this.phaseNo - 1]; }
    *spiral() {
        this.move = 'still'; this.windup(600); yield 600;
        const arms = 2 + this.phaseNo, dir = random() < 0.5 ? 1 : -1; let a = rand(0, TAU);
        this.spin = 0.05 * dir;
        for (let i = 0; i < 26 + this.phaseNo * 6; i++) {
            for (let k = 0; k < arms; k++) this.shot(a + (k / arms) * TAU, 3.3, { color: k % 2 ? '#ffd23f' : '#ff9f1c' });
            if (i % 3 === 0) AudioEngine.play('enemy_shoot', { x: this.x });
            a += 0.17 * dir; if (this.phaseNo === 3 && i === 20) { a += 0.4; this.spin *= -1; }
            yield 105;
        }
    }
    *rain() {
        this.move = 'orbit';
        for (let i = 0; i < 5 + this.phaseNo * 2; i++) {
            const p = GameState.player, near = i % 2 === 0;
            const x = clamp(p.x + (near ? p.vx * 26 + rand(-40, 40) : rand(-360, 360)), 40, WORLD.w - 40), y = clamp(p.y + (near ? p.vy * 26 + rand(-40, 40) : rand(-260, 260)), 40, WORLD.h - 40);
            warnCircle(x, y, 66, 950, () => {
                if (Math.hypot(p.x - x, p.y - y) < 66 + 8) p.takeDamage(this.damage * 0.9);
                GameState.zones.push({ kind: 'acid', x, y, r: 52, timer: 4200, damage: Math.round(this.damage * 0.5) });
                FX.burst(x, y, '#d8f03c', 12, 6, 5); AudioEngine.play('splat_big', { x, gain: 0.8 });
            }, '#d8f03c');
            yield 260;
        }
        yield 500;
    }
    *jet() { // one or two sweeping beams; run with the sweep or dash through
        this.move = 'still';
        const dir = random() < 0.5 ? 1 : -1, base = this.aim() - dir * 0.85, beams = this.phaseNo === 3 ? 2 : 1;
        this.windup(900);
        for (let i = 0; i < beams; i++) warnLine(this.x, this.y, base + i * Math.PI, 1300, 40, 900, null, { color: '#ffd23f', follow: this });
        yield 900;
        AudioEngine.play('fire', { x: this.x, rate: 1.3 });
        for (let i = 0; i < beams; i++) GameState.beams.push({ owner: this, angle: base + i * Math.PI, spin: dir * 0.0125, length: 1300, width: 40, t: 0, ms: 2500, damage: this.damage * 1.2, color: '#ffc21a' });
        GameState.shake(4, 2400);
        yield 2700;
    }
    *crown() {
        this.move = 'orbit';
        for (let i = 0; i < 1 + this.phaseNo; i++) {
            const a = this.aim();
            this.windup(450); warnLine(this.x, this.y, a, 760, 46, 450, null, { color: '#ffd23f', follow: this });
            yield 450;
            // The crown spins out as a tight cluster that peels apart
            for (let k = 0; k < 5; k++) this.shot(a, 8.2 - k * 0.55, { color: '#ffd23f', r: 11 });
            for (const s of [-1, 1]) for (let k = 1; k <= 1 + this.phaseNo; k++) this.shot(a + s * k * 0.24, 4.6, { color: '#ff9f1c', turn: -s * 0.006 });
            AudioEngine.play('volley', { x: this.x }); yield 480;
        }
    }
}

// ─── 3. Berry Baron — blinks, cages, decoys ─────────────────────────────────
export class BerryBaron extends Boss {
    constructor(x, y, o) { super('berry_baron', x, y, { radius: 50, speed: 2.3, ...o }); this.clones = []; }
    attacks() { return [['blinkRing', 'curtain', 'cage'], ['blinkRing', 'curtain', 'cage', 'decoys'], ['blinkRing', 'curtain', 'cage', 'decoys']][this.phaseNo - 1]; }
    enterPhase(n) { this.clones = []; super.enterPhase(n); }
    *blink(x, y) {
        this.move = 'still'; this.untouchable = true;
        this.each = (dt) => { this.alpha = Math.max(0, this.alpha - dt / 260); };
        AudioEngine.play('dash', { x: this.x, rate: 0.75 }); FX.smoke(this.x, this.y, '#b14fd8', 7, 22);
        yield 300;
        this.x = clamp(x, 80, WORLD.w - 80); this.y = clamp(y, 80, WORLD.h - 80); FX.smoke(this.x, this.y, '#b14fd8', 7, 22);
        this.each = (dt) => { this.alpha = Math.min(1, this.alpha + dt / 260); };
        yield 300;
        this.alpha = 1; this.untouchable = false; this.each = null;
    }
    *blinkRing() {
        for (let i = 0; i < 1 + this.phaseNo; i++) {
            const p = GameState.player, a = rand(0, TAU);
            yield* this.blink(p.x + Math.cos(a) * 270, p.y + Math.sin(a) * 270);
            warnCircle(this.x, this.y, this.radius + 40, 420, null, '#d9a3ff'); this.windup(420); yield 420;
            this.gapRing(18 + this.phaseNo * 3, 4, { color: '#c77dff' }, 0.5);
            if (this.phaseNo > 1) { yield 260; this.ringShot(12, 3, rand(0, 1), { color: '#ff8fd0' }); }
            yield 260;
        }
    }
    *cage() { // berries close in with one opening
        const p = GameState.player, n = 16, gap = rand(0, TAU), cx = p.x, cy = p.y, r = 270, dir = random() < 0.5 ? 1 : -1;
        this.move = 'orbit'; this.windup(700); warnCircle(cx, cy, r, 700, null, '#d9a3ff'); yield 700;
        for (let i = 0; i < n; i++) {
            const a = gap + 0.42 + (i / (n - 1)) * (TAU - 0.84);
            GameState.zones.push({ kind: 'berry', x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, cx, cy, r: 24, angle: a, spin: dir * 0.0045, speed: 0.75 + this.phaseNo * 0.14, timer: 6000, damage: this.damage * 0.8 });
        }
        AudioEngine.play('volley'); yield 1500;
        for (let i = 0; i < this.phaseNo; i++) { this.shot(this.aim(), 5.2, { color: '#ff8fd0', r: 10 }); AudioEngine.play('enemy_shoot', { x: this.x }); yield 520; }
    }
    *curtain() { // walls of frost with a gap to slip through
        const p = GameState.player;
        yield* this.blink(p.x + (random() < 0.5 ? -430 : 430), p.y);
        this.move = 'still';
        for (let w = 0; w < 2 + this.phaseNo; w++) {
            const a = this.aim(), px = -Math.sin(a), py = Math.cos(a), hole = Math.floor(rand(-3, 4));
            this.windup(380); yield 380;
            for (let i = -8; i <= 8; i++) if (Math.abs(i - hole) > 1) spawnEnemyShot(this.x + px * i * 44, this.y + py * i * 44, a, 4.4, this.damage * 0.75, { color: '#9fe4ff', r: 9 });
            AudioEngine.play('volley', { x: this.x }); yield 470;
        }
        yield 500;
    }
    *decoys() { // three barons; only the real one wears a monocle glint
        const p = GameState.player, n = 2 + this.phaseNo, base = rand(0, TAU), me = Math.floor(rand(0, n)), spots = [];
        for (let i = 0; i < n; i++) { const a = base + (i / n) * TAU; spots.push([clamp(p.x + Math.cos(a) * 330, 80, WORLD.w - 80), clamp(p.y + Math.sin(a) * 300, 80, WORLD.h - 80)]); }
        yield* this.blink(...spots[me]);
        this.move = 'still'; this.clones = spots.filter((_, i) => i !== me).map(([x, y]) => ({ x, y }));
        for (let v = 0; v < 2 + this.phaseNo; v++) {
            yield 620;
            for (const q of [this, ...this.clones]) { const a = Math.atan2(p.y - q.y, p.x - q.x); for (const s of [-0.13, 0.13]) spawnEnemyShot(q.x, q.y, a + s, 4.4, this.damage * 0.7, { color: q === this ? '#ff8fd0' : '#9b7bff' }); }
            AudioEngine.play('volley', { x: this.x });
        }
        for (const q of this.clones) FX.smoke(q.x, q.y, '#b14fd8', 7, 22);
        this.clones = [];
    }
    draw() {
        if (this.clones.length) {
            const s = getSprite(this.id, this.radius, this.color, this.phaseNo); c.globalAlpha = 0.62;
            for (const q of this.clones) c.drawImage(s.img, q.x - s.half, q.y - s.half, s.half * 2, s.half * 2);
            c.globalAlpha = 1;
        }
        super.draw();
        if (this.clones.length) { const k = (Math.sin(GameState.time / 120) + 1) * 7 + 3; c.fillStyle = '#fffbe0'; c.beginPath(); c.moveTo(this.x + 19, this.y - k); c.lineTo(this.x + 22, this.y); c.lineTo(this.x + 19, this.y + k); c.lineTo(this.x + 16, this.y); c.fill(); }
    }
}

// ─── 4. Prickle Pear Tyrant — burrows, plants pods, summons wind ────────────
export class PricklePearTyrant extends Boss {
    constructor(x, y, o) { super('prickle_tyrant', x, y, { radius: 60, speed: 1.3, ...o }); GameState.runStats.podHits = 0; }
    attacks() { return [['burrow', 'needles', 'pods'], ['burrow', 'needles', 'pods', 'storm'], ['burrow', 'needles', 'pods', 'storm']][this.phaseNo - 1]; }
    *burrow() {
        this.move = 'still'; this.windup(450); yield 450;
        this.buried = true; this.untouchable = true; FX.smoke(this.x, this.y, '#d9a559', 12, 26); AudioEngine.play('slam', { x: this.x, gain: 0.6, rate: 0.8 });
        for (let i = 0; i < this.phaseNo; i++) {
            const chase = 4.4 + this.phaseNo * 0.35; let t = 0;
            this.each = (dt) => { t += dt; const p = GameState.player, d = Math.hypot(p.x - this.x, p.y - this.y); if (d > 12) { const a = this.aim(), s = Math.min(d, chase * dt / 16.67); this.x += Math.cos(a) * s; this.y += Math.sin(a) * s; } if (random() < 0.4) FX.smoke(this.x, this.y, '#d9a559', 1, 16); };
            yield 1500;
            this.each = null; this.windup(650);
            const x = this.x, y = this.y; warnCircle(x, y, 135, 600, null); yield 600;
            const p = GameState.player; if (Math.hypot(p.x - x, p.y - y) < 135 + 8) p.takeDamage(this.damage * 1.4);
            GameState.shake(13, 300); AudioEngine.play('slam', { x }); FX.smoke(x, y, '#d9a559', 14, 30); FX.burst(x, y, '#d9a559', 18, 10, 7);
            this.ringShot(12 + this.phaseNo * 2, 4, rand(0, 1), { color: '#eaffb0', needle: true });
            if (i < this.phaseNo - 1) yield 250;
        }
        this.buried = false; this.untouchable = false; this.squash = 2;
        yield 700; // your turn
    }
    *needles() { // rings that alternate, so you step between them
        this.move = 'chase';
        const n = 14 + this.phaseNo * 3;
        for (let i = 0; i < 3 + this.phaseNo; i++) { this.squash = 1; this.ringShot(n, 4.3, (i % 2) * (Math.PI / n), { color: '#eaffb0', needle: true }); yield 560; }
    }
    *pods() {
        this.move = 'orbit'; this.windup(500); yield 500;
        const p = GameState.player, n = 3 + this.phaseNo;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + rand(-0.3, 0.3), d = rand(170, 330);
            GameState.zones.push({ kind: 'pod', x: clamp(p.x + Math.cos(a) * d, 60, WORLD.w - 60), y: clamp(p.y + Math.sin(a) * d, 60, WORLD.h - 60), r: 10, maxR: 27, hp: 60 + this.tier * 45, timer: 4600 + i * 220, damage: this.damage * 0.75, hitFlash: 0 });
        }
        AudioEngine.play('volley'); yield 900;
    }
    *storm() { // wind shoves you while needles blow across the view
        this.move = 'still'; const a = random() < 0.5 ? 0 : Math.PI; this.windup(800);
        FX.text(this.x, this.y - 100, 'SANDSTORM', '#ffe1a8', 34, 1400); yield 800;
        GameState.wind = { x: Math.cos(a) * 1.9, y: 0 };
        for (let i = 0; i < 15 + this.phaseNo * 4; i++) {
            const x = a === 0 ? VIEW.x - 10 : VIEW.x + VIEW.w + 10;
            for (let k = 0; k < 2; k++) spawnEnemyShot(clamp(x, 0, WORLD.w), clamp(VIEW.y + rand(0, VIEW.h), 0, WORLD.h), a + rand(-0.12, 0.12), 4.2, this.damage * 0.7, { color: '#ffe1a8', needle: true });
            if (i % 3 === 0) AudioEngine.play('fire', { gain: 0.5, rate: 0.7 });
            for (let k = 0; k < 4; k++) FX.smoke(VIEW.x + rand(0, VIEW.w), VIEW.y + rand(0, VIEW.h), '#e6b974', 1, 34);
            yield 190;
        }
        GameState.wind = { x: 0, y: 0 };
    }
}

// ─── 5. Dragon Fruit Overlord — fire, dives, meteors ────────────────────────
export class DragonFruitOverlord extends Boss {
    constructor(x, y, o) { super('boss', x, y, { radius: 66, speed: 1.7, ...o }); }
    attacks() { return [['breath', 'dives', 'helix'], ['breath', 'dives', 'helix', 'meteors'], ['breath', 'dives', 'helix', 'meteors', 'hatch']][this.phaseNo - 1]; }
    *breath() {
        this.move = 'still';
        const dir = random() < 0.5 ? 1 : -1; let a = this.aim() - dir * 0.75;
        this.windup(800); warnCone(this, a + dir * 0.7, 0.95, 560, 800, null); yield 800;
        AudioEngine.play('fire', { x: this.x }); GameState.shake(4, 1500);
        for (let i = 0; i < 26 + this.phaseNo * 4; i++) {
            for (let k = 0; k < 2; k++) this.shot(a + rand(-0.13, 0.13), rand(5, 7), { color: k ? '#ffb347' : '#ff5400', r: rand(8, 13), life: 1700 });
            if (i % 7 === 0) AudioEngine.play('fire', { x: this.x });
            a += dir * 0.052; yield 55;
        }
    }
    *dives() {
        for (let i = 0; i < 1 + this.phaseNo; i++) {
            const a = this.aim();
            yield* this.lunge(a, 720, i ? 380 : 700, 19);
            for (let k = 0; k < 5; k++) GameState.zones.push({ kind: 'lava', x: this.x - Math.cos(a) * k * 125, y: this.y - Math.sin(a) * k * 125, r: 34, timer: 2600 + k * 100, damage: Math.round(this.damage * 0.6), tick: 0 });
            if (this.phaseNo === 3) this.ringShot(10, 3.4, rand(0, 1), { color: '#ff8fd0' });
            yield 180;
        }
    }
    *helix() {
        this.move = 'chase'; let a = this.aim();
        for (let i = 0; i < 24 + this.phaseNo * 5; i++) {
            for (const s of [-1, 1]) for (let k = 0; k < 2; k++) this.shot(a * s + k * Math.PI, 3.6, { color: s > 0 ? '#ff5d9e' : '#8ddf5a', r: 8, turn: s * 0.004 });
            if (i % 3 === 0) AudioEngine.play('enemy_shoot', { x: this.x });
            a += 0.25; yield 120;
        }
    }
    *meteors() {
        this.move = 'orbit';
        for (let i = 0; i < 9 + this.phaseNo * 3; i++) {
            const p = GameState.player, on = i % 3 === 0;
            const x = clamp(p.x + (on ? p.vx * 28 : rand(-430, 430)), 40, WORLD.w - 40), y = clamp(p.y + (on ? p.vy * 28 : rand(-300, 300)), 40, WORLD.h - 40);
            warnCircle(x, y, 78, 1000, () => { World.impact(x, y, 78, this.damage, '#ff6b35'); if (random() < 0.5) GameState.zones.push({ kind: 'lava', x, y, r: 42, timer: 2600, damage: Math.round(this.damage * 0.6), tick: 0 }); GameState.shake(5, 120); });
            yield 190;
        }
        yield 700;
    }
    *hatch() { this.move = 'still'; this.windup(600); yield 600; this.minions('ember', 5, 14); this.gapRing(26, 3.6, { color: '#ff5d9e' }, 0.45); yield 400; this.gapRing(26, 3.6, { color: '#ffb347' }, 0.45); yield 500; }
}

const CLASSES_BY_ID = { melon_monarch: MelonMonarch, citrus_king: CitrusKing, berry_baron: BerryBaron, prickle_tyrant: PricklePearTyrant, boss: DragonFruitOverlord };
export function createBoss(id, x, y, opts = {}) { return new CLASSES_BY_ID[id](x, y, opts); }
