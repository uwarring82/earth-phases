// Run offline with node tools/test_live_shadow.mjs.
import assert from 'node:assert/strict';
import {cross, earthAt} from '../docs/live-geometry.mjs';
import {eclipseAt} from '../docs/live-shadow.mjs';

const deg = Math.PI / 180;
function sunlightAt(utc) {
  const frame = earthAt(new Date(utc));
  const shade = eclipseAt(frame);
  assert.equal(typeof shade, 'function', utc);
  const east = cross(frame.pole, frame.prime);
  return (lat, lon) => shade(...frame.pole.map((p, i) =>
    p*Math.sin(lat*deg) + Math.cos(lat*deg) *
    (frame.prime[i]*Math.cos(lon*deg) + east[i]*Math.sin(lon*deg))));
}

// NASA/GSFC (F. Espenak) central lines and apparent diameter ratios.
// Compare well inside each path. The model uses a spherical Earth
// and the given UT instant approximated as UTC reception at the Moon.
// https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html
const total = sunlightAt('2027-08-02T10:06:00Z');
const lat = 25 + 38.3/60, lon = 32 + 58.8/60;
assert.equal(total(lat, lon), 0);
assert.ok(0 < total(lat, lon + 5) && total(lat, lon + 5) < total(lat, lon + 20));
assert.ok(total(lat, lon + 20) < 1);
assert.equal(total(lat, lon + 45), 1);

// https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Feb06Apath.html
const annular = sunlightAt('2027-02-06T15:38:00Z');
const remaining = annular(-35 - 50.3/60, -54 - 31.6/60);
assert.ok(Math.abs(remaining - (1 - 0.928**2)) < 0.005);

// Away from conjunction and at opposition, skip all per-pixel work.
for (const utc of ['2027-08-03T10:06:00Z', '2027-02-20T23:12:00Z'])
  assert.equal(eclipseAt(earthAt(new Date(utc))), null);

// Two equal apparent discs separated by one angular radius. The lens
// consists of two 120-degree sectors less two equilateral triangles.
const angle = 0.0046, distance = 1737.4 / Math.sin(angle);
const partial = eclipseAt({
  light: [0, 0, 1], sunDistance: 6378.137 + 695700 / Math.sin(angle),
  moon: [1737.4, 0, 6378.137 + distance*Math.cos(angle)]
});
assert.ok(Math.abs(partial(0, 0, 1) - (1/3 + Math.sqrt(3)/(2*Math.PI))) < 1e-9);
console.log('Live shadow checks passed (total, annular, partial and none).');
