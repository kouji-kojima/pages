importScripts('vendor/sql-wasm.js');

const seed = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE customers (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    region TEXT NOT NULL
  );
  CREATE TABLE opportunities (
    id INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    title TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount >= 0),
    stage TEXT NOT NULL
  );
  INSERT INTO customers VALUES
    (1, '青葉製作所', '東日本'), (2, '桜電機', '東日本'),
    (3, '若葉工業', '西日本'), (4, '南風設備', '西日本'),
    (5, '白波商事', '西日本'), (6, 'ひかり化学', '東日本');
  INSERT INTO opportunities VALUES
    (101, 1, '設備監視', 480, '受注'),
    (102, 1, '保守契約', 120, '提案中'),
    (103, 2, '制御盤更新', 350, '受注'),
    (104, 2, 'センサー導入', 150, '失注'),
    (105, 3, 'ポンプ交換', 280, '提案中'),
    (106, 3, '計測システム', 550, '提案中'),
    (107, 4, '遠隔監視', 350, '受注'),
    (108, 4, '点検サービス', 95, '失注'),
    (109, 5, '部品の予備手配', 60, '提案中');
`;

const rowLimit = 200;
const resultLimit = 12;
let SQL;
let sandbox;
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
    SELECT * FROM customers ORDER BY id;
    SELECT * FROM opportunities ORDER BY id;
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

function checkLesson({ sql, answer, mutation, ordered }) {
  const database = createDatabase();
  const reference = createDatabase();
  try {
    if (!mutation) database.run('PRAGMA query_only = ON;');
    const tables = readStatements(database, sql);
    const expected = readStatements(reference, answer);
    const correct = mutation
      ? sameRows(state(database), state(reference), true) &&
        readStatements(database, 'PRAGMA foreign_key_check;')[0].rows.length === 0
      : sameRows(tables, expected, ordered);
    return {
      correct,
      tables: mutation
        ? readStatements(database, 'SELECT * FROM opportunities ORDER BY id;')
        : tables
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
    } else if (data.practice) {
      const tables = readStatements(sandbox, data.sql);
      self.postMessage({ tables });
    } else {
      self.postMessage(checkLesson(data));
    }
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
