// Scripture check: every quote tied to a reference (Book ch:v) is compared with the real verse text
// (KJV and the Bible in Basic English, both public domain). A quote the verse doesn't say is replaced
// with the verse's real words when it is short, or taken out of quote marks with its reference dropped,
// so Jesus never puts words in Scripture's mouth. A wrong reference is corrected when another verse
// clearly matches, and a reference to a verse that doesn't exist is removed.
import fs from 'node:fs';
import path from 'node:path';

const STOP = new Set(('a an and are as at be been but by for from had has have he her him his i if in into is it its me my no not of on or our shall she so that the their them then there these they this thou thee thy to unto us was we were what when which who whom will with ye you your yours yourself all also am do did does done let may must one say said says upon very would could should can come came go went whose hath doth art'.split(' ')));
const ALIAS = {psalm: 'psalms', song: 'song of solomon', 'song of songs': 'song of solomon', songs: 'song of solomon', revelations: 'revelation', canticles: 'song of solomon'};

let KJV = null, BBE = null, INDEX = null, IDF = null;
function read(dir, f) { const raw = JSON.parse(fs.readFileSync(path.join(dir, 'data', f), 'utf8')); return new Map(raw.map(b => [b.n.toLowerCase(), b])); }
function load(dir) {
  if (KJV) return true;
  try {
    KJV = read(dir, 'kjv.json');
    try { BBE = read(dir, 'bbe.json'); } catch { BBE = new Map(); }
    INDEX = [];
    for (const b of KJV.values()) b.c.forEach((ch, ci) => ch.forEach((v, vi) => {
      const alt = BBE.get(b.n.toLowerCase())?.c?.[ci]?.[vi] || '';
      INDEX.push({b: b.n, c: ci + 1, v: vi + 1, w: words(v + ' ' + alt)});
    }));
    const df = new Map(); for (const e of INDEX) for (const w of e.w) df.set(w, (df.get(w) || 0) + 1);
    IDF = w => Math.log((INDEX.length + 1) / ((df.get(w) || 0) + 1));
    return true;
  } catch (e) { console.warn('scripture data unavailable'); KJV = null; return false; }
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
function seq(t) { return String(t).toLowerCase().split(/[^a-z']+/).map(w => w.replace(/'/g, '')).filter(w => w.length > 1 && !STOP.has(w)).map(stem).filter(Boolean); }
function pairs(t) { const a = seq(t), out = new Set(); for (let i = 1; i < a.length; i++) out.add(a[i - 1] + ' ' + a[i]); return out; }
function pairShare(q, real) { const a = pairs(q); if (!a.size) return 1; const b = pairs(real); let n = 0; for (const p of a) if (b.has(p)) n++; return n / a.size; }
function overlap(q, v) { let n = 0, t = 0; for (const w of q) { const k = IDF(w); t += k; if (v.has(w)) n += k; } return t ? n / t : 0; }
function book(map, name) { const k = name.toLowerCase().replace(/\s+/g, ' ').trim(); return map.get(ALIAS[k] || k); }
function verses(map, name, c, v1, v2) {
  const ch = book(map, name)?.c?.[c - 1]; if (!ch) return null;
  if (v1 < 1 || v1 > ch.length) return null;
  return ch.slice(v1 - 1, Math.min(v2 || v1, ch.length)).join(' ');
}
function speakable(t) {
  return String(t).replace(/^(and |then )?(jesus|he)( answering)? (said|says|saith|answered|cried)[^,:]*[,:]\s*/i, '').replace(/[.;:,]\s*$/, '').trim();
}

const REF = /\(?\b((?:[1-3]\s?)?[A-Z][a-z]+(?:\s(?:of\s)?[A-Z][a-z]+)?)\s(\d{1,3}):(\d{1,3})(?:\s?[–‑-]\s?(\d{1,3}))?\)?/g;
const Q = /[“"]([^”"]{6,320})[”"]/g;

export function checkScripture(text, dir) {
  if (!text || !load(dir)) return String(text || '');
  let s = String(text);
  const refs = [];
  for (const m of s.matchAll(REF)) {
    let whole = m[0], name = m[1], at = m.index;
    if (!book(KJV, name) && name.includes(' ')) { const cut = whole.indexOf(name) + name.indexOf(' ') + 1; name = name.slice(name.indexOf(' ') + 1); whole = whole.slice(cut); at += cut; }
    if (!book(KJV, name)) continue;
    refs.push({at, end: at + whole.length, whole, name, c: +m[2], v1: +m[3], v2: m[4] ? +m[4] : 0});
  }
  const quotes = [...s.matchAll(Q)].map(m => ({at: m.index, end: m.index + m[0].length, text: m[1]}));
  const edits = [], used = new Set();
  for (const r of refs) {
    const kjv = verses(KJV, r.name, r.c, r.v1, r.v2);
    if (!kjv) { edits.push({at: r.at, end: r.end, put: ''}); continue; }
    // the quote this reference belongs to: right before it, or soon after it ("(John 3:16) I said, “…”")
    let q = null;
    for (const x of quotes) if (!used.has(x) && x.end <= r.at && r.at - x.end <= 6) q = x;
    if (!q) for (const x of quotes) if (!used.has(x) && x.at >= r.end && x.at - r.end <= 60) { q = x; break; }
    if (!q) continue;
    used.add(q);
    const qw = words(q.text);
    if (qw.size < 2) continue;
    const bbe = verses(BBE, r.name, r.c, r.v1, r.v2) || '';
    const here = overlap(qw, words(kjv + ' ' + bbe));
    if (here >= 0.7 && Math.max(pairShare(q.text, kjv), pairShare(q.text, bbe)) >= 0.4) continue; // a faithful quote or close paraphrase
    let best = null, score = 0;
    for (const e of INDEX) { const sc = overlap(qw, e.w); if (sc > score) { score = sc; best = e; } }
    if (best && score >= 0.85 && score > here) {
      const open = r.whole.startsWith('(') ? '(' : '', close = r.whole.endsWith(')') ? ')' : '';
      edits.push({at: r.at, end: r.end, put: open + `${best.b} ${best.c}:${best.v}` + close});
      continue;
    }
    const real = speakable(bbe || kjv);
    if ((!r.v2 || r.v2 === r.v1) && real.split(/\s+/).length <= 30) edits.push({at: q.at + 1, end: q.end - 1, put: real});
    else edits.push({at: q.at, end: q.at + 1, put: ''}, {at: q.end - 1, end: q.end, put: ''}, {at: r.at, end: r.end, put: ''});
  }
  edits.sort((a, b) => b.at - a.at);
  for (const e of edits) s = s.slice(0, e.at) + e.put + s.slice(e.end);
  return s.replace(/\(\s*\)/g, '').replace(/[ \t]+([.,;:!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
}
