const free = { topic: 'フリー演習', title: '自由にSQLを試す', prompt: '練習用データに対して自由にSQLを実行できます。変更したデータはこの画面を開いている間保持されます。', starter: 'SELECT * FROM TBL_ORDER;' };
const oracleFunctions = `SELECT NVL(NULL, '未登録') AS customer_name,
       DECODE(1, 1, '有効', '無効') AS status,
       SYSDATE AS run_time
FROM DUAL;`;
const oracle = {
  topic: 'Oracle構文',
  title: 'Oracle構文で検索',
  prompt: '初期データに対して SELECT を実行します。NVL、DECODE、SYSDATE（端末の現地時刻）、DUAL、2表間の外部結合 (+)、FETCH FIRST に対応しています。SQLiteで動作する練習用の互換機能です。',
  starter: `SELECT NVL(c.customer_name, '未登録') AS customer_name,
       COUNT(o.order_id) AS order_count
FROM MST_CUSTOMER c, TBL_ORDER o
WHERE c.customer_id = o.customer_id(+)
GROUP BY c.customer_name
ORDER BY c.customer_name;`
};
const allLessons = [...lessons, free, oracle];
const menuOrder = [allLessons.indexOf(free), allLessons.indexOf(oracle), ...lessons.keys()];
const progressKey = 'sql-practice-order-progress-v1';
const $ = id => document.getElementById(id);
const editor = $('sql');
const runButton = $('run');
const rewriteButtons = [...document.querySelectorAll('[data-sql-rewrite]')];
const practiceSchema = new Map(Array.from(document.querySelectorAll('.schema-grid details'), table => [
  table.querySelector('summary code').textContent.trim().toUpperCase(),
  Array.from(table.querySelectorAll('dt'), column => column.textContent.trim())
]));
const oracleSchema = new Map([...practiceSchema, ['DUAL', ['DUMMY']]]);
const closeSqlCompletion = bindSqlCompletion(editor, $('column-suggestions'), $('sql-ghost'), $('completion-announcement'),
  () => allLessons[current] === free ? practiceSchema : oracleSchema);
const drafts = new Map();

function draftKey(index) {
  const lesson = allLessons[index];
  const id = lesson === free ? 'free' : lesson === oracle ? 'oracle' : 'lesson-' + (index + 1);
  return 'sql-practice-draft-v1-' + id;
}

function loadDraft(index) {
  const key = draftKey(index);
  if (drafts.has(key)) return drafts.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

function saveDraft(value) {
  const key = draftKey(current);
  drafts.set(key, value);
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Keep the draft in memory even if browser storage is full or unavailable.
  }
}
let cleared = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(progressKey) || '[]');
  if (Array.isArray(saved)) cleared = new Set(saved.filter(i => Number.isInteger(i) && i >= 0 && i < lessons.length));
} catch {
  // The practice room also works when browser storage is blocked.
}

let current = menuOrder[0];
let worker;
let timeout;
let ready = false;
let busy = true;
let canRetry = false;
let rewriteUndo;

function feedback(message, state = '') {
  $('feedback').textContent = message;
  $('feedback').dataset.state = state;
}

function controls() {
  runButton.disabled = busy || (!ready && !canRetry);
  runButton.textContent = canRetry ? 'SQLiteを再読み込み' : 'SQLを実行';
  $('reset-db').disabled = busy || !ready;
  for (const button of rewriteButtons) button.disabled = busy || !ready;
}

function rewriteFeedback(message = '', undo) {
  rewriteUndo = undo;
  $('rewrite-status').hidden = !message;
  $('rewrite-message').textContent = message;
  $('undo-rewrite').hidden = !undo;
}

function updateProgress() {
  $('progress').textContent = `${cleared.size} / ${lessons.length} 問クリア`;
  $('completed').hidden = !cleared.has(current);
  for (const [position, index] of menuOrder.entries()) {
    const button = $('lessons').children[position];
    button.setAttribute('aria-current', String(index === current));
    const check = button.querySelector('.check');
    check.textContent = cleared.has(index) ? '✓' : '';
    check.setAttribute('aria-label', cleared.has(index) ? 'クリア済み' : '');
    $('lesson-select').options[position].textContent =
      `${index < lessons.length ? index + 1 + '. ' : ''}${allLessons[index].title}${cleared.has(index) ? ' ✓' : ''}`;
  }
}

function showGradeDifferences(messages = []) {
  const list = $('grade-differences');
  list.replaceChildren(...messages.map(message => make('li', message)));
  list.hidden = messages.length === 0;
}

function selectLesson(index) {
  showGradeDifferences();
  closeSqlCompletion();
  rewriteFeedback();
  current = index;
  const lesson = allLessons[index];
  $('lesson-select').value = index;
  $('topic').textContent = lesson.topic;
  $('lesson-title').textContent = lesson.title;
  $('prompt').textContent = lesson.prompt;
  $('help').hidden = !lesson.answer;
  $('oracle-examples').hidden = lesson !== oracle;
  $('hint').open = false;
  $('answer').open = false;
  $('hint-text').textContent = lesson.hint || '';
  $('answer-text').textContent = lesson.answer || '';
  editor.value = loadDraft(index) ?? lesson.starter;
  $('reset-db').hidden = lesson !== free;
  $('next').hidden = true;
  $('results').replaceChildren();
  if (ready) feedback(lesson.mutation
    ? '実行するたびに、初期データから採点します。'
    : 'SQLを入力して実行してください。');
  updateProgress();
}

function make(tag, content, className) {
  const element = document.createElement(tag);
  if (content !== undefined) element.textContent = content;
  if (className) element.className = className;
  return element;
}

function renderTables(tables, mutation) {
  const results = $('results');
  results.replaceChildren();
  tables.forEach(({ columns, rows }, index) => {
    const wrapper = make('div', undefined, 'table-wrap');
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', `結果 ${index + 1}`);
    const table = make('table');
    table.append(make('caption', `${mutation ? '実行後の注文' : '結果 ' + (index + 1)} · ${rows.length} 行`));
    const headings = table.createTHead().insertRow();
    for (const name of columns) {
      const header = make('th', name);
      header.scope = 'col';
      headings.append(header);
    }
    const body = table.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      for (const value of values) {
        const display = value instanceof Uint8Array ? `BLOB (${value.length} バイト)` : String(value ?? 'NULL');
        row.append(make('td', display, value === null ? 'null' : ''));
      }
    }
    wrapper.append(table);
    results.append(wrapper);
  });
}

function workerFailed(message) {
  clearTimeout(timeout);
  worker.terminate();
  ready = false;
  busy = false;
  canRetry = true;
  feedback(message, 'error');
  controls();
}

function startWorker() {
  ready = false;
  busy = true;
  canRetry = false;
  controls();
  feedback('SQLiteを読み込んでいます…');
  worker = new Worker('worker.js?v=practice-history');
  worker.onerror = () => workerFailed('SQLiteを読み込めませんでした。再読み込みしてください。');
  worker.onmessage = ({ data }) => {
    clearTimeout(timeout);
    busy = false;
    if (data.ready) ready = true;
    if (data.error && !ready) {
      workerFailed('SQLiteを読み込めませんでした。再読み込みしてください。');
      return;
    }
    controls();
    if (data.ready) {
      feedback('SQLを入力して実行してください。');
      return;
    }
    if (data.rewrite) {
      applyRewrite(data.rewrite);
      return;
    }
    if (data.error) {
      feedback('実行エラー　' + data.error, 'error');
      return;
    }
    if (data.reset) {
      feedback('練習用データを初期化しました。');
      return;
    }
    renderTables(data.tables, allLessons[current].mutation);
    if (data.correct) {
      cleared.add(current);
      try {
        localStorage.setItem(progressKey, JSON.stringify([...cleared]));
      } catch {
        // Progress is still available during the current visit.
      }
      updateProgress();
      feedback('正解です！', 'correct');
      $('next').hidden = current >= lessons.length - 1;
    } else if (data.correct === false) {
      showGradeDifferences(data.differences);
      feedback('期待される結果と異なります。差分を手がかりに見直してください。');
    } else {
      feedback(data.tables.length ? 'SQLを実行しました。' : 'SQLを実行しました。表示する結果セットはありません。');
    }
  };
  timeout = setTimeout(() => workerFailed('SQLiteの読み込みがタイムアウトしました。再読み込みしてください。'), 15000);
  worker.postMessage({ action: 'start' });
}

function applyRewrite({ source, sql, changes, notes, mode, error }) {
  if (editor.value !== source) {
    rewriteFeedback('編集中のSQLを優先しました。書き換える場合は、ボタンを押し直してください。');
    return;
  }
  if (error) {
    rewriteFeedback('SQLを書き換えられませんでした。' + error);
    return;
  }
  const changed = sql !== source;
  if (changed) {
    editor.value = sql;
    saveDraft(sql);
    editor.focus();
  }
  const result = changes.length ? changes.join('、') + '。' :
    mode === 'format' ? (changed ? 'SQLを整形しました。' : '整形による変更はありません。') :
      (changed ? '対応する変換はありませんでした。書式を整えました。' : '対応する変換はありませんでした。');
  rewriteFeedback(result + (notes.length ? ' ' + notes.join('。') + '。' : ''), changed ? { source, sql } : undefined);
}

function rewriteEditor(mode) {
  if (busy || !ready) return;
  const sql = editor.value;
  if (!sql.trim()) {
    rewriteFeedback('SQLを入力してください。');
    editor.focus();
    return;
  }
  closeSqlCompletion();
  busy = true;
  controls();
  rewriteFeedback('SQLを書き換えています…');
  timeout = setTimeout(() => {
    rewriteFeedback('SQLの書き換えがタイムアウトしました。');
    workerFailed('SQLiteを再読み込みしてください。');
  }, 10000);
  worker.postMessage({ action: 'rewrite', sql, mode, practice: allLessons[current] === free });
}

function execute(action) {
  if (busy || !ready) return;
  showGradeDifferences();
  closeSqlCompletion();
  $('results').replaceChildren();
  $('next').hidden = true;
  busy = true;
  controls();
  feedback(action.action === 'reset' ? '初期化中…' : '実行中…');
  timeout = setTimeout(() => workerFailed('実行時間の上限を超えました。SQLiteを再読み込みすると、フリー演習のデータが初期化されます。'), 4000);
  worker.postMessage(action);
}

function run() {
  if (canRetry) {
    startWorker();
    return;
  }
  const sql = editor.value.trim();
  if (!sql) {
    feedback('SQLを入力してください。', 'error');
    editor.focus();
    return;
  }
  const lesson = allLessons[current];
  execute({
    sql, practice: lesson === free, oracle: lesson === oracle, answer: lesson.answer,
    mutation: lesson.mutation, ordered: lesson.ordered, exercise: lesson.exercise
  });
}

menuOrder.forEach(index => {
  const lesson = allLessons[index];
  const button = make('button');
  button.type = 'button';
  const number = make('span', index < lessons.length ? String(index + 1).padStart(2, '0') : '–', 'num');
  number.setAttribute('aria-hidden', 'true');
  button.append(number, make('span', lesson.title), make('span', undefined, 'check'));
  button.addEventListener('click', () => { if (!busy || !ready) selectLesson(index); });
  $('lessons').append(button);
  const option = make('option', lesson.title);
  option.value = index;
  $('lesson-select').append(option);
});
$('lesson-select').addEventListener('change', event => {
  if (!busy || !ready) selectLesson(Number(event.target.value));
  else event.target.value = current;
});
editor.addEventListener('input', () => {
  saveDraft(editor.value);
  rewriteFeedback();
});
editor.addEventListener('keydown', event => {
  const runWithEnter = event.key === 'Enter' && (event.ctrlKey || event.metaKey);
  const runWithAltE = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
    (event.code === 'KeyE' || event.key.toLowerCase() === 'e');
  if (!event.isComposing && (runWithEnter || runWithAltE)) {
    event.preventDefault();
    if (!runButton.disabled) run();
  }
});
$('use-answer').addEventListener('click', () => {
  rewriteFeedback();
  editor.value = allLessons[current].answer;
  saveDraft(editor.value);
  editor.focus();
});
$('oracle-functions').addEventListener('click', () => {
  rewriteFeedback();
  editor.value = oracleFunctions;
  saveDraft(editor.value);
  editor.focus();
});
$('oracle-join').addEventListener('click', () => {
  rewriteFeedback();
  editor.value = oracle.starter;
  saveDraft(editor.value);
  editor.focus();
});
$('restore').addEventListener('click', () => {
  rewriteFeedback();
  saveDraft();
  editor.value = allLessons[current].starter;
  editor.focus();
});
$('next').addEventListener('click', () => {
  selectLesson(current + 1);
  editor.focus();
});
$('reset-db').addEventListener('click', () => execute({ action: 'reset' }));
for (const button of rewriteButtons) {
  button.addEventListener('click', () => rewriteEditor(button.dataset.sqlRewrite));
}
$('undo-rewrite').addEventListener('click', () => {
  if (!rewriteUndo || editor.value !== rewriteUndo.sql) return;
  editor.value = rewriteUndo.source;
  saveDraft(editor.value);
  rewriteFeedback('書き換え前のSQLに戻しました。');
  editor.focus();
});
runButton.addEventListener('click', run);
selectLesson(current);
startWorker();
