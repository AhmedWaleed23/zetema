// Run against `vite preview` after building. Supply a Playwright installation
// with PLAYWRIGHT_MODULE, or install playwright locally outside the repository.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:22646';
const output = process.env.TEST_OUTPUT_DIR || 'generated-artifacts/public-walkthrough';
const isClerk = url => /clerk|\/api\/__clerk/.test(url);
(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox'] });
  const results = [];
  try {
    for (const viewport of [{width:1440,height:900}, {width:390,height:844}, {width:320,height:740}]) {
      const context = await browser.newContext({ viewport, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
      const page = await context.newPage();
      let blocked = 0;
      const apiRequests = [];
      page.on('request', req => { if (new URL(req.url()).pathname.startsWith('/api/')) apiRequests.push(req.url()); });
      await context.route('**/*', route => {
        if (isClerk(route.request().url())) { blocked++; return route.abort('blockedbyclient'); }
        return route.continue();
      });
      await page.goto(base);
      await page.getByRole('heading', {name:'Ask for help without giving away the idea.'}).waitFor();
      await page.getByRole('heading', {name:'Greatest number in a list'}).waitFor({state:'visible'});
      assert.equal(await page.getByRole('link', {name:'Try the example'}).count(), 0);
      for (const [label, heading] of [ ['1. Ask about one line','Same line, narrow question'], ['2. Test your rule','Predict on a failing input'], ['3. New context','Same reasoning, different setting'] ]) {
        const button = page.getByRole('button', {name:label, exact:true});
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('[aria-pressed="true"]').count(), 1);
        await page.getByRole('heading', {name:heading}).waitFor();
        assert.equal(await page.getByText('Example tutor prompt', {exact:true}).count(), label.startsWith('2') ? 1 : 0);
        await page.screenshot({path:path.join(output, `${viewport.width}-stage-${label[0]}.png`), fullPage:true});
      }
      const first = page.getByRole('button', {name:'1. Ask about one line', exact:true});
      await first.focus(); await page.keyboard.press('Enter');
      assert.equal(await first.getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Tab'); await page.keyboard.press('Space');
      assert.equal(await page.getByRole('button', {name:'2. Test your rule',exact:true}).getAttribute('aria-pressed'), 'true');
      // Let Clerk's script retries fail without losing the selected stage.
      await page.waitForTimeout(10000);
      assert.equal(await page.getByRole('button', {name:'2. Test your rule',exact:true}).getAttribute('aria-pressed'), 'true');
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(width <= viewport.width, `horizontal overflow at ${viewport.width}`);
      assert.ok(blocked > 0, 'Clerk was explicitly blocked');
      assert.deepEqual(apiRequests, [], 'public walkthrough must not request authenticated data');
      await page.getByRole('link', {name:'Sign in',exact:true}).click();
      await page.getByRole('heading', {name:'Sign-in is unavailable'}).waitFor({timeout:20000});
      await page.screenshot({path:path.join(output, `${viewport.width}-sign-in-unavailable.png`),fullPage:true});
      const beforeRetry = blocked;
      await Promise.all([page.waitForEvent('load'), page.getByRole('button',{name:'Retry sign-in'}).click()]);
      await page.getByRole('heading', {name:'Sign-in is unavailable'}).waitFor({timeout:20000});
      assert.ok(blocked > beforeRetry, 'retry should attempt Clerk again');
      await page.getByRole('link',{name:'Back to the example'}).click();
      await page.getByRole('heading',{name:'Greatest number in a list'}).waitFor();
      await page.getByRole('link',{name:'Join',exact:true}).click();
      await page.getByRole('heading',{name:'Sign-in is unavailable'}).waitFor({timeout:20000});
      // Direct protected URLs must never mount private pages or fetch their data.
      for (const route of ['/explore','/contributions','/submit','/leaderboard','/problems/test-private']) {
        await page.goto(base + route);
        await page.waitForTimeout(250);
        assert.equal(await page.locator('main').count(), 0);
      }
      assert.deepEqual(apiRequests, []);
      results.push({ viewport, result:'PASS', blockedRequests:blocked, checks:['all stages','keyboard','no overflow','stage survives Clerk failure','sign-in/join fallback','retry reloads Clerk','protected routes fail closed','no authenticated API requests'] });
      await context.close();
    }
    console.log(JSON.stringify(results,null,2));
    fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
