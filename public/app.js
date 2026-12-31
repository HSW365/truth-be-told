/* Truth Be Told — chat, sign-in, owner login, membership */
const $ = s => document.querySelector(s);
const previewMode = new URLSearchParams(location.search).get('preview') === 'tiers';
let session = null, voiceReplies = true, pendingAfterSignin = null, chatHistory = [];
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
  if (!session) await restore;
  if (session) return true;
  pendingAfterSignin = next || null;
  if(new URLSearchParams(location.search).has('owner')){$('#ownerBtn').click();return false;}
  signin.showModal(); setTimeout(() => $('#email').focus(), 50);
  return false;
}
$('#accountBtn').onclick = () => { if (session) { if (confirm('Sign out?')) { api('/api/session', null, 'DELETE').finally(() => { try { localStorage.removeItem('hsw_owner'); } catch (e) {} location.reload(); }); } } else signin.showModal(); };
function resumeAction(){
  const next=pendingAfterSignin; pendingAfterSignin=null;
  if(next)next();
}
$('#usePin').onclick=()=>{signin.close();$('#ownerBtn').click();};
$('#signinClose').onclick=()=>{pendingAfterSignin=null;signin.close();};
for(const dialog of [signin,ownerDlg]) dialog.addEventListener('cancel',()=>{pendingAfterSignin=null;});
$('#signinForm').onsubmit = async e => {
  e.preventDefault(); $('#signinMessage').textContent = '';
  try {
    const d = await api('/api/session', {email: $('#email').value, preview: previewMode});
    setSession(d); signin.close();
    resumeAction();
  } catch (err) { $('#signinMessage').textContent = err.message; }
};

/* Owner login: PIN only, checked on the server */
$('#ownerBtn').onclick = () => {
  if (session?.owner) { if (confirm('Sign out of owner mode?')) { api('/api/session', null, 'DELETE').finally(() => { try { localStorage.removeItem('hsw_owner'); } catch (e) {} location.reload(); }); } return; }
  $('#ownerEmail')?.remove();
  $('#ownerMsg').textContent = ''; $('#ownerPin').value = '';
  ownerDlg.showModal(); setTimeout(() => $('#ownerPin').focus(), 50);
};
$('#ownerClose').onclick = () => {pendingAfterSignin=null;ownerDlg.close();};
$('#ownerPin').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
$('#ownerForm').onsubmit = async e => {
  e.preventDefault(); const go = $('#ownerGo'); go.disabled = true; $('#ownerMsg').textContent = '';
  try {
    const d = await api('/api/owner/login', {pin: $('#ownerPin').value});
    try { localStorage.removeItem('tbt_owner_email'); if (d.token) localStorage.setItem('hsw_owner', d.token); } catch (e) {}
    $('#ownerPin').value=''; setSession(d); ownerDlg.close(); resumeAction();
  } catch (err) { $('#ownerMsg').textContent = err.message; $('#ownerPin').value = ''; }
  go.disabled = false;
};


/* Ask the host: server first (paid model, then free model); if the server can't reach a model, the browser asks the free model directly */
function tidy(t) { return String(t || '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/^Jesus:\s*/, '').trim(); }
let lastQuota = null;
function quotaText(q) {
  if (!q) return '';
  if (q.plan === 'unlimited' || q.unlimited) return 'Unlimited questions';
  if (q.dailyCap == null) return '';
  if (q.usedCredit) return 'Used 1 extra question · ' + q.credits + ' left';
  const left = Math.max(0, q.leftToday);
  return left.toLocaleString() + (left === 1 ? ' question' : ' questions') + ' left today' + (q.credits ? ' · +' + q.credits + ' extra' : '');
}
function showQuota(q) {
  lastQuota = q; const t = quotaText(q);
  let n = $('#quotaNote'); if (!n) { n = document.createElement('div'); n.id = 'quotaNote'; n.className = 'quota-note'; $('#chatForm').before(n); }
  n.textContent = t;
  const l = $('#liveQuota'); if (l) l.textContent = t;
}
async function askHost(message, history, mode, image) {
  let d;
  try { d = await api('/api/chat', {message, history, mode, ...(image ? {image} : {})}); }
  catch (err) { if (err.status === 402) { if (err.data?.quota) showQuota(err.data.quota); openPlans(err.message); } throw err; }
  if (d.quota) showQuota(d.quota);
  if (d.offline && d.relay) {
    try {
      // The free AI gives each phone one reply every 45 seconds, so wait out the gap instead of failing.
      const freeAsk = async () => {
        const last = +localStorage.getItem('tbtFreeAt') || 0, gap = 46000 - (Date.now() - last);
        if (gap > 0) { window.dispatchEvent(new CustomEvent('tbt-waiting', {detail: {ms: gap}})); await new Promise(r => setTimeout(r, gap)); }
        localStorage.setItem('tbtFreeAt', String(Date.now()));
        const r = await fetch('https://text.pollinations.ai/openai', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({model: 'openai', messages: d.relay.messages, max_tokens: d.relay.max_tokens, referrer: 'truthbetold', private: true})});
        const j = r.ok ? await r.json().catch(() => null) : null;
        return {r, text: j?.choices?.[0]?.message?.content};
      };
      let {r, text} = await freeAsk();
      if (!(r.ok && text && text.trim()) && (r.status === 429 || r.status === 402)) { localStorage.setItem('tbtFreeAt', String(Date.now())); ({r, text} = await freeAsk()); }
      if (r.ok && text && text.trim()) {
        const f = await api('/api/chat/relayed', {token: d.relay.token, answer: text});
        if (f.quota) showQuota(f.quota);
        if (f.answer) return f.answer;
      }
    } catch (err) { if (err.status === 402) { if (err.data?.quota) showQuota(err.data.quota); openPlans(err.message); throw err; } }
  }
  if (d.answer && d.answer.trim()) return d.answer;

  throw new Error('I could not answer just now. Please ask again in a moment.');
}

/* Chat */
function bubble(text, who = 'host') { const el = document.createElement('div'); el.className = 'bubble ' + who; el.textContent = text; $('#messages').append(el); $('#messages').scrollTop = $('#messages').scrollHeight; return el; }
async function ask(q) {
  window.TBTVoice?.stop();
  q = (q || '').trim(); if (!q) return;
  if (!await ensureSession(() => ask(q))) return;
  bubble(q, 'user'); const pending = bubble('…', 'host wait'); $('#presence').lastChild.textContent = ' Typing…';
  try {
    const answer = await askHost(q, chatHistory);
    pending.className = 'bubble host'; pending.textContent = answer;
    chatHistory.push({role: 'user', content: q}, {role: 'assistant', content: answer}); chatHistory = chatHistory.slice(-16);
    lastSpokenAnswer=answer; if (voiceReplies&&!window.TBTCall?.open) speakOut(answer);
  } catch (err) { pending.className = 'bubble host'; pending.textContent = err.message; }
  $('#presence').lastChild.textContent = ' Here with you';
  $('#messages').scrollTop = $('#messages').scrollHeight;
}
const qBox = $('#question');
qBox.addEventListener('input', () => { qBox.style.height = 'auto'; qBox.style.height = Math.min(qBox.scrollHeight, 160) + 'px'; });
qBox.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#chatForm').requestSubmit(); } });
$('#chatForm').onsubmit = e => { e.preventDefault(); const q = qBox.value; qBox.value = ''; qBox.style.height = 'auto'; ask(q); };

let chatRecording=null;
$('#micBtn').onclick=async()=>{
  window.TBTVoice?.prime();window.TBTVoice?.stop();
  if(!await ensureSession(()=>{$('#voiceStatus').textContent='Signed in. Tap the mic to start speaking.';}))return;
  const btn=$('#micBtn'),status=$('#voiceStatus');
  if(chatRecording){chatRecording.stop();return;}
  if(window.TBTRecorder?.supported()){
    btn.classList.add('on');status.textContent='Allow microphone access…';
    const clear=()=>{chatRecording=null;btn.classList.remove('on');};
    chatRecording=window.TBTRecorder.record({automatic:true,
      onReady:()=>status.textContent='Listening… speak now, or tap again to send',
      onProcessing:()=>status.textContent='Transcribing…',
      onText:q=>{clear();status.textContent='';qBox.value=q;$('#chatForm').requestSubmit();},
      onEmpty:()=>{clear();status.textContent='No speech heard. Try again.';},
      onError:e=>{clear();status.textContent=e?.name==='NotAllowedError'?'Allow microphone access in Safari or browser settings.':e?.message||'Microphone unavailable.';}
    });return;
  }
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){status.textContent='Open this site in Safari or Chrome to use the microphone.';return;}
  const rec=new SR();rec.lang=navigator.language||'en-US';rec.interimResults=true;
  btn.classList.add('on');status.textContent='Listening…';chatRecording=rec;
  rec.onresult=e=>{qBox.value=Array.from(e.results).map(r=>r[0].transcript).join(' ');};
  rec.onerror=e=>{if(chatRecording!==rec)return;chatRecording=null;btn.classList.remove('on');if(e.error==='no-speech'){status.textContent='No speech heard. Try again.';return;}window.TBTRecorder?.reset();if(window.TBTRecorder?.supported()){btn.click();return;}status.textContent='Device dictation unavailable. Tap mic again to retry recording.';};
  rec.onend=()=>{if(chatRecording!==rec)return;chatRecording=null;btn.classList.remove('on');if(qBox.value.trim())$('#chatForm').requestSubmit();};
  try{rec.start();}catch{chatRecording=null;btn.classList.remove('on');status.textContent='Microphone unavailable.';}
};
document.addEventListener('tbt-call-start',()=>{
  const old=chatRecording;chatRecording=null;old?.abort?.();
  $('#micBtn').classList.remove('on');$('#voiceStatus').textContent='';
});
let lastSpokenAnswer='';
function speakOut(text){
  const status=$('#voiceStatus');
  window.TBTVoice.play(text,{start:()=>status.textContent='Speaking…',end:()=>status.textContent='',error:()=>status.textContent='Voice unavailable. Check media volume or allow audio, then tap Replay voice.'});
}
$('#voiceReplyBtn').onclick=()=>{
  window.TBTVoice.prime();voiceReplies=!voiceReplies;
  $('#voiceReplyBtn').textContent='Speak answers: '+(voiceReplies?'ON':'OFF');$('#voiceReplyBtn').setAttribute('aria-pressed',String(voiceReplies));
  if(!voiceReplies)window.TBTVoice.stop();else if(lastSpokenAnswer)speakOut(lastSpokenAnswer);
};
$('#replayVoice').onclick=()=>{window.TBTVoice.prime();if(lastSpokenAnswer)speakOut(lastSpokenAnswer);else speakOut('Peace be with you.');};
/* Membership */
$('#subscribeBtn').onclick = async () => { if (!await ensureSession(() => openPlans())) return; openPlans(); };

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
    if (plansData?.cardEnabled) {
      const card = document.createElement('button'); card.type = 'button'; card.className = 'btn wide'; card.textContent = 'Credit / debit card';
      card.onclick = async () => { const go = () => payCard(p, card); if (!await ensureSession(go)) return; go(); };
      el.append(card);
    }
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
    grid.hidden = false; $('#classicPlan').style.display = 'none'; 
  } catch (e) {}
}
function openPlans(note) {
  if (!plansData) { loadPlans().then(() => { if (plansData) openPlans(note); else alert('Membership plans are temporarily unavailable. Please try again.'); }); return; }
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
    $('#grantMsg').textContent = 'Done: ' + name + (d.planUntil ? ' until ' + new Date(d.planUntil).toLocaleDateString() : '') + ' · ' + (d.plan === 'unlimited' ? 'Unlimited questions' : Math.max(0, d.leftToday) + ' left today') + ' · ' + d.credits + ' extra.';
  } catch (err) { $('#grantMsg').textContent = err.message; }
};

/* Hero video: show once it can play */
const hv = $('#heroVideo');
if (hv) { const on = () => hv.classList.add('on'); hv.addEventListener('playing', on); hv.addEventListener('error', () => hv.remove(), true); }

/* Restore session before opening any sign-in prompt. */
const restore=(async () => {
  try { const d = await api('/api/session', null, 'GET'); setSession(d); }
  catch (e) {
    let t = null; try { t = localStorage.getItem('hsw_owner'); } catch (x) {}
    if (t) { try { setSession(await api('/api/session/owner', {token: t})); } catch (x) {} }
  }
})();
restore.then(async()=>{
  if(!session)loadPlans();
  const p = new URLSearchParams(location.search);
  if (previewMode && session && !session.plansOn) { try { setSession(await api('/api/preview', {})); } catch (e) {} }
  if (p.get('payment') === 'received') alert('Checkout returned. Your membership activates after the owner verifies the payment.');
  if (p.has('join') && !session && !p.has('owner') && !p.has('call')) signin.showModal();
  if (p.has('call')&&(!p.has('owner')||session?.owner)) document.querySelector('[data-call]')?.click();
  if(p.has('owner')&&!session?.owner){
    if(p.has('call'))pendingAfterSignin=()=>document.querySelector('[data-call]')?.click();
    $('#ownerBtn').click();
  }
});

window.TBT = {ensureSession, askHost, openPlans, get session() { return session; }};
