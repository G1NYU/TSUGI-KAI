"""Bake the TSUGI particle portrait from MediaPipe's Apache-2.0 canonical face OBJ.

Run from packages/web: python scripts/build-taste-portrait.py canonical_face_model.obj
See public/licenses/mediapipe-face.txt for the pinned upstream and license.
"""
import base64
import json
import math
from pathlib import Path
import random
import struct
import sys

source = Path(sys.argv[1]).read_text().splitlines()
vertices = [tuple(map(float, s.split()[1:])) for s in source if s.startswith('v ')]
outline = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,
           148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
random.seed(924)
points = []

def mix(a, b, t):
    return a+(b-a)*t

def add(x, y, z, intensity):
    points.append((x*.113, (y+2.4)*.121, (z-1.2)*.105, min(1,max(.02,intensity))))

# Use only the outer rim, not the anatomical mesh. The broad, near-planar
# front rolls into the rim at the edge, with no features in geometry or lighting.
rim = [vertices[index] for index in outline]
edges = list(zip(rim, rim[1:] + rim[:1]))
areas = [abs(a[0]*b[1]-a[1]*b[0]) for a,b in edges]
face_rng = random.Random(925)
for a,b in face_rng.choices(edges,areas,k=3820):
    radius = math.sqrt(face_rng.random())
    along = face_rng.random()
    edge_x,edge_y,edge_z = [mix(a[i],b[i],along) for i in range(3)]
    x,y = edge_x*radius,edge_y*radius
    z = mix(4.3,edge_z,radius**3)
    intensity = .37 + .15*x/7.7 + .13*(1-radius) + face_rng.uniform(-.10,.10)
    add(x,y,z,intensity)

# A rounded cranium loft starts at the face rim and closes behind the head.
# The crown broadens evenly above both temples without shifting the face.
for _ in range(2350):
    index=random.randrange(len(outline))
    a,b=(vertices[outline[i%len(outline)]] for i in (index,index+1))
    u=random.random(); v=random.random()
    ox,oy,oz=[mix(a[i],b[i],v) for i in range(3)]
    inflate=math.sin(math.pi*u)**.7
    taper=math.cos(u*math.pi/2)
    crown=max(0,(oy-2.6)/5.7)
    x=ox*taper*(1+(.14+.60*crown*(1-crown))*inflate)
    y=oy*taper+(.70+5.0*crown**1.25)*inflate
    z=mix(oz,-8.8,u)-.88*inflate
    add(x,y,z,.10+.48*crown+.19*max(0,x/7.7)-.24*u+random.uniform(-.045,.085))

# Tapered neck and shoulder mantle: a single loft, with its bottom fading into the page.
profiles=[(-16,11.8,2.55),(-14.8,11.1,2.8),(-13.0,8.0,2.8),(-11.1,4.0,2.37),(-8.1,3.54,2.36)]
for _ in range(1550):
    y=random.uniform(-16,-8.1)
    column=next(i for i in range(1,len(profiles)) if profiles[i][0]>=y)
    a,b=profiles[column-1],profiles[column]
    t=(y-a[0])/(b[0]-a[0])
    angle=random.uniform(0,math.tau)
    x=math.cos(angle)*mix(a[1],b[1],t)
    z=math.sin(angle)*mix(a[2],b[2],t)-1.9
    fade=((y+16)/7.9)**.67
    add(x,y,z,fade*(.22+.15*max(0,z/2)+.18*max(0,x/12)+random.uniform(-.07,.15)))

dest=Path(__file__).resolve().parents[1]/'src/components/shell'
packed=b''.join(struct.pack('<hhhB',round(x*10000),round(y*10000),round(z*10000),round(intensity*255)) for x,y,z,intensity in points)
(dest/'watch-taste-portrait.json').write_text(json.dumps({'points':base64.b64encode(packed).decode()},separators=(',',':'))+'\n')
# Static LOD uses the same geometry in a fixed three-quarter pose, not a different symbol.
rng=random.Random(741)
still=[[],[],[]]
for x,y,z,energy in points:
    x,y,z=x*.98+z*.18,y,z*.98-x*.18
    projected=7.3/(7.3-z)
    if rng.random()>.26 or energy<.19:continue
    index=0 if energy>.52 else (1 if energy>.32 else 2)
    px=round((80+x*39*projected)*2)/2
    py=round((87-y*39*projected)*2)/2
    still[index].append(f'M{px:g} {py:g}h.04')
(dest/'watch-taste-portrait-still.json').write_text(json.dumps([''.join(path) for path in still],separators=(',',':'))+'\n')
