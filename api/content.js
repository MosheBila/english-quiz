const lib = require('./_lib');
const { sql } = lib;

module.exports = lib.handler(['GET'], async req => {
  await lib.requireUser(req);
  const words = await sql`SELECT he AS h, en AS e FROM words WHERE NOT hidden ORDER BY id`;
  const sentences = await sql`SELECT en, he, alt FROM sentences WHERE NOT hidden ORDER BY id`;
  return { words, sentences };
});
