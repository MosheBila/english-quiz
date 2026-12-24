/* "Order the sentence" game. Uses show(), shuffle(), spawnStars() and playerName from index.html. */
const sg = {
  count: null, list: [], idx: 0, score: 0, tries: 0,
  tiles: [],    // shuffled words: [{id, text}]
  placed: [],   // tile ids, in the order the player chose them
  done: false,  // the current sentence is finished
  timer: null,     // auto-advance
  giveUp: null,    // advance even if the browser never reports the end of speech
  speaking: null,  // the utterance being read now
  waiting: false,  // the delay has passed, waiting for the reading to end
};
const sgEl = id => document.getElementById(id);

/* ── AUDIO ── */
const sgCanSpeak = () => 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

function sgSpeak(rate) {
  if (!sgCanSpeak()) return;
  sgSilence();
  const u = new SpeechSynthesisUtterance(sg.list[sg.idx].en);
  u.lang = 'en-US';
  const voice = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-') === 'en-US');
  if (voice) u.voice = voice;
  u.rate = rate;
  u.onend = u.onerror = () => {
    if (sg.speaking !== u) return;   // an older reading that was cancelled
    sg.speaking = null;
    if (sg.waiting) sgNext();
  };
  sg.speaking = u;
  speechSynthesis.speak(u);
}

function sgSilence() {
  sg.speaking = null;
  if (sgCanSpeak()) speechSynthesis.cancel();
}

// The capital letter and the punctuation would give the order away
const KEEP_CAPITAL = ['I', 'English'];
const sgWords = en => en.replace(/[.,?!]/g, '').split(' ')
  .map(w => KEEP_CAPITAL.includes(w) ? w : w.toLowerCase());
const sgKey = words => words.join(' ').toLowerCase();

function goSentenceSetup() {
  sgLeave();
  sg.count = null;
  document.querySelectorAll('.sg-num').forEach(b => b.classList.remove('sel'));
  sgEl('sgStart').disabled = true;
  show('s-sentence-setup');
}

function sgPick(n, button) {
  sg.count = n;
  document.querySelectorAll('.sg-num').forEach(b => b.classList.toggle('sel', b === button));
  sgEl('sgStart').disabled = false;
}

function sgStart() {
  if (!sg.count) return;
  sg.list = shuffle([...SENTENCES]).slice(0, sg.count);
  sg.idx = 0;
  sg.score = 0;
  sgEl('sgAudio').hidden = !sgCanSpeak();
  sgEl('sgNoAudio').hidden = sgCanSpeak();
  show('s-sentence');
  sgLoad();
}

// Stop a pending auto-advance and any reading
function sgLeave() {
  clearTimeout(sg.timer);
  clearTimeout(sg.giveUp);
  sg.waiting = false;
  sgSilence();
}

function sgMenu() { sgLeave(); show('s-welcome'); }

function sgLoad() {
  sgLeave();
  if (sg.idx >= sg.list.length) { sgResults(); return; }

  const sentence = sg.list[sg.idx];
  const words = sgWords(sentence.en);
  const tiles = words.map((text, id) => ({ id, text }));
  // Never start in the correct order
  do { sg.tiles = shuffle([...tiles]); }
  while (sgIsCorrect(sg.tiles.map(t => t.text)));
  sg.placed = [];
  sg.tries = 0;
  sg.done = false;

  sgEl('sgScore').textContent = sg.score;
  sgEl('sgProgress').textContent = `${sg.idx + 1} / ${sg.list.length}`;
  sgEl('sgBar').style.width = (sg.idx / sg.list.length * 100) + '%';
  sgEl('sgHebrew').textContent = sentence.he;
  sgEl('sgFeedback').className = 'feedback';
  sgEl('sgFeedback').textContent = '';
  sgEl('sgNext').classList.remove('show');
  sgRender();
}

function sgIsCorrect(words) {
  const sentence = sg.list[sg.idx];
  return [sentence.en, ...(sentence.alt || [])].some(en => sgKey(sgWords(en)) === sgKey(words));
}

function sgTile(tile, onClick) {
  const b = document.createElement('button');
  b.className = 'tile';
  b.textContent = tile.text;
  b.dataset.id = tile.id;
  b.disabled = sg.done;
  b.onclick = onClick;
  return b;
}

function sgRender() {
  const answer = sgEl('sgAnswer');
  const bank = sgEl('sgBank');
  answer.innerHTML = '';
  bank.innerHTML = '';

  sg.placed.forEach(id => {
    const tile = sg.tiles.find(t => t.id === id);
    answer.appendChild(sgTile(tile, () => {
      sg.placed = sg.placed.filter(p => p !== id);
      answer.classList.remove('wrong');
      sgRender();
    }));
  });

  sg.tiles.forEach(tile => {
    const b = sgTile(tile, () => sgPlace(tile.id));
    if (sg.placed.includes(tile.id)) b.classList.add('used');   // keeps its place in the bank
    bank.appendChild(b);
  });

  if (!sg.done && sg.placed.length === 0) answer.classList.remove('wrong', 'correct');
}

function sgPlace(id) {
  if (sg.done || sg.placed.includes(id)) return;
  sg.placed.push(id);
  sgRender();
  if (sg.placed.length === sg.tiles.length) sgCheck();
}

function sgCheck() {
  const words = sg.placed.map(id => sg.tiles.find(t => t.id === id).text);

  if (sgIsCorrect(words)) {
    const points = sg.tries === 0 ? 3 : 1;
    sg.score += points;
    sgEl('sgScore').textContent = sg.score;
    spawnStars(sg.tries === 0 ? 6 : 2);
    sgFinish('correct', 'ok', sg.tries === 0 ? '🌟 מעולה! +3 נקודות' : '✅ כל הכבוד! +1 נקודה', 1000);
    return;
  }

  sg.tries++;
  if (sg.tries >= 2) {
    // Show the right sentence
    const right = sgWords(sg.list[sg.idx].en);
    const free = [...sg.tiles];
    sg.placed = right.map(word => free.splice(free.findIndex(t => t.text === word), 1)[0].id);
    sgFinish('correct', 'info', `😔 לא נורא! זה המשפט הנכון: ${sg.list[sg.idx].en}`, 2000);
    sgSpeak(0.9);
    return;
  }

  sgEl('sgAnswer').classList.add('wrong');
  sgEl('sgFeedback').textContent = '😮 לא נכון! לחץ על מילה כדי להחזיר אותה, ונסה שוב';
  sgEl('sgFeedback').className = 'feedback bad show';
}

function sgFinish(answerClass, feedbackClass, message, delay) {
  sg.done = true;
  sgRender();
  sgEl('sgAnswer').classList.remove('wrong');
  sgEl('sgAnswer').classList.add(answerClass);
  sgEl('sgFeedback').textContent = message;
  sgEl('sgFeedback').className = `feedback ${feedbackClass} show`;
  sgEl('sgNext').classList.add('show');
  // Don't cut a reading in the middle
  sg.timer = setTimeout(() => {
    if (!sg.speaking) { sgNext(); return; }
    sg.waiting = true;
    sg.giveUp = setTimeout(sgNext, 4000);
  }, delay);
}

function sgNext() {
  sgLeave();
  sg.idx++;
  sgEl('sgAnswer').classList.remove('wrong', 'correct');
  sgLoad();
}

function sgResults() {
  const max = sg.list.length * 3;
  const pct = Math.round(sg.score / max * 100);
  sgEl('sgPct').textContent = pct + '%';
  sgEl('sgPoints').textContent = `${sg.score} נקודות מתוך ${max} אפשריים`;
  sgEl('sgTitle').textContent = `כל הכבוד, ${playerName}! 🎉`;
  show('s-sentence-results');
  sgSave(max, pct);
}

async function sgSave(maxScore, percentage) {
  const message = sgEl('sgSaving');
  message.textContent = '💾 שומר תוצאות...';
  try {
    const res = await fetch('/api/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: playerName, score: sg.score, maxScore, percentage,
        wordCount: sg.list.length, game: 'sentences',
      }),
    });
    if (!res.ok) throw new Error(res.status);
    message.textContent = '✅ התוצאה נשמרה';
  } catch {
    message.textContent = '⚠️ לא ניתן לשמור את התוצאה';
  }
}
