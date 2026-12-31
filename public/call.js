/* Truth Be Told — Instagram Live-style 1-on-1 with Jesus: comment or hold the mic, he answers on camera out loud. */
(function () {
  const $ = s => document.querySelector(s);
  const overlay = $('#callOverlay'), statusEl = $('#callStatus'), capEl = $('#callCaption'), talkBtn = $('#talkBtn'), timerEl = $('#callTimer');
  const feed = $('#liveFeed'), input = $('#liveInput'), vIdle = $('#vIdle'), vTalk = $('#vTalk');
  let callId=0;
  let state = 'idle', history = [], rec = null, heard = '', player = null, t0 = 0, timer = null, revealT = null, busy = false;
  // Mouth driver: the talking video shows only while words are actually being spoken (word cues from the
  // phone's voice, or loudness from the audio), so his mouth moves with his words and rests between phrases.
  const liveFace=(()=>{let t=0;const talk=on=>overlay.classList.toggle('mouth-quiet',!on);
    const pulse=ms=>{talk(true);clearTimeout(t);t=setTimeout(()=>talk(false),ms);};
    return{idle(){clearTimeout(t);talk(true);},stop(){this.idle();},close(){this.idle();},speech(){clearTimeout(t);talk(true);},
      level(x){if(x>.05)pulse(145);},boundary(){pulse(330);}};})(); const hero=$('#heroVideo'); if(hero){const show=()=>hero.classList.add('on');hero.addEventListener('playing',show);if(!hero.paused)show();}
  // His live face: his own mouth shapes, placed to match each word. If it cannot run, the plain videos above stay.
  const realFace=window.TBTFace?.create(vIdle,vTalk)||null;
  let generation = 0, speechTimeout = null, greetingTimeout = null, speechURL = null;
  const handsButton = $('#handsFreeBtn');
  let nudged = false;
  let handsFree = false, autoMicTimer = null, autoRecognition = false, emptyTurns = 0;
  function setHandsFree(on) {
    handsFree = !!on;
    if(handsButton)handsButton.setAttribute('aria-pressed',String(handsFree));
    clearTimeout(autoMicTimer);
    if(!handsFree && autoRecognition && rec){
      const old=rec;rec=null;autoRecognition=false;
      try{old.abort();}catch(e){}
      talkBtn.classList.remove('held');setState('idle','Ready');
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
    setHandsFree(true);
    if(state==='idle'&&!busy&&!rec)startTalk(true);
  };
  const ok = v => v && v.readyState >= 2 && !v.error;
  const me = () => { const e = window.TBT?.session?.email || ''; return window.TBT?.session?.owner ? 'owner' : (e.split('@')[0] || 'you').slice(0, 18); };

  function face(s) {
    const open=overlay.classList.contains('on');
    const talk=s==='speaking'&&ok(vTalk);
    const target=talk?vTalk:vIdle;
    for(const v of [vIdle,vTalk]){if(!v)continue;v.muted=true;v.playsInline=true;v.classList.toggle('show',v===target&&ok(v));if(open&&(v===target||v===vIdle)){v.play().catch(()=>{});}else if(v!==target||!open){v.pause();}}
  }
  function setState(s, text) { state = s; overlay.dataset.state = s; statusEl.textContent = text; face(s); }
  [vIdle,vTalk].forEach(v=>{if(v){v.addEventListener('loadeddata',()=>face(state));v.addEventListener('canplay',()=>face(state));}});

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
  let latestReply='';
  function stopSpeaking(){generation++;clearInterval(revealT);clearTimeout(speechTimeout);window.TBTVoice?.stop();liveFace?.idle();realFace?.stop();}
  function speak(text){
    stopSpeaking();latestReply=text;const turn=generation,valid=()=>turn===generation&&overlay.classList.contains('on');
    if(!valid())return;setState('thinking','Preparing voice…');capEl.textContent=text;
    const est=1200+text.split(/\s+/).length*400;
    window.TBTVoice.play(text,{
      start:(duration,mode,sound)=>{if(!valid())return;setState('speaking','Speaking');if(duration)realFace?.start(text,duration,sound);if(mode==='audio')liveFace?.level(0);else liveFace?.speech();reveal(text,duration||est);},
      level:x=>{if(valid())liveFace?.level(x);},
      sentence:s=>{if(valid())realFace?.sentence(s);},word:i=>{if(valid())realFace?.word(i);},sentenceEnd:()=>{if(valid())realFace?.sentenceEnd();},
      boundary:()=>{if(valid())liveFace?.boundary();},
      end:()=>{if(!valid())return;clearInterval(revealT);liveFace?.idle();realFace?.stop();capEl.textContent='';setState('idle',handsFree?'Ready to listen':'Tap the mic to speak');resumeHandsFree();},
      error:()=>{if(!valid())return;clearInterval(revealT);liveFace?.stop();realFace?.stop();setHandsFree(false);capEl.textContent=text;setState('idle','Audio blocked or unavailable · tap Replay voice');}
    });
  }
  // Quiet for a while: he speaks up once, the way a friend on a call would.
  function nudge(){if(nudged||!handsFree||emptyTurns<2)return false;nudged=true;emptyTurns=0;speak('I’m still here with you. Take your time.');return true;}
  $('#liveReplay').onclick=()=>{window.TBTVoice.prime();if(!latestReply||busy)return;
    if(autoRecognition&&rec){const old=rec;rec=null;autoRecognition=false;old.abort();talkBtn.classList.remove('held');}
    if(!rec){clearTimeout(autoMicTimer);speak(latestReply);}};
  async function ask(q) {
    q = (q || '').trim(); if (!q || busy) return; busy = true;const requestCall=callId;
    clearTimeout(greetingTimeout);clearTimeout(autoMicTimer);
    if(rec){const old=rec;rec=null;autoRecognition=false;try{old.abort();}catch(e){}}
    emptyTurns=0;stopSpeaking(); comment(me(), q, 'mine'); setState('thinking', 'Question received · preparing answer…');
    capEl.textContent = 'Heard: '+q;
    try {
      const answer = await window.TBT.askHost(q, history, 'call', window.TBTSee?.());
      if(requestCall!==callId||!overlay.classList.contains('on'))return;
      history.push({role: 'user', content: q}, {role: 'assistant', content: answer}); history = history.slice(-16);
      
      speak(answer);
    } catch (e) { if(requestCall!==callId)return;setHandsFree(false);setState('idle', 'Unable to answer · try again'); capEl.textContent = e.message; }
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
      recording=window.TBTRecorder.record({automatic:true,
        onReady:()=>{if(rec===recording){setState('listening','Listening to you…');talkBtn.classList.add('held');}},
        onProcessing:()=>{if(rec===recording){setState('thinking','Transcribing your question…');talkBtn.classList.remove('held');}},
        onText:q=>{if(clear()){input.value='';emptyTurns=0;capEl.textContent='Heard: '+q;ask(q);}},
        onEmpty:()=>{if(clear()){setState('idle','Ready');capEl.textContent='No speech heard. Try the microphone again.';if(handsFree&&++emptyTurns<3){if(!nudge())resumeHandsFree();}else setHandsFree(false);}},
        onError:e=>{if(clear()){setHandsFree(false);setState('idle','Ready');capEl.textContent=e?.name==='NotAllowedError'?'Allow microphone access in your browser, or open this site in Safari.':(e?.message||'Microphone unavailable.');}}
      });
      rec=recording;return;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setHandsFree(false);capEl.textContent = 'This browser can’t use the mic here. Type your comment instead.'; return; }
    if(rec||busy||!overlay.classList.contains('on'))return;
    clearTimeout(greetingTimeout);clearTimeout(autoMicTimer);stopSpeaking();heard='';
    const recognition=new SR();rec=recognition;autoRecognition=automatic;
    recognition.lang=navigator.language||'en-US';
    recognition.interimResults=true;recognition.continuous=false;
    recognition.onresult=e=>{
      if(rec!==recognition)return;
      heard=Array.from(e.results).map(r=>r[0].transcript).join(' ').trim();input.value=heard;
    };
    recognition.onerror=e=>{
      if(rec!==recognition)return;
      if(e.error==='no-speech')return;
      const message=(e.error==='not-allowed'||e.error==='service-not-allowed')?'Your microphone is blocked. Allow it, or type your comment.':'Microphone unavailable. Type your comment instead.';
      rec=null;autoRecognition=false;window.TBTRecorder?.reset();
      // Dictation is off on this phone: record instead, right away.
      if(window.TBTRecorder?.supported()){setState('idle','Ready');startTalk(automatic);return;}
      setHandsFree(false);setState('idle','Ready');capEl.textContent=message+' Tap mic again to retry.';
    };
    recognition.onend=()=>{
      if(rec!==recognition)return;
      const q=heard;rec=null;autoRecognition=false;input.value='';
      if(state!=='listening'||!overlay.classList.contains('on'))return;
      if(q){emptyTurns=0;ask(q);return;}
      setState('idle','Ready');
      if(handsFree&&++emptyTurns>=3){setHandsFree(false);capEl.textContent='Tap Hands-free to listen again.';return;}
      if(nudge())return;
      resumeHandsFree();
    };
    setState('listening','Listening to you…');
    try{recognition.start();}
    catch(e){rec=null;autoRecognition=false;setHandsFree(false);setState('idle','Ready');capEl.textContent='Microphone unavailable. Type your comment instead.';}
  }
  function endTalk(){if(rec&&!autoRecognition&&state==='listening'){try{rec.stop();}catch(e){}}}

  async function openCall() {
    window.TBTVoice?.prime();

    if (!(await window.TBT.ensureSession(openCall))) return;
    if(overlay.classList.contains('on'))return;
    setHandsFree(false);nudged=false;
    const opening=++callId;
    document.dispatchEvent(new Event('tbt-call-start'));
    stopSpeaking();capEl.textContent='';input.value='';
    overlay.classList.add('on'); liveFace?.idle();realFace?.open(); document.body.style.overflow = 'hidden';
    [vIdle, vTalk].forEach(v => { if (v) { v.currentTime = 0; v.play().catch(() => {}); } });
    history = [];latestReply='';feed.innerHTML = ''; t0 = Date.now(); timerEl.textContent = '0:00';
    timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); timerEl.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
    comment('', 'You joined Jesus’s live', 'sys');
    setState('thinking', 'Going live…');
    const initialTurn=generation;
    greetingTimeout=setTimeout(async () => { if(!overlay.classList.contains('on'))return;
      // Let the camera prompt finish first: on iPhone a system prompt cuts off speech that has already started.
      try{if(window.TBTStartGate)await window.TBTStartGate;else if(window.TBTCamReady)await Promise.race([window.TBTCamReady,new Promise(r=>setTimeout(r,9000))]);}catch{}
      if(opening!==callId||initialTurn!==generation||busy||rec||!overlay.classList.contains('on'))return;
      const hi='Peace be with you. What’s on your heart today?'; speak(hi); }, 700);
  }
  function endCall() { ++callId;realFace?.close();busy=false;talkBtn.classList.remove('held'); document.dispatchEvent(new Event('tbt-call-end'));window.TBTVoice?.release?.();setHandsFree(false);clearTimeout(autoMicTimer);clearTimeout(greetingTimeout);setState('idle','');endTalk();if(rec){try{rec.abort();}catch(e){}rec=null;}stopSpeaking(); clearInterval(timer); overlay.classList.remove('on'); liveFace?.close(); document.body.style.overflow = ''; [vIdle, vTalk].forEach(v => v && v.pause()); setState('idle', ''); }

  let pressStart=0,pressWasActive=false;
  talkBtn.addEventListener('pointerdown',e=>{
    window.TBTVoice?.prime();e.preventDefault();pressStart=performance.now();pressWasActive=!!rec;
    try{talkBtn.setPointerCapture(e.pointerId);}catch{}
    if(rec){if(state==='listening')rec.stop();return;}
    if(busy)return;talkBtn.classList.add('held');startTalk();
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
  // Hooks for facetime.js (video-call layer): read state, switch hands-free, let the caller cut in.
  window.TBTCall={face:realFace,
    get state(){return state;},get handsFree(){return handsFree;},get open(){return overlay.classList.contains('on');},
    handsFreeOn(){if(!handsFree&&handsButton)handsButton.click();},
    interrupt(){if(state!=='speaking'||busy||rec)return false;stopSpeaking();setState('idle','Ready');startTalk(true);return true;}
  };
  document.querySelectorAll('[data-call]').forEach(b => b.addEventListener('click', openCall));
})();
