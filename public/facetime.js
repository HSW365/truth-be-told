/* Truth Be Told — FaceTime-style layer on the live screen.
   Jesus reacts while you talk (leans in, nods at your pauses), you can cut in while he speaks,
   and the call opens face to face: Jesus on the top half, you on your own camera on the bottom half, talking
   voice to voice. Free browser APIs only. Your camera never leaves your phone. */
(function(){
  const $=s=>document.querySelector(s);
  const overlay=$('#callOverlay'), stage=overlay?.querySelector('.stage');
  if(!overlay||!stage||!window.TBTCall)return;
  const camBtn=document.createElement('button');
  camBtn.type='button';camBtn.id='camBtn';camBtn.className='handsfree cam-btn';camBtn.setAttribute('aria-pressed','false');camBtn.textContent='Camera';
  overlay.append(camBtn);
  const pip=document.createElement('div');pip.className='self-pip';pip.innerHTML='<video playsinline muted autoplay></video><small>You · only you see your camera</small>';
  overlay.append(pip);
  const selfVideo=pip.querySelector('video');
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  let camStream=null, micStream=null, ac=null, analyser=null, data=null, raf=0;
  let talking=false, lastVoice=0, voiceStart=0, lastNod=0, echoFloor=0, speakSince=0, loudSince=0;

  function setCls(name,on){overlay.classList.toggle(name,!!on);}
  function nod(){const now=Date.now();if(now-lastNod<2200)return;lastNod=now;setCls('ft-nod',false);void overlay.offsetWidth;setCls('ft-nod',true);setTimeout(()=>setCls('ft-nod',false),900);}

  async function startMonitor(){
    // iOS cannot reliably maintain the speaker route with a second microphone stream.
    // The primary recorder already handles listening and releases its tracks before playback.
    if(ios||micStream||!navigator.mediaDevices?.getUserMedia)return;
    try{
      micStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      const AC=window.AudioContext||window.webkitAudioContext;ac=new AC();await ac.resume();
      analyser=ac.createAnalyser();analyser.fftSize=512;ac.createMediaStreamSource(micStream).connect(analyser);
      data=new Uint8Array(analyser.fftSize);loop();
    }catch(e){stopMonitor();}
  }
  function stopMonitor(){cancelAnimationFrame(raf);micStream?.getTracks().forEach(t=>t.stop());micStream=null;if(ac)ac.close().catch(()=>{});ac=null;analyser=null;setCls('ft-you',false);}
  function loop(){
    if(!analyser)return;
    analyser.getByteTimeDomainData(data);let sum=0;for(const b of data)sum+=((b-128)/128)**2;
    const rms=Math.sqrt(sum/data.length), now=Date.now(), st=window.TBTCall.state;
    if(st==='listening'){
      speakSince=0;
      if(rms>.03){if(!talking){talking=true;voiceStart=now;}lastVoice=now;}
      // a short pause after a phrase gets a nod, like someone really hearing you
      if(talking&&now-lastVoice>380){talking=false;if(now-voiceStart>700)nod();}
      setCls('ft-you',rms>.03);
    }else if(st==='speaking'){
      setCls('ft-you',false);talking=false;
      // learn how much of his own voice leaks back into the mic, then let a real voice cut in
      if(!speakSince){speakSince=now;echoFloor=0;loudSince=0;}
      if(now-speakSince<700){echoFloor=Math.max(echoFloor,rms);}
      else if(window.TBTCall.handsFree){
        const gate=Math.max(.075,echoFloor*2.6);
        if(rms>gate){if(!loudSince)loudSince=now;if(now-loudSince>320){loudSince=0;speakSince=0;window.TBTCall.interrupt();}}
        else loudSince=0;
      }
    }else{speakSince=0;talking=false;setCls('ft-you',false);}
    raf=requestAnimationFrame(loop);
  }

  async function camOn(){
    try{
      camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:480},height:{ideal:640}},audio:false});
      selfVideo.srcObject=camStream;selfVideo.play().catch(()=>{});
      setCls('ft-video',true);setCls('ft-split',true);camBtn.setAttribute('aria-pressed','true');camBtn.textContent='Camera off';
      window.TBTCall.handsFreeOn();startMonitor();
    }catch(e){
      const cap=$('#callCaption');if(cap)cap.textContent=e?.name==='NotAllowedError'?'Allow the camera to see yourself on the call. Jesus still hears you without it.':'Camera unavailable on this device. You can still talk hands-free.';
      window.TBTCall.handsFreeOn();startMonitor();
    }
  }
  function camOff(){camStream?.getTracks().forEach(t=>t.stop());camStream=null;selfVideo.srcObject=null;setCls('ft-video',false);setCls('ft-split',false);camBtn.setAttribute('aria-pressed','false');camBtn.textContent='Camera';}
  let declined=false;
  camBtn.onclick=()=>{window.TBTVoice?.prime();if(camStream){declined=true;camOff();}else{declined=false;camOn();}};
  // Every live call opens face to face, like a video call: his face on top, your camera below, hands-free talk.
  let wasOpen=false;
  new MutationObserver(()=>{
    const open=overlay.classList.contains('on');
    if(open&&!wasOpen&&!declined&&!camStream&&navigator.mediaDevices?.getUserMedia)window.TBTCamReady=camOn();
    if(!open)window.TBTCamReady=null;
    wasOpen=open;
  }).observe(overlay,{attributes:true,attributeFilter:['class']});

  // reactions also run in plain hands-free mode, once the mic is already allowed
  new MutationObserver(()=>{
    const st=overlay.dataset.state;
    if(st==='listening'&&overlay.classList.contains('on'))startMonitor();
  }).observe(overlay,{attributes:true,attributeFilter:['data-state']});
  document.addEventListener('tbt-call-end',()=>{camOff();stopMonitor();declined=false;});
})();
