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
  assert.equal(await page.locator('input, button, #clouds').count(),0);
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

(async () => {
  const engine = process.env.BROWSER || 'chromium';
  const browser = await playwright[engine].launch({
    executablePath:engine==='chromium' ? process.env.CHROMIUM_PATH : undefined
  });
  try {
    await check(browser);
    console.log('Live Earth checks passed in '+engine+'.');
  } finally {
    await browser.close();
  }
})();
