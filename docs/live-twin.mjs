// Earth Twin draws the globe when its telescope module can be loaded. This
// page supplies the view from Eagle, the Sun and the clouds. See README.
import {cross, dot} from './live-geometry.mjs';

export const twinUrl = 'https://uwarring82.github.io/earth-twin/scope/earth-twin-scope.mjs';
export const twinApi = 1;
const deg = Math.PI/180;

// The calendar's image basis has x right, y up and z towards Eagle. Earth
// Twin wants the sub-observer point, the anticlockwise roll that carries
// its north-up picture into this basis, and the subsolar point.
export function observerOf({pole, prime, light}) {
  const east = cross(pole, prime);
  const place = v => ({
    lat: Math.asin(Math.max(-1, Math.min(1, dot(v, pole))))/deg,
    lon: Math.atan2(dot(v, east), dot(v, prime))/deg
  });
  return {
    observer: {...place([0, 0, 1]), roll: Math.atan2(-pole[0], pole[1])/deg},
    sun: place(light)
  };
}

// Angle between the line of sight and the local vertical, in degrees.
export const tilt = obliquity => Math.acos(Math.max(0, Math.min(1, obliquity)))/deg;

export function coordinates({lat, lon}, digits=2) {
  const part = (value, positive, negative) =>
    Math.abs(value).toFixed(digits)+'° '+(value < 0 ? negative : positive);
  return part(lat, 'N', 'S')+', '+part(lon, 'E', 'W');
}

// Two lines on the window: where its centre lies, then how it is seen.
export function describe(state) {
  const magnification = state.zoom.toLocaleString('en-GB', {maximumFractionDigits: state.zoom < 10 ? 1 : 0})+'×';
  if (!state.centre) return [magnification];
  const relief = state.relief;
  return [magnification+' at '+coordinates(state.centre, state.zoom >= 256 ? 4 : 2),
    Math.round(tilt(state.obliquity))+'° from vertical, '+
    (relief ? 'terrain grid ≈ '+relief.spacing.toLocaleString('en-GB')+' m' : 'global relief')];
}

// A slow or missing module must never hold the page. The caller keeps its
// own globe until this resolves, and for good if it rejects.
export async function openTwin(host, options, {url=twinUrl, wait=30000}={}) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Earth Twin took too long')), wait);
  });
  const ready = (async () => {
    const scope = await import(url);
    if (scope.api !== twinApi) throw Error('Unexpected Earth Twin interface '+scope.api);
    const eye = await scope.create(host, options);
    return {eye, version: String(scope.version), credits: scope.credits};
  })();
  try {
    return await Promise.race([ready, late]);
  } catch (error) {
    // A module that arrives after the deadline must not draw over the page.
    ready.then(({eye}) => eye.destroy(), () => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
