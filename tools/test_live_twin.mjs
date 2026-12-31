// Checks the bridge to Earth Twin: the view from Eagle in its conventions,
// the readout, and the rules for a late, missing or changed module.
import assert from 'node:assert/strict';
import {earthAt, cross, dot} from '../docs/live-geometry.mjs';
import {observerOf, describe, coordinates, tilt, openTwin, twinApi, twinUrl} from '../docs/live-twin.mjs';

const deg = Math.PI/180;
const wrap = lon => ((lon+180)%360+360)%360-180;

// Earth Twin's documented camera, written out independently: a north-up
// orthographic view above (lat, lon), turned anticlockwise by the roll.
function twinPlace({lat, lon, roll}, ex, ey) {
  const c = Math.cos(lat*deg), s = Math.sin(lat*deg), cr = Math.cos(roll*deg), sr = Math.sin(roll*deg);
  const x = cr*ex+sr*ey, y = cr*ey-sr*ex, z = Math.sqrt(1-x*x-y*y);
  return {lat: Math.asin(c*y+s*z)/deg, lon: wrap(lon+Math.atan2(x, c*z-s*y)/deg)};
}
const twinVector = ({lat, lon}) => [Math.cos(lat*deg)*Math.cos(lon*deg), Math.cos(lat*deg)*Math.sin(lon*deg), Math.sin(lat*deg)];

let points = 0;
for (let day = 0; day < 400; day += 3.7) {
  const frame = earthAt(new Date(Date.UTC(2026, 11, 20, 0, 0, 0)+day*86400000));
  const {observer, sun} = observerOf(frame);
  const {pole, prime, light} = frame, east = cross(pole, prime);
  assert.ok(Math.abs(observer.lat) < 30 && Math.abs(observer.roll) <= 180);
  for (const [ex, ey] of [[0, 0], [.5, .2], [-.7, .6], [.1, -.95], [-.3, -.4], [.99, 0]]) {
    const ez = Math.sqrt(1-ex*ex-ey*ey), p = [ex, ey, ez];
    // This page's own renderer maps the same pixel through pole and prime.
    const own = {lat: Math.asin(dot(p, pole))/deg, lon: Math.atan2(dot(p, east), dot(p, prime))/deg};
    const twin = twinPlace(observer, ex, ey);
    assert.ok(Math.abs(own.lat-twin.lat) < 1e-9 && Math.abs(wrap(own.lon-twin.lon)) < 1e-8,
      JSON.stringify({day, ex, ey, own, twin}));
    // Sunlight on that pixel is the same from either subsolar description.
    assert.ok(Math.abs(dot(twinVector(twin), twinVector(sun))-dot(p, light)) < 1e-12);
    points++;
  }
  // North at the disc centre points along the projected pole.
  const north = Math.hypot(pole[0], pole[1]);
  assert.ok(Math.abs(-Math.sin(observer.roll*deg)-pole[0]/north) < 1e-12);
  assert.ok(Math.abs(Math.cos(observer.roll*deg)-pole[1]/north) < 1e-12);
}

assert.equal(coordinates({lat: -33.9, lon: 18.4}), '33.90° S, 18.40° E');
assert.equal(coordinates({lat: 47.99123, lon: -7.85}, 4), '47.9912° N, 7.8500° W');
assert.ok(Math.abs(tilt(.5)-60) < 1e-9 && tilt(1) === 0 && tilt(-1) === 90);
assert.deepEqual(describe({zoom: 7.59375, centre: {lat: -15.96, lon: -164.72}, obliquity: .9976, relief: null}),
  ['7.6× at 15.96° S, 164.72° W', '4° from vertical, global relief']);
assert.deepEqual(describe({zoom: 512, centre: {lat: 47.99, lon: 7.85}, obliquity: .5, relief: {source: 'mapterhorn', level: 12, spacing: 1038}}),
  ['512× at 47.9900° N, 7.8500° E', '60° from vertical, terrain grid ≈ 1,038 m']);
assert.deepEqual(describe({zoom: 2, centre: null, obliquity: 0, relief: null}), ['2×']);

// Stand-ins for the remote module, imported from data URLs.
const module = (api, body='') => 'data:text/javascript,'+encodeURIComponent(
  `export const api=${api}, version='9.9.9', credits={noaa:{label:'NOAA',href:'https://example.org/'}};
   globalThis.twinLog=globalThis.twinLog||[];
   export async function create(host,options){${body}
     globalThis.twinLog.push(['create',host,options.label]);
     return {interface:1,destroy(){globalThis.twinLog.push(['destroy'])}};}`);
assert.equal(twinApi, 1);
assert.match(twinUrl, /^https:\/\/uwarring82\.github\.io\/earth-twin\/scope\/earth-twin-scope\.mjs$/);

const opened = await openTwin('disc', {label: 'Earth'}, {url: module(1)});
assert.deepEqual([opened.version, Object.keys(opened.credits), opened.eye.interface], ['9.9.9', ['noaa'], 1]);
assert.deepEqual(globalThis.twinLog, [['create', 'disc', 'Earth']]);

// A changed interface, a failing module and a missing one leave the page alone.
await assert.rejects(openTwin('disc', {}, {url: module(2)}), /Unexpected Earth Twin interface 2/);
await assert.rejects(openTwin('disc', {}, {url: module(1, 'throw Error("no maps");')}), /no maps/);
await assert.rejects(openTwin('disc', {}, {url: 'data:text/javascript,export const nothing=1'}), /Unexpected Earth Twin interface/);
assert.equal(globalThis.twinLog.length, 1);

// A module that answers after the deadline is taken down again.
globalThis.twinLog.length = 0;
await assert.rejects(openTwin('disc', {}, {url: module(1, 'await new Promise(done=>setTimeout(done,80));'), wait: 10}), /too long/);
await new Promise(done => setTimeout(done, 200));
assert.deepEqual(globalThis.twinLog.map(entry => entry[0]), ['create', 'destroy']);

console.log('Live twin passed '+points+' pixel comparisons, the readout and the loading rules.');
