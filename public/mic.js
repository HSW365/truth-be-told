/* iRUN microphone input: explicit recording with server transcription, no browser dictation dependency. */
(function(){
  function supported(){return !!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);}
  function record({onReady,onProcessing,onText,onError,onEmpty,automatic=false}){
    let stream=null, recorder=null, chunks=[], stopped=false, cancelled=false, timer=null, analyser=null, ac=null, raf=0, began=0,lastVoice=0, heard=false;
    const release=()=>{clearTimeout(timer);cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());if(ac)ac.close().catch(()=>{});};
    const fail=e=>{if(cancelled)return;cancelled=true;release();onError?.(e);};
    const stop=()=>{stopped=true;if(recorder?.state==='recording')recorder.stop();};
    const abort=()=>{cancelled=true;stopped=true;if(recorder?.state==='recording')try{recorder.stop()}catch{};release();};
    async function start(){
      try{
        stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
        if(cancelled){release();return;}
        const options=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported?.(t));
        recorder=options?new MediaRecorder(stream,{mimeType:options,audioBitsPerSecond:48000}):new MediaRecorder(stream);
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onerror=()=>fail(new Error('Microphone recording failed.'));
        recorder.onstop=async()=>{
          release();if(cancelled)return;
          const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type||'audio/mp4'});
          if(blob.size<100||Date.now()-began<350){onEmpty?.();return;}
          onProcessing?.();
          try{
            const r=await fetch('/api/transcribe',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream','X-Audio-Type':blob.type.split(';')[0]},body:blob,signal:AbortSignal.timeout(26000)});
            const d=await r.json();if(cancelled)return;
            if(!r.ok)throw new Error(d.error||'Could not transcribe your voice.');
            if(d.text?.trim())onText?.(d.text.trim());else onEmpty?.();
          }catch(e){if(!cancelled)fail(e);}
        };
        recorder.start();began=Date.now();onReady?.();timer=setTimeout(stop,25000);
        if(stopped){setTimeout(stop,450);return;}
        if(automatic){
          try{
            const AC=window.AudioContext||window.webkitAudioContext;ac=new AC();await ac.resume();
            if(cancelled||stopped)return;
            analyser=ac.createAnalyser();analyser.fftSize=512;ac.createMediaStreamSource(stream).connect(analyser);
            const data=new Uint8Array(analyser.fftSize);
            const tick=()=>{if(stopped||cancelled)return;analyser.getByteTimeDomainData(data);let sum=0;for(const b of data)sum+=((b-128)/128)**2;
              const now=Date.now();if(Math.sqrt(sum/data.length)>.025){heard=true;lastVoice=now;}
              if((heard&&now-lastVoice>1300)||(!heard&&now-began>6500)){if(heard)stop();else{abort();onEmpty?.();}return;}
              raf=requestAnimationFrame(tick);};tick();
          }catch{ /* Manual stop and 25-second limit still work. */ }
        }
      }catch(e){if(!cancelled)fail(e);}
    }
    start();return{stop,abort};
  }
  window.TBTRecorder={supported,record};
})();