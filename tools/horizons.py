"""Cross-check Moon Twin against JPL Horizons using one public observer query."""
from pathlib import Path
import csv
import json
from urllib.parse import urlencode
from math import isclose, sqrt
from statistics import fmean
from io import StringIO
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import re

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
    raw = json.loads(source.read_bytes().decode("utf-8"))
    report = raw["result"]
    header, marker, table = report.partition("$$SOE")
    if not marker:
        raise ValueError("Observer response is missing $$SOE")
    for token in ("Earth (399)", "Moon (301)", "23.47314, .67416", "DE441"):
        if token not in header:
            raise ValueError(f"Unexpected reference header, missing {token}")
    lines = {" ".join(line.split()) for line in header.splitlines()}
    for line in (
        " Date__(UT)__HR:MN, , ,Azimuth_(a-app), Elevation_(a-app),      Illu%,             delta,     deldot,",
        "Time format     : CAL",
    ):
        if " ".join(line.split()) not in lines:
            raise ValueError(f"Unexpected observer header, missing line: {line.strip()}")
    table = table.split("$$EOE")[0].strip()
    vectors = data / "horizons-geometric.json"
    geometric = json.loads(vectors.read_bytes().decode("utf-8"))["result"]
    header, marker, states = geometric.partition("$$SOE")
    if not marker:
        raise ValueError("Vector response is missing $$SOE")
    for token in ("Earth (399)", "Moon (301)", "23.47314, .67416", "DE441", "GEOMETRIC", "KM-S"):
        if token not in header:
            raise ValueError(f"Unexpected vector header, missing {token}")
    lines = {" ".join(line.split()) for line in header.splitlines()}
    for line in (
        "Output type     : GEOMETRIC cartesian states",
        "Output format   : 6 (LT, range, and range-rate)",
    ):
        if " ".join(line.split()) not in lines:
            raise ValueError(f"Unexpected vector header, missing line: {line}")
    if not any(re.match(r"JDUT\b.*Calendar Date \(UT \).*\bLT\b.*\bRG\b.*\bRR\b", line)
               for line in lines):
        raise ValueError("Unexpected vector header, expected JDUT, Calendar Date (UT ), LT, RG, RR in order")
    states = states.split("$$EOE")[0].strip()
    observer_rows = list(csv.reader(table.splitlines()))
    vector_rows = list(csv.reader(states.splitlines()))
    days = json.loads(daily.read_bytes().decode("utf-8"))
    for name, rows in (("Observer response", observer_rows), ("Vector response", vector_rows),
                       ("Daily JSON", days)):
        if len(rows) != 365:
            raise ValueError(f"{name} has {len(rows)} rows, expected 365")
    months = ("Jan", "Feb", "Mar", "Apr", "May", "Jun",
              "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
    start = datetime(2027, 1, 1, 12, tzinfo=timezone.utc)
    delta = []
    for n, (r, v, day) in enumerate(zip(observer_rows, vector_rows, days, strict=True)):
        if len(r) < 7:
            raise ValueError(f"Observer row {n + 1} has fewer than 7 columns")
        if len(v) < 5:
            raise ValueError(f"Vector row {n + 1} has fewer than 5 columns")
        expected_jdut = 2461407.0 + n
        try:
            jdut = float(v[0])
        except ValueError as exc:
            raise ValueError(f"Invalid JDUT in vector row {n + 1}: {v[0]!r}") from exc
        if not isclose(jdut, expected_jdut, rel_tol=0, abs_tol=1e-9):
            raise ValueError(f"JDUT mismatch in vector row {n + 1}: expected {expected_jdut}, got {jdut}")
        observer_date = r[0].strip()
        try:
            year, month, rest = observer_date.split("-", 2)
            month = months.index(month) + 1
            observed = datetime.strptime(f"{year}-{month:02d}-{rest}", "%Y-%m-%d %H:%M")
        except ValueError as exc:
            raise ValueError(f"Invalid observer date in row {n + 1}: {observer_date!r}") from exc
        observed = observed.replace(tzinfo=timezone.utc)
        expected = start + timedelta(days=n)
        utc = observed.strftime("%Y-%m-%dT%H:%M:00Z")
        if (observed != expected or utc != day.get("utc")
                or v[1].strip() != "A.D. " + observer_date + ":00.0000"):
            raise ValueError(f"Epoch mismatch in row {n + 1}: expected {expected:%Y-%m-%dT%H:%M:00Z}")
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
            if (data/name).read_bytes() != body.encode("utf-8"):
                raise SystemExit(f"Comparison drift in {name}")
        else:
            (data/name).write_text(body, encoding="utf-8", newline="\n")
