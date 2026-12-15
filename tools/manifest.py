"""Write a public website inventory and a flat release download manifest."""
from hashlib import sha256
from pathlib import Path


def manifest(paths, root):
    return "".join(sha256(path.read_bytes()).hexdigest()+"  "+str(path.relative_to(root))+"\n"
                   for path in sorted(paths))


site=Path("docs")
files=[p for p in site.rglob("*") if p.is_file() and p.name not in ("SHA256SUMS",".DS_Store")]
(site/"SHA256SUMS").write_text(manifest(files,site))
release=manifest(site.glob("print/*.pdf"),site/"print")+manifest(site.glob("data/*"),site/"data")
release+=manifest([Path("tmp/earth-phases-2027-4k.zip")],Path("tmp"))
Path("tmp/SHA256SUMS").write_text(release)
