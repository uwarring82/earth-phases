"""Offline release checks. Run with Python 3.12 from the repository root."""
import csv
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from math import asin, ceil, degrees, isclose
from pathlib import Path
import subprocess
import zipfile

from PIL import Image
from horizons import compare, wrap
from pypdf import PdfReader
from plates import DAYS, EVENTS, FEATURED, PRINT, subset, codes, DOI, CONCEPT_DOI


def compare_csv(stem, data):
    with open(f"docs/data/{stem}-2027.csv", newline="") as stream:
        for record, row in zip(csv.DictReader(stream), data, strict=True):
            for key, value in row.items():
                if isinstance(value, list):
                    assert [float(record[key+"_"+axis]) for axis in "xyz"] == value
                elif isinstance(value, str):
                    assert record[key]==value
                else:
                    assert float(record[key])==value


def dot(a,b):
    return sum(x*y for x,y in zip(a,b,strict=True))


with Image.open("docs/assets/preview.png") as preview:
    assert preview.size == (1280, 1015)
    # A second mint-green orbit logo below the masthead indicates a stacked capture.
    logo = preview.crop((50, 15, 110, 75)).tobytes()
    assert not any(preview.crop((50,y,110,y+60)).tobytes()==logo for y in range(90,956))
    assert preview.crop((100, 200, 470, 560)).convert("L").getextrema()[1] > 180

assert wrap(359.75)==-.25 and wrap(-359.75)==.25
for path, content in compare().items():
    assert (Path("docs/data")/path).read_bytes()==content.encode(), path
eclipses=json.loads(Path("docs/data/eclipses-2027.json").read_text())["dates"]
assert len(eclipses)==5
events_by_day={e["utc"][:10]:e for e in EVENTS}
assert len(events_by_day)==len(EVENTS) and eclipses.keys() <= events_by_day.keys()
assert len(DAYS)==365 and len(EVENTS)==49
compare_csv("earth",DAYS)
compare_csv("events",EVENTS)
for n,row in enumerate(DAYS):
    utc=datetime.fromisoformat(row["utc"])
    assert utc==datetime(2027,1,1,12,tzinfo=timezone.utc)+timedelta(days=n)
    assert 0<row["fraction"]<1 and 50<row["altitude_deg"]<85
    assert 345000<row["distance_km"]<410000 and 230<row["azimuth_deg"]<310
    assert abs(row["diameter_deg"]-2*degrees(asin(6378.137/row["distance_km"])))<1e-6
    assert abs(row["fraction"]-(1+row["light"][2])/2)<1e-7
    for v in ("pole","prime","light"):
        assert isclose(dot(row[v],row[v]),1,abs_tol=1e-6)
    assert abs(dot(row["pole"],row["prime"]))<1e-6
    date=row["utc"][:10]
    event=events_by_day.get(date,{})
    assert row["event_utc"]==event.get("utc","")
    assert row["eclipse"]==event.get("eclipse","")==eclipses.get(date,"")
    for sub,ext in [("earth","webp"),("qr","png")]:
        with Image.open(f"docs/assets/{sub}/{date}.{ext}") as im:
            assert im.height==im.width
            im.verify()

sequence=["Full Earth","Last quarter","New Earth","First quarter"]
for i,event in enumerate(EVENTS):
    assert event["phase"]==sequence[i%4]
    t=datetime.fromisoformat(event["utc"])
    assert t.year==2027
    if i: assert 5< (t-datetime.fromisoformat(EVENTS[i-1]["utc"])).total_seconds()/86400 <10
    idx=t.timetuple().tm_yday-1
    assert DAYS[idx]["phase"]==event["phase"]
    if i%2: assert abs(event["fraction"]-.5)<.0001
    elif i%4==0: assert event["fraction"]>.995
    else: assert event["fraction"]<.005
# Geocentric USNO dates give a broad check on the opposite Earth phase.
assert DAYS[6]["fraction"]>.99 and DAYS[21]["fraction"]<.01
assert sum(e["phase"]=="Full Earth" for e in subset(EVENTS,8))==2
comparison=json.loads(Path("docs/data/comparison.json").read_text())
assert comparison["daily_json_sha256"]==sha256(Path("docs/data/earth-2027.json").read_bytes()).hexdigest()
assert comparison["maximum"]["geometric_distance_km"]<14
assert comparison["maximum"]["distance_km"]<52
assert comparison["count"]==365 and comparison["maximum"]["lit_percentage_points"]<.0031
# One distance statement: the README, Sources page and Live Earth quote the two comparison records.
reference=json.loads(Path("docs/data/live-reference.json").read_text())
with open("docs/data/residuals-2027.csv", newline="") as stream:
    noon=[float(r["geometric_distance_km"]) for r in csv.DictReader(stream)]
short=lambda km: f"{abs(km):.1f}"
mean=short(comparison["mean"]["geometric_distance_km"])
centre=reference["operational"]["centre_distance_km"]
cross=reference["horizons_de441"]["de421_with_model_site_minus_horizons_km"]
bound=ceil(max(-cross["min"],cross["max"])*1000)
readme=Path("README.md").read_text()
assert f"| 365 noons of 2027 | {mean} km short | {short(max(noon))} to {short(min(noon))} km short |" in readme
assert f'| every ten minutes, 2026 to 2028 | {short(centre["mean"])} km short | {short(centre["max"])} to {short(centre["min"])} km short |' in readme
assert f"agree within {bound} m" in readme and f"within {bound} m" in Path("VALIDATION.md").read_text()
assert f"Distances run {mean} km short on average." in Path("docs/sources.html").read_text()
assert f"{mean}&nbsp;km on average. The two ephemerides agree within {bound}&nbsp;m" in Path("docs/live.html").read_text()
meta=json.loads(Path("docs/data/metadata.jsonld").read_text())
assert all((Path("docs/data")/d["contentUrl"].split("/")[-1]).exists() for d in meta["distribution"])

class LocalLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids=set()
    def handle_starttag(self,tag,attrs):
        for k,v in attrs:
            if k=="id":
                assert v not in self.ids, v
                self.ids.add(v)
            if k in ("src","href") and not v.startswith(("https://","#")):
                assert (Path("docs")/v.split("#")[0]).exists(), v


for case in ("geometry", "shadow", "render", "orbit", "twin"):
    subprocess.run(["node", f"tools/test_live_{case}.mjs"], check=True)
for layer in ("daymap", "nightmap"):
    with Image.open(f"docs/assets/live/{layer}.webp") as im:
        assert im.size == (3072, 1536)
        im.load()

for path in Path("docs").glob("*.html"):
    LocalLinks().feed(path.read_text())
for m in range(1,13):
    with Image.open(f"docs/assets/month/{m:02}.webp") as im:
        assert im.size==(1120,800)
    with Image.open(f"docs/frames/earth-2027-{m:02}.jpg") as im:
        assert im.size==(2160,3840) and im.info.get("icc_profile")
        im.verify()
for stem,total in [("a3",12),("year-a2",1),("year-a0",1),("guide",2)]:
    pdf=PdfReader(PRINT/f"earth-phases-2027-{stem}.pdf")
    assert len(pdf.pages)==total
    for i,page in enumerate(pdf.pages):
        content=page.extract_text()
        assert "Bethge" in content and "INOVE" in content and "Giorgini" in content
        uris={str(a.get_object()["/A"]["/URI"]) for a in page["/Annots"]}
        for doi in (DOI,CONCEPT_DOI):
            assert "https://doi.org/"+doi in content and "https://doi.org/"+doi in uris
        if Path("tmp/earth-phases-2027-4k.zip").exists():
            assert all("/Helvetica" != str(f.get_object()["/BaseFont"])
                       for f in page["/Resources"]["/Font"].get_object().values())
            if stem=="a3":
                for e in subset(EVENTS,i+1):
                    if e["eclipse"]:
                        assert str(int(e["utc"][8:10]))+"*" in content and "SHADOWS OMITTED" in content
        if stem=="a3":
            for event in subset(EVENTS,i+1):
                assert event["utc"][11:16] in content
            row=subset(DAYS,i+1)[FEATURED[i]-1]
            assert codes.target(row) in [str(a.get_object()["/A"]["/URI"]) for a in page["/Annots"]]
bundle=Path("tmp/earth-phases-2027-4k.zip")
if bundle.exists():
    with zipfile.ZipFile(bundle) as archive:
        assert len(archive.namelist())==12
        for path in Path("docs/frames").glob("*.jpg"):
            assert archive.read(path.name)==path.read_bytes()
print("Passed calendar, geometry, comparison, CSV/JSON, website, 4K and PDF checks.")
