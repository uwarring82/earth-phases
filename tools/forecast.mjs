// Run from the repository root after tools/inputs.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
for (const row of readFileSync('tools/modules.sha256', 'utf8').trim().split('\n')) {
  const [expected, path] = row.split(/ +/);
  if (createHash('sha256').update(readFileSync(path)).digest('hex') !== expected)
    throw Error('Unexpected Moon Twin module ' + path);
}
const { skyAt, solarAt, dot, RAD } = await import('../tmp/moon-twin/ephemeris.mjs');

const day = 86400000, start = Date.UTC(2027, 0), end = Date.UTC(2028, 0);
const iso = t => new Date(t).toISOString().replace('.000Z','Z');
const phase = t => solarAt(new Date(t)).earth.phase;
const round = (x, digits = 8) => Number(x.toFixed(digits));
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
const unit = v => v.map(x => x / Math.hypot(...v));

// Bracket actual maxima/minima and half-light crossings from Eagle.
// Nearest noon is used only to assign a name to each daily image.
function eventsInYear() {
  const events = [];
  for (let t=start-day; t<=end+day; t+=day) {
    const before = phase(t-day), now = phase(t), after = phase(t+day);
    let lo=t, hi=t+day, label;
    if ((now-before)*(after-now) < 0) {
      lo -= day;
      const sign = now > before ? 1 : -1;
      label = sign > 0 ? 'Full Earth' : 'New Earth';
      while (hi-lo > 1000) {
        const a = lo+(hi-lo)/3, b = hi-(hi-lo)/3;
        if (sign*phase(a) > sign*phase(b)) hi=b;
        else lo=a;
      }
    } else if ((now < 0.5) !== (after < 0.5)) {
      label = now < 0.5 ? 'First quarter' : 'Last quarter';
      while (hi-lo > 1000) {
        const mid=(lo+hi)/2;
        if ((phase(mid) < 0.5) === (now < 0.5)) lo=mid;
        else hi=mid;
      }
    } else continue;
    const time = Math.round((lo+hi)/120000)*60000;
    if (time >= start && time < end)
      events.push({utc:iso(time), phase:label, fraction:round(phase(time))});
  }
  return events;
}

const eclipses = JSON.parse(readFileSync('docs/data/eclipses-2027.json','utf8')).dates;
const events = eventsInYear().map(e => ({...e, eclipse:eclipses[e.utc.slice(0,10)] ?? ''}));
const daily = [];
for (let t=start+day/2; t<end; t+=day) {
  const earth = skyAt(new Date(t)).bodies.Earth;
  const z = earth.direction.map(x => -x); // Earth centre toward Eagle
  const x = unit(cross([0,1,0], z));       // image right
  const y = cross(z, x);                   // image up, toward local zenith
  const project = v => [x,y,z].map(axis => round(dot(axis,v)));
  const event = events.find(e => e.utc.slice(0,10) === iso(t).slice(0,10));
  const trend = phase(t+60000) > phase(t-60000) ? 'Waxing' : 'Waning';
  const name = event?.phase ?? trend + (earth.phase > 0.5 ? ' gibbous' : ' crescent');
  daily.push({
    utc:iso(t), phase:name, fraction:round(earth.phase),
    altitude_deg:round(earth.altitude,5), azimuth_deg:round(earth.azimuth,5),
    distance_km:round(earth.distance,2), diameter_deg:round(2*earth.radius/RAD,6),
    light:project(earth.light), prime:project(earth.prime), pole:project(earth.pole),
    event_utc:event?.utc ?? '', eclipse:event?.eclipse ?? ''
  });
}
function save(name, rows) {
  const file='docs/data/'+name;
  writeFileSync(file+'.json','[\n'+rows.map(r=>'  '+JSON.stringify(r)).join(',\n')+'\n]\n');
  // No field values contain commas, quotes or line breaks.
  const keys = Object.keys(rows[0]);
  const headers = keys.flatMap(k => Array.isArray(rows[0][k]) ? ['x','y','z'].map(a=>k+'_'+a) : k);
  writeFileSync(file+'.csv', [headers,...rows.map(r=>Object.values(r).flat())].map(r=>r.join(',')+'\n').join(''));
}
save('earth-2027', daily);
save('events-2027', events);
console.log(daily.length+' daily views and '+events.length+' phase events');
