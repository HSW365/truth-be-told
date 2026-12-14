/* Truth Be Told — chat, sign-in, owner login, membership */
const $ = s => document.querySelector(s);
let session = null, voiceReplies = false, pendingAfterSignin = null, chatHistory = [];
const signin = $('#signinDialog'), ownerDlg = $('#ownerDialog');

async function api(url, body, method = 'POST') {
  const r = await fetch(url, {method, headers: {'Content-Type': 'application/json'}, credentials: 'same-origin', body: method === 'GET' ? undefined : JSON.stringify(body || {})});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
  return d;
}
function setSession(d) {
  session = d;
  $('#accountBtn').textContent = d.owner ? 'Owner · full access' : 'Signed in';
  $('#ownerBtn').textContent = d.owner ? 'Owner ✓' : 'Owner login';
  if (d.owner) { const sb = $('#subscribeBtn'); if (sb) { sb.textContent = 'Owner: full access'; sb.disabled = true; } }
}
async function ensureSession(next) {
  if (session) return true;
  pendingAfterSignin = next || null;
  signin.showModal(); setTimeout(() => $('#email').focus(), 50);
  return false;
}
$('#accountBtn').onclick = () => { if (session) { if (confirm('Sign out?')) { api('/api/session', null, 'DELETE').finally(() => { try { localStorage.removeItem('hsw_owner'); } catch (e) {} location.reload(); }); } } else signin.showModal(); };
$('#signinForm').onsubmit = async e => {
  e.preventDefault(); $('#signinMessage').textContent = '';
  try {
    const d = await api('/api/session', {email: $('#email').value});
    setSession(d); signin.close();
    const n = pendingAfterSignin; pendingAfterSignin = null; if (n) n();
  } catch (err) { $('#signinMessage').textContent = err.message; }
};

/* Owner login: email + PIN, checked on the server */
$('#ownerBtn').onclick = () => {
  if (session?.owner) { if (confirm('Sign out of owner mode?')) { api('/api/session', null, 'DELETE').finally(() => { try { localStorage.removeItem('hsw_owner'); } catch (e) {} location.reload(); }); } return; }
  try { const em = localStorage.getItem('tbt_owner_email'); if (em) $('#ownerEmail').value = em; } catch (e) {}
  $('#ownerMsg').textContent = ''; $('#ownerPin').value = '';
  ownerDlg.showModal(); setTimeout(() => ($('#ownerEmail').value ? $('#ownerPin') : $('#ownerEmail')).focus(), 50);
};
$('#ownerClose').onclick = () => ownerDlg.close();
$('#ownerPin').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
$('#ownerForm').onsubmit = async e => {
  e.preventDefault(); const go = $('#ownerGo'); go.disabled = true; $('#ownerMsg').textContent = '';
  try {
    const d = await api('/api/owner/login', {email: $('#ownerEmail').value, pin: $('#ownerPin').value});
    try { localStorage.setItem('tbt_owner_email', d.email); if (d.token) localStorage.setItem('hsw_owner', d.token); } catch (e) {}
    setSession(d); ownerDlg.close();
  } catch (err) { $('#ownerMsg').textContent = err.message; $('#ownerPin').value = ''; }
  go.disabled = false;
};


/* Ask the host: server first (paid model, then free model); if the server can't reach a model, the browser asks the free model directly */
async function freeFromBrowser(messages) {
  const sys = messages.find(m => m.role === 'system')?.content || '';
  const convo = messages.filter(m => m.role !== 'system').slice(-6).map(m => (m.role === 'user' ? 'Person: ' : 'Jesus: ') + m.content).join('\n') + '\n(Reply as Jesus himself, in the first person: I, me, my Father. Never speak about Jesus in the third person.)\nJesus:';
  for (const model of ['openai', 'mistral']) {
    try {
      const url = 'https://text.pollinations.ai/' + encodeURIComponent(convo) + '?model=' + model + '&private=true&referrer=truthbetold&system=' + encodeURIComponent(sys);
      const r = await fetch(url);
      if (!r.ok) continue;
      const out = (await r.text()).replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/^Jesus:\s*/, '').trim();
      if (out && !/^[{<]/.test(out)) return out;
    } catch (e) {}
  }
  throw new Error('I could not answer just now. Please ask again in a moment.');
}
async function askHost(message, history, mode) {
  const d = await api('/api/chat', {message, history, mode});
  if (d.answer && d.answer.trim()) return d.answer;
  if (d.clientFallback && d.messages) return freeFromBrowser(d.messages);
  throw new Error('I could not answer just now. Please ask again in a moment.');
}

/* Chat */
function bubble(text, who = 'host') { const el = document.createElement('div'); el.className = 'bubble ' + who; el.textContent = text; $('#messages').append(el); $('#messages').scrollTop = $('#messages').scrollHeight; return el; }
async function ask(q) {
  q = (q || '').trim(); if (!q) return;
  if (!await ensureSession(() => ask(q))) return;
  bubble(q, 'user'); const pending = bubble('…', 'host wait'); $('#presence').lastChild.textContent = ' Typing…';
  try {
    const answer = await askHost(q, chatHistory);
    pending.className = 'bubble host'; pending.textContent = answer;
    chatHistory.push({role: 'user', content: q}, {role: 'assistant', content: answer}); chatHistory = chatHistory.slice(-12);
    if (voiceReplies) speakOut(answer);
  } catch (err) { pending.className = 'bubble host'; pending.textContent = err.message; }
  $('#presence').lastChild.textContent = ' Here with you';
  $('#messages').scrollTop = $('#messages').scrollHeight;
}
const qBox = $('#question');
qBox.addEventListener('input', () => { qBox.style.height = 'auto'; qBox.style.height = Math.min(qBox.scrollHeight, 160) + 'px'; });
qBox.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#chatForm').requestSubmit(); } });
$('#chatForm').onsubmit = e => { e.preventDefault(); const q = qBox.value; qBox.value = ''; qBox.style.height = 'auto'; ask(q); };
document.querySelectorAll('.suggestions button').forEach(b => b.onclick = () => ask(b.textContent));

$('#micBtn').onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('#voiceStatus').textContent = 'Voice typing needs Chrome, Edge or Safari.'; return; }
  const rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true;
  const btn = $('#micBtn'); btn.classList.add('on'); $('#voiceStatus').textContent = 'Listening…';
  rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; qBox.value = t; };
  rec.onerror = () => { $('#voiceStatus').textContent = 'Microphone unavailable.'; };
  rec.onend = () => { btn.classList.remove('on'); $('#voiceStatus').textContent = ''; if (qBox.value.trim()) $('#chatForm').requestSubmit(); };
  rec.start();
};
async function speakOut(text) {
  try {
    const r = await fetch('/api/speak', {method: 'POST', headers: {'Content-Type': 'application/json'}, credentials: 'same-origin', body: JSON.stringify({text})});
    if (!r.ok) throw new Error('voice');
    const a = new Audio(URL.createObjectURL(await r.blob())); await a.play();
  } catch (e) { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(text); u.rate = .93; u.pitch = .8; speechSynthesis.speak(u); } }
}
$('#voiceReplyBtn').onclick = () => { voiceReplies = !voiceReplies; $('#voiceReplyBtn').textContent = 'Speak answers: ' + (voiceReplies ? 'ON' : 'OFF'); $('#voiceReplyBtn').setAttribute('aria-pressed', String(voiceReplies)); };

/* Membership */
function startCashApp() {
  bubble('To join, send $8 to Cash App $HSW365 and put this email in the note: ' + session.email + '. Your membership is switched on once the payment is checked.');
  window.location.assign('https://cash.app/$HSW365/8');
}
$('#subscribeBtn').onclick = async () => { if (!await ensureSession(startCashApp)) return; startCashApp(); };

/* Hero video: show once it can play */
const hv = $('#heroVideo');
if (hv) { const on = () => hv.classList.add('on'); hv.addEventListener('playing', on); hv.addEventListener('error', () => hv.remove(), true); }

/* Restore session (or saved owner token) */
(async () => {
  try { const d = await api('/api/session', null, 'GET'); setSession(d); }
  catch (e) {
    let t = null; try { t = localStorage.getItem('hsw_owner'); } catch (x) {}
    if (t) { try { setSession(await api('/api/session/owner', {token: t})); } catch (x) {} }
  }
  const p = new URLSearchParams(location.search);
  if (p.has('join') && !session) signin.showModal();
  if (p.has('call')) document.querySelector('[data-call]')?.click();
  if (p.has('owner') && !session?.owner) $('#ownerBtn').click();
})();

window.TBT = {ensureSession, askHost, get session() { return session; }};
