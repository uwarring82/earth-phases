"""Cross-check Moon Twin against JPL Horizons using one public observer query."""
from pathlib import Path
import csv
import json
from urllib.parse import urlencode
from math import sqrt
from statistics import fmean
from io import StringIO
import argparse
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
vector_settings = {k:v for k,v in settings.items() if k not in
                   ("QUANTITIES", "ANG_FORMAT", "EXTRA_PREC", "APPARENT", "RANGE_UNITS")}
vector_settings.update(EPHEM_TYPE="VECTORS", OUT_UNITS="KM-S", VEC_TABLE="6", VEC_CORR="NONE")
vector_url = "https://ssd.jpl.nasa.gov/api/horizons.api?format=json&"+urlencode(
    {k:f"'{v}'" for k,v in vector_settings.items()})
data = Path("docs/data")


def wrap(angle):
    return (angle + 180) % 360 - 180


def compare():
    source = data / "horizons.json"
    daily = data / "earth-2027.json"
    raw = json.loads(source.read_bytes())
    report = raw["result"]
    for token in ("Earth (399)", "Moon (301)", "23.47314, .67416", "DE441"):
        if token not in report.split("$$SOE")[0]:
            raise ValueError(f"Unexpected reference header, missing {token}")
    table = report.split("$$SOE")[1].split("$$EOE")[0].strip()
    vectors = data / "horizons-geometric.json"
    geometric = json.loads(vectors.read_bytes())["result"]
    for token in ("Earth (399)", "Moon (301)", "23.47314, .67416", "DE441", "GEOMETRIC", "KM-S"):
        if token not in geometric.split("$$SOE")[0]:
            raise ValueError(f"Unexpected vector header, missing {token}")
    states = geometric.split("$$SOE")[1].split("$$EOE")[0].strip()
    delta = []
    for r, v, day in zip(csv.reader(table.splitlines()), csv.reader(states.splitlines()),
                         json.loads(daily.read_bytes()), strict=True):
        utc = datetime.strptime(r[0].strip(), "%Y-%b-%d %H:%M").strftime("%Y-%m-%dT%H:%M:00Z")
        if utc != day["utc"] or v[1].strip() != "A.D. " + r[0].strip() + ":00.0000":
            raise ValueError(f"Epoch mismatch at {utc}")
        delta.append({
            "utc": utc,
            "azimuth_deg": round(wrap(day["azimuth_deg"] - float(r[3])), 9),
            "altitude_deg": round(day["altitude_deg"] - float(r[4]), 9),
            "lit_percentage_points": round(100 * day["fraction"] - float(r[5]), 9),
            "geometric_distance_km": round(day["distance_km"] - float(v[3]), 9),
            "geometry_minus_apparent_km": round(float(v[3]) - float(r[6]), 9),
            "distance_km": round(day["distance_km"] - float(r[6]), 9),
        })
    output = StringIO()
    writer = csv.DictWriter(output, fieldnames=delta[0], lineterminator="\n")
    writer.writeheader()
    writer.writerows(delta)
    columns = {k: [r[k] for r in delta] for k in delta[0] if k != "utc"}
    result = {
        "source": raw["signature"], "target": "Earth", "observer": "Apollo 11 on Moon",
        "geometric_query": vector_url,
        "geometric_sha256": hashlib.sha256(vectors.read_bytes()).hexdigest(),
        "query": url, "reference": report.split("Target body name: ")[1].splitlines()[0].strip(),
        "count": len(delta), "comparison": "Noon UTC, Moon Twin minus Horizons. distance_km uses apparent range. geometry_minus_apparent_km is Horizons geometric minus apparent. Maximum is absolute.",
        "maximum": {k: round(max(map(abs, v)), 7) for k,v in columns.items()},
        "mean": {k: round(fmean(v), 9) for k,v in columns.items()},
        "rms": {k: round(sqrt(fmean(x*x for x in v)), 9) for k,v in columns.items()},
        "horizons_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "daily_json_sha256": hashlib.sha256(daily.read_bytes()).hexdigest(),
    }
    return {"residuals-2027.csv": output.getvalue(), "comparison.json": json.dumps(result, indent=2)+"\n"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Replay the archived JPL comparison offline")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for name, body in compare().items():
        if args.check:
            if (data/name).read_bytes() != body.encode():
                raise SystemExit(f"Comparison drift in {name}")
        else:
            (data/name).write_text(body)
