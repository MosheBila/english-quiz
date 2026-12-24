const lib = require('./_lib');
const { sql, HttpError } = lib;

async function requireAdmin(req) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 8) {
    throw new HttpError(503, 'ADMIN_PASSWORD (8 characters or more) is not set on the server');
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
    return {
      users: await sql`SELECT id, username, active FROM users ORDER BY LOWER(username)`,
      words: await sql`SELECT id, he, en, hidden FROM words ORDER BY id DESC`,
      sentences: await sql`SELECT id, en, he, alt, hidden FROM sentences ORDER BY id DESC`,
    };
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
    if (id) {
      await unique(sql`UPDATE words SET he = ${he}, en = ${en} WHERE id = ${id}`);
    } else {
      await unique(sql`INSERT INTO words (he, en) VALUES (${he}, ${en})`);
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
    if (id) {
      await unique(sql`UPDATE sentences SET en = ${en}, he = ${he}, alt = ${sql.json(alt)} WHERE id = ${id}`);
    } else {
      await unique(sql`INSERT INTO sentences (en, he, alt) VALUES (${en}, ${he}, ${sql.json(alt)})`);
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
