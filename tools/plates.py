"""Compose vector calendar plates. Render portrait displays at their native ratio."""
import argparse
import calendar
import io
import json
import math
from pathlib import Path
import random
import subprocess
import zipfile

from PIL import Image, ImageCms
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A3, A2, A0
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

import codes
from globes import ASSETS, DAYS, FEATURED

BASE = Path("docs")
TMP = Path("tmp/pdfs")
WEB = "uwarring82.github.io/earth-phases"
REPO = "https://github.com/uwarring82/earth-phases"
PRINT = BASE / "print"
TITLE = "Earth Phases 2027"
# References printed on every print. A new Zenodo version changes only these three.
VERSION = "v1.1.0"
DOI = "10.5281/zenodo.25245420"
CONCEPT_DOI = "10.5281/zenodo.25245419"
TWIN = "github.com/uwarring82/moon-twin/tree/475b3bd"
HORIZONS = "https://ssd.jpl.nasa.gov/horizons/"
MAPS_PAGE = "solarsystemscope.com/textures/"
LICENCE = "creativecommons.org/licenses/by/4.0/"
# Each line is a list of (text, link or None) parts.
REFERENCES = [
    [(f"Cite the data: Warring, U. (2026). {TITLE}: Tranquility Base, {VERSION}. Zenodo. ",None),
     (f"https://doi.org/{DOI}",f"https://doi.org/{DOI}")],
    [("All versions: ",None),(f"https://doi.org/{CONCEPT_DOI}",f"https://doi.org/{CONCEPT_DOI}"),
     ("   Sky model: Moon Twin, ",None),(TWIN,"https://"+TWIN+"dd06d4c5416c42562e6b0f6dd127fc92d9")],
    [("Checked against: Giorgini, JD and JPL Solar System Dynamics Group, NASA/JPL Horizons On-Line Ephemeris System,",None)],
    [(HORIZONS,HORIZONS),(", data retrieved 2026-DEC-15.",None)],
    [("Earth maps: Solar System Scope / INOVE, ",None),(MAPS_PAGE,"https://www."+MAPS_PAGE),
     (", based on NASA elevation and imagery data (Blue Marble),",None)],
    [("CC BY 4.0, ",None),(LICENCE,"https://"+LICENCE),("; projected, composited and relit for Earth Phases.",None)],
    [("Inspired by the Bethge Mondkalender. Independent work; no affiliation or endorsement is implied.",None)],
]
REF_SIZE, REF_STEP = 12, 16.5
# Extra footer height that the references need over the short screen footer.
REF_EXTRA = round(len(REFERENCES)*REF_STEP) - 30
EVENTS = json.loads((BASE / "data/events-2027.json").read_text())
ACCENT = ["8FF0DB","FFAB78","B9B0FF","93CDFC","F4CC78","FF9386",
          "A4E8FF","FFB779","BAECA4","E8A6FB","98BDFF","87EAD9"]
WHITE, DIM, RULE, NIGHT = "F0F6FA", "ACBDCE", "354552", "060A11"
for font, name in [("mono","SpaceMono-Regular"),("title","ChakraPetch-Medium")]:
    pdfmetrics.registerFont(TTFont(font, ASSETS/f"fonts/{name}.ttf"))


def subset(records, month):
    return [d for d in records if int(d["utc"][5:7]) == month]


def file(path, page):
    c = Canvas(str(path), pagesize=page, pageCompression=1, invariant=True, initialFontName="mono")
    c.setAuthor("Earth Phases contributors")
    c.setTitle(TITLE + " / Tranquility Base")
    c.setSubject("Apollo 11 landing site · Moon Twin simulations at 12:00 UTC")
    return c


class Plate:
    """All design coordinates start at the top left of a 1080-unit column."""
    def __init__(self, c, size, month, refs=True, margin=0, thumb=160):
        """margin: white unprinted border in points. thumb: pixels of the small discs."""
        self.c = c
        self.accent = ACCENT[month-1]
        self.refs = refs
        self.extra = REF_EXTRA if refs else 0
        self.thumb = thumb
        if margin:
            c.setFillColorRGB(1,1,1)
            c.rect(0,0,*size, stroke=0, fill=1)
            c.translate(margin, margin)
        scale = (size[0]-2*margin)/1080
        self.h = (size[1]-2*margin)/scale
        c.scale(scale, scale)
        c.setFillColor(HexColor("#"+NIGHT))
        c.rect(0,0,1080,self.h, stroke=0, fill=1)

    def label(self, x, y, value, size=16, color=WHITE, align="left", font="mono", space=0):
        c = self.c
        w = pdfmetrics.stringWidth(value,font,size) + (len(value)-1)*space
        x -= {"right":w,"center":w/2,"left":0}[align]
        if x < 12 or x+w > 1068:
            raise ValueError(f"Outside margin: {value}")
        t = c.beginText(x, self.h-y)
        t.setFont(font,size)
        t.setCharSpace(space)
        t.setFillColor(HexColor("#"+color))
        t.textOut(value)
        t.setCharSpace(0)
        c.drawText(t)

    def line(self,x,y,u,v,col=RULE,width=1):
        self.c.setStrokeColor(HexColor("#"+col))
        self.c.setLineWidth(width)
        self.c.line(x,self.h-y,u,self.h-v)

    def circle(self,x,y,r,col=RULE,width=1,fill=False):
        self.c.setStrokeColor(HexColor("#"+col))
        self.c.setFillColor(HexColor("#"+col))
        self.c.setLineWidth(width)
        self.c.circle(x,self.h-y,r,stroke=int(not fill),fill=int(fill))

    def disc(self,x,y,d,row,hero=False):
        source = ASSETS/("earth/"+row["utc"][:10]+".webp")
        with Image.open(source) as image:
            if not hero:
                px = self.thumb if d<33 else 246
                image = image.resize((px,px), Image.Resampling.LANCZOS)
            data = io.BytesIO()
            image.save(data, format="JPEG", quality=93 if hero else 90, subsampling=0)
        data.seek(0)
        self.c.saveState()
        p=self.c.beginPath()
        p.circle(x,self.h-y,d*.498)
        self.c.clipPath(p,stroke=0)
        self.c.drawImage(ImageReader(data),x-d/2,self.h-y-d/2,d,d)
        self.c.restoreState()
        if not hero:
            self.circle(x,y,d*.499,"59708B" if row["fraction"]<.4 else "324962",.8)

    def header(self,month):
        # A low sun with horizontal cuts and a slanted orbital trace.
        x, y = 81, 69
        self.c.saveState()
        self.c.translate(x,self.h-y)
        self.c.rotate(24)
        self.c.setFillColor(HexColor("#"+self.accent))
        self.c.circle(0,0,20,fill=1,stroke=0)
        self.c.setFillColor(HexColor("#"+NIGHT))
        for i in range(5):
            self.c.rect(-23,-2-i*4,46,1.3+i*.32,stroke=0,fill=1)
        self.c.setStrokeColor(HexColor("#"+self.accent))
        self.c.setLineWidth(1.7)
        self.c.line(-28,1,28,1)
        self.c.restoreState()
        self.label(120,78,"EARTH PHASES",26,WHITE,"left","title",3.4)
        self.label(1020,66,"TRANQUILITY BASE",17,WHITE,"right","mono",2)
        self.label(1020,89,"APOLLO 11   /   0.67416° N   23.47314° E",13.5,DIM,"right")
        self.line(60,112,1020,112)
        for i in range(12):
            self.line(60+i*20,112,74+i*20,112,self.accent if i<month else "425366",3)

    def sight(self, day, month, top, bottom):
        cx,cy=540,(top+bottom)/2
        radius=(bottom-top)*.395
        rng=random.Random(2741+month)
        # Decorative specks and a graduated circular instrument scale.
        for _ in range(430):
            x,y=rng.uniform(46,1034),rng.uniform(top,bottom)
            if abs(y-cy)<90 and abs(x-cx)>radius: continue
            if math.hypot(x-cx,y-cy)<radius: continue
            self.circle(x,y,rng.uniform(.36,1.2),rng.choice(["2D435D","546577","8195A7"]),fill=True)
        self.circle(cx,cy,radius+17,"273E54",.88)
        for i in range(180):
            a=math.radians(2*i)
            dx,dy=math.cos(a),math.sin(a)
            major=i%15==0
            length=13 if major else 7 if i%5==0 else 3.5
            col=self.accent if i%45==0 else "93A8BB" if major else "4F6678"
            r=radius+23
            self.line(cx+dx*r,cy+dy*r,cx+dx*(r+length),cy+dy*(r+length),col,2 if major else 1)
        self.disc(cx,cy,2*radius,day,True)
        # Four arms end at the projected location of the image axes.
        for sign in (-1,1):
            x=cx+sign*(radius+51)
            self.line(x,cy,540+sign*480,cy,"435464")
            self.circle(x,cy,3.2,self.accent,fill=True)
        self.label(60,cy-20,day["utc"][8:10]+" "+calendar.month_abbr[month].upper(),30,WHITE,"left","title",2)
        self.label(60,cy+34,day["phase"].upper(),15,self.accent,"left","mono",1)
        self.label(60,cy+59,f'{day["fraction"]*100:.1f}% LIT',15,DIM)
        self.label(1020,cy-20,f'{day["altitude_deg"]:.1f}° ALT',24,WHITE,"right","title",1.3)
        self.label(1020,cy+34,f'{day["azimuth_deg"]:.1f}° AZ',15,self.accent,"right","mono",1)
        self.label(1020,cy+59,f'{day["distance_km"]:,.0f} KM',15,DIM,"right")

    def footer(self):
        y=self.h-92-self.extra
        self.line(60,y,1020,y)
        self.label(60,y+27,"MOON TWIN   /   12:00 UTC   /   ZENITH UP",14.5,WHITE)
        self.label(1020,y+27,WEB,14.5,self.accent,"right")
        self.c.linkURL("https://"+WEB+"/",(635,self.h-y-35,1020,self.h-y),relative=1)
        if not self.refs:
            self.label(60,y+54,"Inspired by the Bethge Mondkalender. Earth maps by Solar System Scope / INOVE, relit under CC BY 4.0.",13,DIM)
            self.c.linkURL("https://"+WEB+"/history.html",(60,25,373,53),relative=1)
            self.c.linkURL("https://"+LICENCE,(810,25,1020,53),relative=1)
            return
        for i,parts in enumerate(REFERENCES):
            x, base = 60, y+52+i*REF_STEP
            for value,link in parts:
                w=pdfmetrics.stringWidth(value,"mono",REF_SIZE)
                self.label(x,base,value,REF_SIZE,WHITE if i==0 else DIM)
                if link:
                    self.c.linkURL(link,(x,self.h-base-4,x+w,self.h-base+11),relative=1)
                x+=w

    def month(self,m):
        days,events=subset(DAYS,m),subset(EVENTS,m)
        self.header(m)
        tall=self.h>1600
        block = (810 if tall else 590) - (50 if self.refs else 0)
        self.sight(days[FEATURED[m-1]-1],m,128,block-26)
        self.label(58,block+55,calendar.month_name[m].upper(),80,WHITE,"left","title",2)
        self.label(1020,block+55,"2027",61,self.accent,"right","title",2)
        self.line(60,block+85,1020,block+85)
        y = block+130
        gap=960/7
        for i,weekday in enumerate(calendar.day_abbr):
            self.label(60+(i+.5)*gap,y,weekday.upper(),18,self.accent if i>=5 else DIM,"center","mono",2)
        y+=20
        weeks=calendar.monthcalendar(2027,m)
        step=(self.h-242-self.extra-y)/len(weeks)
        d=min(99 if tall else 83,step*.625)
        for j,week in enumerate(weeks):
            for i,n in enumerate(week):
                if not n: continue
                x=60+(i+.5)*gap
                mid=y+(j+.5)*step
                self.disc(x,mid-15,d,days[n-1])
                self.label(x,mid+d/2+10,str(n)+("*" if days[n-1]["eclipse"] else ""),23,self.accent if i>=5 else WHITE,"center","title")
        y=self.h-219-self.extra
        self.line(60,y,1020,y)
        self.label(60,y+33,"PHASE TIMES   /   UTC",14,DIM,"left","mono",1.25)
        if any(e["eclipse"] for e in events):
            self.label(312,y+33,"* ECLIPSE DATE ON EARTH / SHADOWS OMITTED",13,self.accent)
        spacing=831/len(events)
        self.label(895,y+33,"EXPLORE IN MOON TWIN",14,DIM,"right","mono",1)
        codes.draw(self,days[FEATURED[m-1]-1],922,y+14)
        for j,e in enumerate(events):
            x=60+spacing*j
            self.label(x,y+68,e["phase"].upper(),17,self.accent,"left","title",1.25)
            self.label(x,y+98,e["utc"][8:10]+" "+calendar.month_abbr[m].upper()+"   "+e["utc"][11:16],17)
        self.footer()
        self.c.showPage()

    def year(self):
        self.header(12)
        self.label(56,212,"2027",98,WHITE,"left","title",2)
        codes.draw(self,DAYS[0],320,126)
        self.label(438,168,"MOON TWIN",14,self.accent)
        self.label(438,192,"01 JAN",14,DIM)
        self.label(1020,174,"EARTH FROM THE MOON",29,WHITE,"right","title",3)
        self.label(1020,208,"WEEKENDS IN COLOR   /   DAILY VIEW",15,DIM,"right","mono",1)
        self.line(60,239,1020,239)
        left=113
        step=(1080-left*2)/12
        h=(self.h-408-self.extra)/31
        for n in range(31):
            y=300+(n+.5)*h
            for x in (74,1006):
                self.label(x,y+5,f"{n+1:02}",15,DIM,"center")
            if n and (n+1)%5==0:
                self.line(60,y+.5*h,1020,y+.5*h,"24313E",.7)
        for i in range(12):
            x=left+(i+.5)*step
            self.label(x,278,calendar.month_abbr[i+1].upper(),18,ACCENT[i],"center","title",1.3)
            for n,row in enumerate(subset(DAYS,i+1)):
                y=300+(n+.5)*h
                weekday=calendar.weekday(2027,i+1,n+1)
                self.disc(x-9,y,30,row)
                self.label(x+12,y+4,calendar.day_abbr[weekday][:2],11.4,
                           ACCENT[i] if weekday>=5 else "92A2B0","left","title")
        self.footer()
        self.c.showPage()


def build(screen_frames=True):
    PRINT.mkdir(exist_ok=True)
    TMP.mkdir(exist_ok=True,parents=True)
    book=file(PRINT/"earth-phases-2027-a3.pdf",A3)
    for m in range(1,13):
        Plate(book,A3,m).month(m)
    book.save()
    poster=file(PRINT/"earth-phases-2027-year-a2.pdf",A2)
    Plate(poster,A2,12).year()
    poster.save()
    # A0 for a roll printer without borderless printing: 12 mm white border.
    large=file(PRINT/"earth-phases-2027-year-a0.pdf",A0)
    Plate(large,A0,12,margin=12*mm,thumb=246).year()
    large.save()
    if screen_frames:
        frames()


def frames():
    screens=BASE/"frames"
    screens.mkdir(exist_ok=True)
    display=file(TMP/"screens.pdf",(1080,1920))
    for m in range(1,13):
        Plate(display,(1080,1920),m,refs=False).month(m)
    display.save()
    subprocess.run(["pdftoppm","-r","144","-png",TMP/"screens.pdf",TMP/"portrait"],check=True)
    profile=ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    with zipfile.ZipFile("tmp/earth-phases-2027-4k.zip","w") as archive:
        for m in range(1,13):
            dest=screens/f"earth-2027-{m:02}.jpg"
            with Image.open(TMP/f"portrait-{m:02}.png") as im:
                assert im.size == (2160,3840)
                im.save(dest,quality=95,subsampling=0,icc_profile=profile,
                        comment=("Earth Phases 2027 / "+REPO+
                        " / Earth maps by Solar System Scope, relit under https://creativecommons.org/licenses/by/4.0/").encode())
            archive.write(dest,dest.name)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--print-only",action="store_true",help="Leave the screen frames and 4K ZIP unchanged.")
    build(not parser.parse_args().print_only)
