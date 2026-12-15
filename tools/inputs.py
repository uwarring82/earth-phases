"""Fetch the pinned upstream code and texture inputs into an ignored cache."""
import argparse
import hashlib
from pathlib import Path
import subprocess
from zipfile import ZipFile
from urllib.request import urlopen

REVISION = "475b3bdd06d4c5416c42562e6b0f6dd127fc92d9"
MAPS = {
    "daymap": "88ab060b6e7d241cfc590c69f528fab2b3247b738d40124cb590999a6fe44abc",
    "clouds": "c792eca228989d36ebb45d3ea6ff1198be5e21a25d70d2fbcb2124ffd14ba7f5",
    "nightmap": "9894e83a585a22c1c425e7ca4f987a9ba625bf08ecee45d3c9dcacae3c2ad5f7",
}
MODULES = ["ephemeris.mjs", "history.mjs", "vision.mjs", "vendor/astronomy-2.1.19.mjs"]


def inputs(source, archive=None, maps_only=False):
    for module in ([] if maps_only else MODULES):
        path = Path("tmp/moon-twin") / module
        path.parent.mkdir(parents=True, exist_ok=True)
        if source:
            data = subprocess.check_output(["git", "-C", source, "show", f"{REVISION}:explorer/{module}"])
        else:
            url = f"https://raw.githubusercontent.com/uwarring82/moon-twin/{REVISION}/explorer/{module}"
            data = urlopen(url, timeout=60).read()
        path.write_bytes(data)
    for name, checksum in MAPS.items():
        path = Path(f"tmp/maps/8k_earth_{name}.jpg")
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == checksum:
            continue
        if archive:
            with ZipFile(archive) as bundle:
                data = bundle.read(path.name)
        else:
            url = f"https://www.solarsystemscope.com/textures/download/{path.name}"
            data = urlopen(url, timeout=90).read()
        if hashlib.sha256(data).hexdigest() != checksum:
            raise ValueError(f"Different source map: {path}")
        path.write_bytes(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--moon-twin", help="Path to a local Moon Twin git clone")
    parser.add_argument("--maps-archive", type=Path, help="Use verified release ZIP instead of provider")
    parser.add_argument("--maps-only", action="store_true", help="Skip Moon Twin download")
    args = parser.parse_args()
    inputs(args.moon_twin, args.maps_archive, args.maps_only)
