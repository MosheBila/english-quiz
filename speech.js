/* Reading English aloud, shared by both games. */
const canSpeak = () => 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

let reading = null;     // the utterance being read now
let whenRead = null;    // an auto-advance waiting for the reading to end

function say(text, rate = 0.9) {
  if (!canSpeak()) return;
  reading = null;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  const voice = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-') === 'en-US');
  if (voice) u.voice = voice;
  u.rate = rate;
  u.onend = u.onerror = () => {
    if (reading !== u) return;   // an older reading that was cancelled
    reading = null;
    if (whenRead) whenRead();
  };
  reading = u;
  speechSynthesis.speak(u);
}

function silence() {
  reading = null;
  whenRead = null;
  if (canSpeak()) speechSynthesis.cancel();
}

// Runs `next` after the delay, without cutting a reading in the middle.
// Returns a function that cancels it.
function advanceAfter(delay, next) {
  let giveUp = null;
  const go = () => { cancel(); next(); };
  const cancel = () => { clearTimeout(timer); clearTimeout(giveUp); whenRead = null; };
  const timer = setTimeout(() => {
    if (!reading) { go(); return; }
    whenRead = go;
    giveUp = setTimeout(go, 4000);   // some browsers never report the end
  }, delay);
  return cancel;
}
