// Only named, supported characters are offered for cleanup. Preserve the source verbatim otherwise.
const definitions = new Map();
function register(code, name, explanation) {
  definitions.set(code, { name, explanation });
}
register(0x00ad, 'Soft hyphen', 'Marks a possible hyphenation point within a word.');
register(0x034f, 'Combining grapheme joiner', 'Can preserve the ordering of combining marks in written language.');
register(0x200b, 'Zero width space', 'Marks a possible line break, including between words in some scripts.');
register(0x200c, 'Zero width non-joiner', 'Controls how adjacent letters join, including in Persian. Removing it can change spelling or appearance.');
register(0x200d, 'Zero width joiner', 'Joins emoji or shapes adjacent letters. Removing it may split an emoji or change a word’s appearance.');
register(0x2060, 'Word joiner', 'Keeps adjacent text together across line breaks.');
register(0xfeff, 'Byte order mark / zero width no-break space', 'Can mark the beginning of decoded text or prevent a line break.');
register(0x2028, 'Line separator', 'Starts a new line. Removal joins the surrounding text.');
register(0x2029, 'Paragraph separator', 'Starts a new paragraph. Removal joins the surrounding paragraphs.');
for (const [code, name] of [
  [0x061c, 'Arabic letter mark'], [0x200e, 'Left-to-right mark'], [0x200f, 'Right-to-left mark'],
  [0x202a, 'Left-to-right embedding'], [0x202b, 'Right-to-left embedding'], [0x202c, 'Pop directional formatting'],
  [0x202d, 'Left-to-right override'], [0x202e, 'Right-to-left override'], [0x2066, 'Left-to-right isolate'],
  [0x2067, 'Right-to-left isolate'], [0x2068, 'First strong isolate'], [0x2069, 'Pop directional isolate']
]) register(code, name, 'Controls the display order of mixed-direction text. Removing one control can change how nearby words appear.');
for (const [code, name] of [
  [0x00a0, 'No-break space'], [0x1680, 'Ogham space mark'], [0x2000, 'En quad'],
  [0x2001, 'Em quad'], [0x2002, 'En space'], [0x2003, 'Em space'], [0x2004, 'Three-per-em space'],
  [0x2005, 'Four-per-em space'], [0x2006, 'Six-per-em space'], [0x2007, 'Figure space'],
  [0x2008, 'Punctuation space'], [0x2009, 'Thin space'], [0x200a, 'Hair space'], [0x202f, 'Narrow no-break space'],
  [0x205f, 'Medium mathematical space'], [0x3000, 'Ideographic space']
]) register(code, name, 'Provides intentional spacing. Removing it may join neighboring words or numbers.');
for (const [code, name] of [[0x2061, 'Function application'], [0x2062, 'Invisible times'], [0x2063, 'Invisible separator'], [0x2064, 'Invisible plus']])
  register(code, name, 'Encodes an invisible mathematical operator. Removal may change the meaning of a formula.');
for (const code of [0x180b, 0x180c, 0x180d, 0x180f])
  register(code, 'Mongolian free variation selector', 'Selects a written form of a Mongolian letter.');
register(0x180e, 'Mongolian vowel separator', 'Controls the written form of a Mongolian word.');
const variation = { name: 'Variation selector', explanation: 'Selects a particular appearance for a character, including text or emoji presentation.' };
const tag = { name: 'Tag character', explanation: 'Can carry sequence information in a regional flag emoji. Removing it may break the sequence.' };
const control = { name: 'Control character', explanation: 'May carry layout or control information in source text.' };
function classify(code) {
  if ((code >= 0xfe00 && code <= 0xfe0f) || (code >= 0xe0100 && code <= 0xe01ef)) return variation;
  if ((code >= 0xe0020 && code <= 0xe007f) || code === 0xe0001) return tag;
  if (code < 0x20 && ![9, 10, 13].includes(code) || code >= 0x7f && code <= 0x9f) return control;
  return definitions.get(code);
}
function notation(code) {
  return 'U+' + code.toString(16).toUpperCase().padStart(4, '0');
}
function excerpt(text, offset, length, codePoint) {
  let start = Math.max(0, offset - 14);
  let end = Math.min(text.length, offset + length + 14);
  if (start && /[\uDC00-\uDFFF]/u.test(text[start])) start--;
  if (end < text.length && /[\uDC00-\uDFFF]/u.test(text[end])) end++;
  const escape = s => s.replace(/[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}]/gu, c => c === ' ' ? c : '‹' + notation(c.codePointAt(0)) + '›');
  return (start ? '…' : '') + escape(text.slice(start, offset)) + '⟦' + codePoint + '⟧' + escape(text.slice(offset + length, end)) + (end < text.length ? '…' : '');
}
// Count the complete input, but only allocate snippets for the requested page.
export function inspectText(text, { skip = 0, limit = 2000, selected, compact = false } = {}) {
  const findings = [];
  const counts = new Map();
  let offset = 0, line = 1, column = 1, previousCode = -1, total = 0;
  for (const char of text) {
    const code = char.codePointAt(0), entry = classify(code);
    if (entry) {
      total++;
      let group = counts.get(code);
      if (!group) {
        group = { code_point: notation(code), label: entry.name, count: 0 };
        counts.set(code, group);
      }
      group.count++;
      const id = 'text-' + offset + '-' + code.toString(16);
      if (total > skip && findings.length < limit && (!selected || selected.has(id))) {
        const codePoint = group.code_point;
        if (compact) {
          findings.push({id,label:entry.name,kind:'formatting',removable:true,codePoint,line,column,offset,length:char.length});
        } else {
        const context = excerpt(text, offset, char.length, codePoint);
        findings.push({
          id, label: entry.name, kind: 'formatting', removable: true,
          value: codePoint + ' · Line ' + line + ', column ' + column + '\n' + context + '\n' + entry.explanation,
          codePoint, line, column, offset, length: char.length, context, explanation: entry.explanation
        });
        }
      }
    }
    if (code === 13 || code === 0x2028 || code === 0x2029 || code === 0x85 || (code === 10 && previousCode !== 13)) {
      line++;
      column = 1;
    } else if (code !== 10) column++;
    offset += char.length;
    previousCode = code;
  }
  const notes = ['Line and column count Unicode code points. Formatting can carry meaning in writing, mathematics and emoji. A character alone cannot identify an author or AI tool.'];
  if (limit === 2000 && total > skip + limit && !selected) notes.push("Additional occurrences are available after this page.");
  return {format:'Text', findings, notes, total, by_code_point: [...counts.values()]};
}
export function cleanText(text, ids) {
  const selected = new Set(ids);
  if (!selected.size) return text;
  const pieces = [];
  let last = 0, offset = 0;
  for (const char of text) {
    const code = char.codePointAt(0);
    if (classify(code)) {
      if (selected.has('text-' + offset + '-' + code.toString(16))) {
        pieces.push(text.slice(last, offset));
        last = offset + char.length;
      }
    }
    offset += char.length;
  }
  pieces.push(text.slice(last));
  return pieces.join('');
}
