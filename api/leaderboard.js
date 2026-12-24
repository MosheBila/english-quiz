const lib = require('./_lib');
const { sql } = lib;

module.exports = lib.handler(['GET'], () => sql`
  SELECT
    username,
    ROUND(AVG(percentage))::INT AS avg_pct,
    MAX(percentage)             AS best_pct,
    COUNT(*)::INT               AS games
  FROM results
  GROUP BY username
  ORDER BY avg_pct DESC, best_pct DESC
  LIMIT 10
`);
