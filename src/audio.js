/* src/audio.js — plays the rendered sound set in assets/sfx.
 *
 * The files are built by tools/sfx/build_sfx.py. The number after each name is
 * how many variants exist; one is picked at random without an immediate repeat.
 */
import { Settings } from './settings.js';
import { VIEW } from './state.js';

const SOUNDS = {
    shoot_blade: 3, shoot_sniper: 3, shoot_minigun: 5, shoot_rocket: 3, shoot_plasma: 3, shoot_void: 3, shoot_shotgun: 3, shoot_laser: 4, shoot_boomerang: 3,
    hit: 5, crit: 3, splat_small: 6, splat_big: 4, explode: 3, enemy_shoot: 3, elite: 2,
    hurt: 3, dash: 3, perfect_dodge: 2, dash_ready: 1, ult_ready: 1, ult: 1, ult_end: 1, shield_block: 3, game_over: 1,
    orb: 3, level_up: 1, upgrade: 2, recipe: 1, combo: 1, pickup: 2, heal: 1, crate: 3, freeze: 1,
    wave: 1, stage: 1, hazard_warn: 1,
    boss_spawn: 1, boss_phase: 1, boss_death: 1, slam: 2, charge: 2, volley: 3, fire: 2, juicing_hour: 1, victory: 1,
    achievement: 1, ui_hover: 3, ui_click: 2, ui_back: 1, ui_buy: 1, ui_error: 1,
};
// Shortest gap (ms) between two plays of the same sound, so crowds don't turn to noise
const THROTTLE = { hit: 45, crit: 60, splat_small: 45, splat_big: 70, shoot_minigun: 80, shoot_laser: 95, enemy_shoot: 70, orb: 35, shield_block: 60, volley: 70, hurt: 120, hazard_warn: 120, ui_hover: 40, fire: 250, slam: 80, crate: 60 };
const MAX_VOICES = 28;
// Constant combat noise. It dips for a moment whenever one of the CUES plays
const ROUTINE = /^(shoot_|splat_|hit$|crit$|enemy_shoot$|explode$|volley$|orb$|crate$|fire$)/;
const CUES = new Set(['hurt', 'perfect_dodge', 'dash_ready', 'ult_ready', 'heal', 'pickup', 'combo', 'hazard_warn', 'charge', 'elite', 'wave', 'level_up', 'recipe', 'boss_spawn', 'boss_phase', 'boss_death']);

export const AudioEngine = {
    ctx: null, sfx: null, music: null,
    buffers: new Map(),
    last: {}, lastVariant: {},
    voices: 0,
    orbChain: 0, orbTime: 0,

    /** Browsers only allow sound after a click or key press; main.js calls this then. */
    resume() {
        if (!this.ctx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            this.ctx = new Ctx({ sampleRate: 48000 });
            // Soft clip on the master, so a big pile-up of sounds rounds off instead of crackling
            const clip = this.ctx.createWaveShaper();
            const curve = new Float32Array(1025);
            for (let i = 0; i < 1025; i++) { const v = (i / 512 - 1) * 1.6; curve[i] = Math.tanh(v) / Math.tanh(1.6) * 0.98; }
            clip.curve = curve;
            this.pre = this.ctx.createGain(); this.pre.gain.value = 1 / 1.6;
            this.pre.connect(clip); clip.connect(this.ctx.destination);
            this.sfx = this.ctx.createGain(); this.sfx.connect(this.pre);
            this.routine = this.ctx.createGain(); this.routine.connect(this.sfx);
            this.music = this.ctx.createGain(); this.music.connect(this.pre);
            this.applyVolume();
            this.load();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
    },

    duck() {
        const g = this.routine.gain, t = this.ctx.currentTime;
        g.cancelScheduledValues(t); g.setTargetAtTime(0.35, t, 0.012); g.setTargetAtTime(1, t + 0.28, 0.14);
    },

    applyVolume() {
        if (!this.ctx) return;
        const m = Settings.get('masterVolume');
        this.sfx.gain.value = m * Settings.get('sfxVolume') * 1.25;
        this.music.gain.value = m * Settings.get('musicVolume') * 0.6;
    },

    async load() {
        const embedded = window.FRUIT_SFX; // the standalone build inlines the files as base64
        const jobs = [];
        for (const [id, n] of Object.entries(SOUNDS)) {
            this.buffers.set(id, []);
            for (let v = 1; v <= n; v++) {
                const name = `${id}_0${v}`;
                jobs.push((async () => {
                    try {
                        let data;
                        if (embedded) data = Uint8Array.from(atob(embedded[name]), (ch) => ch.charCodeAt(0)).buffer;
                        else {
                            const res = await fetch(`assets/sfx/${name}.ogg`);
                            if (!res.ok) throw new Error(`HTTP ${res.status}`);
                            data = await res.arrayBuffer();
                        }
                        this.buffers.get(id).push(await this.ctx.decodeAudioData(data));
                    } catch (e) { console.warn(`Sound ${name} did not load:`, e); }
                })());
            }
        }
        await Promise.all(jobs);
    },

    /** @param {{x?: number, rate?: number, gain?: number, throttle?: number}} opts x: world position, for panning */
    play(id, { x, rate = 1, gain = 1, throttle } = {}) {
        const list = this.buffers.get(id);
        if (!this.ctx || !list || !list.length || this.ctx.state !== 'running') return;
        const now = performance.now();
        if (now - (this.last[id] || -1e9) < (throttle ?? THROTTLE[id] ?? 0)) return;
        if (this.voices >= MAX_VOICES && THROTTLE[id]) return; // only drop the frequent, unimportant ones
        this.last[id] = now;
        if (CUES.has(id)) this.duck();
        const out = ROUTINE.test(id) ? this.routine : this.sfx;

        let v = Math.floor(Math.random() * list.length);
        if (list.length > 1 && v === this.lastVariant[id]) v = (v + 1) % list.length;
        this.lastVariant[id] = v;

        const src = this.ctx.createBufferSource();
        src.buffer = list[v]; src.playbackRate.value = rate;
        const g = this.ctx.createGain(); g.gain.value = gain;
        src.connect(g);
        if (x !== undefined && this.ctx.createStereoPanner) {
            const pan = this.ctx.createStereoPanner();
            pan.pan.value = Math.max(-0.7, Math.min(0.7, ((x - VIEW.x) / VIEW.w - 0.5) * 1.3));
            g.connect(pan); pan.connect(out);
        } else g.connect(out);
        this.voices++;
        src.onended = () => { this.voices--; };
        src.start();
    },

    /** Orbs collected in quick succession climb a pentatonic scale. */
    playOrb() {
        const now = performance.now();
        this.orbChain = now - this.orbTime < 500 ? Math.min(this.orbChain + 1, 14) : 0;
        this.orbTime = now;
        const scale = [0, 2, 4, 7, 9];
        const semis = scale[this.orbChain % 5] + 12 * Math.floor(this.orbChain / 5);
        this.play('orb', { rate: 2 ** ((semis - 5) / 12) });
    },
};
