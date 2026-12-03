const rewriteName = /^(?:[A-Z_][A-Z0-9_$#]*|"(?:[^"]|"")+")$/i;
const fromEnds = new Set(['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'FETCH',
  'FOR', 'WINDOW', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS', 'CONNECT', 'START']);
const relationEnds = new Set([...fromEnds, 'JOIN', 'LEFT', 'RIGHT', 'FULL', 'INNER',
  'OUTER', 'CROSS', 'NATURAL', 'ON', 'USING', 'INDEXED', 'NOT']);
const ordinaryColumns = new Set(['order_id', 'customer_id', 'product_id', 'quantity',
  'customer_name', 'product_name', 'price']);

function applySqlEdits(sql, edits) {
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    sql = sql.slice(0, start) + text + sql.slice(end);
  }
  return sql;
}

function tokenText(sql, tokens) {
  return tokens.length ? sql.slice(tokens[0].start, tokens.at(-1).end) : '';
}

function identifierValue(token) {
  const name = token?.text ?? '';
  if (!rewriteName.test(name)) return '';
  return name.startsWith('"') ? name.slice(1, -1).replaceAll('""', '"') : name;
}

function simpleRelation(tokens) {
  const qualified = tokens[1]?.text === '.';
  const tableIndex = qualified ? 2 : 0;
  const table = identifierValue(tokens[tableIndex]);
  const schema = qualified ? identifierValue(tokens[0]) : '';
  const aliasToken = tokens[tableIndex + 1]?.word === 'AS' ? tokens[tableIndex + 2] : tokens[tableIndex + 1];
  const alias = identifierValue(aliasToken);
  if (!table || (qualified && !schema) || (tokens.length > tableIndex + 1 &&
      (!alias || aliasToken !== tokens.at(-1) || relationEnds.has(aliasToken.word)))) return null;
  return { table, schema, alias: alias || table };
}

function topSelect(sql) {
  const tokens = tokenizeSql(sql);
  if (!['SELECT', 'WITH'].includes(tokens[0]?.word)) return null;
  const top = tokens.filter(token => token.depth === 0);
  const select = top.findIndex(token => token.word === 'SELECT');
  if (select < 0) return null;
  const from = top.findIndex((token, index) => index > select && token.word === 'FROM');
  const end = top.findIndex((token, index) => index > from && fromEnds.has(token.word));
  return { tokens, top, select, from, end: end < 0 ? top.length : end };
}

function readRewriteColumns(database, relation) {
  if (!relation || (relation.schema && !['main', 'temp'].includes(relation.schema.toLowerCase()))) return [];
  const [{ values: tables } = {}] = database.exec(`
    SELECT schema, name FROM pragma_table_list
    WHERE schema IN ('main', 'temp') AND name = ? COLLATE NOCASE
      AND (? = '' OR schema = ? COLLATE NOCASE) AND type IN ('table', 'view', 'virtual')
    ORDER BY schema = 'temp' DESC LIMIT 1`,
  [relation.table, relation.schema, relation.schema]);
  if (!tables?.length) return [];
  const [[schema, name]] = tables;
  const [{ values } = {}] = database.exec(
    'SELECT name, type FROM pragma_table_xinfo(?, ?) WHERE hidden <> 1 ORDER BY cid', [name, schema]);
  return values ?? [];
}

function rewriteType(tokens, columns, relation) {
  const first = tokens[0];
  const value = tokens.length === 1 ? first?.text : '';
  if (!tokens.length) return '';
  if ((first.word === 'NULL' && tokens.length === 1) || value === "''") return 'null';
  if (/^'(?:''|[^'])*'$/.test(value)) return 'text';
  if (/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:E[+-]?[0-9]+)?$/i.test(value)) return 'number';
  if (['SUM', 'AVG', 'COUNT'].includes(first.word) && tokens[1]?.text === '(' && tokens.at(-1)?.text === ')') return 'number';
  const column = tokens.length === 1 ? identifierValue(first) :
    tokens.length === 3 && tokens[1].text === '.' &&
      identifierValue(first).toUpperCase() === relation?.alias.toUpperCase() ? identifierValue(tokens[2]) : '';
  const type = columns.find(([name]) => name.toUpperCase() === column.toUpperCase())?.[1].toUpperCase() ?? '';
  if (/^(INTEGER|INT|REAL|FLOAT|DOUBLE|NUMERIC|DECIMAL|NUMBER)\b/.test(type)) return 'number';
  if (/^(TEXT|CHAR|VARCHAR|NCHAR|NVARCHAR)\b/.test(type)) return 'text';
  return '';
}

function rewriteNullFunctions(sql, query, mode, relation, columns, changes, notes) {
  const edits = [];
  for (const [index, token] of query.tokens.entries()) {
    const name = token.word;
    if (query.tokens[index + 1]?.text !== '(' || query.tokens[index - 1]?.text === '.') continue;
    if (name === 'IFNULL') {
      edits.push({ start: token.start, end: token.end, text: 'COALESCE' });
      changes.add('IFNULL → COALESCE');
      continue;
    }
    if (mode !== 'standard' || !['NVL', 'DECODE'].includes(name)) continue;
    const open = query.tokens[index + 1];
    const close = query.tokens.findIndex((candidate, position) => position > index + 1 &&
      candidate.text === ')' && candidate.depth === open.depth);
    if (close < 0) continue;
    const args = query.tokens.slice(index + 2, close).reduce((groups, candidate) => {
      if (candidate.text === ',' && candidate.depth === open.depth + 1) groups.push([]);
      else groups.at(-1).push(candidate);
      return groups;
    }, [[]]);
    const types = args.map(arg => rewriteType(arg, columns, relation));
    const values = args.map((arg, i) => types[i] === 'null' ? 'NULL' : tokenText(sql, arg));
    let replacement;
    if (name === 'NVL' && args.length === 2 && types.every(Boolean) &&
        (types[0] === types[1] || types.includes('null'))) {
      const operands = values.map((value, i) =>
        types[i] === 'text' && !value.startsWith("'") ? "NULLIF(" + value + ", '')" : value);
      replacement = 'COALESCE(' + operands.join(', ') + ')';
    }
    if (name === 'DECODE' && args.length >= 3 && ['number', 'text'].includes(types[0]) &&
        (args[0].length === 1 || (args[0].length === 3 && args[0][1].text === '.'))) {
      const hasDefault = args.length % 2 === 0;
      const end = args.length - Number(hasDefault);
      const valid = args.slice(1).every((arg, i) => arg.length === 1 &&
        (/^(?:NULL|'.*'|[0-9].*)$/is.test(arg[0].text)) && types[i + 1]);
      if (valid && types[1] === types[0] && ['number','text'].includes(types[2]) &&
          types.slice(1).every((type, i) => type === 'null' || type === (i % 2 === 0 && i + 1 < end ? types[0] : types[2]))) {
        const value = types[0] === 'text' ? "NULLIF(" + values[0] + ", '')" : values[0];
        const clauses = [];
        for (let i = 1; i < end; i += 2) {
          const test = types[i] === 'null' ? ' IS NULL' : ' = ' + values[i];
          clauses.push('WHEN ' + value + test + ' THEN ' + values[i + 1]);
        }
        replacement = 'CASE ' + clauses.join(' ') + ' ELSE ' + (hasDefault ? values.at(-1) : 'NULL') + ' END';
      }
    }
    const end = query.tokens[close].end;
    if (replacement && !tokenizeSql(sql.slice(token.start, end), true).some(part => part.comment)) {
      edits.push({ start: token.start, end, text: replacement });
      changes.add(name + ' → ' + (name === 'NVL' ? 'COALESCE' : 'CASE'));
    } else {
      notes.add(name + ' は引数の型やコメントを確認してください');
    }
  }
  // A parent expression and its child can both be candidates. Keep the outer edit.
  return applySqlEdits(sql, edits.filter(edit =>
    !edits.some(other => other.start < edit.start && other.end >= edit.end)));
}

function explicitInnerJoin(sql, query) {
  const { top, from, end } = query;
  if (from < 0 || top[end]?.word !== 'WHERE') return sql;
  const sources = splitOracleTokens(top.slice(from + 1, end), ',');
  if (sources.length !== 2) return sql;
  const relations = sources.map(simpleRelation);
  if (relations.some(relation => !relation)) return sql;
  const aliases = relations.map(relation => relation.alias.toUpperCase());
  if (aliases[0] === aliases[1]) return sql;
  const tail = top.findIndex((token, i) => i > end && fromEnds.has(token.word));
  const boundary = tail < 0 ? sql.length : top[tail].start;
  const conditions = query.tokens.filter(token => token.start > top[end].start && token.start < boundary);
  if (conditions.some(token => token.depth === 0 && ['OR', 'BETWEEN', 'CASE'].includes(token.word))) return sql;

  const joins = [];
  const filters = [];
  for (const group of splitOracleTokens(conditions, 'AND')) {
    if (!group.length) return sql;
    const [left, dot1, col1, operator, right, dot2, col2] = group;
    const joinsTables = group.length === 7 && dot1.text === '.' && dot2.text === '.' && operator.text === '=' &&
      identifierValue(col1) && identifierValue(col2) &&
      [identifierValue(left).toUpperCase(), identifierValue(right).toUpperCase()].sort().join() === [...aliases].sort().join();
    (joinsTables ? joins : filters).push(tokenText(sql, group));
  }
  if (!joins.length) return sql;
  return sql.slice(0, top[from].end) + ' ' + tokenText(sql, sources[0]) +
    '\nINNER JOIN ' + tokenText(sql, sources[1]) + '\n  ON ' + joins.join('\n AND ') +
    (filters.length ? '\nWHERE ' + filters.join('\n  AND ') : '') + '\n' + sql.slice(boundary);
}

function rewriteQuery(sql, mode, database, changes, notes) {
  let query = topSelect(sql);
  if (!query) return sql;

  if (mode === 'oracle' || mode === 'standard') {
    const limit = query.top.findIndex(token => token.word === 'LIMIT');
    if (limit >= 0) {
      const suffix = query.top.slice(limit).map(token => token.word).join(' ');
      const limitFirst = /^LIMIT (\d+)(?: OFFSET (\d+))?$/.exec(suffix);
      const offsetFirst = /^LIMIT (\d+) , (\d+)$/.exec(suffix);
      if (limitFirst || offsetFirst) {
        const count = limitFirst ? limitFirst[1] : offsetFirst[2];
        const offset = limitFirst ? limitFirst[2] : offsetFirst[1];
        const first = offset ? 'OFFSET ' + offset + ' ROWS FETCH NEXT ' : 'FETCH FIRST ';
        const start = query.top[limit].start;
        const end = query.top.at(-1).end;
        if (!tokenizeSql(sql.slice(start, end), true).some(token => token.comment)) {
          sql = sql.slice(0, start) + first + count + ' ROWS ONLY' + sql.slice(end);
          changes.add('LIMIT → FETCH');
        } else notes.add('コメントを含む LIMIT は確認してください');
      } else notes.add('複雑な LIMIT は確認してください');
    }

    if (mode === 'oracle') {
      const tokens = tokenizeSql(sql);
      const aliases = [];
      const sourceDepths = new Set();
      for (const [index, token] of tokens.entries()) {
        if (token.text === '(') sourceDepths.delete(token.depth + 1);
        if (fromEnds.has(token.word)) sourceDepths.delete(token.depth);
        if (token.word === 'FROM') sourceDepths.add(token.depth);
        const isRelation = ['FROM', 'JOIN'].includes(token.word) || (token.text === ',' && sourceDepths.has(token.depth));
        if (!isRelation || !identifierValue(tokens[index + 1])) continue;
        const end = index + (tokens[index + 2]?.text === '.' && identifierValue(tokens[index + 3]) ? 4 : 2);
        if (tokens[end]?.word === 'AS' && identifierValue(tokens[end + 1])) {
          aliases.push({ start: tokens[end].start, end: tokens[end].end, text: '' });
        }
      }
      if (aliases.length) {
        sql = applySqlEdits(sql, aliases);
        changes.add('表の別名をOracle形式に変更');
      }
    }
  }

  query = topSelect(sql);
  if (mode !== 'oracle') {
    const markers = markedColumns(query.tokens);
    const hasComments = tokenizeSql(sql, true).some(token => token.comment);
    const hasWith = query.tokens[0].word === 'WITH';
    if (markers.length) {
      try {
        if (hasComments || hasWith) throw new Error();
        sql = rewriteOracleOuterJoin(sql, query.tokens, markers);
        changes.add('(+) → 明示的な外部結合');
      } catch {
        notes.add('複雑な (+) の結合条件は確認してください');
      }
    } else if (mode === 'improve' && !hasComments && !hasWith) {
      const explicit = explicitInnerJoin(sql, query);
      if (explicit !== sql) changes.add('カンマ結合 → INNER JOIN');
      sql = explicit;
    }
  }

  query = topSelect(sql);
  const relation = query.from >= 0 && query.tokens[0].word === 'SELECT' &&
    !query.top.some(token => ['UNION','INTERSECT','EXCEPT','MINUS'].includes(token.word))
    ? simpleRelation(query.top.slice(query.from + 1, query.end)) : null;
  const columns = relation && (mode === 'improve' || mode === 'standard')
    ? readRewriteColumns(database, relation) : [];
  if (mode === 'improve') {
    const projection = query.top.slice(query.select + 1, query.from).filter(token => token.word !== 'DISTINCT');
    if (columns.length && projection.length === 1 && projection[0].text === '*') {
      const { start, end } = projection[0];
      const names = columns.map(([name]) => ordinaryColumns.has(name) ? name : '"' + name.replaceAll('"', '""') + '"');
      sql = sql.slice(0, start) + names.join(', ') + sql.slice(end);
      changes.add('SELECT * → 列名を明示');
    }
  } else {
    sql = rewriteNullFunctions(sql, query, mode, relation, columns, changes, notes);
    if (mode === 'standard') {
      const dialectWords = new Set(['SYSDATE', 'DUAL', 'ROWNUM', 'SYSTIMESTAMP', 'NVL2', 'TO_CHAR', 'TO_DATE']);
      const remaining = [...new Set(query.tokens.filter(token => dialectWords.has(token.word)).map(token => token.word))];
      if (remaining.length) notes.add(remaining.join('、') + ' は移植先の構文を確認してください');
    }
  }
  return sql;
}

function rewriteEditorSql(database, sql, mode) {
  const changes = new Set();
  const notes = new Set();
  const statementTypes = tokenizeSql(sql);
  const first = statementTypes[0]?.word;
  const leadingWords = statementTypes.slice(0, 5).map(token => token.word).join(' ');
  const hasBlock = (first === 'BEGIN' && ![';', 'TRANSACTION', 'DEFERRED', 'IMMEDIATE', 'EXCLUSIVE'].includes(statementTypes[1]?.word)) ||
    first === 'DECLARE' || /^CREATE (?:OR REPLACE )?(?:FUNCTION|PROCEDURE|TRIGGER|PACKAGE)\b/.test(leadingWords);
  const hasAlternativeQuote = /\b(?:nq|q)'[^'\s]/i.test(sql);
  const hasOracle = statementTypes.some(token => ['NVL','DECODE','SYSDATE','DUAL','FETCH','ROWNUM'].includes(token.word)) ||
    markedColumns(statementTypes).length > 0;

  if (mode !== 'format' && !hasBlock && !hasAlternativeQuote) {
    // This lexer splits basic SQL statements; leave scripts with procedural syntax together.
    const groups = splitOracleTokens(statementTypes, ';');
    const edits = groups.filter(group => group.length).map(group => {
      const start = group[0].start;
      const end = group.at(-1).end;
      const source = sql.slice(start, end);
      return { start, end, text: rewriteQuery(source, mode, database, changes, notes) };
    });
    sql = applySqlEdits(sql, edits);
  } else if (mode !== 'format') {
    notes.add(hasBlock ? 'PL/SQLブロックには整形のみ適用します' : 'Oracleの代替引用符を含むため整形のみ適用します');
  }

  const language = hasBlock || hasAlternativeQuote || mode === 'oracle' || (mode !== 'standard' && hasOracle)
    ? 'plsql' : mode === 'standard' ? 'sql' : 'sqlite';
  try {
    // The formatter treats the SQL*Plus slash as an operator; keep the terminator on its own line.
    const slash = hasBlock && /\n[ \t]*\/[ \t]*$/.test(sql.trim());
    const source = slash ? sql.trim().replace(/\n[ \t]*\/[ \t]*$/, '') : sql;
    const formatted = self.sqlFormatter.format(source, { language, keywordCase: 'upper', tabWidth: 2 });
    sql = slash ? formatted + '\n/' : formatted;
  } catch {
    notes.add('この書式は自動整形できませんでした');
  }
  return { sql, changes: [...changes], notes: [...notes] };
}

function translateFreeRowLimits(sql) {
  const groups = splitOracleTokens(tokenizeSql(sql), ';');
  const edits = [];
  for (const tokens of groups) {
    if (!['SELECT', 'WITH'].includes(tokens[0]?.word) || !tokens.some(token => token.depth === 0 && token.word === 'FETCH')) continue;
    try {
      const clause = oracleSelectSuffix(tokens);
      if (clause?.kind === 'FETCH') edits.push({ start: clause.start, end: tokens.at(-1).end, text: clause.replacement });
    } catch {
      // In SQLite, FETCH and FIRST can also be user-defined identifiers.
    }
  }
  return applySqlEdits(sql, edits);
}
