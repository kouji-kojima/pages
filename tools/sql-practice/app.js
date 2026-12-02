const lessons = [
  {
    topic: 'SELECT', title: '全件を取得',
    prompt: 'customers のすべての列と行を表示してください。',
    hint: '* はすべての列を表します。FROM の後ろにテーブル名を書きます。',
    starter: 'SELECT\nFROM customers;',
    answer: 'SELECT *\nFROM customers;'
  },
  {
    topic: 'WHERE', title: '条件で絞り込む',
    prompt: 'opportunities から「受注」の商談を抽出し、title、amount の順に表示してください。',
    hint: "WHERE stage = '受注' で条件を指定できます。文字列はシングルクォートで囲みます。",
    starter: 'SELECT title, amount\nFROM opportunities\n',
    answer: "SELECT title, amount\nFROM opportunities\nWHERE stage = '受注';"
  },
  {
    topic: 'ORDER BY', title: '金額順に並べる',
    prompt: 'opportunities の title と amount を金額の降順で表示してください。同額の場合は id の昇順に並べます。',
    hint: 'ORDER BY に複数の列を指定すると、左から順に並べ替えの条件として使われます。',
    starter: 'SELECT title, amount\nFROM opportunities\n',
    answer: 'SELECT title, amount\nFROM opportunities\nORDER BY amount DESC, id ASC;',
    ordered: true
  },
  {
    topic: 'JOIN', title: '商談に取引先名を付ける',
    prompt: 'すべての商談について、取引先名（customers.name）と商談名（opportunities.title）をこの順番で表示してください。',
    hint: 'JOIN の ON 句で customers.id と opportunities.customer_id を結びます。',
    starter: 'SELECT\nFROM opportunities AS o\nJOIN customers AS c ON ',
    answer: 'SELECT c.name, o.title\nFROM opportunities AS o\nJOIN customers AS c ON o.customer_id = c.id;'
  },
  {
    topic: 'GROUP BY', title: '受注金額を集計する',
    prompt: '受注した商談を取引先ごとに集計し、customer_id と amount の合計をこの順番で表示してください。',
    hint: 'WHERE で「受注」を抽出し、GROUP BY customer_id と SUM(amount) を使います。',
    starter: 'SELECT customer_id,\nFROM opportunities\n',
    answer: "SELECT customer_id, SUM(amount) AS total_amount\nFROM opportunities\nWHERE stage = '受注'\nGROUP BY customer_id;"
  },
  {
    topic: 'LEFT JOIN', title: '商談ゼロの取引先も出す',
    prompt: 'すべての取引先について、取引先名と商談件数をこの順番で表示してください。商談がない取引先は 0 件と表示します。',
    hint: 'customers を左に置き、COUNT(o.id) を使います。対応する商談がない行では o.id は NULL です。',
    starter: 'SELECT c.name,\nFROM customers AS c\n',
    answer: 'SELECT c.name, COUNT(o.id) AS opportunity_count\nFROM customers AS c\nLEFT JOIN opportunities AS o ON o.customer_id = c.id\nGROUP BY c.id, c.name;'
  },
  {
    topic: 'INSERT', title: '新しい商談を登録する',
    prompt: 'opportunities に ID 110、取引先ID 6、商談名「画像検査」、金額 240 万円、フェーズ「提案中」の商談を追加してください。',
    hint: 'INSERT INTO の後にテーブル名と列名を書き、VALUES に同じ順番で値を指定します。',
    starter: 'INSERT INTO opportunities (id, customer_id, title, amount, stage)\nVALUES (',
    answer: "INSERT INTO opportunities (id, customer_id, title, amount, stage)\nVALUES (110, 6, '画像検査', 240, '提案中');",
    mutation: true
  },
  {
    topic: 'UPDATE', title: '商談を受注に更新する',
    prompt: '商談ID 105 のフェーズ（stage）を「受注」に更新してください。',
    hint: 'SET で新しい値を指定し、WHERE で id = 105 に絞ります。',
    starter: 'UPDATE opportunities\nSET ',
    answer: "UPDATE opportunities\nSET stage = '受注'\nWHERE id = 105;",
    mutation: true
  },
  {
    topic: 'DELETE', title: '指定された商談を削除する',
    prompt: 'opportunities から商談ID 108 の行を削除してください。',
    hint: 'DELETE FROM に続けて、WHERE id = 108 で対象を指定します。',
    starter: 'DELETE FROM opportunities\n',
    answer: 'DELETE FROM opportunities\nWHERE id = 108;',
    mutation: true
  }
];
const free = { topic: 'フリー演習', title: '自由にSQLを試す', prompt: '練習用データに対して自由にSQLを実行できます。変更したデータはこの画面を開いている間保持されます。', starter: 'SELECT * FROM opportunities;' };
const allLessons = [...lessons, free];
const progressKey = 'sql-practice-progress-v1';
const $ = id => document.getElementById(id);
const editor = $('sql');
const runButton = $('run');
const drafts = new Map();
let cleared = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(progressKey) || '[]');
  if (Array.isArray(saved)) cleared = new Set(saved.filter(i => Number.isInteger(i) && i >= 0 && i < lessons.length));
} catch {
  // The practice room also works when browser storage is blocked.
}

let current = 0;
let worker;
let timeout;
let ready = false;
let busy = true;
let canRetry = false;

function feedback(message, state = '') {
  $('feedback').textContent = message;
  $('feedback').dataset.state = state;
}

function controls() {
  runButton.disabled = busy || (!ready && !canRetry);
  runButton.textContent = canRetry ? 'SQLiteを再読み込み' : 'SQLを実行';
  $('reset-db').disabled = busy || !ready;
}

function updateProgress() {
  $('progress').textContent = `${cleared.size} / ${lessons.length} 問クリア`;
  $('completed').hidden = !cleared.has(current);
  for (const [index, button] of Array.from($('lessons').children).entries()) {
    button.setAttribute('aria-current', String(index === current));
    const check = button.querySelector('.check');
    check.textContent = cleared.has(index) ? '✓' : '';
    check.setAttribute('aria-label', cleared.has(index) ? 'クリア済み' : '');
    $('lesson-select').options[index].textContent =
      `${index < lessons.length ? index + 1 + '. ' : ''}${allLessons[index].title}${cleared.has(index) ? ' ✓' : ''}`;
  }
}

function selectLesson(index) {
  current = index;
  const lesson = allLessons[index];
  $('lesson-select').value = index;
  $('topic').textContent = lesson.topic;
  $('lesson-title').textContent = lesson.title;
  $('prompt').textContent = lesson.prompt;
  $('help').hidden = lesson === free;
  $('hint').open = false;
  $('answer').open = false;
  $('hint-text').textContent = lesson.hint || '';
  $('answer-text').textContent = lesson.answer || '';
  editor.value = drafts.get(index) ?? lesson.starter;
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
    table.append(make('caption', `${mutation ? '実行後の商談' : '結果 ' + (index + 1)} · ${rows.length} 行`));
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
  worker = new Worker('worker.js');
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
      feedback('期待される結果と異なります。問題文とヒントを確認して、もう一度試してください。');
    } else {
      feedback(data.tables.length ? 'SQLを実行しました。' : 'SQLを実行しました。表示する結果セットはありません。');
    }
  };
  timeout = setTimeout(() => workerFailed('SQLiteの読み込みがタイムアウトしました。再読み込みしてください。'), 15000);
  worker.postMessage({ action: 'start' });
}

function execute(action) {
  if (busy || !ready) return;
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
  execute({ sql, practice: lesson === free, answer: lesson.answer, mutation: lesson.mutation, ordered: lesson.ordered });
}

allLessons.forEach((lesson, index) => {
  const button = make('button');
  button.type = 'button';
  const number = make('span', index === lessons.length ? '–' : String(index + 1).padStart(2, '0'), 'num');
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
editor.addEventListener('input', () => drafts.set(current, editor.value));
editor.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
    event.preventDefault();
    if (!runButton.disabled) run();
  }
});
$('use-answer').addEventListener('click', () => {
  editor.value = allLessons[current].answer;
  drafts.set(current, editor.value);
  editor.focus();
});
$('restore').addEventListener('click', () => {
  drafts.delete(current);
  editor.value = allLessons[current].starter;
  editor.focus();
});
$('next').addEventListener('click', () => {
  selectLesson(current + 1);
  editor.focus();
});
$('reset-db').addEventListener('click', () => execute({ action: 'reset' }));
runButton.addEventListener('click', run);
selectLesson(0);
startWorker();
