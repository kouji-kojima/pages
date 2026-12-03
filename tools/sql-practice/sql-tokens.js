function tokenizeSql(sql, includeComments = false) {
  const pattern = /--[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*(?:'|$)|"(?:""|[^"])*(?:"|$)|\x60(?:\x60\x60|[^\x60])*(?:\x60|$)|\[[^\]]*(?:\]|$)|[\p{L}_$#][\p{L}\p{N}_$#]*|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|\s+|[\s\S]/gu;
  const tokens = [];
  let depth = 0;
  for (const match of sql.matchAll(pattern)) {
    const text = match[0];
    const comment = text.startsWith('--') || text.startsWith('/*');
    if (/^\s/.test(text) || (comment && !includeComments)) continue;
    if (text === ')') depth--;
    tokens.push({ text, comment, word: text.toUpperCase(), start: match.index, end: match.index + text.length, depth });
    if (text === '(') depth++;
  }
  return tokens;
}
