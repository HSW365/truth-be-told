/* Truth Be Told — live call: hold-to-talk, spoken answers, live video avatar. */
(function () {
  const $ = s => document.querySelector(s);
  const overlay = $('#callOverlay'), statusEl = $('#callStatus'), capEl = $('#callCaption'), talkBtn = $('#talkBtn'), timerEl = $('#callTimer');
  const vIdle = $('#vIdle'), vTalk = $('#vTalk');
  let state = 'idle', history = [], rec = null, heard = '', player = null, t0 = 0, timer = null, greeted = false;
  const ok = v => v && v.readyState >= 2 && !v.error;
  function face(s) {
    // idle loop while listening/thinking, speaking loop while he talks
    const talk = s === 'speaking' && ok(vTalk);
    if (ok(vIdle)) vIdle.classList.toggle('show', !talk);
    if (vTalk) vTalk.classList.toggle('show', talk);
    if (talk) { vTalk.play().catch(() => {}); } 
  }
  function setState(s, text) { state = s; overlay.dataset.state = s; statusEl.textContent = text; face(s); }
  [vIdle, vTalk].forEach(v => v && v.addEventListener('loadeddata', () => face(state)));

  function stopSpeaking() { if (player) { try { player.pause(); } catch (e) {} player = null; } if ('speechSynthesis' in window) speechSynthesis.cancel(); }
  async function speak(text) {
    stopSpeaking(); setState('speaking', 'Speaking'); capEl.textContent = text;
    const done = () => { clearTimeout(safety); if (state === 'speaking') setState('idle', 'Listening for you'); };
    const safety = setTimeout(done, 4000 + text.split(/\s+/).length * 450); // never stay stuck on "Speaking"
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 26000);
      const r = await fetch('/api/speak', {method: 'POST', headers: {'Content-Type': 'application/json'}, credentials: 'same-origin', body: JSON.stringify({text}), signal: ctl.signal});
      clearTimeout(to); if (!r.ok) throw new Error('voice');
      const a = new Audio(URL.createObjectURL(await r.blob())); player = a;
      a.onended = done; await a.play();
    } catch (e) {
      if (!('speechSynthesis' in window)) return done();
      const u = new SpeechSynthesisUtterance(text); u.rate = .92; u.pitch = .8; const vs = speechSynthesis.getVoices(); const lang = (navigator.language || 'en').slice(0, 2); u.voice = vs.find(v => v.lang.startsWith(lang) && /(natural|online|neural)/i.test(v.name) && /(andrew|guy|christopher|davis|brian|male|roger)/i.test(v.name)) || vs.find(v => v.lang.startsWith(lang) && /(natural|online|neural)/i.test(v.name)) || vs.find(v => v.lang.startsWith(lang) && /male|daniel|david|google uk english male/i.test(v.name)) || null; u.onend = done; speechSynthesis.speak(u);
    }
  }
  async function ask(q) {
    setState('thinking', 'Thinking'); capEl.textContent = '“' + q + '”';
    try {
      const answer = await window.TBT.askHost(q, history, 'call');
      history.push({role: 'user', content: q}, {role: 'assistant', content: answer}); history = history.slice(-12);
      speak(answer);
    } catch (e) { setState('idle', 'Listening for you'); capEl.textContent = e.message; }
  }
  function startTalk() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { capEl.textContent = 'This browser can’t use the mic. Open in Chrome, Edge or Safari, or type in the chat.'; return; }
    stopSpeaking(); heard = '';
    rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = true;
    rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; heard = t.trim(); capEl.textContent = heard ? '“' + heard + '”' : 'Listening…'; };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { capEl.textContent = 'Your microphone is blocked. Allow it in your browser settings.'; rec = null; setState('idle', 'Mic blocked'); } };
    rec.onend = () => { const q = heard; rec = null; if (state === 'listening') { if (q) ask(q); else { setState('idle', 'Listening for you'); capEl.textContent = 'I didn’t catch that. Hold the button and speak.'; } } };
    setState('listening', 'Listening'); capEl.textContent = 'Listening…';
    try { rec.start(); } catch (e) {}
  }
  function endTalk() { if (rec && state === 'listening') { try { rec.stop(); } catch (e) {} } }

  async function openCall() {
    if (!(await window.TBT.ensureSession(openCall))) return;
    overlay.classList.add('on'); document.body.style.overflow = 'hidden';
    [vIdle, vTalk].forEach(v => { if (v) { v.currentTime = 0; v.play().catch(() => {}); } });
    history = []; t0 = Date.now(); timerEl.textContent = '0:00';
    timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); timerEl.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
    setState('thinking', 'Connecting'); capEl.textContent = '';
    setTimeout(() => speak('Peace be with you. I’m glad you called. Tell me, what’s on your heart today?'), 700);
  }
  function endCall() { endTalk(); stopSpeaking(); clearInterval(timer); overlay.classList.remove('on'); document.body.style.overflow = ''; [vIdle, vTalk].forEach(v => v && v.pause()); setState('idle', ''); }

  talkBtn.addEventListener('pointerdown', e => { e.preventDefault(); try { talkBtn.setPointerCapture(e.pointerId); } catch (x) {} talkBtn.classList.add('held'); startTalk(); });
  ['pointerup', 'pointercancel'].forEach(ev => talkBtn.addEventListener(ev, () => { talkBtn.classList.remove('held'); endTalk(); }));
  talkBtn.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => { if (!overlay.classList.contains('on')) return; if (e.code === 'Space' && !e.repeat) { e.preventDefault(); talkBtn.classList.add('held'); startTalk(); } if (e.key === 'Escape') endCall(); });
  window.addEventListener('keyup', e => { if (overlay.classList.contains('on') && e.code === 'Space') { talkBtn.classList.remove('held'); endTalk(); } });
  $('#endCall').onclick = endCall;
  document.querySelectorAll('[data-call]').forEach(b => b.addEventListener('click', openCall));
})();
