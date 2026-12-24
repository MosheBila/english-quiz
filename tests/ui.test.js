// Browser tests. Run: node --test   (skipped where Playwright is not installed)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); } catch {}

const ROOT = path.join(__dirname, '..');

test('screens and navigation', { skip: !chromium && 'Playwright is not installed' }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // Serve the page from disk and fake the API
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith('/api/')) return route.fulfill({ body: '[]', contentType: 'application/json' });
    return route.fulfill({ path: path.join(ROOT, pathname === '/' ? 'index.html' : pathname) });
  });
  const active = () => page.evaluate(() => document.querySelector('.screen.active').id);
  const click = async (selector, screen) => {
    await page.click(`.screen.active ${selector}`);
    assert.strictEqual(await active(), screen, `after clicking ${selector}`);
  };

  await page.goto('http://app.test/');
  await page.fill('#nameInput', '');
  await page.type('#nameInput', 'Dan');
  await click('#nameContinueBtn', 's-welcome');

  await click('.lb-btn', 's-leaderboard');
  await click('.btn', 's-welcome');
  await click('#cardSentences', 's-sentence-setup');
  await click('.back-btn', 's-welcome');
  await click('#cardWords', 's-setup');
  await click('.num-btn >> nth=0', 's-setup');
  await click('.back-btn', 's-welcome');

  // A new visit to the setup screen starts with nothing selected
  await click('#cardWords', 's-setup');
  assert.ok(await page.isDisabled('#btnStart'));

  // A whole quiz, to make sure the existing game still works
  await click('.num-btn >> nth=0', 's-setup');
  await page.click('#btnStart');
  await page.waitForSelector('#s-quiz.active');   // waits for the difficult words
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => [...document.querySelectorAll('.opt')].find(o => o.textContent === quiz[idx].e).click());
    await page.click('#nextWrap button');
  }
  assert.strictEqual(await active(), 's-results');
  await click('.btn', 's-setup');          // play again
  await click('.back-btn', 's-welcome');

  // "Switch game" on the results screen
  await page.evaluate(() => show('s-results'));
  await click('.back-btn', 's-welcome');

  assert.deepStrictEqual(errors, []);
});
