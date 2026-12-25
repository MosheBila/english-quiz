// Browser tests. Run: node --test   (skipped where Playwright is not installed)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); } catch {}

const ROOT = path.join(__dirname, '..');

// Fill the code and log in. Registered last, so these routes win over the others.
async function login(page) {
  await page.route('**/api/login', r => r.fulfill({ contentType: 'application/json',
    body: JSON.stringify({ token: 'test-token', username: 'Dan' }) }));
  await page.route('**/api/content', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
  await page.fill('#pinInput', '1234');
  await page.locator('#nameInput').dispatchEvent('input');
  await page.click('#nameContinueBtn');
  await page.waitForSelector('#s-welcome.active');
}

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
  await login(page);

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

test('the sentence game', { skip: !chromium && 'Playwright is not installed' }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const saved = [];
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/results') {
      saved.push(route.request().postDataJSON());
      return route.fulfill({ body: '{"ok":true}', contentType: 'application/json' });
    }
    return route.fulfill({ path: path.join(ROOT, pathname === '/' ? 'index.html' : pathname) });
  });
  await page.clock.install();   // control the auto-advance timers

  await page.goto('http://app.test/');
  await page.locator('#nameInput').pressSequentially('Dan');
  await login(page);
  await page.click('#cardSentences');
  assert.ok(await page.isDisabled('#sgStart'));
  await page.click('.sg-num >> nth=0');
  await page.click('#sgStart');

  const progress = () => page.textContent('#sgProgress');
  const score = async () => Number(await page.textContent('#sgScore'));
  // Click the tiles in the right order, or in reverse
  const answer = (right = true) => page.evaluate(right => {
    const words = sgWords(sg.list[sg.idx].en);
    if (!right) words.reverse();
    for (const word of words) {
      [...document.querySelectorAll('#sgBank .tile:not(.used)')].find(b => b.textContent === word).click();
    }
  }, right);
  const clearAnswer = async () => {
    while (await page.locator('#sgAnswer .tile').count()) await page.locator('#sgAnswer .tile').first().click();
  };

  // Right on the first try: 3 points, next sentence after 1 second
  await answer();
  assert.strictEqual(await score(), 3);
  await page.clock.runFor(900);
  assert.strictEqual(await progress(), '1 / 5');
  await page.clock.runFor(200);
  assert.strictEqual(await progress(), '2 / 5');

  // Wrong then right: 1 point, no advance after the first mistake
  await answer(false);
  await page.clock.runFor(3000);
  assert.strictEqual(await progress(), '2 / 5');
  await clearAnswer();
  await answer();
  assert.strictEqual(await score(), 4);
  await page.clock.runFor(1100);

  // Two mistakes: the right sentence is shown, next after 2 seconds
  await answer(false);
  await clearAnswer();
  await answer(false);
  assert.strictEqual(await score(), 4);
  assert.ok(await page.evaluate(() => sgIsCorrect(
    [...document.querySelectorAll('#sgAnswer .tile')].map(b => b.textContent))));
  await page.clock.runFor(1900);
  assert.strictEqual(await progress(), '3 / 5');
  await page.clock.runFor(200);
  assert.strictEqual(await progress(), '4 / 5');

  // The skip button does not skip twice
  await answer();
  await page.click('#sgNext button');
  await page.clock.runFor(3000);
  assert.strictEqual(await progress(), '5 / 5');

  await answer();
  await page.clock.runFor(1100);
  assert.strictEqual(await page.evaluate(() => document.querySelector('.screen.active').id), 's-sentence-results');
  assert.strictEqual(await page.textContent('#sgPoints'), '10 נקודות מתוך 15 אפשריים');

  // The result is saved once
  await page.waitForFunction(() => document.getElementById('sgSaving').textContent.startsWith('✅'));
  assert.deepStrictEqual(saved, [{
    username: 'Dan', score: 10, maxScore: 15, percentage: 67, wordCount: 5, game: 'sentences', level: 1,
  }]);

  // Leaving in the middle cancels the pending advance
  await page.click('#s-sentence-results .btn');
  await page.click('.sg-num >> nth=1');
  await page.click('#sgStart');
  await answer();
  await page.click('#s-sentence .back-btn');
  await page.clock.runFor(3000);
  assert.strictEqual(await page.evaluate(() => document.querySelector('.screen.active').id), 's-welcome');

  assert.deepStrictEqual(errors, []);
});

// A page on the first sentence, with a fake speech engine that records what it was asked
async function sentencePage(t, speech) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(speech => {
    if (!speech) { delete window.speechSynthesis; delete Window.prototype.speechSynthesis; return; }
    window.said = [];
    window.cancels = 0;
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [], speak: u => said.push(u), cancel: () => cancels++,
    } });
  }, speech);
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({ path: path.join(ROOT, pathname === '/' ? 'index.html' : pathname) });
  });
  await page.clock.install();
  await page.goto('http://app.test/');
  await page.locator('#nameInput').pressSequentially('Dan');
  await login(page);
  await page.click('#cardSentences');
  await page.click('.sg-num >> nth=0');
  await page.click('#sgStart');
  return { page, errors };
}

const failTwice = page => page.evaluate(() => {
  for (let n = 0; n < 2; n++) {
    while (document.querySelector('#sgAnswer .tile')) document.querySelector('#sgAnswer .tile').click();
    for (const word of sgWords(sg.list[sg.idx].en).reverse()) {
      [...document.querySelectorAll('#sgBank .tile:not(.used)')].find(b => b.textContent === word).click();
    }
  }
});

test('listening to the sentence', { skip: !chromium && 'Playwright is not installed' }, async t => {
  const { page, errors } = await sentencePage(t, true);
  await page.click('#sgPlay');
  await page.click('#sgSlow');
  const said = await page.evaluate(() => said.map(u => [u.text === sg.list[sg.idx].en, u.lang, u.rate]));
  assert.deepStrictEqual(said, [[true, 'en-US', 0.9], [true, 'en-US', 0.5]]);

  // After two mistakes the sentence is read, and the advance waits for the reading to end
  await failTwice(page);
  assert.strictEqual(await page.evaluate(() => said.length), 3);
  await page.clock.runFor(2500);
  assert.strictEqual(await page.textContent('#sgProgress'), '1 / 5');
  await page.evaluate(() => said[2].onend());
  assert.strictEqual(await page.textContent('#sgProgress'), '2 / 5');

  // A browser that never reports the end still moves on
  await failTwice(page);
  await page.clock.runFor(6100);
  assert.strictEqual(await page.textContent('#sgProgress'), '3 / 5');

  // Leaving stops the reading
  await page.click('#sgPlay');
  const before = await page.evaluate(() => cancels);
  await page.click('#s-sentence .back-btn');
  assert.ok(await page.evaluate(() => cancels) > before);
  assert.deepStrictEqual(errors, []);
});

test('a browser without speech', { skip: !chromium && 'Playwright is not installed' }, async t => {
  const { page, errors } = await sentencePage(t, false);
  assert.ok(await page.isHidden('#sgAudio'));
  assert.ok(await page.isVisible('#sgNoAudio'));
  await failTwice(page);
  await page.clock.runFor(2100);
  assert.strictEqual(await page.textContent('#sgProgress'), '2 / 5');
  assert.deepStrictEqual(errors, []);
});

// The word quiz with a fake speech engine and one difficult word
async function quizPage(t, direction, speech = true) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } });
  const errors = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(speech => {
    if (!speech) { delete window.speechSynthesis; delete Window.prototype.speechSynthesis; return; }
    window.said = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [], speak: u => said.push(u), cancel: () => {},
    } });
  }, speech);
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (!pathname.startsWith('/api/')) {
      return route.fulfill({ path: path.join(ROOT, pathname === '/' ? 'index.html' : pathname) });
    }
    if (route.request().method() === 'POST') posts.push({ pathname, body: route.request().postDataJSON() });
    const difficult = pathname === '/api/difficult' && route.request().method() === 'GET';
    return route.fulfill({ contentType: 'application/json',
      body: JSON.stringify(difficult ? [{ hebrew: 'חתול', english: 'cat', success_streak: 1 }] : []) });
  });
  await page.clock.install();
  await page.goto('http://app.test/');
  await page.locator('#nameInput').pressSequentially('Dan');
  await login(page);
  await page.click('#cardWords');
  await page.click(`.dir-btn[data-dir="${direction}"]`);
  await page.click('.num-btn >> nth=0');
  await page.click('#btnStart');
  await page.waitForSelector('#s-quiz.active');
  return { page, errors, posts };
}

const rightAnswer = page => page.evaluate(() =>
  [...document.querySelectorAll('.opt')].find(b => b.dataset.e === quiz[idx].e).click());

const playQuiz = async page => {
  for (let i = 0; i < 5; i++) { await rightAnswer(page); await page.clock.runFor(1100); }
  await page.waitForSelector('#s-results.active');
};

test('Hebrew to English: every answer can be heard', { skip: !chromium && 'Playwright is not installed' }, async t => {
  const { page, errors, posts } = await quizPage(t, 'he-en');
  assert.ok(await page.isHidden('#sayWord'));
  assert.strictEqual(await page.locator('.choice .say-btn').count(), 4);

  // Listening reads that answer and does not choose it
  const second = await page.textContent('.opt >> nth=1');
  await page.click('.choice .say-btn >> nth=1');
  assert.strictEqual(await page.evaluate(() => said.at(-1).text), second);
  assert.strictEqual(await page.locator('.opt.correct, .opt.wrong').count(), 0);

  // The advance waits for a reading to end
  await rightAnswer(page);
  await page.clock.runFor(1500);
  assert.strictEqual(await page.textContent('#progText'), '1 / 5');
  await page.evaluate(() => said.at(-1).onend());
  assert.strictEqual(await page.textContent('#progText'), '2 / 5');

  for (let i = 1; i < 5; i++) { await rightAnswer(page); await page.clock.runFor(1100); }
  await page.waitForSelector('#s-results.active');
  const difficult = posts.find(p => p.pathname === '/api/difficult').body;
  assert.deepStrictEqual(difficult.succeeded.map(w => w.english), ['cat']);
  assert.deepStrictEqual(errors, []);
});

test('English to Hebrew', { skip: !chromium && 'Playwright is not installed' }, async t => {
  const { page, errors, posts } = await quizPage(t, 'en-he');
  const shown = await page.evaluate(() => ({
    question: document.getElementById('wordDisplay').textContent, english: quiz[idx].e,
    options: [...document.querySelectorAll('.opt')].map(b => b.textContent),
  }));
  assert.strictEqual(shown.question, shown.english);
  assert.strictEqual(new Set(shown.options).size, 4);
  assert.ok(shown.options.every(o => /[\u0590-\u05FF]/.test(o)));
  assert.strictEqual(await page.locator('.choice .say-btn').count(), 0);

  await page.click('#sayWord');
  assert.strictEqual(await page.evaluate(() => said.at(-1).text), shown.english);
  await page.evaluate(() => said.at(-1).onend());

  await playQuiz(page);
  const difficult = posts.find(p => p.pathname === '/api/difficult').body;
  assert.deepStrictEqual(difficult.succeeded, []);   // does not retire difficult words
  assert.strictEqual(posts.find(p => p.pathname === '/api/results').body.score, 15);

  // "Play again" keeps the direction
  await page.click('#s-results .btn');
  assert.strictEqual(await page.getAttribute('.dir-btn.sel', 'data-dir'), 'en-he');
  assert.deepStrictEqual(errors, []);
});

test('the quiz in a browser without speech', { skip: !chromium && 'Playwright is not installed' }, async t => {
  const { page, errors } = await quizPage(t, 'he-en', false);
  assert.strictEqual(await page.locator('#s-quiz .say-btn:visible').count(), 0);
  await playQuiz(page);
  assert.deepStrictEqual(errors, []);
});
