// Run: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { SENTENCES, HELPER_WORDS, sentenceLevel } = require('../sentences.js');
const vocabulary = require('../words.js').WORDS;

// The vocabulary is the WORDS list of the quiz
const html = fs.readFileSync(path.join(__dirname, '..', 'words.js'), 'utf8');
const WORDS = [...html.matchAll(/\{h:'[^']*',\s*e:'([^']*)',\s*l:\d\}/g)].map(m => m[1].toLowerCase());
const vocab = new Set(WORDS.flatMap(w => w.split(' ')));
const helpers = new Set(HELPER_WORDS);
const tokens = s => s.toLowerCase().replace(/[.,?!]/g, '').split(/\s+/);
const known = t => [t, t.replace(/s$/, ''), t.replace(/es$/, ''), t.replace(/ies$/, 'y')]
  .some(f => vocab.has(f)) || helpers.has(t);

test('the vocabulary was found', () => assert.ok(WORDS.length > 50));

test('only taught words and helper words', () => {
  const bad = SENTENCES.flatMap(s => tokens(s.en).filter(t => !known(t)).map(t => `${t}: ${s.en}`));
  assert.deepStrictEqual(bad, []);
});

test('3 to 7 words each', () => {
  const bad = SENTENCES.filter(s => tokens(s.en).length < 3 || tokens(s.en).length > 7);
  assert.deepStrictEqual(bad, []);
});

test('no duplicates and every sentence is translated', () => {
  assert.strictEqual(new Set(SENTENCES.map(s => s.en)).size, SENTENCES.length);
  assert.ok(SENTENCES.every(s => /[\u0590-\u05FF]/.test(s.he)));
});

test('no sentence repeats so few words that it cannot be shuffled', () => {
  assert.ok(SENTENCES.every(s => new Set(tokens(s.en)).size > 1));
});

test('quiz words are unique in both languages', () => {
  const hebrew = [...html.matchAll(/\{h:'([^']*)',\s*e:'[^']*',\s*l:\d\}/g)].map(m => m[1]);
  assert.strictEqual(new Set(hebrew).size, hebrew.length);
  assert.strictEqual(new Set(WORDS).size, WORDS.length);
});

test('every level has enough to play, and level 1 a full game', () => {
  for (const level of [1, 2, 3]) {
    assert.ok(vocabulary.filter(w => w.l === level).length >= 10, `words ${level}`);
    assert.ok(SENTENCES.filter(s => sentenceLevel(s.en, vocabulary) === level).length >= 5, `sentences ${level}`);
  }
  assert.ok(SENTENCES.filter(s => sentenceLevel(s.en, vocabulary) === 1).length >= 10);
});

test('a sentence takes the level of its hardest word', () => {
  assert.strictEqual(sentenceLevel('The cat is on the chair.', vocabulary), 1);
  assert.strictEqual(sentenceLevel('My sister is very nice.', vocabulary), 2);
  assert.strictEqual(sentenceLevel('This is my phone number.', vocabulary), 3);
});
