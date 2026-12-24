/* src/achievements.js */

import { Progression } from './progression.js';

// Achievement definitions
export const ACHIEVEMENTS = [
    { id: 'first_blood', name: 'First Blood', desc: 'Kill 1 enemy', reward: 25, icon: 'target', check: (stats) => stats.kills >= 1 },
    { id: 'boss_slayer', name: 'Boss Slayer', desc: 'Kill your first boss', reward: 80, icon: 'crown', check: (stats) => stats.bossKills >= 1 },
    { id: 'combo_master', name: 'Combo Master', desc: 'Reach 50 combo', reward: 60, icon: 'flame', check: (stats) => stats.maxCombo >= 50 },
    { id: 'century_club', name: 'Century Club', desc: 'Reach 100 combo', reward: 120, icon: 'star', check: (stats) => stats.maxCombo >= 100 },
    { id: 'speed_runner', name: 'Speed Runner', desc: 'Reach level 10 in under 5 minutes', reward: 120, icon: 'bolt', check: (stats) => stats.level >= 10 && stats.runTime < 300000 },
    { id: 'survivor', name: 'Survivor', desc: 'Survive for 15 minutes', reward: 100, icon: 'shield', check: (stats) => stats.runTime >= 900000 },
    { id: 'slayer', name: 'Fruit Slayer', desc: 'Kill 1000 enemies', reward: 120, icon: 'blade', check: (stats) => stats.totalKills >= 1000 },
    { id: 'boss_hunter', name: 'Boss Hunter', desc: 'Kill 10 bosses', reward: 160, icon: 'trophy', check: (stats) => stats.totalBossKills >= 10 },
    { id: 'arsenal_master', name: 'Arsenal Master', desc: 'Use 3 different weapons in one run', reward: 80, icon: 'seeds', check: (stats) => stats.weaponsUsed && stats.weaponsUsed.size >= 3 },
    { id: 'glass_cannon', name: 'Glass Cannon Clear', desc: 'Reach level 20 in a daily with Glass Cannon', reward: 200, icon: 'crack', check: (stats) => stats.level >= 20 && stats.hasGlassCannon },
    { id: 'untouchable', name: 'Untouchable', desc: 'Reach level 15 without taking damage', reward: 240, icon: 'snow', check: (stats) => stats.level >= 15 && stats.damageTaken === 0 },
    { id: 'combo_fiend', name: 'Combo Fiend', desc: 'Get 3 combos over 75 in one run', reward: 160, icon: 'swirl', check: (stats) => stats.highCombos >= 3 },
    { id: 'essence_hoarder', name: 'Essence Hoarder', desc: 'Earn 5000 total essence', reward: 200, icon: 'essence', check: (stats) => stats.totalEssenceEarned >= 5000 },
    { id: 'veteran', name: 'Veteran', desc: 'Reach level 30', reward: 140, icon: 'arrowUp', check: (stats) => stats.level >= 30 },
    { id: 'perfectionist', name: 'Perfectionist', desc: 'Win a run at full HP', reward: 180, icon: 'heart', check: (stats) => stats.victory && stats.hpPercent >= 0.999 },
    { id: 'marathon', name: 'Marathon', desc: 'Survive for 40 minutes', reward: 400, icon: 'hourglass', check: (stats) => stats.runTime >= 2400000 },
    { id: 'wave_master', name: 'Wave Master', desc: 'Reach Wave 10', reward: 320, icon: 'drop', check: (stats) => stats.currentWave >= 10 },
    { id: 'pacifist', name: 'Pacifist', desc: 'Survive 5 minutes with 0 kills', reward: 400, icon: 'clover', check: (stats) => stats.runTime >= 300000 && stats.kills === 0 },
    { id: 'genocide', name: 'Pulp Fiction', desc: 'Kill 5000 enemies', reward: 320, icon: 'skull', check: (stats) => stats.totalKills >= 5000 },
    { id: 'wealthy', name: 'Wealthy', desc: 'Acquire 2000 total essence', reward: 160, icon: 'essence', check: (stats) => stats.totalEssenceEarned >= 2000 },
    { id: 'mythic_slayer', name: 'Mythic Slayer', desc: 'Kill 50 bosses total', reward: 320, icon: 'crown', check: (stats) => stats.totalBossKills >= 50 },
    { id: 'ghost', name: 'Ghost', desc: 'Reach level 5 without taking damage', reward: 400, icon: 'eye', check: (stats) => stats.level >= 5 && stats.damageTaken === 0 },
    { id: 'mad_combo', name: 'Mad Combo', desc: 'Reach 500 combo', reward: 240, icon: 'nova', check: (stats) => stats.maxCombo >= 500 },
    { id: 'no_life', name: 'No Life', desc: 'Reach 2000 combo', reward: 480, icon: 'nova', check: (stats) => stats.maxCombo >= 2000 },

    // New Phase C achievements
    { id: 'elite_hunter', name: 'Elite Hunter', desc: 'Kill 50 Elite enemies', reward: 160, icon: 'target', check: (stats) => (stats.eliteKills || 0) >= 50 },
    { id: 'elite_hunter_ii', name: 'Elite Exterminator', desc: 'Kill 500 Elite enemies total', reward: 320, icon: 'crit', check: (stats) => (stats.totalEliteKills || 0) >= 500 },
    { id: 'second_press', name: 'Second Press', desc: 'Achieve your first Prestige', reward: 400, icon: 'trophy', check: (stats) => (stats.prestige || 0) >= 1 },
    { id: 'triple_distilled', name: 'Triple Distilled', desc: 'Prestige 3 times', reward: 800, icon: 'trophy', check: (stats) => (stats.prestige || 0) >= 3 },
    { id: 'blessed_and_cursed', name: 'Blessed and Cursed', desc: 'Win a run with both a curse and a blessing', reward: 160, icon: 'clover', check: (stats) => stats.victory && stats.hadCurseAndBlessing },
    { id: 'sonic_juice', name: 'Sonic Juice', desc: 'Dash 100 times in one run', reward: 140, icon: 'speed', check: (stats) => (stats.dashCount || 0) >= 100 },
    { id: 'glutton', name: 'Glutton', desc: 'Collect 1000 XP orbs in one run', reward: 140, icon: 'orb', check: (stats) => (stats.orbsCollected || 0) >= 1000 },
    { id: 'weathered', name: 'Weathered', desc: 'Complete 100 total runs', reward: 400, icon: 'calendar', check: (stats) => (Progression.data.totalRuns || 0) >= 100 },
    { id: 'speed_blend', name: 'Speed Blend', desc: 'Reach level 20 in under 8 minutes', reward: 240, icon: 'speed', check: (stats) => stats.level >= 20 && stats.runTime < 480000 },
    { id: 'wave_legend', name: 'Wave Legend', desc: 'Reach Wave 15', reward: 600, icon: 'drop', check: (stats) => stats.currentWave >= 15 },
    { id: 'boss_trio', name: 'Boss Trio', desc: 'Kill 3 bosses in a single run', reward: 240, icon: 'crown', check: (stats) => stats.bossKills >= 3 },
    { id: 'prickle_proof', name: 'Prickle Proof', desc: 'Defeat the Prickle Pear Tyrant without being hit by a pod', reward: 320, icon: 'thorn', check: (stats) => stats.defeatedPrickleClean },
    { id: 'class_act', name: 'Class Act', desc: 'Play a run with each starting class', reward: 200, icon: 'blender', check: (stats) => (stats.classesPlayed || 0) >= 5 },
    { id: 'combo_streak', name: 'Combo Streak', desc: 'Get 5 combos over 75 in a single run', reward: 240, icon: 'flame', check: (stats) => (stats.highCombos || 0) >= 5 },
    { id: 'run_veteran', name: 'Run Veteran', desc: 'Complete 25 total runs', reward: 200, icon: 'history', check: (stats) => (Progression.data.totalRuns || 0) >= 25 },
    { id: 'massacre', name: 'Massacre', desc: 'Kill 10000 enemies total', reward: 600, icon: 'skull', check: (stats) => (stats.totalKills || 0) >= 10000 },
    { id: 'big_spender', name: 'Big Spender', desc: 'Spend 10000 total essence in the shop', reward: 240, icon: 'cart', check: (stats) => (Progression.data.essenceSpent || 0) >= 10000 },
    { id: 'blender_veteran', name: 'Blender Veteran', desc: 'Survive for 30 minutes in a single run', reward: 280, icon: 'hourglass', check: (stats) => stats.runTime >= 1800000 },
    { id: 'juice_overflow', name: 'Juice Overflow', desc: 'Survive the Juicing Hour', reward: 320, icon: 'blender', check: (stats) => stats.victory },
    { id: 'so_fresh', name: 'So Fresh', desc: 'Perfect-dodge 25 attacks in one run', reward: 160, icon: 'speed', check: (stats) => stats.perfectDodges >= 25 },
    { id: 'head_chef', name: 'Head Chef', desc: 'Complete 3 recipes in one run', reward: 200, icon: 'bottle', check: (stats) => stats.recipes >= 3 },
    { id: 'smooth_operator', name: 'Smooth Operator', desc: 'Unleash Purée 10 times in one run', reward: 140, icon: 'swirl', check: (stats) => stats.pureeCount >= 10 },
    { id: 'full_arsenal', name: 'Full Arsenal', desc: 'Unlock every weapon in the shop', reward: 200, icon: 'lock', check: (stats) => (stats.unlockedWeapons || 0) >= 9 },
];

// Check for newly unlocked achievements
export function checkAchievements(stats, unlockedAchievements) {
    const newlyUnlocked = [];

    for (const achievement of ACHIEVEMENTS) {
        // Skip if already unlocked
        if (unlockedAchievements[achievement.id]) continue;

        // Check if conditions are met
        if (achievement.check(stats)) {
            newlyUnlocked.push(achievement);
        }
    }

    return newlyUnlocked;
}

// Get achievement stats from game state
export function getAchievementStats(GameState) {
    const runTime = GameState.time; // simulated time: pausing doesn't count
    const player = GameState.player;

    return {
        kills: GameState.runStats.kills,
        bossKills: GameState.runStats.bossKills,
        maxCombo: GameState.maxCombo,
        level: player ? player.level : 0,
        runTime: runTime,
        damageTaken: GameState.runStats.damageTaken,
        hpPercent: player ? (player.hp / player.maxHp) : 0,
        victory: GameState.runStats.victory,
        perfectDodges: GameState.runStats.perfectDodges,
        recipes: GameState.runStats.recipes,
        pureeCount: GameState.runStats.pureeCount,
        weaponsUsed: GameState.runStats.weaponsUsed || new Set(),
        hasGlassCannon: GameState.mutatorEffects.glassCannon || false,
        highCombos: GameState.runStats.highCombos || 0,
        currentWave: GameState.currentWave || 0,
        // Lifetime stats
        totalKills: (Progression.data.totalKills || 0) + GameState.runStats.kills,
        totalBossKills: (Progression.data.totalBossKills || 0) + GameState.runStats.bossKills,
        totalEssenceEarned: Progression.data.totalEssence || 0,
        // New Phase C stats
        eliteKills: GameState.runStats.eliteKills || 0,
        totalEliteKills: (Progression.data.totalEliteKills || 0) + (GameState.runStats.eliteKills || 0),
        dashCount: GameState.runStats.dashCount || 0,
        orbsCollected: GameState.runStats.orbsCollected || 0,
        prestige: Progression.data.prestige || 0,
        hadCurseAndBlessing: !!(GameState.activeCurse && GameState.activeBlessing),
        defeatedPrickleClean: GameState.runStats.defeatedPrickleClean || false,
        classesPlayed: Object.keys(Progression.data.classesPlayed || {}).length,
        unlockedWeapons: Progression.data.unlockedWeapons?.length || 1,
    };
}

// Count unlocked achievements
export function getUnlockedCount(unlockedAchievements) {
    return Object.keys(unlockedAchievements).length;
}

// Get total possible essence from achievements
export function getTotalAchievementEssence() {
    return ACHIEVEMENTS.reduce((sum, a) => sum + a.reward, 0);
}
