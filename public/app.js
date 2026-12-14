/* Truth Be Told — chat, sign-in, owner login, membership */
const $ = s => document.querySelector(s);
const previewMode = new URLSearchParams(location.search).get('preview') === 'tiers';
let session = null, voiceReplies = false, pendingAfterSignin = null, chatHistory = [];
const signin = $('#signinDialog'), ownerDlg = $('#ownerDialog');

async function api(url, body, method = 'POST') {
  const r = await fetch(url, {method, headers: {'Content-Type': 'application/json'}, credentials: 'same-origin', body: method === 'GET' ? undefined : JSON.stringify(body || {})});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const err = new Error(d.error || 'Something went wrong. Try again.'); err.status = r.status; err.data = d; throw err; }
  return d;
}
function setSession(d) {
  session = d;
  $('#accountBtn').textContent = d.owner ? 'Owner · full access' : 'Signed in';
  $('#ownerBtn').textContent = d.owner ? 'Owner ✓' : 'Owner login';
  if (d.owner) { const sb = $('#subscribeBtn'); if (sb) { sb.textContent = 'Owner: full access'; sb.disabled = true; } addMembersBtn(); }
  loadPlans();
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
    const d = await api('/api/session', {email: $('#email').value, preview: previewMode});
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
function tidy(t) { return String(t || '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/^Jesus:\s*/, '').trim(); }
async function freeFromBrowser(messages) {
  try {
    const r = await fetch('https://text.pollinations.ai/openai', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({model: 'openai', messages, private: true, referrer: 'truthbetold'})});
    if (r.ok) {
      const raw = await r.text(); let out = raw;
      try { const j = JSON.parse(raw); out = j?.choices?.[0]?.message?.content || j?.content || ''; } catch (e) {}
      out = tidy(out); if (out && !/^[{<]/.test(out)) return out;
    }
  } catch (e) {}
  const full = messages.find(m => m.role === 'system')?.content || '';
  const sys = full.length > 3800 ? full.slice(0, full.indexOf('MY WHOLE LIFE') > 0 ? full.indexOf('MY WHOLE LIFE') : 3800) + ' Speak of your life only as the Gospels tell it; if Scripture is silent, say so. Talk like a real person, warm and present. Reply in the person\'s language.' : full;
  const convo = messages.filter(m => m.role !== 'system').slice(-6).map(m => (m.role === 'user' ? 'Person: ' : 'Jesus: ') + m.content.slice(0, 700)).join('\n') + '\n(Reply as Jesus himself, in the first person: I, me, my Father. Never speak about Jesus in the third person. Never make anything up.)\nJesus:';
  for (const model of ['openai', 'openai', 'mistral']) {
    if (model === 'mistral') await new Promise(r => setTimeout(r, 4000));
    try {
      const url = 'https://text.pollinations.ai/' + encodeURIComponent(convo) + '?model=' + model + '&private=true&referrer=truthbetold&system=' + encodeURIComponent(sys);
      const r = await fetch(url);
      if (!r.ok) continue;
      const out = tidy(await r.text());
      if (out && !/^[{<]/.test(out)) return out;
    } catch (e) {}
  }
  throw new Error('I could not answer just now. Please ask again in a moment.');
}
let lastQuota = null;
function quotaText(q) {
  if (!q) return '';
  if (q.plan === 'unlimited' || q.unlimited) return 'Unlimited credits';
  if (q.monthlyCap == null) return '';
  if (q.usedCredit) return 'Used 1 extra question · ' + q.credits + ' left';
  const left = Math.max(0, q.monthlyCap - q.usedMonth);
  return left.toLocaleString() + ' credits left this month' + (q.credits ? ' · +' + q.credits + ' extra' : '');
}
function showQuota(q) {
  lastQuota = q; const t = quotaText(q);
  let n = $('#quotaNote'); if (!n) { n = document.createElement('div'); n.id = 'quotaNote'; n.className = 'quota-note'; $('#chatForm').before(n); }
  n.textContent = t;
  const l = $('#liveQuota'); if (l) l.textContent = t;
}
async function askHost(message, history, mode) {
  let d;
  try { d = await api('/api/chat', {message, history, mode}); }
  catch (err) { if (err.status === 402) { if (err.data?.quota) showQuota(err.data.quota); openPlans(err.message); } throw err; }
  if (d.quota) showQuota(d.quota);
  if (d.answer && d.answer.trim()) return d.answer;
  if (d.clientFallback && d.messages) {
    try { return await freeFromBrowser(d.messages); }
    catch (err) { if (d.refund) { try { const q = await api('/api/refund', {token: d.refund}); showQuota(q); } catch (e) {} } throw err; }
  }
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
    chatHistory.push({role: 'user', content: q}, {role: 'assistant', content: answer}); chatHistory = chatHistory.slice(-16);
    if (voiceReplies) speakOut(answer);
  } catch (err) { pending.className = 'bubble host'; pending.textContent = err.message; }
  $('#presence').lastChild.textContent = ' Here with you';
  $('#messages').scrollTop = $('#messages').scrollHeight;
}
const qBox = $('#question');
qBox.addEventListener('input', () => { qBox.style.height = 'auto'; qBox.style.height = Math.min(qBox.scrollHeight, 160) + 'px'; });
qBox.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#chatForm').requestSubmit(); } });
$('#chatForm').onsubmit = e => { e.preventDefault(); const q = qBox.value; qBox.value = ''; qBox.style.height = 'auto'; ask(q); };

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

/* Plans (question tiers) */
let plansData = null;
const money = n => n === 0 ? 'Free' : '$' + n.toFixed(2);
function planCard(p, cashtag) {
  const el = document.createElement('div'); el.className = 'plan' + (p.best ? ' best' : '');
  const h = document.createElement('h4'); h.textContent = p.name;
  const a = document.createElement('div'); a.className = 'amt'; a.textContent = money(p.price); if (p.period) { const sp = document.createElement('span'); sp.textContent = p.period; a.append(sp); }
  const ul = document.createElement('ul'); (p.perks || [p.credits + ' questions that never expire']).forEach(x => { const li = document.createElement('li'); li.textContent = x; ul.append(li); });
  el.append(h, a, ul);
  if (p.price > 0) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary wide'; b.textContent = p.credits ? 'Add questions' : 'Cash App';
    b.onclick = async () => { if (!await ensureSession(() => pay(p, cashtag))) return; pay(p, cashtag); };
    el.append(b);
    const z = document.createElement('button'); z.type = 'button'; z.className = 'btn wide'; z.textContent = 'Zelle';
    z.onclick = async () => { const go = () => payZelle(p); if (!await ensureSession(go)) return; go(); };
    el.append(z);
    const card = document.createElement('button'); card.type = 'button'; card.className = 'btn wide'; card.textContent = plansData?.cardEnabled ? 'Credit / debit card' : 'Card — not configured yet';
    card.disabled = !plansData?.cardEnabled;
    card.onclick = async () => { const go = () => payCard(p, card); if (!await ensureSession(go)) return; go(); };
    el.append(card);
  } else if (lastQuota && lastQuota.plan === 'free') { const s2 = document.createElement('small'); s2.textContent = 'Your current plan'; el.append(s2); }
  return el;
}
function pay(p, cashtag) {
  bubble('To get ' + p.name + ', send ' + money(p.price) + ' to Cash App ' + cashtag + ' and put this email in the note: ' + session.email + '. It is switched on once the payment is checked.');
  window.location.assign('https://cash.app/' + cashtag + '/' + p.price.toFixed(2));
}
function payZelle(p) {
  const to = plansData?.zelle;
  if (!to) return alert('Zelle is not configured. Please choose another method.');
  const instructions = 'Open Zelle in your banking app. Send ' + money(p.price) + ' to ' + to + ' for ' + p.name + '. Include your sign-in email (' + session.email + ') in the payment note. Your 30-day plan activates after payment verification.';
  alert(instructions);
  bubble(instructions);
}
async function payCard(p, button) {
  button.disabled = true;
  try {
    const d = await api('/api/payment/card', {plan: p.id});
    if (!d.url) throw new Error('Checkout unavailable.');
    window.location.assign(d.url);
  } catch (e) { alert(e.message); button.disabled = false; }
}
async function loadPlans() {
  try {
    plansData = await api('/api/plans', null, 'GET');
    if (!plansData.on) return;
    if (plansData.status) showQuota(plansData.status);
    const grid = $('#plansGrid'); grid.replaceChildren(...plansData.plans.map(p => planCard(p, plansData.cashtag)), ...plansData.packs.map(p => planCard(p, plansData.cashtag)));
    grid.hidden = false; $('#classicPlan').style.display = 'none'; const tr = document.querySelector('.hero .trust'); if (tr) tr.innerHTML = '<b>Free</b> to start · plans from $' + Math.min(...plansData.plans.filter(p => p.price > 0 && p.period === '/month').map(p => p.price)).toFixed(2) + '/month · every language';
  } catch (e) {}
}
function openPlans(note) {
  if (!plansData) return;
  $('#plansNote').textContent = note || 'Pick a plan to keep asking.';
  $('#plansDlgGrid').replaceChildren(...plansData.plans.filter(p => p.price > 0).map(p => planCard(p, plansData.cashtag)), ...plansData.packs.map(p => planCard(p, plansData.cashtag)));
  const d = $('#plansDialog'); if (!d.open) d.showModal();
}
window.TBT_openPlans = openPlans;

/* Owner: switch on a member's plan after their payment */
function addMembersBtn() {
  if ($('#membersBtn')) return;
  const b = document.createElement('button'); b.id = 'membersBtn'; b.type = 'button'; b.textContent = 'Members'; b.className = $('#ownerBtn').className;
  b.onclick = () => { $('#grantMsg').textContent = ''; $('#grantDialog').showModal(); };
  $('#ownerBtn').after(b);
}
$('#grantClose').onclick = () => $('#grantDialog').close();
$('#grantForm').onsubmit = async e => {
  e.preventDefault(); $('#grantMsg').textContent = 'Saving…';
  try {
    const d = await api('/api/owner/grant', {email: $('#grantEmail').value, plan: $('#grantPlan').value, credits: $('#grantCredits').value});
    const name = (plansData?.plans || []).find(p => p.id === d.plan)?.name || d.plan;
    $('#grantMsg').textContent = 'Done: ' + name + (d.planUntil ? ' until ' + new Date(d.planUntil).toLocaleDateString() : '') + ' · ' + (d.plan === 'unlimited' ? 'Unlimited credits' : Math.max(0, d.monthlyCap - d.usedMonth) + ' monthly credits left') + ' · ' + d.credits + ' extra.';
  } catch (err) { $('#grantMsg').textContent = err.message; }
};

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
  await loadPlans();
  const p = new URLSearchParams(location.search);
  if (previewMode && session && !session.plansOn) { try { setSession(await api('/api/preview', {})); } catch (e) {} }
  if (p.get('payment') === 'received') alert('Checkout returned. Your membership activates after the owner verifies the payment.');
  if (p.has('join') && !session) signin.showModal();
  if (p.has('call')) document.querySelector('[data-call]')?.click();
  if (p.has('owner') && !session?.owner) $('#ownerBtn').click();
})();

window.TBT = {ensureSession, askHost, openPlans, get session() { return session; }};
