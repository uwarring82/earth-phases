// Run offline with node tools/test_live_orbit.mjs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const data = name => JSON.parse(read('docs/data/' + name + '.json'));
const {earthAt} = await import('../docs/live-geometry.mjs');
const {
  centreDistance, day, diameter, distanceCycle, lightSpeed, lightTime, phaseCycle, phaseName, rangeRate
} = await import('../docs/live-orbit.mjs');
const within = (x, low, high, label) => assert.ok(x >= low && x <= high, `${label}: ${x} outside ${low}..${high}`);
const minute = time => new Date(Math.round(time/60000)*60000).toISOString().replace('.000Z', 'Z');
const round = (x, places) => Number(x.toFixed(places));

// Walk the cycles through 2027 once and reuse them.
const phases = [], orbits = [];
for (let time = Date.UTC(2027, 0, 1); phases.at(-1)?.at(-1).time <= Date.UTC(2028, 0, 1) || !phases.length;) {
  phases.push(phaseCycle(time));
  time = phases.at(-1)[4].time + 1000;
}
for (let time = Date.UTC(2027, 0, 1); orbits.at(-1)?.end.time <= Date.UTC(2028, 0, 1) || !orbits.length;) {
  orbits.push(distanceCycle(time));
  time = orbits.at(-1).end.time + 1000;
}

// The live phase cycle reproduces the calendar's 49 event minutes and names.
const live = new Map(phases.flat().map(e => [minute(e.time), e]));
const events = data('events-2027');
assert.equal(events.length, 49);
for (const event of events) {
  const match = live.get(event.utc);
  assert.equal(match?.phase, event.phase, event.utc);
  assert.ok(Math.abs(match.time - Date.parse(event.utc)) <= 31000);
  // The table samples the fraction at the rounded minute, up to 30 s from the event.
  assert.ok(Math.abs(match.fraction - event.fraction) < 5e-5);
}
for (const cycle of phases) {
  assert.deepEqual(cycle.map(e => e.phase), ['New Earth', 'First quarter', 'Full Earth', 'Last quarter', 'New Earth']);
  assert.ok(cycle.every((e, i) => !i || e.time > cycle[i-1].time));
  within((cycle[4].time - cycle[0].time)/day, 29.2, 29.9, 'New to New in days');
}
for (let i=1; i<phases.length; i++)
  assert.ok(Math.abs(phases[i][0].time - phases[i-1][4].time) < 2000, 'Cycles share their New Earth');

// Between events the name follows the daily table. Diameter matches its column.
for (const row of data('earth-2027')) {
  const time = Date.parse(row.utc), view = earthAt(new Date(time));
  assert.equal(round(diameter(view.distance), 6), row.diameter_deg);
  if (row.event_utc) continue;
  const cycle = phases.find(c => c[0].time <= time && time < c[4].time);
  assert.equal(phaseName(cycle, time, view.fraction), row.phase, row.utc);
}

// Independent reference: JPL DE421, see tools/live_reference.py. The lunar
// series runs short by a nearly constant offset, so test that band, not zero.
const reference = data('live-reference');
const check = reference.operational;
assert.equal(reference.count, 157825);
within(check.centre_distance_km.mean, -10.6, -10.4, 'Mean offset');
for (const sample of reference.samples_2027) {
  const time = Date.parse(sample.utc);
  within(centreDistance(time) - sample.centre_distance_km,
    check.centre_distance_km.min, check.centre_distance_km.max, 'Distance offset ' + sample.utc);
  within(rangeRate(time) - sample.range_rate_m_s, -0.04, 0.04, 'Range rate ' + sample.utc);
}
assert.equal(reference.samples_2027.length, 12);
const apsides = orbits.flatMap(o => [o.start, o.apogee, o.end])
  .filter((p, i, all) => all.findIndex(q => Math.abs(q.time - p.time) < 2000) === i);
assert.equal(reference.apsides_2027.length, 26);
for (const known of reference.apsides_2027) {
  const time = Date.parse(known.utc);
  const match = apsides.find(p => Math.abs(p.time - time) < 3600000);
  assert.equal(match?.apogee, known.apogee, known.utc);
  within((match.time - time)/60000, -3, 3, 'Apsis minutes ' + known.utc);
  within(match.distance - known.distance_km, -13.1, -6.6, 'Apsis offset ' + known.utc);
}
for (const {start, apogee, end} of orbits) {
  assert.ok(start.time < apogee.time && apogee.time < end.time && !start.apogee && apogee.apogee && !end.apogee);
  within((end.time - start.time)/day, 24.5, 28.7, 'Perigee to perigee in days');
  within(start.distance, 356000, 371000, 'Perigee');
  within(apogee.distance, 404000, 407000, 'Apogee');
  // A turning point: lower or higher than a minute either side.
  for (const p of [start, apogee, end]) for (const shift of [-60000, 60000])
    assert.ok(p.apogee ? centreDistance(p.time + shift) < p.distance : centreDistance(p.time + shift) > p.distance);
}

// A cycle contains its date and stays the same across it.
const now = Date.UTC(2026, 11, 30, 9, 10), orbit = distanceCycle(now);
assert.deepEqual([orbit.start, orbit.apogee, orbit.end].map(p => minute(p.time)),
  ['2026-12-24T08:32:00Z', '2027-01-07T08:09:00Z', '2027-01-21T21:47:00Z']);
assert.deepEqual([orbit.start, orbit.apogee, orbit.end].map(p => Math.round(p.distance)), [356641, 406597, 357273]);
assert.ok(Math.abs(distanceCycle(orbit.end.time - 1000).start.time - orbit.start.time) < 2000);
assert.ok(Math.abs(distanceCycle(orbit.end.time + 1000).start.time - orbit.end.time) < 2000);
assert.equal(phaseName(phaseCycle(now), now, earthAt(new Date(now)).fraction), 'Waxing crescent');

// The rate is the slope of the distance. The site sits on the near side.
within(rangeRate(now) - (centreDistance(now + 3600000) - centreDistance(now - 3600000))/7.2, -0.05, 0.05, 'Slope');
assert.ok(rangeRate(orbit.start.time + day) > 0 && rangeRate(orbit.apogee.time + day) < 0);
within(Math.abs(rangeRate(orbit.apogee.time)), 0, 0.01, 'Rate at apogee');
within(centreDistance(now) - earthAt(new Date(now)).distance, 1470, 1680, 'Centre minus site');
assert.equal(lightSpeed, 299792.458);
assert.equal(round(lightTime(lightSpeed), 12), 1);
for (const bad of [NaN, new Date(NaN)]) for (const f of [centreDistance, rangeRate, distanceCycle, phaseCycle])
  assert.throws(() => f(bad), RangeError);

// The figures printed on the page stay inside the comparison record.
const page = read('docs/live.html');
const quote = pattern => { const found = page.match(pattern); assert.ok(found, String(pattern)); return found.slice(1).map(Number); };
const offset = check.centre_distance_km;
assert.equal(page.split((-offset.mean).toFixed(1) + '&nbsp;km').length - 1, 2, 'Mean offset is quoted twice');
assert.deepEqual(quote(/came out ([\d.]+) to ([\d.]+)&nbsp;km short/), [-offset.max, -offset.min].map(x => round(x, 1)));
assert.ok(page.includes(`<b>${(-offset.max).toFixed(1)}–${(-offset.min).toFixed(1)} km</b>`));
assert.ok(page.includes(`data-low="${Math.round(-offset.max*10)*100}" data-high="${Math.round(-offset.min*10)*100}"`));
assert.ok(page.includes(`<td>${(-offset.max).toFixed(1)}–${(-offset.min).toFixed(1)} km short</td>`));
const fastest = Math.max(...reference.range.range_rate_m_s.map(Math.abs));
assert.deepEqual(quote(/data-low="(\d+)"><span>One second of clock error/), [Math.ceil(fastest)]);
assert.ok(page.includes(`<b>${Math.ceil(fastest)} m</b>`));
// Lunar module and retroreflector in the NASA table that gives the viewpoint, on the 1737.4 km sphere.
const metres = Math.hypot(0.67416 - 0.67345, (23.47314 - 23.47307)*Math.cos(0.67416*Math.PI/180))*Math.PI/180*1737400;
assert.deepEqual(quote(/reflectors about (\d+)&nbsp;metres from this viewpoint/), [Math.round(metres)]);
const shape = reference.offset_shape_matched_tt;
assert.ok(shape.constant_residual_sd_km < shape.scale_residual_sd_km && shape.largest_lines.every(line => line.amplitude_km < 1));
const largest = (...keys) => Math.max(...keys.flatMap(k => [check[k].min, check[k].max]).map(Math.abs));
assert.ok(quote(/within ([\d.]+) m\/s/)[0] >= largest('range_rate_m_s'));
assert.ok(quote(/<td>within (\d+) min<\/td>/)[0] >= largest('perigee_time_min', 'apogee_time_min'));
assert.ok(quote(/Times within about (\d+) minutes/)[0] >= largest('perigee_time_min', 'apogee_time_min'));
assert.ok(quote(/within (\d+)&nbsp;s&nbsp;\*/)[0] >= largest('full_earth_time_s', 'new_earth_time_s', 'quarter_time_s'));
assert.ok(quote(/within ([\d.]+)&nbsp;points/)[0] >= largest('illuminated_points'));
assert.ok(quote(/within ([\d.]+)°<\/td>/)[0] >= largest('diameter_deg'));
assert.equal(quote(/<td>([\d.]+) ms short<\/td>/)[0], round(-check.light_time_ms.mean, 2));
assert.deepEqual(quote(/TT − UTC of ([\d.]+)&nbsp;s/), [reference.tt_minus_utc_s]);
within(reference.model_tt_ahead_s.min, 5.5, 6.5, 'Model TT lead');
within(reference.model_tt_ahead_s.max, 7.5, 8, 'Model TT lead');
// The reference agrees with the archived Horizons DE441 site ranges far inside the offset.
const cross = reference.horizons_de441.de421_with_model_site_minus_horizons_km;
assert.ok(reference.horizons_de441.count === 365 && Math.max(-cross.min, cross.max) < 0.05);
console.log('Live orbit passed 49 phase events, 365 daily names, 26 DE421 apsides, 12 DE421 samples and the page figures.');
