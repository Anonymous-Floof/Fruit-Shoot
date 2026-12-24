"""Builds the Fruit Shoot! sound project (tools/sfx/project.json).

Palette: wet fruit (band-passed noise + falling sines), a glass jar and wooden
board (modal), a buzzy blender motor (saw/FM). Musical cues share C major
pentatonic so level-ups, combos and recipes sit together.

Usage:  python build_sfx.py <path to the sound-effects skill's scripts folder>
"""
import sys, os
sys.path.insert(0, sys.argv[1])
from sfxkit import *

HERE = os.path.dirname(os.path.abspath(__file__))

def squelch(start, length, lo, hi, gain=8, q=2.2):
    """Wet pulp: noise through a band-pass that dives, with a fast flutter."""
    l = noise(start, length, 'pink', env=decay(length, 0.003), gain=gain,
              filt={'type': 'bandpass', 'cutoff': [[0, hi], [length * .6, lo], [length, lo * 1.3]], 'q': q})
    l['tremolo'] = {'rate_hz': 38, 'depth': 0.45}
    return l

def drip(start, hz, length=0.07, gain=-6):
    """A single droplet: a sine flicking upward."""
    return tone(start, length, [[0, hz], [length, hz * 1.7]], 'sine', env=decay(length, 0.002), gain=gain)

def bell(start, hz, length=0.5, gain=-4):
    return fm(start, length, hz, ratio=3.5, index=[[0, 1.4, 'db'], [length * .5, 0.15], [length, 0.05]],
              env=decay(length, 0.002), gain=gain)

def pluck(start, hz, length=0.28, gain=-3):
    return modal(start, length, hz, 24, modes=4, hardness=.55, gain=gain, detune=4)

def motor(start, length, a, b, gain=-6, cut=1800):
    l = tone(start, length, [[0, a], [length, b]], 'saw', env=[[0, 0], [.02, 1], [length * .7, .8], [length, 0]],
             gain=gain, filt={'type': 'lowpass', 'cutoff': cut, 'q': .8})
    l['tremolo'] = {'rate_hz': 46, 'depth': 0.35}
    return l

C4, D4, E4, G4, A4, C5, D5, E5, G5, A5, C6, D6, E6, G6, C7 = (
    261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3, 784.0, 880.0, 1046.5, 1174.7, 1318.5, 1568.0, 2093.0)

SHOT = {'pitch_cents': 60, 'gain_db': 1.0, 'time_pct': 5}
s = []
def add(*a, **k): s.append(sound(*a, **k))

# ── Weapons: heard constantly, so short and understated ────────────────────
add('shoot_blade', 'impact', 'Standard blade: a small pip spat from the jar.', [
    tone(0, .09, [[0, 620], [.09, 240]], 'triangle', env=decay(.09, .002), gain=-3),
    noise(0, .045, 'white', env=decay(.045), gain=0, filt=bp(2600, 1.2))], vary=SHOT, trim_db=-11)
add('shoot_sniper', 'impact', 'Pit cannon: a hard stone leaving a heavy barrel.', [
    crack(0, -3, 2200, .010), thump(0, 210, 48, .28, gain=0),
    modal(0, .14, 520, 5, modes=5, hardness=.9, gain=-6),
    noise(.004, .22, 'pink', env=decay(.22), gain=6, filt=lp(1400))], vary=SHOT, trim_db=-6)
add('shoot_minigun', 'impact', 'Seed spitter: dry little ticks, very frequent.', [
    modal(0, .045, 1150, 3, modes=3, hardness=.7, gain=-2),
    noise(0, .03, 'white', env=decay(.03), gain=2, filt=bp(1900, 1.4))], vary=SHOT, trim_db=-15, variants=5)
add('shoot_rocket', 'impact', 'Melon mortar: a hollow tube thump and a breath of air.', [
    thump(0, 170, 60, .22, gain=0), whoosh(.01, .26, 320, 1100, gain=10, peak=.25),
    modal(0, .12, 190, 4, modes=4, hardness=.4, gain=-4)], vary=SHOT, trim_db=-7)
add('shoot_plasma', 'scifi', 'Zest laser: a bright citrus zip.', [
    fm(0, .11, [[0, 1900], [.11, 520]], ratio=1.5, index=[[0, 2.2], [.11, .2]], env=decay(.11), gain=-4),
    noise(0, .05, 'white', env=decay(.05), gain=-4, filt=hp(4200))], vary=SHOT, trim_db=-12)
add('shoot_void', 'scifi', 'Rot beam: a slow, sour gulp.', [
    fm(0, .3, [[0, 160], [.3, 62]], ratio=.5, index=[[0, 3], [.3, .8]], env=decay(.3, .01), gain=-2),
    squelch(0, .2, 180, 520, 8)], vary=SHOT, trim_db=-8)
add('shoot_shotgun', 'impact', 'Shotgun seeds: a wide husky burst.', [
    crack(0, -4, 1800, .012), thump(0, 180, 70, .15, gain=-2),
    noise(0, .16, 'white', env=decay(.16), gain=4, filt={'type': 'lowpass', 'cutoff': [[0, 6500], [.16, 700]], 'q': .8})],
    vary=SHOT, trim_db=-8)
add('shoot_laser', 'scifi', 'Beam tick, played as the beam re-fires: kept soft.', [
    fm(0, .06, [[0, 980], [.06, 860]], ratio=2, index=.8, env=decay(.06, .004), gain=-6),
    noise(0, .05, 'white', env=decay(.05, .004), gain=-6, filt=bp(5200, 2))], vary=SHOT, trim_db=-17, variants=4)
add('shoot_boomerang', 'impact', 'Boomerang blade: a spinning whirr.', [
    dict(whoosh(0, .30, 420, 1500, gain=12, q=2.4, peak=.35), tremolo={'rate_hz': 21, 'depth': .7}),
    modal(0, .1, 900, 14, modes=3, hardness=.6, gain=-14)], vary=SHOT, trim_db=-9)

# ── Fruit ──────────────────────────────────────────────────────────────────
add('hit', 'impact', 'A seed landing in flesh.', [
    squelch(0, .06, 700, 1700, 9, 1.6), thump(0, 240, 130, .05, gain=-10)], vary=SHOT, trim_db=-15, variants=5)
add('crit', 'impact', 'A critical hit: a snap with a bright ring over the squish.', [
    crack(0, -5, 3800, .006), squelch(0, .09, 700, 2100, 8), bell(0, 1760, .16, -14)], vary=SHOT, trim_db=-10)
add('splat_small', 'impact', 'A small fruit bursting.', [
    squelch(0, .13, 420, 1900, 12, 1.5), thump(0, 330, 120, .08, gain=-5), drip(.05, 900, .05, -14)],
    vary=dict(SHOT, pitch_cents=140), trim_db=-10, variants=6)
add('splat_big', 'impact', 'A heavy fruit bursting: rind crack, pulp and drips.', [
    crack(0, -6, 1500, .012), modal(0, .12, 210, 3, modes=5, hardness=.6, gain=-5),
    squelch(.004, .28, 200, 1300, 14, 1.3), thump(0, 170, 52, .22, gain=-1),
    drip(.13, 620, .06, -13), drip(.21, 840, .05, -16)], vary=dict(SHOT, pitch_cents=120), trim_db=-6, variants=4)
add('explode', 'impact', 'Juice bomb: a wet blast.', [
    crack(0, -3, 2400, .01), thump(0, 150, 36, .42, gain=2), rumble(0, 210, .6, gain=6),
    squelch(.01, .38, 240, 2600, 13, .9), drip(.22, 700, .06, -14), drip(.31, 980, .05, -16)],
    chain={'room': {'size': .8, 'decay': .4, 'mix': .12}}, vary=SHOT, trim_db=-4, crackle=True)
add('enemy_shoot', 'impact', 'Fruit spitting a seed at you: lower and rounder than your shots.', [
    tone(0, .1, [[0, 210], [.1, 330]], 'triangle', env=decay(.1, .004), gain=-4),
    noise(0, .05, 'pink', env=decay(.05), gain=6, filt=bp(900, 1.4))], vary=SHOT, trim_db=-15)
add('elite', 'magic', 'An elite arrives: two sour rising stabs.', [
    fm(0, .16, 220, ratio=1.41, index=2, env=decay(.16, .005), gain=-4),
    fm(.12, .34, 311, ratio=1.41, index=[[0, 2.6], [.34, .4]], env=decay(.34, .005), gain=-2)],
    trim_db=-8, variants=2, vary={'pitch_cents': 40})

# ── Player ─────────────────────────────────────────────────────────────────
add('hurt', 'impact', 'The jar takes a hit: glass knock over a heavy thud.', [
    crack(0, -4, 2600, .008), modal(0, .3, 1240, 60, modes=5, hardness=.75, gain=-11),
    thump(0, 150, 52, .24, gain=1), squelch(0, .12, 300, 900, 8)], vary=SHOT, trim_db=-2)
add('dash', 'impact', 'A fast slosh.', [
    whoosh(0, .24, 500, 2600, gain=12, peak=.3), squelch(.02, .16, 400, 900, 4)], vary=SHOT, trim_db=-8)
add('perfect_dodge', 'magic', 'Dashing through a shot: time sinks (a long falling sine) under one glass glint.', [
    tone(0, .55, [[0, 880], [.12, 300], [.55, 58]], 'sine', env=decay(.55, .004), gain=2),
    whoosh(0, .45, 3800, 300, gain=9, peak=.12), bell(0, C7, .4, -10)],
    trim_db=-3, variants=2, vary={'pitch_cents': 15})
add('dash_ready', 'ui', 'Dash is back: air sucked in, then a wooden tok. No notes, so it is never mistaken for a reward.', [
    noise(0, .13, 'pink', env=[[0, .35], [.12, 1], [.13, 0]], gain=5, filt={'type': 'bandpass', 'cutoff': [[0, 500], [.13, 2800]], 'q': 2}),
    modal(.125, .09, 340, 4, modes=4, hardness=.7, gain=0)], trim_db=-10, variants=1)
add('ult_ready', 'scifi', 'Puree is charged: the motor revs twice, brm-BRRM. The only motor cue besides Puree itself.', [
    motor(0, .16, 62, 105, -2, cut=1500), motor(.2, .5, 70, 185, 0, cut=2600),
    tone(.2, .5, [[0, 140], [.5, 370]], 'saw', env=[[0, 0], [.1, .7], [.4, 1], [.5, 0]], gain=-11, filt=lp(2200)),
    thump(.2, 130, 50, .2, gain=-3)], trim_db=-3, variants=1)
add('ult', 'scifi', 'PUREE: the motor winds up and everything goes round.', [
    motor(0, 2.3, 58, 176, -2, cut=[[0, 500], [.6, 2600], [2.3, 700]]),
    dict(whoosh(0, 2.2, 260, 1900, gain=12, q=1.2, peak=.45), tremolo={'rate_hz': 9, 'depth': .5}),
    thump(0, 160, 40, .35, gain=2), squelch(.25, 1.7, 260, 1100, 9)], trim_db=-2, variants=1)
add('ult_end', 'impact', 'The lid pops off.', [
    crack(0, -2, 1700, .012), thump(0, 210, 42, .4, gain=2), squelch(.01, .4, 300, 2400, 13, 1),
    drip(.2, 760, .06, -12), drip(.3, 1020, .05, -14)], trim_db=-2, variants=1)
add('shield_block', 'impact', 'A peel shield eats a shot: a dented-pan tonk.', [
    modal(0, .2, 305, 13, modes=6, hardness=.9, gain=-1), modal(0, .16, 473, 16, modes=5, hardness=.9, gain=-7)], vary=SHOT, trim_db=-10)
add('game_over', 'scifi', 'The blender dies: motor runs down, glass gives.', [
    motor(0, 1.3, 170, 34, -3), crack(.02, -5, 3000, .01), modal(.02, .7, 1500, 90, modes=6, hardness=.8, gain=-10),
    modal(.12, .5, 2230, 90, modes=5, hardness=.8, gain=-15), thump(0, 140, 38, .5, gain=1),
    pluck(.55, E4, .4, -6), pluck(.75, D4, .4, -6), pluck(.95, C4, .7, -4)], trim_db=0, variants=1, crackle=True)

# ── Pickups and progress (C major pentatonic) ──────────────────────────────
add('orb', 'magic', 'Vitamin orb: the engine raises its pitch as orbs chain.', [
    drip(0, 760, .055, -4), pluck(0, C6, .08, -10)], trim_db=-16, variants=3, vary={'pitch_cents': 20})
add('level_up', 'magic', 'Level up: marimba run into a held chord.', [
    pluck(0, C5, .3), pluck(.075, E5, .3), pluck(.15, G5, .3), bell(.225, C6, .8, -5),
    pluck(.225, G5, .5, -7), tone(.225, .7, C5, 'sine', env=decay(.7, .01), gain=-9), drip(.3, 1500, .06, -16)],
    chain={'room': {'size': .7, 'decay': .5, 'mix': .12}}, trim_db=-3, variants=1)
add('upgrade', 'ui', 'A part bolts onto the blender: ratchet, clunk, motor blip.', [
    *[modal(i * .045, .04, 1500 + i * 180, 3, modes=3, hardness=.9, gain=-5) for i in range(4)],
    modal(.2, .16, 190, 6, modes=6, hardness=.8, gain=1), thump(.2, 160, 60, .14, gain=-2), motor(.24, .28, 80, 170, -8)],
    trim_db=-4, variants=2, vary={'pitch_cents': 10})
add('recipe', 'magic', 'A recipe completes: the full pentatonic up, then a shimmer.', [
    *[pluck(i * .06, f, .35, -3) for i, f in enumerate((C5, D5, E5, G5, A5, C6))],
    bell(.36, E6, 1.0, -6), bell(.36, C6, 1.1, -6), bell(.42, G6, .9, -11),
    motor(0, .45, 80, 150, -14)], chain={'room': {'size': 1, 'decay': .8, 'mix': .18}}, trim_db=-1, variants=1)
add('combo', 'impact', 'Combo milestone: a quick rattle rising into a clap.', [
    *[noise(i * .038, .03, 'white', env=decay(.03), gain=-2 + i, filt=bp(1800 + i * 700, 2)) for i in range(5)],
    crack(.2, -2, 2600, .01), noise(.2, .14, 'white', env=decay(.14), gain=6, filt=bp(1700, .9))],
    trim_db=-7, variants=1, crackle=True)
add('pickup', 'impact', 'A power-up is gulped down: three bubbles, falling.', [
    drip(0, 620, .09, -1), drip(.085, 430, .1, 0), drip(.18, 270, .14, 2), squelch(.0, .12, 300, 900, 7),
    thump(.18, 190, 80, .14, gain=-4)], trim_db=-4, variants=2, vary={'pitch_cents': 30})
add('heal', 'magic', 'Healing: a warm swell that rises, with no attack at all.', [
    *[tone(0, .75, [[0, f * .75], [.4, f], [.75, f]], 'triangle', env=[[0, 0], [.3, 1], [.5, .8], [.75, 0]], gain=g) for f, g in ((G4, -3), (C5, -4), (E5, -6))],
    noise(0, .6, 'pink', env=[[0, 0], [.35, 1], [.6, 0]], gain=-2, filt=bp(1500, 1))], trim_db=-4, variants=1)
add('crate', 'impact', 'A fruit crate smashed.', [
    crack(0, -4, 2000, .01), modal(0, .16, 260, 3.2, modes=7, hardness=.8, gain=-1),
    modal(.035, .12, 410, 3, modes=5, hardness=.8, gain=-6), modal(.08, .1, 330, 3, modes=5, hardness=.7, gain=-9),
    noise(0, .16, 'pink', env=decay(.16), gain=6, filt=bp(1300, .8))], vary=dict(SHOT, pitch_cents=100), trim_db=-7, crackle=True)
add('freeze', 'magic', 'Ice cube: everything stops.', [
    noise(0, .4, 'white', env=decay(.4, .01), gain=0, filt=hp(5200)), bell(0, 2637, .5, -8), bell(.05, 3136, .5, -11),
    modal(0, .3, 2900, 110, modes=5, hardness=.8, gain=-12)], trim_db=-5, variants=1)

# ── Waves and stages ───────────────────────────────────────────────────────
add('wave', 'scifi', 'Wave cleared: a two-note horn.', [
    *[tone(t, l, f, 'saw', env=[[0, 0], [.03, 1], [l * .7, .8], [l, 0]], gain=g, filt=lp(1300)) for t, l, f, g in
      ((0, .16, G4 / 2, -5), (0, .16, G4, -9), (.18, .55, C4, -4), (.18, .55, G4, -8), (.18, .55, C5, -11))]],
    trim_db=-4, variants=1)
add('stage', 'magic', 'Travelling to the next arena: a pour and a chord.', [
    whoosh(0, 1.3, 240, 1700, gain=12, peak=.6), squelch(.1, .9, 350, 900, 7),
    bell(.8, C5, 1.2, -5), bell(.86, G5, 1.2, -7), bell(.92, E6, 1.2, -10)], trim_db=-3, variants=1)
add('hazard_warn', 'scifi', 'Something is about to land on you: two flat alarm beeps.', [
    tone(0, .07, 740, 'square', env=[[0, 0], [.004, 1], [.06, 1], [.07, 0]], gain=-8, filt=lp(3000)),
    tone(.11, .07, 740, 'square', env=[[0, 0], [.004, 1], [.06, 1], [.07, 0]], gain=-8, filt=lp(3000))], trim_db=-10, variants=1)

# ── Bosses ─────────────────────────────────────────────────────────────────
add('boss_spawn', 'scifi', 'A boss arrives: drum, growl and a sour horn.', [
    thump(0, 120, 34, .8, gain=3), rumble(0, 160, 1.7, gain=8, attack=.05), modal(0, .4, 92, 9, modes=6, hardness=.4, gain=-2),
    dict(fm(.25, 1.35, [[0, 62], [.4, 78], [1.35, 55]], ratio=1.01, index=[[0, 1], [.5, 5], [1.35, 1]],
            env=[[0, 0], [.2, 1], [1, .8], [1.35, 0]], gain=-3), tremolo={'rate_hz': 34, 'depth': .5}),
    tone(.5, 1.0, 116.5, 'saw', env=[[0, 0], [.08, 1], [.7, .7], [1.0, 0]], gain=-10, filt=lp(900)),
    tone(.5, 1.0, 164.8, 'saw', env=[[0, 0], [.08, 1], [.7, .7], [1.0, 0]], gain=-11, filt=lp(900))],
    chain={'room': {'size': 1.6, 'decay': 1.1, 'mix': .18}}, trim_db=0, variants=1)
add('boss_phase', 'scifi', 'A boss gets angry: rind tearing and a roar.', [
    crack(0, -3, 1800, .014), thump(0, 160, 38, .5, gain=2),
    dict(fm(.02, .9, [[0, 96], [.25, 140], [.9, 60]], ratio=.99, index=[[0, 3], [.3, 7], [.9, 1]],
            env=[[0, 0], [.05, 1], [.55, .8], [.9, 0]], gain=-3), tremolo={'rate_hz': 41, 'depth': .6}),
    squelch(0, .5, 260, 1500, 11, 1)], chain={'room': {'size': 1.4, 'decay': .8, 'mix': .15}}, trim_db=0, variants=1)
add('boss_death', 'impact', 'A boss bursts: three wet blasts and a payoff chord.', [
    crack(0, -2, 2200, .014), thump(0, 170, 34, .7, gain=2), squelch(0, .5, 240, 2200, 13, 1),
    thump(.22, 150, 40, .4, gain=-2), squelch(.22, .4, 300, 2600, 10, 1), thump(.42, 190, 32, .9, gain=2),
    rumble(.4, 220, 1.4, gain=7), squelch(.42, .8, 200, 2800, 12, .9),
    *[pluck(.85 + i * .09, f, .6, -4) for i, f in enumerate((C5, E5, G5, C6))], bell(1.21, E6, 1.1, -8)],
    chain={'room': {'size': 1.3, 'decay': .8, 'mix': .14}}, trim_db=1, variants=1, crackle=True)
add('slam', 'impact', 'Something enormous lands.', [
    crack(0, -5, 1200, .014), thump(0, 130, 30, .55, gain=3), rumble(0, 180, .8, gain=8),
    modal(0, .2, 110, 4, modes=6, hardness=.5, gain=-2), squelch(0, .22, 380, 1500, 14, .9),
    noise(0, .18, 'pink', env=decay(.18), gain=10, filt=bp(620, .8))], vary=SHOT, trim_db=-1, variants=2)
add('charge', 'scifi', 'Boss wind-up: rises until the attack lands.', [
    fm(0, .6, [[0, 130], [.6, 420]], ratio=1.01, index=[[0, .6], [.6, 3.5]], env=[[0, 0], [.5, 1], [.6, 0]], gain=-5),
    noise(0, .6, 'pink', env=[[0, 0], [.52, 1], [.6, 0]], gain=4, filt={'type': 'bandpass', 'cutoff': [[0, 400], [.6, 2400]], 'q': 1.5})],
    trim_db=-9, variants=2, vary={'pitch_cents': 40})
add('volley', 'impact', 'A boss volley: a thick burst of seeds.', [
    thump(0, 260, 110, .1, gain=-4), noise(0, .12, 'pink', env=decay(.12), gain=9, filt=bp(1000, 1)),
    fm(0, .12, [[0, 420], [.12, 200]], ratio=1.5, index=1.6, env=decay(.12), gain=-7)], vary=SHOT, trim_db=-10, variants=3)
add('fire', 'impact', 'Fire breath and lava: a rushing flare.', [
    noise(0, .7, 'brown', env=[[0, 0], [.08, 1], [.45, .7], [.7, 0]], gain=8, filt=lp(900)),
    noise(0, .7, 'pink', env=[[0, 0], [.06, 1], [.4, .5], [.7, 0]], gain=8, filt={'type': 'bandpass', 'cutoff': [[0, 700], [.15, 2300], [.7, 600]], 'q': .8})],
    vary=SHOT, trim_db=-8, variants=2)
add('juicing_hour', 'magic', 'The Juicing Hour begins.', [
    motor(0, 1.4, 60, 190, -5), rumble(0, 160, 1.4, gain=5),
    *[pluck(i * .1, f, .4, -2) for i, f in enumerate((C5, E5, G5, C5 * 2, E6, G6))],
    bell(.6, C6, 1.2, -5), bell(.6, G5, 1.2, -6), thump(.6, 170, 40, .6, gain=1)],
    chain={'room': {'size': 1.2, 'decay': .8, 'mix': .15}}, trim_db=0, variants=1)
add('victory', 'magic', 'Juice overflow: the run is won.', [
    *[pluck(t, f, .5, -2) for t, f in ((0, C5), (.13, C5), (.26, G5), (.39, E5), (.52, G5), (.65, C6), (.91, A5), (1.04, C6), (1.3, E6))],
    *[tone(t, .5, f, 'triangle', env=decay(.5, .01), gain=-10) for t, f in ((0, C4), (.52, G4), (.91, A4 / 2 * 1), (1.3, C4))],
    bell(1.3, C6, 1.6, -5), bell(1.3, G5, 1.6, -7), bell(1.36, G6, 1.5, -12), drip(1.5, 1400, .06, -14), drip(1.62, 1750, .06, -16)],
    chain={'room': {'size': 1.1, 'decay': .9, 'mix': .16}}, trim_db=0, variants=1)
add('achievement', 'ui', 'Achievement toast.', [
    bell(0, G5, .35, -6), bell(.1, D6, .5, -5), bell(.2, G6, .7, -8)], trim_db=-6, variants=1)

# ── Interface: a fingernail on glass and wood ──────────────────────────────
add('ui_hover', 'ui', 'Pointer onto a control.', [modal(0, .04, 1900, 6, modes=2, hardness=.3, gain=-4)],
    trim_db=-17, variants=3, vary={'pitch_cents': 30}, style=False)
add('ui_click', 'ui', 'Pressing a control.', [
    modal(0, .07, 760, 5, modes=4, hardness=.6, gain=-2), drip(.01, 700, .05, -11)],
    trim_db=-9, variants=2, vary={'pitch_cents': 20}, style=False)
add('ui_back', 'ui', 'Going back.', [
    modal(0, .07, 620, 5, modes=4, hardness=.5, gain=-3), tone(.01, .08, [[0, 700], [.08, 460]], 'sine', env=decay(.08), gain=-10)],
    trim_db=-10, variants=1, style=False)
add('ui_buy', 'ui', 'Spending essence.', [
    modal(0, .25, 2100, 50, modes=4, hardness=.7, gain=-9), modal(.06, .3, 2800, 50, modes=4, hardness=.7, gain=-10),
    pluck(.06, C6, .3, -5), pluck(0, G5, .2, -5)], trim_db=-6, variants=1, style=False)
add('ui_error', 'ui', 'Not possible.', [
    fm(0, .08, 196, ratio=1.06, index=1.2, env=decay(.08, .004), gain=-4),
    fm(.1, .11, 175, ratio=1.06, index=1.2, env=decay(.11, .004), gain=-4)], trim_db=-9, variants=1, style=False)

save(os.path.join(HERE, 'project.json'), 'Fruit Shoot', s, variants=3,
     style={'space': {'size': .45, 'decay': .22, 'mix': .06}, 'tilt_db': 0},
     flows=[{'name': 'choose an upgrade', 'sounds': ['level_up', 'ui_hover', 'upgrade'], 'gap': .2},
            {'name': 'a fight', 'sounds': ['shoot_blade', 'hit', 'shoot_blade', 'crit', 'splat_small', 'orb'], 'gap': .05},
            {'name': 'boss', 'sounds': ['boss_spawn', 'charge', 'slam', 'boss_phase', 'boss_death'], 'gap': .3}],
     notes='Sample library and Surge XT not used: everything is synthesized, so no credits are needed.')
print(len(s), 'sounds')
