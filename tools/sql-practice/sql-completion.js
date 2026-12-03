const sqlIdentifier = /^[\p{L}_$#][\p{L}\p{N}_$#]*$/u;
const sourceBoundaries = new Set(['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET',
  'FETCH', 'WINDOW', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS', 'RETURNING', 'SET',
  'VALUES', 'CONNECT', 'START', 'FOR', ';']);
const aliasBoundaries = new Set([...sourceBoundaries, 'SELECT', 'FROM', 'JOIN', 'ON',
  'USING', 'LEFT', 'RIGHT', 'FULL', 'INNER', 'OUTER', 'CROSS', 'NATURAL', 'INDEXED', 'NOT']);
const blockBoundaries = new Set([';', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS']);
const tableIntroducers = new Set(['FROM', 'JOIN', 'INTO', 'UPDATE', 'TABLE']);
const commonSqlWords = ('SELECT FROM WHERE JOIN LEFT INNER RIGHT FULL OUTER CROSS ON AS GROUP BY ' +
  'ORDER HAVING LIMIT COUNT SUM AVG MIN MAX DISTINCT INSERT INTO VALUES UPDATE SET DELETE ' +
  'WITH CREATE TABLE ALTER DROP AND OR NOT IN IS NULL LIKE BETWEEN EXISTS CASE WHEN THEN ELSE END ' +
  'ASC DESC UNION ALL OFFSET COALESCE IFNULL NULLIF LENGTH ROUND UPPER LOWER SUBSTR TRIM').split(' ');
// SQLite parser keywords, including optional grammar features: https://www.sqlite.org/lang_keywords.html
const sqliteKeywords = ('ABORT ACTION ADD AFTER ALL ALTER ALWAYS ANALYZE AND AS ASC ATTACH AUTOINCREMENT ' +
  'BEFORE BEGIN BETWEEN BY CASCADE CASE CAST CHECK COLLATE COLUMN COMMIT CONFLICT CONSTRAINT CREATE CROSS ' +
  'CURRENT CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP DATABASE DEFAULT DEFERRABLE DEFERRED DELETE DESC ' +
  'DETACH DISTINCT DO DROP EACH ELSE END ESCAPE EXCEPT EXCLUDE EXCLUSIVE EXISTS EXPLAIN FAIL FILTER FIRST ' +
  'FOLLOWING FOR FOREIGN FROM FULL GENERATED GLOB GROUP GROUPS HAVING IF IGNORE IMMEDIATE IN INDEX INDEXED ' +
  'INITIALLY INNER INSERT INSTEAD INTERSECT INTO IS ISNULL JOIN KEY LAST LEFT LIKE LIMIT MATCH MATERIALIZED ' +
  'NATURAL NO NOT NOTHING NOTNULL NULL NULLS OF OFFSET ON OR ORDER OTHERS OUTER OVER PARTITION PLAN PRAGMA ' +
  'PRECEDING PRIMARY QUERY RAISE RANGE RECURSIVE REFERENCES REGEXP REINDEX RELEASE RENAME REPLACE RESTRICT ' +
  'RETURNING RIGHT ROLLBACK ROW ROWS SAVEPOINT SELECT SET TABLE TEMP TEMPORARY THEN TIES TO TRANSACTION ' +
  'TRIGGER UNBOUNDED UNION UNIQUE UPDATE USING VACUUM VALUES VIEW VIRTUAL WHEN WHERE WINDOW WITH WITHOUT').split(' ');
const oracleCompletionWords = ['NVL', 'DECODE', 'SYSDATE', 'TRUNCATE', 'FETCH', 'NEXT',
  'FUNCTION', 'PROCEDURE', 'NUMBER', 'RETURN', 'DECLARE', 'NOWAIT', 'LOCKED'];

function identifierName(token) {
  const text = token?.text ?? '';
  if (sqlIdentifier.test(text)) return token.word;
  if (/^"(?:[^"]|"")*"$/.test(text)) return text.slice(1, -1).replaceAll('""', '"').toUpperCase();
  if (/^['"]/.test(text)) return '';
  if (/^\[[^\]]*\]$/.test(text)) return text.slice(1, -1).toUpperCase();
  if (/^\x60(?:[^\x60]|\x60\x60)*\x60$/.test(text)) return text.slice(1, -1).replaceAll('\x60\x60', '\x60').toUpperCase();
  return '';
}

function sourceName(tokens, qualifier) {
  let inFrom = false;
  for (const [index, token] of tokens.entries()) {
    if (sourceBoundaries.has(token.word)) inFrom = false;
    if (token.word === 'FROM') inFrom = true;
    if (!['FROM', 'JOIN', 'UPDATE'].includes(token.word) && !(inFrom && token.word === ',')) continue;

    let end = index + 1;
    if (tokens[end + 1]?.text === '.') end += 2;
    const table = identifierName(tokens[end]);
    if (tokens[end]?.text === '(' && tokens[end + 1]?.text === ')') end++;
    else if (!table) continue;
    const next = tokens[end + 1];
    const alias = next?.word === 'AS' ? tokens[end + 2] : next;
    if (!aliasBoundaries.has(alias?.word) && identifierName(alias) === qualifier) return table;
  }
  return undefined;
}

function resolveSqlQualifier(tokens, dotIndex, qualifier) {
  const dot = tokens[dotIndex];
  const enclosing = [];
  for (const token of tokens.slice(0, dotIndex)) {
    if (token.text === '(') enclosing.push(token);
    if (token.text === ')') enclosing.pop();
  }
  for (const open of [...enclosing.reverse(), null]) {
    const depth = open ? open.depth + 1 : 0;
    const close = open && tokens.find(token => token.start > dot.start && token.text === ')' && token.depth === open.depth);
    const scope = tokens.filter(token =>
      token.depth === depth && token.start > (open?.start ?? -1) && token.start < (close?.start ?? Infinity));
    const before = scope.findLastIndex(token => token.start < dot.start && blockBoundaries.has(token.word));
    const after = scope.findIndex(token => token.start > dot.start && blockBoundaries.has(token.word));
    const source = sourceName(scope.slice(before + 1, after < 0 ? undefined : after), qualifier);
    if (source !== undefined) return source;
  }
  return qualifier;
}

function sqlCompletion(sql, caret, schema) {
  const lexed = tokenizeSql(sql, true);
  const last = lexed.findLast(token => token.start < caret);
  if (last?.comment && (last.end > caret || (last.end === caret &&
      (last.text.startsWith('--') || !last.text.endsWith('*/'))))) return null;

  const tokens = lexed.filter(token => !token.comment);
  const index = tokens.findLastIndex(token => token.start < caret);
  const token = tokens[index];
  const partial = token?.end >= caret && sqlIdentifier.test(token.text);
  const dotIndex = partial ? index - 1 : index;
  const dot = tokens[dotIndex];
  if (dot?.text !== '.') {
    if (!partial || token.end !== caret || [':', '@'].includes(dot?.text)) return null;
    const tables = [...schema.keys()];
    const columns = [...schema.values()].flat();
    const dialect = schema.has('DUAL') ? oracleCompletionWords : [];
    const words = tableIntroducers.has(dot?.word)
      ? [...tables, ...commonSqlWords, ...columns, ...dialect, ...sqliteKeywords]
      : [...commonSqlWords, ...dialect, ...tables, ...columns, ...sqliteKeywords];
    if (words.some(word => word.toUpperCase() === token.word)) return null;
    const suggestion = words.find(word => word.toUpperCase().startsWith(token.word));
    return suggestion ? { start: token.start, end: caret, matches: [suggestion], inline: true } : null;
  }
  const qualifier = identifierName(tokens[dotIndex - 1]);
  if (!qualifier || (!partial && sql.slice(dot.end, caret).trim())) return null;

  const start = partial ? token.start : caret;
  const following = tokens[dotIndex + 1];
  const end = partial || (following?.start === caret && sqlIdentifier.test(following.text)) ? following.end : caret;
  const prefix = sql.slice(start, caret).toLowerCase();
  const columns = schema.get(resolveSqlQualifier(tokens, dotIndex, qualifier)) ?? [];
  const matches = columns.filter(column => column.toLowerCase().startsWith(prefix));
  if (!matches.length || (matches.length === 1 && matches[0].toLowerCase() === prefix)) return null;
  return { start, end, matches };
}

function bindSqlCompletion(editor, list, ghost, announcement, getSchema) {
  const mirror = document.createElement('div');
  mirror.className = 'column-caret-mirror';
  mirror.setAttribute('aria-hidden', 'true');
  editor.after(mirror);
  let completion;
  let active;

  function close() {
    completion = null;
    list.hidden = true;
    ghost.hidden = true;
    announcement.textContent = '';
    editor.removeAttribute('aria-activedescendant');
  }

  function select(index) {
    if (active !== undefined) list.children[active]?.setAttribute('aria-selected', 'false');
    active = index;
    const option = list.children[index];
    option.setAttribute('aria-selected', 'true');
    editor.setAttribute('aria-activedescendant', option.id);
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }

  function caretPosition() {
    const style = getComputedStyle(editor);
    Object.assign(mirror.style, {
      width: editor.clientWidth + 'px',
      padding: style.padding,
      font: style.font,
      tabSize: style.tabSize
    });
    const caret = document.createElement('span');
    caret.className = 'sql-caret-marker';
    const position = editor.selectionStart;
    mirror.replaceChildren(editor.value.slice(0, position), caret, editor.value.slice(position), '\u200b');
    const lineHeight = parseFloat(style.lineHeight);
    return { left: caret.offsetLeft - editor.scrollLeft, top: caret.offsetTop - editor.scrollTop, lineHeight, font: style.font };
  }

  function update(event) {
    if (event?.isComposing || editor.selectionStart !== editor.selectionEnd) {
      close();
      return;
    }
    const previousAnnouncement = announcement.textContent;
    completion = sqlCompletion(editor.value, editor.selectionStart, getSchema());
    if (!completion) {
      close();
      return;
    }
    const caret = caretPosition();
    if (completion.inline) {
      const word = completion.matches[0];
      const remainder = editor.value.slice(completion.end).split('\n', 1)[0];
      list.hidden = true;
      editor.removeAttribute('aria-activedescendant');
      ghost.textContent = word.slice(completion.end - completion.start);
      Object.assign(ghost.style, {
        left: caret.left + 'px',
        top: caret.top + 'px',
        maxWidth: Math.max(0, editor.clientWidth - caret.left) + 'px',
        font: caret.font
      });
      ghost.hidden = Boolean(remainder.trim()) || caret.left < 0 || caret.top < 0 ||
        caret.top + caret.lineHeight > editor.clientHeight;
      if (!ghost.hidden && ghost.scrollWidth <= ghost.clientWidth) {
        const message = word + '、TabまたはEnterで補完';
        if (message !== previousAnnouncement) announcement.textContent = message;
        return;
      }
    }
    ghost.hidden = true;
    announcement.textContent = '';
    list.replaceChildren(...completion.matches.map((column, index) => {
      const option = document.createElement('li');
      option.id = 'column-option-' + index;
      option.dataset.index = index;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = column;
      return option;
    }));
    active = undefined;
    list.hidden = false;
    list.scrollTop = 0;
    select(0);
    const x = Math.max(0, Math.min(caret.left, editor.clientWidth - list.offsetWidth));
    const below = Math.max(0, caret.top + caret.lineHeight + 3);
    const above = caret.top - list.offsetHeight - 3;
    const y = below + list.offsetHeight > editor.clientHeight && above >= 0 ? above : below;
    list.style.left = x + 'px';
    list.style.top = Math.min(y, editor.clientHeight - list.offsetHeight) + 'px';
  }

  function accept(index) {
    const { start, end, matches } = completion;
    const next = editor.value[end] === ' ' ? end + 1 : end;
    editor.setRangeText(matches[index] + ' ', start, next, 'end');
    close();
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  editor.addEventListener('input', update);
  editor.addEventListener('compositionend', update);
  editor.addEventListener('click', update);
  editor.addEventListener('blur', close);
  editor.addEventListener('scroll', close);
  editor.addEventListener('keydown', event => {
    if (!completion || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
               (['Tab', 'Enter'].includes(event.key) || (!completion.inline && ['ArrowDown', 'ArrowUp'].includes(event.key)))) {
      event.preventDefault();
      if (event.key === 'Enter' || event.key === 'Tab') accept(completion.inline ? 0 : active);
      else {
        const count = completion.matches.length;
        select((active + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      }
    } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Tab'].includes(event.key)) {
      close();
    }
  });
  list.addEventListener('mousedown', event => event.preventDefault());
  list.addEventListener('click', event => {
    const option = event.target.closest('[role="option"]');
    if (option && completion) accept(Number(option.dataset.index));
  });
  return close;
}
