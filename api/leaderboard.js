const lib = require('./_lib');
const { sql } = lib;

module.exports = lib.handler(['GET'], () => sql`
  SELECT
    r.username,
    ROUND(AVG(r.percentage))::INT AS avg_pct,
    MAX(r.percentage)             AS best_pct,
    COUNT(*)::INT                 AS games,
    u.word_level,
    u.sentence_level
  FROM results r
  LEFT JOIN users u ON LOWER(u.username) = LOWER(r.username)
  GROUP BY r.username, u.word_level, u.sentence_level
  ORDER BY avg_pct DESC, best_pct DESC
  LIMIT 10
`);
