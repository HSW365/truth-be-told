/* Truth Be Told — Instagram Live-style 1-on-1 with Jesus: comment or hold the mic, he answers on camera out loud. */
(function () {
  const $ = s => document.querySelector(s);
  const overlay = $('#callOverlay'), statusEl = $('#callStatus'), capEl = $('#callCaption'), talkBtn = $('#talkBtn'), timerEl = $('#callTimer');
  const feed = $('#liveFeed'), input = $('#liveInput'), vIdle = $('#vIdle'), vTalk = $('#vTalk');
  let state = 'idle', history = [], rec = null, heard = '', player = null, t0 = 0, timer = null, revealT = null, busy = false;
  const liveFace = window.IRUNLiveTalkingFace?.create($('#callPoster'), $('#liveFaceCanvas'));
  let generation = 0, speechTimeout = null, greetingTimeout = null, speechURL = null;
  const handsButton = $('#handsFreeBtn');
  let handsFree = false, autoMicTimer = null, autoRecognition = false, emptyTurns = 0;
  function setHandsFree(on) {
    handsFree = !!on;
    if(handsButton)handsButton.setAttribute('aria-pressed',String(handsFree));
    clearTimeout(autoMicTimer);
    if(!handsFree && autoRecognition && rec){
      const old=rec;rec=null;autoRecognition=false;
      try{old.abort();}catch(e){}
      if(state==='listening')setState('idle','Live · listening');
    }
    if(handsFree)emptyTurns=0;
  }
  function resumeHandsFree(){
    clearTimeout(autoMicTimer);
    if(!handsFree||!overlay.classList.contains('on')||state!=='idle'||busy||rec)return;
    autoMicTimer=setTimeout(()=>{
      if(handsFree&&overlay.classList.contains('on')&&state==='idle'&&!busy&&!rec)startTalk(true);
    },350);
  }
  if(handsButton)handsButton.onclick=()=>{
    if(handsFree){setHandsFree(false);return;}
    if(!window.TBTRecorder?.supported()&&!(window.SpeechRecognition||window.webkitSpeechRecognition)){capEl.textContent='This browser can’t use the mic here. Type your comment instead.';return;}
    setHandsFree(true);liveFace?.unlock();
    if(state==='idle'&&!busy&&!rec)startTalk(true);
  };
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
    const done=()=>{if(!valid())return;stopSpeaking();setState('idle','Live · listening');resumeHandsFree();};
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
    clearTimeout(greetingTimeout);clearTimeout(autoMicTimer);
    if(rec){const old=rec;rec=null;autoRecognition=false;try{old.abort();}catch(e){}}
    emptyTurns=0;stopSpeaking(); comment(me(), q, 'mine'); setState('thinking', 'Reading your comment…');
    capEl.textContent = '';
    try {
      const answer = await window.TBT.askHost(q, history, 'call');
      if(!overlay.classList.contains('on')){busy=false;return;}
      history.push({role: 'user', content: q}, {role: 'assistant', content: answer}); history = history.slice(-16);
      comment('truthbetold', answer.length > 140 ? answer.slice(0, 137) + '…' : answer, 'host');
      speak(answer);
    } catch (e) { setHandsFree(false);setState('idle', 'Live · listening'); capEl.textContent = e.message; }
    busy = false;
    if(state==='idle')resumeHandsFree();
  }
  $('#liveForm').onsubmit = e => { e.preventDefault(); const q = input.value; input.value = ''; ask(q); };

  function startTalk(automatic=false) {
    if(window.TBTRecorder?.supported()){
      if(rec||busy||!overlay.classList.contains('on'))return;
      clearTimeout(greetingTimeout);clearTimeout(autoMicTimer);stopSpeaking();heard='';
      autoRecognition=automatic;
      setState('listening','Allow microphone access…');capEl.textContent='';
      let recording;
      const clear=()=>{if(rec!==recording)return false;rec=null;autoRecognition=false;talkBtn.classList.remove('held');return overlay.classList.contains('on');};
      recording=window.TBTRecorder.record({automatic,
        onReady:()=>{if(rec===recording){setState('listening','Listening to you…');talkBtn.classList.add('held');}},
        onProcessing:()=>{if(rec===recording){setState('thinking','Transcribing your question…');talkBtn.classList.remove('held');}},
        onText:q=>{if(clear()){input.value='';emptyTurns=0;ask(q);}},
        onEmpty:()=>{if(clear()){setState('idle','Live · listening');capEl.textContent='No speech heard. Try the microphone again.';if(handsFree&&++emptyTurns<3)resumeHandsFree();else setHandsFree(false);}},
        onError:e=>{if(clear()){setHandsFree(false);setState('idle','Live · listening');capEl.textContent=e?.name==='NotAllowedError'?'Allow microphone access in your browser, or open this site in Safari.':(e?.message||'Microphone unavailable.');}}
      });
      rec=recording;return;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setHandsFree(false);capEl.textContent = 'This browser can’t use the mic here. Type your comment instead.'; return; }
    if(rec||busy||!overlay.classList.contains('on'))return;
    clearTimeout(greetingTimeout);clearTimeout(autoMicTimer);stopSpeaking();heard='';
    const recognition=new SR();rec=recognition;autoRecognition=automatic;
    recognition.lang=navigator.language||'en-US';
    recognition.interimResults=true;recognition.continuous=!automatic;
    recognition.onresult=e=>{
      if(rec!==recognition)return;
      heard=Array.from(e.results).map(r=>r[0].transcript).join(' ').trim();input.value=heard;
    };
    recognition.onerror=e=>{
      if(rec!==recognition)return;
      if(e.error==='no-speech')return;
      const message=(e.error==='not-allowed'||e.error==='service-not-allowed')?'Your microphone is blocked. Allow it, or type your comment.':'Microphone unavailable. Type your comment instead.';
      rec=null;autoRecognition=false;setHandsFree(false);setState('idle','Live · listening');capEl.textContent=message;
    };
    recognition.onend=()=>{
      if(rec!==recognition)return;
      const q=heard;rec=null;autoRecognition=false;input.value='';
      if(state!=='listening'||!overlay.classList.contains('on'))return;
      if(q){emptyTurns=0;ask(q);return;}
      setState('idle','Live · listening');
      if(handsFree&&++emptyTurns>=3){setHandsFree(false);capEl.textContent='Tap Hands-free to listen again.';return;}
      resumeHandsFree();
    };
    setState('listening','Listening to you…');
    try{recognition.start();}
    catch(e){rec=null;autoRecognition=false;setHandsFree(false);setState('idle','Live · listening');capEl.textContent='Microphone unavailable. Type your comment instead.';}
  }
  function endTalk(){if(rec&&!autoRecognition&&state==='listening'){try{rec.stop();}catch(e){}}}

  async function openCall() {
    liveFace?.unlock();
    if (!(await window.TBT.ensureSession(openCall))) return;
    if(overlay.classList.contains('on'))return;
    setHandsFree(false);
    overlay.classList.add('on'); document.body.style.overflow = 'hidden';
    [vIdle, vTalk].forEach(v => { if (v) { v.currentTime = 0; v.play().catch(() => {}); } });
    history = []; feed.innerHTML = ''; t0 = Date.now(); timerEl.textContent = '0:00';
    timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); timerEl.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
    comment('', 'You joined Jesus’s live', 'sys');
    setState('thinking', 'Going live…');
    greetingTimeout=setTimeout(() => { if(!overlay.classList.contains('on'))return; const hi = 'Peace be with you, ' + (me() === 'owner' ? 'my friend' : me()) + '. I’m glad you’re here. Ask me anything, type it or hold the mic.'; comment('truthbetold', hi, 'host'); speak(hi); }, 700);
  }
  function endCall() { setHandsFree(false);clearTimeout(autoMicTimer);clearTimeout(greetingTimeout);setState('idle','');endTalk();if(rec){try{rec.abort();}catch(e){}rec=null;}stopSpeaking(); clearInterval(timer); overlay.classList.remove('on'); document.body.style.overflow = ''; [vIdle, vTalk].forEach(v => v && v.pause()); setState('idle', ''); }

  let pressStart=0,pressWasActive=false;
  talkBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();pressStart=performance.now();pressWasActive=!!rec;
    try{talkBtn.setPointerCapture(e.pointerId);}catch{}
    if(rec){if(autoRecognition){setHandsFree(false);startTalk();}else endTalk();return;}
    setHandsFree(false);talkBtn.classList.add('held');startTalk();
  });
  talkBtn.addEventListener('pointerup',()=>{
    if(!pressWasActive&&performance.now()-pressStart>450)endTalk();
    if(!rec)talkBtn.classList.remove('held');
  });
  talkBtn.addEventListener('pointercancel',()=>{if(rec&&!autoRecognition)endTalk();});
  talkBtn.addEventListener('click',e=>{if(e.detail===0){if(rec)endTalk();else{setHandsFree(false);startTalk();}}});
  talkBtn.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => { if (overlay.classList.contains('on') && e.key === 'Escape') endCall(); });
  $('#endCall').onclick = endCall;
  document.querySelectorAll('[data-call]').forEach(b => b.addEventListener('click', openCall));
})();
