/* Admin page. The password stays in memory only. */
const $ = id => document.getElementById(id);
let password = '';
let data = { users: [], words: [], sentences: [] };
let tab = 'users';
let editing = 0;   // id of the word or sentence being edited

function message(text, good) {
  $('message').textContent = text;
  $('message').className = good ? 'good' : 'bad';
}

async function api(body) {
  const res = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || res.status);
  return out;
}

async function load() {
  data = await api({ action: 'list' });
  fillLevels();
  render();
}

// Runs an action and refreshes the list. Returns true on success.
async function run(body, done = 'נשמר') {
  try {
    await api(body);
    await load();
    message('✅ ' + done, true);
    return true;
  } catch (err) {
    message('⚠️ ' + err.message);
    return false;
  }
}

/* Elements are built with textContent, so typed text is never run as code */
function el(tag, text, className) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

// A list of levels, with an optional first choice for "no level"
function levelOptions(select, first, value) {
  const options = Array.from({ length: data.maxLevel }, (_, i) => new Option(`רמה ${i + 1}`, i + 1));
  if (first !== undefined) options.unshift(new Option(first, ''));
  select.replaceChildren(...options);
  select.value = value ?? options[0].value;
}

function fillLevels() {
  levelOptions($('wordLevel'), undefined, $('wordLevel').value || 1);
  levelOptions($('sentenceLevel'), 'רמה אוטומטית (לפי המילים)', $('sentenceLevel').value);
  levelOptions($('levelFilter'), 'כל הרמות', $('levelFilter').value);
}

function userRow(u) {
  const r = row(u.username, u.active ? '' : 'מושבת', !u.active, [
    ['קוד חדש', () => {
      const pin = prompt(`קוד חדש בן 4 ספרות עבור ${u.username}`);
      if (pin) run({ action: 'resetPin', id: u.id, pin }, 'הקוד הוחלף');
    }],
    [u.active ? 'השבת' : 'הפעל', () => run({ action: 'setActive', id: u.id, active: !u.active })],
  ]);
  const selects = [['🔤', u.word_level], ['🧩', u.sentence_level]].map(([icon, value]) => {
    const label = el('label', icon + ' ');
    const select = el('select');
    levelOptions(select, undefined, value);
    select.onchange = () => run({ action: 'setLevel', id: u.id,
      wordLevel: selects[0].value, sentenceLevel: selects[1].value }, 'הרמה עודכנה');
    label.appendChild(select);
    r.insertBefore(label, r.children[r.children.length - 2]);
    return select;
  });
  return r;
}

function row(title, sub, off, buttons) {
  const r = el('div', undefined, off ? 'row off' : 'row');
  const text = el('div', title, 'text');
  if (sub) text.appendChild(el('small', sub));
  r.appendChild(text);
  buttons.forEach(([label, onClick]) => {
    const b = el('button', label, 'light');
    b.type = 'button';
    b.onclick = onClick;
    r.appendChild(b);
  });
  return r;
}

function render() {
  const list = $('list');
  list.replaceChildren();
  $('levelFilter').hidden = tab === 'users';
  if (tab === 'users') {
    data.users.forEach(u => list.appendChild(userRow(u)));
  } else {
    const kind = tab === 'words' ? 'word' : 'sentence';
    // Words in ABC order of the English; sentences stay newest first
    const items = tab === 'words'
      ? [...data.words].sort((a, b) => a.en.localeCompare(b.en, 'en', { sensitivity: 'base' }))
      : data.sentences;
    const levelOf = item => (kind === 'word' ? item.level : item.l);
    const wanted = Number($('levelFilter').value);
    items.filter(item => !wanted || levelOf(item) === wanted)
      .forEach(item => list.appendChild(row(item.en,
        `${item.he} · רמה ${levelOf(item)}${kind === 'sentence' && !item.level ? ' (אוטומטי)' : ''}`, item.hidden, [
      ['ערוך', () => edit(item)],
      [item.hidden ? 'הצג' : 'הסתר', () => run({ action: 'setHidden', kind, id: item.id, hidden: !item.hidden })],
    ])));
  }
  if (!list.children.length) list.appendChild(el('div', 'עדיין אין כאן כלום'));
}

function clearForms() {
  editing = 0;
  document.querySelectorAll('#panel input, #panel textarea').forEach(i => { i.value = ''; });
  $('warning').textContent = '';
  $('wordLevel').value = 1;
  $('sentenceLevel').value = '';
}

function edit(item) {
  clearForms();
  editing = item.id;
  if (tab === 'words') {
    $('wordHe').value = item.he;
    $('wordEn').value = item.en;
    $('wordLevel').value = item.level;
  } else {
    $('sentenceEn').value = item.en;
    $('sentenceHe').value = item.he;
    $('sentenceLevel').value = item.level || '';
    $('sentenceAlt').value = (item.alt || []).join('\n');
    checkWords();
  }
  scrollTo(0, 0);
}

// Words in the sentence that the children have not been taught
function checkWords() {
  const taught = new Set(data.words.filter(w => !w.hidden).flatMap(w => w.en.toLowerCase().split(' ')));
  const unknown = $('sentenceEn').value.toLowerCase().replace(/[.,?!]/g, '').split(/\s+/).filter(Boolean)
    .filter(t => !HELPER_WORDS.includes(t) && ![t, t.replace(/s$/, ''), t.replace(/es$/, ''), t.replace(/ies$/, 'y')]
      .some(f => taught.has(f)));
  $('warning').textContent = unknown.length ? `שים לב, מילים שלא נלמדו: ${unknown.join(', ')}` : '';
}

$('loginBox').onsubmit = async e => {
  e.preventDefault();
  password = $('password').value;
  try {
    await load();
    $('loginBox').hidden = true;
    $('panel').hidden = false;
    $('password').value = '';
    message('');
  } catch (err) {
    message('⚠️ ' + err.message);
  }
};

document.querySelectorAll('.tabs button').forEach(b => {
  b.onclick = () => {
    tab = b.dataset.tab;
    clearForms();
    message('');
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('sel', x === b));
    document.querySelectorAll('form[data-tab]').forEach(f => { f.hidden = f.dataset.tab !== tab; });
    render();
  };
});

document.querySelectorAll('.cancel').forEach(b => { b.onclick = clearForms; });
$('sentenceEn').oninput = checkWords;
$('levelFilter').onchange = render;
$('listen').onclick = () => say($('sentenceEn').value);

$('userForm').onsubmit = async e => {
  e.preventDefault();
  if (await run({ action: 'addUser', username: $('username').value, pin: $('pin').value }, 'המשתמש נוסף')) clearForms();
};
$('wordForm').onsubmit = async e => {
  e.preventDefault();
  if (await run({ action: 'saveWord', id: editing, he: $('wordHe').value, en: $('wordEn').value,
    level: $('wordLevel').value })) clearForms();
};
$('sentenceForm').onsubmit = async e => {
  e.preventDefault();
  const alt = $('sentenceAlt').value.split('\n');
  if (await run({ action: 'saveSentence', id: editing, en: $('sentenceEn').value, he: $('sentenceHe').value, alt,
    level: $('sentenceLevel').value })) clearForms();
};
