importScripts('vendor/sql-wasm.js', 'sql-tokens.js?v=1', 'oracle-sql.js?v=4', 'oracle-practice.js?v=1', 'sql-rewrite.js?v=1');

const seed = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE MST_CUSTOMER (
    customer_id INTEGER PRIMARY KEY,
    customer_name TEXT NOT NULL
  );
  CREATE TABLE MST_PRODUCT (
    product_id INTEGER PRIMARY KEY,
    product_name TEXT NOT NULL,
    price INTEGER NOT NULL CHECK (price >= 0)
  );
  CREATE TABLE TBL_ORDER (
    order_id INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES MST_CUSTOMER(customer_id),
    product_id INTEGER NOT NULL REFERENCES MST_PRODUCT(product_id),
    quantity INTEGER NOT NULL CHECK (quantity > 0)
  );

  INSERT INTO MST_CUSTOMER (customer_id, customer_name) VALUES
    (1, '青葉製作所'), (2, '桜電機'), (3, '若葉工業'),
    (4, '南風設備'), (5, '白波商事'), (6, 'ひかり化学');
  INSERT INTO MST_PRODUCT (product_id, product_name, price) VALUES
    (1, 'ノートPC', 120000), (2, 'モニター', 28000),
    (3, 'キーボード', 6500), (4, 'マウス', 3500),
    (5, 'USBハブ', 4800);
  INSERT INTO TBL_ORDER (order_id, customer_id, product_id, quantity) VALUES
    (101, 1, 1, 2), (102, 1, 2, 5), (103, 2, 2, 3),
    (104, 2, 3, 10), (105, 3, 3, 4), (106, 3, 4, 10),
    (107, 4, 1, 1), (108, 4, 4, 3), (109, 5, 5, 5);
`;

const rowLimit = 200;
const resultLimit = 12;
let SQL;
let sandbox;
let oracleSearch;
let pristine;

function createDatabase() {
  const database = new SQL.Database(pristine);
  database.run('PRAGMA foreign_keys = ON;');
  return database;
}

function readStatements(database, sql) {
  const tables = [];
  const statements = database.iterateStatements(sql);
  try {
    for (const statement of statements) {
      const columns = statement.getColumnNames();
      const rows = [];
      while (statement.step()) {
        if (rows.length === rowLimit) {
          throw new Error('表示できるのは200行までです。WHERE や LIMIT で絞り込んでください。');
        }
        rows.push(statement.get());
      }
      if (columns.length > 0) {
        if (tables.length === resultLimit) {
          throw new Error('一度に表示できる結果は12件までです。SQLを分けて実行してください。');
        }
        tables.push({ columns, rows });
      }
    }
  } finally {
    statements.return?.();
  }
  return tables;
}

function state(database) {
  const catalog = readStatements(database, `
    SELECT type, name, tbl_name, sql FROM sqlite_schema
    WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name;
  `);
  const data = readStatements(database, `
    SELECT * FROM MST_CUSTOMER ORDER BY customer_id;
    SELECT * FROM MST_PRODUCT ORDER BY product_id;
    SELECT * FROM TBL_ORDER ORDER BY order_id;
  `);
  return [...catalog, ...data];
}

function sameRows(actual, expected, ordered) {
  if (actual.length !== expected.length) return false;
  return actual.every((table, index) => {
    const target = expected[index];
    if (table.columns.length !== target.columns.length || table.rows.length !== target.rows.length) return false;
    const entries = rows => rows.map(row => JSON.stringify(row));
    const actualRows = entries(table.rows);
    const expectedRows = entries(target.rows);
    if (!ordered) {
      actualRows.sort();
      expectedRows.sort();
    }
    return actualRows.every((row, rowIndex) => row === expectedRows[rowIndex]);
  });
}

function describeDifference(actual, expected, ordered, names = []) {
  if (actual.length !== expected.length) {
    return [`結果セットは期待値が ${expected.length} 個、実際は ${actual.length} 個です。`];
  }
  const differences = [];
  actual.forEach((table, index) => {
    const target = expected[index];
    const label = names[index] ?? `結果 ${index + 1}`;
    if (table.columns.length !== target.columns.length) {
      differences.push(`${label}の列数は期待値が ${target.columns.length} 列、実際は ${table.columns.length} 列です。`);
      return;
    }
    const remaining = new Map();
    for (const row of target.rows) {
      const key = JSON.stringify(row);
      remaining.set(key, (remaining.get(key) ?? 0) + 1);
    }
    let extra = 0;
    const extraOrders = new Set();
    const orderColumn = table.columns.findIndex(column => column.toLowerCase() === 'order_id');
    for (const row of table.rows) {
      const key = JSON.stringify(row);
      const count = remaining.get(key) ?? 0;
      if (count > 0) remaining.set(key, count - 1);
      else {
        extra++;
        if (orderColumn >= 0 && extraOrders.size < 3) extraOrders.add(row[orderColumn]);
      }
    }
    const missing = [...remaining.values()].reduce((sum, count) => sum + count, 0);
    if (table.rows.length !== target.rows.length) {
      differences.push(`${label}の行数は期待値が ${target.rows.length} 行、実際は ${table.rows.length} 行です。`);
    }
    if (missing || extra) {
      const parts = [];
      if (missing) parts.push(`不足している行が ${missing} 件`);
      if (extra) parts.push(`期待値にない行が ${extra} 件`);
      const example = extraOrders.size ? ` 対象外の行の注文IDの例は ${[...extraOrders].join('、')} です。` : '';
      differences.push(`${label}に${parts.join('、')}あります。${example} 絞り込み条件や集計を確認してください。`);
    } else if (ordered && !sameRows([table], [target], true)) {
      differences.push(`${label}は行の内容が合っています。ORDER BY の列と昇順・降順を確認してください。`);
    }
  });
  return differences;
}

function checkLesson({ sql, answer, mutation, ordered, exercise }) {
  const database = createDatabase();
  const reference = createDatabase();
  try {
    enableOracleSyntax(database);
    enableOracleSyntax(reference);
    if (!mutation) database.run('PRAGMA query_only = ON;');
    const actual = runPracticeAnswer(database, sql, exercise);
    const expected = runPracticeAnswer(reference, answer, exercise);
    const requiredKind = { truncate: 'TRUNCATE', lock: 'FOR UPDATE', fetch: 'FETCH' }[exercise];
    const transactionKinds = result => result.kinds.filter(kind =>
      !['BEGIN', 'SELECT', 'WITH', 'FOR UPDATE', 'FETCH'].includes(kind));
    const matchesCommands = transactionExercises.has(exercise)
      ? JSON.stringify(transactionKinds(actual)) === JSON.stringify(transactionKinds(expected))
      : !requiredKind || actual.kinds.includes(requiredKind);
    const matchesStages = actual.stages.length === expected.stages.length &&
      actual.stages.every((stage, index) => sameRows(stage, expected.stages[index], true));
    const actualResult = mutation ? state(database) : actual.tables;
    const expectedResult = mutation ? state(reference) : expected.tables;
    const foreignKeysValid = !mutation || readStatements(database, 'PRAGMA foreign_key_check;')[0].rows.length === 0;
    const matchesResult = sameRows(actualResult, expectedResult, mutation || ordered);
    const differences = [];
    if (!matchesCommands) differences.push('問題で指定されたSQLの構文や実行順序を確認してください。');
    if (!matchesStages) differences.push('処理途中のデータが期待値と異なります。更新・削除する対象や処理順序を確認してください。');
    if (!foreignKeysValid) differences.push('外部キーの参照先が存在するか確認してください。');
    if (!matchesResult) {
      const tables = mutation ? ['テーブル定義', 'MST_CUSTOMER', 'MST_PRODUCT', 'TBL_ORDER'] : [];
      differences.push(...describeDifference(actualResult, expectedResult, mutation || ordered, tables));
    }
    return {
      correct: matchesCommands && matchesStages && matchesResult && foreignKeysValid,
      differences: differences.slice(0, 4),
      tables: mutation
        ? readStatements(database, 'SELECT * FROM TBL_ORDER ORDER BY order_id;')
        : actual.tables
    };
  } finally {
    database.close();
    reference.close();
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.action === 'start') {
      SQL = await initSqlJs({ locateFile: file => 'vendor/' + file });
      const original = new SQL.Database();
      original.run(seed);
      pristine = original.export();
      original.close();
      sandbox = createDatabase();
      self.postMessage({ ready: true });
    } else if (data.action === 'reset') {
      sandbox.close();
      sandbox = createDatabase();
      self.postMessage({ reset: true });
    } else if (data.action === 'rewrite') {
      const source = data.sql;
      const database = data.practice ? sandbox : createDatabase();
      try {
        if (!self.sqlFormatter) importScripts('vendor/sql-formatter-15.10.0.js');
        self.postMessage({ rewrite: { source, mode: data.mode, ...rewriteEditorSql(database, source, data.mode) } });
      } catch (error) {
        self.postMessage({ rewrite: { source, error: error.message || String(error) } });
      } finally {
        if (!data.practice) database.close();
      }
    } else if (data.oracle) {
      const sql = translateOracleSelect(data.sql);
      if (!oracleSearch) {
        oracleSearch = createDatabase();
        enableOracleSyntax(oracleSearch);
        oracleSearch.run('PRAGMA query_only = ON;');
      }
      self.postMessage({ tables: readStatements(oracleSearch, sql) });
    } else if (data.practice) {
      const tables = readStatements(sandbox, translateFreeRowLimits(data.sql));
      self.postMessage({ tables });
    } else {
      self.postMessage(checkLesson(data));
    }
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
