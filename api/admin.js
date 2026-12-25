const lib = require('./_lib');
const { sql, HttpError } = lib;
const { sentenceLevel } = require('../sentences.js');

async function requireAdmin(req) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 6) {
    throw new HttpError(503, 'ADMIN_PASSWORD (6 characters or more) is not set on the server');
  }
  const key = `admin:${lib.address(req)}`;
  await lib.limitAttempts(key, 10);
  if (!lib.same(req.headers['x-admin-password'] || '', password)) throw new HttpError(401, 'Wrong password');
  await lib.clearAttempts(key);
}

const clean = v => String(v ?? '').trim().replace(/\s+/g, ' ');
const need = (ok, message) => { if (!ok) throw new HttpError(400, message); };
const HEBREW = /[\u0590-\u05FF]/;
const ENGLISH_WORD = /^[A-Za-z][A-Za-z' -]{0,39}$/;
const ENGLISH_SENTENCE = /^[A-Za-z][A-Za-z' .,?!]{2,199}$/;

// The same words, in any order: what an alternative answer must be
const bag = s => s.toLowerCase().replace(/[.,?!]/g, '').split(' ').filter(Boolean).sort().join(' ');

function cleanLevel(v) {
  const level = Number(v);
  need(Number.isInteger(level) && level >= 1 && level <= lib.MAX_LEVEL, `The level must be 1-${lib.MAX_LEVEL}`);
  return level;
}

function cleanPin(v) {
  const pin = String(v ?? '');
  need(/^\d{4}$/.test(pin), 'The code must be 4 digits');
  return pin;
}

async function unique(query) {
  try { return await query; }
  catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'It already exists');
    throw err;
  }
}

const actions = {
  async list() {
    const words = await sql`SELECT id, he, en, hidden, level FROM words ORDER BY id DESC`;
    const taught = words.filter(w => !w.hidden).map(w => ({ e: w.en, l: w.level }));
    const sentences = await sql`SELECT id, en, he, alt, hidden, level FROM sentences ORDER BY id DESC`;
    return {
      maxLevel: lib.MAX_LEVEL,
      users: await sql`SELECT id, username, active, word_level, sentence_level
        FROM users ORDER BY LOWER(username)`,
      words,
      // level is the one chosen here (or null), l is the one in effect
      sentences: sentences.map(s => ({ ...s, l: s.level || sentenceLevel(s.en, taught) })),
    };
  },

  // Changing a level restarts the count towards the next one
  async setLevel(body) {
    const words = cleanLevel(body.wordLevel), sentences = cleanLevel(body.sentenceLevel);
    const [{ last }] = await sql`SELECT COALESCE(MAX(id), 0)::INT AS last FROM results`;
    await sql`UPDATE users SET
      word_since = CASE WHEN word_level = ${words} THEN word_since ELSE ${last} END,
      sentence_since = CASE WHEN sentence_level = ${sentences} THEN sentence_since ELSE ${last} END,
      word_level = ${words}, sentence_level = ${sentences}
      WHERE id = ${Number(body.id) || 0}`;
  },

  async addUser(body) {
    let name = clean(body.username);
    need(/^[A-Za-z][A-Za-z ]{0,18}[A-Za-z]$/.test(name), 'The name must be 2-20 English letters');
    name = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
    const pin = cleanPin(body.pin);
    await unique(sql`INSERT INTO users (username, pin_hash) VALUES (${name}, ${lib.hashPin(pin)})`);
  },

  async resetPin(body) {
    const [user] = await sql`
      UPDATE users SET pin_hash = ${lib.hashPin(cleanPin(body.pin))}
      WHERE id = ${Number(body.id) || 0} RETURNING username`;
    need(user, 'No such user');
    await lib.clearAttempts(`user:${user.username.toLowerCase()}`);
  },

  async setActive(body) {
    await sql`UPDATE users SET active = ${!!body.active} WHERE id = ${Number(body.id) || 0}`;
  },

  async saveWord(body) {
    const he = clean(body.he), en = clean(body.en), id = Number(body.id) || 0;
    need(HEBREW.test(he) && he.length <= 100, 'Write the word in Hebrew');
    need(ENGLISH_WORD.test(en), 'Write the word in English letters');
    const level = cleanLevel(body.level ?? 1);
    if (id) {
      await unique(sql`UPDATE words SET he = ${he}, en = ${en}, level = ${level} WHERE id = ${id}`);
    } else {
      await unique(sql`INSERT INTO words (he, en, level) VALUES (${he}, ${en}, ${level})`);
    }
  },

  async saveSentence(body) {
    const en = clean(body.en), he = clean(body.he), id = Number(body.id) || 0;
    const alt = (Array.isArray(body.alt) ? body.alt : []).map(clean).filter(Boolean).slice(0, 5);
    const count = bag(en).split(' ').length;
    need(ENGLISH_SENTENCE.test(en) && count >= 2 && count <= 12, 'Write 2-12 words in English');
    need(HEBREW.test(he) && he.length <= 200, 'Write the Hebrew translation');
    need(new Set(bag(en).split(' ')).size > 1, 'The words must not all be the same');
    need(alt.every(a => ENGLISH_SENTENCE.test(a) && bag(a) === bag(en)),
      'Another word order must use exactly the same words');
    const level = body.level ? cleanLevel(body.level) : null;   // null: by its words
    if (id) {
      await unique(sql`UPDATE sentences SET en = ${en}, he = ${he}, alt = ${sql.json(alt)}, level = ${level}
        WHERE id = ${id}`);
    } else {
      await unique(sql`INSERT INTO sentences (en, he, alt, level)
        VALUES (${en}, ${he}, ${sql.json(alt)}, ${level})`);
    }
  },

  async setHidden(body) {
    const id = Number(body.id) || 0, hidden = !!body.hidden;
    need(['word', 'sentence'].includes(body.kind), 'Unknown kind');
    // The games need something to show: four answers, or one sentence
    const [{ count }] = body.kind === 'word'
      ? await sql`SELECT COUNT(*)::INT AS count FROM words WHERE NOT hidden AND id <> ${id}`
      : await sql`SELECT COUNT(*)::INT AS count FROM sentences WHERE NOT hidden AND id <> ${id}`;
    need(!hidden || count >= (body.kind === 'word' ? 4 : 1), 'Too few would be left for the game');
    if (body.kind === 'word') await sql`UPDATE words SET hidden = ${hidden} WHERE id = ${id}`;
    else await sql`UPDATE sentences SET hidden = ${hidden} WHERE id = ${id}`;
  },
};

module.exports = lib.handler(['POST'], async req => {
  await requireAdmin(req);
  const name = req.body?.action;
  need(Object.hasOwn(actions, name), 'Unknown action');
  return (await actions[name](req.body)) || { ok: true };
});
