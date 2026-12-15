// Take UTC from the ABI scan name, never from the browser's retrieval time.
const $ = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-goes]')];
const clock = new Intl.DateTimeFormat('en-GB',{
  day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', timeZone:'UTC'
});
let satellite='19', current, controller, checked=0;
const interval=600000;

function latest(index,id) {
  const pattern=/href="((\d{4})(\d{3})(\d\d)(\d\d)_GOES(18|19)-ABI-FD-GEOCOLOR-1808x1808\.jpg)"/g;
  let result;
  for (const [,file,y,d,h,m,number] of index.matchAll(pattern)) {
    if (number!==id || +d<1 || +d>366 || +h>23 || +m>59) continue;
    const time=Date.UTC(+y,0,+d,+h,+m);
    if (time>Date.now()+60000 || new Date(time).getUTCFullYear()!==+y) continue;
    if (!result || time>result.time) result={time,file};
  }
  if (!result) throw Error('Missing scan');
  return result;
}

function status() {
  if (!current) return;
  const age=Math.max(0,Math.floor((Date.now()-current.time)/60000));
  const delayed=age>60;
  $('feed').textContent=(delayed?'Delayed image':'Latest observation')+'  /  GOES-'+satellite;
  $('feed').classList.toggle('delayed',delayed);
  $('status').textContent=(age>=120 ? Math.floor(age/60)+' h' : age+' min')+
    ' since scan'+(current.failed?' · Update failed. Showing the last available image.':
    delayed?' · NOAA feed may be delayed.':' · Full disk');
}

async function refresh() {
  controller?.abort();
  controller=new AbortController();
  const request=controller;
  const id=satellite, folder='https://cdn.star.nesdis.noaa.gov/GOES'+id+'/ABI/FD/GEOCOLOR/';
  const timeout=setTimeout(()=>request.abort(),25000);
  $('refresh').disabled=true;
  $('refresh').textContent='Checking…';
  checked=Date.now();
  try {
    const reply=await fetch(folder,{cache:'no-store',signal:request.signal,credentials:'omit'});
    if (!reply.ok) throw Error('Catalog unavailable');
    const scan=latest(await reply.text(),id);
    if (current && scan.time<current.time) throw Error('Older catalog');
    if (!current || current.time!==scan.time) {
      const url=folder+scan.file;
      const image=new Image();
      image.referrerPolicy='no-referrer';
      image.src=url;
      await image.decode();
      if (request.signal.aborted || image.naturalWidth!==1808 || image.naturalHeight!==1808)
        throw Error('Incomplete scan');
      image.id='image';
      image.alt='GOES-'+id+' GeoColor, '+clock.format(scan.time)+' UTC, CIRA/NOAA';
      $('image').replaceWith(image);
      $('raw').href=url;
      $('placeholder').hidden=true;
      const iso=new Date(scan.time).toISOString().replace('.000Z','Z');
      $('scan').dateTime=iso;
      $('scan').textContent=clock.format(scan.time)+' UTC';
      $('compare').href='https://uwarring82.github.io/moon-twin/surface.html?time='+iso+'&target=Earth';
      $('compare').hidden=false;
    }
    current=scan;
    status();
  } catch {
    if (controller!==request) return;
    if (current) { current.failed=true; status(); }
    else {
      // The fixed alias has no capture timestamp. Never infer one from retrieval.
      const image=new Image();
      image.referrerPolicy='no-referrer';
      image.src=folder+'1808x1808.jpg';
      try {
        await image.decode();
        if (controller!==request) return;
        if (image.naturalWidth!==1808 || image.naturalHeight!==1808) throw Error('Invalid image');
        image.id='image';
        image.alt='GOES-'+id+' GeoColor, scan time unknown, CIRA/NOAA';
        $('image').replaceWith(image);
        $('raw').href=image.src;
        $('placeholder').hidden=true;
        $('status').textContent='Scan time unavailable. Image may be delayed.';
      } catch {
        if (controller!==request) return;
        $('placeholder').textContent='Image unavailable';
        $('status').textContent='Update failed. Retry or open NOAA directly.';
      }
    }
  } finally {
    clearTimeout(timeout);
    if (request===controller) {
      $('refresh').disabled=false;
      $('refresh').textContent='Refresh';
    }
  }
}

function choose(id) {
  satellite=id;
  current=null;
  for (const b of buttons) b.ariaPressed=String(b.dataset.goes===id);
  $('region').textContent=id==='19'?'The Americas':'The Pacific';
  $('source').href='https://www.star.nesdis.noaa.gov/GOES/fulldisk.php?sat=G'+id;
  $('feed').textContent='Satellite observation  /  GOES-'+id;
  $('feed').classList.remove('delayed');
  $('image').hidden=$('compare').hidden=true;
  $('raw').removeAttribute('href');
  $('scan').textContent='';
  $('scan').removeAttribute('datetime');
  $('placeholder').hidden=false;
  $('placeholder').textContent='Awaiting satellite image';
  $('status').textContent='Requesting the latest NOAA image…';
  refresh();
}
for (const b of buttons) b.onclick=()=>choose(b.dataset.goes);
$('refresh').onclick=refresh;
function tick() {
  if (document.hidden) return;
  status();
  if (Date.now()-checked>=interval) refresh();
}
document.addEventListener('visibilitychange',tick);
setInterval(tick,30000);
choose(satellite);
