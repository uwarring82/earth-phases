"""Generate offline QR symbols with a four-module quiet zone."""
from pathlib import Path
from PIL import Image
from reportlab.graphics.barcode import qrencoder
from globes import DAYS

NIGHT = (6,10,17)
MOON = (161,175,190)
BASE = "https://uwarring82.github.io/moon-twin/surface.html"
CODES = Path("docs/assets/qr")


def target(row):
    return BASE+"?time="+row["utc"]+"&target=Earth"


def symbol(row):
    qr=qrencoder.QRCode(None,qrencoder.QRErrorCorrectLevel.M)
    qr.addData(target(row))
    qr.make()
    return qr.modules


def draw(plate,row,x,y,size=98):
    grid=symbol(row)
    module=size/(len(grid)+8)
    c=plate.c
    c.saveState()
    c.translate(x,plate.h-y)
    c.setFillColorRGB(*(v/255 for v in NIGHT))
    c.rect(0,-size,size,size,stroke=0,fill=1)
    c.setFillColorRGB(*(v/255 for v in MOON))
    # Use one path for all lunar gray modules to avoid antialiasing seams.
    path=c.beginPath()
    for i,line in enumerate(grid):
        for j,dark in enumerate(line):
            if dark:
                path.rect((j+4)*module,-(i+5)*module,module,module)
    c.drawPath(path,stroke=0,fill=1)
    c.linkURL(target(row),(0,-size,size,0),relative=1)
    c.restoreState()


if __name__=="__main__":
    CODES.mkdir(exist_ok=True,parents=True)
    for row in DAYS:
        grid=symbol(row)
        dim=len(grid)+8
        im=Image.new("RGB",(dim,dim),NIGHT)
        for i,line in enumerate(grid):
            for j,dark in enumerate(line):
                if dark:
                    im.putpixel((j+4,i+4),MOON)
        im.resize((dim*6,dim*6),Image.Resampling.NEAREST).save(CODES/(row["utc"][:10]+".png"))
