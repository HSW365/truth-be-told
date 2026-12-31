/* Truth Be Told · DM Jesus: text him like he's in your DMs. Same AI, same rules, texting style. */
(function () {
  const $ = s => document.querySelector(s);
  const thread = $('#thread'), form = $('#f'), box = $('#t'), statusEl = $('#status span'), sugs = $('#sugs');
  const KEY = 'tbtDM';
  let msgs = [];
  try { msgs = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { msgs = []; }
  let busy = false, session = null;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(msgs.slice(-60))); } catch (e) {} };
  const scroll = () => requestAnimationFrame(() => { thread.scrollTop = thread.scrollHeight; });
  const setStatus = t => { statusEl.textContent = t; };

  async function api(url, body, method = 'POST') {
    const r = await fetch(url, {method, credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: method === 'GET' ? undefined : JSON.stringify(body || {})});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'Something went wrong. Try again.'); e.status = r.status; e.data = d; throw e; }
    return d;
  }

  function wave() { let h = ''; for (let i = 0; i < 18; i++) h += `<s style="height:${4 + Math.round(Math.abs(Math.sin(i * 1.7)) * 12)}px"></s>`; return h; }
  function add(m, {animate = true} = {}) {
    const last = thread.querySelector('.row:last-of-type');
    if (m.role === 'assistant' && last && last.classList.contains('them')) last.classList.remove('last');
    const row = document.createElement('div');
    row.className = 'row ' + (m.role === 'user' ? 'me' : 'them last');
    if (m.role !== 'user') { const im = document.createElement('img'); im.className = 'mini'; im.src = '/media/jesus-aramaic.jpg'; im.alt = ''; row.append(im); }
    const b = document.createElement('div'); b.className = 'b'; b.textContent = m.content; row.append(b);
    thread.append(row);
    if (m.role !== 'user' && m.voice !== false) {
      const v = document.createElement('button'); v.type = 'button'; v.className = 'vn';
      v.innerHTML = `<span class="pl">▶</span><span class="wave">${wave()}</span><span>Hear him</span>`;
      v.onclick = () => playVoice(m.content, v);
      thread.append(v);
    }
    if (animate) row.animate([{opacity: 0, transform: 'translateY(6px)'}, {opacity: 1, transform: 'none'}], {duration: 180});
    scroll();
  }
  function note(html) { const n = document.createElement('div'); n.className = 'note'; n.innerHTML = html; thread.append(n); scroll(); }
  let typingEl = null;
  function typing(on) {
    if (on && !typingEl) { typingEl = document.createElement('div'); typingEl.className = 'row them typing last'; typingEl.innerHTML = '<img class="mini" src="/media/jesus-aramaic.jpg" alt="" style="visibility:visible"><div class="b"><i></i><i></i><i></i></div>'; thread.append(typingEl); scroll(); setStatus('typing…'); }
    if (!on && typingEl) { typingEl.remove(); typingEl = null; setStatus('Active now'); }
  }
  function seen() { thread.querySelectorAll('.seen').forEach(e => e.remove()); const s = document.createElement('div'); s.className = 'seen'; s.textContent = 'Seen'; const rows = thread.querySelectorAll('.row.me'); const r = rows[rows.length - 1]; if (r) r.after(s); }

  // First visit: he says hello first, like a DM that's already open.
  const day = document.createElement('div'); day.className = 'day'; day.textContent = 'Today'; thread.append(day);
  if (!msgs.length) msgs.push({role: 'assistant', content: "Peace be with you. I'm glad you messaged me. What's on your heart tonight?"});
  msgs.forEach(m => add(m, {animate: false}));
  if (msgs.some(m => m.role === 'user')) sugs.style.display = 'none';
  save();

  async function ensureSession() {
    if (session) return true;
    try { session = await api('/api/session', null, 'GET'); return true; } catch (e) {}
    const dlg = $('#who'); dlg.showModal(); setTimeout(() => $('#email').focus(), 60);
    return new Promise(res => {
      $('#whoForm').onsubmit = async ev => {
        ev.preventDefault(); $('#whoErr').textContent = '';
        try { session = await api('/api/session', {email: $('#email').value}); dlg.close(); res(true); }
        catch (e) { $('#whoErr').textContent = e.message; }
      };
      dlg.oncancel = () => res(false);
    });
  }
  function showQuota(q) {
    if (!q || q.dailyCap == null) return;
    const left = Math.max(0, q.leftToday || 0);
    $('#quota').innerHTML = `<img src="/hsw365media-logo.jpg" alt="">${left} free message${left === 1 ? '' : 's'} left today · <a href="/#plans" style="color:#7ab8ff">Plans from $8</a>`;
  }
  // When the server can't reach the free AI, this phone asks it directly (one reply every ~45 seconds per phone).
  async function relay(r) {
    const last = +localStorage.getItem('tbtFreeAt') || 0, gap = 46000 - (Date.now() - last);
    if (gap > 0) await new Promise(ok => setTimeout(ok, gap));
    localStorage.setItem('tbtFreeAt', String(Date.now()));
    const res = await fetch('https://text.pollinations.ai/openai', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({model: 'openai', messages: r.messages, max_tokens: r.max_tokens, referrer: 'truthbetold', private: true})});
    const j = res.ok ? await res.json().catch(() => null) : null;
    const text = j?.choices?.[0]?.message?.content;
    if (!text || !text.trim()) { if (res.status === 429 || res.status === 402) { localStorage.setItem('tbtFreeAt', String(Date.now())); return relay(r); } throw new Error('no answer'); }
    return api('/api/chat/relayed', {token: r.token, answer: text});
  }
  // Long answers arrive as a few texts, the way people text.
  function pieces(text) {
    const parts = String(text).split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    if (parts.length <= 3) return parts.length ? parts : [String(text).trim()];
    return [parts[0], parts.slice(1, -1).join('\n\n'), parts[parts.length - 1]];
  }

  async function send(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    if (!await ensureSession()) return;
    busy = true; sugs.style.display = 'none';
    const history = msgs.slice(-16).map(m => ({role: m.role, content: m.content}));
    const mine = {role: 'user', content: text}; msgs.push(mine); save(); add(mine);
    box.value = ''; resize();
    setTimeout(() => { seen(); typing(true); }, 600);
    try {
      let d = await api('/api/chat', {message: text, history, mode: 'dm'});
      if (d.quota) showQuota(d.quota);
      if (d.offline && d.relay) { const f = await relay(d.relay); if (f.quota) showQuota(f.quota); d = f; }
      if (!d.answer || /^Scripture guide \(offline/.test(d.answer)) throw new Error('offline');
      typing(false);
      const ps = pieces(d.answer);
      for (let i = 0; i < ps.length; i++) {
        if (i) { typing(true); await new Promise(ok => setTimeout(ok, Math.min(2200, 500 + ps[i].length * 12))); typing(false); }
        const m = {role: 'assistant', content: ps[i]}; msgs.push(m); save(); add(m);
      }
    } catch (e) {
      typing(false);
      if (e.status === 402) note(`You've used today's free messages. <a href="/#plans">Pick a plan</a> to keep talking, or come back tomorrow.`);
      else if (e.status === 401) { session = null; note('Please start your DM again.'); }
      else note("He couldn't answer just now. Send it again in a moment.");
    } finally { busy = false; }
  }

  // Voice note: his reply in his voice, played inside your tap so iPhone allows the sound.
  let audio = null;
  async function playVoice(text, btn) {
    if (!await ensureSession()) return;
    thread.querySelectorAll('.vn.playing').forEach(x => x.classList.remove('playing'));
    if (audio && !audio.paused && audio._btn === btn) { audio.pause(); return; }
    audio = audio || new Audio(); audio.playsInline = true; audio._btn = btn;
    audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='; audio.play().catch(() => {});
    btn.querySelector('span:last-child').textContent = 'Loading…';
    try {
      const r = await fetch('/api/speak', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text, language: navigator.language || 'en'})});
      if (!r.ok) throw new Error('voice');
      audio.src = URL.createObjectURL(await r.blob());
      btn.classList.add('playing'); btn.querySelector('span:last-child').textContent = 'Playing';
      audio.onended = audio.onpause = () => { btn.classList.remove('playing'); btn.querySelector('span:last-child').textContent = 'Hear him'; };
      await audio.play();
    } catch (e) { btn.classList.remove('playing'); btn.querySelector('span:last-child').textContent = 'Turn your volume up and tap again'; }
  }

  // Voice message in: the phone's own dictation, then it sends.
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('#mic'); let rec = null;
  mic.onclick = () => {
    if (!SR) { note('Your browser can’t take voice here. Type your message, or open this page in Safari or Chrome.'); return; }
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = false;
    let heard = ''; mic.classList.add('rec'); box.placeholder = 'Listening…';
    rec.onresult = e => { heard = Array.from(e.results).map(x => x[0].transcript).join(' ').trim(); box.value = heard; resize(); };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') note('Allow the microphone to send a voice message, or type instead.'); };
    rec.onend = () => { mic.classList.remove('rec'); box.placeholder = 'Message...'; rec = null; if (heard) send(heard); };
    rec.start();
  };

  function resize() { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 120) + 'px'; form.classList.toggle('has', !!box.value.trim()); }
  box.addEventListener('input', resize);
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !/Mobi|iPhone|Android/.test(navigator.userAgent)) { e.preventDefault(); send(box.value); } });
  form.onsubmit = e => { e.preventDefault(); send(box.value); };
  sugs.querySelectorAll('button').forEach(b => { b.onclick = () => send(b.textContent); });
  api('/api/session', null, 'GET').then(s => { session = s; }).catch(() => {});
  scroll();
})();
