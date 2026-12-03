const lessons = [
  {
    topic: "SELECT",
    title: "顧客を全件表示する",
    prompt: "MST_CUSTOMER のすべての列と行を表示してください。",
    hint: "* はすべての列を表します。FROM の後ろにテーブル名を書きます。",
    starter: "SELECT\nFROM MST_CUSTOMER;",
    answer: "SELECT *\nFROM MST_CUSTOMER;"
  },
  {
    topic: "WHERE",
    title: "数量で注文を絞り込む",
    prompt: "数量が5以上の注文の order_id と quantity を、この順番で表示してください。",
    hint: "WHERE quantity >= 5 で絞り込めます。",
    starter: "SELECT order_id, quantity\nFROM TBL_ORDER\n",
    answer: "SELECT order_id, quantity\nFROM TBL_ORDER\nWHERE quantity >= 5;"
  },
  {
    topic: "ORDER BY",
    title: "単価順に商品を並べる",
    prompt: "商品名と単価を、単価の降順で表示してください。同額の場合は product_id の昇順に並べます。",
    hint: "ORDER BY に複数の列を指定すると、左から順に並べ替えの条件として使われます。",
    starter: "SELECT product_name, price\nFROM MST_PRODUCT\n",
    answer: "SELECT product_name, price\nFROM MST_PRODUCT\nORDER BY price DESC, product_id ASC;",
    ordered: true
  },
  {
    topic: "JOIN",
    title: "注文に顧客名と商品名を付ける",
    prompt: "すべての注文について、顧客名、商品名、数量をこの順番で表示してください。",
    hint: "ON 句で、注文と顧客を customer_id、注文と商品を product_id でそれぞれ結びます。",
    starter: "SELECT\nFROM TBL_ORDER AS o\nJOIN MST_CUSTOMER AS c ON \nJOIN MST_PRODUCT AS p ON ",
    answer: "SELECT c.customer_name, p.product_name, o.quantity\nFROM TBL_ORDER AS o\nJOIN MST_CUSTOMER AS c ON o.customer_id = c.customer_id\nJOIN MST_PRODUCT AS p ON o.product_id = p.product_id;"
  },
  {
    topic: "GROUP BY",
    title: "顧客別の注文金額を集計する",
    prompt: "注文した顧客ごとに、顧客IDと注文金額の合計（単価 × 数量、円）を、この順番で表示してください。",
    hint: "MST_PRODUCT と JOIN し、SUM(p.price * o.quantity) と GROUP BY o.customer_id を使います。",
    starter: "SELECT o.customer_id,\nFROM TBL_ORDER AS o\nJOIN MST_PRODUCT AS p ON o.product_id = p.product_id\n",
    answer: "SELECT o.customer_id, SUM(p.price * o.quantity) AS total_amount\nFROM TBL_ORDER AS o\nJOIN MST_PRODUCT AS p ON o.product_id = p.product_id\nGROUP BY o.customer_id;"
  },
  {
    topic: "LEFT JOIN",
    title: "注文ゼロの顧客も出す",
    prompt: "すべての顧客について、顧客名と注文件数をこの順番で表示してください。注文がない顧客は0件と表示します。",
    hint: "MST_CUSTOMER を左に置き、COUNT(o.order_id) を使います。対応する注文がない行では o.order_id は NULL です。",
    starter: "SELECT c.customer_name,\nFROM MST_CUSTOMER AS c\n",
    answer: "SELECT c.customer_name, COUNT(o.order_id) AS order_count\nFROM MST_CUSTOMER AS c\nLEFT JOIN TBL_ORDER AS o ON c.customer_id = o.customer_id\nGROUP BY c.customer_id, c.customer_name;"
  },
  {
    topic: "INSERT",
    title: "新しい注文を登録する",
    prompt: "注文ID 110、顧客ID 6、商品ID 2、数量 2 の注文を追加してください。",
    hint: "INSERT INTO の後にテーブル名と列名を書き、VALUES に同じ順番で値を指定します。顧客IDと商品IDはマスタに存在する必要があります。",
    starter: "INSERT INTO TBL_ORDER (order_id, customer_id, product_id, quantity)\nVALUES (",
    answer: "INSERT INTO TBL_ORDER (order_id, customer_id, product_id, quantity)\nVALUES (110, 6, 2, 2);",
    mutation: true
  },
  {
    topic: "UPDATE",
    title: "注文の数量を変更する",
    prompt: "注文ID 105 の数量を 8 に変更してください。",
    hint: "SET に新しい数量を書き、WHERE order_id = 105 で更新対象を絞ります。",
    starter: "UPDATE TBL_ORDER\nSET ",
    answer: "UPDATE TBL_ORDER\nSET quantity = 8\nWHERE order_id = 105;",
    mutation: true
  },
  {
    topic: "DELETE",
    title: "指定された注文を削除する",
    prompt: "注文ID 108 の行を削除してください。",
    hint: "DELETE FROM に続けて、WHERE order_id = 108 で対象を指定します。",
    starter: "DELETE FROM TBL_ORDER\n",
    answer: "DELETE FROM TBL_ORDER\nWHERE order_id = 108;",
    mutation: true
  }
];
const free = { topic: 'フリー演習', title: '自由にSQLを試す', prompt: '練習用データに対して自由にSQLを実行できます。変更したデータはこの画面を開いている間保持されます。', starter: 'SELECT * FROM TBL_ORDER;' };
const oracleFunctions = `SELECT NVL(NULL, '未登録') AS customer_name,
       DECODE(1, 1, '有効', '無効') AS status,
       SYSDATE AS run_time
FROM DUAL;`;
const oracle = {
  topic: 'Oracle構文',
  title: 'Oracle構文で検索',
  prompt: '初期データに対して SELECT を実行します。NVL、DECODE、SYSDATE（端末の現地時刻）、DUAL、2表間の外部結合 (+) に対応しています。SQLiteで動作する練習用の互換機能です。',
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
const practiceSchema = new Map(Array.from(document.querySelectorAll('.schema-grid details'), table => [
  table.querySelector('summary code').textContent.trim().toUpperCase(),
  Array.from(table.querySelectorAll('dt'), column => column.textContent.trim())
]));
const oracleSchema = new Map([...practiceSchema, ['DUAL', ['DUMMY']]]);
const closeSqlCompletion = bindSqlCompletion(editor, $('column-suggestions'), $('sql-ghost'), $('completion-announcement'),
  () => allLessons[current] === oracle ? oracleSchema : practiceSchema);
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

function selectLesson(index) {
  closeSqlCompletion();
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
  worker = new Worker('worker.js?v=column-completion');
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
  execute({ sql, practice: lesson === free, oracle: lesson === oracle, answer: lesson.answer, mutation: lesson.mutation, ordered: lesson.ordered });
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
editor.addEventListener('input', () => drafts.set(current, editor.value));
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
  editor.value = allLessons[current].answer;
  drafts.set(current, editor.value);
  editor.focus();
});
$('oracle-functions').addEventListener('click', () => {
  editor.value = oracleFunctions;
  drafts.set(current, editor.value);
  editor.focus();
});
$('oracle-join').addEventListener('click', () => {
  editor.value = oracle.starter;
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
