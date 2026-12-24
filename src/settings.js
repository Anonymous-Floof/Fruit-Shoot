/* src/settings.js */
// PHASE 3: Settings management with localStorage persistence

import { Profiles } from './profiles.js';
import { Storage } from './storage.js';

export const Settings = {
    defaults: {
        screenShake: true,
        damageNumbers: true,
        autoFire: false,
        cameraLead: true,
        playerGauges: true,
        screenFlashes: true,
        customCursor: true,
        cursorEffects: true,
        cursorSize: 0.45,
        masterVolume: 0.7,
        sfxVolume: 0.8,
        musicVolume: 0.5
    },

    current: {},

    init() {
        // Load settings from localStorage or use defaults
        const saved = Storage.getItem(Profiles.key('settings'));
        if (saved) {
            try {
                this.current = { ...this.defaults, ...JSON.parse(saved) };
            } catch (e) {
                console.error('Failed to parse saved settings:', e);
                this.current = { ...this.defaults };
            }
        } else {
            this.current = { ...this.defaults };
        }
    },

    save() {
        Storage.setItem(Profiles.key('settings'), JSON.stringify(this.current));
    },

    get(key) {
        return this.current[key];
    },

    set(key, value) {
        this.current[key] = value;
        this.save();
    },

    reset() {
        this.current = { ...this.defaults };
        this.save();
    }
};

// Initialize settings on module load
Settings.init();
