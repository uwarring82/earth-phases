// Earth Phases, MIT. Sources and conventions in vendor/NOTICE.txt.
// Compute the camera directly in equatorial J2000 coordinates (EQJ).
import {
  C_AUDAY, GeoMoon, GeoVector, KM_PER_AU, MakeTime, RotateVector,
  RotationAxis, Rotation_EQD_EQJ, SiderealTime, Vector
} from './vendor/astronomy-2.1.19.mjs';

const deg = Math.PI / 180;
const latitude = 0.67416 * deg, longitude = 23.47314 * deg;
const lunarRadius = 1737.4; // km, spherical reference surface at Eagle

export function dot(a, b) {
  return a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
}

export function cross(a, b) {
  return [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
}

const xyz = ({x, y, z}) => [x, y, z];
const unit = v => {
  const length = Math.hypot(...v);
  return v.map(c => c/length);
};

// Project the latitude circle onto the lunar node, its equatorial tangent
// and the spin pole. Positive longitude runs east from the prime meridian.
function siteNormal(time) {
  const axis = RotationAxis('Moon', time);
  const pole = xyz(axis.north);
  const ra = axis.ra * 15 * deg;
  const node = [-Math.sin(ra), Math.cos(ra), 0];
  const tangent = cross(pole, node);
  const angle = axis.spin * deg + longitude;
  const up = node.map((c, i) =>
    Math.cos(latitude) * (c*Math.cos(angle) + tangent[i]*Math.sin(angle)) +
    Math.sin(latitude) * pole[i]);
  const east = unit(cross(pole, up));
  return {up, east, north: cross(up, east)};
}

// date is the reception instant. Distances are geometric km, angles in
// degrees. Render with +x right, +y towards local zenith and +z towards Eagle.
export function earthAt(date) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime()))
    throw new RangeError('A valid reception date is required');
  const time = MakeTime(date);
  const {up, east, north} = siteNormal(time);
  const observer = xyz(GeoMoon(time)).map((c, i) => c*KM_PER_AU + lunarRadius*up[i]);
  const distance = Math.hypot(...observer);
  const z = unit(observer);
  const x = unit(cross(up, z));
  const y = cross(z, x);
  const camera = v => [dot(x, v), dot(y, v), dot(z, v)];

  // Account for light travel in Earth's rotation. Greenwich lies at apparent
  // sidereal time in the true equator and equinox of the emission date.
  const emission = time.AddDays(-distance / (KM_PER_AU * C_AUDAY));
  const theta = SiderealTime(emission) * 15 * deg;
  const meridian = new Vector(Math.cos(theta), Math.sin(theta), 0, emission);
  const greenwich = RotateVector(Rotation_EQD_EQJ(emission), meridian);
  const sun = xyz(GeoVector('Sun', time, true));
  const light = camera(unit(sun));
  // Earth-centred inputs for the approximate eclipse footprint in the same
  // camera frame. The Moon's centre differs from the observer at Eagle.
  const moon = camera(xyz(GeoMoon(emission))).map(c => c*KM_PER_AU);
  return {
    fraction: (1 + light[2]) / 2,
    altitude: Math.asin(-dot(z, up)) / deg,
    azimuth: (Math.atan2(-dot(z, east), -dot(z, north)) / deg + 360) % 360,
    distance, light, moon, sunDistance: Math.hypot(...sun)*KM_PER_AU,
    prime: camera(xyz(greenwich)),
    pole: camera(xyz(RotationAxis('Earth', emission).north))
  };
}
