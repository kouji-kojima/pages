const sqlIdentifier = /^[\p{L}_$#][\p{L}\p{N}_$#]*$/u;
const sourceBoundaries = new Set(['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET',
  'FETCH', 'WINDOW', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS', 'RETURNING', 'SET',
  'VALUES', 'CONNECT', 'START', 'FOR', ';']);
const aliasBoundaries = new Set([...sourceBoundaries, 'SELECT', 'FROM', 'JOIN', 'ON',
  'USING', 'LEFT', 'RIGHT', 'FULL', 'INNER', 'OUTER', 'CROSS', 'NATURAL', 'INDEXED', 'NOT']);
const blockBoundaries = new Set([';', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS']);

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

function sqlColumnCompletion(sql, caret, schema) {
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
  const qualifier = identifierName(tokens[dotIndex - 1]);
  if (dot?.text !== '.' || !qualifier || (!partial && sql.slice(dot.end, caret).trim())) return null;

  const start = partial ? token.start : caret;
  const following = tokens[dotIndex + 1];
  const end = partial || (following?.start === caret && sqlIdentifier.test(following.text)) ? following.end : caret;
  const prefix = sql.slice(start, caret).toLowerCase();
  const columns = schema.get(resolveSqlQualifier(tokens, dotIndex, qualifier)) ?? [];
  const matches = columns.filter(column => column.toLowerCase().startsWith(prefix));
  if (!matches.length || (matches.length === 1 && matches[0].toLowerCase() === prefix)) return null;
  return { start, end, matches };
}

function bindColumnCompletion(editor, list, getSchema) {
  const mirror = document.createElement('div');
  mirror.className = 'column-caret-mirror';
  mirror.setAttribute('aria-hidden', 'true');
  editor.after(mirror);
  let completion;
  let active;

  function close() {
    completion = null;
    list.hidden = true;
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

  function position() {
    const style = getComputedStyle(editor);
    Object.assign(mirror.style, {
      width: editor.clientWidth + 'px',
      padding: style.padding,
      font: style.font,
      tabSize: style.tabSize
    });
    const caret = document.createElement('span');
    const position = editor.selectionStart;
    mirror.replaceChildren(editor.value.slice(0, position), caret, editor.value.slice(position), '\u200b');
    const lineHeight = parseFloat(style.lineHeight);
    const lineTop = caret.offsetTop - editor.scrollTop;
    const x = Math.max(0, Math.min(caret.offsetLeft - editor.scrollLeft, editor.clientWidth - list.offsetWidth));
    const below = Math.max(0, lineTop + lineHeight + 3);
    const above = lineTop - list.offsetHeight - 3;
    const y = below + list.offsetHeight > editor.clientHeight && above >= 0 ? above : below;
    list.style.left = x + 'px';
    list.style.top = Math.min(y, editor.clientHeight - list.offsetHeight) + 'px';
  }

  function update(event) {
    if (event?.isComposing || editor.selectionStart !== editor.selectionEnd) {
      close();
      return;
    }
    completion = sqlColumnCompletion(editor.value, editor.selectionStart, getSchema());
    if (!completion) {
      close();
      return;
    }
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
    position();
  }

  function accept(index) {
    const { start, end, matches } = completion;
    editor.setRangeText(matches[index], start, end, 'end');
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    close();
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
               ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Enter' || event.key === 'Tab') accept(active);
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
