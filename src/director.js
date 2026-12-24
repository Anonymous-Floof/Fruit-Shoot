/* src/director.js — run flow: waves, spawns, bosses, travel, the Juicing Hour */
import { random, seeded, shuffled } from './rng.js';
import { STAGES, WAVES_PER_STAGE, ENEMY_BY_ID, ENEMY_TYPES } from './config.js';
import { GameState, WORLD, VIEW, inView, centerCamera } from './state.js';
import { World } from './world.js';
import { Enemy } from './enemies.js';
import { createBoss } from './bosses.js';
import { FX, SIGNAL, rand, pick, clamp, explosionFx } from './fx.js';
import { AudioEngine } from './audio.js';
import { Music } from './music.js';
import { Progression } from './progression.js';
import { dropOrb, dropPickup } from './pickups.js';
import { clearEnemyShots, spawnEnemyShot, spawnProjectile, damageArea } from './combat.js';
import { UIManager } from './ui.js';

const TAU = Math.PI * 2;
export const FINAL_WAVE = STAGES.length * WAVES_PER_STAGE;
let spawnTimer = 0, squadTimer = 0;

export function banner(text, sub = '', color = '#ffd23f', ms = 2600) { GameState.banner = { text, sub, color, t: 0, ms }; }

// ─── Waves ──────────────────────────────────────────────────────────────────
const quota = (w) => Math.round((24 + w * 6.5) * (GameState.mutatorEffects.swarm ? 1.6 : 1));
const maxAlive = (w) => Math.round(Math.min(64, 15 + w * 3.6) * (GameState.mutatorEffects.swarm ? 1.5 : 1));

const waveHeal = () => (GameState.endless ? 0.05 : 0.1);

export function startRun() {
    spawnTimer = 0; squadTimer = 9000;
    enterStage(0);
}
function enterStage(index) {
    GameState.stageIndex = index;
    const p = GameState.player;
    p.x = WORLD.w / 2; p.y = WORLD.h / 2; p.vx = p.vy = 0;
    Object.assign(GameState, { projectiles: [], enemyProjectiles: [], enemies: [], zones: [], telegraphs: [], shockwaves: [], beams: [], pickups: [], expOrbs: [], wind: { x: 0, y: 0 } });
    FX.reset();
    World.build(index);
    centerCamera(p.x, p.y);
    Music.play(World.stage.id); Music.setIntense(false);
    beginWave();
    const loop = Math.floor(index / STAGES.length);
    banner(World.stage.name + (loop ? ` ${'★'.repeat(Math.min(5, loop))}` : ''), World.stage.sub, World.stage.rim === '#6b4226' ? '#9ff08b' : '#ffe9b0', 3600);
}
function beginWave() {
    GameState.phase = 'wave'; GameState.waveKills = 0; GameState.waveQuota = quota(GameState.currentWave);
}
function finishWave() {
    GameState.currentWave++;
    const p = GameState.player;
    if (!GameState.mutatorEffects.noHeal) p.heal(p.maxHp * waveHeal());
    World.addCrates(3);
    if (GameState.currentWave % WAVES_PER_STAGE === 0) {
        GameState.phase = 'bossIntro'; GameState.phaseTimer = 2600;
        banner('Something big is coming…', 'Clear some space', '#ff8fa3', 2500);
        AudioEngine.play('wave');
        return;
    }
    AudioEngine.play('wave'); FX.pulse(p, SIGNAL.reward, { to: 260, ms: 800, width: 14 });
    banner(`Wave ${GameState.currentWave} cleared`, GameState.mutatorEffects.noHeal ? '' : `+${Math.round(waveHeal() * 100)}% HP`, '#7dffa8');
    beginWave();
    if (GameState.currentWave % WAVES_PER_STAGE === 2) UIManager.queueModal({ type: 'event' });
}

function poolFor() {
    const s = STAGES[GameState.stageIndex % STAGES.length];
    const inStage = GameState.currentWave % WAVES_PER_STAGE;
    const list = s.pools.slice(0, inStage + 1).flat();
    if (GameState.endless) for (const e of ENEMY_TYPES) if (!list.some(([id]) => id === e.id)) list.push([e.id, 5]);
    return list;
}
function choose(list) {
    let roll = random() * list.reduce((s, [, w]) => s + w, 0);
    for (const [id, w] of list) { if (roll < w) return id; roll -= w; }
    return list[0][0];
}
/** A point inside the arena but out of sight. */
function spawnPoint() {
    const p = GameState.player, d = Math.hypot(VIEW.w, VIEW.h) / 2 + 40;
    let best = null;
    for (let i = 0; i < 14; i++) {
        const a = random() * TAU, x = clamp(p.x + Math.cos(a) * d, 25, WORLD.w - 25), y = clamp(p.y + Math.sin(a) * d, 25, WORLD.h - 25);
        const far = Math.hypot(x - p.x, y - p.y);
        if (!inView(x, y, 30)) return [x, y];
        if (!best || far > best[2]) best = [x, y, far];
    }
    return best;
}
export function spawnEnemy(id, x, y, elite = false) {
    if (GameState.enemies.length >= 95) return null;
    const e = new Enemy(clamp(x, 15, WORLD.w - 15), clamp(y, 15, WORLD.h - 15), ENEMY_BY_ID[id]);
    if (elite) { e.makeElite(); FX.pulse(e, e.elite.color, { to: 130, ms: 700, width: 10 }); FX.text(e.x, e.y - 50, e.elite.name, e.elite.color, 28, 1500); AudioEngine.play('elite', { x }); }
    if (!GameState.forScore) Progression.trackEncounter(id);
    GameState.enemies.push(e);
    return e;
}
function spawnSquad() { // a formation, so waves aren't just a trickle
    const p = GameState.player, w = GameState.currentWave, n = Math.min(12, 6 + Math.floor(w * 0.6)), kind = pick(['ring', 'line', 'pack']);
    const small = ['swarmer', 'fast', 'carambola', 'basic', 'kamikaze'].filter((id) => poolFor().some(([k]) => k === id));
    const id = small.length ? pick(small) : 'swarmer';
    if (kind === 'ring') for (let i = 0; i < n; i++) { const a = (i / n) * TAU; spawnEnemy(id, p.x + Math.cos(a) * 560, p.y + Math.sin(a) * 560); }
    else {
        const [x, y] = spawnPoint(), a = Math.atan2(p.y - y, p.x - x);
        for (let i = 0; i < n; i++) {
            if (kind === 'line') { const k = (i - (n - 1) / 2) * 46; spawnEnemy(id, x - Math.sin(a) * k, y + Math.cos(a) * k); }
            else spawnEnemy(id, x + rand(-70, 70), y + rand(-70, 70));
        }
    }
}
function updateSpawns(dt, rate = 1, cap = maxAlive(GameState.currentWave)) {
    const w = GameState.currentWave;
    spawnTimer += dt * rate * (GameState.mutatorEffects.swarm ? 1.6 : 1);
    const every = Math.max(260, 900 - w * 50);
    // Never leave the arena empty: catch up fast when few are left
    const interval = GameState.enemies.length < cap * 0.3 ? every * 0.4 : every;
    if (spawnTimer >= interval && GameState.enemies.length < cap) {
        spawnTimer = 0;
        seeded(`spawn:${w}:${GameState.nth('spawn' + w)}`, () => {
            const id = choose(poolFor()), elite = w >= 1 && random() < Math.min(0.3, 0.03 + w * 0.008);
            const group = id === 'swarmer' ? 3 : 1 + (random() < w * 0.03 ? 1 : 0);
            const [x, y] = spawnPoint();
            for (let i = 0; i < group; i++) spawnEnemy(id, x + rand(-30, 30) * i, y + rand(-30, 30) * i, elite && i === 0);
        });
    }
    squadTimer -= dt;
    if (squadTimer <= 0) seeded(`squad:${GameState.nth('squad')}`, () => { squadTimer = rand(13000, 19000); if (GameState.enemies.length < cap * 0.8) spawnSquad(); });
}

// ─── Bosses ─────────────────────────────────────────────────────────────────
export function spawnBoss(id, opts) {
    const p = GameState.player;
    const y = p.y > WORLD.h / 2 ? p.y - 380 : p.y + 380;
    const b = createBoss(id, clamp(p.x, 200, WORLD.w - 200), clamp(y, 150, WORLD.h - 150), opts);
    GameState.enemies.push(b); GameState.activeBoss = b;
    GameState.shake(12, 700);
    AudioEngine.play('boss_spawn'); Music.setIntense(true);
    if (!opts || !opts.hpMult) UIManager.bossIntro(b);
    if (!GameState.forScore) Progression.trackEncounter(id);
    return b;
}
function bossDied(b) {
    GameState.activeBoss = null;
    GameState.runStats.bossKills++;
    if (b.id === 'prickle_tyrant' && GameState.runStats.podHits === 0) GameState.runStats.defeatedPrickleClean = true;
    clearEnemyShots();
    Object.assign(GameState, { zones: GameState.zones.filter((z) => z.kind === 'goo'), telegraphs: [], shockwaves: [], beams: [], wind: { x: 0, y: 0 } });
    AudioEngine.play('boss_death');
    GameState.shake(18, 700); GameState.slowMo(0.2, 800);
    for (let i = 0; i < 5; i++) explosionFx(b.x + rand(-60, 60), b.y + rand(-60, 60), 90 + i * 20, i % 2 ? b.color : '#fff3b0');
    FX.splat(b.x, b.y, b.color, 130);
    const p = GameState.player, juicing = GameState.juicingHour.active;
    const vit = juicing ? 120 : Math.round(p.xpToNextLevel * 1.1);
    for (let i = 0; i < 14; i++) dropOrb(b.x + rand(-60, 60), b.y + rand(-60, 60), vit / 14 / Math.max(0.2, p.xpMult));
    dropPickup(b.x, b.y, 'smoothie');
    for (const e of GameState.enemies) if (!e.isBoss) e.hp = Math.min(e.hp, 0); // its court falls with it
    if (juicing) { GameState.juicingHour.bossTimer = 2200; return; }
    Music.setIntense(false);
    p.invincibilityTimer = Math.max(p.invincibilityTimer, 2500);
    GameState.phase = 'travel'; GameState.phaseTimer = 5200; GameState.travelled = false;
    banner(b.bossName + ' juiced!', 'Collect your reward', '#ffd23f', 3000);
    GameState.expOrbs.forEach((o) => { o.pull = 3; });
}

function updateTravel(dt) {
    const before = GameState.phaseTimer;
    GameState.phaseTimer -= dt;
    if (before > 2600 && GameState.phaseTimer <= 2600) UIManager.queueModal({ type: 'boss' });
    if (before > 1100 && GameState.phaseTimer <= 1100) { AudioEngine.play('stage'); UIManager.wipe(); }
    if (GameState.phaseTimer > 500) return;
    if (GameState.currentWave === FINAL_WAVE && !GameState.endless) return beginJuicingHour();
    GameState.player.heal(GameState.mutatorEffects.noHeal ? 0 : GameState.player.maxHp * 0.3);
    enterStage(GameState.stageIndex + 1);
}

// ─── The Juicing Hour: 90 seconds against every boss ────────────────────────
function beginJuicingHour() {
    const p = GameState.player;
    if (!GameState.mutatorEffects.noHeal) p.heal(p.maxHp * 0.5);
    GameState.phase = 'juicing';
    const queue = seeded('juicing', () => shuffled(STAGES.map((s) => s.boss)));
    GameState.juicingHour = { active: true, timer: 90000, bossTimer: 2600, queue };
    AudioEngine.play('juicing_hour'); Music.setIntense(true);
    World.addCrates(5);
    banner('THE JUICING HOUR', 'Survive 90 seconds', '#ff9f1c', 3600);
}
function updateJuicing(dt) {
    const j = GameState.juicingHour;
    j.timer -= dt;
    updateSpawns(dt, 1.2, 32);
    if (!GameState.activeBoss) {
        j.bossTimer -= dt;
        if (j.bossTimer <= 0) {
            const id = j.queue.shift(); j.queue.push(id);
            spawnBoss(id, { hpMult: 0.4 });
        }
    }
    if (j.timer <= 0) win();
}
function win() {
    GameState.runStats.victory = true;
    GameState.juicingHour.active = false;
    clearEnemyShots();
    for (const e of GameState.enemies) { FX.burst(e.x, e.y, e.color, 8, 6); }
    Object.assign(GameState, { enemies: [], activeBoss: null, zones: [], telegraphs: [], beams: [], shockwaves: [], wind: { x: 0, y: 0 } });
    AudioEngine.play('victory'); Music.setIntense(false);
    UIManager.queueModal({ type: 'victory' });
}
/** Chosen from the victory screen. */
export function goEndless() {
    GameState.endless = true;
    GameState.player.heal(1e9);
    enterStage(GameState.stageIndex + 1);
}

// ─── Kills ──────────────────────────────────────────────────────────────────
function onKill(e) {
    const p = GameState.player, stats = GameState.runStats;
    if (e.isBoss) { GameState.score += 5000 * (1 + e.tier); stats.kills++; if (!GameState.forScore) Progression.trackKill(e.id); bossDied(e); return; }

    const big = e.radius >= 24;
    AudioEngine.play(big ? 'splat_big' : 'splat_small', { x: e.x, rate: clamp(20 / e.radius, 0.7, 1.35) });
    FX.burst(e.x, e.y, e.color, big ? 14 : 8, big ? 7 : 5, big ? 6 : 4.5);
    FX.splat(e.x, e.y, e.color, e.radius * 1.15);

    stats.kills++;
    if (!e.bonus) GameState.waveKills++; // grapes from a burst fruit don't count toward the wave
    if (!GameState.forScore) Progression.trackKill(e.id);
    p.onKill();
    p.addUlt(e.elite ? 7 : 1.5);
    GameState.score += e.xpValue * 10;

    GameState.combo++; GameState.comboTimer = 0;
    GameState.maxCombo = Math.max(GameState.maxCombo, GameState.combo);
    if (GameState.combo === 75) stats.highCombos++;
    if ([25, 50, 100].includes(GameState.combo) || (GameState.combo > 100 && GameState.combo % 100 === 0)) { AudioEngine.play('combo'); FX.text(p.x, p.y - 58, `${GameState.combo} COMBO!`, '#ffd23f', 40, 1300); FX.pulse(p, SIGNAL.reward, { to: 140, ms: 550, width: 9 }); FX.flashEdge('reward', 450, 0.55); }

    const xp = e.xpValue * (1 + Math.min(0.5, Math.floor(GameState.combo / 10) * 0.05));
    const orbs = e.elite ? 4 : 1;
    for (let i = 0; i < orbs; i++) dropOrb(e.x + (i ? rand(-24, 24) : 0), e.y + (i ? rand(-24, 24) : 0), xp / orbs);

    if (e.elite) {
        stats.eliteKills++;
        seeded(`elite:${GameState.nth('elite')}`, () => { if (random() < 0.35 || e.elite.id === 'juicy') dropPickup(e.x, e.y); });
        if (e.elite.id === 'volatile') { GameState.telegraphs.push({ kind: 'circle', x: e.x, y: e.y, radius: 110, by: e, t: 0, ms: 700, color: SIGNAL.danger, done: () => { explosionFx(e.x, e.y, 110, '#ff5400'); if (Math.hypot(p.x - e.x, p.y - e.y) < 118) p.takeDamage(e.damage * 1.5); damageArea(e.x, e.y, 110, 60 + GameState.currentWave * 15, 6); } }); }
    }
    if (e.fuseBlown) { explosionFx(e.x, e.y, 95, '#ffb347'); if (Math.hypot(p.x - e.x, p.y - e.y) < 95 + 8) p.takeDamage(e.damage * 1.6); }
    if (e.burnTimer > 0 && p.recipes.has('moonshine')) { damageArea(e.x, e.y, 75, 22 * p.damageMult(), 3, { quiet: true, color: '#ff9f43', src: 'Moonshine' }); FX.sparks(e.x, e.y, '#ff7b00', 10, 9); }
    if (p.hasChainExplosion && random() < 0.2) {
        explosionFx(e.x, e.y, 100, '#ff6b6b'); GameState.shake(4, 110);
        damageArea(e.x, e.y, 100, 38 * p.damageMult(), 5, { color: '#ff9a9a', src: 'Chain Reaction' });
        if (p.recipes.has('shrapnel_salad')) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; spawnProjectile({ x: e.x, y: e.y, vx: Math.cos(a) * 11, vy: Math.sin(a) * 11, r: 5, color: '#ffd6a5', damage: 18 * p.damageMult(), pierce: 2, basePierce: 2, life: 700, src: 'Chain Reaction' }); }
    }
    if (e.onDeath === 'split') for (let i = 0; i < 3; i++) burstGrape(e, 18);
    if (e.onDeath === 'multiSplit') for (let i = 0; i < 5; i++) burstGrape(e, 26);
    if (e.onDeath === 'seedDrop') { const o = rand(0, TAU); for (let i = 0; i < 5; i++) spawnEnemyShot(e.x, e.y, o + (i / 5) * TAU, 2.7, e.damage, { color: '#ffe08a', r: 6, life: 2600 }); }
    if (e.onDeath === 'nest' && GameState.zones.filter((z) => z.kind === 'nest').length < 5) GameState.zones.push({ kind: 'nest', x: e.x, y: e.y, r: 24, hp: 50 + GameState.currentWave * 15, timer: 9000, spawnTimer: 900, hitFlash: 0 });
}

function burstGrape(e, r) {
    const g = spawnEnemy('swarmer', e.x + rand(-r, r), e.y + rand(-r, r));
    if (g) g.bonus = true;
}

export function reapDead() {
    const list = GameState.enemies;
    for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        if (!e || e.hp > 0) continue;
        list.splice(i, 1);
        GameState.acting = e; onKill(e); GameState.acting = null;
        if (list !== GameState.enemies) return; // the arena changed under us
    }
}

export function updateDirector(dt) {
    switch (GameState.phase) {
        case 'wave':
            updateSpawns(dt);
            if (GameState.waveKills >= GameState.waveQuota) finishWave();
            break;
        case 'bossIntro':
            GameState.phaseTimer -= dt;
            if (GameState.phaseTimer <= 0) { GameState.phase = 'boss'; spawnBoss(STAGES[GameState.stageIndex % STAGES.length].boss); }
            break;
        case 'boss': if (!GameState.activeBoss) break; if (GameState.enemies.length < 5) updateSpawns(dt, 0.22, 5); break;
        case 'travel': updateTravel(dt); break;
        case 'juicing': updateJuicing(dt); break;
    }
}
