const postgres = require('postgres');

const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!connStr) throw new Error('No DATABASE_URL or POSTGRES_URL env var set');

const sql = postgres(connStr, { ssl: 'require', max: 1 });
module.exports = sql;
