// Sentences for the "order the sentence" game.
// `alt` lists other word orders that are also correct.
const SENTENCES = [
  {en: "This is my new house.", he: "זה הבית החדש שלי."},
  {en: "My family is happy.", he: "המשפחה שלי שמחה."},
  {en: "My mother is a teacher.", he: "אמא שלי מורה."},
  {en: "I have a new brother.", he: "יש לי אח חדש."},
  {en: "My sister is very nice.", he: "אחותי מאוד נחמדה."},
  {en: "My friend has a dog.", he: "לחבר שלי יש כלב."},
  {en: "The cat is on the chair.", he: "החתול על הכיסא."},
  {en: "My pet is a fish.", he: "חיית המחמד שלי היא דג."},
  {en: "The bird can fly.", he: "הציפור יכולה לעוף."},
  {en: "The dog wants food.", he: "הכלב רוצה אוכל."},
  {en: "I want pizza for lunch, please.", he: "אני רוצה פיצה לארוחת צהריים, בבקשה."},
  {en: "My favorite food is pasta.", he: "האוכל האהוב עליי הוא פסטה."},
  {en: "I live in a nice town.", he: "אני גר בעיירה נחמדה."},
  {en: "We live on an old street.", he: "אנחנו גרים ברחוב ישן."},
  {en: "What is your name?", he: "מה שמך?"},
  {en: "This is my phone number.", he: "זה מספר הטלפון שלי."},
  {en: "Please write your address.", he: "בבקשה תכתוב את הכתובת שלך."},
  {en: "The pupils are in the class.", he: "התלמידים בכיתה."},
  {en: "The teacher is at school.", he: "המורה בבית הספר."},
  {en: "The board is in the class.", he: "הלוח בכיתה."},
  {en: "I need a new pencil.", he: "אני צריך עיפרון חדש."},
  {en: "The paper is on the chair.", he: "הנייר על הכיסא."},
  {en: "The eraser is on the notebook.", he: "המחק על המחברת."},
  {en: "My pen is very old.", he: "העט שלי ישן מאוד."},
  {en: "I have a math book.", he: "יש לי ספר מתמטיקה."},
  {en: "I learn English at school.", he: "אני לומד אנגלית בבית הספר."},
  {en: "We have an English lesson.", he: "יש לנו שיעור אנגלית."},
  {en: "I write in my notebook.", he: "אני כותב במחברת שלי."},
  {en: "She needs the computer for homework.", he: "היא צריכה את המחשב לשיעורי בית."},
  {en: "This is my music lesson.", he: "זה שיעור המוזיקה שלי."},
  {en: "The art teacher is nice.", he: "המורה לאמנות נחמדה."},
  {en: "He is in my grade.", he: "הוא בשכבה שלי."},
  {en: "My favorite sport is tennis.", he: "הספורט האהוב עליי הוא טניס."},
  {en: "I want to talk to you.", he: "אני רוצה לדבר איתך."},
  {en: "Nice to meet you.", he: "נעים להכיר אותך."},
  {en: "I see my friend every day.", he: "אני רואה את החבר שלי כל יום.",
   alt: ["Every day I see my friend."]},
  {en: "We have tennis every week.", he: "יש לנו טניס כל שבוע.",
   alt: ["Every week we have tennis."]},
  {en: "Thanks for the new book.", he: "תודה על הספר החדש."},
  {en: "Can you see me?", he: "אתה יכול לראות אותי?"},
];

// Words the children have not been taught as vocabulary but sentences need
const HELPER_WORDS = ['i','you','he','she','we','my','your','a','an','the','this','is','are',
  'have','has','in','on','at','to','for','very','can','what','every'];

// A sentence is as hard as its hardest vocabulary word. words: [{e, l}]
function sentenceLevel(en, words) {
  const levels = {};
  words.forEach(w => w.e.toLowerCase().split(' ').forEach(t => {
    levels[t] = Math.min(levels[t] || w.l || 1, w.l || 1);
  }));
  return Math.max(1, ...en.toLowerCase().replace(/[.,?!]/g, '').split(/\s+/)
    .filter(t => !HELPER_WORDS.includes(t))
    .map(t => [t, t.replace(/s$/, ''), t.replace(/es$/, ''), t.replace(/ies$/, 'y')]
      .map(f => levels[f]).find(Boolean) || 1));
}

if (typeof module !== 'undefined') module.exports = { SENTENCES, HELPER_WORDS, sentenceLevel };
