/* tools/playtest.js — a bot that plays the game without drawing it, for balance checks.
 *
 * In the browser console, with the dev server running:
 *   const { playtest } = await import('/tools/playtest.js');
 *   await playtest({ runs: 5 })            // plays from wave 1
 *   await playtest({ runs: 5, weapon: 'sniper', perm: 'max' })  // everything bought
 * Your save is put back afterwards.
 */
import { GameState, WORLD, VIEW } from '../src/state.js';
import { UIManager } from '../src/ui.js';
import { World } from '../src/world.js';
import { Progression, PERMANENT_UPGRADES } from '../src/progression.js';
import { AudioEngine } from '../src/audio.js';
import { WEAPON_TYPES } from '../src/config.js';
import { initGame, step } from '../src/engine.js';
import { goEndless } from '../src/director.js';

const STEP = 1000 / 60, TAU = Math.PI * 2;
const RANK = { Common: 0, Rare: 1, Legendary: 2, Mythic: 3 };

function threatAt(x, y, t) { // how bad it would be to stand here t steps from now
    let bad = 0;
    for (const e of GameState.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x + (e.vx || 0) * t - x, e.y + (e.vy || 0) * t - y) - e.radius - 13;
        if (d < 190) bad += d < 6 ? 60 : 420 / (d + 14);
    }
    for (const s of GameState.enemyProjectiles) { const d = Math.hypot(s.x + s.vx * t - x, s.y + s.vy * t - y); if (d < 42) bad += 45; else if (d < 80) bad += 6; }
    for (const g of GameState.telegraphs) {
        if (g.kind === 'circle') { if (Math.hypot(g.x - x, g.y - y) < g.radius + 20) bad += 50; }
        else if (g.kind === 'line') { const dx = x - g.x, dy = y - g.y, along = dx * Math.cos(g.angle) + dy * Math.sin(g.angle), off = Math.abs(-dx * Math.sin(g.angle) + dy * Math.cos(g.angle)); if (along > -20 && along < g.length && off < g.width / 2 + 24) bad += 50; }
        else { const da = Math.abs(((Math.atan2(y - g.y, x - g.x) - g.angle + Math.PI * 3) % TAU) - Math.PI); if (Math.hypot(x - g.x, y - g.y) < g.length + 20 && da < g.spread) bad += 40; }
    }
    for (const z of GameState.zones) if (Math.hypot(z.x - x, z.y - y) < z.r + 22) bad += 18;
    for (const h of World.hazards) if ((h.kind === 'lava' || h.kind === 'burner' || h.kind === 'quicksand') && Math.hypot(h.x - x, h.y - y) < h.r + 12) bad += 20;
    for (const o of World.obstacles) if (Math.hypot(o.x - x, o.y - y) < o.r + 18) bad += 12;
    const m = Math.min(x, y, WORLD.w - x, WORLD.h - y);
    if (m < 150) bad += (150 - m) / 6;
    return bad;
}
function act() {
    const p = GameState.player, k = GameState.keys;
    let best = null, dir = 0;
    const orb = GameState.pickups[0] || GameState.expOrbs.reduce((b, o) => (!b || Math.hypot(o.x - p.x, o.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? o : b), null);
    for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * TAU, r = i === 8 ? 0 : 1;
        let s = 0;
        for (const t of [10, 24]) s += threatAt(p.x + Math.cos(a) * r * t * 4.2, p.y + Math.sin(a) * r * t * 4.2, t);
        if (orb && r) s -= 5 * Math.cos(a - Math.atan2(orb.y - p.y, orb.x - p.x));
        s += Math.random() * 6; // nobody plays perfectly
        if (best === null || s < best) { best = s; dir = i; }
    }
    const a = (dir / 8) * TAU, x = dir === 8 ? 0 : Math.cos(a), y = dir === 8 ? 0 : Math.sin(a);
    k.d = x > 0.3; k.a = x < -0.3; k.s = y > 0.3; k.w = y < -0.3;
    k.space = threatAt(p.x, p.y, 5) > 60 && Math.random() < 0.5;
    if (p.ult >= 100 && (GameState.activeBoss || GameState.enemies.length > 12)) p.activateUlt();
}
function aim() {
    const p = GameState.player, m = GameState.mouse;
    let t = null, bd = 1e9;
    for (const e of GameState.enemies) { if (e.untouchable) continue; const d = Math.hypot(e.x - p.x, e.y - p.y) * (e.isBoss ? 0.6 : 1); if (d < bd) { bd = d; t = e; } }
    if (!t) { m.down = false; return; }
    const lead = Math.min(40, bd / 12);
    m.down = bd < 700;
    // step() works out the world position from the cursor's place on the page
    m.sx = (t.x + (t.vx || 0) * lead + (Math.random() - 0.5) * 34 - VIEW.x) * VIEW.cssScale;
    m.sy = (t.y + (t.vy || 0) * lead + (Math.random() - 0.5) * 34 - VIEW.y) * VIEW.cssScale;
}

/** One career run: pays out, then buys the cheapest upgrades it can, like a player would. */
function bank() {
    const p = GameState.player, s = GameState.runStats, d = Progression.data;
    const { essence } = Progression.endRun(GameState.score, p.level, s.kills, s.bossKills, GameState.maxCombo, GameState.time / 1000, { wave: GameState.currentWave, classId: 'juicer', eliteKills: s.eliteKills, victory: s.victory });
    for (;;) {
        const next = PERMANENT_UPGRADES.filter((u) => Progression.getUpgradeCost(u.id) <= d.essence).sort((a, b) => Progression.getUpgradeCost(a.id) - Progression.getUpgradeCost(b.id)).find((u) => Progression.purchaseUpgrade(u.id));
        if (!next) break;
    }
    const total = PERMANENT_UPGRADES.reduce((n, u) => n + (u.cost * u.maxLevel * (u.maxLevel + 1)) / 2, 0), left = PERMANENT_UPGRADES.reduce((n, u) => { const l = d.permanentUpgrades[u.id] || 0; return n + (u.cost * (u.maxLevel * (u.maxLevel + 1) - l * (l + 1))) / 2; }, 0);
    return `w${GameState.currentWave}${s.victory ? ' WIN' : ''} ${Math.round(GameState.time / 1000)}s run+${essence} ach+${s.achievementEssence} upgrades ${Math.round((1 - left / total) * 100)}%`;
}

export async function playtest({ runs = 3, weapon = 'default', perm = 0, maxMinutes = 30, god = false, untilWave = 99, endless = false, budgetMs = 20000, seed = '', even = false, career = false } = {}) {
    const save = Object.entries(localStorage), data = JSON.stringify(Progression.data), real = {};
    for (const k of ['queueModal', 'gameOver', 'toast', 'bossIntro', 'wipe', 'updateHud', 'startGame', 'showAchievementPopup']) real[k] = UIManager[k];
    const realPlay = AudioEngine.play, realSave = Progression.save, out = [];
    AudioEngine.play = () => {}; Progression.save = () => {};
    let ended = false;
    const picks = [];
    Object.assign(UIManager, { toast() {}, bossIntro() {}, wipe() {}, updateHud() {}, startGame() {}, showAchievementPopup() {}, gameOver() { ended = true; GameState.gameActive = false; }, queueModal(m) { picks.push(m); } });
    const t0 = performance.now();
    try {
        for (let r = 0; r < runs && performance.now() - t0 < budgetMs; r++) {
            if (career) { if (r === 0) Progression.reset(); } else {
            Progression.data.unlockedWeapons = Object.keys(WEAPON_TYPES); Progression.data.selectedWeapon = weapon; Progression.data.selectedClass = 'juicer';
            Progression.data.permanentUpgrades = Object.fromEntries(PERMANENT_UPGRADES.map((u) => [u.id, perm === 'max' ? u.maxLevel : Math.min(perm, u.maxLevel)]));
            }
            GameState.activeBlessing = GameState.activeCurse = null;
            ended = false; picks.length = 0;
            initGame({ seed, even });
            const log = [], p = GameState.player;
            let n = 0, wave = 0, worst = 0, from = 0, hits = 0, boss = null, last = performance.now();
            while (!ended && n < maxMinutes * 3600 && GameState.currentWave < untilWave) {
                GameState.paused = true; // keeps the page's own loop from stepping too
                if (n % 7 === 0) act();
                if (n % 4 === 0) aim();
                const hop = GameState.shockwaves.some((w) => !w.harmless && !w.hit && Math.abs(Math.hypot(p.x - w.x, p.y - w.y) - w.r) < 50 && w.r < Math.hypot(p.x - w.x, p.y - w.y));
                if (hop && Math.random() < 0.18) GameState.keys.space = true; // sees most rings coming, not all
                const s = performance.now(); step(STEP); worst = Math.max(worst, performance.now() - s);
                n++;
                if (god) p.hp = p.maxHp;
                while (picks.length) {
                    const k = picks.shift();
                    if (k.type === 'victory' && endless) { log.push('WIN'); goEndless(); continue; }
                    if (k.type === 'victory') { ended = true; log.push('WIN'); break; }
                    if (k.type === 'event') continue;
                    UIManager.open = k; UIManager.rollCards();
                    const u = [...UIManager.choices].filter((q) => !q.weapon).sort((q, w) => RANK[w.rarity] - RANK[q.rarity] + (Math.random() - 0.5))[0] || UIManager.choices[0];
                    if (u) p.gainUpgrade(u);
                    UIManager.open = null;
                }
                if (GameState.currentWave !== wave) { wave = GameState.currentWave; log.push(`w${wave}@${Math.round(GameState.time / 1000)}s L${p.level} hp${Math.round((p.hp / p.maxHp) * 100)}% hurt${Math.round(GameState.runStats.damageTaken)}`); }
                if (GameState.activeBoss && !boss) { boss = GameState.activeBoss; from = GameState.time; hits = GameState.runStats.damageTaken; }
                if (!GameState.activeBoss && boss) { log.push(`${boss.id} ${Math.round((GameState.time - from) / 1000)}s took${Math.round(GameState.runStats.damageTaken - hits)}`); boss = null; }
                if (performance.now() - last > 60) { await new Promise((q) => { const c = new MessageChannel(); c.port1.onmessage = q; c.port2.postMessage(0); }); last = performance.now(); if (last - t0 > budgetMs) { log.push('out of time'); break; } }
            }
            if (boss) log.push(`BOSS ${boss.id} at ${Math.round((boss.hp / boss.maxHp) * 100)}%`);
            if (career) out.push(bank()); else out.push(`#${r + 1} wave ${GameState.currentWave} L${p.level} ${Math.round(GameState.time / 1000)}s kills ${GameState.runStats.kills} dodges ${GameState.runStats.perfectDodges} recipes ${p.recipes.size} worstStep ${worst.toFixed(1)}ms | ${log.join(' · ')}`);
        }
    } finally {
        Object.assign(UIManager, real); AudioEngine.play = realPlay; Progression.save = realSave;
        Progression.data = JSON.parse(data);
        localStorage.clear(); for (const [k, v] of save) localStorage.setItem(k, v);
        GameState.gameActive = false; GameState.paused = false; UIManager.showMainMenu();
    }
    return out.join('\n');
}
