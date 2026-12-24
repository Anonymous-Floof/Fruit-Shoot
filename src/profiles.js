/* src/profiles.js — player profiles. Each has its own progress, daily record and settings. */
import { Storage } from './storage.js';

const LIST_KEY = 'fruitshoot_profiles';
export const MAX_PROFILES = 8;
export const MAX_NAME = 16;
export const AVATARS = ['strawberry', 'shooter', 'kiwi', 'fast', 'spectre', 'dragonfruit', 'hunter', 'pineapple', 'tank', 'banana', 'basic', 'fig'];
const PARTS = ['progress', 'daily', 'settings'];

export const Profiles = {
    list: [],
    activeId: null,

    init() {
        try {
            const saved = JSON.parse(Storage.getItem(LIST_KEY));
            if (Array.isArray(saved?.list)) { this.list = saved.list.filter((p) => p && p.id && p.name); this.activeId = saved.active; }
        } catch (e) { console.error('Could not read the profile list:', e); }
        if (!this.list.length) { this.activeId = this.create('Player 1').id; this.save(); }
        if (!this.list.some((p) => p.id === this.activeId)) { this.activeId = this.list[0].id; this.save(); }
    },
    save() { Storage.setItem(LIST_KEY, JSON.stringify({ active: this.activeId, list: this.list })); },

    get active() { return this.list.find((p) => p.id === this.activeId); },
    /** Where one part of a profile is stored. */
    key(part, id = this.activeId) { return `fruitshoot_${id}_${part}`; },
    read(part, id) { try { return JSON.parse(Storage.getItem(this.key(part, id))); } catch { return null; } },

    cleanName: (name) => String(name).replace(/\s+/g, ' ').trim().slice(0, MAX_NAME),
    create(name, avatar) {
        if (this.list.length >= MAX_PROFILES) return null;
        const used = this.list.map((p) => p.avatar);
        const p = {
            id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            name: this.cleanName(name) || `Player ${this.list.length + 1}`,
            avatar: avatar || AVATARS.find((a) => !used.includes(a)) || AVATARS[0],
        };
        this.list.push(p); this.save();
        return p;
    },
    edit(id, name, avatar) {
        const p = this.list.find((k) => k.id === id);
        if (!p) return;
        p.name = this.cleanName(name) || p.name; p.avatar = avatar || p.avatar;
        this.save();
    },
    /** The page reloads after this, so nothing of the last player is left in memory. */
    switchTo(id) { if (this.list.some((p) => p.id === id)) { this.activeId = id; this.save(); } },
    /** Back to a new save. Name, picture and settings stay. */
    wipe(id) { for (const part of ['progress', 'daily']) Storage.removeItem(this.key(part, id)); },
    remove(id) {
        if (this.list.length < 2) return false;
        for (const part of PARTS) Storage.removeItem(this.key(part, id));
        this.list = this.list.filter((p) => p.id !== id);
        if (this.activeId === id) this.activeId = this.list[0].id;
        this.save();
        return true;
    },
};
Profiles.init();
