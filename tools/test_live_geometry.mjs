// Run offline with node tools/test_live_geometry.mjs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const engine = 'vendor/astronomy-2.1.19.mjs';
const pin = read('tools/modules.sha256').split('\n').find(row => row.endsWith('/' + engine));
assert.equal(createHash('sha256').update(read('docs/' + engine)).digest('hex'), pin.split(' ')[0]);

const {earthAt, dot, cross} = await import('../docs/live-geometry.mjs');
const data = name => JSON.parse(read('docs/data/' + name + '.json'));
const round = (x, places) => Number(x.toFixed(places));
const close = (x, expected, tolerance) =>
  assert.ok(Math.abs(x - expected) <= tolerance, `${x} vs ${expected} (tolerance ${tolerance})`);
const deg = Math.PI / 180;

// Daily records use the original Moon Twin local-horizon calculation.
// Match the stored precision of the plate generator, including handedness.
const days = data('earth-2027');
assert.equal(days.length, 365);
for (const day of days) {
  const view = earthAt(new Date(day.utc));
  assert.equal(round(view.fraction, 8), day.fraction);
  assert.equal(round(view.altitude, 5), day.altitude_deg);
  assert.equal(round(view.azimuth, 5), day.azimuth_deg);
  assert.equal(round(view.distance, 2), day.distance_km);
  assert.equal(round(2*Math.asin(6378.137/view.distance)/deg, 6), day.diameter_deg);
  for (const key of ['light', 'prime', 'pole']) {
    assert.deepEqual(view[key].map(v => round(v, 8)), day[key], day.utc+' '+key);
    close(Math.hypot(...view[key]), 1, 1e-12);
  }
  close(dot(view.pole, view.prime), 0, 1e-12);
  assert.ok(view.sunDistance > 147e6 && view.sunDistance < 153e6);
  // From the Earth, the lunar centre is approximately one lunar radius
  // behind and below Eagle, with a small motion during light travel.
  const [mx, my, mz] = view.moon;
  assert.ok(my < 0 && mz > view.distance);
  close(Math.hypot(mx, my, mz - view.distance), 1737.4, 2);
}

// Event times sample the terminator between the noon reference frames.
const events = data('events-2027');
assert.equal(events.length, 49);
for (const event of events)
  assert.equal(round(earthAt(new Date(event.utc)).fraction, 8), event.fraction, event.utc);

// Independent model check against the archived JPL Horizons DE441 responses.
// Observer columns are apparent azimuth, elevation and percent illuminated.
// Geometric distance is column RG from the separate uncorrected vector query.
const table = name => data(name).result.split('$$SOE')[1].split('$$EOE')[0].trim()
  .split('\n').map(line => line.split(',').map(s => s.trim()));
const observer = table('horizons'), geometric = table('horizons-geometric');
assert.equal(observer.length, days.length);
assert.equal(geometric.length, days.length);
for (let i=0; i<days.length; i++) {
  const date = new Date(days[i].utc);
  const view = earthAt(date);
  assert.equal(Number(geometric[i][0]), date.getTime()/86400000 + 2440587.5);
  assert.equal(geometric[i][1], 'A.D. '+observer[i][0]+':00.0000');
  close(view.azimuth, Number(observer[i][3]), 0.0072);
  close(view.altitude, Number(observer[i][4]), 0.0028);
  close(100*view.fraction, Number(observer[i][5]), 0.0031);
  close(view.distance, Number(geometric[i][3]), 14);
}

// Off-grid camera vectors from Moon Twin 475b3bd, projected as in forecast.mjs.
// +y is Eagle's projected zenith. A north-up globe or mirrored rotation fails.
const reference = earthAt(new Date('2026-12-18T15:40:00Z'));
assert.deepEqual(reference.prime.map(x => round(x, 10)), [0.0595862009, 0.7549227588, 0.6531011505]);
assert.deepEqual(reference.pole.map(x => round(x, 10)), [0.9644851938, -0.2122001722, 0.1572876281]);
assert.deepEqual(reference.light.map(x => round(x, 10)), [-0.1568834907, 0.944602262, -0.2882952253]);
assert.ok(dot(reference.light, [0, 0.8, 0.6]) > 0 && dot(reference.light, [0, -0.8, 0.6]) < 0);

// Follow the Sun–Moon centre line to the near side of a spherical Earth.
// Compare the angular radii there for one total and one annular eclipse.
function centralEclipse(utc) {
  const {moon, light, sunDistance} = earthAt(new Date(utc));
  const ray = moon.map((c, i) => c - sunDistance*light[i]);
  const length = Math.hypot(...ray);
  const along = -dot(moon, ray)/length;
  const chord2 = 6378.137**2 - dot(moon, moon) + along**2;
  if (along < 0 || chord2 < 0) return 'none';
  const path = along - Math.sqrt(chord2);
  return 1737.4/path > 695700/(length + path) ? 'total' : 'annular';
}
assert.equal(centralEclipse('2027-08-02T10:07:00Z'), 'total');
assert.equal(centralEclipse('2027-02-06T16:00:00Z'), 'annular');
assert.equal(centralEclipse('2027-01-07T21:09:00Z'), 'none');

// Physical sign check. Around the December solstice the subsolar point is
// south of the equator and moves west about 90 degrees in six hours. The
// sub-observer point moves slightly more slowly because the Moon orbits east.
for (const year of [2026, 2028]) {
  const longitudes = [];
  for (const hour of [6, 12, 18]) {
    const {prime, pole, light} = earthAt(new Date(Date.UTC(year, 11, 18, hour)));
    const east = cross(pole, prime);
    close(Math.asin(dot(light, pole))/deg, -23.4, 0.2);
    close(Math.atan2(dot(light, east), dot(light, prime))/deg, (12-hour)*15, 2);
    longitudes.push(Math.atan2(east[2], prime[2])/deg);
  }
  for (let i=1; i<longitudes.length; i++)
    close((longitudes[i] - longitudes[i-1] + 540) % 360 - 180, -87, 2);
}
assert.throws(() => earthAt(new Date(NaN)), RangeError);
console.log('Live geometry passed 365 calendar and Horizons comparisons, 49 phase events, eclipse and subdaily rotation checks.');
