const sql = require('./_db');
const { ensureTable } = require('./results');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    await ensureTable();
    const rows = await sql`
      SELECT
        username,
        ROUND(AVG(percentage))::INT AS avg_pct,
        MAX(percentage)             AS best_pct,
        COUNT(*)::INT               AS games
      FROM results
      GROUP BY username
      ORDER BY avg_pct DESC, best_pct DESC
      LIMIT 10
    `;
    return res.status(200).json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
};
