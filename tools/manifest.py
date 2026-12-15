"""Write a public website inventory and a flat release download manifest."""
from hashlib import sha256
from pathlib import Path
from inputs import MAPS
from zipfile import ZipFile


def manifest(paths, root):
    return "".join(sha256(path.read_bytes()).hexdigest()+"  "+str(path.relative_to(root))+"\n"
                   for path in sorted(paths))


site=Path("docs")
files=[p for p in site.rglob("*") if p.is_file() and p.name not in ("SHA256SUMS",".DS_Store")]
(site/"SHA256SUMS").write_text(manifest(files,site))
if not Path("tmp/earth-phases-2027-4k.zip").exists():
    raise SystemExit(0)  # Site-only checkout
release=manifest(site.glob("print/*.pdf"),site/"print")+manifest(site.glob("data/*"),site/"data")
release+=manifest([Path("tmp/earth-phases-2027-4k.zip")],Path("tmp"))
if Path("tmp/maps").exists():
    textures=Path("tmp/earth-phases-textures.zip")
    with ZipFile(textures,"w") as archive:
        for name,expected in MAPS.items():
            src=Path(f"tmp/maps/8k_earth_{name}.jpg")
            assert sha256(src.read_bytes()).hexdigest()==expected
            archive.write(src,src.name)
        archive.write("LICENSES/CC-BY-4.0.txt","CC-BY-4.0.txt")
        archive.writestr("CREDIT.txt","Solar System Scope / INOVE, Earth Day Map, Earth Clouds and Earth Night Map. "
                         "Based on NASA imagery. Unmodified 8K JPEGs. https://www.solarsystemscope.com/textures/ "
                         "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/")
    release+=manifest([textures],Path("tmp"))
Path("tmp/SHA256SUMS").write_text(release)
