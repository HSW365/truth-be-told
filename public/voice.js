/* Shared voice playback for chat and live conversations. Local device voice first; local server WAV fallback. */
(function(){
  let ctx=null, source=null, media=null, utterance=null, controller=null, generation=0, timer=null, raf=0;
  function prime(){
    try{const AC=window.AudioContext||window.webkitAudioContext;if(AC){ctx ||= new AC();ctx.resume().catch(()=>{});}}catch{}
    try{window.speechSynthesis?.getVoices();}catch{}
  }
  function stop(){
    generation++;clearTimeout(timer);cancelAnimationFrame(raf);
    controller?.abort();controller=null;
    if(source){try{source.stop();}catch{}source=null;}
    if(media){media.pause();media=null;}
    if(utterance){try{window.speechSynthesis.cancel();}catch{}utterance=null;}
  }
  function play(text,cb={}){
    stop();prime();const id=generation,valid=()=>id===generation;
    let started=false,completed=false,fallback=false;
    const begin=(duration,mode)=>{if(!valid()||completed)return;started=true;cb.start?.(duration,mode);};
    const done=()=>{if(!valid()||completed)return;completed=true;clearTimeout(timer);cancelAnimationFrame(raf);utterance=null;source=null;media=null;cb.end?.();};
    const error=()=>{if(!valid()||completed)return;completed=true;clearTimeout(timer);cancelAnimationFrame(raf);cb.error?.();};
    async function wav(){
      if(!valid()||fallback||completed)return;fallback=true;clearTimeout(timer);
      if(utterance){utterance.onend=null;utterance.onerror=null;utterance.onstart=null;utterance.onboundary=null;try{speechSynthesis.cancel();}catch{}utterance=null;}
      try{
        controller=new AbortController();timer=setTimeout(()=>controller?.abort(),15000);
        const r=await fetch('/api/speak',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,language:navigator.language||'en'}),signal:controller.signal});
        if(!r.ok)throw Error('voice');
        const bytes=await r.arrayBuffer();clearTimeout(timer);if(!valid())return;
        if(ctx){
          try{
            await ctx.resume();if(ctx.state!=='running')throw Error('Audio blocked');
            const decoded=await ctx.decodeAudioData(bytes.slice(0));if(!valid())return;
            source=ctx.createBufferSource();source.buffer=decoded;
            const analyser=ctx.createAnalyser();analyser.fftSize=512;source.connect(analyser);analyser.connect(ctx.destination);
            const data=new Uint8Array(analyser.fftSize);
            source.onended=done;begin(decoded.duration*1000,'audio');source.start();
            const tick=()=>{if(!valid()||completed)return;analyser.getByteTimeDomainData(data);let sum=0;for(const x of data)sum+=((x-128)/128)**2;cb.level?.(Math.min(1,Math.sqrt(sum/data.length)*7));raf=requestAnimationFrame(tick);};tick();
            return;
          }catch(e){if(!valid())return;source=null;}
        }
        const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));const audio=new Audio(url);media=audio;
        audio.onended=()=>{URL.revokeObjectURL(url);done();};audio.onerror=()=>{URL.revokeObjectURL(url);error();};
        audio.onplaying=()=>begin(Number.isFinite(audio.duration)?audio.duration*1000:undefined,'device');
        try{await audio.play();}catch(e){URL.revokeObjectURL(url);throw e;}
      }catch(e){error();}
    }
    if('speechSynthesis' in window&&'SpeechSynthesisUtterance' in window){
      try{
        const u=new SpeechSynthesisUtterance(text);utterance=u;
        const lang=navigator.language||'en-US',voices=speechSynthesis.getVoices(),local=voices.filter(v=>v.lang.toLowerCase().startsWith(lang.slice(0,2).toLowerCase()));
        const chosen=local.find(v=>/(daniel|aaron|alex|fred|andrew|guy|david|male)/i.test(v.name))||local.find(v=>v.localService)||local[0];
        if(chosen)u.voice=chosen;u.lang=chosen?.lang||lang;u.rate=.91;u.pitch=.87;u.volume=1;
        u.onstart=()=>{if(!valid()||fallback)return;clearTimeout(timer);begin(undefined,'device');timer=setTimeout(()=>{if(valid()&&!completed){stop();cb.error?.();}},Math.max(30000,text.length*130));};
        u.onboundary=()=>{if(valid()&&!fallback)cb.boundary?.();};
        u.onend=()=>{if(!fallback){if(started)done();else wav();}};
        u.onerror=()=>{if(!fallback)wav();};
        timer=setTimeout(()=>{if(!started)wav();},2200);
        speechSynthesis.resume();speechSynthesis.speak(u);return;
      }catch{}
    }
    wav();
  }
  document.addEventListener('pointerdown',prime,{capture:true,passive:true});
  window.TBTVoice={prime,play,stop};
})();