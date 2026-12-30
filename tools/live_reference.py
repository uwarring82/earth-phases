"""Compare the Live Earth model with JPL DE421 and write docs/data/live-reference.json.

Needs two packages beyond requirements.txt, both offline once installed:
    python -m pip install skyfield==1.55 skyfield-data==7.0.0
Run from the repository root after node tools/live_reference.mjs.

All differences are model minus DE421. "operational" evaluates DE421 at
TT = UTC + 69.184 s, the offset in force since 2017, so it includes the
model's own Delta-T extrapolation. "matched_tt" evaluates DE421 at the model's
TT and isolates the lunar and solar series. Phase quantities use the model's
site vector on both sides and do not test the lunar rotation model.
"""
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import warnings

import numpy as np
from skyfield.api import Loader
from skyfield_data import get_skyfield_data_path

SHA256 = "a20a7139da04cbc462454634918e9a9ca69127044e2cc9d4f9c16e238d2deedc"  # de421.bsp
TT_MINUS_UTC = 69.184
R_MOON, R_EARTH, C = 1737.4, 6378.137, 299792.458
J2000 = 2451545.0

warnings.simplefilter("ignore")  # the bundled Earth orientation table is not used
kernel = Path(get_skyfield_data_path()) / "de421.bsp"
assert sha256(kernel.read_bytes()).hexdigest() == SHA256, "Different de421.bsp"
load = Loader(get_skyfield_data_path())
eph, ts = load("de421.bsp"), load.timescale(builtin=True)
earth, moon, sun = eph["earth"], eph["moon"], eph["sun"]

grid = np.fromfile("tmp/live-grid.bin").reshape(-1, 13)
ms, tt, m_model, up, s_model, site_model, lit_model = (
    grid[:, 0], grid[:, 1], grid[:, 2:5], grid[:, 5:8], grid[:, 8:11], grid[:, 11], grid[:, 12])
step = (ms[1] - ms[0]) / 1000
days = ms / 86400000
tt_utc = (ms / 1000 + TT_MINUS_UTC) / 86400 + 2440587.5 - J2000
iso = lambda d: datetime.fromtimestamp(round(d * 86400), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
norm = lambda v: np.linalg.norm(v, axis=1)


def de421(tt_days, chunk=40000):
    """Geometric geocentric Moon in km and the apparent unit vector to the Sun."""
    m, s = [], []
    for i in range(0, len(tt_days), chunk):
        t = ts.tt_jd(J2000 + tt_days[i:i + chunk])
        m.append((moon - earth).at(t).position.km.T)
        s.append(earth.at(t).observe(sun).apparent().position.km.T)
    m, s = np.vstack(m), np.vstack(s)
    return m, s / norm(s)[:, None]


def spread(x, digits=4):
    return {k: round(float(v), digits) for k, v in
            (("mean", x.mean()), ("sd", x.std()), ("min", x.min()), ("max", x.max()))}


def lit(m, s):
    z = m + R_MOON * up
    return (1 + np.sum(z / norm(z)[:, None] * s, axis=1)) / 2


def turning(y):
    """Parabolic refinement of the local extrema of a ten-minute series."""
    i = np.where((y[1:-1] - y[:-2]) * (y[2:] - y[1:-1]) < 0)[0] + 1
    a, b, c = y[i - 1], y[i], y[i + 1]
    shift = 0.5 * (a - c) / (a - 2 * b + c)
    return days[i] + shift * step / 86400, b - 0.25 * (a - c) * shift, b > a


def crossing(y, level=0.5):
    i = np.where((y[:-1] < level) != (y[1:] < level))[0]
    return days[i] + (level - y[i]) / (y[i + 1] - y[i]) * step / 86400, y[i + 1] > y[i]


def compare(tt_days):
    m_ref, s_ref = de421(tt_days)
    r_model, r_ref = norm(m_model), norm(m_ref)
    site_ref = norm(m_ref + R_MOON * up)
    angle = lambda a, b: np.degrees(np.arccos(np.clip(np.sum(a * b, axis=1), -1, 1))) * 3600
    out = {
        "centre_distance_km": spread(r_model - r_ref),
        "site_distance_km": spread(site_model - site_ref),
        "range_rate_m_s": spread((np.gradient(r_model, step) - np.gradient(r_ref, step)) * 1000),
        "light_time_ms": spread((site_model - site_ref) / C * 1000, 5),
        "diameter_deg": spread(2 * np.degrees(np.arcsin(R_EARTH / site_model) - np.arcsin(R_EARTH / site_ref)), 6),
        "illuminated_points": spread((lit_model - lit(m_ref, s_ref)) * 100, 5),
        "moon_direction_arcsec": spread(angle(m_model / r_model[:, None], m_ref / r_ref[:, None]), 3),
        "sun_direction_arcsec": spread(angle(s_model, s_ref), 3),
    }
    apsides = turning(r_ref)
    ta, va, top = turning(r_model)
    tb, vb, check = apsides
    assert len(ta) == len(tb) and np.all(top == check)
    for name, pick in (("perigee", ~top), ("apogee", top)):
        out[name + "_time_min"] = spread((ta[pick] - tb[pick]) * 1440, 3)
        out[name + "_distance_km"] = spread(va[pick] - vb[pick])
    lit_ref = lit(m_ref, s_ref)
    ta, _, top = turning(lit_model)
    tb, _, check = turning(lit_ref)
    assert len(ta) == len(tb) and np.all(top == check)
    for name, pick in (("full_earth", top), ("new_earth", ~top)):
        out[name + "_time_s"] = spread((ta[pick] - tb[pick]) * 86400, 2)
    ta, up_a = crossing(lit_model)
    tb, up_b = crossing(lit_ref)
    assert len(ta) == len(tb) and np.all(up_a == up_b)
    out["quarter_time_s"] = spread((ta - tb) * 86400, 2)
    return out, m_ref, apsides


operational, m_ref, (t_apsis, d_apsis, is_apogee) = compare(tt_utc)
matched, _, _ = compare(tt)
r_ref = norm(m_ref)
rate_ref = np.gradient(r_ref, step) * 1000

# Shape of the offset at the model's own TT: a constant, a pure scale factor, and what remains periodic.
m_same, _ = de421(tt)
r_same = norm(m_same)
offset = norm(m_model) - r_same
scale = offset - (offset / r_same).mean() * r_same
spectrum = np.abs(np.fft.rfft(offset - offset.mean())) * 2 / len(offset)
periods = (days[-1] - days[0]) / np.arange(1, len(spectrum))
lines = [{"period_d": round(float(periods[i - 1]), 2), "amplitude_km": round(float(spectrum[i]), 3)}
         for i in sorted(np.argsort(spectrum[1:])[::-1][:4] + 1)]
shape = {"constant_residual_sd_km": round(float(offset.std()), 4), "scale_residual_sd_km": round(float(scale.std()), 4),
         "scale_ppm": round(float((offset / r_same).mean() * 1e6), 3), "largest_lines": lines}

# Reference values for the offline test: every apsis of 2027 and the first noon of each month.
year = (days >= 20819) & (days < 21184)  # 2027-01-01 to 2028-01-01
in_2027 = (t_apsis >= 20819) & (t_apsis < 21184)
noons = [i for i in np.where(year)[0] if ms[i] % 86400000 == 43200000
         and datetime.fromtimestamp(ms[i] / 1000, timezone.utc).day == 1]

# Cross-check the pipeline against the archived Horizons DE441 geometric site ranges.
rows = json.loads(Path("docs/data/horizons-geometric.json").read_text())["result"]
rows = rows.split("$$SOE")[1].split("$$EOE")[0].strip().split("\n")
jd = np.array([float(r.split(",")[0]) for r in rows])
horizons = np.array([float(r.split(",")[3]) for r in rows])
index = np.searchsorted(ms, (jd - 2440587.5) * 86400000)
assert np.all(ms[index] == (jd - 2440587.5) * 86400000)
site_ref = norm(m_ref[index] + R_MOON * up[index])

record = {
    "comparison": "Live Earth model minus JPL DE421. See tools/live_reference.py and VALIDATION.md.",
    "model": "docs/live-orbit.mjs and docs/live-geometry.mjs with Astronomy Engine 2.1.19",
    "reference": {"ephemeris": "JPL DE421", "file": "de421.bsp", "sha256": SHA256,
                  "packages": "skyfield 1.55, skyfield-data 7.0.0"},
    "start": iso(days[0]), "stop": iso(days[-1]), "step_s": int(step), "count": len(ms),
    "tt_minus_utc_s": TT_MINUS_UTC,
    "model_tt_ahead_s": {"min": round(float(((tt - tt_utc) * 86400).min()), 2),
                         "max": round(float(((tt - tt_utc) * 86400).max()), 2)},
    "operational": operational,
    "matched_tt": matched,
    "inverse_distance_excess": round(float((r_ref / norm(m_model)).mean() - 1), 8),
    "offset_shape_matched_tt": shape,
    "range": {"centre_distance_km": [round(float(r_ref.min()), 1), round(float(r_ref.max()), 1)],
              "range_rate_m_s": [round(float(rate_ref.min()), 2), round(float(rate_ref.max()), 2)]},
    "horizons_de441": {
        "source": "docs/data/horizons-geometric.json", "count": len(rows),
        "model_minus_horizons_km": spread(site_model[index] - horizons),
        "de421_with_model_site_minus_horizons_km": spread(site_ref - horizons),
    },
    "apsides_2027": [{"utc": iso(t), "distance_km": round(float(d), 3), "apogee": bool(a)}
                     for t, d, a in zip(t_apsis[in_2027], d_apsis[in_2027], is_apogee[in_2027])],
    "samples_2027": [{"utc": iso(days[i]), "centre_distance_km": round(float(r_ref[i]), 3),
                      "range_rate_m_s": round(float(rate_ref[i]), 4)} for i in noons],
}
Path("docs/data/live-reference.json").write_text(json.dumps(record, indent=2) + "\n")
print(f"{len(ms)} samples, centre distance {operational['centre_distance_km']}")
print(f"DE421 with the model site minus Horizons DE441: {record['horizons_de441']['de421_with_model_site_minus_horizons_km']}")
