> [!NOTE]
> - This project was built with 99% AI assistance (Claude & Gemini families) under human oversight. 🤖
> - Expect there to be bugs and balancing issues

---

# 🍉 Fruit Shoot!

A browser-based top-down roguelite shooter where you battle waves of sentient fruit armed with nothing but a blender. Survive as long as possible, level up, collect upgrades, and crush every boss in your path.

---

## 🎮 Gameplay

Fight across five arenas. Each has three waves and a boss, then the last stand: 90 seconds against all of them. Fruit drop vitamins; collect them to level up and bolt new parts onto your blender. Win, then stop there or carry on in endless mode.

| Input | Action |
|---|---|
| `WASD` / arrow keys | Move |
| Hold left click | Fire at the cursor |
| `Space` | Dash. Dodging a shot at the last moment is a **perfect dodge** |
| `E` / right click | Purée, once the dial is full |
| `1`–`5`, `R` | Pick an upgrade, re-roll |
| `Esc` / `Tab` | Pause |

---

## ✨ Features

### 🗺️ 5 Arenas
| Arena | Watch out for | Boss |
|---|---|---|
| The Orchard | Bouncy toadstools, fizz barrels | **Melon Monarch**: rolls, leaps and spits seeds |
| The Countertop | Hobs that cycle on and off | **Citrus King**: acid, juice jets, a thrown crown |
| The Deep Freeze | Slippery ice, falling icicles | **Berry Baron**: walls, cages and copies of himself |
| Sun-Dried Dunes | Quicksand | **Prickle Pear Tyrant**: burrows, plants pods, calls sandstorms |
| Dragon’s Cauldron | Lava and geysers | **Dragon Fruit Overlord**: the final ingredient |

Every boss has three phases, and marks its big attacks on the floor first. Smash crates for power-ups; shoot fizz barrels when fruit crowd around them.

### 🌀 Purée and perfect dodges
Kills, damage and perfect dodges charge the Purée dial. Release it to pull everything in and blend it.

### 🚦 Reading the screen
Each colour means one thing: **red** is danger, **green** is vitamins and healing, **cyan** is your dash, **purple** is Purée and **gold** is a reward. Dash charges, Purée and power-up timers sit around the blender itself, and a red marker shows where a hit came from. You can turn these and the edge flashes off in Settings.

### 🧪 7 Recipes
Some upgrades work together. Own both ingredients and a bonus switches on, such as Citrus Burn + Freeze Dried = **Thermal Shock**. Upgrade cards tell you when one is close.

### 🔫 9 Weapons
Unlock them in the shop, start with one, or swap mid-run with a Legendary upgrade.

| Weapon | Description |
|---|---|
| Standard Blade | Balanced and reliable |
| Pit Cannon | Heavy pits that punch through 3 fruit |
| Seed Spitter | Rapid fire, low damage |
| Melon Mortar | Explodes over a wide area |
| Zest Blaster | Fast, accurate citrus bolts |
| Rot Beam | Slow, heavy globs that shove crowds |
| Shotgun Seeds | Six pellets at close range |
| Laser Zest | A continuous, instant beam |
| Boomerang Blade | Cuts through everything, twice |

### 🍊 26 Fruit, 4 Elite variants
Chargers, splitters, teleporters, reflectors, mimics and more. Elites are Swift, Armoured, Volatile or Juicy, and drop extra vitamins. Fruit you've met are recorded in the Bestiary with a tip for beating them.

### 🎲 Seeded runs
Every run has a seed. The same seed gives the same arenas, waves of fruit, boss attack order and upgrade offers, so you can replay a run or race a friend on it. It isn't a recording: fruit react to where you are, and crits and shot spread stay random.

- **Even start** turns off shop upgrades and opens every class and weapon, so everyone starts equal.
- **Just for the score:** a run on a chosen seed gives no Essence, achievements, records or lifetime totals. It only counts on that seed's leaderboard
- **Copy challenge** on the results screen gives you a code with the seed and your score. A friend pastes it into Seeded run and sees the score to beat.
- Friends need the same version of the game. Profiles on one computer share a leaderboard for each seed.

### 👥 Player profiles
Up to 8 people can play in the same browser. Each profile has its own progress, daily challenge and settings, and can be erased or deleted without touching the others.

### 🎯 Cursor
A high-contrast crosshair with rings that react when you fire, land a hit or aim at fruit, and stand out more as the screen fills up. Change its size, turn off the effects or use your normal pointer in Settings.

### 📊 Results screen
See what defeated you, your loadout, and which parts of your build dealt the damage.

### 🎭 Classes, blessings and curses
Five classes, one blessing of three to choose from, and an optional curse for +25% Essence.

### 💎 Between runs
Runs scale hard on purpose. Early ones end in the middle arenas and pay for the shop; beating the Juicing Hour and reaching endless is the goal once you've unlocked everything.

- **Essence** from runs, achievements and the daily challenge buys permanent upgrades and weapons. A run pays nothing until you reach the first boss, and later waves pay more
- **Prestige** once every permanent upgrade is maxed, for four exclusive upgrades
- **Daily challenge** with the same rules, arenas and fruit for everyone that day
- **47 achievements**, the last 10 runs, and lifetime totals

---

## 🚀 Running the game

- **Easiest:** open `fruit-shoot-standalone.html`. It holds the whole game, sounds included.
- **Windows:** double-click `Play Game.bat` (needs Python).
- **Anywhere:** run `python server.py`, then open `http://localhost:8000`.

---

## 🗂️ Project Structure

```
Fruit Shoot/
├── index.html, style.css           # Page and styling
├── fruit-shoot-standalone.html     # Built from everything below; don't edit by hand
├── server.py, Play Game.bat        # Local server and launcher
├── assets/sfx/                     # Sound effects
├── tools/
│   ├── build_standalone.py         # Rebuilds the standalone file
│   ├── build_release.py            # Zips the game for players into dist/
│   ├── playtest.js                 # A bot that plays the game, for balance checks
│   └── sfx/                        # The sound designs
└── src/
    ├── main.js          # Input and start-up
    ├── engine.js        # Fixed-step loop and rendering
    ├── state.js         # Shared state, arena and camera
    ├── config.js        # Weapons, fruit, stages, upgrades, recipes, events
    ├── director.js      # Waves, spawning, bosses, the Juicing Hour
    ├── player.js, enemies.js, bosses.js
    ├── combat.js        # Shots, hits, area damage
    ├── world.js         # Arenas, obstacles, hazards
    ├── pickups.js       # Vitamins and power-ups
    ├── fx.js, sprites.js, icons.js
    ├── audio.js, music.js
    ├── ui.js            # HUD and menus
    └── progression.js, achievements.js, challenges.js, settings.js, profiles.js, storage.js, rng.js, cursor.js, smooth.js
```

**After changing the game,** rebuild the standalone file:

```bash
python tools/build_standalone.py
```

To send the game to someone, run `python tools/build_release.py` and share `dist/Fruit-Shoot.zip`.

**To check balance,** open the game through the server and run this in the browser console. Your save is put back afterwards.

```js
const { playtest } = await import('/tools/playtest.js');
await playtest({ runs: 5, weapon: 'sniper', perm: 'max' }); // a fully upgraded save
```

---

## 🛠️ Tech Stack

- **Vanilla HTML/CSS/JavaScript**, ES modules, no frameworks
- **Canvas 2D** for the game, drawn entirely in code
- **Web Audio** for playback and the generated music. The sound effects are synthesized ahead of time from `tools/sfx/build_sfx.py`
- **localStorage** for saves
- **Google Fonts**: [Fredoka](https://fonts.google.com/specimen/Fredoka)
