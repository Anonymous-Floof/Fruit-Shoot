/* src/sprites.js — all character art, drawn once into cached bitmaps.
 *
 * Every fruit is painted by an entry in ART at "radius r, centred on 0,0".
 * getSprite() caches the result (plus a white hit-flash copy), so the game loop
 * only ever calls drawImage. The same art feeds the Bestiary.
 */

const TAU = Math.PI * 2;

export function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const t = amt < 0 ? 0 : 255;
    const k = Math.abs(amt);
    const f = (v) => Math.round(v + (t - v) * k);
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// ─── Painting helpers ───────────────────────────────────────────────────────

/** Fill a path as a glossy fruit body: gradient, clipped details, outline, highlight. */
function blob(g, r, color, path, details) {
    const grad = g.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.25);
    grad.addColorStop(0, shade(color, 0.38));
    grad.addColorStop(0.45, color);
    grad.addColorStop(1, shade(color, -0.38));
    g.beginPath(); path(g); g.closePath();
    g.fillStyle = grad; g.fill();
    g.save(); g.clip();
    if (details) details(g);
    g.restore();
    g.beginPath(); path(g); g.closePath();
    g.lineWidth = Math.max(1.4, r * 0.1); g.lineJoin = 'round';
    g.strokeStyle = shade(color, -0.68); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.42)';
    g.beginPath(); g.ellipse(-r * 0.42, -r * 0.52, r * 0.2, r * 0.11, -0.7, 0, TAU); g.fill();
}

const round = (r) => (g) => g.arc(0, 0, r, 0, TAU);
const oval = (rx, ry, rot = 0) => (g) => g.ellipse(0, 0, rx, ry, rot, 0, TAU);

function spiky(r, count, inner, twist = 0) {
    return (g) => {
        for (let i = 0; i < count * 2; i++) {
            const a = (i / (count * 2)) * TAU + twist;
            const k = i % 2 ? inner : 1;
            g.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k);
        }
    };
}

function leaf(g, x, y, len, angle, color = '#5fc24a') {
    g.save(); g.translate(x, y); g.rotate(angle);
    g.beginPath(); g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.5, -len * 0.45, len, 0);
    g.quadraticCurveTo(len * 0.5, len * 0.45, 0, 0);
    g.fillStyle = color; g.fill();
    g.strokeStyle = shade(color, -0.6); g.lineWidth = Math.max(1, len * 0.1); g.stroke();
    g.beginPath(); g.moveTo(len * 0.12, 0); g.lineTo(len * 0.8, 0); g.lineWidth = Math.max(0.6, len * 0.05); g.stroke();
    g.restore();
}

function stem(g, r, h = 0.35, color = '#6b4226') {
    g.beginPath(); g.moveTo(0, -r * 0.8); g.quadraticCurveTo(r * 0.02, -r * (0.95 + h * 0.5), r * 0.14, -r * (0.9 + h));
    g.strokeStyle = color; g.lineWidth = Math.max(1.6, r * 0.14); g.lineCap = 'round'; g.stroke();
}

/** Angry little face. mood: mean | wild | smug | dead */
function face(g, r, { y = 0.05, size = 1, mood = 'mean', eye = '#fff', pupil = '#1d1320', gap = 0.33 } = {}) {
    const ex = r * gap, ey = r * y, er = r * 0.2 * size;
    for (const s of [-1, 1]) {
        g.fillStyle = eye;
        g.beginPath(); g.ellipse(s * ex, ey, er, er * 1.15, 0, 0, TAU); g.fill();
        g.fillStyle = pupil;
        g.beginPath(); g.arc(s * ex + er * 0.28, ey + er * 0.18, er * (mood === 'wild' ? 0.38 : 0.56), 0, TAU); g.fill();
    }
    g.strokeStyle = pupil; g.lineCap = 'round'; g.lineWidth = Math.max(1.2, r * 0.095 * size);
    if (mood !== 'wild') {
        for (const s of [-1, 1]) {
            const tilt = mood === 'smug' && s > 0 ? -0.4 : 1;
            g.beginPath();
            g.moveTo(s * (ex + er * 1.15), ey - er * (1.05 + 0.45 * tilt));
            g.lineTo(s * (ex - er * 0.95), ey - er * 0.72);
            g.stroke();
        }
    }
    const my = ey + r * 0.4 * size;
    if (mood === 'wild') {
        g.fillStyle = pupil; g.beginPath(); g.ellipse(0, my, r * 0.18 * size, r * 0.14 * size, 0, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.fillRect(-r * 0.1 * size, my - r * 0.13 * size, r * 0.2 * size, r * 0.07 * size);
    } else if (mood === 'smug') {
        g.beginPath(); g.moveTo(-r * 0.14 * size, my); g.quadraticCurveTo(r * 0.08, my + r * 0.12 * size, r * 0.24 * size, my - r * 0.06); g.stroke();
    } else {
        g.beginPath(); g.moveTo(-r * 0.2 * size, my + r * 0.07); g.quadraticCurveTo(0, my - r * 0.1 * size, r * 0.2 * size, my + r * 0.07); g.stroke();
    }
}

function crown(g, x, y, w, color = '#ffd23f') {
    const h = w * 0.62;
    g.save(); g.translate(x, y);
    g.beginPath();
    g.moveTo(-w / 2, 0); g.lineTo(-w * 0.6, -h); g.lineTo(-w * 0.24, -h * 0.5); g.lineTo(0, -h * 1.2);
    g.lineTo(w * 0.24, -h * 0.5); g.lineTo(w * 0.6, -h); g.lineTo(w / 2, 0); g.closePath();
    g.fillStyle = color; g.fill(); g.strokeStyle = shade(color, -0.6); g.lineWidth = Math.max(2, w * 0.06); g.lineJoin = 'round'; g.stroke();
    g.fillStyle = '#ff4d6d'; g.beginPath(); g.arc(0, -h * 0.32, w * 0.08, 0, TAU); g.fill();
    g.fillStyle = '#4cc9f0';
    for (const s of [-1, 1]) { g.beginPath(); g.arc(s * w * 0.3, -h * 0.27, w * 0.055, 0, TAU); g.fill(); }
    g.restore();
}

function speckle(g, r, count, size, color) {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
        const a = i * 2.39996, d = Math.sqrt((i + 0.5) / count) * r * 0.92;
        g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, size, 0, TAU); g.fill();
    }
}

const pearPath = (r) => (g) => {
    g.moveTo(0, -r * 1.12);
    g.bezierCurveTo(r * 0.55, -r * 1.12, r * 0.42, -r * 0.4, r * 0.82, r * 0.12);
    g.bezierCurveTo(r * 1.15, r * 0.7, r * 0.6, r * 1.02, 0, r * 1.02);
    g.bezierCurveTo(-r * 0.6, r * 1.02, -r * 1.15, r * 0.7, -r * 0.82, r * 0.12);
    g.bezierCurveTo(-r * 0.42, -r * 0.4, -r * 0.55, -r * 1.12, 0, -r * 1.12);
};

const melonStripes = (g, r, color) => {
    g.strokeStyle = color; g.lineWidth = r * 0.17; g.lineJoin = 'round';
    for (const x of [-0.78, -0.4, 0, 0.4, 0.78]) {
        g.beginPath();
        for (let i = 0; i <= 8; i++) {
            const y = -r * 1.1 + (i / 8) * r * 2.2;
            const bulge = Math.sqrt(Math.max(0, 1 - (y / (r * 1.15)) ** 2));
            g.lineTo(x * r * bulge + (i % 2 ? 1 : -1) * r * 0.055, y);
        }
        g.stroke();
    }
};

function clusterArt(g, r, color, n = 7) {
    const spots = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU - Math.PI / 2; spots.push([Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58]); }
    spots.push([0, 0]);
    for (const [x, y] of spots) {
        g.save(); g.translate(x, y); blob(g, r * 0.46, color, round(r * 0.44)); g.restore();
    }
}

// ─── Fruit ──────────────────────────────────────────────────────────────────

const ART = {
    basic(g, r, col) {
        stem(g, r); leaf(g, r * 0.08, -r * 1.02, r * 0.62, -0.35);
        blob(g, r, col, (p) => {
            p.moveTo(0, -r * 0.74);
            p.bezierCurveTo(r * 0.5, -r * 1.15, r * 1.12, -r * 0.7, r * 0.98, r * 0.1);
            p.bezierCurveTo(r * 0.86, r * 0.85, r * 0.42, r * 1.1, 0, r * 0.88);
            p.bezierCurveTo(-r * 0.42, r * 1.1, -r * 0.86, r * 0.85, -r * 0.98, r * 0.1);
            p.bezierCurveTo(-r * 1.12, -r * 0.7, -r * 0.5, -r * 1.15, 0, -r * 0.74);
        });
        face(g, r);
    },
    swarmer(g, r, col) { stem(g, r, 0.3, '#5b8c3a'); blob(g, r, col, round(r)); face(g, r, { size: 1.25, y: 0 }); },
    shooter(g, r, col) {
        leaf(g, r * 0.1, -r * 0.9, r * 0.55, -0.6);
        blob(g, r, col, (p) => {
            p.moveTo(-r * 1.2, 0); p.quadraticCurveTo(-r * 0.95, -r * 0.18, -r * 0.8, -r * 0.45);
            p.quadraticCurveTo(0, -r * 1.25, r * 0.8, -r * 0.45); p.quadraticCurveTo(r * 0.95, -r * 0.18, r * 1.2, 0);
            p.quadraticCurveTo(r * 0.95, r * 0.18, r * 0.8, r * 0.45); p.quadraticCurveTo(0, r * 1.25, -r * 0.8, r * 0.45);
            p.quadraticCurveTo(-r * 0.95, r * 0.18, -r * 1.2, 0);
        }, () => speckle(g, r, 22, r * 0.035, 'rgba(150,110,0,0.35)'));
        face(g, r, { mood: 'wild' });
    },
    fast(g, r, col) {
        leaf(g, 0, -r * 0.92, r * 0.6, -0.3); leaf(g, 0, -r * 0.92, r * 0.5, -2.6);
        blob(g, r, col, round(r), () => speckle(g, r, 30, r * 0.04, 'rgba(120,50,0,0.3)'));
        face(g, r);
    },
    splitter(g, r, col) {
        leaf(g, 0, -r * 1.02, r * 0.45, -0.4);
        blob(g, r, col, oval(r * 0.92, r * 1.06), () => {
            g.strokeStyle = 'rgba(90,25,5,0.55)'; g.lineWidth = r * 0.07; g.setLineDash([r * 0.16, r * 0.12]);
            g.beginPath(); g.moveTo(0, -r * 1.1); g.lineTo(0, r * 1.1); g.stroke(); g.setLineDash([]);
        });
        face(g, r, { gap: 0.36 });
    },
    strawberry(g, r, col) {
        blob(g, r, col, (p) => {
            p.moveTo(0, r * 1.12);
            p.bezierCurveTo(-r * 0.55, r * 0.85, -r * 1.2, 0, -r * 0.92, -r * 0.55);
            p.bezierCurveTo(-r * 0.7, -r * 0.95, -r * 0.2, -r * 0.85, 0, -r * 0.72);
            p.bezierCurveTo(r * 0.2, -r * 0.85, r * 0.7, -r * 0.95, r * 0.92, -r * 0.55);
            p.bezierCurveTo(r * 1.2, 0, r * 0.55, r * 0.85, 0, r * 1.12);
        }, () => speckle(g, r * 1.05, 20, r * 0.055, '#ffe08a'));
        for (let i = 0; i < 5; i++) leaf(g, 0, -r * 0.74, r * 0.55, -Math.PI / 2 + (i - 2) * 0.72);
        face(g, r, { y: 0 });
    },
    tank(g, r, col) { stem(g, r, 0.2, '#4c7a2f'); blob(g, r, col, round(r), () => melonStripes(g, r, '#14663a')); face(g, r, { size: 1.05 }); },
    kamikaze(g, r, col) {
        g.beginPath(); g.moveTo(0, -r * 0.9); g.quadraticCurveTo(r * 0.5, -r * 1.7, r * 0.85, -r * 1.25);
        g.strokeStyle = '#d8c49a'; g.lineWidth = r * 0.14; g.lineCap = 'round'; g.stroke();
        for (const [k, cl] of [[0.34, '#ff7b00'], [0.2, '#ffe14d']]) { g.fillStyle = cl; g.save(); g.translate(r * 0.88, -r * 1.25); g.beginPath(); spiky(r * k, 6, 0.5)(g); g.fill(); g.restore(); }
        blob(g, r, col, round(r), () => {
            g.strokeStyle = 'rgba(40,20,5,0.4)'; g.lineWidth = r * 0.05;
            for (let i = -5; i <= 5; i++) { g.beginPath(); g.moveTo(i * r * 0.22, -r); g.quadraticCurveTo(i * r * 0.3, 0, i * r * 0.2, r); g.stroke(); }
        });
        face(g, r, { eye: '#ffd23f', mood: 'wild', size: 1.25 });
    },
    pomegranate(g, r, col) {
        g.fillStyle = shade(col, -0.2); g.strokeStyle = shade(col, -0.68); g.lineWidth = r * 0.08; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(-r * 0.3, -r * 0.8); g.lineTo(-r * 0.42, -r * 1.35); g.lineTo(-r * 0.14, -r * 1.1); g.lineTo(0, -r * 1.42); g.lineTo(r * 0.14, -r * 1.1); g.lineTo(r * 0.42, -r * 1.35); g.lineTo(r * 0.3, -r * 0.8); g.closePath(); g.fill(); g.stroke();
        blob(g, r, col, round(r), () => {
            g.fillStyle = 'rgba(70,0,10,0.75)'; g.beginPath(); g.ellipse(r * 0.55, r * 0.55, r * 0.38, r * 0.26, -0.7, 0, TAU); g.fill();
            g.fillStyle = '#ff5c77'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(r * (0.37 + (i % 3) * 0.17), r * (0.66 - (i % 3) * 0.13 + (i > 2 ? 0.13 : 0)), r * 0.075, 0, TAU); g.fill(); }
        });
        face(g, r, { y: -0.12 });
    },
    spectre(g, r, col) { stem(g, r * 1.2, 0.2); leaf(g, 0, -r * 1.2, r * 0.5, -0.4); blob(g, r, col, pearPath(r), () => speckle(g, r, 24, r * 0.03, 'rgba(70,90,10,0.4)')); face(g, r, { y: 0.15, mood: 'smug' }); },
    dragonfruit(g, r, col) {
        for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU - Math.PI / 2; leaf(g, Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75, r * 0.68, a + 0.35, i % 2 ? '#8ddf5a' : '#ff7eb0'); }
        blob(g, r, col, oval(r * 0.9, r), () => {
            g.strokeStyle = 'rgba(255,180,210,0.6)'; g.lineWidth = r * 0.06;
            for (let i = 0; i < 7; i++) { const a = i * 0.9; g.beginPath(); g.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.25, a - 1, a + 1); g.stroke(); }
        });
        face(g, r, { eye: '#fff3b0' });
    },
    fig(g, r, col) {
        stem(g, r * 1.25, 0.1, '#6d8f3c');
        blob(g, r, col, (p) => { p.moveTo(0, -r * 1.2); p.bezierCurveTo(r * 0.35, -r * 0.8, r * 1.1, -r * 0.35, r * 0.95, r * 0.35); p.bezierCurveTo(r * 0.8, r * 1.1, -r * 0.8, r * 1.1, -r * 0.95, r * 0.35); p.bezierCurveTo(-r * 1.1, -r * 0.35, -r * 0.35, -r * 0.8, 0, -r * 1.2); },
            () => { g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = r * 0.06; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(0, -r * 1.2); g.quadraticCurveTo(i * r * 0.42, 0, i * r * 0.2, r); g.stroke(); } });
        face(g, r, { y: 0.2 });
    },
    hunter(g, r, col) {
        blob(g, r, col, round(r));
        g.save(); g.translate(0, -r * 0.7); g.fillStyle = shade(col, -0.45); g.beginPath(); spiky(r * 0.4, 5, 0.5, -Math.PI / 2)(g); g.closePath(); g.fill(); g.strokeStyle = shade(col, -0.7); g.lineWidth = r * 0.05; g.stroke(); g.restore();
        face(g, r, { y: 0.15, eye: '#ffe14d', size: 1.1 });
    },
    jackfruit(g, r, col) { stem(g, r, 0.25); blob(g, r, col, spiky(r * 1.08, 20, 0.88), () => speckle(g, r, 46, r * 0.045, 'rgba(90,60,0,0.4)')); face(g, r, { size: 0.95 }); },
    brute(g, r, col) { for (let i = 0; i < 5; i++) leaf(g, 0, -r * 0.8, r * 0.42, -Math.PI / 2 + (i - 2) * 0.6); clusterArt(g, r, col, 8); face(g, r, { eye: '#ff8aa0', size: 1 }); },
    carambola(g, r, col) {
        blob(g, r, col, spiky(r * 1.18, 5, 0.56, -Math.PI / 2), () => { g.strokeStyle = 'rgba(160,100,0,0.35)'; g.lineWidth = r * 0.06; for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU - Math.PI / 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.stroke(); } });
        face(g, r, { size: 0.95, gap: 0.27 });
    },
    banana(g, r, col) {
        blob(g, r, col, (p) => {
            p.moveTo(-r * 1.15, -r * 0.62); p.quadraticCurveTo(-r * 0.5, r * 0.32, r * 0.95, -r * 0.55);
            p.lineTo(r * 1.22, -r * 0.42); p.quadraticCurveTo(r * 0.75, r * 1.12, -r * 0.35, r * 0.9); p.quadraticCurveTo(-r * 1.2, r * 0.55, -r * 1.15, -r * 0.62);
        }, () => { g.fillStyle = '#6b4a1e'; g.beginPath(); g.arc(-r * 1.15, -r * 0.62, r * 0.2, 0, TAU); g.arc(r * 1.15, -r * 0.5, r * 0.2, 0, TAU); g.fill(); });
        face(g, r, { y: 0.32, size: 0.85, mood: 'smug', gap: 0.3 });
    },
    pineapple(g, r, col) {
        for (let i = 0; i < 7; i++) leaf(g, 0, -r * 0.72, r * (0.95 - Math.abs(i - 3) * 0.12), -Math.PI / 2 + (i - 3) * 0.32, i % 2 ? '#3f9f4a' : '#62c45a');
        blob(g, r, col, oval(r * 0.82, r), () => { g.strokeStyle = 'rgba(120,55,0,0.45)'; g.lineWidth = r * 0.06; for (let i = -5; i <= 5; i++) { g.beginPath(); g.moveTo(i * r * 0.36 - r, -r); g.lineTo(i * r * 0.36 + r, r); g.moveTo(i * r * 0.36 + r, -r); g.lineTo(i * r * 0.36 - r, r); g.stroke(); } });
        face(g, r, { y: 0.02, mood: 'wild' });
    },
    mango(g, r, col) {
        stem(g, r, 0.2); leaf(g, 0, -r * 0.95, r * 0.6, -0.5);
        blob(g, r, col, (p) => { p.moveTo(-r * 0.1, -r * 0.95); p.bezierCurveTo(r * 0.8, -r * 1.05, r * 1.2, -r * 0.1, r * 0.85, r * 0.5); p.bezierCurveTo(r * 0.5, r * 1.1, -r * 0.6, r * 1.1, -r * 0.9, r * 0.35); p.bezierCurveTo(-r * 1.1, -r * 0.3, -r * 0.7, -r * 0.9, -r * 0.1, -r * 0.95); },
            () => { const k = g.createLinearGradient(-r, r, r, -r); k.addColorStop(0, 'rgba(255,214,70,0.85)'); k.addColorStop(0.6, 'rgba(255,214,70,0)'); g.fillStyle = k; g.fillRect(-r * 1.3, -r * 1.3, r * 2.6, r * 2.6); });
        face(g, r, { mood: 'smug' });
    },
    kiwi(g, r, col) {
        blob(g, r, '#7a5a35', oval(r * 1.05, r), () => {
            g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, r * 0.86, r * 0.81, 0, 0, TAU); g.fill();
            g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = r * 0.05; for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4); g.lineTo(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75); g.stroke(); }
            g.fillStyle = '#20301a'; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.2; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.57, r * 0.07, r * 0.035, a, 0, TAU); g.fill(); }
            g.fillStyle = '#eaf7c9'; g.beginPath(); g.ellipse(0, 0, r * 0.38, r * 0.34, 0, 0, TAU); g.fill();
        });
        face(g, r, { size: 1.15, y: -0.05 });
    },
    durian(g, r, col) { stem(g, r, 0.35); blob(g, r, col, spiky(r * 1.18, 14, 0.78), () => { g.fillStyle = 'rgba(60,70,10,0.4)'; for (let i = 0; i < 18; i++) { const a = i * 2.4, d = Math.sqrt(i / 18) * r * 0.85; g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.beginPath(); spiky(r * 0.13, 3, 0.5, a)(g); g.fill(); g.restore(); } }); face(g, r, { size: 1 }); },
    persimmon(g, r, col) { blob(g, r, col, oval(r * 1.08, r * 0.92), () => { g.strokeStyle = 'rgba(255,240,170,0.5)'; g.lineWidth = r * 0.06; for (const k of [0.95, 0.75]) { g.beginPath(); g.ellipse(0, 0, r * k, r * k * 0.86, 0, 0, TAU); g.stroke(); } }); for (let i = 0; i < 4; i++) leaf(g, 0, -r * 0.72, r * 0.5, -Math.PI / 2 + (i - 1.5) * 0.95, '#7fae4a'); face(g, r, { eye: '#fff3b0' }); },
    passion_fruit(g, r, col) { stem(g, r, 0.25, '#5b8c3a'); blob(g, r, col, round(r), () => { speckle(g, r, 34, r * 0.035, 'rgba(255,220,255,0.45)'); g.fillStyle = '#ffc93c'; g.beginPath(); g.ellipse(0, -r * 0.62, r * 0.5, r * 0.2, 0, 0, TAU); g.fill(); g.fillStyle = '#2b1b10'; for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(i * r * 0.17, -r * 0.62 + (i % 2) * r * 0.05, r * 0.05, r * 0.07, 0, 0, TAU); g.fill(); } }); face(g, r, { y: 0.12, mood: 'smug' }); },
    lychee(g, r, col) { stem(g, r, 0.3); leaf(g, 0, -r, r * 0.55, -0.5); blob(g, r, col, spiky(r * 1.04, 18, 0.93), () => { g.strokeStyle = 'rgba(90,0,25,0.4)'; g.lineWidth = r * 0.05; for (let i = 0; i < 22; i++) { const a = i * 2.4, d = Math.sqrt(i / 22) * r * 0.9; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.13, 0, TAU); g.stroke(); } }); face(g, r, { size: 1.15 }); },
    guava(g, r, col) { leaf(g, 0, -r * 0.95, r * 0.6, -0.5); blob(g, r, col, pearPath(r * 0.96), () => { g.fillStyle = '#ff8fa3'; g.beginPath(); g.ellipse(0, r * 0.35, r * 0.7, r * 0.56, 0, 0, TAU); g.fill(); g.fillStyle = '#ffe5b4'; for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; g.beginPath(); g.arc(Math.cos(a) * r * 0.52, r * 0.35 + Math.sin(a) * r * 0.4, r * 0.05, 0, TAU); g.fill(); } }); face(g, r, { y: 0.24, size: 0.95 }); },
    rambutan(g, r, col) {
        g.lineCap = 'round';
        for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU; const k = 1.22 + (i % 3) * 0.08; g.strokeStyle = i % 2 ? '#c7e36a' : shade(col, 0.2); g.lineWidth = r * 0.09; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7); g.quadraticCurveTo(Math.cos(a + 0.1) * r, Math.sin(a + 0.1) * r, Math.cos(a + 0.3) * r * k, Math.sin(a + 0.3) * r * k); g.stroke(); }
        blob(g, r, col, round(r * 0.84)); face(g, r * 0.92);
    },

    // ── Bosses: phase 3 swaps to an angrier colour ──────────────────────────
    melon_monarch(g, r, col, phase) {
        blob(g, r, phase === 3 ? '#e0523f' : col, round(r), () => {
            melonStripes(g, r, phase === 3 ? '#8f1d22' : '#14663a');
            if (phase > 1) { // rind cracks showing pink flesh
                g.strokeStyle = '#ff6f8a'; g.lineWidth = r * 0.07; g.lineJoin = 'miter';
                for (const [x, y, s] of [[-0.75, 0.35, 1], [0.6, -0.5, -1], [0.55, 0.6, 1]]) { g.beginPath(); g.moveTo(x * r, y * r); g.lineTo((x + 0.14 * s) * r, (y + 0.12) * r); g.lineTo((x + 0.05 * s) * r, (y + 0.22) * r); g.lineTo((x + 0.26 * s) * r, (y + 0.38) * r); g.stroke(); }
            }
        });
        face(g, r, { size: 1.15, y: 0.05 });
        g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * r * 0.17, r * 0.5); g.lineTo(s * r * 0.08, r * 0.5); g.lineTo(s * r * 0.125, r * 0.66); g.fill(); }
        crown(g, 0, -r * 0.8, r * 0.95);
    },
    citrus_king(g, r, col, phase) {
        const flesh = phase === 3 ? '#ff6b35' : '#ffd23f';
        blob(g, r, phase === 3 ? '#e8590c' : col, round(r), () => {
            g.fillStyle = '#fff6d6'; g.beginPath(); g.arc(0, 0, r * 0.86, 0, TAU); g.fill();
            for (let i = 0; i < 9; i++) {
                const a = (i / 9) * TAU, b = a + TAU / 9 - 0.09;
                g.beginPath(); g.moveTo(Math.cos((a + b) / 2) * r * 0.12, Math.sin((a + b) / 2) * r * 0.12);
                g.arc(0, 0, r * 0.78, a, b); g.closePath(); g.fillStyle = flesh; g.fill();
                g.strokeStyle = shade('#f39c12', 0.1); g.lineWidth = r * 0.02; g.stroke();
            }
        });
        g.fillStyle = 'rgba(255,214,90,0.85)'; g.beginPath(); g.ellipse(0, r * 0.12, r * 0.6, r * 0.45, 0, 0, TAU); g.fill();
        face(g, r, { size: 1.2, mood: phase === 3 ? 'wild' : 'mean' });
        crown(g, 0, -r * 0.82, r * 0.85, '#ff9f1c');
    },
    berry_baron(g, r, col, phase) {
        g.fillStyle = '#2b1240'; g.beginPath(); g.moveTo(-r * 0.7, -r * 0.3); g.quadraticCurveTo(-r * 1.5, r * 0.6, -r * 1.12, r * 1.2); g.lineTo(-r * 0.6, r * 0.95); g.lineTo(0, r * 1.25); g.lineTo(r * 0.6, r * 0.95); g.lineTo(r * 1.12, r * 1.2); g.quadraticCurveTo(r * 1.5, r * 0.6, r * 0.7, -r * 0.3); g.closePath(); g.fill();
        g.strokeStyle = '#d6336c'; g.lineWidth = r * 0.05; g.stroke();
        clusterArt(g, r, phase === 3 ? '#c2255c' : col, 7);
        face(g, r, { size: 1.15, eye: phase === 3 ? '#ffd23f' : '#fff', mood: 'smug' });
        // Top hat and monocle
        g.fillStyle = '#23133a'; g.strokeStyle = '#0e0718'; g.lineWidth = r * 0.04;
        g.beginPath(); g.ellipse(0, -r * 0.78, r * 0.62, r * 0.14, 0, 0, TAU); g.fill(); g.stroke();
        g.fillRect(-r * 0.38, -r * 1.42, r * 0.76, r * 0.64); g.fillStyle = '#d6336c'; g.fillRect(-r * 0.38, -r * 0.98, r * 0.76, r * 0.13);
        g.strokeStyle = '#ffd23f'; g.lineWidth = r * 0.05; g.beginPath(); g.arc(r * 0.38, r * 0.07, r * 0.29, 0, TAU); g.moveTo(r * 0.6, r * 0.26); g.lineTo(r * 0.72, r * 0.7); g.stroke();
    },
    prickle_tyrant(g, r, col, phase) {
        const body = phase === 3 ? '#b5432f' : col;
        for (const s of [-1, 1]) { g.save(); g.translate(s * r * 0.82, -r * 0.45); g.rotate(s * 0.6); blob(g, r * 0.5, body, oval(r * 0.36, r * 0.54)); g.restore(); }
        g.save(); g.translate(0, -r * 1.02); for (let i = 0; i < 5; i++) leaf(g, 0, 0, r * 0.42, -Math.PI / 2 + (i - 2) * 0.55, '#ff5c9a'); g.restore();
        blob(g, r, body, oval(r * 0.88, r * 1.04));
        g.strokeStyle = '#fff4d1'; g.lineWidth = r * 0.035; g.lineCap = 'round';
        for (let i = 0; i < 34; i++) { const a = i * 2.4, d = Math.sqrt((i + 1) / 34) * r * 0.9; const x = Math.cos(a) * d * 0.9, y = Math.sin(a) * d; if (Math.abs(x) < r * 0.55 && y > -r * 0.25 && y < r * 0.5) continue; for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + k) * r * 0.12, y + Math.sin(a + k) * r * 0.12); g.stroke(); } }
        face(g, r, { size: 1.2, eye: phase === 3 ? '#ffe14d' : '#fff' });
        crown(g, 0, -r * 0.84, r * 0.6, '#ffc93c');
    },
    boss(g, r, col, phase) {
        const hot = phase === 3 ? '#ff5400' : '#ff7eb0';
        for (const s of [-1, 1]) { // wings
            g.beginPath(); g.moveTo(s * r * 0.6, -r * 0.1); g.quadraticCurveTo(s * r * 1.3, -r * 1.35, s * r * 1.95, -r * 0.7);
            g.quadraticCurveTo(s * r * 1.6, -r * 0.45, s * r * 1.72, -r * 0.05); g.quadraticCurveTo(s * r * 1.35, -r * 0.1, s * r * 1.3, r * 0.35); g.quadraticCurveTo(s * r, r * 0.1, s * r * 0.6, r * 0.35); g.closePath();
            g.fillStyle = '#4fae52'; g.fill(); g.strokeStyle = '#173f22'; g.lineWidth = r * 0.06; g.lineJoin = 'round'; g.stroke();
            g.beginPath(); g.moveTo(s * r * 0.6, 0); g.lineTo(s * r * 1.72, -r * 0.62); g.moveTo(s * r * 0.6, 0); g.lineTo(s * r * 1.55, -r * 0.1); g.lineWidth = r * 0.035; g.stroke();
        }
        for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU - Math.PI / 2; leaf(g, Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.78, r * 0.62, a + 0.3, i % 2 ? '#8ddf5a' : hot); }
        blob(g, r, phase === 3 ? '#d9230f' : col, oval(r * 0.88, r * 0.96), () => {
            g.strokeStyle = 'rgba(255,200,220,0.4)'; g.lineWidth = r * 0.04;
            for (let i = 0; i < 12; i++) { const a = i * 2.4, d = Math.sqrt(i / 12) * r * 0.85; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.18, 0.2, 2.9); g.stroke(); }
        });
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * r * 0.3, -r * 0.8); g.quadraticCurveTo(s * r * 0.4, -r * 1.25, s * r * 0.75, -r * 1.35); g.quadraticCurveTo(s * r * 0.62, -r * 1, s * r * 0.56, -r * 0.62); g.closePath(); g.fillStyle = '#fff1c9'; g.fill(); g.strokeStyle = '#7a5a2a'; g.lineWidth = r * 0.045; g.stroke(); }
        face(g, r, { size: 1.25, eye: '#ffe14d', y: -0.02 });
        g.fillStyle = '#fff'; for (const x of [-0.18, -0.06, 0.06, 0.18]) { g.beginPath(); g.moveTo((x - 0.05) * r, r * 0.46); g.lineTo((x + 0.05) * r, r * 0.46); g.lineTo(x * r, r * 0.6); g.fill(); }
    },
};
ART.minifig = ART.fig;
ART.mini_melon = ART.tank;
ART.ember = ART.dragonfruit;

// ─── Cache ──────────────────────────────────────────────────────────────────

const spriteCache = new Map();
const PAD = 2.1; // art may reach this many radii from the centre

function paint(size, draw) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(size);
    const g = cv.getContext('2d');
    g.translate(size / 2, size / 2);
    draw(g);
    return cv;
}

/** @returns {{img: HTMLCanvasElement, flash: HTMLCanvasElement, half: number}} */
export function getSprite(id, r, color, phase = 1) {
    const key = `${id}|${r}|${color}|${phase}`;
    let s = spriteCache.get(key);
    if (s) return s;
    const res = 2; // bitmap pixels per world unit
    const half = r * PAD;
    const draw = ART[id] || ((g, rr, col) => { blob(g, rr, col, round(rr)); face(g, rr); });
    const img = paint(half * 2 * res, (g) => { g.scale(res, res); draw(g, r, color, phase); });
    const flash = paint(half * 2 * res, (g) => {
        g.drawImage(img, -img.width / 2, -img.height / 2);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(-img.width, -img.height, img.width * 2, img.height * 2);
    });
    s = { img, flash, half };
    spriteCache.set(key, s);
    return s;
}

const portraits = new Map();
/** Data URL of a fruit's portrait for the menus. */
export function portrait(id, color, size = 96) {
    const key = id + color + size;
    if (!portraits.has(key)) {
        const wide = id === 'boss' ? 0.22 : 0.33;
        portraits.set(key, paint(size, (g) => { g.translate(0, size * 0.05); (ART[id] || ART.basic)(g, size * wide, color, 1); }).toDataURL());
    }
    return portraits.get(key);
}

// ─── Player: the blender ────────────────────────────────────────────────────

/** Draws the blender at 0,0. `fill` 0..1 is the juice level (= health). */
export function drawBlender(g, { juice, fill, aim, spin, recoil = 0, tilt = 0, wobble = 0 }) {
    // Nozzle, pointing at the cursor
    g.save(); g.rotate(aim); g.translate(-recoil, 0);
    g.fillStyle = '#3b4252'; g.strokeStyle = '#151821'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(12, -5, 17, 10, 3); g.fill(); g.stroke();
    g.fillStyle = juice; g.fillRect(24, -3.5, 4, 7);
    g.restore();

    g.save(); g.rotate(tilt);
    // Base
    g.fillStyle = '#e63950'; g.strokeStyle = '#4a0d18'; g.lineWidth = 2.2; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-13, 11); g.lineTo(13, 11); g.lineTo(17, 24); g.lineTo(-17, 24); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ff8fa0'; g.fillRect(-11, 13, 9, 2.4);
    g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(7, 18.5, 2.8, 0, TAU); g.fill();
    // Jar
    const jar = () => { g.beginPath(); g.moveTo(-17, -18); g.lineTo(17, -18); g.lineTo(12, 11); g.lineTo(-12, 11); g.closePath(); };
    jar(); g.fillStyle = 'rgba(20,28,40,0.72)'; g.fill();
    g.save(); jar(); g.clip();
    const top = 11 - 28 * Math.max(0.04, fill);
    g.fillStyle = juice;
    g.beginPath(); g.moveTo(-20, 14); g.lineTo(-20, top);
    g.quadraticCurveTo(-9, top - 3 * Math.sin(wobble), 0, top); g.quadraticCurveTo(9, top + 3 * Math.sin(wobble), 20, top);
    g.lineTo(20, 14); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(-5, top + 8 + Math.sin(wobble * 1.3) * 3, 1.8, 0, TAU); g.arc(6, top + 12 + Math.cos(wobble) * 3, 1.3, 0, TAU); g.fill();
    // Blade
    g.save(); g.translate(0, 7); g.scale(Math.cos(spin), 1); g.fillStyle = '#f1f5f9';
    g.beginPath(); g.moveTo(-10, -3); g.lineTo(0, 1); g.lineTo(10, -3); g.lineTo(0, 3.5); g.closePath(); g.fill(); g.restore();
    g.restore();
    jar(); g.strokeStyle = '#e8f1ff'; g.lineWidth = 2; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-12.5, -14); g.lineTo(-9.5, 3); g.stroke();
    // Handle and lid
    g.strokeStyle = '#e8f1ff'; g.lineWidth = 3; g.beginPath(); g.moveTo(16, -13); g.quadraticCurveTo(26, -9, 14, 3); g.stroke();
    g.fillStyle = '#e63950'; g.strokeStyle = '#4a0d18'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(-19, -23, 38, 6, 3); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(-6, -28, 12, 5, 2); g.fill(); g.stroke();
    // Eyes: determined
    const lx = Math.cos(aim) * 1.8, ly = Math.sin(aim) * 1.5;
    for (const s of [-1, 1]) {
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(s * 5.8, -6, 4, 4.6, 0, 0, TAU); g.fill();
        g.strokeStyle = '#151821'; g.lineWidth = 1; g.stroke();
        g.fillStyle = '#151821'; g.beginPath(); g.arc(s * 5.8 + lx, -6 + ly, 2.1, 0, TAU); g.fill();
        g.lineWidth = 2; g.beginPath(); g.moveTo(s * 10, -13); g.lineTo(s * 2.6, -10.6); g.stroke();
    }
    g.restore();
}
