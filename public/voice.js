/* Shared voice playback for chat and live conversations. iRUN audio with device speech fallback. */
(function(){
  let ctx=null, source=null, media=null, utterance=null, controller=null, generation=0, timer=null, raf=0;
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  // Preview look (?look=ai): on iPhone, play his voice only through a media element. Web Audio and the
  // phone's speech engine are both silenced by the ringer switch; a media element is not.
  let aiLook=false;try{const q=new URLSearchParams(location.search).get('look');aiLook=q==='ai'||(q!=='classic'&&localStorage.getItem('tbtLook')==='ai');}catch{}
  const mediaOnly=ios&&aiLook;
  let unlocked=false, speechUnlocked=false, keepEl=null, sharedAudio=null, objectURL=null, cachedText='', cachedBytes=null, cachedType='audio/wav', lastText='';
  function audioElement(){if(!sharedAudio){sharedAudio=new Audio();sharedAudio.playsInline=true;sharedAudio.setAttribute('playsinline','');sharedAudio.preload='auto';}return sharedAudio;}
  function silentWav(){const a=new Uint8Array(204), d=new DataView(a.buffer);for(const [offset,str] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<str.length;i++)a[offset+i]=str.charCodeAt(i);d.setUint32(4,196,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,160,true);return 'data:audio/wav;base64,'+btoa(String.fromCharCode(...a));}
  // iPhone: a silent sound kept playing through the call holds the page in "playback" mode, so his voice
  // comes out of the loudspeaker even with the ringer switch on silent or the camera running.
  function keepAlive(){if(!ios||(media&&!media.paused))return;try{if(navigator.audioSession)navigator.audioSession.type='playback';if(!keepEl){keepEl=new Audio(silentWav());keepEl.loop=true;keepEl.playsInline=true;keepEl.setAttribute('playsinline','');}if(keepEl.paused)keepEl.play().catch(()=>{});}catch{}}
  function release(){try{keepEl?.pause();}catch{}}
  function prime(){
    if(navigator.userActivation?.isActive!==false)keepAlive();
    if(!media && !source && (!navigator.userActivation || navigator.userActivation.isActive)){try{if(navigator.audioSession)navigator.audioSession.type='playback';const a=audioElement();if(!a.src){a.src=silentWav();a.load();a.play().catch(()=>{});}}catch{}}
    try{const AC=window.AudioContext||window.webkitAudioContext;if(AC){ctx ||= new AC();ctx.resume().catch(()=>{});if(!unlocked&&navigator.userActivation?.isActive!==false){const b=ctx.createBufferSource();b.buffer=ctx.createBuffer(1,1,22050);b.connect(ctx.destination);b.start(0);unlocked=true;}}}catch{}
    try{window.speechSynthesis?.getVoices();}catch{}
    // iPhone only lets the page speak later if speech was started once inside a tap: start a silent one now.
    if(ios&&!speechUnlocked&&'speechSynthesis' in window&&navigator.userActivation?.isActive!==false){try{const u=new SpeechSynthesisUtterance(' ');u.volume=0;speechSynthesis.speak(u);speechUnlocked=true;}catch{}}
  }
  function stop(){
    generation++;clearTimeout(timer);cancelAnimationFrame(raf);
    controller?.abort();controller=null;
    if(source){try{source.stop();}catch{}source=null;}
    if(media){media.onended=media.onerror=media.onplaying=null;media.pause();media=null;}
    if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}
    if(utterance){utterance.onend=utterance.onerror=utterance.onstart=utterance.onboundary=null;try{window.speechSynthesis.cancel();}catch{}utterance=null;}
  }
  function play(text,cb={}){
    const directReplay=ios&&text===lastText&&navigator.userActivation?.isActive===true;lastText=text;
    stop();try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}prime();const id=generation,valid=()=>id===generation;
    let started=false,completed=false,fallback=false,deviceTried=false,basicTried=false;
    const begin=(duration,mode,sound)=>{if(!valid()||completed||started)return;started=true;cb.start?.(duration,mode,sound);};
    const done=()=>{if(!valid()||completed)return;if(!started){error();return;}completed=true;clearTimeout(timer);cancelAnimationFrame(raf);utterance=null;source=null;media=null;cb.end?.();};
    const error=()=>{if(!valid()||completed)return;completed=true;clearTimeout(timer);cancelAnimationFrame(raf);cb.error?.();};
    // basic: the server's plain built-in voice, only for a phone that cannot speak by itself.
    async function wav(basic=false){
      if(!valid()||fallback||completed)return;if(basic)basicTried=true;fallback=true;clearTimeout(timer);
      if(utterance){utterance.onend=null;utterance.onerror=null;utterance.onstart=null;utterance.onboundary=null;try{speechSynthesis.cancel();}catch{}utterance=null;}
      try{
        controller=new AbortController();timer=setTimeout(()=>controller?.abort(),14500);
        let bytes=cachedText===text?cachedBytes:null;
        if(!bytes){const r=await fetch('/api/speak',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,language:navigator.language||'en',basic}),signal:controller.signal});
        if(!r.ok)throw Error('Voice server returned '+r.status);bytes=await r.arrayBuffer();if(!valid())return;cachedText=text;cachedBytes=bytes;cachedType=r.headers.get('Content-Type')||'audio/wav';}clearTimeout(timer);if(!valid())return;
        if(ctx&&!mediaOnly){
          try{
            await Promise.race([ctx.resume(),new Promise(resolve=>setTimeout(resolve,1000))]);if(ctx.state!=='running')throw Error('Audio blocked');
            const decoded=await ctx.decodeAudioData(bytes.slice(0));if(!valid())return;
            source=ctx.createBufferSource();source.buffer=decoded;
            const analyser=ctx.createAnalyser();analyser.fftSize=512;source.connect(analyser);analyser.connect(ctx.destination);
            const data=new Uint8Array(analyser.fftSize);
            // iRUN engine/live-talking-face.js noise floor and envelope.
            let level=0, last=performance.now();
            source.onended=done;source.start();begin(decoded.duration*1000,'audio',decoded);
            const tick=()=>{if(!valid()||completed)return;analyser.getByteTimeDomainData(data);let sum=0;for(const x of data)sum+=((x-128)/128)**2;
              const now=performance.now(), target=Math.min(1,Math.max(0,(Math.sqrt(sum/data.length)-.013)*7));
              level+=(target-level)*(1-Math.exp(-(now-last)/(target>level?35:65)));
              last=now;cb.level?.(level);raf=requestAnimationFrame(tick);};tick();
            return;
          }catch(e){if(!valid())return;source=null;}
        }
        const url=URL.createObjectURL(new Blob([bytes],{type:cachedType}));objectURL=url;const audio=audioElement();audio.pause();audio.src=url;audio.muted=false;audio.volume=1;media=audio;
        audio.onended=()=>{URL.revokeObjectURL(url);done();};audio.onerror=()=>{URL.revokeObjectURL(url);if(!deviceTried){fallback=false;device();}else error();};
        audio.onplaying=()=>{if(!valid())return;clearTimeout(timer);let prev=audio.currentTime;let lastProgress=performance.now();const check=()=>{if(!valid()||completed)return;if(audio.currentTime>prev+.015){lastProgress=performance.now();prev=audio.currentTime;if(!started)begin(Number.isFinite(audio.duration)?audio.duration*1000:undefined,'device');}else if(performance.now()-lastProgress>5000&&!audio.ended){audio.pause();if(!deviceTried){fallback=false;device();}else error();return;}raf=requestAnimationFrame(check);};raf=requestAnimationFrame(check);};
        try{await Promise.race([audio.play(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Playback timeout')),5000);})]);clearTimeout(timer);}catch(e){
          // Preview on iPhone: if the phone blocks the sound, ask for one tap and play it inside that tap.
          if(mediaOnly&&valid()&&!completed){clearTimeout(timer);document.dispatchEvent(new CustomEvent('tbt-sound-blocked',{detail:{reason:e?.name||e?.message||'blocked',retry:()=>{audio.muted=false;audio.volume=1;return audio.play();}}}));return;}
          audio.onended=audio.onerror=audio.onplaying=null;audio.pause();media=null;URL.revokeObjectURL(url);throw e;}
      }catch(e){if(!valid()||completed)return;
        clearTimeout(timer);
        if(!deviceTried&&!started){fallback=false;device();}else if(!basicTried&&!started){fallback=false;wav(true);}else error();}
    }
    function device(){
    deviceTried=true;
    const next=()=>{if(fallback||completed||!valid())return;if(basicTried)error();else wav(true);};
    if(mediaOnly){next();return;}
    if(!('speechSynthesis' in window&&'SpeechSynthesisUtterance' in window)){next();return;}
    try{
      // Speak sentence by sentence: iPhone and Chrome both cut very long single utterances short.
      const parts=(text.match(/[^.!?…]+[.!?…]+["”’)]*|[^.!?…]+$/g)||[text]).map(x=>x.trim()).filter(Boolean);
      const lang=navigator.language||'en-US',voices=speechSynthesis.getVoices(),local=voices.filter(v=>v.lang.toLowerCase().startsWith(lang.slice(0,2).toLowerCase()));
      const chosen=local.find(v=>/(daniel|aaron|arthur|alex|fred|andrew|guy|david|male)/i.test(v.name))||local.find(v=>v.localService)||local[0];
      let i=0;
      const say=()=>{
        if(!valid()||fallback||completed)return;
        if(i>=parts.length){done();return;}
        const part=parts[i++],u=new SpeechSynthesisUtterance(part);utterance=u;
        if(chosen)u.voice=chosen;u.lang=chosen?.lang||lang;u.rate=.93;u.pitch=.87;u.volume=1;
        u.onstart=()=>{if(!valid()||fallback)return;if(!started){clearTimeout(timer);begin(undefined,'device');timer=setTimeout(()=>{if(valid()&&!completed){stop();cb.error?.();}},Math.max(30000,text.length*130));}cb.sentence?.(part);};
        u.onboundary=e=>{if(valid()&&!fallback){cb.boundary?.();if(e&&e.name!=='sentence'&&Number.isFinite(e.charIndex))cb.word?.(e.charIndex);}};
        u.onend=()=>{if(fallback||!valid())return;cb.sentenceEnd?.();if(started)say();else next();};
        u.onerror=e=>{if(fallback||!valid())return;if(started)error();else next();};
        speechSynthesis.speak(u);
      };
      timer=setTimeout(()=>{if(!started)next();},2500);
      keepAlive();try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
      speechSynthesis.cancel();speechSynthesis.resume();say();return;
    }catch{}
    next();
    }
    if(directReplay && cachedText!==text)device();
    else wav();
  }
  // Avoid switching iOS into playback while the mic is recording.
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-call],#ownerGo,#signinSubmit,#chatForm button[type=submit]'))prime();
  },{capture:true,passive:true});
  window.TBTVoice={prime,play,stop,release};
})();
