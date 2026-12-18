// Offline browser regression. With Playwright installed, run node tools/test_live.cjs.
// BROWSER=chromium (default), firefox or webkit. CHROMIUM_PATH overrides bundled Chromium.
const assert = require('node:assert/strict');
const path = require('node:path');
const playwright = require('playwright');

async function check(browser) {
  const {earthAt} = await import('../docs/live-geometry.mjs');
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
  let fail = false, catalogues = 0, textures = 0;
  const maps = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol==='blob:') return route.continue(); // WebKit exposes local image decoding.
    if (url.pathname.startsWith('/assets/live/')) textures++;
    if (url.origin==='https://earth.test')
      return route.fulfill({path:path.join(__dirname,'../docs',url.pathname)});
    if (url.origin!=='https://view.eumetsat.int') return route.abort();
    if (url.searchParams.get('request')==='GetCapabilities') {
      catalogues++;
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
  await page.locator('#source[href]').waitFor({state:'attached'});
  await page.locator('#placeholder').waitFor({state:'hidden'});

  // The live controls stay visible. Reading links are opt-in, also on mobile.
  const reading = page.locator('details#live-reading');
  const summary = reading.locator('summary');
  const readingLinks = reading.locator('#source, #compare, [href="history.html"], [href="sources.html"]');
  assert.equal(await readingLinks.count(),4);
  assert.equal(await reading.evaluate(node => node.open),false);
  assert.equal(await reading.getByRole('link').count(),0);
  assert.equal(await page.isVisible('#clouds'),true);
  assert.equal(await page.isVisible('#scan'),true);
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
  assert.equal(await page.isChecked('#clouds'),true);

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
    return time.getTime();
  };
  assert.equal(await frame(),Date.parse(start));

  // Check that controls change the drawn disk as well as button state.
  const disk = () => page.locator('canvas#image').evaluate(image => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 16;
    const ctx = tile.getContext('2d');
    ctx.drawImage(image,0,0,16,16);
    return tile.toDataURL();
  });
  const finishes = {
    marine:'I — Gold on marine',
    silver:'II — Silver on marine',
    gold:'III — Gold on graphite'
  };
  const buttons = page.locator('button[data-style]');
  assert.deepEqual(await buttons.evaluateAll(nodes => nodes.map(b => b.dataset.style)),Object.keys(finishes));
  assert.equal(await page.getByRole('button',{name:/natural colou?r/i}).count(),0);
  const selected = page.locator('button[data-style][aria-pressed=true]');
  assert.equal(await selected.getAttribute('data-style'),'gold');
  const gold = await disk();
  const samples = new Set();
  for (const [style,label] of Object.entries(finishes)) {
    await page.click('button[data-style='+style+']');
    assert.equal(await selected.getAttribute('data-style'),style);
    assert.equal(await page.getAttribute('html','data-style'),style);
    assert.equal(await page.textContent('#edition'),label);
    assert.equal(await frame(),Date.parse(start));
    assert.equal(Date.parse(await page.getAttribute('#scan','datetime')),Date.parse(stamp));
    samples.add(await disk());
  }
  assert.equal(samples.size,3,'Each finish should render a distinct globe');
  assert.equal(await disk(),gold);
  assert.equal(textures,2);
  assert.equal(catalogues,1);
  assert.equal(maps.length,1);
  await page.uncheck('#clouds');
  assert.equal(await page.isVisible('#scan'),false);
  assert.equal(await page.isVisible('#source'),false);
  assert.notEqual(await disk(),gold);
  await page.check('#clouds');
  await page.locator('#source[href]').waitFor();
  assert.equal(await disk(),gold);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);

  await page.clock.runFor(2000);
  assert.match(await page.innerText('#now'),/00:00:01 UTC/);
  assert.equal(Date.parse(await page.getAttribute('#now','datetime')),Date.parse('2027-01-01T00:00:01Z'));
  assert.equal(Date.parse(await page.getAttribute('#scan','datetime')),Date.parse(stamp));
  assert.equal(await frame(),Date.parse(start),'The 1 Hz clock should not retimestamp a 5 s frame');
  // Switching finishes between ticks must repaint the same frame, even across midnight.
  await page.click('button[data-style=silver]');
  assert.equal(await frame(),Date.parse(start));
  await page.click('button[data-style=gold]');
  assert.equal(await disk(),gold);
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
