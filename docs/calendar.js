const $ = id => document.getElementById(id);
const colors = ['8FF0DB','FFAB78','B9B0FF','93CDFC','F4CC78','FF9386',
                'A4E8FF','FFB779','BAECA4','E8A6FB','98BDFF','87EAD9'];
const format = (utc, options) => new Date(utc).toLocaleDateString('en-GB',{...options,timeZone:'UTC'});
const percent = row => row.fraction < 0.0005 ? '<0.1%' :
  row.fraction > 0.9995 ? '>99.9%' : (100*row.fraction).toFixed(1)+'%';
const dayID = utc => utc.slice(0,10);

for (const opener of document.querySelectorAll('[data-dialog]')) {
  const panel = $(opener.dataset.dialog);
  opener.onclick = () => panel.showModal();
  panel.onclick = e => {
    const {left,right,top,bottom}=panel.getBoundingClientRect();
    if (e.target===panel && (e.clientX<left || e.clientX>right || e.clientY<top || e.clientY>bottom))
      panel.close();
  };
}

function drawSight() {
  let path = '';
  for (let i=0; i<180; ++i) {
    const a=i*Math.PI/90;
    const point=r => [Math.cos(a)*r,Math.sin(a)*r].join(',');
    path += 'M'+point(214)+'L'+point(i%15===0 ? 232 : i%5===0 ? 224 : 218);
  }
  $('ticks').setAttribute('d',path);
}

function calendar(days, events) {
  let selected, currentMonth;
  const months = colors.map((_,i) => String(i+1).padStart(2,'0'));
  const name = m => format('2027-'+m+'-01T00:00:00Z',{month:'long'});
  for (const m of months) $('jump').add(new Option(name(m),m));
  function renderMonth(m) {
    currentMonth=m;
    document.documentElement.style.setProperty('--accent','#'+colors[Number(m)-1]);
    $('jump').value=m;
    $('month').textContent=name(m);
    $('prev').disabled=m==='01';
    $('next').disabled=m==='12';
    $('frame').href='frames/earth-2027-'+m+'.jpg';
    $('frame').firstElementChild.textContent=name(m)+' 2027';
    const rows=days.filter(r=>r.utc.slice(5,7)===m);
    const offset=(new Date(rows[0].utc).getUTCDay()+6)%7;
    $('dates').style.setProperty('--atlas','url("assets/month/'+m+'.webp")');
    $('dates').style.setProperty('--weeks',Math.ceil((offset+rows.length)/7));
    $('dates').replaceChildren(...rows.map((row,i)=>{
      const b=document.createElement('button');
      b.id='d'+dayID(row.utc);
      b.className='day';
      if ((i+offset)%7>=5) b.classList.add('weekend');
      if (!i) b.style.gridColumnStart=offset+1;
      b.tabIndex=-1;
      b.ariaLabel=format(row.utc,{weekday:'long',month:'long',day:'numeric'})+
        ', '+row.phase+', '+percent(row)+' illuminated';
      if (row.eclipse) {
        b.classList.add('eclipse');
        b.ariaLabel+=', '+row.eclipse+' eclipse date';
      }
      const disc=document.createElement('span');
      disc.style.backgroundPosition=(i%7)*100/6+'% '+Math.floor(i/7)*25+'%';
      b.append(disc,String(i+1));
      b.onclick=()=>show(days.indexOf(row));
      return b;
    }));
    const flags=rows.filter(r=>r.eclipse);
    $('eclipses').hidden=!flags.length;
    $('eclipses').textContent=flags.map(r=>'• '+Number(r.utc.slice(8,10))+' '+r.eclipse.toLowerCase()+' eclipse').join('   ')+
      ' · Earth dates, shadows omitted';
    $('events').replaceChildren(...events.filter(e=>e.utc.slice(5,7)===m).map(e=>{
      const b=document.createElement('button');
      const time=document.createElement('time');
      time.dateTime=e.utc;
      time.textContent=e.utc.slice(8,10)+' '+name(m).slice(0,3)+' · '+e.utc.slice(11,16);
      b.append(e.phase,time);
      b.title='Show the noon view on '+format(e.utc,{month:'long',day:'numeric'});
      b.onclick=()=>show(days.findIndex(d=>dayID(d.utc)===dayID(e.utc)));
      return b;
    }));
  }

  function show(index,focus=false,link=true) {
    if (!days[index]) return;
    selected=index;
    const row=days[index], date=dayID(row.utc), m=date.slice(5,7);
    if (m!==currentMonth) renderMonth(m);
    const old=$('dates').querySelector('[aria-pressed=true]');
    if (old) {old.ariaPressed='false'; old.tabIndex=-1;}
    const button=$('d'+date);
    button.ariaPressed='true';
    button.tabIndex=0;
    if (focus) button.focus();
    $('globe').src='assets/earth/'+date+'.webp';
    $('globe').alt='Earth from Tranquility Base, local zenith up';
    $('location').href='https://uwarring82.github.io/moon-twin/surface.html?time='+row.utc+'&target=Earth';
    $('explore').href=$('location').href;
    $('code').src='assets/qr/'+date+'.png';
    $('scan-date').textContent=format(row.utc,{day:'numeric',month:'short',year:'numeric'})+' · 12:00 UTC';
    $('date').textContent=format(row.utc,{weekday:'short',day:'numeric',month:'short'})+'  /  12:00 UTC';
    $('phase').textContent=row.phase;
    $('instant').hidden=!row.event_utc;
    $('instant').textContent=row.event_utc ? 'At '+row.event_utc.slice(11,16)+' UTC · '+percent(row)+' at noon' : '';
    $('lit').textContent=percent(row);
    $('alt').textContent=row.altitude_deg.toFixed(1)+'°';
    $('range').textContent=Math.round(row.distance_km).toLocaleString('en-US')+' km';
    $('prev-day').disabled=index===0;
    $('next-day').disabled=index===days.length-1;
    if (link) history.replaceState(null,'','#'+date);
  }

  function goMonth(m) {
    const first=days.findIndex(r=>r.utc.slice(5,7)===m);
    const n=Number(days[selected].utc.slice(8,10));
    const last=new Date(Date.UTC(2027,Number(m),0)).getUTCDate();
    show(first+Math.min(n,last)-1);
  }
  $('jump').onchange=e=>goMonth(e.target.value);
  $('prev').onclick=()=>goMonth(months[Number(currentMonth)-2]);
  $('next').onclick=()=>goMonth(months[Number(currentMonth)]);
  $('prev-day').onclick=()=>show(selected-1);
  $('next-day').onclick=()=>show(selected+1);
  $('dates').onkeydown=e=>{
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if (delta) { e.preventDefault(); show(selected+delta,true); }
  };
  function loadDate() {
    const today=dayID(new Date().toISOString());
    const date=location.hash.slice(1) || today;
    const index=days.findIndex(d=>dayID(d.utc)===date);
    show(index<0 ? 0 : index, false, false);
  }
  window.addEventListener('hashchange',loadDate);
  loadDate();
}

drawSight();
try {
  const [days,events]=await Promise.all(['earth','events'].map(async name=>
    (await fetch('data/'+name+'-2027.json')).json()));
  calendar(days,events);
} catch(error) {
  $('error').hidden=false;
  console.error(error);
}
