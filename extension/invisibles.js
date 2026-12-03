// Characters in a mod's text that show nothing, or change the order the text is shown in: direction overrides and
// isolates (the "Trojan Source" trick: the code that runs isn't the code as it reads), zero-width characters, the
// line separators JavaScript takes as line ends, control characters, the invisible tag characters, blank fillers
// that pass for nothing or for a name. Show code and the diffs (sidepanel.js codeNodes) draw each as a small badge
// with its usual short name and its code point, and never put the character itself in the page, so it can't
// reorder or hide what's around it.
//
// Not marked: tabs and line ends; a line's own CR LF; spaces of other widths (they show as a space); and the
// joiners and selectors inside an emoji (a family, a flag, a keycap), which are how the emoji is written.
//
// Pure: sidepanel.js and the tests import it.

const NAMES = {
  0x00: 'NUL', 0x08: 'BS', 0x0B: 'VT', 0x0C: 'FF', 0x0D: 'CR', 0x1B: 'ESC', 0x7F: 'DEL', 0x85: 'NEL', 0xAD: 'SHY', 0x34F: 'CGJ', 0x61C: 'ALM',
  0x200B: 'ZWSP', 0x200C: 'ZWNJ', 0x200D: 'ZWJ', 0x200E: 'LRM', 0x200F: 'RLM', 0x2028: 'LS', 0x2029: 'PS',
  0x202A: 'LRE', 0x202B: 'RLE', 0x202C: 'PDF', 0x202D: 'LRO', 0x202E: 'RLO', 0x2060: 'WJ',
  0x2066: 'LRI', 0x2067: 'RLI', 0x2068: 'FSI', 0x2069: 'PDI', 0xFEFF: 'BOM', 0xFE0E: 'VS15', 0xFE0F: 'VS16',
};

// (what to look at at all: a text with none of these comes back whole)
const QUICK = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB]|\uD82F[\uDCA0-\uDCA3]|\uD834[\uDD73-\uDD7A]|[\uDB40-\uDB43][\uDC00-\uDFFF]/;
// An emoji as it's written (left as it is), or one character to mark. A carriage return counts only inside a line.
const EMOJI = '(?:\\u{1F3F4}[\\u{E0020}-\\u{E007E}]+\\u{E007F}|(?:\\p{Extended_Pictographic}|[0-9#*](?=\\uFE0F?\\u20E3))[\\uFE0E\\uFE0F]?\\u20E3?\\p{Emoji_Modifier}?(?:\\u200D\\p{Extended_Pictographic}[\\uFE0E\\uFE0F]?\\p{Emoji_Modifier}?)*)';
const MARKED = '[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u206F\\u3164\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\uFFF9-\\uFFFB\\u{1BCA0}-\\u{1BCA3}\\u{1D173}-\\u{1D17A}\\u{E0000}-\\u{E0FFF}]|\\r(?!\\n|$)';
const SCAN = new RegExp(`(${EMOJI})|(${MARKED})`, 'gu');

const codePoint = (n) => `U+${n.toString(16).toUpperCase().padStart(4, '0')}`;

/** Whether `text` has a character splitInvisible would mark. */
export function hasInvisible(text) {
  return splitInvisible(text).some((p) => p.mark);
}

/**
 * `text` in pieces, in order: {text} for what shows as itself, {mark: 'U+202E', label: 'RLO'} for each character
 * that doesn't (label: its usual short name, or the code point where it has none). A text with none: one piece.
 */
export function splitInvisible(text) {
  const s = String(text ?? '');
  if (!s) return [];
  if (!QUICK.test(s)) return [{ text: s }];
  const out = [];
  let at = 0, kept = '';
  SCAN.lastIndex = 0;
  for (let m = SCAN.exec(s); m; m = SCAN.exec(s)) {
    if (m[1] !== undefined) continue; // (an emoji: part of the text around it)
    kept += s.slice(at, m.index);
    at = m.index + m[0].length;
    if (kept) { out.push({ text: kept }); kept = ''; }
    const n = m[0].codePointAt(0);
    out.push({ mark: codePoint(n), label: NAMES[n] || codePoint(n) });
  }
  kept += s.slice(at);
  if (kept) out.push({ text: kept });
  return out;
}
