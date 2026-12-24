const sql = require('./_db');

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS results (
      id         SERIAL PRIMARY KEY,
      username   VARCHAR(50) NOT NULL,
      score      INT NOT NULL,
      max_score  INT NOT NULL,
      percentage INT NOT NULL,
      word_count INT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  // Added with the second game. Older rows are all word quizzes.
  await sql`
    ALTER TABLE results ADD COLUMN IF NOT EXISTS game VARCHAR(20) NOT NULL DEFAULT 'words'
  `;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    await ensureTable();

    if (req.method === 'POST') {
      const { username, score, maxScore, percentage, wordCount } = req.body;
      // For the sentence game, word_count holds the number of sentences
      const game = req.body.game === 'sentences' ? 'sentences' : 'words';
      if (!username || score == null) return res.status(400).json({ error: 'Missing fields' });
      await sql`
        INSERT INTO results (username, score, max_score, percentage, word_count, game)
        VALUES (${username.trim()}, ${score}, ${maxScore}, ${percentage}, ${wordCount}, ${game})
      `;
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'GET') {
      const username = req.query.username;
      if (!username) return res.status(400).json({ error: 'Missing username' });
      const rows = await sql`
        SELECT score, max_score, percentage, word_count, game,
               TO_CHAR(created_at AT TIME ZONE 'Asia/Jerusalem', 'DD/MM HH24:MI') AS date
        FROM results
        WHERE LOWER(username) = LOWER(${username.trim()})
        ORDER BY created_at DESC
        LIMIT 10
      `;
      return res.status(200).json(rows);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
};

module.exports.ensureTable = ensureTable;
