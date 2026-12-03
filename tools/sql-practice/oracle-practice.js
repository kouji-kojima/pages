const practiceIdentifier = /^[A-Z_][A-Z0-9_$#]*$/i;
const transactionExercises = new Set(['commit', 'rollback', 'savepoint']);
const supportedDml = new Set(['INSERT', 'UPDATE', 'DELETE']);

function practiceStatements(sql) {
  return splitOracleTokens(tokenizeSql(sql), ';').filter(group => group.length)
    .map(group => sql.slice(group[0].start, group.at(-1).end));
}

function translatePracticeStatement(sql) {
  const tokens = tokenizeSql(sql);
  const words = tokens.map(token => token.word);
  const [head, next] = words;
  if (head === 'SELECT' || head === 'WITH') {
    const suffix = oracleSelectSuffix(tokens);
    return { kind: suffix?.kind ?? head, text: translateOracleSelect(sql, suffix) };
  }
  if (head === 'TRUNCATE') {
    if (words.length !== 3 || next !== 'TABLE' || !practiceIdentifier.test(words[2])) {
      throw new Error('TRUNCATE TABLE に続けて練習用の表名を指定してください。');
    }
    return { kind: 'TRUNCATE', text: 'DELETE FROM ' + words[2] };
  }
  if (head === 'COMMIT' || head === 'ROLLBACK') {
    const clause = tokens[next === 'WORK' ? 2 : 1];
    const kind = head === 'ROLLBACK' && clause?.word === 'TO' ? 'ROLLBACK TO' : head;
    return { kind, text: clause ? head + ' ' + sql.slice(clause.start) : head };
  }
  if (head === 'UPDATE' || head === 'DELETE') {
    const hasFrom = head === 'DELETE' && next === 'FROM';
    // Oracle accepts DELETE without FROM and accepts a bare target alias in DML.
    const target = hasFrom ? 2 : 1;
    const alias = words[target + 1];
    const boundary = words[target + 2];
    if (practiceIdentifier.test(alias ?? '') &&
        ((head === 'UPDATE' && boundary === 'SET') ||
          (head === 'DELETE' && ['WHERE', 'RETURNING', undefined].includes(boundary)))) {
      sql = sql.slice(0, tokens[target + 1].start) + 'AS ' + sql.slice(tokens[target + 1].start);
    }
    if (head === 'DELETE' && !hasFrom) sql = 'DELETE FROM ' + sql.slice(tokens[0].end);
  }
  return { kind: head, text: sql };
}

function runPracticeStatements(database, sql, exercise) {
  const statements = practiceStatements(sql).map(translatePracticeStatement);
  const transaction = transactionExercises.has(exercise);
  if (transaction && statements[0]?.kind !== 'BEGIN') database.run('BEGIN');
  const stages = [];
  const tables = [];
  for (const { kind, text } of statements) {
    if (transaction && (kind === 'COMMIT' || kind.startsWith('ROLLBACK'))) stages.push(state(database));
    tables.push(...readStatements(database, text));
    if (tables.length > resultLimit) {
      throw new Error('一度に表示できる結果は12件までです。SQLを分けて実行してください。');
    }
  }
  return { tables, stages, kinds: statements.map(statement => statement.kind) };
}

function parsePracticeBlock(sql, exercise) {
  for (const token of tokenizeSql(sql, true).filter(token => token.comment).reverse()) {
    sql = sql.slice(0, token.start) + ' ' + sql.slice(token.end);
  }
  const block = sql.trim().replace(/;\s*\/\s*$/, ';');
  if (exercise === 'block') {
    const match = /^BEGIN\b([\s\S]+)\bEND\s*;$/i.exec(block);
    if (!match) throw new Error('BEGIN ... END; の無名ブロックを入力してください。');
    return { body: practiceStatements(match[1]) };
  }

  const header = /^CREATE\s+(?:OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\s+(\w+)\s*\(([^()]*)\)\s*(RETURN\s+(?:NUMBER|INTEGER)\s+)?(?:IS|AS)\s+BEGIN\b([\s\S]+)\bEND(?:\s+(\w+))?\s*;$/i.exec(block);
  const expectedName = exercise === 'function' ? 'FN_ORDER_TOTAL' : 'PR_UPDATE_QUANTITY';
  if (!header || header[1].toLowerCase() !== exercise || header[2].toUpperCase() !== expectedName ||
      Boolean(header[4]) !== (exercise === 'function') || (header[6] && header[6].toUpperCase() !== expectedName)) {
    throw new Error('指定の名前、数値引数2つ、BEGIN ... END; を含む定義を入力してください。');
  }
  const parameters = header[3].split(',').map(parameter =>
    /^\s*([A-Z_][A-Z0-9_$#]*)\s+(?:IN\s+)?(?:NUMBER|INTEGER)\s*$/i.exec(parameter)?.[1].toUpperCase());
  if (parameters.length !== 2 || !parameters.every(Boolean) || parameters[0] === parameters[1]) {
    throw new Error('異なる名前の数値引数を2つ指定してください。');
  }
  return { body: practiceStatements(header[5]), parameters };
}

function bindPracticeArguments(sql, parameters, values) {
  const bindings = {};
  const tokens = tokenizeSql(sql);
  for (let index = tokens.length - 1; index >= 0; index--) {
    const token = tokens[index];
    const parameter = parameters.indexOf(token.word);
    if (parameter < 0 || tokens[index - 1]?.text === '.') continue;
    const key = '$arg' + parameter;
    bindings[key] = values[parameter];
    sql = sql.slice(0, token.start) + key + sql.slice(token.end);
  }
  return [sql, bindings];
}

function runPracticeBlock(database, sql, exercise) {
  const { body, parameters } = parsePracticeBlock(sql, exercise);
  if (exercise === 'function') {
    const expression = body.length === 1 && /^RETURN\s+([\s\S]+)/i.exec(body[0])?.[1];
    if (!expression) throw new Error('関数の BEGIN ... END; に RETURN 式を1つ指定してください。');
    const query = translateOracleSelect('SELECT (' + expression + ') AS result FROM DUAL');
    const rows = [[1200, 3], [99.5, 2], [42, 0], [null, 2]].map(args => {
      const [{ values }] = database.exec(...bindPracticeArguments(query, parameters, args));
      if (values.length !== 1 || values[0].length !== 1) throw new Error('関数は1つの値を返してください。');
      return [...args, values[0][0]];
    });
    return { tables: [{ columns: ['p_price', 'p_quantity', 'result'], rows }], stages: [], kinds: ['FUNCTION'] };
  }
  if (!body.length) throw new Error('ブロックの中にデータを操作するSQLを書いてください。');
  const statements = body.map(translatePracticeStatement);
  if (statements.some(statement => !supportedDml.has(statement.kind))) {
    throw new Error('この演習のブロック内では INSERT、UPDATE、DELETE を実行できます。');
  }
  const stages = [];
  for (const args of exercise === 'procedure' ? [[105, 12], [101, 7], [999, 2]] : [[]]) {
    for (const { text } of statements) database.run(...bindPracticeArguments(text, parameters ?? [], args));
    stages.push(state(database));
  }
  return { tables: [], stages, kinds: [exercise.toUpperCase(), ...statements.map(statement => statement.kind)] };
}

function runPracticeAnswer(database, sql, exercise) {
  return ['block', 'function', 'procedure'].includes(exercise)
    ? runPracticeBlock(database, sql, exercise)
    : runPracticeStatements(database, sql, exercise);
}
