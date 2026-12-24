/* src/cursor.js — the mouse pointer. The aim mark itself is a real cursor, so it never lags;
   the game draws rings around it that react to the fight and grow stronger as the screen fills up. */
import { GameState, VIEW, c, inView } from './state.js';
import { Settings } from './settings.js';

const TAU = Math.PI * 2;
const DARK = '#160b1e';
const svg = (size, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">${body}</svg>`)}")`;
const MARKS = 'M24 4v11M24 33v11M4 24h11M33 24h11';
const AIM = `<path d="${MARKS}" stroke="${DARK}" stroke-width="11" stroke-linecap="round"/><circle cx="24" cy="24" r="6.500" fill="${DARK}"/><path d="${MARKS}" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="24" cy="24" r="3.500" fill="#fff"/>`;
const arrow = (fill) => `<path d="M6 5 L6 37 L15 30 L21 43 L29 39 L23 27 L35 26 Z" fill="${fill}" stroke="${DARK}" stroke-width="5" stroke-linejoin="round"/>`;

/** Cursor size in CSS pixels, from the slider. */
const pixels = () => Math.round(30 + Settings.get('cursorSize') * 34);

let kick = 0, hit = 0, crit = false, over = 0, busy = 0, ping = 0, wasPaused = true, last = 0;

export const Cursor = {
    /** Puts the chosen cursors on the page. Call after a setting changes. */
    apply() {
        const root = document.documentElement.style, on = Settings.get('customCursor');
        const set = (name, value) => (on ? root.setProperty(name, value) : root.removeProperty(name));
        const n = pixels(), tip = Math.round(n * 0.13);
        set('--cur-aim', `${svg(n, AIM)} ${Math.round(n / 2)} ${Math.round(n / 2)}, crosshair`);
        set('--cur-arrow', `${svg(n, arrow('#fff6e3'))} ${tip} ${tip}, default`);
        set('--cur-point', `${svg(n, arrow('#ff9f1c'))} ${tip} ${tip}, pointer`);
    },
    fired(recoil = 3) { kick = Math.min(1, kick + 0.25 + recoil * 0.05); },
    landed(isCrit) { hit = 1; crit = isCrit || (crit && hit > 0.6); },

    /** A dark patch on the floor behind the mark. Drawn beneath fruit and shots, so it never hides a threat. */
    drawUnder() {
        if (!GameState.gameActive || GameState.paused || !Settings.get('cursorEffects') || GameState.mouse.away) return;
        const u = 1 / VIEW.cssScale, x = VIEW.x + GameState.mouse.sx * u, y = VIEW.y + GameState.mouse.sy * u, r = (pixels() * 0.62 + 5 + busy * 9) * 1.9 * u;
        const glow = c.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, DARK); glow.addColorStop(0.5, DARK); glow.addColorStop(1, 'rgba(22,11,30,0)');
        c.globalAlpha = 0.25 + busy * 0.35; c.fillStyle = glow; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.globalAlpha = 1;
    },
    /** Drawn last, in screen space. */
    draw() {
        const now = performance.now(), dt = Math.min(50, now - last), m = GameState.mouse; last = now;
        if (!GameState.gameActive || GameState.paused) { wasPaused = true; return; }
        if (wasPaused) { wasPaused = false; ping = 1; kick = hit = 0; } // back from a menu: show where the cursor is
        kick *= 0.86 ** (dt / 16.7); hit = Math.max(0, hit - dt / 170); ping = Math.max(0, ping - dt / 650);
        if (!Settings.get('cursorEffects') || m.away) return;

        let crowd = GameState.enemyProjectiles.length * 0.8 + GameState.projectiles.length * 0.25, target = false;
        for (const e of GameState.enemies) {
            if (!inView(e.x, e.y)) continue;
            crowd += e.isBoss ? 8 : 1;
            if (!e.untouchable && Math.hypot(e.x - m.x, e.y - m.y) < e.radius + 8) target = true;
        }
        busy += (Math.min(1, crowd / 45) - busy) * 0.05;
        over += ((target ? 1 : 0) - over) * 0.3;

        const u = 1 / VIEW.cssScale, x = m.sx * u, y = m.sy * u; // u: one CSS pixel
        const r = (pixels() * 0.62 + 5 + busy * 9 + kick * 9 - over * 4) * u;
        c.save();
        c.lineCap = 'round';
        const p = GameState.player, px = p.x - VIEW.x, py = p.y - VIEW.y, d = Math.hypot(x - px, y - py);
        if (busy > 0.3 && d > 130) { // a trail of dots from the blender leads the eye there
            const n = Math.floor((d - 60 - r) / 34), ux = (x - px) / d, uy = (y - py) / d;
            for (let i = 1; i <= n; i++) {
                const at = 48 + i * 34; if (at > d - r - 8) break;
                c.globalAlpha = Math.min(1, (busy - 0.3) * 3) * (0.35 + 0.55 * (at / d));
                c.fillStyle = DARK; c.beginPath(); c.arc(px + ux * at, py + uy * at, 5, 0, TAU); c.fill();
                c.fillStyle = '#fff'; c.beginPath(); c.arc(px + ux * at, py + uy * at, 2.8, 0, TAU); c.fill();
            }
        }
        const turn = now / 1400 + Math.PI / 4, ink = over > 0.5 ? '#ff9f1c' : '#fff';
        for (const [w, col] of [[9, DARK], [4.5, ink]]) {
            c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = w * u;
            for (let i = 0; i < 4; i++) { const a = turn + i * TAU / 4, half = 0.42 + over * 0.2; c.beginPath(); c.arc(x, y, r, a - half, a + half); c.stroke(); }
        }
        if (hit > 0) { // ticks when a shot lands
            const from = r * 0.95 + 5 * u, to = from + (crit ? 15 : 9) * u;
            for (const [w, col] of [[9, DARK], [4.5, crit ? '#ffd23f' : '#fff']]) {
                c.globalAlpha = Math.min(1, hit * 1.6); c.strokeStyle = col; c.lineWidth = w * u; c.beginPath();
                for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * TAU / 4; c.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from); c.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to); }
                c.stroke();
            }
        } else crit = false;
        if (ping > 0) {
            for (const [w, col] of [[11, DARK], [6, '#fff']]) { c.globalAlpha = Math.min(1, (1 - ping) * 4); c.strokeStyle = col; c.lineWidth = w * u; c.beginPath(); c.arc(x, y, r + ping * ping * 170 * u, 0, TAU); c.stroke(); }
        }
        c.restore();
    },
};
Cursor.apply();
