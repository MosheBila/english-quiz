const lib = require('./_lib');

module.exports = lib.handler(['GET'], async req => {
  const user = await lib.requireUser(req);
  return { ...await lib.content(), levels: { words: user.word_level, sentences: user.sentence_level } };
});
