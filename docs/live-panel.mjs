// Earth Phases, MIT. Distance and cycle readings beside the globe.
import {
  centreDistance, day, diameter, distanceCycle, lightTime, phaseCycle, phaseName, rangeRate
} from './live-orbit.mjs';

const $ = id => document.getElementById(id);
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
export const km = x => Math.round(x).toLocaleString('en-GB')+' km';
const utc = {hourCycle:'h23', timeZone:'UTC'};
const stamp = new Intl.DateTimeFormat('en-GB', {...utc, day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
const short = new Intl.DateTimeFormat('en-GB', {...utc, day:'numeric', month:'short'});
const minute = time => new Date(Math.round(time/60000)*60000);

// 3 d 4 h, 5 h 12 min or 12 min, to the nearest minute.
export function span(ms) {
  const minutes = Math.round(Math.abs(ms)/60000);
  const d = Math.floor(minutes/1440), h = Math.floor(minutes%1440/60), m = minutes%60;
  return d ? d+' d '+h+' h' : h ? h+' h '+m+' min' : m+' min';
}

function timeCell(time) {
  const cell = make('td'), node = make('time', '', stamp.format(minute(time)));
  node.dateTime = minute(time).toISOString();
  cell.append(node);
  return cell;
}

// One row per turning point or phase. The third cell is filled by the caller.
function rows(table, items, label) {
  const body = table.tBodies[0];
  body.replaceChildren(...items.map(item => {
    const row = make('tr');
    const head = make('th', '', label(item));
    head.scope = 'row';
    row.append(head, timeCell(item.time), make('td'));
    return row;
  }));
  return [...body.rows];
}

// Past rows recede. The next one is marked for readers who do not see colour.
function mark(list, items, now) {
  const next = items.findIndex(item => item.time > now);
  list.forEach((row, i) => {
    row.className = i < next ? 'past' : i === next ? 'next' : '';
    if (i === next) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  });
}

let orbit, curve, scale, apsisRows, phases, phaseRows, frameTime, hover = null;
const steps = 96;

function drawOrbit() {
  const {start, apogee, end} = orbit;
  const low = Math.min(start.distance, end.distance), pad = 0.08*(apogee.distance-low);
  const bottom = low-pad, height = apogee.distance-low+2*pad;
  scale = distance => 100*(1 - (distance-bottom)/height);
  curve = Array.from({length:steps+1}, (_, i) => {
    const time = start.time + i*(end.time-start.time)/steps;
    return {time, distance:centreDistance(time)};
  });
  const path = curve.map((p, i) => (i ? 'L' : 'M')+(100*i/steps).toFixed(2)+','+scale(p.distance).toFixed(2)).join('');
  const frame = $('range-plot');
  frame.querySelector('.line').setAttribute('d', path);
  frame.querySelector('.area').setAttribute('d', path+'L100,100L0,100Z');

  // Hairlines every 20,000 km. Skip labels that would sit on the curve's feet.
  for (const rule of frame.querySelectorAll('.rule')) rule.remove();
  for (let d=Math.ceil(bottom/20000)*20000; d<bottom+height; d+=20000) {
    const rule = make('i', 'rule');
    rule.style.top = scale(d)+'%';
    if (scale(d) < 72) rule.append(make('span', '', (d/1000)+',000 km'));
    frame.prepend(rule);
  }
  const position = time => 100*(time-start.time)/(end.time-start.time);
  $('range-axis').replaceChildren(...[start, apogee, end].map((p, i) => {
    const tick = make('span', '', short.format(minute(p.time)));
    tick.append(make('small', '', p.apogee ? 'Apogee' : 'Perigee'));
    if (i === 1) tick.style.left = position(p.time)+'%';
    return tick;
  }));
  apsisRows = rows($('apsides'), [start, apogee, end], p => p.apogee ? 'Apogee' : 'Perigee');
  apsisRows.forEach((row, i) => row.cells[2].textContent = km([start, apogee, end][i].distance));
  place($('ladder-swing'), apogee.distance-start.distance);
  showHover();
}

function drawPhases() {
  const [first, , , , last] = phases;
  const position = time => 100*(time-first.time)/(last.time-first.time);
  const track = $('phase-track');
  track.replaceChildren(make('i', 'rail'), make('i', 'done'), ...phases.map(event => {
    const tick = make('i', 'tick');
    tick.style.left = position(event.time)+'%';
    tick.append(make('span', '', event.phase.split(' ')[0]));
    return tick;
  }), make('i', 'dot'));
  phaseRows = rows($('phases'), phases, event => event.phase);
}

// Uncertainty ladder: metres on a logarithmic axis from 1 mm to a million km.
const rung = metres => 100*(Math.log10(metres)+3)/12;
function place(row, kmValue) {
  if (kmValue != null) {
    row.dataset.low = 1000*kmValue;
    row.querySelector('b').textContent = km(kmValue);
  }
  const low = Number(row.dataset.low), high = Number(row.dataset.high || low);
  const bar = row.querySelector('u') || row.querySelector('i').appendChild(make('u'));
  bar.style.left = rung(low)+'%';
  bar.style.width = high > low ? rung(high)-rung(low)+'%' : '';
  bar.classList.toggle('point', high === low);
}
for (const row of document.querySelectorAll('#ladder li[data-low]')) place(row);

// Crosshair and readout for the orbit curve. hover is an index into curve.
function showHover() {
  const frame = $('range-plot'), hair = frame.querySelector('.hair'), tip = $('range-tip');
  hair.hidden = tip.hidden = hover == null;
  if (hover == null) return;
  const x = 100*hover/steps, point = curve[hover];
  hair.style.left = tip.style.left = x+'%';
  tip.dataset.side = x < 28 ? 'left' : x > 72 ? 'right' : '';
  tip.textContent = stamp.format(minute(point.time))+' UTC · '+km(point.distance);
}
{
  const frame = $('range-plot');
  const aim = event => {
    const box = frame.getBoundingClientRect();
    hover = Math.max(0, Math.min(steps, Math.round(steps*(event.clientX-box.left)/box.width)));
    showHover();
  };
  const clear = () => { hover = null; showHover(); };
  frame.addEventListener('pointermove', aim);
  frame.addEventListener('pointerdown', aim);
  frame.addEventListener('pointerleave', clear);
  frame.addEventListener('blur', clear);
  frame.addEventListener('keydown', event => {
    const move = {ArrowLeft:-1, ArrowRight:1, Home:-steps, End:steps}[event.key];
    if (event.key === 'Escape') return clear();
    if (!move || !curve) return;
    event.preventDefault();
    const from = hover ?? Math.round(steps*(frameTime-orbit.start.time)/(orbit.end.time-orbit.start.time));
    hover = Math.max(0, Math.min(steps, from+move));
    showHover();
  });
}

// date is the frame instant, view its earthAt result.
export function showOrbit(date, view) {
  const now = frameTime = +date;
  if (!orbit || now < orbit.start.time || now >= orbit.end.time) {
    orbit = distanceCycle(now);
    hover = null;
    drawOrbit();
  }
  if (!phases || now < phases[0].time || now >= phases[4].time) {
    phases = phaseCycle(now);
    drawPhases();
  }
  const distance = centreDistance(now), rate = rangeRate(now);
  const apsis = now < orbit.apogee.time ? orbit.apogee : orbit.end;
  $('centre').textContent = km(distance);
  $('trend').textContent = (rate < 0 ? 'Approaching at ' : 'Receding at ')+Math.abs(rate).toFixed(1)+' m/s, '+
    (apsis.apogee ? 'apogee' : 'perigee')+' in '+span(apsis.time-now);
  $('nearer').textContent = km(distance-view.distance);
  $('light').textContent = lightTime(view.distance).toFixed(3)+' s';
  $('width').textContent = diameter(view.distance).toFixed(3)+'°';
  const length = orbit.end.time-orbit.start.time;
  $('range-day').textContent = 'Day '+((now-orbit.start.time)/day).toFixed(1)+' of '+(length/day).toFixed(1);
  const dot = $('range-now');
  dot.style.left = 100*(now-orbit.start.time)/length+'%';
  dot.style.top = scale(distance)+'%';
  dot.hidden = false;
  mark(apsisRows, [orbit.start, orbit.apogee, orbit.end], now);
  place($('ladder-now'), distance);

  const cycle = phases[4].time-phases[0].time, done = 100*(now-phases[0].time)/cycle;
  const event = phases.find(e => e.time > now);
  $('phase-name').textContent = phaseName(phases, now, view.fraction);
  $('phase-day').textContent = 'Day '+((now-phases[0].time)/day).toFixed(1)+' of '+(cycle/day).toFixed(1);
  $('phase-trend').textContent = event.phase+' in '+span(event.time-now);
  const track = $('phase-track');
  track.querySelector('.done').style.width = track.querySelector('.dot').style.left = done+'%';
  phaseRows.forEach((row, i) => {
    const gap = phases[i].time-now;
    row.cells[2].textContent = gap > 0 ? 'in '+span(gap) : span(gap)+' ago';
  });
  mark(phaseRows, phases, now);
}
