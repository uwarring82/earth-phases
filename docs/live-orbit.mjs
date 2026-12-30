// Earth Phases, MIT. Distance and cycle readings for Live Earth.
// Values are geometric and come from the vendored lunar series. They are a
// model, not a measurement: data/live-reference.json records how far they
// sit from JPL DE421, whose lunar orbit is fitted to laser ranging.
import {C_AUDAY, GeoMoon, KM_PER_AU, MakeTime} from './vendor/astronomy-2.1.19.mjs';
import {earthAt} from './live-geometry.mjs';

export const day = 86400000;
export const lightSpeed = C_AUDAY*KM_PER_AU/86400; // km/s
const earthRadius = 6378.137; // km, equatorial

function instant(date) {
  const time = +date;
  if (!Number.isFinite(time)) throw new RangeError('A valid date is required');
  return time;
}

// Distance between the centres of Earth and Moon in km.
export function centreDistance(date) {
  const {x, y, z} = GeoMoon(MakeTime(new Date(instant(date))));
  return Math.hypot(x, y, z)*KM_PER_AU;
}

// Rate of change of that distance in m/s, positive while the Moon recedes.
export function rangeRate(date) {
  const time = instant(date), half = 30000;
  return (centreDistance(time+half) - centreDistance(time-half)) / (2*half) * 1e6;
}

// One-way light time in seconds over a distance in km.
export const lightTime = distance => distance / lightSpeed;

// Apparent equatorial diameter of Earth in degrees from a distance in km.
export const diameter = distance => 2*Math.asin(earthRadius/distance)*180/Math.PI;

function samples(f, from, to, step) {
  const values = [];
  for (let time=from; time<=to; time+=step) values.push(f(time));
  return values;
}

// Turning points of a sampled curve, refined to one second. The curve needs
// a single extremum between the two neighbours of each flagged sample.
function turningPoints(f, values, from, step) {
  const points = [];
  for (let i=1; i<values.length-1; i++) {
    const rising = values[i] > values[i-1];
    if (rising === (values[i+1] > values[i])) continue;
    const sign = rising ? 1 : -1;
    let lo = from+(i-1)*step, hi = from+(i+1)*step;
    while (hi-lo > 1000) {
      const a = lo+(hi-lo)/3, b = hi-(hi-lo)/3;
      if (sign*f(a) > sign*f(b)) hi = b;
      else lo = a;
    }
    const time = (lo+hi)/2;
    points.push({time, value:f(time), maximum:rising});
  }
  return points;
}

// Crossings of a level between neighbouring samples, refined to one second.
function crossings(f, values, from, step, level) {
  const points = [];
  for (let i=0; i<values.length-1; i++) {
    const below = values[i] < level;
    if (below === (values[i+1] < level)) continue;
    let lo = from+i*step, hi = lo+step;
    while (hi-lo > 1000) {
      const mid = (lo+hi)/2;
      if ((f(mid) < level) === below) lo = mid;
      else hi = mid;
    }
    const time = (lo+hi)/2;
    points.push({time, value:f(time), rising:below});
  }
  return points;
}

// The perigee-to-perigee orbit that contains the date, with its apogee.
// Times are epoch milliseconds, distances centre to centre in km.
export function distanceCycle(date) {
  const now = instant(date), step = day/2, from = now-32*day;
  const values = samples(centreDistance, from, now+32*day, step);
  const apsides = turningPoints(centreDistance, values, from, step)
    .map(({time, value, maximum}) => ({time, distance:value, apogee:maximum}));
  const next = apsides.findIndex(p => !p.apogee && p.time > now);
  const [start, apogee, end] = apsides.slice(next-2, next+1);
  if (next < 2 || start.apogee || !apogee.apogee) throw Error('Unexpected sequence of apsides');
  return {start, apogee, end};
}

// The cycle of Earth phases seen from Eagle that contains the date: New
// Earth, First quarter, Full Earth, Last quarter and the next New Earth.
// Full and New are the extrema of the lit fraction, quarters its 50%
// crossings, as in the calendar's event table.
export function phaseCycle(date) {
  const now = instant(date), step = day/2, from = now-32*day;
  const fraction = time => earthAt(new Date(time)).fraction;
  const values = samples(fraction, from, now+32*day, step);
  const events = [
    ...turningPoints(fraction, values, from, step).map(({time, value, maximum}) =>
      ({time, fraction:value, phase:maximum ? 'Full Earth' : 'New Earth'})),
    ...crossings(fraction, values, from, step, 0.5).map(({time, value, rising}) =>
      ({time, fraction:value, phase:rising ? 'First quarter' : 'Last quarter'}))
  ].sort((a, b) => a.time-b.time);
  const next = events.findIndex(e => e.phase === 'New Earth' && e.time > now);
  const cycle = events.slice(next-4, next+1);
  const order = ['New Earth', 'First quarter', 'Full Earth', 'Last quarter', 'New Earth'];
  if (next < 4 || cycle.some((e, i) => e.phase !== order[i])) throw Error('Unexpected sequence of phases');
  return cycle;
}

// Name of the phase between events, following the daily table.
export function phaseName(cycle, date, fraction) {
  return (instant(date) < cycle[2].time ? 'Waxing' : 'Waning') + (fraction > 0.5 ? ' gibbous' : ' crescent');
}
