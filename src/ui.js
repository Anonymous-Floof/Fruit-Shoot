/* src/ui.js — HUD, menus and the in-run choice screens */
import { GameState } from './state.js';
import { WEAPON_TYPES, UPGRADES, CLASSES, BLESSINGS, CURSES, RANDOM_EVENTS, ENEMY_TYPES, BOSS_INFO, RECIPES, STAGES, WAVES_PER_STAGE } from './config.js';
import { newSeed, readCode, challengeCode, seeded, seededBy, random, shuffled, pick } from './rng.js';
import { Progression, seedKey, PAID_WAVE, PERMANENT_UPGRADES, UNLOCKABLE_WEAPONS, PRESTIGE_UPGRADES } from './progression.js';
import { ACHIEVEMENTS } from './achievements.js';
import { DailyChallengeManager } from './challenges.js';
import { AudioEngine } from './audio.js';
import { Music } from './music.js';
import { Settings } from './settings.js';
import { Cursor } from './cursor.js';
import { icon } from './icons.js';
import { portrait } from './sprites.js';
import { Storage } from './storage.js';
import { Profiles, AVATARS, MAX_PROFILES, MAX_NAME } from './profiles.js';
import { FX, SIGNAL } from './fx.js';
import { goEndless } from './director.js';
import { initGame, runAchievementCheck } from './engine.js';

const $ = (id) => document.getElementById(id);
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : nf(n));
const nf = (n) => Math.round(n).toLocaleString();
const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`); // names are typed by players
const face = (id, size = 128) => { const e = ENEMY_TYPES.find((k) => k.id === id) || ENEMY_TYPES[0]; return portrait(e.id, e.color, size); };
const RARITY = { Common: '#c9d3e0', Rare: '#57b8ff', Legendary: '#ffc02e', Mythic: '#ff4d9d' };
const FX_ICONS = [['hasBurn', 'flame', '#ff8c42', 'Citrus Burn'], ['hasChill', 'snow', '#7fdfff', 'Freeze Dried'], ['hasStaticField', 'bolt', '#ffe14d', 'Electric Zest'], ['hasVampiric', 'drop', '#ff4d6d', 'Blood Orange'], ['hasHoming', 'homing', '#ff9ff3', 'Heat Seeking'], ['hasChainExplosion', 'bomb', '#ff7a45', 'Chain Reaction'], ['hasFerment', 'bottle', '#b388ff', 'Fermentation'], ['hasThorns', 'thorn', '#c7e36a', 'Spiky Rind'], ['hasCitrusAura', 'aura', '#ffe14d', 'Citrus Aura'], ['hasPulpNova', 'nova', '#ffd97a', 'Pulp Nova'], ['hasStaticShell', 'shield', '#7fefff', 'Static Shell']];

/** Works on a page opened straight from disk too, where the clipboard API may be missing. */
async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
    const box = document.createElement('textarea'); box.value = text; box.style.cssText = 'position:fixed;opacity:0';
    document.body.append(box); box.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* not allowed */ }
    box.remove(); return ok;
}

export const UIManager = {
    setup: {}, // the run being prepared: { seed, even, target, seeded, classId, weapon }
    queue: [], open: null, cache: {}, choices: [],

    formatScore: (s) => (s >= 1000 ? (s / 1000).toFixed(s >= 1e5 ? 0 : 1) + ' L' : Math.round(s) + ' ml'),

    // ─── Views ──────────────────────────────────────────────────────────────
    show(id) {
        $('uiLayer').classList.toggle('hidden', !id);
        for (const v of ['viewMain', 'viewPanel', 'viewUpgrade']) $(v).classList.toggle('hidden', v !== id);
        $('uiLayer').classList.toggle('in-run', GameState.gameActive);
    },
    panel(title, body, { extra = '', footer = '', cls = '' } = {}) {
        $('panelTitle').innerHTML = title; $('panelExtra').innerHTML = extra;
        $('panelBody').innerHTML = body; $('panelBody').className = 'scroll ' + cls; $('panelBody').scrollTop = 0;
        $('panelFooter').innerHTML = footer;
        this.show('viewPanel');
    },
    backButton: (label = 'Back') => `<button class="btn ghost" data-act="menu">${icon('back')}${label}</button>`,

    init() {
        const nav = [['shop', 'cart', 'Shop'], ['achievements', 'trophy', 'Achievements'], ['bestiary', 'book', 'Bestiary'], ['recipes', 'bottle', 'Recipes'], ['history', 'history', 'History'], ['settings', 'gear', 'Settings']];
        $('mainNav').innerHTML = nav.map(([act, ic, label]) => `<button data-act="${act}">${icon(ic)}<span>${label}</span></button>`).join('');
        const stars = ['basic', 'swarmer', 'shooter', 'strawberry', 'tank', 'pineapple', 'kiwi', 'carambola', 'fast', 'dragonfruit', 'banana', 'pomegranate'];
        $('parade').innerHTML = stars.map((id, i) => {
            const e = ENEMY_TYPES.find((k) => k.id === id), size = 70 + (i * 37) % 80;
            return `<img src="${portrait(e.id, e.color, 160)}" alt="" style="width:${size}px;top:${(i * 41) % 88}%;animation-duration:${26 + (i * 7) % 22}s;animation-delay:${-i * 5.3}s">`;
        }).join('');
        $('ultIcon').innerHTML = icon('swirl');

        // One listener for every button in the menus
        document.addEventListener('click', (ev) => {
            const b = ev.target.closest('[data-act]');
            if (!b || b.disabled) return;
            if (this.actions[b.dataset.act]) this.actions[b.dataset.act].call(this, b.dataset);
        });
        document.addEventListener('pointerover', (ev) => {
            const b = ev.target.closest('button, .card, .pick');
            if (b && b !== this.hovered && !b.disabled) AudioEngine.play('ui_hover');
            this.hovered = b;
        });
        $('startBtn').dataset.act = 'newRun'; $('seedBtn').dataset.act = 'seedForm'; $('dailyBtn').dataset.act = 'daily';
        this.showMainMenu();
    },
    actions: {
        menu() { AudioEngine.play('ui_back'); this.showMainMenu(); },
        classes() { AudioEngine.play('ui_click'); this.showClassSelect(); },
        newRun() { AudioEngine.play('ui_click'); this.setup = { seed: newSeed() }; this.showClassSelect(); },
        seedForm() { AudioEngine.play('ui_click'); this.renderSeedForm(this.setup.seeded ? this.setup : { seed: '', even: true }); },
        randomSeed() { AudioEngine.play('ui_click'); this.setup.seed = newSeed(); this.setup.target = 0; $('seedInput').value = this.setup.seed; this.renderSeedInfo(); },
        toggleEven() { AudioEngine.play('ui_click'); this.setup.even = !this.setup.even; this.setup.target = 0; this.renderSeedInfo(); },
        seedNext() { if (!this.setup.seed) return AudioEngine.play('ui_error'); AudioEngine.play('ui_click'); this.showClassSelect(); },
        replaySeed({ seed, even }) { AudioEngine.play('ui_click'); this.renderSeedForm({ seed, even: even === '1' }); },
        async copyChallenge() {
            const code = challengeCode(GameState.seed, GameState.even, GameState.score);
            const ok = await copyText(`I juiced ${this.formatScore(GameState.score)} in Fruit Shoot! (wave ${GameState.currentWave}). Think you can beat it? Open Seeded run and paste this: ${code}`);
            AudioEngine.play(ok ? 'ui_buy' : 'ui_error');
            if ($('copyBtn')) $('copyBtn').textContent = ok ? 'Copied!' : code;
        },
        daily() { AudioEngine.play('ui_click'); this.showDaily(); },
        shop() { AudioEngine.play('ui_click'); this.renderShop(); },
        achievements() { AudioEngine.play('ui_click'); this.renderAchievements(); },
        bestiary() { AudioEngine.play('ui_click'); this.renderBestiary(); },
        recipes() { AudioEngine.play('ui_click'); this.panel('Recipes', this.recipeList(), { footer: this.backButton(), cls: 'grid-2' }); },
        history() { AudioEngine.play('ui_click'); this.renderHistory(); },
        settings() { AudioEngine.play('ui_click'); this.panel('Settings', this.settingsHtml(true), { footer: this.backButton() }); this.bindSettings(); },
        pickClass({ id }) { AudioEngine.play('ui_click'); if (this.setup.even) this.setup.classId = id; else { Progression.data.selectedClass = id; Progression.save(); } this.showClassSelect(); },
        pickWeapon({ id }) { AudioEngine.play('ui_click'); if (this.setup.even) this.setup.weapon = id; else Progression.selectWeapon(id); this.showClassSelect(); },
        modifiers() { AudioEngine.play('ui_click'); this.showModifiers(); },
        pickBlessing({ id }) { AudioEngine.play('ui_click'); GameState.activeBlessing = BLESSINGS.find((b) => b.id === id); this.renderModifiers(); },
        toggleCurse() { AudioEngine.play('ui_click'); GameState.activeCurse = GameState.activeCurse ? null : this.offeredCurse; this.renderModifiers(); },
        play() { AudioEngine.play('upgrade'); const { seed, even, target, classId, weapon } = this.setup; initGame({ seed, seeded: this.setup.seeded, even, classId, weapon, target: target || (this.setup.seeded && this.seedBoard(seed, even)[0]?.best.score) || 0 }); /* no challenge: chase the best score here */ },
        playDaily() { AudioEngine.play('upgrade'); initGame({ daily: true }); },
        buy({ kind, id }) {
            const ok = kind === 'weapon' ? Progression.unlockWeapon(id) : kind === 'prestige' ? Progression.purchasePrestigeUpgrade(id) : Progression.purchaseUpgrade(id);
            AudioEngine.play(ok ? 'ui_buy' : 'ui_error');
            const top = $('panelBody').scrollTop; this.renderShop(); $('panelBody').scrollTop = top;
        },
        prestige() {
            if (!confirm('Prestige? This resets your permanent upgrades and Essence, and unlocks prestige upgrades. Achievements, weapons and history are kept.')) return;
            Progression.prestige(); AudioEngine.play('recipe'); this.renderShop();
        },
        profiles() { AudioEngine.play('ui_click'); this.renderProfiles(); },
        useProfile({ id }) { Profiles.switchTo(id); location.reload(); },
        editProfile({ id }) { AudioEngine.play('ui_click'); this.renderProfileForm(id); },
        pickAvatar({ id }) { AudioEngine.play('ui_click'); this.formAvatar = id; $('panelBody').querySelectorAll('.avatars button').forEach((b) => { b.classList.toggle('on', b.dataset.id === id); b.setAttribute('aria-pressed', b.dataset.id === id); }); },
        saveProfile({ id }) {
            const name = $('profileName').value;
            if (id) { Profiles.edit(id, name, this.formAvatar); AudioEngine.play('ui_buy'); this.renderProfiles(); return; }
            const p = Profiles.create(name, this.formAvatar);
            if (p) { Profiles.switchTo(p.id); location.reload(); }
        },
        deleteProfile({ id }) {
            const p = Profiles.list.find((k) => k.id === id);
            if (!p || !confirm(`Delete ${p.name} and all of their progress? This can’t be undone.`)) return;
            const mine = id === Profiles.activeId;
            Profiles.remove(id);
            if (mine) location.reload(); else { AudioEngine.play('ui_back'); this.renderProfiles(); }
        },
        wipeProfile({ id }) {
            const p = Profiles.list.find((k) => k.id === id);
            if (!p || !confirm(`Erase ${p.name}’s progress: upgrades, weapons, achievements and history? Other profiles aren’t affected. This can’t be undone.`)) return;
            Profiles.wipe(id);
            if (id === Profiles.activeId) location.reload(); else { AudioEngine.play('ui_back'); this.renderProfiles(); }
        },
        choose({ i }) { this.choose(Number(i)); },
        reroll() { this.reroll(); },
        skip() { this.skip(); },
        resume() { AudioEngine.play('ui_click'); this.togglePause(); },
        quit() { AudioEngine.play('ui_back'); this.open = null; this.gameOver(false, true); },
        tab({ tab }) { AudioEngine.play('ui_click'); this.renderPause(tab); },
        endless() { AudioEngine.play('stage'); this.closeModal(); goEndless(); },
        cashOut() { this.open = null; this.gameOver(true); },
        summaryTab({ tab }) { AudioEngine.play('ui_click'); this.renderSummary(tab); },
    },

    showMainMenu() {
        GameState.gameActive = false;
        $('hud').classList.add('hidden');
        $('whoBtn').innerHTML = `<img src="${face(Profiles.active.avatar)}" alt=""><span><small>Playing as</small><b>${esc(Profiles.active.name)}</b></span><em>Switch</em>`;
        $('noSave').classList.toggle('hidden', Storage.persistent); $('whoBtn').classList.toggle('hidden', !Storage.persistent);
        this.show('viewMain');
        Music.play('menu'); Music.setIntense(false);
    },
    startGame() {
        this.queue = []; this.open = null; this.cache = {}; this.lastHp = undefined;
        $('toasts').innerHTML = ''; this.toasts = [];
        this.show(null);
        $('hud').classList.remove('hidden');
        $('bossHud').classList.remove('visible');
    },

    // ─── HUD: only touches the page when a value changes ────────────────────
    kick(id, cls) { const el = $(id); el.classList.remove('hit', 'gain'); void el.offsetWidth; el.classList.add(cls); },
    set(key, value, apply) { if (this.cache[key] !== value) { this.cache[key] = value; apply(value); } },
    updateHud() {
        const p = GameState.player;
        if (!p) return;
        const hp = Math.max(0, p.hp / p.maxHp) * 100;
        this.set('hp', hp.toFixed(1), (v) => { $('hpBar').style.width = v + '%'; $('hpGhost').style.width = v + '%'; });
        const d = p.hp - (this.lastHp ?? p.hp); this.lastHp = p.hp;
        if (d <= -1) this.kick('hpBox', 'hit'); else if (d >= p.maxHp * 0.08) this.kick('hpBox', 'gain');
        this.set('hpT', `${Math.ceil(p.hp)} / ${Math.ceil(p.maxHp)}`, (v) => { $('hpText').textContent = v; });
        this.set('low', hp < 30, (v) => $('hpBar').classList.toggle('low', v));
        this.set('xp', ((p.xp / p.xpToNextLevel) * 100).toFixed(1), (v) => { $('xpBar').style.width = v + '%'; });
        this.set('lv', p.level, (v) => { $('lvlEl').textContent = v; });
        this.set('score', this.formatScore(GameState.score), (v) => { $('scoreEl').textContent = v; });
        if (GameState.target) {
            const beaten = GameState.score > GameState.target;
            if (beaten && !GameState.targetBeaten) { GameState.targetBeaten = true; AudioEngine.play('recipe'); FX.flashEdge('reward', 900, 0.8); this.toast({ icon: 'trophy', title: 'Score beaten', name: this.formatScore(GameState.target), sub: 'You’re in the lead now', kind: 'award' }); }
        }
        this.set('target', GameState.target ? (GameState.targetBeaten ? 'In the lead!' : `Beat ${this.formatScore(GameState.target)}`) : '', (v) => { $('targetEl').textContent = v; $('targetEl').classList.toggle('beaten', GameState.targetBeaten); });
        const bonus = Math.min(50, Math.floor(GameState.combo / 10) * 5);
        this.set('combo', GameState.combo >= 5 ? `${GameState.combo}× combo${bonus ? ` <small>+${bonus}% vitamins</small>` : ''}` : '', (v) => { $('comboEl').innerHTML = v; });
        this.set('comboLeft', GameState.combo >= 5 ? (GameState.activeBoss ? 100 : Math.round(100 - (GameState.comboTimer / GameState.comboDecayTime) * 100)) : 0, (v) => { $('comboTime').style.width = v + '%'; $('comboTime').classList.toggle('low', v < 35); });
        this.set('comboHot', GameState.combo >= 50, (v) => $('comboEl').classList.toggle('hot', v));
        this.set('ult', Math.round(GameState.ult ? 100 - (GameState.ult.t / 2200) * 100 : p.ult), (v) => { $('ultRing').style.strokeDashoffset = 100 - v; });
        this.set('ultOn', p.ult >= 100 && !GameState.ult, (v) => $('ultDial').classList.toggle('ready', v));
        this.set('wpn', p.currentWeapon, (id) => { const w = WEAPON_TYPES[id]; $('weaponIcon').innerHTML = icon(w.icon); $('weaponIcon').style.color = w.color; $('weaponName').textContent = w.name; });
        const part = p.dashes < p.maxDashes ? Math.round((1 - p.dashTimer / p.dashCooldown) * 10) : 0;
        this.set('dash', `${p.dashes}/${p.maxDashes}/${part}`, () => { $('dashPips').innerHTML = Array.from({ length: p.maxDashes }, (_, i) => `<i style="--f:${i < p.dashes ? 100 : i === p.dashes ? part * 10 : 0}%"></i>`).join(''); });

        const s = STAGES[GameState.stageIndex % STAGES.length], jh = GameState.juicingHour;
        const inStage = GameState.phase === 'wave' ? GameState.currentWave % WAVES_PER_STAGE : WAVES_PER_STAGE;
        const fill = GameState.phase === 'wave' ? Math.min(100, Math.round((GameState.waveKills / GameState.waveQuota) * 100)) : 0;
        if (jh.active) {
            this.set('stage', `The Juicing Hour`, (v) => { $('stageName').textContent = v; });
            this.set('track', 'j' + Math.ceil(jh.timer / 1000), () => { $('stageTrack').innerHTML = `<b class="timer">${Math.max(0, Math.ceil(jh.timer / 1000))}s</b>`; });
        } else {
            this.set('stage', `${s.name} <small>${GameState.phase === 'wave' ? `Wave ${GameState.currentWave + 1}` : 'Boss'}</small>`, (v) => { $('stageName').innerHTML = v; });
            this.set('track', inStage + ':' + fill + s.id, () => {
                $('stageTrack').innerHTML = Array.from({ length: WAVES_PER_STAGE }, (_, i) => `<i style="--f:${i < inStage ? 100 : i === inStage ? fill : 0}%"></i>`).join('') + `<span class="${inStage === WAVES_PER_STAGE ? 'on' : ''}">${icon('crown')}</span>`;
            });
        }

        const b = GameState.activeBoss;
        this.set('boss', b ? b.bossName : '', (v) => { $('bossHud').classList.toggle('visible', !!v); if (v) $('bossName').textContent = v; });
        if (b) this.set('bossHp', (Math.max(0, b.hp / b.maxHp) * 100).toFixed(1), (v) => { $('bossBarFill').style.width = v + '%'; $('bossBarGhost').style.width = v + '%'; });

        const fx = FX_ICONS.filter(([k]) => p[k]).map(([, ic, col, label]) => `<span title="${label}" style="color:${col}">${icon(ic)}</span>`).join('')
            + RECIPES.filter((r) => p.recipes.has(r.id)).map((r) => `<span class="recipe" title="${r.name}: ${r.desc}">${icon(r.icon)}</span>`).join('');
        this.set('fx', fx, (v) => { $('activeEffects').innerHTML = v; });
    },

    bossIntro(b) {
        GameState.introHold = 1700;
        const el = $('bossIntro');
        el.querySelector('h2').textContent = b.bossName; el.querySelector('p').textContent = b.title; el.querySelector('small').textContent = 'Boss';
        el.style.setProperty('--c', b.color);
        el.classList.remove('hidden', 'go'); void el.offsetWidth; el.classList.add('go');
        clearTimeout(this.introTimer); this.introTimer = setTimeout(() => el.classList.add('hidden'), 1900);
    },
    wipe() { const w = $('wipe'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); },
    toast(t) { this.toasts.push(t); this.nextToast(); },
    toasts: [],
    nextToast() { // two at a time, so they never wall off the arena
        if (!this.toasts.length || $('toasts').children.length >= 2) return;
        const { icon: ic, title, name, sub = '', kind = '' } = this.toasts.shift();
        const el = document.createElement('div');
        el.className = 'toast ' + kind;
        el.innerHTML = `${icon(ic)}<div><small>${title}</small><b>${name}</b><span>${sub}</span></div>`;
        $('toasts').append(el);
        setTimeout(() => el.classList.add('out'), 3000);
        setTimeout(() => { el.remove(); this.nextToast(); }, 3400);
    },
    showAchievementPopup(a) {
        AudioEngine.play('achievement');
        this.toast({ icon: a.icon, title: 'Achievement', name: a.name, sub: `+${a.reward} Essence`, kind: 'award' });
    },

    // ─── In-run screens go through one queue, so none is ever lost ──────────
    queueModal(m) { this.queue.push(m); if (!this.open) this.nextModal(); },
    nextModal() {
        if (!GameState.gameActive || !this.queue.length) return;
        const m = this.open = this.queue.shift();
        GameState.paused = true; GameState.mouse.down = false;
        this.openedAt = performance.now();
        if (m.type === 'victory') return this.showVictory();
        if (m.type === 'event') this.showEvent(); else { this.rollCards(); this.renderCards(true); }
        this.show('viewUpgrade');
    },
    closeModal() {
        this.open = null; this.choices = [];
        this.show(null);
        this.updateHud();
        if (this.queue.length) { this.nextModal(); return; }
        GameState.paused = false;
        const p = GameState.player;
        p.invincibilityTimer = Math.max(p.invincibilityTimer, 900); // a moment to find your feet
    },

    /** The same seed offers the same rolls for each pick; what's left to choose from depends on your build. */
    rollCards() {
        const m = this.open;
        m.n ??= GameState.nth('pick:' + m.type); m.rolls = (m.rolls || 0) + 1;
        seeded(`pick:${m.type}:${m.n}:${m.rolls}`, () => this.dealCards());
    },
    dealCards() {
        const p = GameState.player, type = this.open.type;
        let n = type === 'boss' ? 3 : p.upgradeChoices;
        if (GameState.mutatorEffects.limitedUpgrades) n = Math.min(n, 2);
        const visible = UPGRADES.filter((u) => !u.isVisible || u.isVisible(p));
        const luck = GameState.mutatorEffects.doubleMythic ? 2 : 1, late = Math.min(0.06, GameState.currentWave * 0.004);
        const odds = type === 'boss' ? { Mythic: 0.14 * luck, Legendary: 1 } : type === 'rare' ? { Mythic: 0.03 * luck, Legendary: 0.2, Rare: 1 } : { Mythic: 0.012 * luck, Legendary: (0.06 + late) * luck, Rare: 0.3 + late };
        this.choices = [];
        for (let i = 0; i < n; i++) {
            let roll = random(), rarity = 'Common';
            for (const r of ['Mythic', 'Legendary', 'Rare']) { if (roll < (odds[r] || 0)) { rarity = r; break; } roll -= odds[r] || 0; }
            // Fall back to a neighbouring rarity rather than showing an empty slot
            const order = [rarity, 'Rare', 'Common', 'Legendary', 'Mythic'];
            // Dealt from one shuffled deck, so on a seed two different builds still see mostly the same cards
            const deck = shuffled(UPGRADES), noWeapon = random() < 0.6 || this.choices.some((k) => k.weapon);
            for (const r of order) {
                const card = deck.find((u) => u.rarity === r && visible.includes(u) && !this.choices.includes(u) && !(u.weapon && noWeapon));
                if (card) { this.choices.push(card); break; }
            }
        }
    },
    renderCards(fresh) {
        const type = this.open.type, p = GameState.player;
        $('upgradeTitle').textContent = type === 'boss' ? 'Secret sauce' : type === 'rare' ? 'Concentrate' : 'Level ' + (p.level - this.queue.filter((q) => q.type === 'level').length);
        $('upgradeSub').textContent = type === 'boss' ? 'The boss dropped something special' : 'Pick a part for your blender';
        $('upgradeCards').innerHTML = this.choices.map((u, i) => {
            const owned = p.upgradeHistory[u.name]?.count || 0;
            const recipe = RECIPES.find((r) => r.needs.includes(u.id) && !p.recipes.has(r.id));
            const other = recipe && UPGRADES.find((k) => k.id === recipe.needs.find((n) => n !== u.id));
            const completes = recipe && other && p.owns(other.id) && !p.owns(u.id);
            return `<button class="card ${u.rarity.toLowerCase()}" data-act="choose" data-i="${i}" style="--c:${RARITY[u.rarity]};--i:${fresh ? i : 0}">
                <kbd>${i + 1}</kbd><span class="card-icon">${icon(u.icon)}</span>
                <small>${u.rarity}${owned ? ` · have ${owned}` : ''}</small><h3>${u.name}</h3><p>${u.desc}</p>
                ${recipe ? `<div class="hint ${completes ? 'yes' : ''}">${icon('bottle')}${completes ? `Completes ${recipe.name}!` : `${recipe.name}: needs ${other.name}`}</div>` : ''}</button>`;
        }).join('');
        const skip = type === 'boss' ? 2 : 1;
        $('upgradeControls').innerHTML = `<button class="btn ghost" data-act="reroll" ${p.rerolls > 0 ? '' : 'disabled'}>${icon('dice')}Re-roll (${p.rerolls}) <kbd>R</kbd></button><button class="btn ghost" data-act="skip">Skip for +${skip} re-roll${skip > 1 ? 's' : ''}</button>`;
    },
    showEvent() {
        const e = this.event = seeded(`event:${GameState.nth('event')}`, () => pick(RANDOM_EVENTS));
        $('upgradeTitle').textContent = e.title; $('upgradeSub').textContent = e.desc;
        $('upgradeCards').innerHTML = e.options.map((o, i) => `<button class="card event" data-act="choose" data-i="${i}" style="--c:#c77dff;--i:${i}"><kbd>${i + 1}</kbd><span class="card-icon">${icon(o.icon)}</span><h3>${o.label}</h3><p>${o.sublabel}</p></button>`).join('');
        $('upgradeControls').innerHTML = '';
    },
    choose(i) {
        // Ignore a click that was meant as a shot when the screen popped up
        if (!this.open || performance.now() - this.openedAt < 280) return;
        const p = GameState.player;
        if (this.open.type === 'event') { const o = this.event.options[i]; if (!o) return; o.apply(p); p.checkRecipes(); } else { const u = this.choices[i]; if (!u) return; p.gainUpgrade(u); }
        const got = this.open.type === 'event' ? null : this.choices[i];
        AudioEngine.play('upgrade');
        FX.pulse(p, got ? RARITY[got.rarity] : SIGNAL.reward, { to: 150, ms: 600, width: 11 });
        if (got) FX.text(p.x, p.y - 66, got.name, RARITY[got.rarity], 30, 1500);
        this.closeModal();
    },
    reroll() {
        const p = GameState.player;
        if (!this.open || !['level', 'boss', 'rare'].includes(this.open.type)) return;
        if (p.rerolls <= 0) return AudioEngine.play('ui_error');
        p.rerolls--; AudioEngine.play('ui_click'); this.rollCards(); this.renderCards(true);
    },
    skip() { GameState.player.rerolls += this.open.type === 'boss' ? 2 : 1; AudioEngine.play('ui_back'); this.closeModal(); },
    /** Keyboard in the choice screens; true if the key was used. */
    modalKey(key) {
        if (!this.open || this.open.type === 'victory') return false;
        if (/^[1-9]$/.test(key)) { this.choose(Number(key) - 1); return true; }
        if (key === 'r') { this.reroll(); return true; }
        return false;
    },
    showVictory() {
        runAchievementCheck();
        this.panel('Juice overflow!', `<div class="centered"><img src="${portrait('boss', '#e0246e', 200)}" alt=""><p>You outlasted the Juicing Hour. The blender is full.</p><p>Bottle it now, or keep going: arenas repeat, fruit get tougher and nothing ends until you do.</p></div>`,
            { footer: `<button class="btn" data-act="cashOut">Finish run</button><button class="btn alt" data-act="endless">Keep blending (endless)</button>` });
    },

    // ─── Pause ──────────────────────────────────────────────────────────────
    togglePause() {
        if (!GameState.gameActive || this.open) return;
        GameState.paused = !GameState.paused;
        if (GameState.paused) this.renderPause('stats'); else this.show(null);
    },
    renderPause(tab) {
        const p = GameState.player, w = WEAPON_TYPES[p.currentWeapon], dmg = p.shotDamage(), shots = p.shotsPerAttack();
        const row = (k, v) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`;
        let body, cls = '';
        if (tab === 'stats') {
            cls = 'grid-2';
            const pct = (v) => Math.round(v * 100) + '%';
            body = `<div><h4>${w.name}</h4>${row('Damage per shot', dmg.toFixed(dmg < 20 ? 1 : 0))}${row('Shots', w.isBeam ? 'Beam' : shots)}${row('Estimated DPS', nf(dmg * shots * (1000 / w.fireDelay) * p.fireRate()))}${row('Fire rate', pct(p.fireRateMult))}${row('Pierce', w.returns ? 'All' : (w.pierce || 0) + p.bonusPierce)}${row('Bounces', p.bounces)}${row('Critical chance', pct(p.critChance))}
                <h4>Blender</h4>${row('Move speed', pct(p.speedMult))}${row('Damage taken', pct(Math.max(0.5, p.armorMult)))}${row('Evasion', pct(p.evasion))}${row('Regeneration', p.regen.toFixed(1) + ' HP/s')}${row('Re-rolls', p.rerolls)}</div>
                <div><h4>Installed parts</h4>${this.partsHtml(p.upgradeHistory)}${GameState.activeCurse ? `<h4>Modifiers</h4>${row('Curse', GameState.activeCurse.name)}` : ''}${GameState.activeBlessing ? row('Blessing', GameState.activeBlessing.name) : ''}${GameState.isDailyChallenge ? '' : row('Seed', GameState.seed)}${GameState.even ? row('Even start', 'On') : ''}</div>`;
        } else if (tab === 'recipes') { body = this.recipeList(p); cls = 'grid-2'; } else body = this.settingsHtml(false);
        const tabs = [['stats', 'Stats'], ['recipes', 'Recipes'], ['settings', 'Settings']].map(([id, l]) => `<button class="tab ${id === tab ? 'on' : ''}" data-act="tab" data-tab="${id}">${l}</button>`).join('');
        this.panel('Paused', body, { extra: `<div class="tabs">${tabs}</div>`, cls, footer: `<button class="btn" data-act="resume">Resume</button><button class="btn ghost" data-act="quit">End run</button>` });
        if (tab === 'settings') this.bindSettings();
    },
    partsHtml(history) {
        const order = ['Mythic', 'Legendary', 'Rare', 'Common'];
        const list = Object.entries(history).sort((a, b) => order.indexOf(a[1].rarity) - order.indexOf(b[1].rarity) || b[1].count - a[1].count);
        return list.length ? list.map(([name, u]) => `<div class="part" title="${u.desc}" style="--c:${RARITY[u.rarity]}">${icon(u.icon)}<span>${name}</span><b>${u.count > 1 ? '×' + u.count : ''}</b></div>`).join('') : '<p class="muted">Nothing yet. Level up to add parts.</p>';
    },
    recipeList(p) {
        const name = (id) => UPGRADES.find((u) => u.id === id);
        return RECIPES.map((r) => `<div class="recipe-card ${p?.recipes.has(r.id) ? 'done' : ''}"><h4>${icon(r.icon)}${r.name}</h4><p>${r.desc}</p><div class="needs">${r.needs.map((n) => `<span class="${p?.owns(n) ? 'have' : ''}">${icon(name(n).icon)}${name(n).name}</span>`).join('<i>+</i>')}</div></div>`).join('');
    },

    // ─── Settings ───────────────────────────────────────────────────────────
    settingsHtml(menu) {
        const toggle = (k, label, sub) => `<label class="setting"><span>${label}<small>${sub}</small></span><input type="checkbox" class="switch" data-setting="${k}" ${Settings.get(k) ? 'checked' : ''}></label>`;
        const range = (k, label) => `<label class="setting"><span>${label}</span><input type="range" min="0" max="100" data-setting="${k}" value="${Math.round(Settings.get(k) * 100)}"></label>`;
        return range('masterVolume', 'Master volume') + range('sfxVolume', 'Sound effects') + range('musicVolume', 'Music')
            + toggle('customCursor', 'Fruit Shoot cursor', 'Turn off to use your normal mouse pointer') + range('cursorSize', 'Cursor size') + toggle('cursorEffects', 'Cursor effects', 'Rings and hit marks around your aim, stronger when the screen is busy')
            + toggle('screenShake', 'Screen shake', 'Shake on big hits') + toggle('damageNumbers', 'Damage numbers', 'Show damage on fruit')
            + toggle('autoFire', 'Auto-fire', 'Shoot without holding the button') + toggle('playerGauges', 'Status around the blender', 'Dash, Purée and power-up timers at your feet') + toggle('screenFlashes', 'Edge flashes', 'Tint the screen’s edge on big moments') + toggle('cameraLead', 'Camera leads the cursor', 'See further where you aim')
            + (menu ? `<div class="setting danger"><span>Erase ${esc(Profiles.active.name)}’s progress<small>Upgrades, weapons, achievements and history. Other profiles aren’t affected</small></span><button class="btn ghost" data-act="wipeProfile" data-id="${Profiles.activeId}">Erase</button></div>` : '');
    },
    bindSettings() {
        $('panelBody').querySelectorAll('[data-setting]').forEach((el) => el.addEventListener('input', () => {
            Settings.set(el.dataset.setting, el.type === 'checkbox' ? el.checked : el.value / 100);
            AudioEngine.applyVolume(); Cursor.apply();
            if (el.type === 'checkbox') AudioEngine.play('ui_click');
        }));
    },

    // ─── Profiles ───────────────────────────────────────────────────────────
    renderProfiles() {
        const card = (p) => {
            const d = Profiles.read('progress', p.id), on = p.id === Profiles.activeId;
            const info = d?.totalRuns ? `${nf(d.totalRuns)} run${d.totalRuns === 1 ? '' : 's'} · best wave ${d.highestWave || 0} · ${nf(d.essence || 0)} Essence` : 'New save';
            const btn = (act, label) => `<button class="link" data-act="${act}" data-id="${p.id}">${label}</button>`;
            return `<div class="profile ${on ? 'on' : ''}"><img src="${face(p.avatar)}" alt=""><div><h4>${esc(p.name)}</h4><p>${info}</p>
                <div class="links">${btn('editProfile', 'Edit')}${btn('wipeProfile', 'Erase progress')}${Profiles.list.length > 1 ? btn('deleteProfile', 'Delete') : ''}</div></div>
                ${on ? '<em>Playing</em>' : `<button class="btn" data-act="useProfile" data-id="${p.id}">Play</button>`}</div>`;
        };
        this.panel('Who’s playing?', Profiles.list.map(card).join(''), { extra: `<div class="wallet">${Profiles.list.length} / ${MAX_PROFILES}</div>`, cls: 'profiles',
            footer: this.backButton() + `<button class="btn alt" data-act="editProfile" ${Profiles.list.length >= MAX_PROFILES ? 'disabled' : ''}>New profile</button>` });
    },
    renderProfileForm(id) {
        const p = Profiles.list.find((k) => k.id === id), used = Profiles.list.map((k) => k.avatar);
        const pic = this.formAvatar = p ? p.avatar : AVATARS.find((a) => !used.includes(a)) || AVATARS[0];
        this.panel(p ? 'Edit profile' : 'New profile', `<label class="name-field"><span>Name</span><input id="profileName" type="text" maxlength="${MAX_NAME}" autocomplete="off" spellcheck="false" placeholder="Player ${Profiles.list.length + 1}" value="${p ? esc(p.name) : ''}"></label>
            <h4 class="sub">Picture</h4><div class="avatars">${AVATARS.map((a) => `<button class="${a === pic ? 'on' : ''}" aria-pressed="${a === pic}" aria-label="${ENEMY_TYPES.find((e) => e.id === a).name}" data-act="pickAvatar" data-id="${a}"><img src="${face(a)}" alt=""></button>`).join('')}</div>`,
        { footer: `<button class="btn ghost" data-act="profiles">${icon('back')}Back</button><button class="btn" id="saveProfile" data-act="saveProfile" ${p ? `data-id="${p.id}"` : ''}>${p ? 'Save' : 'Create and play'}</button>` });
        $('profileName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('saveProfile').click(); });
        $('profileName').focus();
    },

    // ─── Before a run ───────────────────────────────────────────────────────
    showClassSelect() {
        const run = this.setup, unlocked = run.even ? Object.keys(WEAPON_TYPES) : Progression.data.unlockedWeapons;
        let sel = CLASSES.find((k) => k.id === ((run.even && run.classId) || Progression.data.selectedClass)) || CLASSES[0];
        if (sel.requiresWeapon && !unlocked.includes(sel.requiresWeapon)) sel = CLASSES[0];
        const cards = CLASSES.map((k) => {
            const locked = k.requiresWeapon && !unlocked.includes(k.requiresWeapon);
            return `<button class="pick ${k === sel ? 'on' : ''}" data-act="pickClass" data-id="${k.id}" ${locked ? 'disabled' : ''}>${icon(locked ? 'lock' : k.icon)}<h4>${k.name}</h4><p>${k.desc}</p>${locked ? `<em>Unlock ${WEAPON_TYPES[k.requiresWeapon].name} in the shop</em>` : ''}</button>`;
        }).join('');
        const fixed = sel.requiresWeapon, cur = fixed ? sel.weapon : (run.even && run.weapon) || Progression.data.selectedWeapon;
        const guns = UNLOCKABLE_WEAPONS.map((w) => { const t = WEAPON_TYPES[w.id], own = unlocked.includes(w.id); return `<button class="gun ${w.id === cur ? 'on' : ''}" data-act="pickWeapon" data-id="${w.id}" title="${t.desc}" ${!own || fixed ? 'disabled' : ''} style="--c:${t.color}">${icon(own ? t.icon : 'lock')}<span>${t.name}</span></button>`; }).join('');
        this.panel('Choose your style', `<div class="picks">${cards}</div><h4 class="sub">Starting weapon${fixed ? ` <small>${sel.name} always starts with ${WEAPON_TYPES[sel.weapon].name}</small>` : ''}</h4><div class="guns">${guns}</div>`,
            { extra: run.seeded ? `<div class="wallet">${icon('dice')}${run.seed}</div>` : '', footer: (run.seeded ? `<button class="btn ghost" data-act="seedForm">${icon('back')}Back</button>` : this.backButton()) + `<button class="btn" data-act="modifiers">Next</button>` });
        if (run.even) { run.classId = sel.id; run.weapon = cur; } else Progression.data.selectedClass = sel.id;
    },
    showModifiers() {
        seededBy(this.setup.seed, 'offer', () => { this.offeredCurse = pick(CURSES); this.offeredBlessings = shuffled(BLESSINGS).slice(0, 3); });
        GameState.activeCurse = null; GameState.activeBlessing = this.offeredBlessings[0];
        this.renderModifiers();
    },
    renderModifiers() {
        const k = this.offeredCurse, on = !!GameState.activeCurse;
        this.panel('Blessing and curse', `<h4 class="sub">Choose a blessing</h4><div class="picks three">${this.offeredBlessings.map((b) => `<button class="pick good ${GameState.activeBlessing === b ? 'on' : ''}" data-act="pickBlessing" data-id="${b.id}">${icon(b.icon)}<h4>${b.name}</h4><p>${b.desc}</p></button>`).join('')}</div>
            <h4 class="sub">${this.setup.seeded ? 'Take a curse, just for the challenge?' : 'Take a curse for +25% Essence?'}</h4><button class="pick bad wide ${on ? 'on' : ''}" data-act="toggleCurse" aria-pressed="${on}">${icon(k.icon)}<div><h4>${k.name}</h4><p>${k.desc}</p></div><em>${on ? 'Accepted' : 'Declined'}</em></button>`,
        { footer: `<button class="btn ghost" data-act="classes">${icon('back')}Back</button><button class="btn" data-act="play">Start blending</button>` });
    },
    // ─── Seeded runs ────────────────────────────────────────────────────────
    renderSeedForm(run) {
        this.setup = { ...run, seeded: true };
        this.panel('Seeded run', `<p class="lead">The same seed gives the same arenas, fruit, bosses and upgrade offers. Replay one, or race a friend on it. Seeded runs are just for the score: they don’t give Essence, achievements or records.</p>
            <label class="name-field"><span>Seed or challenge code</span><input id="seedInput" type="text" autocomplete="off" spellcheck="false" maxlength="300" placeholder="Type any word, or paste a code" value="${this.setup.seed}"></label><div id="seedInfo"></div>`,
        { footer: this.backButton() + `<button class="btn alt" data-act="randomSeed">${icon('dice')}Random</button><button class="btn" id="seedNext" data-act="seedNext">Next</button>` });
        const box = $('seedInput');
        box.addEventListener('input', () => {
            const got = readCode(box.value), run = this.setup;
            if (got.target !== undefined) { Object.assign(run, got); box.value = got.seed; } // a challenge brings its own rules
            else if (got.seed !== run.seed) { run.seed = got.seed; run.target = 0; }
            this.renderSeedInfo();
        });
        box.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('seedNext').click(); });
        this.renderSeedInfo(); box.focus();
    },
    renderSeedInfo() {
        const run = this.setup, board = run.seed ? this.seedBoard(run.seed, run.even) : [];
        $('seedNext').disabled = !run.seed;
        $('seedInfo').innerHTML = `${run.target ? `<div class="reward">${icon('target')}Challenge accepted: beat ${this.formatScore(run.target)}</div>` : ''}
            <label class="setting"><span>Even start<small>Shop upgrades are off, and every class and weapon is open, so everyone starts equal</small></span><input type="checkbox" class="switch" data-act="toggleEven" ${run.even ? 'checked' : ''}></label>
            ${board.length ? `<h4 class="sub">Best on this seed <small>${run.even ? 'Even start' : 'With shop upgrades'}</small></h4>${this.boardHtml(board)}` : ''}`;
    },
    /** Every profile's best on a seed, highest first. */
    seedBoard(seed, even) {
        const key = seedKey(seed, even);
        return Profiles.list.map((p) => ({ p, best: (p.id === Profiles.activeId ? Progression.data : Profiles.read('progress', p.id))?.seedBests?.[key] })).filter((r) => r.best).sort((a, b) => b.best.score - a.best.score);
    },
    boardHtml(board) {
        return board.map(({ p, best }, i) => `<div class="rank ${p.id === Profiles.activeId ? 'me' : ''}"><b>${i + 1}</b><img src="${face(p.avatar)}" alt=""><span>${esc(p.name)}<small>${(CLASSES.find((k) => k.id === best.classId) || CLASSES[0]).name} · wave ${best.wave}${best.victory ? ' · won' : ''}</small></span><b>${this.formatScore(best.score)}</b></div>`).join('');
    },
    showDaily() {
        const ch = DailyChallengeManager.getTodaysChallenge(), done = DailyChallengeManager.isTodayCompleted(), d = String(ch.date);
        const date = new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6)).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
        this.panel('Daily challenge', `<p class="lead">${date}. Everyone gets the same rules, arenas and fruit today.</p>${ch.mutators.map((m) => `<div class="mutator"><b>${m.name}</b><span>${m.desc}</span></div>`).join('')}
            <div class="reward ${done ? 'done' : ''}">${icon(done ? 'check' : 'essence')}${done ? `Reward collected. Best yield: ${this.formatScore(DailyChallengeManager.getTodaysBestScore())}` : `Beat the first boss to earn +${ch.bonusEssence} Essence`}</div>`,
        { footer: this.backButton() + `<button class="btn alt" data-act="playDaily">Start daily</button>` });
    },

    // ─── Shop ───────────────────────────────────────────────────────────────
    renderShop() {
        const d = Progression.data, have = d.essence;
        const item = ({ kind, id, ic, name, desc, level, max, cost, block = '', color = '#ff9f1c' }) => {
            const maxed = level >= max, can = !maxed && !block && have >= cost;
            return `<div class="item ${maxed ? 'maxed' : can ? 'can' : ''}" style="--c:${color}">${icon(ic)}<div><h4>${name}</h4><p>${block || desc}</p>${max > 1 ? `<div class="levels">${Array.from({ length: max }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('')}</div>` : ''}</div>
                <button data-act="buy" data-kind="${kind}" data-id="${id}" ${can ? '' : 'disabled'}>${maxed ? icon('check') : `${nf(cost)}${icon('essence')}`}</button></div>`;
        };
        const perms = PERMANENT_UPGRADES.map((u) => {
            const level = d.permanentUpgrades[u.id] || 0, need = u.requires && !(d.permanentUpgrades[u.requires] >= 1);
            return item({ kind: 'perm', id: u.id, ic: u.icon, name: u.name, desc: u.desc, level, max: u.maxLevel, cost: Progression.getUpgradeCost(u.id), block: need ? `Needs ${PERMANENT_UPGRADES.find((k) => k.id === u.requires).name}` : '' });
        }).join('');
        const guns = UNLOCKABLE_WEAPONS.filter((w) => w.id !== 'default').map((w) => { const t = WEAPON_TYPES[w.id]; return item({ kind: 'weapon', id: w.id, ic: t.icon, name: t.name, desc: t.desc, level: d.unlockedWeapons.includes(w.id) ? 1 : 0, max: 1, cost: w.cost, color: t.color }); }).join('');
        const maxed = PERMANENT_UPGRADES.filter((u) => (d.permanentUpgrades[u.id] || 0) >= u.maxLevel).length;
        const extra = d.prestige > 0 ? PRESTIGE_UPGRADES.map((u) => { const level = d.prestigeUpgrades?.[u.id] || 0; return item({ kind: 'prestige', id: u.id, ic: u.icon, name: u.name, desc: u.desc, level, max: u.maxLevel, cost: u.cost * (level + 1) * 200, color: '#ffd23f', block: d.prestige < u.prestige ? `Needs prestige ${u.prestige}` : '' }); }).join('') : '';
        this.panel('Shop', `<h4 class="sub">Permanent upgrades</h4><div class="items">${perms}</div><h4 class="sub">Weapons <small>Start with them, or find them in a run</small></h4><div class="items">${guns}</div>
            <h4 class="sub">Second press${d.prestige ? ` <small>Prestige ${d.prestige}</small>` : ''}</h4><div class="prestige"><p>${Progression.canPrestige() ? 'Everything is maxed. Press again to reset upgrades and unlock prestige parts.' : 'Max every permanent upgrade to prestige.'}</p><div class="meter"><i style="width:${(maxed / PERMANENT_UPGRADES.length) * 100}%"></i></div><button class="btn alt" data-act="prestige" ${Progression.canPrestige() ? '' : 'disabled'}>Prestige</button></div><div class="items">${extra}</div>`,
        { extra: `<div class="wallet">${icon('essence')}${nf(have)}</div>`, footer: this.backButton() });
    },
    renderAchievements() {
        const got = Progression.data.achievements, n = ACHIEVEMENTS.filter((a) => got[a.id]).length;
        this.panel('Achievements', [...ACHIEVEMENTS].sort((a, b) => !!got[b.id] - !!got[a.id]).map((a) => `<div class="ach ${got[a.id] ? 'got' : ''}">${icon(got[a.id] ? a.icon : 'lock')}<div><h4>${a.name}</h4><p>${a.desc}</p></div><b>${got[a.id] ? icon('check') : `+${a.reward}`}</b></div>`).join(''), { extra: `<div class="wallet">${n} / ${ACHIEVEMENTS.length}</div>`, footer: this.backButton(), cls: 'grid-2' });
    },
    renderBestiary() {
        const seen = Progression.data.enemyEncounters || {}, kills = Progression.data.enemyKills || {};
        const card = (e, tip, boss) => { const known = seen[e.id] || kills[e.id]; return `<div class="beast ${known ? '' : 'unknown'} ${boss ? 'boss' : ''}"><img src="${portrait(e.id, e.color, 128)}" alt=""><h4>${known ? e.name : '???'}</h4><p>${known ? tip : 'Not met yet'}</p>${known ? `<small>${nf(kills[e.id] || 0)} juiced</small>` : ''}</div>`; };
        const n = [...ENEMY_TYPES, ...BOSS_INFO].filter((e) => seen[e.id] || kills[e.id]).length;
        this.panel('Bestiary', BOSS_INFO.map((b) => card(b, b.title + '.', true)).join('') + ENEMY_TYPES.map((e) => card(e, e.tip)).join(''), { extra: `<div class="wallet">${n} / ${ENEMY_TYPES.length + BOSS_INFO.length}</div>`, footer: this.backButton(), cls: 'beasts' });
    },
    renderHistory() {
        const d = Progression.data, runs = d.runHistory || [];
        const totals = `<div class="totals">${[['Runs', nf(d.totalRuns)], ['Fruit juiced', nf(d.totalKills)], ['Best yield', this.formatScore(d.highestScore)], ['Best wave', d.highestWave || 0], ['Best combo', nf(d.bestCombo) + '×']].map(([k, v]) => `<div><b>${v}</b><small>${k}</small></div>`).join('')}</div>`;
        this.panel('Run history', totals + (runs.length ? runs.map((r) => { const cls = CLASSES.find((k) => k.id === r.classId) || CLASSES[0]; return `<div class="run">${icon(cls.icon)}<div><h4>${this.formatScore(r.score)}${r.victory ? ' <em>Won</em>' : ''}${r.forScore ? ' <em class="tag">Seeded</em>' : ''}</h4><p>${cls.name} · level ${r.level} · wave ${r.wave ?? '?'} · ${nf(r.kills)} kills · ${r.bossKills} boss${r.bossKills === 1 ? '' : 'es'} · ${clock(r.playtime)}</p></div><small>${r.seed ? `<button class="link" data-act="replaySeed" data-seed="${esc(r.seed)}" data-even="${r.even ? 1 : 0}">${esc(r.seed)}</button>` : ''}${new Date(r.date).toLocaleDateString()}</small></div>`; }).join('') : '<p class="muted">No runs yet.</p>'), { footer: this.backButton() });
    },

    // ─── End of a run ───────────────────────────────────────────────────────
    gameOver(victory, quit = false) {
        if (GameState.runStats.runOver) return;
        const s = GameState.runStats, p = GameState.player;
        s.runOver = true; victory = victory || s.victory;
        GameState.gameActive = false; GameState.paused = false; GameState.ult = null;
        this.queue = []; this.open = null;
        runAchievementCheck();
        Music.setIntense(false);
        if (!victory && !quit) { AudioEngine.play('game_over'); GameState.player.hp = 0; }

        let daily = 0;
        if (GameState.isDailyChallenge && s.bossKills >= 1 && DailyChallengeManager.completeChallenge(GameState.score)) {
            daily = DailyChallengeManager.getTodaysChallenge().bonusEssence;
            Progression.data.essence += daily; Progression.data.totalEssence += daily;
        }
        const time = Math.floor(GameState.time / 1000);
        const { essence, prevBest } = Progression.endRun(GameState.score, p.level, s.kills, s.bossKills, GameState.maxCombo, time, {
            wave: GameState.currentWave, classId: GameState.classId, seed: GameState.isDailyChallenge ? null : GameState.seed, even: GameState.even, forScore: GameState.forScore, curseId: GameState.activeCurse?.id || null, blessingId: GameState.activeBlessing?.id || null,
            damageDealt: Math.round(s.damageDealt), damageTaken: s.damageTaken, eliteKills: s.eliteKills, victory,
        });
        this.summary = { victory, quit, daily, essence, prevBest, time };
        setTimeout(() => { if (!GameState.gameActive) { $('hud').classList.add('hidden'); this.toasts = []; $('toasts').innerHTML = ''; this.renderSummary('summary'); } }, victory || quit ? 100 : 1500);
    },
    renderSummary(tab) {
        const m = this.summary, s = GameState.runStats, p = GameState.player, best = m.prevBest;
        const cell = (k, v, isBest) => `<div class="cell"><small>${k}</small><b>${v}</b>${isBest && !GameState.forScore ? '<em>Best</em>' : ''}</div>`;
        const list = (items) => `<div class="parts">${items}</div>`;
        const body = tab === 'build' ? this.damageHtml() + `<h4 class="sub">Parts</h4>${list(this.partsHtml(p.upgradeHistory))}` + (p.recipes.size ? `<h4 class="sub">Recipes</h4>${list(RECIPES.filter((r) => p.recipes.has(r.id)).map((r) => `<div class="part" style="--c:#c77dff">${icon(r.icon)}<span>${r.name}</span></div>`).join(''))}` : '')
            : this.runCardHtml() + `<div class="cells">${cell('Yield', this.formatScore(GameState.score), GameState.score > best.score)}${cell('Time', clock(m.time))}${cell('Level', p.level, p.level > best.level)}${cell('Waves', GameState.currentWave, GameState.currentWave > best.wave)}${cell('Fruit juiced', nf(s.kills))}${cell('Bosses', s.bossKills)}${cell('Best combo', GameState.maxCombo + '×', GameState.maxCombo > best.combo)}${cell('Damage dealt', short(s.damageDealt))}${cell('Damage taken', nf(s.damageTaken))}</div>
               ${s.achievements.length ? `<div class="earned"><small>New achievements</small>${s.achievements.map((a) => `<span title="${a.desc}">${icon(a.icon)}${a.name}</span>`).join('')}</div>` : ''}${GameState.forScore ? '<p class="for-score">Seeded runs are just for the score: no Essence, achievements or records.</p>' : `<div class="payout"><div>${icon('essence')}<b>+${nf(m.essence + s.achievementEssence + m.daily)}</b> Essence</div><small>${GameState.currentWave < PAID_WAVE && !s.achievementEssence ? 'Reach the first boss to earn Essence' : [GameState.currentWave < PAID_WAVE ? 'Reach the first boss to earn Essence from the run itself' : `Run +${m.essence}${GameState.activeCurse ? ' (cursed ×1.25)' : ''}`, s.achievementEssence ? `Achievements +${s.achievementEssence}` : '', m.daily ? `Daily +${m.daily}` : ''].filter(Boolean).join(' · ')}</small></div>`}${GameState.isDailyChallenge ? '' : this.seedRowHtml()}`;
        const tabs = [['summary', 'Summary'], ['build', 'Build']].map(([id, l]) => `<button class="tab ${id === tab ? 'on' : ''}" data-act="summaryTab" data-tab="${id}">${l}</button>`).join('');
        const again = GameState.isDailyChallenge ? 'daily' : 'newRun';
        this.panel(m.victory ? 'Juice overflow!' : m.quit ? 'Run ended' : 'Blender broken', body, { extra: `<div class="tabs">${tabs}</div>`, footer: `<button class="btn ghost" data-act="menu">Menu</button><button class="btn ghost" data-act="shop">${icon('cart')}Shop</button><button class="btn" data-act="${again}">Play again</button>` });
    },
    /** The seed, a code to send, and how this run ranks among the profiles here. */
    seedRowHtml() {
        const { seed, even, target, score } = GameState, board = this.seedBoard(seed, even), done = GameState.currentWave >= 1;
        const verdict = target && done ? (score > target ? `<em class="won">Beat the ${this.formatScore(target)} target</em>` : `<em>${this.formatScore(target - score)} short of the target</em>`) : '';
        return `<div class="seed-row">${icon('dice')}<div><small>Seed${even ? ' · even start' : ''}</small><b>${seed}</b></div>${verdict}
            <button class="btn ghost" data-act="replaySeed" data-seed="${seed}" data-even="${even ? 1 : 0}">Same seed</button>${done ? '<button class="btn alt" id="copyBtn" data-act="copyChallenge">Copy challenge</button>' : ''}</div>${board.length > 1 ? this.boardHtml(board) : ''}`;
    },
    /** What ended the run, and what you took into it. */
    runCardHtml() {
        const p = GameState.player, by = p.lastHitBy, m = this.summary;
        let left = '';
        if (p.hp <= 0 && by) {
            const name = typeof by === 'string' ? by : `${by.elite ? by.elite.name + ' ' : ''}${by.bossName || by.config?.name || 'Small fry'}`;
            left = `<div class="killer">${typeof by === 'string' ? icon('skull') : `<img src="${portrait(by.id, by.color, 128)}" alt="">`}<div><small>Defeated by</small><b>${name}</b></div></div>`;
        } else if (m.victory) left = `<div class="killer won">${icon('trophy')}<div><small>Juicing Hour</small><b>Survived</b></div></div>`;
        const cls = CLASSES.find((k) => k.id === GameState.classId) || CLASSES[0], w = WEAPON_TYPES[p.currentWeapon];
        const tag = (ic, label, c) => `<span style="--c:${c}">${icon(ic)}${label}</span>`;
        const load = [tag(cls.icon, cls.name, '#ff9f1c'), tag(w.icon, w.name, w.color)];
        if (GameState.activeBlessing) load.push(tag(GameState.activeBlessing.icon, GameState.activeBlessing.name, '#8be04e'));
        if (GameState.activeCurse) load.push(tag(GameState.activeCurse.icon, GameState.activeCurse.name, '#ff7a8f'));
        return `<div class="run-card">${left}<div class="loadout">${load.join('')}</div></div>`;
    },
    /** Which parts of the build did the work. */
    damageHtml() {
        const src = Object.entries(GameState.runStats.sources).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), total = src.reduce((n, [, v]) => n + v, 0);
        if (!total) return '';
        const label = (k) => (k === 'Weapon' ? WEAPON_TYPES[GameState.player.currentWeapon].name : k === 'Arena' ? 'Barrels and hazards' : k);
        return `<h4 class="sub">Damage dealt <small>${short(total)} in total</small></h4>${src.slice(0, 8).map(([k, v]) => `<div class="dmg-row"><span>${label(k)}</span><div><i style="width:${(v / src[0][1]) * 100}%"></i></div><b>${short(v)}</b><small>${v / total < 0.01 ? '<1' : Math.round((v / total) * 100)}%</small></div>`).join('')}`;
    },
};
