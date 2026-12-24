/* src/music.js — a small generative groove: marimba, bass and shaker.
 * Each stage has its own key and tempo; bosses add drums and a driving bass.
 */
import { AudioEngine } from './audio.js';

const SONGS = {
    menu: { bpm: 92, root: 48, scale: [0, 2, 4, 7, 9], chords: [0, -3, 5, -5], density: 0.42 },
    orchard: { bpm: 112, root: 48, scale: [0, 2, 4, 7, 9], chords: [0, 0, 5, -5], density: 0.6 },
    kitchen: { bpm: 120, root: 50, scale: [0, 2, 4, 7, 9], chords: [0, -3, 5, 7], density: 0.62 },
    freezer: { bpm: 104, root: 45, scale: [0, 3, 5, 7, 10], chords: [0, -4, 3, -2], density: 0.5 },
    dunes: { bpm: 116, root: 52, scale: [0, 1, 4, 5, 7], chords: [0, 0, 1, -2], density: 0.58 },
    cauldron: { bpm: 126, root: 43, scale: [0, 3, 5, 6, 10], chords: [0, 3, -2, 1], density: 0.6 },
};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export const Music = {
    song: null, id: null, intense: false, step: 0, next: 0, timer: null, motif: [], duck: 1,

    play(id) {
        if (this.id === id) return;
        this.id = id; this.song = SONGS[id]; this.step = 0;
        this.newMotif();
        if (!this.timer) this.timer = setInterval(() => this.schedule(), 90);
    },
    setIntense(on) { this.intense = on; },
    newMotif() {
        const n = this.song.scale.length;
        let deg = Math.floor(Math.random() * n);
        this.motif = Array.from({ length: 16 }, (_, i) => {
            deg = Math.max(0, Math.min(n * 2 - 1, deg + Math.floor(Math.random() * 5) - 2));
            return Math.random() < this.song.density * (i % 4 === 0 ? 1.5 : i % 2 ? 0.7 : 1) ? deg : -1;
        });
    },

    schedule() {
        const ctx = AudioEngine.ctx;
        if (!ctx || ctx.state !== 'running' || !this.song || AudioEngine.music.gain.value <= 0) { this.next = 0; return; }
        const s = this.song;
        const len = 60 / (s.bpm * (this.intense ? 1.12 : 1)) / 4;
        if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
        while (this.next < ctx.currentTime + 0.25) {
            this.tick(this.next + (this.step % 2 ? len * 0.12 : 0), len);
            this.next += len; this.step++;
            if (this.step % 128 === 0) this.newMotif();
        }
    },

    tick(t, len) {
        const s = this.song, i = this.step % 16, bar = Math.floor(this.step / 16) % 4;
        const root = s.root + s.chords[bar], n = s.scale.length;
        const deg = this.motif[i];
        if (deg >= 0) this.note(hz(root + 12 + s.scale[deg % n] + 12 * Math.floor(deg / n)), t, 0.3, 0.2, 'sine', 4);
        if (this.intense ? i % 2 === 0 : [0, 6, 10].includes(i)) this.note(hz(root - 12 + (i === 10 ? 7 : 0)), t, len * 2.2, 0.32, 'triangle', 2);
        if (i % 4 === 2 || this.intense) this.noise(t, 0.035, this.intense ? 0.05 : 0.035, 7000);
        if (this.intense || this.id !== 'menu') {
            if (i % 8 === 0) this.kick(t);
            if (i % 8 === 4) this.noise(t, 0.1, this.intense ? 0.12 : 0.06, 1800);
        }
        if (i === 0 && this.intense) this.note(hz(root + s.scale[2]), t, len * 14, 0.07, 'sawtooth', 1);
    },
    note(freq, t, dur, vol, type, partial) {
        const ctx = AudioEngine.ctx;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        g.connect(AudioEngine.music);
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(g); o.start(t); o.stop(t + dur + 0.02);
        if (partial === 4) { // the marimba's bright bar mode
            const h = ctx.createGain(); h.gain.setValueAtTime(vol * 0.35, t); h.gain.exponentialRampToValueAtTime(0.0008, t + 0.07); h.connect(AudioEngine.music);
            const o2 = ctx.createOscillator(); o2.frequency.value = freq * 3.95; o2.connect(h); o2.start(t); o2.stop(t + 0.08);
        }
    },
    kick(t) {
        const ctx = AudioEngine.ctx, o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        g.gain.setValueAtTime(this.intense ? 0.5 : 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        o.connect(g); g.connect(AudioEngine.music); o.start(t); o.stop(t + 0.2);
    },
    noise(t, dur, vol, cut) {
        const ctx = AudioEngine.ctx;
        if (!this.noiseBuf) { this.noiseBuf = ctx.createBuffer(1, 9600, 48000); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = cut;
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        src.connect(f); f.connect(g); g.connect(AudioEngine.music); src.start(t); src.stop(t + dur + 0.02);
    },
};
