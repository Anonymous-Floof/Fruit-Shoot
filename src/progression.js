/* src/progression.js - Meta-Progression System */

import { Profiles } from './profiles.js';
import { Storage } from './storage.js';

/** Clearing this many waves (up to the first boss) is what makes it a run: before that it pays and counts for nothing. */
export const PAID_WAVE = 3;

/** Even starts and shop-upgraded runs of a seed have separate best scores. */
export const seedKey = (seed, even) => `${seed}-${even ? 'E' : 'N'}`;

// Permanent upgrades purchasable with Essence
export const PERMANENT_UPGRADES = [
    { id: 'hp_1', name: 'Reinforced Frame I', desc: '+10 max HP', cost: 60, maxLevel: 5, icon: 'heart', apply: (p) => { p.maxHp += 10; } },
    { id: 'hp_2', name: 'Reinforced Frame II', desc: '+25 max HP', cost: 300, requires: 'hp_1', maxLevel: 3, icon: 'heart', apply: (p) => { p.maxHp += 25; } },
    { id: 'dmg_1', name: 'Sharp Blades I', desc: '+8% damage', cost: 90, maxLevel: 5, icon: 'blade', apply: (p) => p.dmgMult += 0.08 },
    { id: 'dmg_2', name: 'Sharp Blades II', desc: '+20% damage', cost: 400, requires: 'dmg_1', maxLevel: 3, icon: 'blade', apply: (p) => p.dmgMult += 0.20 },
    { id: 'speed_1', name: 'Turbo Motor I', desc: '+3% move speed', cost: 75, maxLevel: 5, icon: 'speed', apply: (p) => p.speedMult += 0.03 },
    { id: 'fire_1', name: 'Overclock I', desc: '+6% fire rate', cost: 110, maxLevel: 5, icon: 'motor', apply: (p) => p.fireRateMult += 0.06 },
    { id: 'regen_1', name: 'Self-Repair I', desc: '+0.3 HP per second', cost: 180, maxLevel: 3, icon: 'drop', apply: (p) => p.regen += 0.3 },
    { id: 'armor_1', name: 'Tempered Glass', desc: '−5% damage taken', cost: 150, maxLevel: 5, icon: 'shield', apply: (p) => { p.armorMult -= 0.05; } },
    { id: 'growth_1', name: 'Vitamin Press', desc: '+6% vitamins', cost: 130, maxLevel: 5, icon: 'orb', apply: (p) => { p.xpMult += 0.06; } },
    { id: 'magnet_1', name: 'Magnetic Jar I', desc: '+15% pickup range', cost: 60, maxLevel: 3, icon: 'magnet', apply: (p) => p.rangeMult += 0.15 },
    { id: 'reroll_1', name: 'Lucky Dice', desc: '+1 starting re-roll', cost: 120, maxLevel: 3, icon: 'dice', apply: (p) => p.rerolls += 1 },
    { id: 'choice_1', name: 'Wider Selection', desc: '+1 upgrade choice', cost: 700, maxLevel: 1, icon: 'star', apply: (p) => p.upgradeChoices += 1 },
];

// Unlockable starting weapons
export const UNLOCKABLE_WEAPONS = [
    { id: 'default', name: 'Standard Blade', cost: 0, unlocked: true },
    { id: 'sniper', name: 'Pit Cannon', cost: 350, unlocked: false },
    { id: 'minigun', name: 'Seed Spitter', cost: 350, unlocked: false },
    { id: 'rocket', name: 'Melon Mortar', cost: 600, unlocked: false },
    { id: 'plasma', name: 'Zest Blaster', cost: 500, unlocked: false },
    { id: 'void', name: 'Rot Beam', cost: 700, unlocked: false },
    { id: 'shotgun', name: 'Shotgun Seeds', cost: 400, unlocked: false },
    { id: 'laser', name: 'Laser Zest', cost: 800, unlocked: false },
    { id: 'boomerang', name: 'Boomerang Blade', cost: 650, unlocked: false },
];

// Prestige upgrades (unlocked after first prestige)
export const PRESTIGE_UPGRADES = [
    { id: 'pure_extract', name: 'Pure Extract', desc: '+10% all damage', icon: 'drop', cost: 1, prestige: 1, maxLevel: 3, apply: (p) => p.dmgMult += 0.10 },
    { id: 'vintage_reserve', name: 'Vintage Reserve', desc: '+25% Essence from every run', icon: 'essence', cost: 1, prestige: 1, maxLevel: 3, apply: () => {} }, // Applied in calculateEssenceReward
    { id: 'concentrate_ii', name: 'Concentrate II', desc: 'Start every run with a free Rare or better upgrade', icon: 'star', cost: 2, prestige: 2, maxLevel: 1, apply: (p) => { p.rarePicks += 1; } },
    { id: 'double_ferment', name: 'Double Ferment', desc: 'Fermentation gives twice the damage', icon: 'bottle', cost: 1, prestige: 1, maxLevel: 1, apply: (p) => { p.fermentRate = 2; } },
];

// Default progression state
const DEFAULT_PROGRESSION = {
    essence: 0,
    totalEssence: 0,
    highestLevel: 0,
    highestScore: 0,
    highestWave: 0,
    totalKills: 0,
    totalBossKills: 0,
    totalRuns: 0,
    bestCombo: 0,
    playtime: 0, // in seconds
    permanentUpgrades: {}, // { upgradeId: level }
    unlockedWeapons: ['default'],
    selectedWeapon: 'default',
    achievements: {}, // { achievementId: { unlockedAt: timestamp } }
    selectedClass: 'juicer',
    runHistory: [], // last 10 runs
    prestige: 0, // prestige count
    prestigeUpgrades: {}, // { upgradeId: level }
    enemyEncounters: {}, // { enemyId: true } — first-seen tracking
    enemyKills: {}, // { enemyId: count }
    essenceSpent: 0,
};
// Nested objects must never be shared with the defaults, or a reset would keep old progress
const freshProgression = () => JSON.parse(JSON.stringify(DEFAULT_PROGRESSION));

class ProgressionManager {
    constructor() {
        this.data = this.load();
    }

    load() {
        try {
            const saved = Storage.getItem(Profiles.key('progress'));
            if (saved) {
                const parsed = JSON.parse(saved);
                // Merge with defaults to handle new fields
                // Ensure achievements is an object (migration fix if it was array)
                if (Array.isArray(parsed.achievements)) parsed.achievements = {};
                return { ...freshProgression(), ...parsed };
            }
        } catch (e) {
            console.warn('Failed to load progression:', e);
        }
        return freshProgression();
    }

    save() {
        try {
            Storage.setItem(Profiles.key('progress'), JSON.stringify(this.data));
        } catch (e) {
            console.warn('Failed to save progression:', e);
        }
    }

    // Track first encounter with an enemy type (for Bestiary fog)
    trackEncounter(enemyId) {
        if (!this.data.enemyEncounters) this.data.enemyEncounters = {};
        if (!this.data.enemyEncounters[enemyId]) {
            this.data.enemyEncounters[enemyId] = true;
            this.save();
        }
    }

    // Increment kill count for an enemy type
    trackKill(enemyId) {
        if (!this.data.enemyKills) this.data.enemyKills = {};
        this.data.enemyKills[enemyId] = (this.data.enemyKills[enemyId] || 0) + 1;
        // Save periodically (every 10 kills) to avoid constant writes
        if (this.data.enemyKills[enemyId] % 10 === 0) this.save();
    }

    // Unlock an achievement
    unlockAchievement(id, name, reward) {
        if (!this.data.achievements[id]) {
            this.data.achievements[id] = {
                unlockedAt: Date.now(),
                name: name,
                reward: reward
            };
            this.data.essence += reward;
            this.data.totalEssence += reward;
            this.save();
            return true;
        }
        return false;
    }

    // Apply all permanent upgrades to a player instance
    applyPermanentUpgrades(player) {
        for (const upgrade of PERMANENT_UPGRADES) {
            const level = this.data.permanentUpgrades[upgrade.id] || 0;
            for (let i = 0; i < level; i++) {
                upgrade.apply(player);
            }
        }

    }

    /** Essence for a finished run. A curse adds 25%, Vintage Reserve 25% a level.
        Nothing until the first boss is reached, and each wave is worth more than the one before,
        so quitting early to start again is always the slow way to earn. */
    essenceForRun({ wave, bossKills, eliteKills, cursed, victory }) {
        if (wave < PAID_WAVE) return 0;
        const base = wave * (wave + 1) * 0.8 + bossKills * 20 + eliteKills + (victory ? 150 : 0);
        const vintage = this.data.prestigeUpgrades?.vintage_reserve || 0;
        return Math.floor(base * (cursed ? 1.25 : 1) * (1 + vintage * 0.25));
    }

    // Check if all tier-1 permanent upgrades are maxed (prestige eligibility)
    canPrestige() {
        if (!this.data) return false;
        return PERMANENT_UPGRADES.every(u => (this.data.permanentUpgrades[u.id] || 0) >= u.maxLevel);
    }

    // Perform prestige: reset permanentUpgrades + essence, grant prestige point
    prestige() {
        if (!this.canPrestige()) return false;
        this.data.prestige = (this.data.prestige || 0) + 1;
        this.data.permanentUpgrades = {};
        this.data.essence = 0;
        if (!this.data.prestigeUpgrades) this.data.prestigeUpgrades = {};
        this.save();
        return true;
    }

    // Purchase a prestige upgrade
    purchasePrestigeUpgrade(upgradeId) {
        const upgrade = PRESTIGE_UPGRADES.find(u => u.id === upgradeId);
        if (!upgrade) return false;
        if ((this.data.prestige || 0) < upgrade.prestige) return false; // Not enough prestiges
        if (!this.data.prestigeUpgrades) this.data.prestigeUpgrades = {};
        const currentLevel = this.data.prestigeUpgrades[upgradeId] || 0;
        if (currentLevel >= upgrade.maxLevel) return false;
        const cost = upgrade.cost * (currentLevel + 1) * 200; // In essence
        if (this.data.essence < cost) return false;
        this.data.essence -= cost;
        this.data.essenceSpent = (this.data.essenceSpent || 0) + cost;
        this.data.prestigeUpgrades[upgradeId] = currentLevel + 1;
        this.save();
        return true;
    }

    // Apply prestige upgrades to player
    applyPrestigeUpgrades(player) {
        if (!this.data.prestigeUpgrades) return;
        for (const upgrade of PRESTIGE_UPGRADES) {
            const level = this.data.prestigeUpgrades[upgrade.id] || 0;
            for (let i = 0; i < level; i++) {
                upgrade.apply(player);
            }
        }
    }

    // End a run: record it and pay out its Essence
    endRun(score, level, kills, bossKills, combo, playtime, extraData = {}) {
        const counts = (extraData.wave || 0) >= PAID_WAVE, listed = (extraData.wave || 0) >= 1;
        const prevBest = {
            score: this.data.highestScore,
            level: this.data.highestLevel,
            combo: this.data.bestCombo,
            wave: this.data.highestWave || 0,
        };
        let essence = 0;
        if (!extraData.forScore) { // a chosen seed only goes in the history and on its leaderboard
            essence = this.essenceForRun({ level, wave: extraData.wave || 0, bossKills, eliteKills: extraData.eliteKills || 0, cursed: !!extraData.curseId, victory: !!extraData.victory });
            this.data.essence += essence;
            this.data.totalEssence += essence;

            if (counts) this.data.totalRuns++;
            this.data.totalKills += kills;
            this.data.totalBossKills += bossKills;
            this.data.totalEliteKills = (this.data.totalEliteKills || 0) + (extraData.eliteKills || 0);
            this.data.playtime += playtime;

            this.data.highestLevel = Math.max(this.data.highestLevel, level);
            this.data.highestScore = Math.max(this.data.highestScore, score);
            this.data.bestCombo = Math.max(this.data.bestCombo, combo);
            this.data.highestWave = Math.max(this.data.highestWave || 0, extraData.wave || 0);

            if (counts && extraData.classId) {
                if (!this.data.classesPlayed) this.data.classesPlayed = {};
                this.data.classesPlayed[extraData.classId] = true;
            }
        }

        // Save run history (last 10 runs)
        const runRecord = {
            date: Date.now(),
            score,
            level,
            wave: extraData.wave || 0,
            kills,
            bossKills,
            combo,
            playtime,
            essence,
            classId: extraData.classId || 'juicer',
            curseId: extraData.curseId || null,
            blessingId: extraData.blessingId || null,
            damageDealt: extraData.damageDealt || 0,
            damageTaken: extraData.damageTaken || 0,
            victory: !!extraData.victory,
            seed: extraData.seed || null,
            even: !!extraData.even,
            forScore: !!extraData.forScore,
        };
        if (!this.data.runHistory) this.data.runHistory = [];
        if (listed) this.data.runHistory.unshift(runRecord);
        if (listed && extraData.seed) this.recordSeed(runRecord);
        if (this.data.runHistory.length > 10) this.data.runHistory.pop();

        this.save();
        return { essence, prevBest };
    }

    /** Keeps this player's best run on each of their last 40 seeds. */
    recordSeed(run) {
        const all = this.data.seedBests || (this.data.seedBests = {}), key = seedKey(run.seed, run.even), old = all[key];
        delete all[key]; // re-added last, so the oldest seed is the first to go
        all[key] = old && old.score >= run.score ? old : { score: run.score, wave: run.wave, classId: run.classId, victory: run.victory };
        const keys = Object.keys(all);
        if (keys.length > 40) delete all[keys[0]];
    }

    // Purchase a permanent upgrade
    purchaseUpgrade(upgradeId) {
        const upgrade = PERMANENT_UPGRADES.find(u => u.id === upgradeId);
        if (!upgrade) return false;

        const currentLevel = this.data.permanentUpgrades[upgradeId] || 0;
        if (currentLevel >= upgrade.maxLevel) return false;

        // Check requirements
        if (upgrade.requires) {
            const reqLevel = this.data.permanentUpgrades[upgrade.requires] || 0;
            if (reqLevel < 1) return false;
        }

        const cost = upgrade.cost * (currentLevel + 1); // Cost scales with level
        if (this.data.essence < cost) return false;

        this.data.essence -= cost;
        this.data.essenceSpent = (this.data.essenceSpent || 0) + cost;
        this.data.permanentUpgrades[upgradeId] = currentLevel + 1;
        this.save();
        return true;
    }

    // Unlock a weapon
    unlockWeapon(weaponId) {
        const weapon = UNLOCKABLE_WEAPONS.find(w => w.id === weaponId);
        if (!weapon || this.data.unlockedWeapons.includes(weaponId)) return false;
        if (this.data.essence < weapon.cost) return false;

        this.data.essence -= weapon.cost;
        this.data.essenceSpent = (this.data.essenceSpent || 0) + weapon.cost;
        this.data.unlockedWeapons.push(weaponId);
        this.save();
        return true;
    }

    // Select starting weapon
    selectWeapon(weaponId) {
        if (!this.data.unlockedWeapons.includes(weaponId)) return false;
        this.data.selectedWeapon = weaponId;
        this.save();
        return true;
    }

    // Get upgrade cost for next level
    getUpgradeCost(upgradeId) {
        const upgrade = PERMANENT_UPGRADES.find(u => u.id === upgradeId);
        if (!upgrade) return Infinity;
        const currentLevel = this.data.permanentUpgrades[upgradeId] || 0;
        if (currentLevel >= upgrade.maxLevel) return Infinity;
        return upgrade.cost * (currentLevel + 1);
    }

    // Reset all progression (for testing)
    reset() {
        this.data = freshProgression();
        this.save();
    }
}

export const Progression = new ProgressionManager();
