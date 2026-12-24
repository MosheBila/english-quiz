const postgres = require('postgres');

const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!connStr) throw new Error('No DATABASE_URL or POSTGRES_URL env var set');

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connStr);
const sql = postgres(connStr, { ssl: local ? false : 'require', max: 1, onnotice: () => {} });
module.exports = sql;
