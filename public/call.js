/* Truth Be Told — Instagram Live-style 1-on-1 with Jesus: comment or hold the mic, he answers on camera out loud. */
(function () {
  const $ = s => document.querySelector(s);
  const overlay = $('#callOverlay'), statusEl = $('#callStatus'), capEl = $('#callCaption'), talkBtn = $('#talkBtn'), timerEl = $('#callTimer');
  const feed = $('#liveFeed'), input = $('#liveInput'), vIdle = $('#vIdle'), vTalk = $('#vTalk');
  let state = 'idle', history = [], rec = null, heard = '', player = null, t0 = 0, timer = null, revealT = null, busy = false;
  const liveFace = window.IRUNLiveTalkingFace?.create($('#callPoster'), $('#liveFaceCanvas'));
  let generation = 0, speechTimeout = null, greetingTimeout = null, speechURL = null;
  const ok = v => v && v.readyState >= 2 && !v.error;
  const me = () => { const e = window.TBT?.session?.email || ''; return window.TBT?.session?.owner ? 'owner' : (e.split('@')[0] || 'you').slice(0, 18); };

  function face(s) {
    const talk = s === 'speaking' && ok(vTalk);
    if (ok(vIdle)) vIdle.classList.toggle('show', !talk);
    if (vTalk) { vTalk.classList.toggle('show', talk); if (talk) vTalk.play().catch(() => {}); }
  }
  function setState(s, text) { state = s; overlay.dataset.state = s; statusEl.textContent = text; face(s); }
  [vIdle, vTalk].forEach(v => v && v.addEventListener('loadeddata', () => face(state)));

  function comment(who, text, cls) {
    const el = document.createElement('div'); el.className = 'cmt ' + (cls || '');
    const b = document.createElement('b'); b.textContent = who; const s = document.createElement('span'); s.textContent = ' ' + text;
    el.append(b, s); feed.append(el);
    while (feed.children.length > 7) feed.firstChild.remove();
    return el;
  }
  function heart() {
    const h = document.createElement('i'); h.style.left = (10 + Math.random() * 40) + 'px'; h.style.animationDuration = (2.2 + Math.random()) + 's';
    h.style.filter = 'hue-rotate(' + Math.round(Math.random() * 40 - 20) + 'deg)'; $('#hearts').append(h); setTimeout(() => h.remove(), 3500);
  }
  $('#heartBtn').onclick = () => { for (let i = 0; i < 3; i++) setTimeout(heart, i * 120); };

  // words appear as he speaks them, like live captions
  function reveal(text, ms) {
    clearInterval(revealT); const words = text.split(/\s+/); let i = 0; capEl.textContent = '';
    const step = Math.max(140, Math.min(420, ms / Math.max(words.length, 1)));
    revealT = setInterval(() => { i++; capEl.textContent = words.slice(Math.max(0, i - 18), i).join(' '); if (i >= words.length) clearInterval(revealT); }, step);
  }
  function stopSpeaking() {
    generation++;clearInterval(revealT);clearTimeout(speechTimeout);
    liveFace?.stop();
    if(player){try{player.pause();}catch(e){}player=null;}
    if(speechURL){URL.revokeObjectURL(speechURL);speechURL=null;}
    if('speechSynthesis' in window)speechSynthesis.cancel();
  }
  async function speak(text) {
    stopSpeaking();const turn=generation;
    const valid=()=>turn===generation&&overlay.classList.contains('on');
    if(!valid())return;
    setState('thinking','Preparing voice…');
    const est=1200+text.split(/\s+/).length*400;
    const done=()=>{if(!valid())return;stopSpeaking();setState('idle','Live · listening');};
    const start=(duration)=>{if(!valid())return;setState('speaking','Speaking');reveal(text,duration||est);clearTimeout(speechTimeout);speechTimeout=setTimeout(done,Math.max(15000,(duration||est)+12000));};
    try{
      const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),26000);
      let r;
      try{r=await fetch('/api/speak',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({text}),signal:ctl.signal});}
      finally{clearTimeout(to);}
      if(!r.ok)throw Error('voice');
      const blob=await r.blob();if(!valid())return;
      speechURL=URL.createObjectURL(blob);const a=new Audio(speechURL);player=a;
      a.onended=done;
      a.onpause=()=>{if(valid())liveFace?.stop();};
      if(liveFace)await liveFace.attach(a);
      if(!valid()){liveFace?.stop();return;}
      a.onplaying=()=>start(Number.isFinite(a.duration)?a.duration*1000:est);
      await a.play();
    }catch(e){
      if(!valid())return;
      liveFace?.stop();
      if(player){try{player.pause();}catch(x){}player=null;}
      if(speechURL){URL.revokeObjectURL(speechURL);speechURL=null;}
      if(!('speechSynthesis' in window)){capEl.textContent=text;setState('idle','Voice unavailable · read reply');return;}
      const u=new SpeechSynthesisUtterance(text);u.rate=.92;u.pitch=.8;
      const vs=speechSynthesis.getVoices(),lang=(navigator.language||'en').slice(0,2);
      u.voice=vs.find(v=>v.lang.startsWith(lang)&&/(natural|online|neural)/i.test(v.name)&&/(andrew|guy|christopher|davis|brian|roger)/i.test(v.name))||vs.find(v=>v.lang.startsWith(lang)&&/(natural|online|neural)/i.test(v.name))||vs.find(v=>v.lang.startsWith(lang)&&/male|daniel|david/i.test(v.name))||null;
      u.onstart=()=>{if(valid()){liveFace?.speech();start(est);}};
      u.onboundary=()=>{if(valid())liveFace?.boundary();};
      u.onend=done;u.onerror=()=>{if(valid()){done();capEl.textContent=text;}};
      speechSynthesis.speak(u);
      speechTimeout=setTimeout(()=>{if(valid()&&state!=='speaking'){done();capEl.textContent=text;}},10000);
    }
  }
  async function ask(q) {
    q = (q || '').trim(); if (!q || busy) return; busy = true;
    clearTimeout(greetingTimeout);stopSpeaking(); comment(me(), q, 'mine'); setState('thinking', 'Reading your comment…');
    capEl.textContent = '';
    try {
      const answer = await window.TBT.askHost(q, history, 'call');
      if(!overlay.classList.contains('on')){busy=false;return;}
      history.push({role: 'user', content: q}, {role: 'assistant', content: answer}); history = history.slice(-16);
      comment('truthbetold', answer.length > 140 ? answer.slice(0, 137) + '…' : answer, 'host');
      speak(answer);
    } catch (e) { setState('idle', 'Live · listening'); capEl.textContent = e.message; }
    busy = false;
  }
  $('#liveForm').onsubmit = e => { e.preventDefault(); const q = input.value; input.value = ''; ask(q); };

  function startTalk() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { capEl.textContent = 'This browser can’t use the mic here. Type your comment instead.'; return; }
    clearTimeout(greetingTimeout);stopSpeaking(); heard = '';
    rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = true;
    rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; heard = t.trim(); input.value = heard; };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { capEl.textContent = 'Your microphone is blocked. Allow it, or type your comment.'; rec = null; setState('idle', 'Live · listening'); } };
    rec.onend = () => { const q = heard; rec = null; input.value = ''; if (state === 'listening') { if (q) ask(q); else setState('idle', 'Live · listening'); } };
    setState('listening', 'Listening to you…');
    try { rec.start(); } catch (e) {}
  }
  function endTalk() { if (rec && state === 'listening') { try { rec.stop(); } catch (e) {} } }

  async function openCall() {
    liveFace?.unlock();
    if (!(await window.TBT.ensureSession(openCall))) return;
    if(overlay.classList.contains('on'))return;
    overlay.classList.add('on'); document.body.style.overflow = 'hidden';
    [vIdle, vTalk].forEach(v => { if (v) { v.currentTime = 0; v.play().catch(() => {}); } });
    history = []; feed.innerHTML = ''; t0 = Date.now(); timerEl.textContent = '0:00';
    timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); timerEl.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
    comment('', 'You joined Jesus’s live', 'sys');
    setState('thinking', 'Going live…');
    greetingTimeout=setTimeout(() => { if(!overlay.classList.contains('on'))return; const hi = 'Peace be with you, ' + (me() === 'owner' ? 'my friend' : me()) + '. I’m glad you’re here. Ask me anything, type it or hold the mic.'; comment('truthbetold', hi, 'host'); speak(hi); }, 700);
  }
  function endCall() { clearTimeout(greetingTimeout);setState('idle','');endTalk();if(rec){try{rec.abort();}catch(e){}rec=null;}stopSpeaking(); clearInterval(timer); overlay.classList.remove('on'); document.body.style.overflow = ''; [vIdle, vTalk].forEach(v => v && v.pause()); setState('idle', ''); }

  talkBtn.addEventListener('pointerdown', e => { e.preventDefault(); try { talkBtn.setPointerCapture(e.pointerId); } catch (x) {} talkBtn.classList.add('held'); startTalk(); });
  ['pointerup', 'pointercancel'].forEach(ev => talkBtn.addEventListener(ev, () => { talkBtn.classList.remove('held'); endTalk(); }));
  talkBtn.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => { if (overlay.classList.contains('on') && e.key === 'Escape') endCall(); });
  $('#endCall').onclick = endCall;
  document.querySelectorAll('[data-call]').forEach(b => b.addEventListener('click', openCall));
})();
