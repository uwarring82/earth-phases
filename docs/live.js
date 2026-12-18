import {earthAt} from './live-geometry.mjs';
import {surfaceMaps, render} from './live-render.mjs';
import {latestClouds, usable, refreshMs} from './live-clouds.mjs';

const $ = id => document.getElementById(id);
const canvas = $('image'), ctx = canvas.getContext('2d');
const styles = document.querySelectorAll('button[data-style]');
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
}

// Finishes share a single observation, including the cloud timestamp.
function paint() {
  if (!surface || !view) return;
  const size = Math.max(480, Math.min(960, Math.round(canvas.clientWidth*devicePixelRatio*1.25)));
  if (image?.width !== size) {
    canvas.width = canvas.height = size;
    image = ctx.createImageData(size, size);
  }
  render(view, image, surface, clouds, document.documentElement.dataset.style);
  ctx.putImageData(image, 0, 0);
  $('placeholder').hidden = true;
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
  if ($('clouds').checked && !request && (checked == null || date < checked || date-checked >= refreshMs))
    refresh();
  if (force || lastFrame == null || date < lastFrame || date-lastFrame >= 5000) draw(date);
}

$('clouds').onchange = () => {
  request?.abort();
  request = clouds = checked = null;
  showClouds($('clouds').checked ? 'Checking the latest infrared composite…' : 'Cloud overlay off');
  tick(true);
};
for (const button of styles) button.onclick = () => {
  const style = button.dataset.style;
  document.documentElement.dataset.style = style;
  for (const b of styles) b.setAttribute('aria-pressed', String(b === button));
  $('edition').textContent = [...button.children].map(part => part.textContent).join(' — ');
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue('--night').trim();
  paint();
};

document.addEventListener('visibilitychange', () => tick(true));
tick(true);
setInterval(tick, 1000);
surfaceMaps().then(maps => {
  surface = maps;
  tick(true);
}).catch(() => {
  $('placeholder').textContent = 'Globe unavailable. Reload to retry.';
});
