const lib = require('./_lib');
const { sql, HttpError } = lib;

module.exports = lib.handler(['POST'], async req => {
  const username = String(req.body?.username || '').trim();
  const pin = String(req.body?.pin || '');
  const keys = [`ip:${lib.address(req)}`, `user:${username.toLowerCase().slice(0, 40)}`];
  await lib.limitAttempts(keys[0], 30);
  await lib.limitAttempts(keys[1], 5);

  const [user] = await sql`SELECT * FROM users WHERE LOWER(username) = LOWER(${username}) AND active`;
  if (!user || !lib.checkPin(pin, user.pin_hash)) throw new HttpError(401, 'Wrong name or code');

  for (const key of keys) await lib.clearAttempts(key);
  return { token: lib.makeToken(user), username: user.username };
});
