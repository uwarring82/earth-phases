"""One set of sources and copy for the two web pages and companion booklet."""
from html import escape
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from plates import Plate, file, BASE, PRINT, DAYS, WHITE, DIM, codes, REPO, WEB

PAGES = [
    dict(slug="history", title="The Bethge Mondkalender", label="Design history",
         samples=[1, 7, 15, 22, 29], color=1,
         items=[
            ("2017   /   An anniversary in Hamburg",
             "In autumn 2016, RHEINexklusiv reported that Bethge’s Hamburg studio had been designing its lunar calendar for twenty years. For the 2017 anniversary edition, the cover and Moon phases glowed after the lights went out. [1]"),
            ("2026   /   Light on paper",
             "Bethge Treuleben won first place in the Private category at the 2026 Gmund Award. The jury singled out the way metallic pigments in the hand-printed gradients caught the light on Gmund Moonlight paper. [2]"),
            ("2027   /   Phases of the Moon",
             "Bethge’s redesigned calendar pairs German and English text with daily lunar phases. The workshop uses two screen-printing passes per page. Bethge numbers each of the 888 copies. [3]"),
            ("Earth Phases   /   The view back",
             "Bethge inspired the rhythm of one disk a day and a change of color each month. This independent calendar looks back from the Moon. No affiliation or endorsement is implied.")
         ],
         refs=[
             ("RHEINexklusiv, Herbst 2016, p. 12, “Moon Phases” (archived copy)",
              "https://web.archive.org/web/20240611023927/https://www.rheinexklusiv.de/wp-content/uploads/PDF/RHEINexklusiv_Magazin_Herbst_2016.pdf#page=12"),
             ("Gmund, 2026 award winners, Private category",
              "https://www.gmund.com/en_int/magazine/make-your-work-famous-the-winners-have-been-announced/"),
             ("Bethge, Mondkalender 2027 “Phases of the Moon”, item 509119",
              "https://www.bethge.store/mondkalender-2027-phases-of-the-moon/509119/")
         ]),
    dict(slug="sources", title="From Tranquility Base", label="Sources & method",
         samples=[2,9,17,25,31],color=8,
         items=[
             ("Which way is up?",
              "Look toward Earth from Eagle at 0.67416° N, 23.47314° E. The top of each disk points toward the local zenith. Earth’s north can point sideways. Moon Twin uses Astronomy Engine to compute the light, viewing direction and rotation at this site. [1, 2]"),
             ("One August, two full Earths",
              "Earth peaks on 2 and 31 August. Disks show noon UTC. Times mark extrema and half-lit crossings. Eclipse dates on Earth include 6 and 20 February, 18 July, 2 and 17 August. The 2 August view omits the Moon’s shadow. [7]"),
             ("Checking the forecast",
              "Across 365 noons, differences from JPL Horizons, DE441, stayed below 0.0031 percentage points in illumination, 0.003° in altitude and 0.0072° in azimuth. Distances run 10.6 km short on average. Clouds and lights are static. Eclipse flags do not predict visibility at Eagle. [3, 4]"),
             ("Images and reuse",
              "Solar System Scope / INOVE supplied the NASA-based day, night and cloud maps. We projected and relit them. Reuse the artwork under CC BY 4.0 with credit. The tables are CC0 and the calendar code is MIT. [5, 6]")
         ],
         refs=[
             ("NASA, Apollo landing site coordinates, lunar module",
              "https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html"),
             ("Moon Twin, sky model 475b3bd and Astronomy Engine 2.1.19",
              "https://github.com/uwarring82/moon-twin/blob/475b3bdd06d4c5416c42562e6b0f6dd127fc92d9/docs/solar-system.md"),
             ("NASA/JPL Horizons, DE441, observer quantities 4, 10, 20 and vectors",
              "https://ssd.jpl.nasa.gov/horizons/manual.html"),
             ("Earth Phases, Horizons request and comparison results",
              "https://"+WEB+"/data/comparison.json"),
             ("Solar System Scope, 8K Earth maps",
              "https://www.solarsystemscope.com/textures/"),
             ("Creative Commons Attribution 4.0 International",
              "https://creativecommons.org/licenses/by/4.0/"),
             ("NASA, Eclipses during 2027", "https://eclipse.gsfc.nasa.gov/OH/OH2027.html")])
]


def web(page,rows):
    title=escape(page["title"])
    items="".join(f'<section><h2>{escape(h)}</h2><p>{escape(body)}</p></section>' for h,body in page["items"])
    refs="".join(f'<li><a href="{link}">{escape(label)}</a></li>' for label,link in page["refs"])
    discs="".join(f'<a href="./#{r["utc"][:10]}"><img src="assets/earth/{r["utc"][:10]}.webp" alt="{r["phase"]}">{r["utc"][8:10]} {r["utc"][5:7].replace("01","JAN").replace("08","AUG")}</a>' for r in rows)
    first=rows[0]
    (BASE/(page["slug"]+".html")).write_text(f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title} · Earth Phases 2027</title>
  <link rel="icon" href="assets/orbit.svg">
  <link rel="stylesheet" href="style.css">
</head>
<body class="guide">
  <header>
    <a class="home" href="./"><img src="assets/orbit.svg" width="40" alt="">Calendar</a>
    <nav><a href="history.html">History</a><a href="sources.html">Sources</a><a href="print/earth-phases-2027-guide.pdf">PDF</a></nav>
  </header>
  <article>
    <p class="kicker">Earth Phases 2027   /   {escape(page["label"])}</p>
    <h1>{title}</h1>
    <div class="strip">{discs}</div>
    {items}
    <section><h2>References</h2><ol>{refs}</ol></section>
  </article>
  <footer>
    <a id="explore" href="{escape(codes.target(first))}"><img width="98" height="98" src="assets/qr/{first["utc"][:10]}.png" alt="Scan to open Moon Twin"><span>Moon Twin explorer<small>{first["utc"][:10]} · 12:00 UTC</small></span></a>
    <div><p>Earth maps by <a href="https://www.solarsystemscope.com/textures/">Solar System Scope / INOVE</a>, relit under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
    <p class="links"><a href="./">Calendar</a><a href="{REPO}">Code &amp; data</a></p></div>
  </footer>
</body>
</html>
''')


def book_page(c,page,rows,number):
    plate=Plate(c,A4,page["color"])
    plate.header(page["color"])
    plate.label(60,171,f'0{number}   /   '+page["label"].upper(),18,plate.accent,space=1.5)
    plate.label(57,242,page["title"],64,WHITE,"left","title")
    for j,row in enumerate(rows):
        x=147+j*196
        plate.disc(x,355,142,row)
        plate.label(x,463,row["utc"][8:10]+(" JAN" if number==1 else " AUG"),17,DIM,"center")
    plate.line(60,500,1020,500)
    y=540
    for heading,text in page["items"]:
        plate.label(60,y,heading,29,plate.accent,"left","title")
        y+=38
        for line in simpleSplit(text,"title",22,955):
            plate.label(60,y,line,22,WHITE,"left","title")
            y+=27
        y+=14
    start=plate.h-138-plate.extra-29*len(page["refs"])
    if y-28>start-48:
        raise ValueError(f"Too much text: {y}, references at {start}")
    plate.label(60,start-37,"REFERENCES   /   SELECT TO OPEN",16,DIM,space=1.3)
    for i,(label,link) in enumerate(page["refs"]):
        y=start+29*i
        plate.label(60,y,f"[{i+1}]  "+label,18,WHITE,"left","title")
        c.linkURL(link,(60,plate.h-y-4,804,plate.h-y+19),relative=1)
    codes.draw(plate,rows[0],919,plate.h-242-plate.extra)
    plate.label(968,plate.h-119-plate.extra,"MOON TWIN",14,plate.accent,"center")
    plate.footer()
    c.showPage()


if __name__=="__main__":
    pdf=file(PRINT/"earth-phases-2027-guide.pdf",A4)
    for n,page in enumerate(PAGES,1):
        rows=[r for r in DAYS if int(r["utc"][5:7])==page["color"] and int(r["utc"][8:10]) in page["samples"]]
        web(page,rows)
        book_page(pdf,page,rows,n)
    pdf.save()
