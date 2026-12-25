const lib = require('./_lib');
const { sql, HttpError } = lib;

// A level is passed after this many games at it with this score or better
const GAMES_TO_PASS = 3;
const PASS_PCT = 80;

// Returns the player's level after the result `id`, and whether it just went up
async function promote(user, game, id) {
  const kind = game === 'sentences' ? 'sentence' : 'word';
  const level = user[`${kind}_level`];
  const [{ count }] = await sql`
    SELECT COUNT(*)::INT AS count FROM results
    WHERE LOWER(username) = LOWER(${user.username}) AND game = ${game}
      AND level = ${level} AND percentage >= ${PASS_PCT} AND id > ${user[`${kind}_since`]}`;
  if (count < GAMES_TO_PASS) return { level, promoted: false };

  // Do not go past the highest level that has something in it
  const items = (await lib.content())[game === 'sentences' ? 'sentences' : 'words'];
  if (!items.some(i => i.l > level)) return { level, promoted: false };

  const [up] = await sql`
    UPDATE users SET ${sql(`${kind}_level`)} = ${level + 1}, ${sql(`${kind}_since`)} = ${id}
    WHERE id = ${user.id} AND ${sql(`${kind}_level`)} = ${level}
    RETURNING id`;
  return { level: up ? level + 1 : level, promoted: !!up };
}

module.exports = lib.handler(['GET', 'POST'], async req => {
  const user = await lib.requireUser(req);
  const { username } = user;

  if (req.method === 'POST') {
    const numbers = ['score', 'maxScore', 'percentage', 'wordCount'].map(k => req.body?.[k]);
    if (!numbers.every(n => Number.isInteger(n) && n >= 0 && n <= 10000)) {
      throw new HttpError(400, 'Missing fields');
    }
    const [score, maxScore, percentage, wordCount] = numbers;
    // For the sentence game, word_count holds the number of sentences
    const game = req.body.game === 'sentences' ? 'sentences' : 'words';
    // The level that was played. It can only be lower than the current one.
    const current = user[game === 'sentences' ? 'sentence_level' : 'word_level'];
    const played = Number.isInteger(req.body.level) && req.body.level >= 1
      ? Math.min(req.body.level, current) : current;
    const [{ id }] = await sql`
      INSERT INTO results (username, score, max_score, percentage, word_count, game, level)
      VALUES (${username}, ${score}, ${maxScore}, ${percentage}, ${wordCount}, ${game}, ${played})
      RETURNING id`;
    return { ok: true, ...await promote(user, game, id) };
  }

  return await sql`
    SELECT score, max_score, percentage, word_count, game,
           TO_CHAR(created_at AT TIME ZONE 'Asia/Jerusalem', 'DD/MM HH24:MI') AS date
    FROM results
    WHERE LOWER(username) = LOWER(${username})
    ORDER BY created_at DESC
    LIMIT 10`;
});
