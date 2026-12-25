"""Generate original, deterministic Kai decorative background artwork.
Run with Python, Pillow and NumPy (development-only). No network inputs.
The left side stays dark for editorial copy; the right side carries the silk fold.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/design/gradients'
OUT.mkdir(exist_ok=True)

# name, ratio, highlight, midtone, deep tone, phase, sweep, seed
RECIPES = [
    ('vault', 3, (196,110,73), (100,52,59), (34,30,51), .25, .48, 101),
    ('reader', 16/9, (195,132,107), (95,58,87), (35,29,53), -.25, -.22, 102),
    ('library', 16/9, (145,178,204), (58,92,139), (26,36,64), .55, .38, 103),
    ('browse', 16/9, (181,132,199), (103,69,137), (34,32,63), -.6, -.48, 104),
    ('anime', 4.28, (207,116,132), (101,53,107), (38,27,64), .9, .45, 105),
    ('anime-neon', 16/9, (146,171,219), (68,72,168), (40,28,66), -.9, .65, 106),
    ('anime-torii', 16/9, (206,137,94), (121,60,65), (40,31,53), .1, -.62, 107),
    ('anime-train', 16/9, (151,182,193), (61,104,144), (33,34,69), .4, -.35, 108),
    ('stories', 3, (179,143,199), (83,59,126), (31,32,56), -.4, .72, 109),
    ('appearance', 16/9, (178,184,199), (86,96,124), (34,38,53), .8, -.4, 110),
]

def render(name, ratio, hi, mid, deep, phase, sweep, seed, width=3072):
    height = round(width/ratio)
    x = np.linspace(0, 1, width, dtype=np.float32)[None,:]
    y = np.linspace(0, 1, height, dtype=np.float32)[:,None]
    # Broad swept gradient, stretched across the right of the canvas.
    # Soft asymmetric curves emulate lit satin rather than literal objects.
    curve = .47 + sweep*(x-.65) + .21*np.sin(4.0*x+phase)
    wave = y - curve + .12*np.sin(7*x + 3*y + phase)
    edge = np.exp(-((wave-.02)/.13)**2)
    glow = np.exp(-((x-.79)/.45)**2 - ((y-.43)/.75)**2)
    sheen = np.exp(-((wave+.18)/.35)**2)
    shadow = np.exp(-((wave-.26)/.22)**2)
    arc = np.exp(-((wave+.04)/.065)**2) * np.exp(-((x-.86)/.31)**2)
    # Distinct geometry, not merely recoloured ribbons: broad arc, atmospheric
    # lobes, corner wash, cropped crescent, horizon and graphite wave.
    if name in {'vault','vault-tile'}:
        arc_curve=.15+.75*(x-.95)**2
        edge=np.exp(-((y-arc_curve)/.26)**2)
        sheen=np.exp(-((y-arc_curve-.21)/.52)**2)
        arc=np.exp(-((y-arc_curve+.03)/.095)**2)*np.exp(-((x-.92)/.43)**2)
        shadow=np.exp(-((y-arc_curve-.37)/.24)**2)
    elif name in {'library','anime-train'}:
        upper=np.exp(-((x-.86)/.40)**2-((y-.08)/.49)**2)
        lower=np.exp(-((x-.69)/.43)**2-((y-.88)/.49)**2)
        edge=.45*upper+.55*lower
        sheen=np.minimum(1,.75*upper+.6*lower)
        arc=.5*np.exp(-((y-.72+.3*np.sin(4*x+phase))/.24)**2)*glow
        shadow=np.exp(-((y-.47)/.22)**2)*.7
    elif name in {'browse','stories'}:
        corner=np.exp(-((x-.95)/.31)**2-((y-.14)/.56)**2)
        secondary=np.exp(-((x-.72)/.39)**2-((y-.87)/.62)**2)
        edge=.7*corner+.35*secondary
        sheen=np.minimum(1,corner+secondary*.72)
        arc=.4*corner
        shadow=np.exp(-((x-.69)/.22)**2-((y-.45)/.31)**2)
    elif name in {'anime','anime-neon'}:
        radius=np.sqrt(((x-.92)/.72)**2+((y-.35)/1.1)**2)
        ring=np.exp(-((radius-.42)/.10)**2)
        edge=ring
        sheen=np.exp(-((radius-.25)/.39)**2)
        arc=ring*np.exp(-((y-.55)/.43)**2)
        shadow=np.exp(-((radius-.12)/.12)**2)
    elif name in {'appearance','anime-torii'}:
        horizon=.32 + .3*np.sin(2.4*x+phase)
        edge=np.exp(-((y-horizon)/.20)**2)
        sheen=np.exp(-((y-horizon+.18)/.5)**2)
        arc=.65*np.exp(-((y-horizon)/.095)**2)*glow
        shadow=np.exp(-((y-horizon-.29)/.22)**2)
    reveal = 1/(1+np.exp(-8*(x-.40)))
    # Compose in low-luminance sRGB, keeping the copy area neutral.
    base = np.array([10,12,17],dtype=np.float32)
    image = np.empty((height,width,3),dtype=np.float32)
    deep=np.asarray(deep);mid=np.asarray(mid);hi=np.asarray(hi)
    for c in range(3):
        value = base[c] + (deep[c]-base[c])*(.30+.7*glow)*reveal
        value += (mid[c]-deep[c]) * reveal * (.52*sheen+.26*glow)
        value += (hi[c]-mid[c]) * reveal * (.50*edge+.27*arc)
        value *= 1-.22*shadow*reveal
        image[:,:,c] = value
    # Deliberately tiny monochrome dither avoids visible 8-bit gradient bands.
    # Keep it low enough for smooth WebP compression, not distracting grain.
    image += np.random.default_rng(seed).normal(0,.38,(height,width,1)).astype(np.float32)
    rgb=Image.fromarray(np.uint8(np.clip(image,0,255)),'RGB')
    return rgb

for recipe in RECIPES:
    art=render(*recipe)
    name=recipe[0]
    art.save(OUT/f'{name}.webp',quality=91,method=3)
    if name in {'vault','reader','library','browse'}:
        art.filter(ImageFilter.GaussianBlur(2.2)).save(OUT/f'{name}-soft.webp',quality=88,method=3)
    print(name,art.size,(OUT/f'{name}.webp').stat().st_size)

# Coordinated small empty-state thumbnail, not a title cover.
vault=render('vault-tile',1,(196,110,73),(100,52,59),(34,30,51),.25,.48,101,width=480)
vault.resize((240,240),Image.Resampling.LANCZOS).save(ROOT/'src/assets/design/resume/vault-gradient.webp',quality=92,method=4)
