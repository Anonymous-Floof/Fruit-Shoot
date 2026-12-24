/* src/main.js — input and start-up */
import { GameState } from './state.js';
import { startLoop } from './engine.js';
import { UIManager } from './ui.js';
import { AudioEngine } from './audio.js';

const KEYS = { KeyW: 'w', ArrowUp: 'w', KeyA: 'a', ArrowLeft: 'a', KeyS: 's', ArrowDown: 's', KeyD: 'd', ArrowRight: 'd', Space: 'space' };
// A tap can start and end between two frames, so a release only lands once the game has seen the press
function press(id, set) { GameState.releases.delete(id); set(true); }
function release(id, set) { if (playing()) GameState.releases.set(id, set); else set(false); }
const setKey = (k) => (v) => { GameState.keys[k] = v; };
const setFire = (v) => { GameState.mouse.down = v; };
const playing = () => GameState.gameActive && !GameState.paused;

window.addEventListener('keydown', (e) => {
    AudioEngine.resume();
    if (GameState.gameActive && (e.code === 'Tab' || e.code === 'Escape' || e.code === 'KeyP')) { e.preventDefault(); if (!e.repeat) UIManager.togglePause(); return; }
    if (e.repeat && playing()) { e.preventDefault(); return; }
    if (UIManager.modalKey(e.key.toLowerCase())) { e.preventDefault(); return; }
    // Movement also registers while choosing an upgrade, so you're already moving when it closes
    if (!playing()) { if (GameState.gameActive && KEYS[e.code] && e.code !== 'Space') press(e.code, setKey(KEYS[e.code])); return; }
    if (KEYS[e.code]) { e.preventDefault(); press(e.code, setKey(KEYS[e.code])); }
    if (e.code === 'KeyE' || e.code === 'KeyQ') GameState.player.activateUlt();
});
window.addEventListener('keyup', (e) => { if (KEYS[e.code]) release(e.code, setKey(KEYS[e.code])); });

const canvasEl = document.getElementById('canvas');
const track = (e) => { GameState.mouse.sx = e.clientX; GameState.mouse.sy = e.clientY; GameState.mouse.away = false; };
document.documentElement.addEventListener('pointerleave', () => { GameState.mouse.away = true; });
window.addEventListener('pointermove', track);
window.addEventListener('pointerdown', (e) => {
    AudioEngine.resume(); track(e);
    if (e.target !== canvasEl) return;
    if (e.button === 0) press('fire', setFire);
    if (e.button === 2 && playing()) GameState.player.activateUlt();
});
window.addEventListener('pointerup', (e) => { if (e.button === 0) release('fire', setFire); });
window.addEventListener('contextmenu', (e) => e.preventDefault());

// Losing focus: release every key, and pause rather than let the player die unseen
window.addEventListener('blur', () => {
    for (const k in GameState.keys) GameState.keys[k] = false;
    GameState.mouse.down = false;
    if (playing()) UIManager.togglePause();
});
document.addEventListener('visibilitychange', () => {
    if (!AudioEngine.ctx) return;
    if (document.hidden) AudioEngine.ctx.suspend(); else AudioEngine.ctx.resume();
});

UIManager.init();
startLoop();
