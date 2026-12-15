"""Orthographic Earth renderer for dated Moon Twin camera vectors."""
from pathlib import Path
import argparse
import json
import numpy as np
from PIL import Image

ASSETS = Path("docs/assets")
DAYS = json.loads(Path("docs/data/earth-2027.json").read_text())
# The dates singled out on the 12 plates. Mix crescents and gibbous views.
FEATURED = [3, 10, 15, 2, 24, 4, 23, 6, 26, 10, 24, 31]
BG = (6, 10, 17)


def load_maps():
    layers = []
    for name in ("daymap", "clouds", "nightmap"):
        with Image.open(f"tmp/maps/8k_earth_{name}.jpg") as im:
            layer = np.asarray(im.convert("L" if name == "clouds" else "RGB"))
            layers.append(layer[..., None] if layer.ndim == 2 else layer)
    return np.concatenate(layers, axis=2)


def raster(day, maps, size):
    # Pixel centres in an image basis with +y up and +z toward Eagle.
    r = size / 2
    coord = (np.arange(size, dtype='f')+.5)/r - 1
    pole, prime, sun = [np.array(day[k], dtype='f') for k in ("pole","prime","light")]
    east = np.cross(pole, prime)
    out = np.empty((size, size, 3), dtype=np.uint8)
    height, width = maps.shape[:2]
    for j in range(0, size, 96):
        x, y = coord[None,:], -coord[j:j+96,None]
        z = np.sqrt(np.maximum(0, 1-x*x-y*y))

        def dot(v):
            return x*v[0]+y*v[1]+z*v[2]

        u = np.arctan2(dot(east), dot(prime)) * (width/(2*np.pi)) + width/2 - .5
        v = height/2 - .5 - np.arcsin(dot(pole).clip(-1,1)) * (height/np.pi)
        # Bilinear sampling with wrap in longitude.
        v = v.clip(0, height-1.01)
        a, b = np.floor(u).astype('i'), np.floor(v).astype('i')
        du = (u-a.astype('f'))[...,None]
        dv = (v-b.astype('f'))[...,None]
        c = (a+1) % width
        layer = ((1-dv)*((1-du)*maps[b,a] + du*maps[b,c])
                 + dv*((1-du)*maps[b+1,a] + du*maps[b+1,c]))
        land, cloud, city = layer[:,:,:3], layer[:,:,3:4]/255, layer[:,:,4:]
        incidence = dot(sun)[...,None]
        # An illustrative transfer curve for print and displays, in sRGB.
        lit = np.clip(incidence*17+0.18,0,1)
        gain = np.maximum(incidence,0)**.33
        cloud = np.minimum(cloud**.79*1.14,1)
        ocean = np.clip((land[:,:,2:3]-land[:,:,0:1])/47,0,1)
        surface = land*[1.06,1.13,1.13] + ocean*[0,20,37]
        surface = surface*(1-cloud) + cloud*[256,264,273]
        limb = 1-z[...,None]
        blue = np.array([53,144,245],dtype='f')
        haze = (limb**2.5*.55+limb**9*.62)*blue
        daylight = surface*(gain*.85+.16) + haze
        darkness = (np.maximum(city-18,0)**1.05*[.72,.56,.36]*(1-.64*cloud)
                    + cloud*[10,16,24] + [4,10,19] + limb**5*blue*.28)
        rgb = darkness*(1-lit)+daylight*lit + limb**13*blue*.32
        rgb[z<=0] = BG
        out[j:j+96] = rgb.clip(0,255).astype('uint8')
    return Image.fromarray(out)


def render(months):
    maps = load_maps()
    for month in months:
        (ASSETS/"earth").mkdir(parents=True, exist_ok=True)
        (ASSETS/"month").mkdir(parents=True, exist_ok=True)
        thumb = 160
        atlas = Image.new("RGB", (thumb*7,thumb*5), BG)
        for i, row in enumerate(d for d in DAYS if int(d["utc"][5:7]) == month):
            date = row["utc"][:10]
            hero = i+1 == FEATURED[month-1]
            globe = raster(row, maps, 1440 if hero else 800)
            globe.save(ASSETS/f"earth/{date}.webp", quality=94 if hero else 88, method=4)
            tiny = globe.resize((thumb, thumb),Image.Resampling.LANCZOS)
            atlas.paste(tiny,(i%7*thumb,i//7*thumb))
        atlas.save(ASSETS/f"month/{month:02}.webp", quality=93)
        print(f"Rendered {month:02}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("months", type=int, nargs="*")
    render(parser.parse_args().months or range(1,13))
