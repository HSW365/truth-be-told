/* Truth Be Told — the video call: your camera, what he can see, cutting in, and his small reactions. */
(function(){
  const overlay=document.querySelector('#callOverlay'), call=window.TBTCall;
  if(!overlay||!overlay.querySelector('.stage')||!call)return;
  const camBtn=document.createElement('button');
  camBtn.type='button';camBtn.id='camBtn';camBtn.className='handsfree cam-btn';camBtn.setAttribute('aria-pressed','false');camBtn.textContent='Camera';
  overlay.append(camBtn);
  const pip=document.createElement('div');pip.className='self-pip';pip.innerHTML='<video playsinline muted autoplay></video><small>You</small>';
  overlay.append(pip);
  const selfVideo=pip.querySelector('video');
  // Preview of the "Real AI" live look: you on top, Jesus below, label on his panel. Turn on with ?look=ai, off with ?look=classic.
  try{const q=new URLSearchParams(location.search).get('look');if(q==='ai')localStorage.setItem('tbtLook','ai');if(q==='classic')localStorage.setItem('tbtLook','classic');}catch{}
  // The video-call look is on for everyone (?look=classic turns it off); ?look=ai also previews the new portrait.
  let aiLook=true,newFace=false;try{newFace=localStorage.getItem('tbtLook')==='ai';aiLook=localStorage.getItem('tbtLook')!=='classic';}catch{}
  if(aiLook){
    overlay.classList.add('look-ai');
    // New portrait: an ancient Aramaic Galilean man with Ethiopian features, long face, dark skin, locs.
    const face='/media/jesus-aramaic.jpg';
    const pic=new Image();if(newFace)pic.onload=()=>{overlay.classList.add('new-face');overlay.querySelectorAll('#callPoster,.live-who img').forEach(i=>{i.src=face;});};if(newFace)pic.src=face;
    const tag=document.createElement('div');tag.className='ai-tag';tag.innerHTML='REAL AI<br>ASK ME ANYTHING';overlay.querySelector('.stage').append(tag);
    const fine=overlay.querySelector('.call-fine');if(fine)fine.textContent='You’re talking to an AI portrayal of Jesus. It can make mistakes.';
    const camTap=document.createElement('button');camTap.type='button';camTap.className='pip-cam';camTap.textContent='Tap to turn on your camera';pip.append(camTap);
    camTap.onclick=()=>{window.TBTVoice?.prime();camOn();};
    // One big tap starts the call: it unlocks the sound on iPhone, asks for the camera, then Jesus greets you.
    const start=document.createElement('button');start.type='button';start.className='ai-start';start.innerHTML='<b>Tap to start</b><span>Turn your volume up. Jesus will talk to you.</span><span class="ai-note">With your camera on, he can see you. A picture goes to the AI with each thing you say, and Truth Be Told doesn’t keep it. You can turn that off any time.</span>';overlay.append(start);
    let release=null;
    start.onclick=()=>{window.TBTVoice?.prime();overlay.classList.remove('ai-gate');const cam=navigator.mediaDevices?.getUserMedia?camOn():Promise.resolve();Promise.race([cam,new Promise(r=>setTimeout(r,8000))]).finally(()=>{release?.();release=null;});};
    // If the phone blocks his voice, one tap on this button plays it.
    const hear=document.createElement('button');hear.type='button';hear.className='ai-hear';hear.innerHTML='<b>Tap to hear Jesus</b><span></span>';overlay.append(hear);
    let retry=null;
    document.addEventListener('tbt-sound-blocked',e=>{retry=e.detail.retry;hear.querySelector('span').textContent='Your phone held back the sound ('+e.detail.reason+').';hear.classList.add('on');});
    hear.onclick=()=>{hear.classList.remove('on');const r=retry;retry=null;try{r?.().catch(err=>{hear.querySelector('span').textContent='Still blocked ('+(err?.name||'error')+'). Turn the silent switch off, volume up, or open this page in Safari.';hear.classList.add('on');retry=r;});}catch{}};
    // In-app browsers (inside another app) often block the camera and sound: say so plainly.
    const ua=navigator.userAgent||'';const isIOS=/iPad|iPhone|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);const inApp=isIOS&&(!/Safari\//.test(ua)||/FBAN|FBAV|Instagram|Line\/|GSA\/|Snapchat|TikTok|musical_ly/i.test(ua));
    if(inApp||!navigator.mediaDevices?.getUserMedia){const tip=document.createElement('div');tip.className='ai-tip';tip.textContent='For his voice and your camera, open this page in Safari: tap the share or compass icon, then Open in Safari.';overlay.append(tip);}
    window.TBTAiGateOpen=()=>{overlay.classList.add('ai-gate');window.TBTStartGate=new Promise(r=>{release=r;});};
    // ?split=1 shows the two-panel layout even on a device with no camera (for checking the look).
    if(/[?&]split=1\b/.test(location.search))new MutationObserver(()=>{if(overlay.classList.contains('on'))setCls('ft-split',true);}).observe(overlay,{attributes:true,attributeFilter:['class']});
  }
  // He sees one small picture per question, taken when you finish speaking, and only while this is on.
  let canSee=true;try{canSee=localStorage.getItem('tbtSee')!=='0';}catch{}
  const seeBtn=document.createElement('button');seeBtn.type='button';seeBtn.id='seeBtn';pip.append(seeBtn);
  const paintSee=()=>{seeBtn.textContent=canSee?'He can see you · tap to stop':'He can’t see you · tap to let him';seeBtn.setAttribute('aria-pressed',String(canSee));};
  seeBtn.onclick=()=>{canSee=!canSee;try{localStorage.setItem('tbtSee',canSee?'1':'0');}catch{}paintSee();};paintSee();
  window.TBTSee=()=>{
    if(!canSee||!camStream||!selfVideo.videoWidth)return null;
    try{const z=Math.min(1,512/Math.max(selfVideo.videoWidth,selfVideo.videoHeight)),c=document.createElement('canvas');c.width=Math.round(selfVideo.videoWidth*z);c.height=Math.round(selfVideo.videoHeight*z);
      c.getContext('2d').drawImage(selfVideo,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.6);}catch{return null;}
  };
  // Tap him to cut in while he is talking (works on every phone).
  overlay.querySelector('.stage').addEventListener('click',()=>{if(call.state==='speaking'){window.TBTVoice?.prime();call.interrupt();}});
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const tracksOff=stream=>stream?.getTracks().forEach(t=>t.stop());
  const setCls=(name,on)=>overlay.classList.toggle(name,!!on);
  let camStream=null,camVersion=0,micVersion=0,monitor=null,wasOpen=false;
  let lastNod=0,voiceStart=0,nodTimer,pauseTimer;
  // Reuse the primary recorder for visual reactions. Never open a second
  // microphone during dictation or while waiting for a permission decision.
  function clearReaction(){
    clearTimeout(pauseTimer);clearTimeout(nodTimer);voiceStart=0;
    setCls('ft-you',false);setCls('ft-nod',false);
  }
  document.addEventListener('tbt-voice-activity',()=>{
    if(!call.open||call.state!=='listening')return;
    const now=Date.now();
    if(!voiceStart)voiceStart=now;
    setCls('ft-you',true);clearTimeout(pauseTimer);
    pauseTimer=setTimeout(()=>{
      setCls('ft-you',false);
      if(call.open&&call.state==='listening'&&now-voiceStart>320&&now-lastNod>2200){
        lastNod=now;setCls('ft-nod',true);
        nodTimer=setTimeout(()=>setCls('ft-nod',false),900);
      }
      voiceStart=0;
    },380);
  });
  // Only listen for interruptions while speaking with hands-free enabled.
  // iOS can switch to the earpiece if a microphone opens during playback.
  const canMonitor=()=>!ios&&call.open&&call.handsFree&&call.state==='speaking'&&navigator.mediaDevices?.getUserMedia;
  function stopMonitor(){
    ++micVersion;
    if(!monitor)return;
    cancelAnimationFrame(monitor.raf);tracksOff(monitor.stream);
    monitor.ac?.close().catch(()=>{});monitor=null;
  }
  async function startMonitor(){
    if(monitor||!canMonitor())return;
    const version=++micVersion,session=monitor={};
    const valid=()=>version===micVersion&&canMonitor();
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(!valid()){tracksOff(stream);return;}
      session.stream=stream;
      const AC=window.AudioContext||window.webkitAudioContext;
      const ac=session.ac=new AC();await ac.resume();
      if(!valid())return;
      const analyser=ac.createAnalyser();analyser.fftSize=512;
      ac.createMediaStreamSource(stream).connect(analyser);
      const data=new Uint8Array(analyser.fftSize),start=Date.now();
      let echoFloor=0,loudSince=0;
      const tick=()=>{
        if(!valid())return;
        analyser.getByteTimeDomainData(data);
        let sum=0;for(const b of data)sum+=((b-128)/128)**2;
        const rms=Math.sqrt(sum/data.length),now=Date.now();
        if(now-start<700)echoFloor=Math.max(echoFloor,rms);
        else if(rms>Math.max(.075,echoFloor*2.6)){
          if(!loudSince)loudSince=now;
          if(now-loudSince>320){stopMonitor();call.interrupt();return;}
        }else loudSince=0;
        session.raf=requestAnimationFrame(tick);
      };
      tick();
    }catch{if(version===micVersion)stopMonitor();}
  }
  async function camOn(){
    if(!call.open||camStream||camBtn.disabled)return;
    const version=++camVersion;
    camBtn.disabled=true;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:480},height:{ideal:640}},audio:false});
      if(version!==camVersion||!call.open){tracksOff(stream);return;}
      camStream=stream;
      selfVideo.srcObject=stream;selfVideo.play().catch(()=>{});
      setCls('ft-video',true);setCls('ft-split',true);camBtn.setAttribute('aria-pressed','true');camBtn.textContent='Camera off';
    }catch(e){
      if(version===camVersion)camBtn.textContent='Retry camera';
      if(aiLook){const n=e?.name||'';const b=pip.querySelector('.pip-cam');if(b)b.textContent=n==='NotAllowedError'?'Camera blocked. Tap to try again, or allow Camera for this site in Settings.':'This browser can\u2019t open your camera ('+(n||'no camera')+'). Open this page in Safari.';}
    }finally{if(version===camVersion)camBtn.disabled=false;}
  }
  function camOff(){
    ++camVersion;tracksOff(camStream);camStream=null;selfVideo.srcObject=null;
    setCls('ft-video',false);setCls('ft-split',aiLook&&call.open);camBtn.disabled=false;camBtn.setAttribute('aria-pressed','false');camBtn.textContent='Camera';
  }
  camBtn.onclick=()=>{window.TBTVoice?.prime();if(camStream)camOff();else camOn();};
  new MutationObserver(()=>{
    const open=call.open;
    if(open&&!wasOpen){
      wasOpen=true;
      call.handsFreeOn();
      if(aiLook){setCls('ft-split',true);window.TBTAiGateOpen?.();}
      else if(navigator.mediaDevices?.getUserMedia)window.TBTCamReady=camOn();
    }
    wasOpen=open;
  }).observe(overlay,{attributes:true,attributeFilter:['class']});
  const sync=new MutationObserver(()=>{
    if(call.state!=='listening')clearReaction();
    if(canMonitor())startMonitor();else stopMonitor();
  });
  sync.observe(overlay,{attributes:true,attributeFilter:['data-state']});
  const hands=document.querySelector('#handsFreeBtn');
  if(hands)sync.observe(hands,{attributes:true,attributeFilter:['aria-pressed']});
  document.addEventListener('tbt-call-end',()=>{
    wasOpen=false;window.TBTCamReady=null;window.TBTStartGate=null;overlay.classList.remove('ai-gate');
    camOff();stopMonitor();clearReaction();
  });
})();
