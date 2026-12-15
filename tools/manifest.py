"""Write a public website inventory and a flat release download manifest."""
import argparse
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
from inputs import MAPS
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def manifest(paths, root):
    return "".join(sha256(path.read_bytes()).hexdigest()+"  "+str(path.relative_to(root))+"\n"
                   for path in sorted(paths))


def write_textures(textures, maps, license_file):
    members={}
    for src,expected in maps.items():
        if not src.is_file():
            raise SystemExit(f"Missing texture: {src}")
        data=src.read_bytes()
        if sha256(data).hexdigest()!=expected:
            raise SystemExit(f"Texture SHA-256 mismatch: {src}")
        members[src.name]=data
    if not license_file.is_file():
        raise SystemExit(f"Missing texture license: {license_file}")
    members[license_file.name]=license_file.read_bytes()
    members["CREDIT.txt"]=("Solar System Scope / INOVE, Earth Day Map, Earth Clouds and Earth Night Map. "
                           "Based on NASA imagery. Unmodified 8K JPEGs. https://www.solarsystemscope.com/textures/ "
                           "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/")
    with ZipFile(textures,"w") as archive:
        for name in sorted(members):
            info=ZipInfo(name,(2026,1,1,0,0,0))
            info.create_system=3
            info.external_attr=0o100644<<16
            archive.writestr(info,members[name],compress_type=ZIP_DEFLATED)


parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("--archive",action="store_true",help="Build and stage a complete release deposit.")
args=parser.parse_args()

site=Path("docs")
tmp=Path("tmp")
four_k=tmp/"earth-phases-2027-4k.zip"
textures=tmp/"earth-phases-textures.zip"
license_file=Path("LICENSES/CC-BY-4.0.txt")
maps={tmp/f"maps/8k_earth_{name}.jpg":expected for name,expected in MAPS.items()}
deposit=tmp/"release"
if args.archive:
    if not four_k.is_file():
        raise SystemExit(f"Missing 4K ZIP: {four_k}")
    pdfs=[p for p in site.glob("print/*.pdf") if p.is_file()]
    if not pdfs:
        raise SystemExit("Missing print PDFs: expected at least one docs/print/*.pdf")
    for src in maps:
        if not src.is_file():
            raise SystemExit(f"Missing texture: {src}")
    if not license_file.is_file():
        raise SystemExit(f"Missing texture license: {license_file}")
    if deposit.is_symlink() or (deposit.exists() and
                                (not deposit.is_dir() or any(deposit.iterdir()))):
        raise SystemExit(f"Release deposit must be absent or an empty directory: {deposit}")

files=[p for p in site.rglob("*") if p.is_file() and p.name not in ("SHA256SUMS",".DS_Store")]
(site/"SHA256SUMS").write_text(manifest(files,site))
if not four_k.exists():
    raise SystemExit(0)  # Site-only checkout

if args.archive:
    write_textures(textures,maps,license_file)
    deposit.mkdir(exist_ok=True)
    staged=[]
    for src in pdfs+[p for p in site.glob("data/*") if p.is_file()]+[four_k,textures]:
        dest=deposit/src.name  # flat names: the sandbox bucket answered 404 for a key with "/" (dry run 2026-12-15)
        if dest in staged:
            raise SystemExit(f"Duplicate deposit file name: {src.name}")
        copyfile(src,dest)
        staged.append(dest)
    release=manifest(staged,deposit)
    (deposit/"SHA256SUMS").write_text(release)
else:
    release=manifest(site.glob("print/*.pdf"),site/"print")+manifest(site.glob("data/*"),site/"data")
    release+=manifest([four_k],tmp)
    if (tmp/"maps").exists():
        write_textures(textures,maps,license_file)
        release+=manifest([textures],tmp)
(tmp/"SHA256SUMS").write_text(release)
