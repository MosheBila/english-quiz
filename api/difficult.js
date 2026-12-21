const { sql } = require('@vercel/postgres');

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS difficult_words (
      id             SERIAL PRIMARY KEY,
      username       VARCHAR(50) NOT NULL,
      hebrew         VARCHAR(100) NOT NULL,
      english        VARCHAR(100) NOT NULL,
      success_streak INT DEFAULT 0,
      updated_at     TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (LOWER(username), LOWER(english))
    )
  `;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    await ensureTable();

    // GET – return difficult words for a user
    if (req.method === 'GET') {
      const username = req.query.username;
      if (!username) return res.status(400).json({ error: 'Missing username' });

      const { rows } = await sql`
        SELECT hebrew, english, success_streak
        FROM difficult_words
        WHERE LOWER(username) = LOWER(${username.trim()})
        ORDER BY updated_at DESC
      `;
      return res.status(200).json(rows);
    }

    // POST – batch update after a quiz round
    // body: { username, failed: [{hebrew,english}], succeeded: [{hebrew,english}] }
    if (req.method === 'POST') {
      const { username, failed = [], succeeded = [] } = req.body;
      if (!username) return res.status(400).json({ error: 'Missing username' });

      const user = username.trim();

      // Words the player failed: upsert, reset streak
      for (const w of failed) {
        await sql`
          INSERT INTO difficult_words (username, hebrew, english, success_streak, updated_at)
          VALUES (${user}, ${w.hebrew}, ${w.english}, 0, NOW())
          ON CONFLICT (LOWER(username), LOWER(english))
          DO UPDATE SET success_streak = 0, updated_at = NOW()
        `;
      }

      // Words the player succeeded (from difficult list): increment streak
      for (const w of succeeded) {
        await sql`
          UPDATE difficult_words
          SET success_streak = success_streak + 1, updated_at = NOW()
          WHERE LOWER(username) = LOWER(${user})
            AND LOWER(english)  = LOWER(${w.english})
        `;
      }

      // Remove words where streak reached 2
      await sql`
        DELETE FROM difficult_words
        WHERE LOWER(username) = LOWER(${user})
          AND success_streak >= 2
      `;

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'DB error', detail: err.message });
  }
};
