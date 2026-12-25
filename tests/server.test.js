// End-to-end tests against a real, throwaway Postgres:
//   DATABASE_URL_TEST=postgres://postgres@127.0.0.1:5432/test node --test
// The database is wiped. Never point this at the real one.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

const url = process.env.DATABASE_URL_TEST;
let chromium;
try { ({ chromium } = require('playwright')); } catch {}
const ROOT = path.join(__dirname, '..');
const local = url && /@(localhost|127\.0\.0\.1)[:/]/.test(url);

// Serves the pages and runs the API functions the way Vercel does
function serve() {
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname.startsWith('/api/')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      req.body = body ? JSON.parse(body) : undefined;
      res.status = code => { res.statusCode = code; return res; };
      res.json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
      return require(path.join(ROOT, pathname))(req, res);
    }
    const file = path.join(ROOT, pathname === '/' ? 'index.html' : pathname === '/admin' ? 'admin.html' : pathname);
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8');
    fs.createReadStream(file).on('error', () => { res.statusCode = 404; res.end(); }).pipe(res);
  });
}

test('admin, login and play', { skip: (!local && 'no local DATABASE_URL_TEST') || (!chromium && 'no Playwright') }, async t => {
  process.env.DATABASE_URL = url;
  process.env.ADMIN_PASSWORD = 'test-password';
  const sql = require('../api/_db');
  await sql`DROP TABLE IF EXISTS users, words, sentences, attempts, results, difficult_words`;
  // A words table from before levels, to check that it is upgraded
  await sql`CREATE TABLE words (id SERIAL PRIMARY KEY, he VARCHAR(100) NOT NULL,
    en VARCHAR(100) NOT NULL, hidden BOOLEAN NOT NULL DEFAULT FALSE)`;
  const { WORDS } = require('../words.js');
  for (const w of WORDS) await sql`INSERT INTO words (he, en) VALUES (${w.h}, ${w.e})`;
  const server = serve();
  await new Promise(ok => server.listen(0, ok));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); server.close(); await sql.end(); });

  const call = async (route, body, headers = {}) => {
    const res = await fetch(base + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const admin = (body, password = 'test-password') => call('/api/admin', body, { 'x-admin-password': password });

  // Nothing without the password or a session
  assert.strictEqual((await admin({ action: 'list' }, 'wrong')).status, 401);
  for (const route of ['/api/results', '/api/difficult', '/api/content']) {
    assert.strictEqual((await call(route)).status, 401, route);
    assert.strictEqual((await call(route, undefined, { authorization: 'Bearer a.b' })).status, 401, route);
  }

  // The built-in content is copied to the database
  const first = (await admin({ action: 'list' })).body;
  assert.ok(first.words.length > 50 && first.sentences.length > 30);
  assert.deepStrictEqual(['cat', 'sister', 'homework'].map(e => first.words.find(w => w.en === e).level), [1, 2, 3]);

  // The admin page: add a user, a word and a sentence with hostile text refused
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/admin');
  await page.fill('#password', 'test-password');
  await page.click('#loginBox button');
  await page.fill('#username', 'noa');
  await page.fill('#pin', '4321');
  await page.click('#userForm button[type=submit]');
  await page.waitForSelector('#list .row >> text=Noa');

  await page.click('[data-tab=words].tabs button, .tabs [data-tab=words]');
  await page.fill('#wordHe', '<img src=x onerror=alert(1)> שלום');
  await page.fill('#wordEn', 'hello');
  await page.click('#wordForm button[type=submit]');
  await page.waitForSelector('#list .row >> text=hello');
  assert.strictEqual(await page.locator('#list img').count(), 0);

  await page.click('.tabs [data-tab=sentences]');
  await page.fill('#sentenceEn', 'Hello my happy zebra.');
  assert.match(await page.textContent('#warning'), /zebra/);
  await page.fill('#sentenceHe', 'שלום זברה שמחה שלי');
  await page.click('#sentenceForm button[type=submit]');
  await page.waitForSelector('#list .row >> text=zebra');

  // Server-side validation
  assert.strictEqual((await admin({ action: 'addUser', username: 'NOA', pin: '1111' })).status, 409);
  assert.strictEqual((await admin({ action: 'addUser', username: 'Dan', pin: '12' })).status, 400);
  assert.strictEqual((await admin({ action: 'saveWord', he: '', en: 'x' })).status, 400);
  assert.strictEqual((await admin({ action: 'saveWord', he: 'שלום אחר', en: 'HELLO' })).status, 409);
  assert.strictEqual((await admin({ action: 'saveSentence', en: 'I see you', he: 'x' })).status, 400);
  assert.strictEqual((await admin({ action: 'saveSentence', en: 'I see you.', he: 'אני רואה', alt: ['You see me'] })).status, 400);
  assert.strictEqual((await admin({ action: 'constructor' })).status, 400);

  // A player logs in, sees the new content, plays and is saved under their name
  const game = await browser.newPage();
  game.on('pageerror', e => errors.push(e.message));
  await game.goto(base);
  await game.locator('#nameInput').pressSequentially('noa');
  await game.fill('#pinInput', '0000');
  await game.click('#nameContinueBtn');
  await game.waitForSelector('#loginError:has-text("Wrong")');
  await game.fill('#pinInput', '4321');
  await game.click('#nameContinueBtn');
  await game.waitForSelector('#s-welcome.active');
  assert.ok(await game.evaluate(() => WORDS.some(w => w.e === 'hello') && SENTENCES.some(s => s.en.includes('zebra'))));

  await game.click('#cardWords');
  await game.click('.num-btn >> nth=0');
  await game.click('#btnStart');
  await game.waitForSelector('#s-quiz.active');
  for (let i = 0; i < 5; i++) {
    await game.evaluate(() => [...document.querySelectorAll('.opt')].find(b => b.dataset.e === quiz[idx].e).click());
    await game.click('#nextWrap button');
  }
  await game.waitForSelector('#historyPanel .hist-row');
  const board = (await call('/api/leaderboard')).body;
  assert.deepStrictEqual(board.map(r => [r.username, r.games]), [['Noa', 1]]);
  assert.deepStrictEqual(errors, []);

  // Resetting the code or disabling the user ends the session
  const login = pin => call('/api/login', { username: 'Noa', pin });
  const auth = { authorization: `Bearer ${(await login('4321')).body.token}` };
  const { id } = (await admin({ action: 'list' })).body.users[0];
  assert.strictEqual((await call('/api/results', undefined, auth)).status, 200);
  await admin({ action: 'resetPin', id, pin: '9999' });
  assert.strictEqual((await call('/api/results', undefined, auth)).status, 401);
  await admin({ action: 'setActive', id, active: false });
  assert.strictEqual((await login('9999')).status, 401);
  await admin({ action: 'setActive', id, active: true });

  // Three good games at a level move the player up, separately for each game
  const session = { authorization: `Bearer ${(await login('9999')).body.token}` };
  const play = async (percentage, level, game = 'words') => (await call('/api/results',
    { score: 1, maxScore: 1, percentage, wordCount: 5, game, level }, session)).body;
  await admin({ action: 'setLevel', id, wordLevel: 1, sentenceLevel: 1 });
  await sql`DELETE FROM results`;
  assert.strictEqual((await play(100, 1)).promoted, false);
  assert.strictEqual((await play(79, 1)).promoted, false);
  assert.strictEqual((await play(80, 1)).promoted, false);
  assert.strictEqual((await play(100, 1, 'sentences')).promoted, false);
  assert.deepStrictEqual(await play(90, 1), { ok: true, level: 2, promoted: true });
  assert.strictEqual((await play(100, 1)).level, 2);   // an old level no longer counts
  const mine = (await call('/api/content', undefined, session)).body;
  assert.deepStrictEqual(mine.levels, { words: 2, sentences: 1 });
  assert.ok(mine.words.every(w => w.l) && mine.sentences.every(s => s.l));

  // Never past the last level with words; the admin's choice restarts the count
  await admin({ action: 'setLevel', id, wordLevel: 3, sentenceLevel: 1 });
  for (let i = 0; i < 3; i++) assert.strictEqual((await play(100, 3)).level, 3);
  assert.strictEqual((await admin({ action: 'setLevel', id, wordLevel: 9, sentenceLevel: 1 })).status, 400);
  const top = (await call('/api/leaderboard')).body[0];
  assert.deepStrictEqual([top.word_level, top.sentence_level], [3, 1]);

  // Levels in the admin page
  await page.reload();
  await page.fill('#password', 'test-password');
  await page.click('#loginBox button');
  await page.locator('#list .row select').first().selectOption('2');
  await page.waitForSelector('#message.good');
  assert.strictEqual((await admin({ action: 'list' })).body.users[0].word_level, 2);
  await page.click('.tabs [data-tab=words]');
  await page.selectOption('#levelFilter', '3');
  assert.strictEqual(await page.locator('#list .row').count(), 17);
  assert.deepStrictEqual(errors, []);

  // Guessing is limited, even in parallel; a new code from the admin unlocks
  const guesses = await Promise.all(Array.from({ length: 12 }, () => login('1111')));
  assert.ok(guesses.filter(g => g.status === 401).length <= 5);
  assert.strictEqual((await login('9999')).status, 429);
  await admin({ action: 'resetPin', id, pin: '2222' });
  assert.strictEqual((await login('2222')).status, 200);
});
