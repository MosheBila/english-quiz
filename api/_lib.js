// Shared by the API functions. Files starting with _ are not routes.
const crypto = require('crypto');
const sql = require('./_db');
const { WORDS } = require('../words.js');
const { SENTENCES } = require('../sentences.js');

/* ── SCHEMA ── */
async function createSchema() {
  await sql`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(20) NOT NULL,
    pin_hash TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE
  )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS users_name_idx ON users (LOWER(username))`;

  await sql`CREATE TABLE IF NOT EXISTS words (
    id SERIAL PRIMARY KEY,
    he VARCHAR(100) NOT NULL,
    en VARCHAR(100) NOT NULL,
    hidden BOOLEAN NOT NULL DEFAULT FALSE
  )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS words_en_idx ON words (LOWER(en))`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS words_he_idx ON words (he)`;

  await sql`CREATE TABLE IF NOT EXISTS sentences (
    id SERIAL PRIMARY KEY,
    en VARCHAR(200) NOT NULL,
    he VARCHAR(200) NOT NULL,
    alt JSONB NOT NULL DEFAULT '[]',
    hidden BOOLEAN NOT NULL DEFAULT FALSE
  )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS sentences_en_idx ON sentences (LOWER(en))`;

  // Failed or recent login attempts, per user and per address
  await sql`CREATE TABLE IF NOT EXISTS attempts (
    key VARCHAR(100) PRIMARY KEY,
    count INT NOT NULL,
    since TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;

  await sql`CREATE TABLE IF NOT EXISTS results (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL,
    score INT NOT NULL,
    max_score INT NOT NULL,
    percentage INT NOT NULL,
    word_count INT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`;
  await sql`ALTER TABLE results ADD COLUMN IF NOT EXISTS game VARCHAR(20) NOT NULL DEFAULT 'words'`;

  await sql`CREATE TABLE IF NOT EXISTS difficult_words (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL,
    hebrew VARCHAR(100) NOT NULL,
    english VARCHAR(100) NOT NULL,
    success_streak INT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS difficult_words_user_english_idx
    ON difficult_words (LOWER(username), LOWER(english))`;

  // Fill empty content tables. Items are only ever hidden, so this runs once.
  const [{ count: words }] = await sql`SELECT COUNT(*)::INT AS count FROM words`;
  if (!words) {
    for (const w of WORDS) {
      await sql`INSERT INTO words (he, en) VALUES (${w.h}, ${w.e}) ON CONFLICT DO NOTHING`;
    }
  }
  const [{ count: sentences }] = await sql`SELECT COUNT(*)::INT AS count FROM sentences`;
  if (!sentences) {
    for (const s of SENTENCES) {
      await sql`INSERT INTO sentences (en, he, alt)
        VALUES (${s.en}, ${s.he}, ${sql.json(s.alt || [])}) ON CONFLICT DO NOTHING`;
    }
  }
}

let schema = null;
function ensureSchema() {
  schema = schema || createSchema().catch(err => { schema = null; throw err; });
  return schema;
}

/* ── REQUESTS ── */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Wraps a handler: prepares the database, checks the method, reports errors
function handler(methods, fn) {
  return async (req, res) => {
    try {
      if (!methods.includes(req.method)) throw new HttpError(405, 'Method not allowed');
      await ensureSchema();
      res.status(200).json(await fn(req));
    } catch (err) {
      if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
      console.error(err);
      res.status(500).json({ error: 'Server error' });
    }
  };
}

/* ── PINS AND SESSIONS ── */
const hashPin = (pin, salt = crypto.randomBytes(16).toString('hex')) =>
  `${salt}:${crypto.scryptSync(pin, salt, 32).toString('hex')}`;

const same = (a, b) => {
  const [x, y] = [a, b].map(v => crypto.createHash('sha256').update(String(v)).digest());
  return crypto.timingSafeEqual(x, y);
};

const checkPin = (pin, stored) => same(hashPin(pin, stored.split(':')[0]), stored);

// Signed with a value only the server knows
const sign = data => crypto.createHmac('sha256', 'session:' + (process.env.DATABASE_URL || process.env.POSTGRES_URL))
  .update(data).digest('base64url');

// Includes part of the PIN hash, so resetting a PIN signs the user out
function makeToken(user) {
  const data = Buffer.from(JSON.stringify({
    id: user.id, pin: user.pin_hash.slice(0, 8), exp: Date.now() + 12 * 3600 * 1000,
  })).toString('base64url');
  return `${data}.${sign(data)}`;
}

async function requireUser(req) {
  const [data, signature] = String(req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (data && signature && same(signature, sign(data))) {
    const { id, pin, exp } = JSON.parse(Buffer.from(data, 'base64url').toString());
    const [user] = await sql`SELECT * FROM users WHERE id = ${id} AND active`;
    if (user && exp > Date.now() && user.pin_hash.startsWith(pin)) return user;
  }
  throw new HttpError(401, 'Please log in again');
}

// Counts an attempt before it is checked, so parallel guesses are counted too
async function limitAttempts(key, max) {
  const [{ count }] = await sql`
    INSERT INTO attempts (key, count) VALUES (${key}, 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN attempts.since < NOW() - INTERVAL '15 minutes' THEN 1 ELSE attempts.count + 1 END,
      since = CASE WHEN attempts.since < NOW() - INTERVAL '15 minutes' THEN NOW() ELSE attempts.since END
    RETURNING count`;
  if (count > max) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes');
}
const clearAttempts = key => sql`DELETE FROM attempts WHERE key = ${key}`;

const address = req => String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim().slice(0, 60);

module.exports = {
  sql, ensureSchema, handler, HttpError, hashPin, checkPin, same, makeToken, requireUser,
  limitAttempts, clearAttempts, address,
};
