/* src/player.js — the blender */
import { random, seeded } from './rng.js';
import { Cursor } from './cursor.js';
import { WEAPON_TYPES, UPGRADES, RECIPES, PICKUPS } from './config.js';
import { GameState, WORLD, c } from './state.js';
import { Settings } from './settings.js';
import { AudioEngine } from './audio.js';
import { FX, SIGNAL, clamp, pick, shockwave } from './fx.js';
import { World, hurtZone } from './world.js';
import { spawnProjectile, hitEnemy, eachNear, damageArea, clearEnemyShots, arc } from './combat.js';
import { drawBlender } from './sprites.js';
import { iconImage } from './icons.js';
import { UIManager } from './ui.js';

const TAU = Math.PI * 2;
const DASH_MS = 190, DASH_SPEED = 17;
const ULT_MS = 2200, ULT_RADIUS = 330;

// How the player "owns" each recipe ingredient
const OWNS = {
    citrus_burn: (p) => p.hasBurn, chill: (p) => p.hasChill, static_field: (p) => p.hasStaticField, citrus_aura: (p) => p.hasCitrusAura,
    bounce: (p) => p.bounces > 0, homing: (p) => p.hasHoming, vampiric: (p) => p.hasVampiric, critical: (p) => p.critChance > 0,
    ferment: (p) => p.hasFerment, thorns: (p) => p.hasThorns, orbital: (p) => p.orbitalCount > 0,
    chain_reaction: (p) => p.hasChainExplosion, pierce_rare: (p) => p.bonusPierce > 0,
};

export class Player {
    constructor(x, y) {
        Object.assign(this, {
            x, y, vx: 0, vy: 0, kx: 0, ky: 0,
            radius: 20, hitRadius: 13,
            maxHp: 100, hp: 100, regen: 0, regenTimer: 0,
            level: 1, xp: 0, xpToNextLevel: 0, dashFlash: 0, dashDenied: 0,
            upgradeChoices: 3, rerolls: 0, startPicks: 0, rarePicks: 0, pickupRange: 105,
            dmgMult: 1, fireRateMult: 1, speedMult: 1, rangeMult: 1, spreadMult: 1, bulletSpeedMult: 1, bulletSizeMult: 1,
            bonusProjectiles: 0, bonusPierce: 0, bounces: 0, evasion: 0, critChance: 0, knockbackMult: 1, armorMult: 1, xpMult: 1,
            orbitalCount: 0, orbitalAngle: 0,
            hasBurn: false, hasChill: false, hasVampiric: false, hasChainExplosion: false, hasHoming: false, hasFerment: false, hasThorns: false,
            hasCitrusAura: false, hasPulpNova: false, hasStaticShell: false, hasFermentCloud: false, hasStaticField: false,
            fermentKills: 0, fermentRate: 1, novaTimer: 0, auraTimer: 0, siphonBudget: 5,
            bladeDamage: 7, bladeTimer: 0, bladeAngle: 0,
            baseSpeed: 4.4, zoneSlow: 1, onIce: false,
            fireTimer: 0, recoil: 0, sugarTimer: 0,
            invincibilityTimer: 0, hurtFlash: 0,
            dashCooldown: 2600, dashTimer: 0, dashes: 1, maxDashes: 1, dashLeft: 0, isDashing: false, dashAngle: 0, dodged: false,
            ult: 0, ultGain: 1, ultDmgMult: 1,
            upgradeHistory: {}, recipes: new Set(), ghosts: [], tilt: 0,
        });
        this.xpToNextLevel = this.xpFor(1);
        this.setWeapon('default');
    }

    // ── Growth ──────────────────────────────────────────────────────────────
    xpFor(level) { return Math.floor(55 + level * 28 + level * level * 3 + Math.max(0, level - 14) ** 2 * 9); }
    gainXp(amount) {
        this.xp += amount * this.xpMult;
        while (this.xp >= this.xpToNextLevel) {
            this.xp -= this.xpToNextLevel;
            this.level++;
            this.xpToNextLevel = this.xpFor(this.level);
            AudioEngine.play('level_up');
            FX.sparks(this.x, this.y, '#6bf28f', 18, 9);
            UIManager.queueModal({ type: 'level' });
        }
    }
    setWeapon(id) {
        this.currentWeapon = id;
        this.weaponName = WEAPON_TYPES[id].name;
    }
    owns(id) { return OWNS[id] ? !!OWNS[id](this) : false; }
    gainUpgrade(u) {
        u.apply(this);
        const h = (this.upgradeHistory[u.name] ||= { count: 0, rarity: u.rarity, desc: u.desc, icon: u.icon });
        h.count++;
        this.checkRecipes();
    }
    gainUpgradeById(id) {
        const u = UPGRADES.find((k) => k.id === id);
        if (u && (!u.isVisible || u.isVisible(this))) this.gainUpgrade(u);
    }
    gainRandomUpgrade(rarity) {
        const pool = UPGRADES.filter((u) => u.rarity === rarity && !u.weapon && (!u.isVisible || u.isVisible(this)));
        if (!pool.length) return;
        const u = seeded(`gift:${GameState.nth('gift')}`, () => pick(pool));
        this.gainUpgrade(u);
        UIManager.toast({ icon: u.icon, title: rarity + ' found', name: u.name, sub: u.desc });
    }
    checkRecipes(silent = false) {
        for (const r of RECIPES) {
            if (this.recipes.has(r.id) || !r.needs.every((n) => this.owns(n))) continue;
            this.recipes.add(r.id);
            GameState.runStats.recipes++;
            if (silent) continue;
            AudioEngine.play('recipe'); FX.flashEdge('reward', 900, 0.8);
            FX.pulse(this, SIGNAL.reward, { to: 240, ms: 900, width: 15 }); FX.text(this.x, this.y - 104, r.name + '!', SIGNAL.reward, 38, 2000);
            UIManager.toast({ icon: r.icon, title: 'Recipe complete', name: r.name, sub: r.desc, kind: 'recipe' });
        }
    }
    damageMult() {
        let m = this.dmgMult;
        if (this.hasFerment) m += Math.min(0.6, Math.floor(this.fermentKills / 12) * 0.01) * this.fermentRate;
        return Math.max(0.1, m);
    }
    getTotalDmgMult() { return this.damageMult(); }
    shotDamage() { return WEAPON_TYPES[this.currentWeapon].baseDamage * this.damageMult(); }
    shotsPerAttack() {
        const w = WEAPON_TYPES[this.currentWeapon];
        return w.isBeam ? 1 + this.bonusProjectiles * 0.35 : (w.pelletCount || 1) + this.bonusProjectiles;
    }
    fireRate() { return this.fireRateMult * (this.sugarTimer > 0 ? 1.6 : 1); }

    // ── Health ──────────────────────────────────────────────────────────────
    heal(n) {
        if (n <= 0 || this.hp >= this.maxHp) return;
        const got = Math.min(n, this.maxHp - this.hp);
        this.hp += got;
        if (got >= 3) FX.text(this.x, this.y - 34, '+' + Math.round(got) + ' HP', '#7dffa8', 26, 1000);
        if (got >= this.maxHp * 0.08) {
            FX.pulse(this, SIGNAL.heal, { from: 90, to: 24, ms: 480, width: 9 }); // closes in: something gained
            for (let i = 0; i < 4; i++) FX.text(this.x + (i - 1.5) * 19, this.y + 14 - (i % 2) * 14, '+', SIGNAL.heal, 24, 700 + i * 90);
            FX.flashEdge('heal', 420, 0.5);
        }
    }
    /** Lifesteal, limited to 5 HP a second (8 with Blood Punch). */
    siphon(n) {
        const got = Math.min(n, this.siphonBudget);
        this.siphonBudget -= got;
        this.hp = Math.min(this.maxHp, this.hp + got);
    }
    addUlt(n, flat = false) {
        if (GameState.ult) return;
        const before = this.ult;
        this.ult = Math.min(100, this.ult + (flat ? n : n * this.ultGain));
        if (before < 100 && this.ult >= 100) { AudioEngine.play('ult_ready'); FX.text(this.x, this.y - 66, 'PURÉE READY', '#e0b3ff', 32, 1600); FX.pulse(this, SIGNAL.puree, { to: 170, ms: 650, width: 12 }); FX.flashEdge('puree', 650, 0.7); }
    }

    /** @returns true if it actually hurt. contact: touching fruit, which can't be "perfect dodged". */
    takeDamage(amount, { contact = false, from = null, by = null } = {}) {
        if (!GameState.gameActive || this.hp <= 0) return false;
        if (this.isDashing) {
            if (!contact && !this.dodged) this.perfectDodge();
            return false;
        }
        if (this.invincibilityTimer > 0) return false;
        if (!GameState.mutatorEffects.noEvasion && random() < this.evasion) {
            this.invincibilityTimer = 350;
            FX.text(this.x, this.y - 40, 'Slipped!', '#ffffff', 24); FX.pulse(this, '#ffffff', { to: 55, ms: 260, width: 4 });
            return false;
        }
        const dmg = Math.max(1, Math.round(amount * Math.max(0.5, this.armorMult) * (GameState.ult ? 0.4 : 1)));
        this.hp -= dmg;
        this.lastHitBy = by || (from && from.config ? from : null) || (from && from.by) || GameState.acting || 'The arena';
        this.hurtFlash = 1;
        GameState.runStats.damageTaken += dmg;
        this.invincibilityTimer = 750;
        GameState.shake(7, 180);
        AudioEngine.play('hurt');
        FX.text(this.x, this.y - 40, '-' + dmg, '#ff4d66', 34, 900);
        FX.pulse(this, SIGNAL.danger, { to: 80, ms: 300, width: 11 });
        if (from) FX.hitFrom(this, Math.atan2(from.y - this.y, from.x - this.x));
        GameState.slowMo(0.2, 90); // a beat of hit-stop, so it registers
        FX.burst(this.x, this.y, WEAPON_TYPES[this.currentWeapon].color, 9, 6, 4);
        if (this.hasThorns) for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU;
            spawnProjectile({ x: this.x, y: this.y, vx: Math.cos(a) * 11, vy: Math.sin(a) * 11, r: 5, color: '#c7e36a', damage: 20 * this.damageMult(), pierce: 2, basePierce: 2, kb: 3, life: 520, src: 'Spiky Rind' });
        }
        if (this.hp <= 0) { this.hp = 0; UIManager.gameOver(false); }
        return true;
    }
    perfectDodge() {
        this.dodged = true;
        GameState.runStats.perfectDodges++;
        GameState.slowMo(0.3, 420);
        this.dashTimer = Math.max(0, this.dashTimer - this.dashCooldown * 0.5);
        this.addUlt(10);
        AudioEngine.play('perfect_dodge');
        FX.text(this.x, this.y - 62, 'FRESH!', SIGNAL.dash, 42, 1000);
        FX.pulse(this, SIGNAL.dash, { to: 190, ms: 600, width: 14 }); FX.pulse(this, '#ffffff', { to: 120, ms: 420, width: 6 });
        FX.sparks(this.x, this.y, SIGNAL.dash, 20, 13); FX.flashEdge('dash', 520, 0.8);
    }

    // ── Update ──────────────────────────────────────────────────────────────
    update(dt) {
        const keys = GameState.keys;
        if (this.invincibilityTimer > 0) this.invincibilityTimer -= dt;
        if (this.sugarTimer > 0) { this.sugarTimer -= dt; if (random() < 0.25) FX.sparks(this.x, this.y + 10, '#ffd23f', 1, 4); }
        this.hurtFlash *= 0.9; this.recoil *= 0.82;
        this.siphonBudget = Math.min(this.recipes.has('blood_punch') ? 8 : 5, this.siphonBudget + (this.recipes.has('blood_punch') ? 8 : 5) * dt / 1000);
        if (this.regen > 0 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + this.regen * dt / 1000);

        // Dash
        if (this.dashes < this.maxDashes) {
            this.dashTimer -= dt;
            if (this.dashTimer <= 0) { this.dashes++; this.dashTimer = this.dashCooldown; this.dashFlash = 1; AudioEngine.play('dash_ready'); FX.pulse(this, SIGNAL.dash, { from: 62, to: 40, ms: 300, width: 6 }); }
        }
        let dx = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), dy = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
        const len = Math.hypot(dx, dy); if (len) { dx /= len; dy /= len; }
        if (keys.space && !this.isDashing && this.dashes > 0) {
            if (this.dashes === this.maxDashes) this.dashTimer = this.dashCooldown;
            this.dashes--;
            keys.space = false; // one press, one dash
            this.isDashing = true; this.dodged = false; this.dashLeft = DASH_MS;
            // Standing still, dash toward the cursor
            this.dashAngle = len ? Math.atan2(dy, dx) : Math.atan2(GameState.mouse.y - this.y, GameState.mouse.x - this.x);
            AudioEngine.play('dash');
            GameState.runStats.dashCount++;
        }
        // Pressed with nothing left: say so (a press just before it's ready still counts)
        if (keys.space && !this.isDashing && this.dashes === 0 && this.dashTimer > 160) { keys.space = false; this.dashDenied = 1; AudioEngine.play('ui_error', { gain: 0.6, throttle: 300 }); }
        this.dashFlash *= 0.92; this.dashDenied *= 0.92;
        if (this.isDashing) {
            this.dashLeft -= dt;
            this.vx = Math.cos(this.dashAngle) * DASH_SPEED; this.vy = Math.sin(this.dashAngle) * DASH_SPEED;
            this.ghosts.push({ x: this.x, y: this.y, life: 1 });
            if (this.dashLeft <= 0) { this.isDashing = false; this.vx *= 0.35; this.vy *= 0.35; this.invincibilityTimer = Math.max(this.invincibilityTimer, 90); }
        } else {
            const top = this.baseSpeed * this.speedMult * this.zoneSlow * (GameState.ult ? 1.1 : 1);
            const grip = this.onIce ? 0.035 : 0.28;
            this.vx += (dx * top - this.vx) * grip; this.vy += (dy * top - this.vy) * grip;
        }
        this.zoneSlow = 1;
        this.x += this.vx + this.kx + GameState.wind.x * 0.5; this.y += this.vy + this.ky + GameState.wind.y * 0.5;
        this.kx *= 0.88; this.ky *= 0.88;
        const bumper = World.collide(this, this.radius * 0.8);
        if (bumper) {
            const a = Math.atan2(this.y - bumper.y, this.x - bumper.x);
            this.kx = Math.cos(a) * 13; this.ky = Math.sin(a) * 13;
            AudioEngine.play('dash', { rate: 1.3, gain: 0.7, throttle: 150 });
        }
        this.x = clamp(this.x, this.radius, WORLD.w - this.radius); this.y = clamp(this.y, this.radius, WORLD.h - this.radius);
        this.tilt += (clamp(this.vx * 0.035, -0.3, 0.3) - this.tilt) * 0.2;
        for (let i = this.ghosts.length - 1; i >= 0; i--) { this.ghosts[i].life -= 0.09; if (this.ghosts[i].life <= 0) this.ghosts.splice(i, 1); }

        this.updateMelee(dt);
        this.updateAuras(dt);
        this.updateUlt(dt);

        this.fireTimer -= dt;
        if ((GameState.mouse.down || Settings.get('autoFire')) && this.fireTimer <= 0 && !GameState.ult) this.shoot();
    }

    orbitals() {
        const out = [];
        for (let i = 0; i < this.orbitalCount; i++) { const a = this.orbitalAngle + (i / this.orbitalCount) * TAU; out.push({ x: this.x + Math.cos(a) * 68, y: this.y + Math.sin(a) * 68, a }); }
        return out;
    }
    updateMelee(dt) {
        this.bladeAngle += 0.32;
        this.bladeTimer += dt;
        if (this.bladeTimer >= 250) {
            this.bladeTimer -= 250;
            eachNear(this.x, this.y, 44, (e) => { hitEnemy(e, this.bladeDamage * this.damageMult(), { kb: 2.5, angle: Math.atan2(e.y - this.y, e.x - this.x), color: '#dfe6e9', proc: false, quiet: true, src: 'Melee blades' }); });
        }
        if (this.orbitalCount > 0) {
            this.orbitalAngle += 0.055;
            for (const o of this.orbitals()) eachNear(o.x, o.y, 13, (e) => {
                if (GameState.time < (e.orbitCd || 0)) return;
                e.orbitCd = GameState.time + 320;
                hitEnemy(e, 16 * this.damageMult(), { kb: 5, angle: o.a, color: '#ffe14d', proc: false, src: 'Peel Shield' });
            });
        }
    }
    updateAuras(dt) {
        if (this.hasCitrusAura) {
            this.auraTimer += dt;
            const zap = this.recipes.has('lemon_battery') && this.auraTimer >= 1000;
            if (this.auraTimer >= 1000) this.auraTimer = 0;
            eachNear(this.x, this.y, 135, (e) => {
                e.auraSlow = 0.75;
                if (zap) { arc(this.x, this.y, e.x, e.y, '#fff27a'); hitEnemy(e, 20 * this.damageMult(), { color: '#fff27a', proc: false, quiet: true, src: 'Lemon Battery' }); }
            });
        }
        if (this.hasPulpNova && (this.novaTimer += dt) >= 6000) {
            this.novaTimer = 0;
            damageArea(this.x, this.y, 210, 45 * this.damageMult(), 6, { color: '#ffe8a3', proc: true, src: 'Pulp Nova' });
            shockwave(this.x, this.y, { max: 210, speed: 14, harmless: true, color: '#ffd97a', width: 14 });
            AudioEngine.play('explode', { gain: 0.6 });
        }
    }
    onKill() {
        if (this.hasFerment) this.fermentKills++;
        if (this.hasFermentCloud && this.fermentKills % 25 === 0) {
            eachNear(this.x, this.y, 260, (e) => { e.applySlow(0.45, 2500); });
            shockwave(this.x, this.y, { max: 260, speed: 11, harmless: true, color: '#b388ff', width: 12 });
        }
    }

    // ── PURÉE: a vortex that drags fruit in and shreds it ───────────────────
    activateUlt() {
        if (this.ult < 100 || GameState.ult || !GameState.gameActive || GameState.paused) return;
        this.ult = 0;
        GameState.ult = { t: 0, tick: 0 };
        GameState.runStats.pureeCount++;
        GameState.shake(6, 2200);
        AudioEngine.play('ult');
        FX.text(this.x, this.y - 60, 'PURÉE!', '#d9a3ff', 44, 1200);
    }
    updateUlt(dt) {
        const u = GameState.ult;
        if (!u) return;
        u.t += dt; u.tick += dt;
        this.bladeAngle += 0.6;
        eachNear(this.x, this.y, ULT_RADIUS, (e, d) => {
            if (e.isBoss || d < 30) return;
            const pull = 5.2 / Math.sqrt(e.mass), a = Math.atan2(this.y - e.y, this.x - e.x) + 0.7;
            e.x += Math.cos(a) * pull; e.y += Math.sin(a) * pull;
        });
        if (u.tick >= 110) {
            u.tick -= 110;
            damageArea(this.x, this.y, 190, 13 * this.damageMult() * this.ultDmgMult * (1 + GameState.currentWave * 0.06), 0, { color: '#e3b8ff', proc: true, src: 'Purée' });
            clearEnemyShots(this.x, this.y, ULT_RADIUS * 0.8);
        }
        if (u.t >= ULT_MS) {
            GameState.ult = null;
            damageArea(this.x, this.y, 270, 90 * this.damageMult() * this.ultDmgMult * (1 + GameState.currentWave * 0.06), 14, { color: '#ffffff', proc: true, src: 'Purée' });
            shockwave(this.x, this.y, { max: 300, speed: 18, harmless: true, color: '#d9a3ff', width: 24 });
            FX.burst(this.x, this.y, '#c77dff', 26, 11, 7); FX.splat(this.x, this.y, '#9d4edd', 70);
            GameState.shake(14, 300); GameState.slowMo(0.35, 160);
            this.invincibilityTimer = Math.max(this.invincibilityTimer, 400);
            AudioEngine.play('ult_end');
        }
    }

    // ── Shooting ────────────────────────────────────────────────────────────
    shoot() {
        const w = WEAPON_TYPES[this.currentWeapon];
        this.fireTimer = w.fireDelay / this.fireRate();
        const aim = Math.atan2(GameState.mouse.y - this.y, GameState.mouse.x - this.x);
        const dmg = this.shotDamage();
        this.recoil = Math.max(this.recoil, w.recoil || 3);
        Cursor.fired(w.recoil);
        AudioEngine.play(w.sfx);
        if (w.isBeam) return this.fireBeam(w, aim, dmg);

        const count = this.shotsPerAttack();
        const step = (w.spread || (w.returns ? 0.3 : 0.1)) * this.spreadMult;
        for (let i = 0; i < count; i++) {
            const a = aim + (i - (count - 1) / 2) * step + (w.jitter ? (random() - 0.5) * 2 * w.jitter : 0);
            const sp = w.speed * this.bulletSpeedMult * (w.pelletCount ? 0.88 + random() * 0.24 : 1);
            const pierce = 1 + (w.pierce || 0) + this.bonusPierce;
            spawnProjectile({
                x: this.x + Math.cos(a) * 26, y: this.y + Math.sin(a) * 26, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, speed: sp,
                r: w.radius * this.bulletSizeMult, color: w.color, damage: dmg, pierce, basePierce: pierce, kb: w.knockback,
                aoe: w.aoe ? w.aoe * (0.7 + this.bulletSizeMult * 0.3) : 0, bounces: w.returns ? 0 : this.bounces, life: w.life || 3000,
                boomerang: w.returns ? w.maxDistance * this.bulletSpeedMult : 0, travel: 0,
            });
        }
    }
    fireBeam(w, aim, dmg) {
        const ux = Math.cos(aim), uy = Math.sin(aim), half = 7 * this.bulletSizeMult;
        dmg *= this.shotsPerAttack();
        let reach = 1000;
        const things = [];
        for (const o of World.obstacles) {
            const dx = o.x - this.x, dy = o.y - this.y, t = dx * ux + dy * uy;
            if (t > 0 && t < reach && Math.abs(-dx * uy + dy * ux) < o.r + 2) things.push({ t: t - o.r * 0.7, o });
        }
        for (const z of GameState.zones) if (z.hp > 0) { const dx = z.x - this.x, dy = z.y - this.y, t = dx * ux + dy * uy; if (t > 0 && Math.abs(-dx * uy + dy * ux) < z.r + half) things.push({ t, z }); }
        for (const e of GameState.enemies) {
            const dx = e.x - this.x, dy = e.y - this.y, t = dx * ux + dy * uy;
            if (t > -e.radius && t < reach && Math.abs(-dx * uy + dy * ux) < e.radius + half) things.push({ t: Math.max(0, t), e });
        }
        things.sort((a, b) => a.t - b.t);
        let left = 1 + (w.pierce || 0) + this.bonusPierce;
        for (const h of things) {
            if (h.o) { if (h.o.hp !== undefined) World.hurtObstacle(h.o, dmg); reach = h.t; break; }
            if (h.z) hurtZone(h.z, dmg);
            else { hitEnemy(h.e, dmg, { kb: w.knockback, angle: aim }); FX.sparks(h.e.x - ux * h.e.radius * 0.6, h.e.y - uy * h.e.radius * 0.6, w.color, 1, 5); }
            if (--left <= 0) { reach = h.t; break; }
        }
        GameState.laserBeam = { x: this.x + ux * 28, y: this.y + uy * 28, x2: this.x + ux * reach, y2: this.y + uy * reach, life: 1, color: w.color, w: half };
    }

    // ── Draw ────────────────────────────────────────────────────────────────
    drawUnder() {
        const t = GameState.time;
        if (this.hasCitrusAura) { c.globalAlpha = 0.14; c.fillStyle = '#ffe14d'; c.beginPath(); c.arc(this.x, this.y, 135, 0, TAU); c.fill(); c.globalAlpha = 0.5; c.strokeStyle = '#ffe14d'; c.lineWidth = 2; c.setLineDash([14, 12]); c.lineDashOffset = t / 40; c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
        const u = GameState.ult;
        if (u) {
            const grow = Math.min(1, u.t / 250);
            c.save(); c.translate(this.x, this.y);
            c.globalAlpha = 0.24; c.fillStyle = '#7b2cbf'; c.beginPath(); c.arc(0, 0, ULT_RADIUS * grow, 0, TAU); c.fill();
            c.rotate(-u.t / 170); c.lineCap = 'round';
            for (let i = 0; i < 6; i++) {
                c.rotate(TAU / 6); c.globalAlpha = 0.55; c.strokeStyle = i % 2 ? '#d9a3ff' : '#ff8fd0'; c.lineWidth = 13;
                c.beginPath(); for (let k = 0; k <= 12; k++) { const r = 34 + (k / 12) * (ULT_RADIUS - 46) * grow, a = k * 0.16; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke();
            }
            c.restore(); c.globalAlpha = 1;
        }
    }
    /** Dash and Purée around the blender's feet, over any crowd, where you're already looking. */
    drawGauges(t) {
        const arcLine = (r, a, b, col, w, alpha = 1) => { if (b <= a) return; c.globalAlpha = alpha; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(this.x, this.y, r, a, b); c.stroke(); };
        c.lineCap = 'butt';
        const span = 1.9, start = Math.PI / 2 - span / 2, gap = 0.1, n = this.maxDashes, each = (span - gap * (n - 1)) / n;
        const shake = this.dashDenied > 0.1 ? Math.sin(t / 14) * this.dashDenied * 5 : 0;
        for (let i = 0; i < n; i++) { // drawn right to left on the circle, so they fill left to right
            const b = start + span - i * (each + gap), a = b - each, fill = i < this.dashes ? 1 : i === this.dashes ? 1 - Math.max(0, this.dashTimer) / this.dashCooldown : 0;
            const r = 55 + shake, denied = this.dashDenied > 0.1;
            arcLine(r, a - 0.03, b + 0.03, '#1d1226', 11, 0.75);
            arcLine(r, b - each * fill, b, denied ? SIGNAL.danger : fill >= 1 ? (this.dashFlash > 0.25 ? '#ffffff' : SIGNAL.dash) : '#4d87a3', 6 + this.dashFlash * 5);
            if (denied) arcLine(r, a, b, SIGNAL.danger, 6, this.dashDenied);
        }
        if (this.ult >= 100) {
            c.save(); c.translate(this.x, this.y); c.rotate(t / 500); c.setLineDash([22, 14]);
            c.globalAlpha = 0.75 + 0.25 * Math.sin(t / 110); c.strokeStyle = SIGNAL.puree; c.lineWidth = 6; c.beginPath(); c.arc(0, 0, 68, 0, TAU); c.stroke();
            c.restore();
        } else if (this.ult > 0) {
            arcLine(66, start - 0.03, start + span + 0.03, '#1d1226', 8, 0.6);
            arcLine(66, start + span * (1 - this.ult / 100), start + span, SIGNAL.puree, 4);
        }
        c.globalAlpha = 1;
    }
    /** Power-ups that run out: an icon with a ring that drains. */
    drawTimers() {
        const on = [];
        if (this.sugarTimer > 0) on.push([PICKUPS.sugar, this.sugarTimer, 8000]);
        if (GameState.freezeTimer > 0) on.push([PICKUPS.ice, GameState.freezeTimer, 3000]);
        on.forEach(([info, left, total], i) => {
            if (left < 1500 && Math.sin(left / 45) < -0.3) return;
            const x = this.x + (i - (on.length - 1) / 2) * 42, y = this.y + 94;
            c.fillStyle = '#1d1226'; c.beginPath(); c.arc(x, y, 18, 0, TAU); c.fill();
            c.strokeStyle = info.color; c.lineWidth = 4.5; c.lineCap = 'butt'; c.beginPath(); c.arc(x, y, 15.5, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, left / total)); c.stroke();
            const img = iconImage(info.icon, info.color); if (img.complete) c.drawImage(img, x - 9, y - 9, 18, 18);
        });
    }
    draw() {
        const w = WEAPON_TYPES[this.currentWeapon];
        for (const g of this.ghosts) { c.globalAlpha = g.life * 0.35; c.fillStyle = w.color; c.beginPath(); c.ellipse(g.x, g.y, 17, 23, 0, 0, TAU); c.fill(); }
        c.globalAlpha = 0.3; c.fillStyle = '#000'; c.beginPath(); c.ellipse(this.x + 2, this.y + 23, 20, 8, 0, 0, TAU); c.fill(); c.globalAlpha = 1;

        // A pale outline, so you never lose yourself in a crowd
        c.fillStyle = 'rgba(29,18,38,0.45)'; c.beginPath(); c.arc(this.x, this.y, 37, 0, TAU); c.fill(); c.strokeStyle = '#fff6e5'; c.lineWidth = 3; c.stroke();
        c.save(); c.translate(this.x, this.y);
        // Melee reach: spinning blades
        c.save(); c.rotate(this.bladeAngle); c.globalAlpha = 0.55; c.strokeStyle = '#eef3fa'; c.lineWidth = 3; c.lineCap = 'round';
        for (let i = 0; i < 2; i++) { c.beginPath(); c.arc(0, 0, 43, i * Math.PI, i * Math.PI + 0.8); c.stroke(); }
        c.restore();
        if (this.invincibilityTimer > 0 && !this.isDashing && Math.sin(GameState.time / 32) > 0.1) c.globalAlpha = 0.65;
        c.scale(1.12, 1.12);
        drawBlender(c, {
            juice: this.hurtFlash > 0.3 ? '#ff2b45' : w.color, fill: this.hp / this.maxHp,
            aim: Math.atan2(GameState.mouse.y - this.y, GameState.mouse.x - this.x), spin: this.bladeAngle * 1.6,
            recoil: this.recoil, tilt: this.tilt, wobble: GameState.time / 130 + this.vx,
        });
        c.restore(); c.globalAlpha = 1;

        for (const o of this.orbitals()) {
            c.save(); c.translate(o.x, o.y); c.rotate(o.a + Math.PI / 2);
            c.beginPath(); c.arc(0, 14, 24, -2.35, -0.8); c.arc(0, 19, 18, -0.75, -2.4, true); c.closePath();
            c.fillStyle = '#ff9f1c'; c.fill(); c.strokeStyle = '#6b3400'; c.lineWidth = 2.5; c.stroke(); c.restore();
        }
    }
}
export { ULT_RADIUS };
