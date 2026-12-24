/* src/state.js — canvas, view/camera and shared run state */

export const canvas = document.getElementById('canvas');
export const c = canvas.getContext('2d', { alpha: false });

// The arena is a fixed-size world seen through a camera, so every screen size
// plays the same game. VIEW is the visible part, in world units.
export const WORLD = { w: 2400, h: 1600 };
export const VIEW = { x: 0, y: 0, w: 1600, h: 900, scale: 1, cssScale: 1 };

const VIEW_HEIGHT = 900;
const VIEW_MAX_WIDTH = 1750;

export function resizeView() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    VIEW.cssScale = Math.max(h / VIEW_HEIGHT, w / VIEW_MAX_WIDTH);
    VIEW.scale = VIEW.cssScale * dpr;
    VIEW.w = w / VIEW.cssScale;
    VIEW.h = h / VIEW.cssScale;
}
resizeView();
window.addEventListener('resize', resizeView);

export function centerCamera(x, y, ease = 1) {
    const tx = VIEW.w >= WORLD.w ? (WORLD.w - VIEW.w) / 2 : Math.max(-40, Math.min(WORLD.w - VIEW.w + 40, x - VIEW.w / 2));
    const ty = VIEW.h >= WORLD.h ? (WORLD.h - VIEW.h) / 2 : Math.max(-40, Math.min(WORLD.h - VIEW.h + 40, y - VIEW.h / 2));
    VIEW.x += (tx - VIEW.x) * ease;
    VIEW.y += (ty - VIEW.y) * ease;
}

export function inView(x, y, margin = 0) {
    return x > VIEW.x - margin && x < VIEW.x + VIEW.w + margin && y > VIEW.y - margin && y < VIEW.y + VIEW.h + margin;
}

const freshRunStats = () => ({
    sources: {}, achievements: [], kills: 0, bossKills: 0, damageDealt: 0, damageTaken: 0,
    weaponsUsed: new Set(), highCombos: 0, dashCount: 0, orbsCollected: 0,
    eliteKills: 0, achievementEssence: 0, perfectDodges: 0, pureeCount: 0, recipes: 0,
    defeatedPrickleClean: false, podHits: 0, victory: false, runOver: false,
});

export const GameState = {
    keys: { w: false, a: false, s: false, d: false, space: false },
    // Screen position in CSS pixels; x/y are refreshed into world units every step
    mouse: { sx: 0, sy: 0, x: 0, y: 0, down: false },

    player: null,
    gameActive: false,
    paused: false,
    introHold: 0,
    releases: new Map(), // key releases waiting for the next step
    activeBlessing: null,
    activeCurse: null,

    /** 0, 1, 2… for each name: numbers the seeded decisions of a run. */
    nth(name) { const n = this.counts[name] || 0; this.counts[name] = n + 1; return n; },

    reset() {
        this.seed = ''; this.even = false; // even: a run without shop upgrades, so friends start equal
        this.forScore = false; // a chosen seed: no Essence, achievements, records or lifetime totals
        this.target = 0; this.targetBeaten = false;
        this.classId = 'juicer';
        this.counts = {};
        this.time = 0;              // simulated ms; stops while paused
        this.projectiles = [];
        this.enemyProjectiles = [];
        this.enemies = [];
        this.expOrbs = [];
        this.pickups = [];
        this.zones = [];            // ground hazards: acid, goo, lava, nests, pods, cage berries…
        this.telegraphs = [];       // warnings that fire a callback when they fill up
        this.shockwaves = [];
        this.beams = [];
        this.laserBeam = null;
        this.ult = null;
        this.acting = null;

        this.score = 0;
        this.activeBoss = null;
        this.gameActive = true;
        this.paused = false; this.introHold = 0;

        this.combo = 0;
        this.maxCombo = 0;
        this.comboTimer = 0;
        this.comboDecayTime = 2500;

        // Run flow (see director.js)
        this.currentWave = 0;       // waves completed
        this.stageIndex = 0;        // which arena
        this.phase = 'wave';        // wave | bossIntro | boss | travel | juicing
        this.phaseTimer = 0;
        this.waveKills = 0;
        this.waveQuota = 1;
        this.endless = false;
        this.juicingHour = { active: false, timer: 0, bossTimer: 0, queue: [] };
        this.banner = null;
        this.freezeTimer = 0;

        this.runStats = freshRunStats();
        this.mutatorEffects = {};
        this.isDailyChallenge = false;

        this.screenShake = { intensity: 0, timer: 0 };
        this.slowMotion = { multiplier: 1, timer: 0 };
        this.wind = { x: 0, y: 0 };
        this.gravity = [];          // persimmons currently bending shots
    },

    shake(intensity, timer) {
        if (intensity >= this.screenShake.intensity) this.screenShake = { intensity, timer };
    },
    slowMo(multiplier, timer) {
        this.slowMotion = { multiplier, timer };
    },
};
GameState.reset();
GameState.gameActive = false;
