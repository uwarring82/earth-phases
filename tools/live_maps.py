"""Build small equirectangular textures for the browser from the pinned 8K inputs."""
from hashlib import sha256
from pathlib import Path
from PIL import Image
from inputs import MAPS


def build():
    dest = Path('docs/assets/live')
    dest.mkdir(exist_ok=True)
    for name in ('daymap', 'nightmap'):
        path = Path(f'tmp/maps/8k_earth_{name}.jpg')
        if sha256(path.read_bytes()).hexdigest() != MAPS[name]:
            raise ValueError(f'Unexpected source texture: {path}')
        with Image.open(path) as raw:
            # At the centre, a 960 px disk samples ~3000 pixels per circumference.
            # Keep city lights in a single channel, retaining fine points at small scales.
            layer = raw if name == 'daymap' else raw.getchannel('R')
            layer.resize((3072, 1536), Image.Resampling.LANCZOS).save(
                dest / (name + '.webp'), quality=88, method=6)


if __name__ == '__main__':
    build()
