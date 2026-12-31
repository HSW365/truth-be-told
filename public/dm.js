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

  // Owner: PIN only, no message limit. A phone already signed in as owner on any page is signed in here too.
  let pinning = false;
  function pinMode(on) {
    pinning = on; $('#email').hidden = on; $('#email').required = !on; $('#pin').hidden = !on; $('#pin').required = on;
    $('#whoTitle').textContent = on ? 'Owner login' : 'Start your DM with Jesus';
    $('#whoText').textContent = on ? 'Enter your private owner PIN.' : 'Enter your email so your conversation and free messages stay with you.';
    $('#whoGo').textContent = on ? 'Enter' : 'Start messaging'; $('#whoPin').textContent = on ? 'Use email instead' : 'Owner login'; $('#whoErr').textContent = '';
    setTimeout(() => $(on ? '#pin' : '#email').focus(), 60);
  }
  $('#whoPin').onclick = () => pinMode(!pinning);
  function ownerLook() { if (session?.owner) $('#quota').innerHTML = '<img src="/hsw365media-logo.jpg" alt="">Owner · unlimited messages'; }
  async function savedOwner() {
    let t = null; try { t = localStorage.getItem('hsw_owner'); } catch (e) {}
    if (!t) return false;
    try { session = await api('/api/session/owner', {token: t}); ownerLook(); return true; } catch (e) { return false; }
  }
  async function ownerLogin() { session = null; const p = askWho(); pinMode(true); await p; }
  document.addEventListener('click', e => { if (e.target.closest('[data-owner]')) { e.preventDefault(); ownerLogin(); } });

  async function ensureSession() {
    if (session) return true;
    try { session = await api('/api/session', null, 'GET'); return true; } catch (e) {}
    if (await savedOwner()) return true;
    const dlg = $('#who'); pinMode(false); dlg.showModal(); setTimeout(() => $('#email').focus(), 60);
    return askWho(dlg);
  }
  function askWho(dlg = $('#who')) {
    if (!dlg.open) dlg.showModal();
    return new Promise(res => {
      $('#whoForm').onsubmit = async ev => {
        ev.preventDefault(); $('#whoErr').textContent = '';
        try {
          if (pinning) { session = await api('/api/owner/login', {pin: $('#pin').value.trim()}); try { if (session.token) localStorage.setItem('hsw_owner', session.token); } catch (e) {} $('#pin').value = ''; ownerLook(); }
          else session = await api('/api/session', {email: $('#email').value});
          dlg.close(); res(true);
        }
        catch (e) { $('#whoErr').textContent = e.message; }
      };
      dlg.oncancel = () => res(false);
    });
  }
  function showQuota(q) {
    if (!q || q.dailyCap == null || session?.owner) return;
    const left = Math.max(0, q.leftToday || 0);
    $('#quota').innerHTML = `<img src="/hsw365media-logo.jpg" alt="">${left} free message${left === 1 ? '' : 's'} left today · <a href="/#plans" style="color:#7ab8ff">Plans from $8</a> · <a href="#" data-owner style="color:#7ab8ff">Owner</a>`;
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
    unlock();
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
      busy = false; // they can text again while he is still talking
      if (speakOn) {
        await speakText(ps.join(' '));
        if (lastWasVoice) setTimeout(() => { if (!busy && !rec) startMic(true); }, 350);
      }
    } catch (e) {
      typing(false);
      if (e.status === 402) note(`You've used today's free messages. <a href="/#plans">Pick a plan</a> to keep talking, or come back tomorrow. <a href="#" data-owner>Owner login</a>`);
      else if (e.status === 401) { session = null; note('Please start your DM again.'); }
      else note("He couldn't answer just now. Send it again in a moment.");
    } finally { busy = false; }
  }

  // He talks out loud: every reply is spoken automatically once you've tapped once (phones need one tap to allow sound).
  let speakOn = localStorage.getItem('tbtDMVoice') !== 'off', unlocked = false, lastWasVoice = false;
  const synth = window.speechSynthesis;
  let voice = null;
  function pickVoice() {
    if (!synth) return null;
    const vs = synth.getVoices(); if (!vs.length) return null;
    const lang = (navigator.language || 'en-US').toLowerCase(), base = lang.split('-')[0];
    const pref = ['Aaron', 'Evan', 'Nathan', 'Andrew', 'Guy', 'Christopher', 'Davis', 'Tony', 'Daniel', 'Arthur', 'Alex', 'Fred', 'Google UK English Male', 'Male'];
    const same = vs.filter(v => v.lang.toLowerCase().startsWith(base));
    const pool = same.length ? same : vs;
    for (const name of pref) { const v = pool.find(x => x.name.includes(name) && (base !== 'en' || x.lang.toLowerCase().startsWith('en'))); if (v) return v; }
    return pool.find(v => /natural|neural|enhanced|premium/i.test(v.name)) || pool[0];
  }
  if (synth) { voice = pickVoice(); synth.onvoiceschanged = () => { voice = pickVoice(); }; }
  function unlock() {
    if (unlocked) return; unlocked = true;
    try { if (synth) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } } catch (e) {}
    audio = audio || new Audio(); audio.playsInline = true;
    audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='; audio.play().catch(() => {});
  }
  function speakText(text, btn) {
    return new Promise(done => {
      const label = btn && btn.querySelector('span:last-child');
      let started = false, over = false, guard = null;
      const end = () => { if (over) return; over = true; clearTimeout(guard); if (btn) { btn.classList.remove('playing'); label.textContent = 'Hear him'; } setStatus('Active now'); done(); };
      if (synth && (voice || pickVoice())) {
        synth.cancel();
        const u = new SpeechSynthesisUtterance(String(text).replace(/\([^)]*\d+:\d+[^)]*\)/g, ''));
        u.voice = voice || pickVoice(); u.lang = u.voice.lang; u.rate = 0.96; u.pitch = 0.88;
        u.onstart = () => { started = true; clearTimeout(guard); guard = setTimeout(end, Math.max(20000, text.length * 130)); if (btn) { btn.classList.add('playing'); label.textContent = 'Playing'; } setStatus('speaking…'); };
        u.onend = end;
        // Some phones never start (or refuse) their own voice: play his voice from the server instead.
        const backup = () => { if (over || started) return; started = true; u.onstart = u.onend = u.onerror = null; synth.cancel(); serverVoice(text, btn).then(end, end); };
        u.onerror = e => { if (e.error === 'canceled' || e.error === 'interrupted' || started) end(); else backup(); };
        guard = setTimeout(backup, 3000);
        synth.speak(u); return;
      }
      serverVoice(text, btn).then(end, end);
    });
  }
  // Voice note: his reply in his voice, played inside your tap so iPhone allows the sound.
  let audio = null;
  async function playVoice(text, btn) {
    unlock();
    if (synth && (voice || pickVoice())) { if (synth.speaking) { synth.cancel(); return; } return speakText(text, btn); }
    return serverVoice(text, btn);
  }
  async function serverVoice(text, btn) {
    if (!await ensureSession()) return;
    const label = btn && btn.querySelector('span:last-child'), say = t => { if (label) label.textContent = t; };
    thread.querySelectorAll('.vn.playing').forEach(x => x.classList.remove('playing'));
    if (btn && audio && !audio.paused && audio._btn === btn) { audio.pause(); return; }
    audio = audio || new Audio(); audio.playsInline = true; audio._btn = btn;
    say('Loading…');
    const get = basic => fetch('/api/speak', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text, language: navigator.language || 'en', basic})});
    try {
      let r = await get(false); if (!r.ok) r = await get(true);
      if (!r.ok) throw new Error('voice');
      const url = URL.createObjectURL(await r.blob()); audio.src = url;
      if (btn) btn.classList.add('playing'); say('Playing'); setStatus('speaking…');
      await new Promise((ok, no) => { audio.onended = audio.onpause = ok; audio.onerror = no; audio.play().catch(no); });
      URL.revokeObjectURL(url); say('Hear him');
    } catch (e) { say('Turn your volume up and tap again'); }
    if (btn) btn.classList.remove('playing'); setStatus('Active now');
  }

  // Voice message in: the phone's own dictation, then it sends.
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('#mic'); let rec = null;
  mic.onclick = () => { unlock(); if (synth) synth.cancel(); if (rec) { lastWasVoice = false; rec.stop(); return; } startMic(false); };
  function startMic(auto) {
    if (rec) return;
    if (!SR || noDictation) { recordMic(auto); return; }
    rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = false;
    let heard = ''; mic.classList.add('rec'); box.placeholder = 'Listening…';
    rec.onresult = e => { heard = Array.from(e.results).map(x => x[0].transcript).join(' ').trim(); box.value = heard; resize(); };
    let failed = false;
    rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') failed = true; };
    rec.onend = () => { mic.classList.remove('rec'); box.placeholder = 'Message...'; rec = null; if (failed && !heard) { noDictation = true; recordMic(auto); return; } if (heard) { lastWasVoice = true; send(heard); } else if (auto) { lastWasVoice = false; } };
    try { rec.start(); } catch (e) { rec = null; mic.classList.remove('rec'); box.placeholder = 'Message...'; }
  }

  // Dictation is missing or off on this phone: record the voice note and have the server write it down.
  let noDictation = false;
  async function recordMic(auto) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.TBTRecorder) { note('Your browser can’t take voice here. Type your message, or open this page in Safari or Chrome.'); return; }
    if (!await ensureSession()) return;
    if (rec) return;
    const done = () => { rec = null; mic.classList.remove('rec'); box.placeholder = 'Message...'; };
    rec = window.TBTRecorder.record({automatic: true,
      onReady: () => { mic.classList.add('rec'); box.placeholder = 'Listening…'; },
      onProcessing: () => { mic.classList.remove('rec'); box.placeholder = 'One moment…'; },
      onText: t => { done(); lastWasVoice = true; send(t); },
      onEmpty: () => { done(); lastWasVoice = false; },
      onError: e => { done(); lastWasVoice = false; if (!auto) note(e?.name === 'NotAllowedError' ? 'Allow the microphone to talk to him, or type instead.' : 'I couldn’t hear that. Tap the mic and try again, or type it.'); }});
  }

  function resize() { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 120) + 'px'; form.classList.toggle('has', !!box.value.trim()); }
  box.addEventListener('input', resize);
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !/Mobi|iPhone|Android/.test(navigator.userAgent)) { e.preventDefault(); send(box.value); } });
  form.onsubmit = e => { e.preventDefault(); lastWasVoice = false; send(box.value); };
  // Speaker button in the header: his voice on or off.
  const spk = document.getElementById('spk');
  const drawSpk = () => { spk.setAttribute('aria-pressed', String(speakOn)); spk.style.opacity = speakOn ? '1' : '.45'; spk.title = speakOn ? 'His voice is on' : 'His voice is off'; };
  if (spk) { drawSpk(); spk.onclick = () => { unlock(); speakOn = !speakOn; localStorage.setItem('tbtDMVoice', speakOn ? 'on' : 'off'); if (!speakOn && synth) synth.cancel(); drawSpk(); }; }
  sugs.querySelectorAll('button').forEach(b => { b.onclick = () => send(b.textContent); });
  api('/api/session', null, 'GET').then(async s => { session = s; if (!s.owner) await savedOwner(); ownerLook(); }).catch(() => savedOwner());
  scroll();
})();
