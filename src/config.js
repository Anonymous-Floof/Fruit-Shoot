/* src/config.js — every tunable number and piece of content */
import { GameState } from './state.js';
import { Progression } from './progression.js';

// ─── Starting classes ───────────────────────────────────────────────────────
export const CLASSES = [
    { id: 'juicer', name: 'Juicer', icon: 'blender', desc: 'Balanced. Starts with your chosen weapon and +1 re-roll.', weapon: 'default', apply: (p) => { p.rerolls += 1; } },
    { id: 'pit_sniper', name: 'Pit Sniper', icon: 'target', desc: '+30% damage, −15% move speed. One shot, one pulp.', weapon: 'sniper', requiresWeapon: 'sniper', apply: (p) => { p.dmgMult += 0.3; p.speedMult -= 0.15; } },
    { id: 'seed_storm', name: 'Seed Storm', icon: 'seeds', desc: '+1 projectile, −15% damage. Quantity over quality.', weapon: 'minigun', requiresWeapon: 'minigun', apply: (p) => { p.bonusProjectiles += 1; p.dmgMult -= 0.15; } },
    { id: 'pulp_berserker', name: 'Pulp Berserker', icon: 'fist', desc: '+20% move speed, +30 max HP and triple melee blade damage.', weapon: 'default', apply: (p) => { p.speedMult += 0.2; p.maxHp += 30; p.hp += 30; p.bladeDamage *= 3; } },
    { id: 'zest_wizard', name: 'Zest Wizard', icon: 'flame', desc: '+20% fire rate and starts with Citrus Burn.', weapon: 'laser', requiresWeapon: 'laser', apply: (p) => { p.fireRateMult += 0.2; p.hasBurn = true; } },
];

// ─── Blessings (choose one) and curses (optional, +25% Essence) ────────
export const BLESSINGS = [
    { id: 'fortified', name: 'Fortified', icon: 'heart', desc: '+50 max HP.', apply: (p) => { p.maxHp += 50; p.hp += 50; } },
    { id: 'overcaffeinated', name: 'Overcaffeinated', icon: 'bolt', desc: '+15% move speed and +20% fire rate.', apply: (p) => { p.speedMult += 0.15; p.fireRateMult += 0.2; } },
    { id: 'magnetic', name: 'Magnetic', icon: 'magnet', desc: 'Double pickup range.', apply: (p) => { p.rangeMult *= 2; } },
    { id: 'lucky', name: 'Lucky', icon: 'clover', desc: 'Legendary and Mythic upgrades appear twice as often.', effect: 'doubleMythic' },
    { id: 'head_start', name: 'Head Start', icon: 'arrowUp', desc: 'Choose 2 upgrades before the first wave.', apply: (p) => { p.startPicks += 2; } },
    { id: 'iron_skin', name: 'Iron Skin', icon: 'shield', desc: 'Take 20% less damage.', apply: (p) => { p.armorMult *= 0.8; } },
    { id: 'quick_hands', name: 'Quick Hands', icon: 'dice', desc: '+3 re-rolls.', apply: (p) => { p.rerolls += 3; } },
];

export const CURSES = [
    { id: 'brittle', name: 'Brittle', icon: 'crack', desc: 'Take 25% more damage.', apply: (p) => { p.armorMult *= 1.25; } },
    { id: 'slow_burn', name: 'Slow Burn', icon: 'hourglass', desc: '−15% fire rate.', apply: (p) => { p.fireRateMult -= 0.15; } },
    { id: 'famine', name: 'Famine', icon: 'orb', desc: 'Vitamin orbs are worth 20% less.', apply: (p) => { p.xpMult -= 0.2; } },
    { id: 'ticking', name: 'Ticking', icon: 'hourglass', desc: 'Combos decay twice as fast.', effect: 'halfComboTime' },
    { id: 'pursuit', name: 'Pursuit', icon: 'speed', desc: 'Enemies move 20% faster.', effect: 'pursuit' },
    { id: 'fragile', name: 'Fragile', icon: 'heart', desc: '−30 max HP.', apply: (p) => { p.maxHp = Math.max(20, p.maxHp - 30); p.hp = Math.min(p.hp, p.maxHp); } },
    { id: 'myopic', name: 'Myopic', icon: 'eye', desc: '−40% pickup range.', apply: (p) => { p.rangeMult *= 0.6; } },
];

// ─── Weapons ────────────────────────────────────────────────────────────────
// pierce: extra enemies a shot passes through before upgrades. shake: recoil feel.
export const WEAPON_TYPES = {
    default: { name: 'Standard Blade', icon: 'blade', color: '#ff9f1c', radius: 5, baseDamage: 18, fireDelay: 340, speed: 11, knockback: 2, pierce: 0, sfx: 'shoot_blade', desc: 'Balanced and reliable' },
    sniper: { name: 'Pit Cannon', icon: 'target', color: '#ffb199', radius: 6, baseDamage: 68, fireDelay: 850, speed: 24, knockback: 5, pierce: 2, sfx: 'shoot_sniper', recoil: 7, desc: 'Heavy pits that punch through 3 fruit' },
    minigun: { name: 'Seed Spitter', icon: 'seeds', color: '#7bf1a8', radius: 3.5, baseDamage: 7, fireDelay: 90, speed: 14, knockback: 0.6, pierce: 0, jitter: 0.09, sfx: 'shoot_minigun', recoil: 1.5, desc: 'Rapid fire, low damage' },
    rocket: { name: 'Melon Mortar', icon: 'bomb', color: '#ff5d73', radius: 9, baseDamage: 44, fireDelay: 780, speed: 8.5, knockback: 3, aoe: 115, sfx: 'shoot_rocket', recoil: 6, desc: 'Explodes over a wide area' },
    plasma: { name: 'Zest Blaster', icon: 'zest', color: '#ffe14d', radius: 5.5, baseDamage: 17, fireDelay: 200, speed: 16, knockback: 1, pierce: 0, sfx: 'shoot_plasma', desc: 'Fast, accurate citrus bolts' },
    void: { name: 'Rot Beam', icon: 'rot', color: '#b388ff', radius: 12, baseDamage: 29, fireDelay: 520, speed: 5, knockback: 6, pierce: 5, sfx: 'shoot_void', recoil: 3, desc: 'Slow, heavy globs that shove crowds' },
    shotgun: { name: 'Shotgun Seeds', icon: 'spread', color: '#ff8c42', radius: 4, baseDamage: 12.5, fireDelay: 620, speed: 13, knockback: 3, pierce: 0, pelletCount: 6, spread: 0.13, life: 620, sfx: 'shoot_shotgun', recoil: 6, desc: 'Six pellets at close range' },
    laser: { name: 'Laser Zest', icon: 'beam', color: '#3bf0e4', radius: 5, baseDamage: 6.5, fireDelay: 70, speed: 20, knockback: 0.25, pierce: 1, isBeam: true, sfx: 'shoot_laser', desc: 'A continuous, instant beam' },
    boomerang: { name: 'Boomerang Blade', icon: 'boomerang', color: '#ff9ff3', radius: 11, baseDamage: 30, fireDelay: 820, speed: 11, knockback: 2, pierce: 99, returns: true, maxDistance: 400, sfx: 'shoot_boomerang', desc: 'Cuts through everything, twice' },
};

// ─── Enemies ────────────────────────────────────────────────────────────────
// Which fruit appear when is decided by each stage's pool in STAGES.
export const ENEMY_TYPES = [
    { id: 'basic', name: 'Apple', hp: 32, speed: 1.9, color: '#ff4757', radius: 18, xp: 10, mass: 1, tip: 'Walks straight at you.' },
    { id: 'swarmer', name: 'Grape', hp: 12, speed: 3.0, color: '#9b7bff', radius: 11, xp: 5, mass: 0.5, tip: 'Weak alone. Never alone.' },
    { id: 'carambola', name: 'Carambola', hp: 26, speed: 2.4, color: '#ffc93c', radius: 17, xp: 12, mass: 0.9, behavior: 'zigzag', tip: 'Weaves from side to side.' },
    { id: 'shooter', name: 'Lemon', hp: 38, speed: 1.5, color: '#ffe14d', radius: 19, xp: 18, mass: 1.2, behavior: 'ranged', tip: 'Keeps its distance and spits seeds.' },
    { id: 'fast', name: 'Orange', hp: 28, speed: 3.1, color: '#ff8c1a', radius: 16, xp: 14, mass: 0.8, tip: 'Simply quick.' },
    { id: 'banana', name: 'Banana', hp: 38, speed: 2.9, color: '#ffd93b', radius: 18, xp: 18, mass: 0.9, behavior: 'circle', tip: 'Circles you, then dives in.' },
    { id: 'splitter', name: 'Kumquat', hp: 62, speed: 1.5, color: '#ff7a45', radius: 24, xp: 22, mass: 2, onDeath: 'split', tip: 'Bursts into three grapes.' },
    { id: 'strawberry', name: 'Strawberry', hp: 48, speed: 2.1, color: '#ff3355', radius: 19, xp: 22, mass: 1.1, onDeath: 'seedDrop', tip: 'Sprays seeds when it dies.' },
    { id: 'tank', name: 'Watermelon', hp: 190, speed: 1.0, color: '#3cb95c', radius: 33, xp: 45, mass: 5, tip: 'Slow, wide and stubborn.' },
    { id: 'persimmon', name: 'Persimmon', hp: 62, speed: 1.4, color: '#ff8133', radius: 21, xp: 28, mass: 1.8, behavior: 'gravity', tip: 'Bends your shots toward itself.' },
    { id: 'pineapple', name: 'Pineapple', hp: 110, speed: 1.2, color: '#ffb52e', radius: 26, xp: 40, mass: 3, behavior: 'ringShoot', tip: 'Fires a ring of spikes.' },
    { id: 'kamikaze', name: 'Coconut', hp: 26, speed: 4.6, color: '#8a5a35', radius: 15, xp: 24, mass: 0.6, behavior: 'fuse', tip: 'Lights its fuse up close. Shoot it early!' },
    { id: 'pomegranate', name: 'Pomegranate', hp: 95, speed: 1.7, color: '#d11f45', radius: 25, xp: 36, mass: 2.5, onDeath: 'multiSplit', tip: 'Bursts into five grapes.' },
    { id: 'spectre', name: 'Pear', hp: 70, speed: 2.6, color: '#b9dc4f', radius: 20, xp: 32, mass: 1, behavior: 'phase', tip: 'Fades out; only solid pears can be hit.' },
    { id: 'mango', name: 'Mango', hp: 78, speed: 2.0, color: '#ff6b4a', radius: 23, xp: 34, mass: 1.5, behavior: 'trail', tip: 'Leaves sticky puree behind.' },
    { id: 'guava', name: 'Guava', hp: 66, speed: 1.8, color: '#6fd08c', radius: 20, xp: 34, mass: 1.2, onDeath: 'nest', tip: 'Leaves a grape nest. Shoot the nest too.' },
    { id: 'kiwi', name: 'Kiwi', hp: 48, speed: 2.4, color: '#93d642', radius: 16, xp: 40, mass: 0.7, behavior: 'teleport', tip: 'Blinks close when you run.' },
    { id: 'fig', name: 'Fig', hp: 105, speed: 1.4, color: '#7d5ba6', radius: 22, xp: 48, mass: 1.8, behavior: 'spawn', tip: 'Keeps hatching small figs.' },
    { id: 'hunter', name: 'Blueberry', hp: 125, speed: 3.6, color: '#3a7bff', radius: 22, xp: 65, mass: 1.5, behavior: 'pounce', tip: 'Crouches, then pounces at you.' },
    { id: 'dragonfruit', name: 'Dragonfruit', hp: 140, speed: 2.1, color: '#ff3d86', radius: 26, xp: 60, mass: 2, behavior: 'charge', tip: 'Marks a line, then charges along it.' },
    { id: 'passion_fruit', name: 'Passion Fruit', hp: 95, speed: 1.9, color: '#8e3fb8', radius: 19, xp: 55, mass: 1, behavior: 'mimic', tip: 'Copies how many seeds you fire.' },
    { id: 'durian', name: 'Durian', hp: 210, speed: 1.4, color: '#b5bd3f', radius: 30, xp: 75, mass: 4, behavior: 'reflect', tip: 'Spikes reflect some of your shots.' },
    { id: 'lychee', name: 'Lychee', hp: 105, speed: 2.3, color: '#f0476c', radius: 18, xp: 60, mass: 0.9, behavior: 'shield', tip: 'Raises a shell you can’t break. Wait it out.' },
    { id: 'jackfruit', name: 'Jackfruit', hp: 420, speed: 0.8, color: '#d9a93a', radius: 40, xp: 130, mass: 8, behavior: 'spikeShoot', tip: 'A walking fortress that sheds spikes.' },
    { id: 'rambutan', name: 'Rambutan', hp: 120, speed: 2.0, color: '#ee3b3b', radius: 22, xp: 58, mass: 1.5, behavior: 'shieldBurst', tip: 'May spit thorns when hit.' },
    { id: 'brute', name: 'Blackberry', hp: 620, speed: 0.95, color: '#5a3b7a', radius: 46, xp: 170, mass: 12, tip: 'The biggest thing that isn’t a boss.' },
];
export const ENEMY_BY_ID = Object.fromEntries(ENEMY_TYPES.map((e) => [e.id, e]));
// Only ever summoned, so not in the Bestiary
ENEMY_BY_ID.minifig = { id: 'minifig', hp: 14, speed: 2.8, color: '#7d5ba6', radius: 11, xp: 3, mass: 0.4 };
ENEMY_BY_ID.mini_melon = { id: 'mini_melon', hp: 26, speed: 2.4, color: '#3cb95c', radius: 14, xp: 8, mass: 0.8 };
ENEMY_BY_ID.ember = { id: 'ember', hp: 34, speed: 2.7, color: '#ff5400', radius: 14, xp: 10, mass: 0.7, onDeath: 'seedDrop' };

export const BOSS_INFO = [
    { id: 'melon_monarch', name: 'Melon Monarch', title: 'Heavy is the head that rolls', color: '#3cb95c' },
    { id: 'citrus_king', name: 'Citrus King', title: 'Sour ruler of the countertop', color: '#ff9f1c' },
    { id: 'berry_baron', name: 'Berry Baron', title: 'A gentleman, and several copies of him', color: '#8e44ad' },
    { id: 'prickle_tyrant', name: 'Prickle Pear Tyrant', title: 'He is beneath you', color: '#4caf6d' },
    { id: 'boss', name: 'Dragon Fruit Overlord', title: 'The final ingredient', color: '#e0246e' },
];

// ─── Elite variants ─────────────────────────────────────────────────────────
export const ELITES = [
    { id: 'swift', name: 'Swift', color: '#4cc9f0', speed: 1.45, hp: 2 },
    { id: 'armored', name: 'Armoured', color: '#ced4da', speed: 0.9, hp: 3.6 },
    { id: 'volatile', name: 'Volatile', color: '#ff5400', speed: 1.1, hp: 2.2 },
    { id: 'juicy', name: 'Juicy', color: '#ffd700', speed: 1.1, hp: 2.6 },
];

// ─── Stages: 3 waves each, then the boss ────────────────────────────────────
// pools: [fruit id, weight] added wave by wave within the stage
export const STAGES = [
    {
        id: 'orchard', name: 'The Orchard', sub: 'Bouncy toadstools and fizz barrels', boss: 'melon_monarch',
        floor: ['#2f7d43', '#2a7340'], accent: '#5fae4c', edge: '#17462a', rim: '#6b4226',
        pools: [[['basic', 60], ['swarmer', 25]], [['carambola', 35], ['shooter', 14]], [['splitter', 18], ['fast', 20]]],
    },
    {
        id: 'kitchen', name: 'The Countertop', sub: 'Mind the hobs. They cycle on and off', boss: 'citrus_king',
        floor: ['#c9b79a', '#bda988'], accent: '#a58f6c', edge: '#55402c', rim: '#e8dcc6',
        pools: [[['fast', 40], ['shooter', 25], ['strawberry', 30], ['swarmer', 20]], [['banana', 28], ['persimmon', 14]], [['tank', 12], ['pineapple', 12]]],
    },
    {
        id: 'freezer', name: 'The Deep Freeze', sub: 'Slippery ice and falling icicles', boss: 'berry_baron',
        floor: ['#8fc4dd', '#84bad5'], accent: '#c8ecf8', edge: '#2d5a7a', rim: '#e6f7ff',
        pools: [[['swarmer', 35], ['spectre', 25], ['strawberry', 20], ['banana', 15]], [['kiwi', 16], ['pomegranate', 18]], [['fig', 14], ['hunter', 14]]],
    },
    {
        id: 'dunes', name: 'Sun-Dried Dunes', sub: 'Quicksand drags everyone down', boss: 'prickle_tyrant',
        floor: ['#dba65c', '#d29c52'], accent: '#efc684', edge: '#7a4a22', rim: '#f3d7a2',
        pools: [[['kamikaze', 26], ['mango', 24], ['carambola', 20], ['fast', 20]], [['guava', 18], ['durian', 12], ['hunter', 12]], [['jackfruit', 7], ['lychee', 14]]],
    },
    {
        id: 'cauldron', name: 'Dragon’s Cauldron', sub: 'Lava geysers erupt under your feet', boss: 'boss',
        floor: ['#4a2436', '#432031'], accent: '#6d3044', edge: '#1c0b14', rim: '#ff6b35',
        pools: [[['dragonfruit', 22], ['rambutan', 22], ['pomegranate', 18], ['swarmer', 25]], [['passion_fruit', 16], ['kamikaze', 16], ['lychee', 10]], [['brute', 8], ['hunter', 14], ['jackfruit', 5]]],
    },
];
export const WAVES_PER_STAGE = 3;

// ─── Power-ups dropped by crates and elites ─────────────────────────────────
export const PICKUPS = {
    smoothie: { name: 'Smoothie', icon: 'heart', color: '#6bf28f', weight: 30, desc: 'Heal 25% HP' },
    sugar: { name: 'Sugar Rush', icon: 'bolt', color: '#ffd23f', weight: 22, desc: '+60% fire rate for 8s' },
    ice: { name: 'Ice Cube', icon: 'snow', color: '#7fdfff', weight: 14, desc: 'Freeze every enemy for 3s' },
    magnet: { name: 'Vacuum', icon: 'magnet', color: '#7bf1a8', weight: 16, desc: 'Pull in every orb' },
    zest: { name: 'Pure Zest', icon: 'swirl', color: '#c77dff', weight: 18, desc: '+35% Purée charge' },
};

// ─── Recipes: own both ingredients and the bonus switches on ────────────────
export const RECIPES = [
    { id: 'thermal_shock', name: 'Thermal Shock', icon: 'flame', needs: ['citrus_burn', 'chill'], desc: 'Fruit that is burning and chilled takes +40% damage.' },
    { id: 'lemon_battery', name: 'Lemon Battery', icon: 'bolt', needs: ['static_field', 'citrus_aura'], desc: 'Your Citrus Aura zaps everything inside it each second.' },
    { id: 'pinball_pulp', name: 'Pinball Pulp', icon: 'bounce', needs: ['bounce', 'homing'], desc: 'Every bounce adds +50% damage to the shot.' },
    { id: 'blood_punch', name: 'Blood Punch', icon: 'drop', needs: ['vampiric', 'critical'], desc: 'Critical hits heal three times as much.' },
    { id: 'moonshine', name: 'Moonshine', icon: 'bottle', needs: ['ferment', 'citrus_burn'], desc: 'Burn scales with your damage, and burning fruit explodes.' },
    { id: 'cactus_smoothie', name: 'Cactus Smoothie', icon: 'thorn', needs: ['thorns', 'orbital'], desc: 'Peel Shields fire blocked shots back.' },
    { id: 'shrapnel_salad', name: 'Shrapnel Salad', icon: 'spread', needs: ['chain_reaction', 'pierce_rare'], desc: 'Chain Reaction explosions throw out six seeds.' },
];

// ─── Upgrades ───────────────────────────────────────────────────────────────
const swap = (id) => ({
    id: `w_${id}`, name: WEAPON_TYPES[id].name, icon: WEAPON_TYPES[id].icon, rarity: 'Legendary', weapon: true,
    desc: `Swap weapon: ${WEAPON_TYPES[id].desc.toLowerCase()}. +10% damage.`,
    isVisible: (p) => p.currentWeapon !== id && Progression.data.unlockedWeapons.includes(id),
    apply: (p) => { p.setWeapon(id); p.dmgMult += 0.1; GameState.runStats.weaponsUsed.add(id); },
});
const flag = (key) => ({ isVisible: (p) => !p[key], apply: (p) => { p[key] = true; } });

export const UPGRADES = [
    // Mythic
    { id: 'god_multishot', name: 'Industrial Blender', icon: 'spread', rarity: 'Mythic', desc: '+3 projectiles, −15% damage', isVisible: (p) => p.bonusProjectiles < 6, apply: (p) => { p.bonusProjectiles += 3; p.dmgMult *= 0.85; } },
    { id: 'god_stats', name: 'GMO Superfruit', icon: 'star', rarity: 'Mythic', desc: '+40% damage, +40% fire rate', apply: (p) => { p.dmgMult += 0.4; p.fireRateMult += 0.4; } },
    { id: 'vampiric', name: 'Blood Orange', icon: 'drop', rarity: 'Mythic', desc: 'Heal 2% of the damage you deal (up to 5 HP a second)', ...flag('hasVampiric') },
    { id: 'puree_master', name: 'Purée Master', icon: 'swirl', rarity: 'Mythic', desc: 'Purée charges 60% faster and hits 50% harder', isVisible: (p) => p.ultDmgMult === 1, apply: (p) => { p.ultGain += 0.6; p.ultDmgMult = 1.5; } },

    // Legendary
    { id: 'bounce', name: 'Rubber Seeds', icon: 'bounce', rarity: 'Legendary', desc: 'Shots bounce to another fruit +1 time', isVisible: (p) => p.bounces < 4, apply: (p) => { p.bounces++; } },
    { id: 'citrus_burn', name: 'Citrus Burn', icon: 'flame', rarity: 'Legendary', desc: 'Hits set fruit alight for 3s', ...flag('hasBurn') },
    { id: 'chain_reaction', name: 'Chain Reaction', icon: 'bomb', rarity: 'Legendary', desc: '20% of kills explode', ...flag('hasChainExplosion') },
    { id: 'homing', name: 'Heat Seeking Seeds', icon: 'homing', rarity: 'Legendary', desc: 'Shots curve toward nearby fruit', ...flag('hasHoming') },
    { id: 'pulp_nova', name: 'Pulp Nova', icon: 'nova', rarity: 'Legendary', desc: 'Every 6s, blast everything near you', ...flag('hasPulpNova') },
    { id: 'second_dash', name: 'Double Shot', icon: 'speed', rarity: 'Legendary', desc: 'Hold +1 dash charge', isVisible: (p) => p.maxDashes < 3, apply: (p) => { p.maxDashes++; } },
    ...Object.keys(WEAPON_TYPES).filter((id) => id !== 'default').map(swap),

    // Rare
    { id: 'multishot', name: 'Extra Seeds', icon: 'seeds', rarity: 'Rare', desc: '+1 projectile', isVisible: (p) => p.bonusProjectiles < 6, apply: (p) => { p.bonusProjectiles++; } },
    { id: 'pierce_rare', name: 'Sharpened Tips', icon: 'pierce', rarity: 'Rare', desc: 'Shots pierce +1 fruit', apply: (p) => { p.bonusPierce++; } },
    { id: 'critical', name: 'Weak Spot', icon: 'crit', rarity: 'Rare', desc: '+15% critical chance (2× damage, max 50%)', isVisible: (p) => p.critChance < 0.5, apply: (p) => { p.critChance = Math.min(0.5, p.critChance + 0.15); } },
    { id: 'chill', name: 'Freeze Dried', icon: 'snow', rarity: 'Rare', desc: 'Hits slow fruit by 30%', ...flag('hasChill') },
    { id: 'static_field', name: 'Electric Zest', icon: 'bolt', rarity: 'Rare', desc: '20% of hits chain lightning to 4 fruit', ...flag('hasStaticField') },
    { id: 'orbital', name: 'Peel Shield', icon: 'orbit', rarity: 'Rare', desc: 'An orbiting peel that hurts fruit and blocks shots (max 4)', isVisible: (p) => p.orbitalCount < 4, apply: (p) => { p.orbitalCount++; } },
    { id: 'evasion_rare', name: 'Slippery Skin', icon: 'eye', rarity: 'Rare', desc: '+10% chance to avoid damage (max 40%)', isVisible: (p) => p.evasion < 0.4 && !GameState.mutatorEffects.noEvasion, apply: (p) => { p.evasion = Math.min(0.4, p.evasion + 0.1); } },
    { id: 'regen_rare', name: 'Self-Grafting', icon: 'heart', rarity: 'Rare', desc: '+1 HP per second (max 4)', isVisible: (p) => p.regen < 4, apply: (p) => { p.regen = Math.min(4, p.regen + 1); } },
    { id: 'ferment', name: 'Fermentation', icon: 'bottle', rarity: 'Rare', desc: '+1% damage for every 12 kills (max +60%)', ...flag('hasFerment') },
    { id: 'thorns', name: 'Spiky Rind', icon: 'thorn', rarity: 'Rare', desc: 'Getting hit fires a ring of thorns', ...flag('hasThorns') },
    { id: 'citrus_aura', name: 'Citrus Aura', icon: 'aura', rarity: 'Rare', desc: 'Fruit near you is 25% slower', ...flag('hasCitrusAura') },
    { id: 'static_shell', name: 'Static Shell', icon: 'shield', rarity: 'Rare', desc: 'Fruit that touches you takes heavy damage', ...flag('hasStaticShell') },
    { id: 'ferment_cloud', name: 'Fermentation Cloud', icon: 'rot', rarity: 'Rare', desc: 'Every 25 kills, slow everything nearby', isVisible: (p) => p.hasFerment && !p.hasFermentCloud, apply: (p) => { p.hasFermentCloud = true; } },
    { id: 'dash_cd', name: 'Pulse Button', icon: 'speed', rarity: 'Rare', desc: 'Dash recharges 25% faster', isVisible: (p) => p.dashCooldown > 1100, apply: (p) => { p.dashCooldown *= 0.75; } },
    { id: 'ult_gain', name: 'Concentrated Juice', icon: 'swirl', rarity: 'Rare', desc: 'Purée charges 30% faster', apply: (p) => { p.ultGain += 0.3; } },

    // Common
    { id: 'damage', name: 'Serrated Blades', icon: 'blade', rarity: 'Common', desc: '+15% damage', apply: (p) => { p.dmgMult += 0.15; } },
    { id: 'firerate', name: 'Overclock Motor', icon: 'motor', rarity: 'Common', desc: '+12% fire rate', apply: (p) => { p.fireRateMult += 0.12; } },
    { id: 'speed', name: 'Lightweight Glass', icon: 'speed', rarity: 'Common', desc: '+8% move speed', isVisible: (p) => p.speedMult < 1.8, apply: (p) => { p.speedMult += 0.08; } },
    { id: 'maxhp', name: 'Reinforced Jar', icon: 'heart', rarity: 'Common', desc: '+25 max HP', apply: (p) => { p.maxHp += 25; p.hp += 25; } },
    { id: 'heal', name: 'Fresh Refill', icon: 'drop', rarity: 'Common', desc: 'Heal half your HP', isVisible: (p) => p.hp < p.maxHp * 0.7, apply: (p) => { p.hp = Math.min(p.hp + p.maxHp * 0.5, p.maxHp); } },
    { id: 'blade_sharpen', name: 'Titanium Rotors', icon: 'blade', rarity: 'Common', desc: '+60% melee blade damage', apply: (p) => { p.bladeDamage *= 1.6; } },
    { id: 'magnet', name: 'Vacuum Pump', icon: 'magnet', rarity: 'Common', desc: '+35% pickup range', isVisible: (p) => p.rangeMult < 4, apply: (p) => { p.rangeMult += 0.35; } },
    { id: 'focus', name: 'Pulp Filter', icon: 'target', rarity: 'Common', desc: '−30% spread, +8% damage', isVisible: (p) => p.bonusProjectiles > 0 && p.spreadMult > 0.3, apply: (p) => { p.spreadMult *= 0.7; p.dmgMult += 0.08; } },
    { id: 'scatter', name: 'Spray Nozzle', icon: 'spread', rarity: 'Common', desc: '+30% spread, +10% fire rate', isVisible: (p) => p.bonusProjectiles > 0 && p.spreadMult < 3, apply: (p) => { p.spreadMult *= 1.3; p.fireRateMult += 0.1; } },
    { id: 'bullet_size', name: 'Big Seeds', icon: 'seeds', rarity: 'Common', desc: '+25% shot size', isVisible: (p) => p.bulletSizeMult < 2.5, apply: (p) => { p.bulletSizeMult += 0.25; } },
    { id: 'bullet_speed', name: 'Pressurized', icon: 'arrowUp', rarity: 'Common', desc: '+20% shot speed, +5% damage', isVisible: (p) => p.bulletSpeedMult < 2, apply: (p) => { p.bulletSpeedMult += 0.2; p.dmgMult += 0.05; } },
    { id: 'knockback', name: 'Heavy Pulp', icon: 'fist', rarity: 'Common', desc: '+50% knockback, +5% damage', isVisible: (p) => p.knockbackMult < 3, apply: (p) => { p.knockbackMult += 0.5; p.dmgMult += 0.05; } },
    { id: 'armor', name: 'Thick Skin', icon: 'shield', rarity: 'Common', desc: '−8% damage taken', isVisible: (p) => !GameState.mutatorEffects.noEvasion && p.armorMult > 0.5, apply: (p) => { p.armorMult *= 0.92; } },
    { id: 'xp_boost', name: 'Vitamin Boost', icon: 'orb', rarity: 'Common', desc: '+12% vitamins', apply: (p) => { p.xpMult += 0.12; } },
];

// ─── Mid-stage events ───────────────────────────────────────────────────────
export const RANDOM_EVENTS = [
    { id: 'overheated', icon: 'flame', title: 'Juicer Overheats!', desc: 'The motor is burning. Choose how to handle it.', options: [
        { label: 'Vent', icon: 'pierce', sublabel: '+2 pierce, −10% damage', apply: (p) => { p.bonusPierce += 2; p.dmgMult = Math.max(0.2, p.dmgMult - 0.1); } },
        { label: 'Push Through', icon: 'fist', sublabel: '+20% damage, lose 30 HP', apply: (p) => { p.dmgMult += 0.2; p.hp = Math.max(1, p.hp - 30); } }] },
    { id: 'strange_seeds', icon: 'seeds', title: 'Strange Seeds', desc: 'Unusual seeds landed in your blender.', options: [
        { label: 'Plant Them', icon: 'heart', sublabel: 'Heal to full', apply: (p) => { p.hp = p.maxHp; } },
        { label: 'Eat Them', icon: 'flame', sublabel: '+30 max HP and Citrus Burn', apply: (p) => { p.maxHp += 30; p.hp += 15; p.gainUpgradeById('citrus_burn'); } }] },
    { id: 'speed_surge', icon: 'speed', title: 'Adrenaline Rush', desc: 'The blending frenzy floods your senses.', options: [
        { label: 'Go Faster', icon: 'speed', sublabel: '+20% move speed', apply: (p) => { p.speedMult += 0.2; } },
        { label: 'Go Harder', icon: 'motor', sublabel: '+20% fire rate', apply: (p) => { p.fireRateMult += 0.2; } }] },
    { id: 'cursed_fruit', icon: 'eye', title: 'Cursed Fruit', desc: 'A glowing fruit sits in front of you. Eat it?', options: [
        { label: 'Eat It', icon: 'heart', sublabel: '+80 max HP, −15% damage', apply: (p) => { p.maxHp += 80; p.hp += 50; p.dmgMult = Math.max(0.2, p.dmgMult - 0.15); } },
        { label: 'Ignore It', icon: 'dice', sublabel: '+1 upgrade choice for the whole run', apply: (p) => { p.upgradeChoices++; } }] },
    { id: 'crit_or_sustain', icon: 'bolt', title: 'Energy Surplus', desc: 'Extra power floods through the circuit.', options: [
        { label: 'Sharp Focus', icon: 'crit', sublabel: '+10% critical chance', apply: (p) => { p.critChance = Math.min(0.5, p.critChance + 0.1); } },
        { label: 'Life Tap', icon: 'drop', sublabel: '+1 HP per second', apply: (p) => { p.regen += 1; } }] },
    { id: 'gamble', icon: 'dice', title: 'Mystery Smoothie', desc: 'No label. It is still fizzing.', options: [
        { label: 'Down It', icon: 'star', sublabel: 'A random Legendary, lose 40% of your HP', apply: (p) => { p.hp = Math.max(1, p.hp * 0.6); p.gainRandomUpgrade('Legendary'); } },
        { label: 'Pour It Out', icon: 'dice', sublabel: '+3 re-rolls', apply: (p) => { p.rerolls += 3; } }] },
];
