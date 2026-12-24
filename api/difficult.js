const lib = require('./_lib');
const { sql } = lib;

module.exports = lib.handler(['GET', 'POST'], async req => {
  const { username: user } = await lib.requireUser(req);

  if (req.method === 'GET') {
    return await sql`
      SELECT hebrew, english, success_streak
      FROM difficult_words
      WHERE LOWER(username) = LOWER(${user})
      ORDER BY updated_at DESC`;
  }

  const list = v => (Array.isArray(v) ? v.slice(0, 500) : []);
  for (const w of list(req.body?.failed)) {
    await sql`
      INSERT INTO difficult_words (username, hebrew, english, success_streak, updated_at)
      VALUES (${user}, ${String(w.hebrew).slice(0, 100)}, ${String(w.english).slice(0, 100)}, 0, NOW())
      ON CONFLICT (LOWER(username), LOWER(english))
      DO UPDATE SET success_streak = 0, updated_at = NOW()`;
  }
  for (const w of list(req.body?.succeeded)) {
    await sql`
      UPDATE difficult_words
      SET success_streak = success_streak + 1, updated_at = NOW()
      WHERE LOWER(username) = LOWER(${user}) AND LOWER(english) = LOWER(${String(w.english)})`;
  }
  await sql`DELETE FROM difficult_words WHERE LOWER(username) = LOWER(${user}) AND success_streak >= 2`;
  return { ok: true };
});
