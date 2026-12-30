// Export the Live Earth model on a UTC grid for tools/live_reference.py.
// Run from the repository root: node tools/live_reference.mjs
import {mkdirSync, writeFileSync} from 'node:fs';
import {GeoMoon, GeoVector, KM_PER_AU, MakeTime, RotationAxis} from '../docs/vendor/astronomy-2.1.19.mjs';
import {cross, earthAt} from '../docs/live-geometry.mjs';

const deg = Math.PI/180, latitude = 0.67416*deg, longitude = 23.47314*deg, lunarRadius = 1737.4;
const xyz = ({x, y, z}) => [x, y, z];

// The zenith at Eagle in EQJ, as in siteNormal of docs/live-geometry.mjs.
function zenith(time) {
  const axis = RotationAxis('Moon', time);
  const pole = xyz(axis.north), ra = axis.ra*15*deg;
  const node = [-Math.sin(ra), Math.cos(ra), 0], tangent = cross(pole, node);
  const angle = axis.spin*deg + longitude;
  return node.map((c, i) => Math.cos(latitude)*(c*Math.cos(angle) + tangent[i]*Math.sin(angle)) +
    Math.sin(latitude)*pole[i]);
}

// Columns: epoch ms, TT days from J2000, Moon xyz km, zenith xyz, apparent
// Sun unit xyz, site distance km, lit fraction. Vectors are geocentric EQJ.
const start = Date.UTC(2026, 0), end = Date.UTC(2029, 0), step = 600000, columns = 13;
const count = (end-start)/step + 1, grid = new Float64Array(count*columns);
for (let i=0; i<count; i++) {
  const date = new Date(start + i*step), time = MakeTime(date);
  const moon = xyz(GeoMoon(time)).map(c => c*KM_PER_AU), up = zenith(time);
  const sun = xyz(GeoVector('Sun', time, true)), length = Math.hypot(...sun);
  const view = earthAt(date);
  const site = Math.hypot(...moon.map((c, k) => c + lunarRadius*up[k]));
  if (Math.abs(site - view.distance) > 1e-6) throw Error('Site vector differs from the live camera');
  grid.set([+date, time.tt, ...moon, ...up, ...sun.map(c => c/length), view.distance, view.fraction], i*columns);
}
mkdirSync('tmp', {recursive:true});
writeFileSync('tmp/live-grid.bin', Buffer.from(grid.buffer));
console.log(count+' samples every '+step/60000+' min in tmp/live-grid.bin');
