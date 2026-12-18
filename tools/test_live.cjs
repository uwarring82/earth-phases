// Offline smoke test. Run with Node and Playwright's Chromium: node tools/test_live.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

async function check(browser) {
  const page = await browser.newPage({timezoneId:'America/Los_Angeles', viewport:{width:390,height:844}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1808;
    return canvas.toDataURL('image/jpeg').split(',')[1];
  });
  const file = '20263652350_GOES19-ABI-FD-GEOCOLOR-1808x1808.jpg';
  const cdn = 'https://cdn.star.nesdis.noaa.gov/';
  const east = cdn+'GOES19/ABI/FD/GEOCOLOR/';
  const west = cdn+'GOES18/ABI/FD/GEOCOLOR/';
  let requests = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin==='https://earth.test')
      return route.fulfill({path:path.join(__dirname,'../docs',url.pathname)});
    requests++;
    if (url.href===east)
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'}, body:'<a href="'+file+'">scan</a>'});
    if (url.href===east+file || url.href===west+'1808x1808.jpg')
      return route.fulfill({contentType:'image/jpeg',body:Buffer.from(jpeg,'base64')});
    return route.abort(); // GOES-West has no catalog, only the undated alias.
  });

  await page.clock.install({time:new Date('2026-12-31T23:59:50Z')});
  await page.clock.pauseAt(new Date('2026-12-31T23:59:59Z'));
  await page.goto('https://earth.test/live.html');
  await page.locator('#raw[href$="'+file+'"]').waitFor();
  const scan = '2026-12-31T23:50:00Z';
  const now = page.locator('time#now');
  assert.match(await now.innerText(), /23:59:59 UTC/);
  await page.clock.runFor(2000);
  assert.match(await now.innerText(), /00:00:01 UTC/);
  assert.equal(Date.parse(await now.getAttribute('datetime')), Date.parse('2027-01-01T00:00:01Z'));
  assert.equal(await page.getAttribute('#scan','datetime'), scan);
  assert.match(await page.innerText('#scan'), /23:50 UTC/);
  assert.equal(new URL(await page.getAttribute('#compare','href')).searchParams.get('time'), scan);

  async function checkStyle(name) {
    assert.equal(await page.getAttribute('html','data-style'),name);
    assert.equal(await page.getAttribute('button[data-style][aria-pressed=true]','data-style'),name);
    const filter = await page.locator('#image').evaluate(img => getComputedStyle(img).filter);
    assert.equal(filter==='none', name==='original');
    assert.equal(await page.getAttribute('#raw','href'),east+file);
  }
  const count = requests;
  await checkStyle('gold');
  await page.click('button[data-style=original]');
  await checkStyle('original');
  await page.click('button[data-style=gold]');
  await checkStyle('gold');
  assert.equal(requests,count,'Changing the finish should not re-fetch the scan');

  await page.click('[data-goes="18"]');
  await page.locator('#raw[href="'+west+'1808x1808.jpg"]').waitFor();
  assert.equal(await page.getAttribute('#scan','datetime'),null);
  assert.equal(await page.textContent('#scan'),'');
  assert.equal(await page.isVisible('#compare'),false);
  assert.equal(await page.getAttribute('#compare','href'),null);
  assert.match(await now.innerText(), /00:00:01/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  assert.deepEqual(errors,[]);
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    await check(browser);
    console.log('Live Earth checks passed.');
  } finally {
    await browser.close();
  }
})();
