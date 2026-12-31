import {earthAt} from './live-geometry.mjs';
import {surfaceMaps, render} from './live-render.mjs';
import {latestClouds, usable, refreshMs} from './live-clouds.mjs';
import {showOrbit} from './live-panel.mjs';
import {eclipseAt} from './live-shadow.mjs';
import {observerOf, openTwin, describe} from './live-twin.mjs';

const $ = id => document.getElementById(id);
const canvas = $('image'), ctx = canvas.getContext('2d');
const utc = {
  day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit',
  hourCycle:'h23', timeZone:'UTC'
};
const clock = new Intl.DateTimeFormat('en-GB', {...utc, second:'2-digit'});
const stamp = new Intl.DateTimeFormat('en-GB', utc);
function showTime(id, date, format=clock) {
  $(id).dateTime = date.toISOString();
  $(id).textContent = format.format(date)+' UTC';
}

let surface, image, clouds, request, checked, lastFrame, view;
// Earth Twin's telescope, once its module has loaded. Until then, and
// whenever it is missing, this page draws its own globe.
let twin;
const disk = $('disk');
function draw(date) {
  view = earthAt(date);
  lastFrame = +date;
  $('fraction').textContent = (100*view.fraction).toFixed(1)+'%';
  $('altitude').textContent = view.altitude.toFixed(1)+'°';
  $('azimuth').textContent = view.azimuth.toFixed(1)+'°';
  $('distance').textContent = Math.round(view.distance).toLocaleString('en-GB')+' km';
  showTime('frame', date);
  $('compare').href = 'https://uwarring82.github.io/moon-twin/surface.html?time='+date.toISOString()+'&target=Earth';
  $('compare').hidden = false;
  paint();
  showOrbit(date, view);
}

// Which globe is on screen, and the controls that belong to the telescope.
function showGlobe(kind) {
  if (disk.dataset.globe === kind) return;
  disk.dataset.globe = kind;
  $('telescope').hidden = kind !== 'twin';
  $('placeholder').hidden = true;
}

function showWindow(state) {
  const magnified = state.zoom > 1;
  $('telescope-hint').hidden = magnified;
  $('window').hidden = $('whole').hidden = !magnified;
  $('window').replaceChildren(...(magnified ? describe(state) : []).map(text => {
    const line = document.createElement('span');
    line.textContent = text;
    return line;
  }));
  // Every source on screen keeps its credit beside the picture.
  const used = magnified ? state.sources.filter(id => id !== 'etopo' && twin.credits[id]) : [];
  $('tile-credit').hidden = !used.length;
  $('tile-credit').replaceChildren(...used.map(id => {
    const link = document.createElement('a');
    Object.assign(link, {href:twin.credits[id].href, textContent:twin.credits[id].label, target:'_blank', rel:'noopener noreferrer'});
    return link;
  }));
}

function paint() {
  if (!view) return;
  // Earth Twin has no eclipse. This page draws the Moon's shadow itself.
  const own = !twin || eclipseAt(view) !== null;
  if (twin) {
    if (own) twin.eye.reset();
    else twin.eye.set({...observerOf(view), clouds: clouds || null});
  }
  if (!own) return showGlobe('twin');
  if (!surface) return;
  showGlobe('own');
  const size = Math.max(480, Math.min(960, Math.round(canvas.clientWidth*devicePixelRatio*1.25)));
  if (image?.width !== size) {
    canvas.width = canvas.height = size;
    image = ctx.createImageData(size, size);
  }
  // The page uses one finish, named by data-style on the root element.
  render(view, image, surface, clouds, document.documentElement.dataset.style);
  ctx.putImageData(image, 0, 0);
}

function showClouds(message) {
  $('composite').hidden = $('scan').hidden = $('source').hidden = $('credit').hidden = !clouds;
  if (clouds) {
    const date = new Date(clouds.time);
    showTime('scan', date, stamp);
    $('source').href = clouds.url;
    $('year').textContent = date.getUTCFullYear();
  } else {
    $('source').removeAttribute('href');
    $('scan').removeAttribute('datetime');
    $('scan').textContent = '';
  }
  $('status').textContent = message;
}

async function refresh() {
  const controller = new AbortController();
  request = controller;
  checked = Date.now();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const next = await latestClouds(clouds, controller.signal);
    if (request !== controller) return;
    if (!usable(next.time, Date.now())) throw Error('Expired image');
    clouds = next;
    showClouds('Infrared estimate · 3-hourly · Gaps near the poles');
  } catch {
    if (request !== controller) return;
    if (!usable(clouds?.time, Date.now())) clouds = null;
    showClouds(clouds ? 'Update failed. Showing the previous infrared estimate.' :
      'No recent infrared map available. Showing Earth without clouds.');
  } finally {
    clearTimeout(timer);
    if (request === controller) {
      request = null;
      tick(true);
    }
  }
}

function tick(force=false) {
  if (document.hidden) return;
  const date = new Date();
  showTime('now', date);
  if (clouds && !usable(clouds.time, +date)) {
    clouds = null;
    showClouds('Cloud map expired. Showing Earth without clouds.');
    force = true;
  }
  if (!request && (checked == null || date < checked || date-checked >= refreshMs))
    refresh();
  if (force || lastFrame == null || date < lastFrame || date-lastFrame >= 5000) draw(date);
}

document.addEventListener('visibilitychange', () => tick(true));
tick(true);
setInterval(tick, 1000);
surfaceMaps().then(maps => {
  surface = maps;
  tick(true);
}).catch(() => {
  if (!twin) $('placeholder').textContent = 'Globe unavailable. Reload to retry.';
});

$('telescope-hint').textContent = (matchMedia('(pointer:coarse)').matches ?
  'Pinch or double tap to magnify.' : 'Double click to magnify, or scroll with Ctrl or ⌘.')+
  ' From 4× terrain loads from other services.';
$('whole').onclick = () => twin?.eye.reset();
openTwin(disk, {
  label: 'Earth seen from the Apollo 11 landing site with local zenith up. Plus and minus magnify, arrows move, Home shows the whole Earth.',
  onchange: showWindow
}).then(scope => {
  twin = scope;
  $('twin-version').textContent = ' '+scope.version;
  paint();
}).catch(() => {
  // Without Earth Twin the page keeps its own globe and offers no zoom.
  disk.dataset.twin = 'unavailable';
});
