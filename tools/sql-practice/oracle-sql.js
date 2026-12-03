function oracleNull(value) {
  return value === '' ? null : value;
}

function oracleDecode(value, ...choices) {
  if (choices.length < 2) throw new Error('DECODE には式、検索値、結果が必要です。');
  const fallback = choices.length % 2 ? choices.pop() : null;
  const searchType = typeof choices[0];
  const resultType = typeof choices[1] === 'number' ? 'number' : 'string';
  const convert = (input, type) => {
    const normalized = oracleNull(input);
    if (normalized === null) return null;
    if (type !== 'number') return String(normalized);
    const number = typeof normalized === 'string' && !normalized.trim() ? NaN : Number(normalized);
    if (!Number.isFinite(number)) throw new Error('DECODE の値を数値に変換できません。');
    return number;
  };
  const target = convert(value, searchType);
  for (let index = 0; index < choices.length; index += 2) {
    if (target === convert(choices[index], searchType)) return convert(choices[index + 1], resultType);
  }
  return convert(fallback, resultType);
}

function enableOracleSyntax(database) {
  database.run("CREATE TEMP VIEW DUAL AS SELECT 'X' AS DUMMY;");
  database.create_function('NVL', (value, fallback) => oracleNull(value) ?? oracleNull(fallback));
  // sql.js forwards the callback's arity to SQLite. SQLite uses -1 for variadic functions.
  Object.defineProperty(oracleDecode, 'length', { value: -1 });
  database.create_function('DECODE', oracleDecode);
}

function markedColumns(tokens) {
  return tokens.filter((token, index) =>
    token.text === '(' && tokens[index + 1]?.text === '+' && tokens[index + 2]?.text === ')');
}

function splitOracleTokens(tokens, separator) {
  const groups = [[]];
  for (const token of tokens) {
    if (token.depth === 0 && token.word === separator) groups.push([]);
    else groups.at(-1).push(token);
  }
  return groups;
}

function rewriteOracleOuterJoin(sql, tokens, markers) {
  const unsupported = new Error('外部結合 (+) は、2表のカンマ区切りと、AND でつないだ単純な WHERE 条件に対応しています。結合列は表名または別名で修飾してください。');
  const from = tokens.findIndex(token => token.depth === 0 && token.word === 'FROM');
  const where = tokens.findIndex(token => token.depth === 0 && token.word === 'WHERE');
  if (from < 0 || where <= from) throw unsupported;

  const tail = tokens.findIndex((token, index) => index > where && token.depth === 0 &&
    ['GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'FETCH', 'FOR', 'WINDOW', 'UNION', 'INTERSECT', 'EXCEPT', ';'].includes(token.word));
  const end = tail < 0 ? tokens.length : tail;
  const tableGroups = splitOracleTokens(tokens.slice(from + 1, where), ',');
  const conditions = tokens.slice(where + 1, end);
  if (tableGroups.length !== 2 || tokens.some(token => token.depth === 0 && ['UNION', 'INTERSECT', 'EXCEPT'].includes(token.word)) ||
      conditions.some(token => token.depth === 0 && ['OR', 'BETWEEN', 'CASE'].includes(token.word))) throw unsupported;

  const identifier = '[A-Za-z_][A-Za-z0-9_$#]*';
  const tablePattern = new RegExp('^(' + identifier + ')(?: (?:AS )?(' + identifier + '))?$', 'i');
  const tables = tableGroups.map(group => tablePattern.exec(group.map(token => token.text).join(' ')));
  if (tables.some(table => !table)) throw unsupported;
  const aliases = tables.map(table => (table[2] || table[1]).toUpperCase());
  if (aliases[0] === aliases[1]) throw unsupported;
  const columnPattern = new RegExp('^(' + identifier + ') \\. ' + identifier + '( \\( \\+ \\))?$', 'i');
  const literalPattern = /^(?:'(?:''|[^'])*'|(?:[-+] )?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|NULL)$/i;
  const joins = [];
  const filters = [];
  let optionalTable;
  let linksTables = false;
  let markersHandled = 0;
  for (const group of splitOracleTokens(conditions, 'AND')) {
    if (!group.length) throw unsupported;
    const source = sql.slice(group[0].start, group.at(-1).end);
    const groupMarkers = markedColumns(group);
    if (!groupMarkers.length) {
      filters.push(source);
      continue;
    }
    const operands = splitOracleTokens(group, '=').map(part => part.map(token => token.text).join(' '));
    if (operands.length !== 2 || groupMarkers.length !== 1) throw unsupported;
    const columns = operands.map(operand => columnPattern.exec(operand));
    const markedIndex = columns.findIndex(column => column?.[2]);
    if (markedIndex < 0) throw unsupported;
    const optional = columns[markedIndex][1].toUpperCase();
    const other = columns[1 - markedIndex]?.[1].toUpperCase();
    if (!aliases.includes(optional) || (optionalTable && optionalTable !== optional) ||
        (other ? !aliases.includes(other) || optional === other : !literalPattern.test(operands[1 - markedIndex]))) throw unsupported;
    optionalTable = optional;
    linksTables ||= Boolean(other);
    const marker = groupMarkers[0];
    const markerEnd = group[group.indexOf(marker) + 2].end;
    joins.push(sql.slice(group[0].start, marker.start) + sql.slice(markerEnd, group.at(-1).end));
    markersHandled++;
  }
  if (!linksTables || markersHandled !== markers.length) throw unsupported;
  const joinType = optionalTable === aliases[1] ? 'LEFT' : 'RIGHT';
  const filterSql = filters.length ? '\nWHERE ' + filters.join('\nAND ') : '';
  return sql.slice(0, tokens[from].end) +
    ' ' + tables[0][0] + ' ' + joinType + ' JOIN ' + tables[1][0] +
    '\nON ' + joins.join('\nAND ') + filterSql + '\n' +
    (tail < 0 ? '' : sql.slice(tokens[tail].start));
}

function oracleSelectSuffix(tokens) {
  const top = tokens.filter(token => token.depth === 0 && token.word !== ';');
  const start = top.findIndex((token, index) =>
    (token.word === 'FOR' && top[index + 1]?.word === 'UPDATE') ||
    (token.word === 'FETCH' && ['FIRST', 'NEXT'].includes(top[index + 1]?.word)) ||
    (token.word === 'OFFSET' && /\d/.test(top[index + 1]?.word ?? '') && /^ROWS?$/.test(top[index + 2]?.word ?? '')));
  if (start < 0) return null;
  const clause = top.slice(start).map(token => token.word).join(' ');
  if (/^FOR UPDATE(?: NOWAIT| WAIT \d+| SKIP LOCKED)?$/.test(clause)) {
    return { kind: 'FOR UPDATE', start: top[start].start, replacement: '' };
  }
  const fetch = /^(?:OFFSET (\d+) ROWS? )?FETCH (?:FIRST|NEXT)(?: (\d+))? ROWS? ONLY$/.exec(clause);
  if (!fetch) throw new Error('対応している末尾の構文は FETCH FIRST … ROWS ONLY と FOR UPDATE です。');
  const [, offset, count = '1'] = fetch;
  return { kind: 'FETCH', start: top[start].start, replacement: 'LIMIT ' + count + (offset ? ' OFFSET ' + offset : '') };
}

function translateOracleSelect(sql, suffix) {
  let tokens = tokenizeSql(sql);
  if (!['SELECT', 'WITH'].includes(tokens[0]?.word) ||
      tokens.slice(0, -1).some(token => token.text === ';' && token.depth === 0)) {
    throw new Error('Oracle構文で検索する場合は、SELECT 文を1つ入力してください。');
  }
  suffix ??= oracleSelectSuffix(tokens);
  if (suffix) {
    sql = sql.slice(0, suffix.start) + '\n' + suffix.replacement;
    tokens = tokenizeSql(sql);
  }
  const markers = markedColumns(tokens);
  if (markers.length) {
    sql = rewriteOracleOuterJoin(sql, tokens, markers);
    tokens = tokenizeSql(sql);
  }
  const sysdates = tokens.filter((token, index) => token.word === 'SYSDATE' &&
    !['AS', '.'].includes(tokens[index - 1]?.word) && !['.', '('].includes(tokens[index + 1]?.text));
  for (const token of sysdates.reverse()) {
    sql = sql.slice(0, token.start) + "datetime('now', 'localtime')" + sql.slice(token.end);
  }
  return sql;
}
