"""Cross-check Moon Twin against JPL Horizons using one public observer query."""
from pathlib import Path
import csv
import json
from urllib.parse import urlencode
from urllib.request import urlopen
from datetime import datetime
import hashlib

settings = {
    "COMMAND":"399", "CENTER":"coord@301", "COORD_TYPE":"GEODETIC",
    "SITE_COORD":"23.47314,0.67416,0", "MAKE_EPHEM":"YES", "OBJ_DATA":"NO",
    "EPHEM_TYPE":"OBSERVER", "QUANTITIES":"4,10,20", "TIME_TYPE":"UT",
    "START_TIME":"2027-01-01 12:00", "STOP_TIME":"2027-12-31 12:00", "STEP_SIZE":"1 d",
    "ANG_FORMAT":"DEG", "CSV_FORMAT":"YES", "EXTRA_PREC":"YES", "APPARENT":"AIRLESS",
    "RANGE_UNITS":"KM",
}
url = "https://ssd.jpl.nasa.gov/api/horizons.api?format=json&"+urlencode(
    {k:f"'{v}'" for k,v in settings.items()})
source = Path("tmp/horizons.json")
source.parent.mkdir(parents=True,exist_ok=True)
if not source.exists():
    source.write_bytes(urlopen(url,timeout=60).read())
raw = json.loads(source.read_text())
if "error" in raw:
    raise ValueError(raw["error"])
report = raw["result"]
table = report.split("$$SOE")[1].split("$$EOE")[0].strip()
days=json.loads(Path("docs/data/earth-2027.json").read_text())
delta = []
for r, day in zip(csv.reader(table.splitlines()), days, strict=True):
    utc=datetime.strptime(r[0].strip(),"%Y-%b-%d %H:%M").strftime("%Y-%m-%dT%H:%M:00Z")
    assert utc==day["utc"]
    delta.append({
        "utc":utc,
        "azimuth_deg":abs(float(r[3])-day["azimuth_deg"]),
        "altitude_deg":abs(float(r[4])-day["altitude_deg"]),
        "lit_percentage_points":abs(float(r[5])-100*day["fraction"]),
        "distance_km":abs(float(r[6])-day["distance_km"])})
assert len(delta)==365
result = {
    "source":raw["signature"], "target":"Earth", "observer":"Apollo 11 on Moon",
    "query":url, "reference":report.split("Target body name: ")[1].splitlines()[0].strip(),
    "count":len(delta), "comparison":"Absolute differences at 12 UTC each day in 2027",
    "maximum":{key:round(max(d[key] for d in delta),7) for key in delta[0] if key!="utc"},
    "horizons_sha256":hashlib.sha256(source.read_bytes()).hexdigest(),
    "daily_json_sha256":hashlib.sha256(Path("docs/data/earth-2027.json").read_bytes()).hexdigest()
}
print(json.dumps(result, indent=2))
Path("docs/data/comparison.json").write_text(json.dumps(result,indent=2)+"\n")
