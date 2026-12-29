/* src/engine.js — the loop: fixed 60 Hz simulation, one render per frame */
import { newSeed } from './rng.js';
import { Cursor } from './cursor.js';
import { remember, between } from './smooth.js';
import { GameState, WORLD, VIEW, c, canvas, centerCamera } from './state.js';
import { CLASSES, WEAPON_TYPES, PICKUPS } from './config.js';
import { Player } from './player.js';
import { World, updateZones, drawZones } from './world.js';
import { FX, SIGNAL, updateTelegraphs, drawTelegraphs, updateBeams, drawBeams } from './fx.js';
import { rebuildGrid, updateProjectiles, drawProjectiles, updateEnemyShots, drawEnemyShots, clearArcs } from './combat.js';
import { updatePickups, drawPickups } from './pickups.js';
import { updateDirector, reapDead, startRun, spawnEnemy } from './director.js';
import { checkAchievements, getAchievementStats } from './achievements.js';
import { Progression } from './progression.js';
import { Settings } from './settings.js';
import { DailyChallengeManager } from './challenges.js';
import { UIManager } from './ui.js';

export const STEP = 1000 / 60;
const MAX_STEPS = 4; // a long stall slows the game down rather than teleporting everything
const TAU = Math.PI * 2;

let lastFrame = 0, acc = 0, hudTimer = 0, achTimer = 0, looping = false;

// ─── Starting a run ─────────────────────────────────────────────────────────
export function initGame({ daily = false, seed = '', seeded: forScore = false, even = false, target = 0, classId = Progression.data.selectedClass, weapon: chosen = Progression.data.selectedWeapon } = {}) {
    const { activeBlessing: blessing, activeCurse: curse } = GameState;
    GameState.reset();
    clearArcs();
    GameState.seed = daily ? `DAILY${DailyChallengeManager.getTodaysChallenge().date}` : seed || newSeed();
    GameState.even = even && !daily; GameState.forScore = (forScore || GameState.even) && !daily; GameState.target = target;
    GameState.activeBlessing = daily ? null : blessing;
    GameState.activeCurse = daily ? null : curse;
    for (const k in GameState.keys) GameState.keys[k] = false;

    const p = GameState.player = new Player(WORLD.w / 2, WORLD.h / 2);
    if (!GameState.even) { Progression.applyPermanentUpgrades(p); Progression.applyPrestigeUpgrades(p); }

    const cls = CLASSES.find((k) => k.id === classId) || CLASSES[0];
    const weapon = cls.requiresWeapon ? cls.weapon : chosen;
    GameState.classId = cls.id;
    p.setWeapon(WEAPON_TYPES[weapon] && (GameState.even || Progression.data.unlockedWeapons.includes(weapon)) ? weapon : 'default');
    GameState.runStats.weaponsUsed.add(p.currentWeapon);
    cls.apply(p);

    if (daily) {
        DailyChallengeManager.applyChallengeMutators(p);
        DailyChallengeManager.recordChallengeStart();
    } else {
        if (curse) { if (curse.apply) curse.apply(p); if (curse.effect === 'halfComboTime') GameState.comboDecayTime /= 2; if (curse.effect === 'pursuit') GameState.mutatorEffects.pursuit = true; }
        if (blessing) { if (blessing.apply) blessing.apply(p); if (blessing.effect === 'doubleMythic') GameState.mutatorEffects.doubleMythic = true; }
    }
    p.hp = p.maxHp;
    p.checkRecipes(true);

    UIManager.startGame();
    startRun();
    for (let i = 0; i < p.startPicks; i++) UIManager.queueModal({ type: 'level' });
    for (let i = 0; i < p.rarePicks; i++) UIManager.queueModal({ type: 'rare' });
    acc = 0; achTimer = 0;
    UIManager.updateHud();
}

/** Exactly one loop ever runs, however many runs are started. */
export function startLoop() {
    if (looping) return;
    looping = true;
    lastFrame = performance.now();
    requestAnimationFrame(frame);
}

function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(250, now - lastFrame);
    lastFrame = now;
    if (!GameState.player || !World.floor) return;
    if (GameState.gameActive && !GameState.paused) {
        if (GameState.introHold > 0) { GameState.introHold -= elapsed; renderSmooth(); return; } // the action waits for the boss's entrance
        let speed = 1;
        if (GameState.slowMotion.timer > 0) {
            const s = GameState.slowMotion;
            speed = s.multiplier + (1 - s.multiplier) * Math.max(0, 1 - s.timer / 140); // eases back up to full speed
            s.timer -= elapsed;
        }
        acc += elapsed * speed;
        let n = 0;
        while (acc >= STEP && n < MAX_STEPS && GameState.gameActive && !GameState.paused) { remember(); step(STEP); acc -= STEP; n++; }
        if (n && GameState.releases.size) { for (const set of GameState.releases.values()) set(false); GameState.releases.clear(); }
        if (n === MAX_STEPS) acc %= STEP;
        hudTimer += elapsed;
        if (hudTimer > 80) { hudTimer = 0; UIManager.updateHud(); }
    } else if (!GameState.gameActive) { FX.update(elapsed); render(); return; }
    renderSmooth();
}
const renderSmooth = () => between(Math.min(1, acc / STEP), render);

// ─── Simulation ─────────────────────────────────────────────────────────────
export function step(dt) {
    const p = GameState.player, m = GameState.mouse;
    GameState.time += dt;
    m.x = VIEW.x + m.sx / VIEW.cssScale; m.y = VIEW.y + m.sy / VIEW.cssScale;
    if (GameState.freezeTimer > 0) GameState.freezeTimer -= dt;
    if (GameState.screenShake.timer > 0 && (GameState.screenShake.timer -= dt) <= 0) GameState.screenShake.intensity = 0;
    if (GameState.banner && (GameState.banner.t += dt) > GameState.banner.ms) GameState.banner = null;
    if (GameState.combo > 0 && !GameState.activeBoss && (GameState.comboTimer += dt) > GameState.comboDecayTime) { if (GameState.combo >= 25) FX.text(p.x, p.y - 58, 'Combo lost', '#c9bcd6', 24, 1000); GameState.combo = 0; GameState.comboTimer = 0; }

    rebuildGrid();
    World.update(dt);
    p.update(dt);
    GameState.gravity.length = 0;
    const list = GameState.enemies;
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.hp <= 0) continue;
        GameState.acting = e; e.update(dt); GameState.acting = null; // so shots and warnings know whose they are
        if (e.untouchable && e.isBoss) continue; // leaping, buried or changing phase
        if (e.hp > 0 && GameState.freezeTimer <= 0 && e.alpha > 0.5 && Math.hypot(p.x - e.x, p.y - e.y) < p.hitRadius + e.radius * 0.88) {
            if (p.hasStaticShell && GameState.time > (e.shellCd || 0)) { e.shellCd = GameState.time + 500; const d = 40 * p.damageMult(); e.takeHit(d, 8, Math.atan2(e.y - p.y, e.x - p.x)); FX.number(e, d, '#7fefff'); FX.sparks(e.x, e.y, '#7fefff', 5); }
            p.takeDamage(e.damage, { contact: !e.isBoss, from: e });
        }
    }
    updateProjectiles(dt);
    updateEnemyShots(dt);
    updateZones(dt, spawnEnemy);
    updateTelegraphs(dt);
    updateBeams(dt);
    updatePickups(dt);
    reapDead();
    FX.update(dt);
    if (GameState.laserBeam && (GameState.laserBeam.life -= 0.16) <= 0) GameState.laserBeam = null;
    if (GameState.gameActive) updateDirector(dt);

    // Camera leads slightly toward the cursor
    const lead = Settings.get('cameraLead') ? 0.13 : 0;
    centerCamera(p.x + (m.x - p.x) * lead, p.y + (m.y - p.y) * lead, 0.12);

    if ((achTimer += dt) > 1500) { achTimer = 0; runAchievementCheck(); }
}

export function runAchievementCheck() {
    if (GameState.forScore) return;
    for (const a of checkAchievements(getAchievementStats(GameState), Progression.data.achievements)) {
        if (!Progression.unlockAchievement(a.id, a.name, a.reward)) continue;
        GameState.runStats.achievementEssence += a.reward; GameState.runStats.achievements.push(a);
        UIManager.showAchievementPopup(a);
    }
}

// ─── Render ─────────────────────────────────────────────────────────────────
export function render(dx = 0, dy = 0) { // dx, dy: how far the player is drawn from where they are
    const p = GameState.player, shake = GameState.screenShake;
    let sx = 0, sy = 0;
    if (shake.intensity > 0 && Settings.get('screenShake') && !GameState.paused) { sx = (Math.random() - 0.5) * shake.intensity; sy = (Math.random() - 0.5) * shake.intensity; }
    const k = VIEW.scale;
    c.setTransform(k, 0, 0, k, (-VIEW.x + sx) * k, (-VIEW.y + sy) * k);

    World.drawFloor();
    FX.drawSplats();
    drawZones();
    drawTelegraphs();
    p.drawUnder();
    drawPickups();
    c.globalAlpha = 0.26; c.fillStyle = '#000';
    for (const e of GameState.enemies) e.drawShadow();
    c.globalAlpha = 1;
    World.drawObstacles();
    Cursor.drawUnder();
    for (const e of GameState.enemies) if (!e.isBoss) e.draw();
    if (GameState.activeBoss) GameState.activeBoss.draw();
    drawBeams();
    drawProjectiles();
    drawLaser(dx, dy);
    FX.drawParticles();
    FX.drawTexts(true); // damage numbers
    // From here up: what keeps you alive, never covered by effects
    if (p.hp > 0) p.draw();
    if (p.hp > 0 && Settings.get('playerGauges')) { p.drawGauges(GameState.time); p.drawTimers(); }
    drawEnemyShots();
    FX.drawPulses();
    FX.drawTexts(false);

    // Screen space
    c.setTransform(k, 0, 0, k, 0, 0);
    drawOverlay(p);
    Cursor.draw();
}

function drawLaser(dx, dy) {
    const b = GameState.laserBeam;
    if (!b) return;
    c.lineCap = 'round';
    for (const [w, a, col] of [[b.w * 2.6, 0.25, b.color], [b.w * 1.3, 0.85, b.color], [b.w * 0.5, 1, '#ffffff']]) {
        c.globalAlpha = a * b.life; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(b.x + dx, b.y + dy); c.lineTo(b.x2, b.y2); c.stroke();
    }
    c.globalAlpha = 1;
}

// Edge tints are painted once per window size and reused
const tints = {};
function tint(name, rgb, inner) {
    const key = `${name}${canvas.width}x${canvas.height}`;
    if (tints[name]?.key !== key) {
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = 144;
        const g = cv.getContext('2d'), grad = g.createRadialGradient(128, 72, 144 * inner, 128, 72, 150);
        grad.addColorStop(0, `rgba(${rgb},0)`); grad.addColorStop(1, `rgba(${rgb},1)`);
        g.fillStyle = grad; g.fillRect(0, 0, 256, 144);
        tints[name] = { key, cv };
    }
    return tints[name].cv;
}
const EDGE = { dash: '95,217,255', puree: '190,100,255', reward: '255,200,50', heal: '90,240,140', frost: '150,225,255' };
function drawOverlay(p) {
    const { w, h } = VIEW;
    c.globalAlpha = 0.34; c.drawImage(tint('vignette', '10,5,20', 0.42), 0, 0, w, h);
    const hurt = p.hp / p.maxHp;
    const danger = Math.max(p.hurtFlash * 0.55, hurt < 0.3 && p.hp > 0 ? 0.32 + 0.14 * Math.sin(GameState.time / 170) : 0);
    if (danger > 0.02) { c.globalAlpha = danger; c.drawImage(tint('danger', '255,20,50', 0.36), 0, 0, w, h); }
    if (GameState.freezeTimer > 0) { c.globalAlpha = Math.min(0.5, GameState.freezeTimer / 1000); c.drawImage(tint('frost', '150,225,255', 0.4), 0, 0, w, h); }
    c.globalAlpha = 1;

    const flash = FX.edge;
    if (flash) { c.globalAlpha = flash.strength * (1 - flash.t / flash.ms); c.drawImage(tint(flash.name, EDGE[flash.name], 0.4), 0, 0, w, h); c.globalAlpha = 1; }

    if (GameState.gameActive) {
        for (const k of GameState.pickups) edgeArrow(k.x, k.y, w, h, PICKUPS[k.kind].color, 0.7);
        for (const e of GameState.enemies) if (e.elite) edgeArrow(e.x, e.y, w, h, e.elite.color, 0.7);
        if (GameState.activeBoss) edgeArrow(GameState.activeBoss.x, GameState.activeBoss.y, w, h, SIGNAL.danger, 1.15);
    }

    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const n = GameState.banner;
    if (n && GameState.gameActive && !GameState.paused) {
        const a = Math.min(1, n.t / 200, (n.ms - n.t) / 400), pop = 1 + Math.max(0, 1 - n.t / 180) * 0.4;
        c.save(); c.globalAlpha = Math.max(0, a); c.translate(w / 2, h * 0.27); c.scale(pop, pop);
        c.font = '700 54px Fredoka, sans-serif'; c.lineWidth = 11; c.strokeStyle = 'rgba(24,12,32,0.9)'; c.strokeText(n.text, 0, 0); c.fillStyle = n.color; c.fillText(n.text, 0, 0);
        if (n.sub) { c.font = '600 24px Fredoka, sans-serif'; c.lineWidth = 7; c.strokeText(n.sub, 0, 46); c.fillStyle = '#fff'; c.fillText(n.sub, 0, 46); }
        c.restore();
    }
}
function edgeArrow(x, y, w, h, color, size) {
    const px = x - VIEW.x, py = y - VIEW.y, m = 60;
    if (px > 0 && px < w && py > 0 && py < h) return;
    const a = Math.atan2(py - h / 2, px - w / 2);
    c.save(); c.translate(Math.max(m, Math.min(w - m, px)), Math.max(m + 40, Math.min(h - m - 60, py))); c.rotate(a);
    const s = size + 0.12 * Math.sin(GameState.time / 110); c.scale(s, s);
    c.beginPath(); c.moveTo(24, 0); c.lineTo(-13, -19); c.lineTo(-5, 0); c.lineTo(-13, 19); c.closePath();
    c.fillStyle = color; c.fill(); c.strokeStyle = '#2a0d1a'; c.lineWidth = 4; c.stroke(); c.restore();
}
