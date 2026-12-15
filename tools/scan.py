"""Decode the actual web, print and portrait graphics including inverted symbols."""
import subprocess
from pathlib import Path
from PIL import Image
import zxingcpp
import codes
from plates import DAYS, TMP, PRINT, FEATURED, subset


def check(path, row):
    with Image.open(path) as im:
        code = zxingcpp.read_barcode(im)
        assert code and code.text==codes.target(row), path


for day in DAYS:
    check(codes.CODES / (day["utc"][:10]+".png"),day)
featured = [subset(DAYS,m)[d-1] for m,d in enumerate(FEATURED,1)]
for month,row in enumerate(featured,1):
    check(f"docs/frames/earth-2027-{month:02}.jpg",row)
print("Scanned 365 web codes and 12 4K images",flush=True)
TMP.mkdir(exist_ok=True,parents=True)
for name,rows in [("a3",featured),("year-a2",[DAYS[0]]),("year-a0",[DAYS[0]]),("guide",[DAYS[0],subset(DAYS,8)[1]])]:
    prefix=TMP/("scan-"+name)
    subprocess.run(["pdftoppm","-scale-to","2400","-gray",PRINT/f"earth-phases-2027-{name}.pdf",prefix],check=True)
    for n,row in enumerate(rows,1):
        check(f"{prefix}-{n:0{len(str(len(rows)))}d}.pgm",row)
    print(f"Scanned {name} ({len(rows)} pages)",flush=True)
