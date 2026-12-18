// Take the scan time from the ABI filename. Only the separate Now clock uses device time.
const $ = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-goes]')];
const styles = [...document.querySelectorAll('button[data-style]')];
const utc = {
  day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit',
  hourCycle:'h23', timeZone:'UTC'
};
const clock = new Intl.DateTimeFormat('en-GB',utc);
const nowClock = new Intl.DateTimeFormat('en-GB',{...utc,second:'2-digit'});
let satellite, current, controller, checked=0;
const observations=new Map();
const interval=600000;

function updateClock() {
  if (document.hidden) return;
  const now=new Date();
  $('now').dateTime=now.toISOString();
  $('now').textContent=nowClock.format(now)+' UTC';
}

for (const button of styles) button.onclick=()=>{
  const style=button.dataset.style;
  document.documentElement.dataset.style=style;
  for (const b of styles) b.ariaPressed=String(b===button);
  $('edition').textContent=style==='gold'?'III — Gold on graphite':'Original GeoColor';
};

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
  if (current?.time===undefined) return;
  const age=Math.max(0,Math.floor((Date.now()-current.time)/60000));
  const delayed=age>60;
  $('feed').textContent=(delayed?'Delayed image':'Latest observation')+'  /  GOES-'+satellite;
  $('feed').classList.toggle('delayed',delayed);
  $('status').textContent=(age>=120 ? Math.floor(age/60)+' h' : age+' min')+
    ' since scan'+(current.failed?' · Update failed. Showing the last available image.':
    delayed?' · NOAA feed may be delayed.':' · Full disk');
}

function show() {
  const {image,time}=current;
  image.id='image';
  image.hidden=false;
  image.alt='GOES-'+satellite+' GeoColor, '+
    (time===undefined?'scan time unknown':clock.format(time)+' UTC')+', CIRA/NOAA';
  $('image').replaceWith(image);
  $('raw').href=image.src;
  $('placeholder').hidden=true;
  if (time===undefined) {
    $('status').textContent='Scan time unavailable. Image may be delayed.';
    return;
  }
  const iso=new Date(time).toISOString().replace('.000Z','Z');
  $('scan').dateTime=iso;
  $('scan').textContent='Scan · '+clock.format(time)+' UTC';
  $('compare').href='https://uwarring82.github.io/moon-twin/surface.html?time='+iso+'&target=Earth';
  $('compare').hidden=false;
  status();
}

async function decode(url,signal) {
  if (signal.aborted) throw signal.reason;
  const image=new Image();
  image.referrerPolicy='no-referrer';
  let abort;
  const aborted=new Promise((_,reject)=>{
    abort=()=>{
      image.src='';
      reject(signal.reason);
    };
    signal.addEventListener('abort',abort,{once:true});
  });
  try {
    image.src=url;
    await Promise.race([image.decode(),aborted]);
    return image;
  } finally {
    signal.removeEventListener('abort',abort);
  }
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
    if (controller!==request) return;
    if (request.signal.aborted) throw request.signal.reason;
    if (current?.time!==undefined && scan.time<current.time) throw Error('Older catalog');
    if (current?.time!==scan.time) {
      const image=await decode(folder+scan.file,request.signal);
      if (controller!==request) return;
      if (request.signal.aborted || image.naturalWidth!==1808 || image.naturalHeight!==1808)
        throw Error('Incomplete scan');
      current={...scan,image};
      observations.set(id,current);
      show();
    } else {
      current.failed=false;
      status();
    }
  } catch {
    if (controller!==request) return;
    if (current?.time!==undefined) { current.failed=true; status(); }
    else {
      // The fixed alias has no capture timestamp. Never infer one from retrieval.
      try {
        const image=await decode(folder+'1808x1808.jpg',request.signal);
        if (controller!==request) return;
        if (request.signal.aborted || image.naturalWidth!==1808 || image.naturalHeight!==1808)
          throw Error('Invalid image');
        current={image};
        observations.set(id,current);
        show();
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
  if (id===satellite) {
    refresh();
    return;
  }
  satellite=id;
  current=observations.get(id);
  for (const b of buttons) b.ariaPressed=String(b.dataset.goes===id);
  $('region').textContent=id==='19'?'The Americas':'The Pacific';
  $('source').href='https://www.star.nesdis.noaa.gov/GOES/fulldisk.php?sat=G'+id;
  $('credit').href='https://www.star.nesdis.noaa.gov/GOES/fulldisk_band.php?band=GEOCOLOR&sat=G'+id;
  $('feed').textContent='Satellite observation  /  GOES-'+id;
  $('feed').classList.remove('delayed');
  $('image').hidden=$('compare').hidden=true;
  $('compare').removeAttribute('href');
  $('raw').removeAttribute('href');
  $('scan').textContent='';
  $('scan').removeAttribute('datetime');
  $('placeholder').hidden=false;
  $('placeholder').textContent='Awaiting satellite image';
  $('status').textContent='Requesting the latest NOAA image…';
  if (current) show();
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
document.addEventListener('visibilitychange',updateClock);
setInterval(updateClock,1000);
updateClock();
choose('19');
