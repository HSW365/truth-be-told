// Scripture check: every "quote" (Book ch:v) in an answer is compared with the real verse text
// (KJV, public domain). A wrong reference is corrected when the words clearly match another verse,
// and a reference whose quote matches no verse is taken out, so Jesus never cites a verse that
// doesn't say what he quoted.
import fs from 'node:fs';
import path from 'node:path';

const STOP = new Set(('a an and are as at be been but by for from had has have he her him his i if in into is it its me my no not of on or our shall she so that the their them then there these they this thou thee thy to unto us was we were what when which who whom will with ye you your yours yourself all also am do did does done let may must one say said says unto upon very would could should can come came go went who whose hath doth art'.split(' ')));
const ALIAS = {psalm:'psalms',psalms:'psalms',song:'song of solomon','song of songs':'song of solomon',songs:'song of solomon',revelations:'revelation',canticles:'song of solomon'};

let BOOKS = null, INDEX = null, IDF = null;
function load(dir) {
  if (BOOKS) return true;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'kjv.json'), 'utf8'));
    BOOKS = new Map(raw.map(b => [b.n.toLowerCase(), b]));
    INDEX = [];
    for (const b of raw) b.c.forEach((ch, ci) => ch.forEach((v, vi) => INDEX.push({b: b.n, c: ci + 1, v: vi + 1, w: words(v)})));
    const df = new Map(); for (const e of INDEX) for (const w of e.w) df.set(w, (df.get(w) || 0) + 1);
    IDF = w => Math.log((INDEX.length + 1) / ((df.get(w) || 0) + 1));
    return true;
  } catch (e) { console.warn('scripture data unavailable'); return false; }
}
function stem(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, '');
  for (const s of ['eth', 'est', 'ing', 'ed', 'es', 's', 'e']) if (w.length > s.length + 2 && w.endsWith(s)) { w = w.slice(0, -s.length); break; }
  return w.slice(0, 5);
}
function words(t) {
  const out = new Set();
  for (const raw of String(t).toLowerCase().split(/[^a-z']+/)) { const w = raw.replace(/'/g, ''); if (w.length > 1 && !STOP.has(w)) out.add(stem(w)); }
  out.delete(''); return out;
}
function overlap(q, v) { let n = 0, t = 0; for (const w of q) { const k = IDF(w); t += k; if (v.has(w)) n += k; } return t ? n / t : 0; }
function book(name) { const k = name.toLowerCase().replace(/\s+/g, ' ').trim(); return BOOKS.get(ALIAS[k] || k); }
function verseText(b, c, v1, v2) {
  const ch = b.c[c - 1]; if (!ch) return null;
  const end = Math.min(v2 || v1, ch.length); if (v1 < 1 || v1 > ch.length) return null;
  return ch.slice(v1 - 1, end).join(' ');
}

const REF = /\(?\b((?:[1-3]\s?)?[A-Z][a-z]+(?:\s(?:of\s)?[A-Z][a-z]+)?)\s(\d{1,3}):(\d{1,3})(?:\s?[–-]\s?(\d{1,3}))?\)?/g;
const QUOTE = /[“"]([^”"]{6,300})[”"]\s*[,.]?\s*(?:\([^)]*\)\s*)?$/;

export function checkScripture(text, dir) {
  if (!text || !load(dir)) return text;
  return String(text).replace(REF, (whole, name, c, v1, v2, off, all) => {
    let lead = '', b = book(name);
    if (!b && name.includes(' ')) { const i = name.indexOf(' '); lead = whole.slice(0, whole.indexOf(name)) + name.slice(0, i + 1); name = name.slice(i + 1); b = book(name); if (b) whole = whole.slice(lead.length); }
    if (!b) return lead + whole; // not a Bible book name (e.g. a time like "Matthew 5:3" is handled, plain words are left alone)
    const C = +c, V1 = +v1, V2 = v2 ? +v2 : 0;
    const real = verseText(b, C, V1, V2);
    const open = whole.startsWith('(') ? '(' : '', close = whole.endsWith(')') ? ')' : '';
    if (!real) return lead; // a chapter or verse that doesn't exist
    const before = all.slice(Math.max(0, off - 320), off);
    const m = before.match(QUOTE);
    if (!m) return lead + whole; // a plain reference with no quote: it exists, keep it
    const q = words(m[1]);
    if (q.size < 2) return lead + whole;
    const here = overlap(q, words(real));
    if (here >= 0.5) return lead + whole;
    let best = null, score = 0;
    for (const e of INDEX) { const s = overlap(q, e.w); if (s > score) { score = s; best = e; } }
    if (best && score >= 0.85 && score > here) return lead + open + `${best.b} ${best.c}:${best.v}` + close;
    if (here < 0.25) return lead; // the quote is not in this verse and no verse matches it: drop the citation
    return lead + whole;
  }).replace(/\s+\./g, '.').replace(/\s+,/g, ',').replace(/ {2,}/g, ' ');
}
