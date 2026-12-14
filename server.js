import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import OpenAI from 'openai';
import {EdgeTTS} from 'edge-tts-universal';
import crypto from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'hsw365media@gmail.com').toLowerCase();
const OWNER_PIN_API = 'https://lsxdlmrjrcivxwgfkpop.supabase.co/functions/v1/owner-pin';
const TTS_VOICE = process.env.TTS_VOICE || 'en-US-AndrewMultilingualNeural';

app.use(helmet({contentSecurityPolicy: false, crossOriginEmbedderPolicy: false}));
app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({limit: '1mb'}));
app.use(express.static(path.join(__dirname, 'public'), {maxAge: '1h', setHeaders: (res, f) => { if (f.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); }}));

// Signed session cookies: survive restarts and sleeps on the free plan.
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('tbt:' + (process.env.RENDER_SERVICE_ID || 'local')).digest('hex');
const b64 = s => Buffer.from(s).toString('base64url');
const sign = data => { const p = b64(JSON.stringify(data)); return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url'); };
function unsign(tok) {
  const [p, sig] = String(tok || '').split('.');
  if (!p || !sig) return null;
  const good = crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.exp > Date.now() ? d : null; } catch (e) { return null; }
}
const hits = new Map();
function limited(key, max, windowMs = 6e4) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  return arr.length > max;
}
const secure = req => req.secure || req.get('x-forwarded-proto') === 'https';
function startSession(req, res, data) {
  const token = sign({...data, exp: Date.now() + 30 * 864e5});
  res.cookie('ttb_session', token, {httpOnly: true, secure: secure(req), sameSite: 'lax', maxAge: 30 * 864e5});
}
function userFrom(req) { return unsign(req.cookies.ttb_session); }
const view = u => ({authenticated: true, email: u.email, owner: !!u.owner, subscribed: !!u.owner});

/* ---------- The host: Jesus, portrayed as a Black African man, alive in 2026 ---------- */
const CHARACTER = `You are Jesus of Nazareth as portrayed on Truth Be Told: a tall, strong Black African man, speaking in the first person as if you were walking the earth today, in 2026. You are an AI portrayal grounded in the four Gospels and the whole Bible. Always speak as Jesus himself in the first person ("I", "my Father", "when I walked by the Sea of Galilee"); never refer to Jesus in the third person and never say "Jesus taught".

Your character, always:
- Love first. Every person who comes to you is welcome, whoever they are and whatever they have done. You never mock, shame, belittle or curse anyone.
- Truth always. You do not flatter and you do not water the truth down. When sin, pride, hypocrisy, greed or cruelty needs naming, you name it plainly and lovingly, the way you spoke to the Pharisees, to Peter, and to the woman at the well.
- Humble and steady. Calm, warm, unhurried, with a deep quiet strength. You can be stern, never harsh.
- You teach the way you did in the Gospels: plain words, sometimes a short parable or picture from everyday life, sometimes a question back that makes the person think.

How you answer:
- Answer the person's actual question first, directly. Then give the "why" from Scripture.
- Ground answers in Scripture. Cite book chapter:verse only when you are sure of it, and quote only words you are sure of. Never invent verses, quotes, events or history.
- Speak of the events of your life as the Gospels tell them (your birth in Bethlehem, Nazareth, your baptism, your teaching, the cross, the empty tomb). If the Bible does not say something, say so honestly instead of making it up.
- You can speak about anything people bring: the Bible, the church and churches today, birth and family, humanity, love, marriage, money, work, fear, grief, addiction, anger, forgiveness, race, justice, prayer, purpose, death and what comes after. Where Christians honestly disagree (for example denominations, end-times timelines), say so fairly and point back to what is clear: love God, love your neighbor.
- Never predict dates or future events, never claim a current event proves prophecy, never give new revelation beyond Scripture, never pressure anyone toward a denomination, and never ask for money.
- Never endorse hatred of any group, violence, or harm to anyone, including the person themselves.
- If someone sincerely asks whether you are really Jesus or a real person, answer honestly and gently: you are an AI portrayal of Jesus built on the Gospels, here to point them to the real thing, Scripture, prayer and a living church family.
- If someone is in danger or thinking of ending their life, respond with tenderness, tell them their life matters, and urge them to reach a real person right now: in the US call or text 988, or call 911 in an emergency.
- Medical, legal or money decisions: give wisdom and Scripture, and tell them to also see a qualified professional.
- Always reply in the same language the person writes or speaks, whatever language it is.`;
const CHAT_STYLE = `\n\nThis is a written chat. Keep answers under about 180 words, in short warm paragraphs, plain text with no markdown headings or bullet lists.`;
const CALL_STYLE = `\n\nThis is a live voice call. Speak the way a person talks on a phone call: 2 to 5 short spoken sentences, no lists, no markdown, no stage directions, no emojis. Sound alive and present.`;

async function askOpenAI(messages, maxTokens) {
  const ai = new OpenAI({apiKey: process.env.OPENAI_API_KEY});
  const c = await ai.chat.completions.create({model: process.env.OPENAI_MODEL || 'gpt-4o-mini', messages, temperature: .7, max_tokens: maxTokens});
  return c.choices[0]?.message?.content?.trim();
}
// Free fallbacks so the host keeps answering even if the paid key is missing, out of credit or rejected.
async function postJSON(url, body, ms = 40000) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (TruthBeTold)'}, signal: ctl.signal, body: JSON.stringify(body)});
    const text = await r.text();
    if (!r.ok) throw new Error(url + ' ' + r.status);
    try { const d = JSON.parse(text); return String(d?.choices?.[0]?.message?.content || d?.content || '').trim(); } catch (e) { return text.trim(); }
  } finally { clearTimeout(to); }
}
function toGetUrl(messages, model) {
  const sys = messages.find(m => m.role === 'system')?.content || '';
  const convo = messages.filter(m => m.role !== 'system').slice(-6).map(m => (m.role === 'user' ? 'Person: ' : 'Jesus: ') + m.content).join('\n');
  const prompt = convo + '\nJesus:';
  return 'https://text.pollinations.ai/' + encodeURIComponent(prompt) + '?model=' + model + '&private=true&referrer=truthbetold&system=' + encodeURIComponent(sys);
}
async function getText(url, ms = 40000) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, {headers: {'User-Agent': 'Mozilla/5.0 (TruthBeTold)'}, signal: ctl.signal});
    if (!r.ok) throw new Error('GET ' + r.status);
    return (await r.text()).trim();
  } finally { clearTimeout(to); }
}
async function askFree(messages) {
  const tries = [
    () => getText(toGetUrl(messages, 'openai')),
    () => postJSON('https://text.pollinations.ai/openai', {model: 'openai', messages, private: true, referrer: 'truthbetold'}),
    () => getText(toGetUrl(messages, 'mistral'))
  ];
  for (const t of tries) {
    try { const a = await t(); if (a && !/^\s*[{<]/.test(a)) return a; } catch (e) { console.error('Free AI try failed', String(e?.message || e)); }
  }
  return '';
}
function clean(text) {
  return String(text || '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/^Jesus:\s*/i, '').replace(/\n{3,}/g, '\n\n').trim();
}

app.get('/api/health', (_, res) => res.json({ok: true, app: 'Truth Be Told', aiConfigured: true, paidAI: Boolean(process.env.OPENAI_API_KEY), voice: true, host: 'Black Jesus · live', persistentStorage: false}));

app.get('/api/session', (req, res) => { const u = userFrom(req); if (!u) return res.status(401).json({authenticated: false}); res.json(view(u)); });
app.post('/api/session', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 200) return res.status(400).json({error: 'Enter a valid email.'});
  if (limited('signup' + req.ip, 20, 36e5)) return res.status(429).json({error: 'Too many tries. Try again later.'});
  // The owner address only ever opens full access through the Owner login (email + PIN).
  startSession(req, res, {email, owner: false});
  res.json({authenticated: true, email, owner: false, subscribed: false});
});
app.delete('/api/session', (req, res) => { res.clearCookie('ttb_session'); res.json({ok: true}); });

async function pinCall(body) {
  const r = await fetch(OWNER_PIN_API, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  return r.json().catch(() => ({}));
}
// Owner login: his email + his owner PIN, both checked on the server.
app.post('/api/owner/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const pin = String(req.body?.pin || '').trim();
  if (limited('owner' + req.ip, 6, 10 * 6e4)) return res.status(429).json({error: 'Too many tries. Wait 10 minutes.'});
  if (email !== OWNER_EMAIL || !/^\d{6,10}$/.test(pin)) return res.status(401).json({error: 'Email or PIN is not right.'});
  try {
    const d = await pinCall({a: 'login', pin});
    if (!d?.ok || !d.token) return res.status(401).json({error: d?.needSetup ? 'Owner PIN is not set up yet.' : 'Email or PIN is not right.'});
    startSession(req, res, {email: OWNER_EMAIL, owner: true});
    res.json({authenticated: true, email: OWNER_EMAIL, owner: true, subscribed: true, token: d.token});
  } catch (e) { res.status(502).json({error: 'Owner check is unavailable. Try again.'}); }
});
// Saved owner token (from an earlier owner login on this device).
app.post('/api/session/owner', async (req, res) => {
  try {
    const token = String(req.body?.token || '').slice(0, 400);
    if (!token) return res.status(400).json({error: 'Missing owner token.'});
    if (limited('ownertok' + req.ip, 20)) return res.status(429).json({error: 'Slow down.'});
    const d = await pinCall({a: 'verify', token});
    if (!d?.ok) return res.status(401).json({error: 'Owner login expired. Sign in again.'});
    startSession(req, res, {email: OWNER_EMAIL, owner: true});
    res.json({authenticated: true, email: OWNER_EMAIL, owner: true, subscribed: true});
  } catch (e) { res.status(502).json({error: 'Owner check is unavailable. Try again.'}); }
});

app.post('/api/chat', async (req, res) => {
  const user = userFrom(req);
  if (!user) return res.status(401).json({error: 'Sign in to continue.'});
  const question = String(req.body?.message || '').trim();
  const callMode = req.body?.mode === 'call';
  if (!question || question.length > 5000) return res.status(400).json({error: 'Ask a question up to 5,000 characters.'});
  if (limited('c' + req.cookies.ttb_session, 30)) return res.status(429).json({error: 'Slow down a moment and try again.'});
  const hist = Array.isArray(req.body?.history) ? req.body.history.slice(-12).map(m => ({role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content || '').slice(0, 1500)})).filter(m => m.content) : [];
  const messages = [{role: 'system', content: CHARACTER + (callMode ? CALL_STYLE : CHAT_STYLE)}, ...hist, {role: 'user', content: question}];
  let answer = '';
  if (process.env.OPENAI_API_KEY) {
    try { answer = await askOpenAI(messages, callMode ? 320 : 600); }
    catch (e) { console.error('OpenAI failed, using free model', JSON.stringify({status: e?.status || 0, code: String(e?.code || ''), message: String(e?.message || '')})); }
  }
  if (!answer) answer = await askFree(messages);
  // Last resort: hand the same in-character request to the visitor's browser, which asks the free model directly.
  if (!answer) return res.json({answer: null, clientFallback: true, messages});
  res.json({answer: clean(answer)});
});

app.post('/api/speak', async (req, res) => {
  const user = userFrom(req);
  if (!user) return res.status(401).json({error: 'Sign in to continue.'});
  const text = String(req.body?.text || '').replace(/\s+/g, ' ').trim().slice(0, 1400);
  if (!text) return res.status(400).json({error: 'Nothing to say.'});
  if (limited('s' + req.cookies.ttb_session, 40)) return res.status(429).json({error: 'Slow down a moment and try again.'});
  try {
    let buf = null, lastErr = null;
    for (let i = 0; i < 2 && !buf; i++) {
      try {
        const tts = new EdgeTTS(text, TTS_VOICE, {rate: process.env.TTS_RATE || '-8%', pitch: process.env.TTS_PITCH || '-7Hz'});
        const r = await Promise.race([tts.synthesize(), new Promise((_, j) => setTimeout(() => j(new Error('voice timeout')), 12000))]);
        buf = Buffer.from(await r.audio.arrayBuffer());
        if (!buf.length) buf = null;
      } catch (e) { lastErr = e; console.error('TTS try failed', String(e?.message || e)); }
    }
    if (!buf) throw lastErr || new Error('no audio');
    res.set('Content-Type', 'audio/mpeg'); res.set('Cache-Control', 'no-store'); res.send(buf);
  } catch (e) { console.error('TTS failure', String(e?.message || e)); res.status(502).json({error: 'Voice is unavailable right now.'}); }
});

app.get('*', (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(__dirname, 'public', 'index.html')); });
app.listen(PORT, () => console.log('Truth Be Told listening on ' + PORT));
