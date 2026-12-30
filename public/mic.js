/* iRUN microphone input: explicit recording with server transcription, no browser dictation dependency. */
(function(){
  const nativeAvailable=()=>!!(window.SpeechRecognition||window.webkitSpeechRecognition);
  let preferNative=nativeAvailable(), activeGeneration=0;
  function supported(){return !preferNative&&!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);}
  function record({onReady,onProcessing,onText,onError,onEmpty,automatic=false}){
    let stream=null, recorder=null, chunks=[], stopped=false, cancelled=false, timer=null, analyser=null, ac=null, raf=0, began=0,lastVoice=0, heard=false;
    const generation=++activeGeneration;
    const controller=new AbortController();
    let networkTimer, lastActivity=0;
    const release=()=>{clearTimeout(timer);cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());if(ac)ac.close().catch(()=>{});ac=null;if(generation!==activeGeneration)return;try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}};
    const fail=e=>{if(cancelled)return;cancelled=true;release();onError?.(e);};
    const stop=()=>{
      if(stopped||cancelled)return;
      stopped=true;
      if(!recorder){cancelled=true;release();onEmpty?.();return;}
      try{if(recorder.state==='recording')recorder.stop();}catch(e){fail(e);}
    };
    const abort=()=>{cancelled=true;stopped=true;controller.abort();clearTimeout(networkTimer);if(recorder?.state==='recording')try{recorder.stop()}catch{};release();};
    async function start(){
      try{
        try{if(navigator.audioSession)navigator.audioSession.type='auto';}catch{}
        stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
        if(cancelled||stopped){stream.getTracks().forEach(t=>t.stop());return;}
        const options=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported?.(t));
        try{recorder=options?new MediaRecorder(stream,{mimeType:options,audioBitsPerSecond:48000}):new MediaRecorder(stream);}catch{recorder=new MediaRecorder(stream);}
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onerror=()=>fail(new Error('Microphone recording failed.'));
        recorder.onstop=async()=>{
          release();if(cancelled)return;
          const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type||'audio/mp4'});
          if(blob.size<100||Date.now()-began<350){onEmpty?.();return;}
          onProcessing?.();
          try{
            networkTimer=setTimeout(()=>controller.abort(),26000);
            const r=await fetch('/api/transcribe',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream','X-Audio-Type':blob.type.split(';')[0]},body:blob,signal:controller.signal});
            const d=await r.json();if(cancelled)return;
            if(r.status===401){fail(new Error('Sign in again before using the microphone.'));return;}
            if(!r.ok)throw new Error(d.error||'Could not transcribe your voice.');
            if(d.text?.trim())onText?.(d.text.trim());else onEmpty?.();
          }catch(e){if(!cancelled){if(nativeAvailable()){preferNative=true;fail(new Error('Voice transcription failed. Tap the mic again to try device dictation.'));}else fail(e);}}finally{clearTimeout(networkTimer);}
        };
        recorder.start();began=Date.now();timer=setTimeout(stop,25000);onReady?.();
        if(stopped||cancelled)return;
        if(automatic){
          try{
            const AC=window.AudioContext||window.webkitAudioContext;ac=new AC();await ac.resume();
            if(cancelled||stopped)return;
            analyser=ac.createAnalyser();analyser.fftSize=512;ac.createMediaStreamSource(stream).connect(analyser);
            const data=new Uint8Array(analyser.fftSize);
            const tick=()=>{if(stopped||cancelled)return;analyser.getByteTimeDomainData(data);let sum=0;for(const b of data)sum+=((b-128)/128)**2;
              const now=Date.now();if(Math.sqrt(sum/data.length)>.025){heard=true;lastVoice=now;
                if(now-lastActivity>90){lastActivity=now;document.dispatchEvent(new Event('tbt-voice-activity'));}}
              if((heard&&now-lastVoice>950)||(!heard&&now-began>6500)){if(heard)stop();else{abort();onEmpty?.();}return;}
              raf=requestAnimationFrame(tick);};tick();
          }catch{ /* Manual stop and 25-second limit still work. */ }
        }
      }catch(e){if(!cancelled)fail(e);}
    }
    Promise.resolve().then(()=>{if(!stopped&&!cancelled)start();});return{stop,abort};
  }
  window.TBTRecorder={supported,record,reset:()=>{preferNative=false;}};
})();
