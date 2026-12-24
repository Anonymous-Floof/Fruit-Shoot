/* src/challenges.js */
// PHASE 3: Daily Challenge System with seeded random generation

import { Profiles } from './profiles.js';
import { Storage } from './storage.js';
import { GameState } from './state.js';

// Simple seeded random number generator (LCG algorithm)
class SeededRandom {
    constructor(seed) {
        this.seed = seed % 2147483647;
        if (this.seed <= 0) this.seed += 2147483646;
    }

    next() {
        this.seed = (this.seed * 16807) % 2147483647;
        return (this.seed - 1) / 2147483646;
    }

    nextInt(min, max) {
        return Math.floor(this.next() * (max - min + 1)) + min;
    }

    choice(arr) {
        return arr[this.nextInt(0, arr.length - 1)];
    }
}

// Get today's date as a seed (YYYYMMDD format)
function getTodaySeed() {
    const now = new Date();
    return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

// Available mutators for daily challenges
const MUTATORS = [
    { id: 'glass_cannon', name: 'Glass Cannon', desc: '+100% Damage, -50% Max HP' },
    { id: 'turbo', name: 'Turbo Mode', desc: 'Fruit move 40% faster and bosses 25% faster' },
    { id: 'no_heal', name: 'No Healing', desc: 'Clearing waves and arenas doesn’t heal' },
    { id: 'fragile', name: 'Fragile', desc: 'No evasion or armor upgrades' },
    { id: 'limited_upgrades', name: 'Limited Choice', desc: 'Only 2 upgrade choices per level' },
    { id: 'vampirism', name: 'Vampirism', desc: '−60% max HP. Dealing damage heals you' },
    { id: 'goliath', name: 'Goliath', desc: 'Enemies have +100% HP but move 25% slower' },
    { id: 'swarm', name: 'Swarm', desc: 'Far more fruit, each with half the HP' }
];

export const DailyChallengeManager = {
    currentChallenge: null,

    // Generate today's challenge
    generateDailyChallenge() {
        const seed = getTodaySeed();
        const rng = new SeededRandom(seed);

        // Select 2-3 random mutators
        const mutatorCount = rng.nextInt(2, 3);
        const selectedMutators = [];
        const availableMutators = [...MUTATORS];

        for (let i = 0; i < mutatorCount && availableMutators.length > 0; i++) {
            const index = rng.nextInt(0, availableMutators.length - 1);
            selectedMutators.push(availableMutators[index]);
            availableMutators.splice(index, 1);
        }

        this.currentChallenge = {
            date: getTodaySeed(),
            mutators: selectedMutators,
            bonusEssence: 150 * mutatorCount,
            seed: seed
        };

        return this.currentChallenge;
    },

    // Get today's challenge (generates if needed)
    getTodaysChallenge() {
        const todaySeed = getTodaySeed();

        // If no challenge or challenge is from a different day, generate new one
        if (!this.currentChallenge || this.currentChallenge.date !== todaySeed) {
            this.generateDailyChallenge();
        }

        return this.currentChallenge;
    },

    // Detect date manipulation (backwards OR forwards clock changes)
    isClockTampered(data) {
        const TOLERANCE = 2 * 60 * 1000;          // 2-minute grace for minor clock drift
        const MIN_INTERVAL = 5 * 60 * 60 * 1000; // real hours between two days' rewards
        const now = Date.now();
        const startTs = data.lastStartTimestamp || 0;
        const completedTs = data.lastPlayedTimestamp || 0;
        // Backwards: clock was rolled back (compare against last run start)
        if (startTs !== 0 && now < startTs - TOLERANCE) return true;
        // Forwards: not enough real time has elapsed since last completion
        // (a second run on the same day isn't tampering, it just isn't paid again)
        if (completedTs !== 0 && data.lastCompletedDate !== getTodaySeed() && now - completedTs < MIN_INTERVAL) return true;
        return false;
    },

    // Record that a daily challenge run has started (used for anti-cheat timestamp)
    recordChallengeStart() {
        const data = this.loadDailyChallengeData();
        data.lastStartTimestamp = Date.now();
        this.saveDailyChallengeData(data);
    },

    // Check if today's challenge has been completed
    isTodayCompleted() {
        const data = this.loadDailyChallengeData();
        if (this.isClockTampered(data)) return true; // Treat as completed if clock is tampered
        return data.lastCompletedDate === getTodaySeed();
    },

    // Get today's best score
    getTodaysBestScore() {
        const data = this.loadDailyChallengeData();
        if (data.lastCompletedDate === getTodaySeed()) {
            return data.bestScore;
        }
        return 0;
    },

    // Complete today's challenge
    completeChallenge(score) {
        const data = this.loadDailyChallengeData();
        const todaySeed = getTodaySeed();

        // Deny reward if clock was tampered
        if (this.isClockTampered(data)) return false;

        // Only the first completion of the day pays; later runs can still raise the best score
        const first = data.lastCompletedDate !== todaySeed;
        if (first) {
            data.lastCompletedDate = todaySeed;
            data.lastPlayedTimestamp = Date.now();
            data.completionCount = (data.completionCount || 0) + 1;
            data.bestScore = 0;
        }
        data.bestScore = Math.max(data.bestScore || 0, score);
        this.saveDailyChallengeData(data);
        return first;
    },

    // Load daily challenge data from localStorage
    loadDailyChallengeData() {
        const saved = Storage.getItem(Profiles.key('daily'));
        if (saved) {
            try {
                return JSON.parse(saved);
            } catch (e) {
                console.error('Failed to parse daily challenge data:', e);
            }
        }
        return {
            lastCompletedDate: 0,
            bestScore: 0,
            completionCount: 0,
            lastPlayedTimestamp: 0,
            leaderboard: [] // Top 10 scores
        };
    },

    // Save daily challenge data
    saveDailyChallengeData(data) {
        Storage.setItem(Profiles.key('daily'), JSON.stringify(data));
    },

    // Apply challenge mutators to game state
    applyChallengeMutators(player) {
        this.getTodaysChallenge();

        const mutatorEffects = {};

        this.currentChallenge.mutators.forEach(mutator => {
            switch (mutator.id) {
                case 'glass_cannon':
                    player.dmgMult *= 2;
                    player.maxHp = Math.max(45, Math.floor(player.maxHp * 0.5));
                    player.hp = player.maxHp;
                    mutatorEffects.glassCannon = true;
                    break;
                case 'turbo':
                    mutatorEffects.turbo = true;
                    break;
                case 'no_heal':
                    mutatorEffects.noHeal = true;
                    break;
                case 'fragile':
                    mutatorEffects.noEvasion = true;
                    break;
                case 'limited_upgrades':
                    mutatorEffects.limitedUpgrades = true;
                    break;
                case 'vampirism':
                    player.maxHp = Math.max(45, Math.floor(player.maxHp * 0.4));
                    player.hp = player.maxHp;
                    player.hasVampiric = true;
                    mutatorEffects.vampirism = true;
                    break;
                case 'goliath':
                    mutatorEffects.goliath = true;
                    break;
                case 'swarm':
                    mutatorEffects.swarm = true;
                    break;
            }
        });

        GameState.mutatorEffects = mutatorEffects;
        GameState.isDailyChallenge = true;
    }
};
