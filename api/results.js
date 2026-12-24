const lib = require('./_lib');
const { sql, HttpError } = lib;

module.exports = lib.handler(['GET', 'POST'], async req => {
  const { username } = await lib.requireUser(req);

  if (req.method === 'POST') {
    const numbers = ['score', 'maxScore', 'percentage', 'wordCount'].map(k => req.body?.[k]);
    if (!numbers.every(n => Number.isInteger(n) && n >= 0 && n <= 10000)) {
      throw new HttpError(400, 'Missing fields');
    }
    const [score, maxScore, percentage, wordCount] = numbers;
    // For the sentence game, word_count holds the number of sentences
    const game = req.body.game === 'sentences' ? 'sentences' : 'words';
    await sql`
      INSERT INTO results (username, score, max_score, percentage, word_count, game)
      VALUES (${username}, ${score}, ${maxScore}, ${percentage}, ${wordCount}, ${game})`;
    return { ok: true };
  }

  return await sql`
    SELECT score, max_score, percentage, word_count, game,
           TO_CHAR(created_at AT TIME ZONE 'Asia/Jerusalem', 'DD/MM HH24:MI') AS date
    FROM results
    WHERE LOWER(username) = LOWER(${username})
    ORDER BY created_at DESC
    LIMIT 10`;
});
