// Offline browser regression. With Playwright installed, run node tools/test_live.cjs.
// BROWSER=chromium (default), firefox or webkit. CHROMIUM_PATH overrides bundled Chromium.
const assert = require('node:assert/strict');
const path = require('node:path');
const playwright = require('playwright');

async function check(browser) {
  const {earthAt} = await import('../docs/live-geometry.mjs');
  const orbit = await import('../docs/live-orbit.mjs');
  const page = await browser.newPage({timezoneId:'America/Los_Angeles', viewport:{width:390,height:844}});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  // Generate an opaque synthetic IR layer. No network or third-party image is required.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#cccccc';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const stamp = '2026-12-31T21:00:00Z';
  const headers = {'Access-Control-Allow-Origin':'*'};
  let fail = false, catalogues = 0, textures = 0, release;
  const held = new Promise(resolve => release = resolve);
  const maps = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.protocol==='blob:') return route.continue(); // WebKit exposes local image decoding.
    if (url.pathname.startsWith('/assets/live/')) textures++;
    if (url.origin==='https://earth.test')
      return route.fulfill({path:path.join(__dirname,'../docs',url.pathname)});
    if (url.origin!=='https://view.eumetsat.int') return route.abort();
    if (url.searchParams.get('request')==='GetCapabilities') {
      catalogues++;
      await held; // The first catalogue waits until the bare globe has been sampled.
      if (fail) return route.fulfill({headers,status:503});
      return route.fulfill({headers,contentType:'application/xml',
        body:'<Layer><Dimension name="time" default="'+stamp+'"/></Layer>'});
    }
    if (url.searchParams.get('request')==='GetMap') {
      maps.push(url);
      return route.fulfill({headers,contentType:'image/png',body:Buffer.from(png,'base64')});
    }
    return route.abort();
  });

  // Freeze the device clock in a non-UTC timezone, just before a UTC year boundary.
  const start = '2026-12-31T23:59:59Z';
  await page.clock.install({time:new Date('2026-12-31T23:59:50Z')});
  await page.clock.pauseAt(new Date(start));
  await page.goto('https://earth.test/live.html');
  await page.locator('#placeholder').waitFor({state:'hidden'});

  // The cloud layer is always on and has no control. Sample the globe before the first map arrives.
  const disk = () => page.locator('canvas#image').evaluate(image => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 16;
    const ctx = tile.getContext('2d');
    ctx.drawImage(image,0,0,16,16);
    return tile.toDataURL();
  });
  assert.equal(await page.locator('input, #clouds').count(),0);
  // Earth Twin is out of reach here. The page keeps its own globe and offers no magnification.
  await page.locator('#disk[data-twin=unavailable][data-globe=own]').waitFor();
  assert.equal(await page.locator('#disk canvas').count(),1);
  assert.equal(await page.isVisible('#telescope'),false);
  assert.equal(await page.isVisible('#whole'),false);
  assert.equal(await page.isVisible('#scan'),false);
  assert.match(await page.innerText('#status'),/Checking the latest infrared composite/);
  const bare = await disk();
  release();
  await page.locator('#source[href]').waitFor({state:'attached'});

  // The readings stay visible. Reading links are opt-in, also on mobile.
  const reading = page.locator('details#live-reading');
  const summary = reading.locator('summary');
  const readingLinks = reading.locator('#source, #compare, [href="history.html"], [href="sources.html"]');
  assert.equal(await readingLinks.count(),4);
  assert.equal(await reading.evaluate(node => node.open),false);
  assert.equal(await reading.getByRole('link').count(),0);
  assert.equal(await page.isVisible('#scan'),true);
  assert.match(await page.innerText('#composite'),/^Cloud composite \d/);
  assert.equal(await page.isVisible('#distance'),true);
  await summary.press('Enter');
  for (const link of await readingLinks.all()) assert.equal(await link.isVisible(),true);
  assert.ok(await reading.getByRole('link',{name:/\S/}).count() >= 4);
  await summary.click();
  assert.equal(await reading.getByRole('link').count(),0);
  await summary.click();
  assert.equal(maps.length,1);
  assert.equal(maps[0].searchParams.get('layers'),'mumi:worldcloudmap_ir108');
  assert.equal(maps[0].searchParams.get('bbox'),'-90,-180,90,180');
  assert.equal(Date.parse(maps[0].searchParams.get('time')),Date.parse(stamp));
  assert.equal(await page.getAttribute('#source','href'),maps[0].href);
  assert.equal(Date.parse(await page.getAttribute('#scan','datetime')),Date.parse(stamp));
  assert.match(await page.innerText('#now'),/23:59:59 UTC/);

  const frame = async () => {
    const link = new URL(await page.getAttribute('#compare','href'));
    assert.equal(link.origin,'https://uwarring82.github.io');
    assert.equal(link.pathname,'/moon-twin/surface.html');
    assert.equal(link.searchParams.get('target'),'Earth');
    assert.equal(link.searchParams.get('time'),await page.getAttribute('#frame','datetime'));
    const time = new Date(link.searchParams.get('time'));
    const view = earthAt(time);
    assert.equal(await page.innerText('#fraction'),(100*view.fraction).toFixed(1)+'%');
    assert.equal(await page.innerText('#altitude'),view.altitude.toFixed(1)+'°');
    assert.equal(await page.innerText('#azimuth'),view.azimuth.toFixed(1)+'°');
    assert.equal(await page.innerText('#distance'),Math.round(view.distance).toLocaleString('en-GB')+' km');
    // The distance and cycle readings belong to the same frame.
    const rate = orbit.rangeRate(time), cycle = orbit.distanceCycle(time), phases = orbit.phaseCycle(time);
    assert.equal(await page.innerText('#centre'),Math.round(orbit.centreDistance(time)).toLocaleString('en-GB')+' km');
    assert.ok((await page.innerText('#trend')).startsWith((rate<0 ? 'Approaching at ' : 'Receding at ')+Math.abs(rate).toFixed(1)+' m/s'));
    assert.equal(await page.innerText('#light'),orbit.lightTime(view.distance).toFixed(3)+' s');
    assert.equal(await page.innerText('#width'),orbit.diameter(view.distance).toFixed(3)+'°');
    assert.equal(await page.innerText('#phase-name'),orbit.phaseName(phases,time,view.fraction));
    assert.equal(await page.textContent('#nearer'),Math.round(orbit.centreDistance(time)-view.distance).toLocaleString('en-GB')+' km');
    assert.match(await page.textContent('#phase-day'),/^Day \d+\.\d of \d\d\.\d$/);
    assert.match(await page.textContent('#range-day'),/^Day \d+\.\d of \d\d\.\d$/);
    assert.match(await page.textContent('#phase-trend'),/^(New Earth|First quarter|Full Earth|Last quarter) in \d/);
    const minutes = async id => (await page.locator(id+' tbody time').evaluateAll(nodes => nodes.map(n => n.dateTime))).map(Date.parse);
    const near = t => Math.round(t/60000)*60000;
    assert.deepEqual(await minutes('#apsides'),[cycle.start,cycle.apogee,cycle.end].map(p => near(p.time)));
    assert.deepEqual(await minutes('#phases'),phases.map(e => near(e.time)));
    for (const id of ['#apsides','#phases']) assert.equal(await page.locator(id+' tr[aria-current]').count(),1);
    return time.getTime();
  };
  assert.equal(await frame(),Date.parse(start));

  // The orbit curve answers pointer and keyboard. Accuracy notes and their links are opt-in.
  const plot = page.locator('#range-plot'), tip = page.locator('#range-tip');
  assert.equal(await tip.isVisible(),false);
  assert.match(await page.locator('#range-plot .line').getAttribute('d'),/^M0\.00,[\d.]+L/);
  assert.equal(await page.isVisible('#range-now'),true);
  await plot.hover({position:{x:5,y:20}});
  assert.match(await tip.innerText(),/^\d+ \w{3}, \d\d:\d\d UTC · \d{3},\d{3} km$/);
  await page.mouse.move(2,2);
  assert.equal(await tip.isVisible(),false);
  await plot.focus();
  await page.keyboard.press('End');
  assert.ok((await tip.innerText()).endsWith(await page.locator('#apsides tbody tr:last-child td:last-child').innerText()));
  await page.keyboard.press('Escape');
  assert.equal(await tip.isVisible(),false);
  const accuracy = page.locator('details#live-accuracy');
  assert.equal(await accuracy.evaluate(node => node.open),false);
  assert.equal(await accuracy.getByRole('link').count(),0);
  await accuracy.locator('summary').click();
  assert.equal(await accuracy.getByRole('link').count(),13);
  assert.equal(await page.locator('#ladder u').count(),6);
  const rungs = await page.locator('#ladder u').evaluateAll(nodes => nodes.map(n => parseFloat(n.style.left)));
  assert.ok(rungs.every((x,i) => x>0 && x<100 && (!i || x>rungs[i-1])),'Ladder rises from millimetres to the full distance');
  assert.equal(await page.innerText('#ladder-now b'),await page.innerText('#centre'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  await accuracy.locator('summary').click();

  // One finish, gold on graphite, with no switcher. The lettering is the bundled Jost.
  assert.equal(await page.getAttribute('html','data-style'),'gold');
  assert.equal(await page.locator('#edition').count(),0);
  assert.equal(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('500 16px Jost'))),true);
  for (const part of ['h1','#centre','#phases tbody th','#live-accuracy summary'])
    assert.match(await page.locator(part).first().evaluate(node => getComputedStyle(node).fontFamily),/^Jost,/);
  // The page reads top to bottom: title, globe, three readings, then one section for each.
  const order = ['.intro','figure','.overview','[aria-labelledby=phase-title]','[aria-labelledby=range-title]',
    '[aria-labelledby=eagle-title]','#live-accuracy','#live-reading'];
  const tops = [];
  for (const part of order) tops.push((await page.locator(part).boundingBox()).y);
  assert.ok(tops.every((y,i) => !i || y>tops[i-1]),'Parts follow the reading order');
  assert.deepEqual(await page.locator('.overview p > span:first-child').allTextContents(),['Illuminated','Distance','Altitude']);
  assert.deepEqual(await page.locator('.orbit h2').allTextContents(),['Phase cycle','Distance cycle','From Eagle']);
  const gold = await disk();
  assert.notEqual(gold,bare,'The cloud map changes the drawn globe');
  assert.equal(textures,2);
  assert.equal(catalogues,1);
  assert.equal(maps.length,1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);

  await page.clock.runFor(2000);
  assert.match(await page.innerText('#now'),/00:00:01 UTC/);
  assert.equal(Date.parse(await page.getAttribute('#now','datetime')),Date.parse('2027-01-01T00:00:01Z'));
  assert.equal(Date.parse(await page.getAttribute('#scan','datetime')),Date.parse(stamp));
  assert.equal(await frame(),Date.parse(start),'The 1 Hz clock should not retimestamp a 5 s frame');
  assert.equal(await disk(),gold,'The globe keeps its frame between 5 s steps, even across midnight');
  await page.clock.runFor(3000);
  assert.equal(await frame(),Date.parse('2027-01-01T00:00:04Z'));

  // A failed refresh keeps a usable map. An expired catalogue must not revive it.
  fail = true;
  const count = catalogues, images = maps.length;
  await page.clock.fastForward(15*60000);
  await page.locator('#status').filter({hasText:/fail|unavailable|earlier|previous/i}).waitFor();
  assert.equal(catalogues,count+1);
  assert.equal(Date.parse(await page.getAttribute('#scan','datetime')),Date.parse(stamp));
  fail = false;
  await page.clock.fastForward(3*3600000);
  await page.locator('#status').filter({hasText:/No recent infrared map/}).waitFor();
  assert.equal(await page.isVisible('#scan'),false);
  assert.equal(await page.isVisible('#source'),false);
  assert.equal(await page.getAttribute('#source','href'),null);
  assert.equal(await page.getAttribute('#scan','datetime'),null);
  assert.equal(maps.length,images);
  assert.equal(await frame(),Date.parse('2027-01-01T03:15:04Z'));
  assert.deepEqual(errors,[]);
}

// A stand-in for Earth Twin's telescope module. It records what the page asks of it.
const stub = api => `export const api=${api}, version='0.13.0';
export const credits={etopo:{label:'NOAA ETOPO 2022',href:'https://example.org/etopo'},
  mapterhorn:{label:'© Mapterhorn',href:'https://mapterhorn.com/attribution/'},
  noaa:{label:'NOAA NCEI DEM Global Mosaic',href:'https://example.org/noaa'}};
export async function create(host,options){
  const canvas=document.createElement('canvas');
  canvas.className='twin';
  const lines=document.createElement('canvas');
  lines.className='lines';
  for(const layer of [canvas,lines])
    layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block';
  lines.hidden=true;
  host.append(canvas,lines);
  const log=window.twin={host:host.id,options,sets:[],resets:0};
  return {interface:1,reset(){log.resets++;},destroy(){},
    set(next){log.sets.push({observer:next.observer,sun:next.sun,clouds:next.clouds&&[next.clouds.width,next.clouds.height]});}};
}`;

async function open(browser, api, time) {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol==='blob:') return route.continue();
    if (url.origin==='https://earth.test')
      return route.fulfill({path:path.join(__dirname,'../docs',url.pathname)});
    if (url.href==='https://uwarring82.github.io/earth-twin/scope/earth-twin-scope.mjs')
      return route.fulfill({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:stub(api)});
    return route.abort();
  });
  await page.clock.install({time:new Date(Date.parse(time)-10000)});
  await page.clock.pauseAt(new Date(time));
  await page.goto('https://earth.test/live.html');
  return {page, errors};
}

async function checkTwin(browser) {
  const {earthAt} = await import('../docs/live-geometry.mjs');
  const {observerOf} = await import('../docs/live-twin.mjs');
  const {page, errors} = await open(browser, 1, '2027-03-10T12:00:00Z');
  await page.locator('#disk[data-globe=twin]').waitFor();

  // Earth Twin receives the view from Eagle for the frame on the page.
  const sent = async () => {
    const expected = observerOf(earthAt(new Date(await page.getAttribute('#frame','datetime'))));
    const {host, sets} = await page.evaluate(() => window.twin), last = sets.at(-1);
    assert.equal(host,'disk');
    for (const [part, keys] of [['observer',['lat','lon','roll']], ['sun',['lat','lon']]])
      for (const key of keys) assert.ok(Math.abs(last[part][key]-expected[part][key])<1e-9, part+' '+key);
    return last;
  };
  assert.equal((await sent()).clouds,null);
  assert.equal(await page.locator('#image').evaluate(node => getComputedStyle(node).visibility),'hidden');
  assert.equal(await page.locator('#disk canvas.twin').evaluate(node => getComputedStyle(node).visibility),'visible');
  assert.equal(await page.isVisible('#placeholder'),false);
  assert.match(await page.innerText('#telescope-hint'),/magnify.*From 4× terrain loads from other services/);
  for (const part of ['#window','#whole','#tile-credit']) assert.equal(await page.isVisible(part),false,part);
  assert.equal(await page.textContent('#twin-version'),' 0.13.0');
  assert.match(await page.evaluate(() => window.twin.options.label),/Apollo 11 landing site.*zenith up/);

  // A magnified window brings its readout, the credits of what is on screen and a way back.
  // The module toggles hidden while retaining inline display:block and the old bitmap.
  const lines = page.locator('#disk canvas.lines');
  await lines.evaluate(node => { node.hidden=false; });
  assert.equal(await lines.isVisible(),true);
  for (const layer of ['.twin','.lines']) {
    assert.equal(await page.locator('#disk '+layer).evaluate(node => getComputedStyle(node).clipPath),'circle(50%)');
  }
  await lines.evaluate(node => { node.hidden=true; });
  assert.equal(await lines.isVisible(),false,'Zooming out must hide the previous contours');
  const report = state => page.evaluate(state => window.twin.options.onchange(state),state);
  await report({zoom:64,x:.1,y:.2,centre:{lat:47.99,lon:7.85},obliquity:.5,loading:false,clouds:0,contours:null,
    relief:{source:'mapterhorn',level:12,spacing:38,height:278},sources:['etopo','mapterhorn','noaa']});
  assert.deepEqual(await page.locator('#window span').allTextContents(),
    ['64× at 47.99° N, 7.85° E','60° from vertical, terrain grid ≈ 38 m']);
  assert.deepEqual(await page.locator('#tile-credit a').evaluateAll(links => links.map(a => [a.textContent,a.href])),
    [['© Mapterhorn','https://mapterhorn.com/attribution/'],['NOAA NCEI DEM Global Mosaic','https://example.org/noaa']]);
  assert.equal(await page.isVisible('#telescope-hint'),false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  await page.click('#whole');
  assert.equal(await page.evaluate(() => window.twin.resets),1);
  await report({zoom:1,x:0,y:0,centre:{lat:0,lon:0},obliquity:1,loading:false,clouds:0,contours:null,relief:null,sources:['etopo']});
  for (const part of ['#window','#whole','#tile-credit']) assert.equal(await page.isVisible(part),false,part);
  assert.equal(await page.isVisible('#telescope-hint'),true);

  // Each five-second frame goes to Earth Twin.
  const before = await page.evaluate(() => window.twin.sets.length);
  await page.clock.runFor(5000);
  assert.ok(await page.evaluate(() => window.twin.sets.length) > before);
  await sent();

  // During the total eclipse of 2 August 2027 the page draws the Moon's shadow itself.
  await page.clock.pauseAt(new Date('2027-08-02T10:07:00Z'));
  await page.clock.runFor(1000);
  await page.locator('#disk[data-globe=own]').waitFor();
  assert.equal(await page.isVisible('#telescope'),false);
  assert.equal(await page.locator('#image').evaluate(node => getComputedStyle(node).visibility),'visible');
  assert.equal(await page.locator('#disk canvas.twin').evaluate(node => getComputedStyle(node).visibility),'hidden');
  assert.ok(await page.evaluate(() => window.twin.resets) > 1);
  await page.clock.pauseAt(new Date('2027-08-02T16:00:00Z'));
  await page.clock.runFor(1000);
  await page.locator('#disk[data-globe=twin]').waitFor();
  assert.deepEqual(errors,[]);
  await page.close();

  // A module with another interface is left alone.
  const other = await open(browser, 2, '2027-03-10T12:00:00Z');
  await other.page.locator('#disk[data-twin=unavailable][data-globe=own]').waitFor();
  assert.equal(await other.page.evaluate(() => window.twin),undefined);
  assert.equal(await other.page.isVisible('#telescope'),false);
  assert.deepEqual(other.errors,[]);
  await other.page.close();
}

(async () => {
  const engine = process.env.BROWSER || 'chromium';
  const browser = await playwright[engine].launch({
    executablePath:engine==='chromium' ? process.env.CHROMIUM_PATH : undefined
  });
  try {
    await check(browser);
    await checkTwin(browser);
    console.log('Live Earth checks passed in '+engine+'.');
  } finally {
    await browser.close();
  }
})();
