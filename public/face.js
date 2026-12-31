/* Truth Be Told — his live face. Runs on the visitor's own phone: his video, with his own mouth shapes placed on it
   to match the words being spoken. No server, no per-minute cost. Built by tools/build-face.py. */
(function(){
  'use strict';
  // Mouth shapes in media/face-mouths.webp.
  const M=0,N=1,D=2,W=3,CH=4,S=5,I=6,EE=7,IH=8,EH=9,AH=10,AW=11,OO=12,UH=13,AE=14,F=15;
  // Spelling to mouth shapes, longest match first: [letters, shapes with their length]. 1 is about 75 ms.
  const RULES=[
    ['ough',[[AW,1.6]]],['tion',[[CH,1],[N,1]]],['sion',[[CH,1],[N,1]]],['igh',[[AH,1.2],[IH,.8]]],['eau',[[OO,1.6]]],['tch',[[CH,1.1]]],['you',[[EE,.6],[OO,1.3]]],['eye',[[AH,1.2],[I,.8]]],
    ['th',[[UH,.8]]],['sh',[[CH,1.2]]],['ch',[[CH,1.1]]],['ph',[[F,1]]],['wh',[[W,.9]]],['qu',[[W,1.1]]],['ck',[[N,.7]]],['ng',[[N,1]]],['kn',[[N,.8]]],['wr',[[W,.9]]],['gh',[[N,.3]]],
    ['ee',[[EE,1.7]]],['ea',[[EE,1.6]]],['oo',[[OO,1.6]]],['ou',[[AH,1],[OO,.8]]],['ow',[[AW,1],[OO,.8]]],['oa',[[AW,1.6]]],['oi',[[AW,1],[I,.8]]],['oy',[[AW,1],[I,.8]]],
    ['ai',[[EH,1],[I,.7]]],['ay',[[EH,1],[I,.8]]],['au',[[AW,1.6]]],['aw',[[AW,1.6]]],['ie',[[EE,1.4]]],['ei',[[EH,1.4]]],['ew',[[OO,1.4]]],['ue',[[OO,1.4]]],['er',[[UH,1.3]]],['ir',[[UH,1.3]]],['ur',[[UH,1.3]]],['ar',[[AH,1.3],[UH,.6]]],['or',[[AW,1.2],[W,.6]]],
    ['a',[[AE,1.4]]],['e',[[IH,1.1]]],['i',[[I,1.1]]],['o',[[AW,1.4]]],['u',[[UH,1.2]]],['y',[[I,1.1]]],
    ['m',[[M,1.1]]],['b',[[M,.9]]],['p',[[M,.9]]],['f',[[F,1]]],['v',[[F,.9]]],['w',[[W,.9]]],['r',[[W,.7]]],['s',[[S,1]]],['z',[[S,1]]],['c',[[S,.8]]],['x',[[S,1]]],['j',[[CH,1]]],
    ['l',[[D,.8]]],['d',[[D,.7]]],['t',[[D,.7]]],['n',[[N,.7]]],['k',[[N,.7]]],['g',[[N,.7]]],['h',[[N,.4]]],['q',[[W,.8]]]
  ];
  // Everyday words whose spelling misleads.
  const WORDS={the:[[UH,.8],[N,.7]],of:[[UH,.9],[F,.7]],i:[[AH,1.2],[I,.8]],"i'm":[[AH,1.2],[I,.5],[M,1]],my:[[M,.9],[AH,1.1],[I,.7]],by:[[M,.9],[AH,1.1],[I,.7]],one:[[W,1],[UH,1],[N,.8]],to:[[D,.6],[OO,1]],do:[[D,.6],[OO,1.2]],who:[[OO,1.6]],was:[[W,.8],[UH,.8],[S,.8]],are:[[AH,1.2],[UH,.6]],have:[[N,.3],[AE,1],[F,.8]],love:[[D,.8],[UH,1.1],[F,1]],come:[[N,.7],[UH,1],[M,1]],some:[[S,1],[UH,1],[M,1]],what:[[W,.9],[UH,1],[D,.6]],your:[[I,.4],[AW,1],[W,.5]],heart:[[N,.4],[AH,1.3],[D,.8]],people:[[M,.9],[EE,1.2],[M,.8],[D,.9]],me:[[M,1],[EE,1.5]],he:[[EE,1.5]],she:[[CH,1],[EE,1.4]],we:[[W,.9],[EE,1.4]],be:[[M,.9],[EE,1.4]],life:[[D,.8],[AH,1.1],[I,.6],[F,.9]],time:[[D,.6],[AH,1.1],[I,.6],[M,1]],here:[[EE,1.2],[UH,.7]],there:[[UH,.7],[EH,1.2],[UH,.5]],they:[[UH,.7],[EH,1],[I,.7]],said:[[S,1],[EH,1],[D,.6]],know:[[N,.7],[AW,1],[OO,.8]],go:[[N,.6],[AW,1],[OO,.8]],so:[[S,1],[AW,1],[OO,.7]],no:[[N,.7],[AW,1],[OO,.8]]};
  const LOOSE=[IH,D,AE,N,UH,S,EH,W]; // other alphabets: lively, not exact
  function word(raw){
    const w=raw.toLowerCase().replace(/’/g,"'").normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const key=w.replace(/^[^a-z']+|[^a-z']+$/g,'');if(WORDS[key])return WORDS[key];
    const out=[];let i=0,z=w.replace(/[^\p{L}\p{N}']/gu,'');
    if(z.length>3&&/[^aeiouy]e$/.test(z))z=z.slice(0,-1); // silent e
    while(i<z.length){
      const r=RULES.find(x=>z.startsWith(x[0],i));
      if(r){out.push(...r[1]);i+=r[0].length;if(z[i]===z[i-1]&&!/[aeiou]/.test(z[i]))i++;}
      else{if(z[i]!=="'")out.push([LOOSE[z.charCodeAt(i)%8],/\d/.test(z[i])?3.5:1.6]);i++;}
    }
    return out;
  }
  // text -> [{s:shape,d:length,p:pause?,i:place in the text}]
  function plan(text){
    const out=[],re=/\S+/g;let m;
    while((m=re.exec(text))){
      for(const [s,d] of word(m[0]))out.push({s,d,i:m.index});
      const end=/[.!?…]["”’)]*$/.test(m[0]),mid=/[,;:—–]["”’)]*$/.test(m[0]);
      if(end||mid)out.push({s:M,d:end?5:2.4,p:true,i:m.index});
    }
    return out;
  }
  // Lay the plan on the real sound: words only where there is voice, closed mouth where there is silence.
  function onVoice(steps,buffer){
    const x=buffer.getChannelData(0),n=Math.max(1,Math.round(buffer.sampleRate/100)),rms=[];
    for(let i=0;i+n<=x.length;i+=n){let s=0;for(let j=i;j<i+n;j+=4)s+=x[j]*x[j];rms.push(Math.sqrt(s/(n/4)));}
    const top=rms.slice().sort((a,b)=>a-b)[Math.floor(rms.length*.95)]||0,on=rms.map(v=>v>Math.max(.004,top*.09));
    for(let i=1,a=0;i<=on.length;i++){if(i===on.length||on[i]!==on[a]){if(!on[a]&&i-a<6)on.fill(true,a,i);a=i;}} // tiny gaps belong to words
    const voiced=on.filter(Boolean).length,words=steps.filter(s=>!s.p),total=words.reduce((a,s)=>a+s.d,0);
    if(!voiced||!total)return null;
    const line=[];let k=0,used=0,edge=words[0].d,last=-1;
    for(let f=0;f<on.length;f++){
      let s=M;
      if(on[f]){while(k<words.length-1&&used>edge*voiced/total)edge+=words[++k].d;s=words[k].s;used++;}
      const id=on[f]?k:-2;if(id!==last){line.push({t:f*10,s});last=id;}
    }
    line.push({t:on.length*10,s:M});return line;
  }
  function onClock(steps,ms){const total=steps.reduce((a,s)=>a+s.d,0)||1;let t=0;const line=steps.map(s=>{const o={t,s:s.s};t+=s.d*ms/total;return o;});line.push({t:ms,s:M});return line;}

  function create(vIdle,vTalk){
    const stage=vIdle.parentElement,cv=document.createElement('canvas');cv.id='liveFaceCanvas';cv.width=720;cv.height=1280;vTalk.after(cv);
    const cx=cv.getContext('2d',{alpha:false});if(!cx)return null;
    let track=null,sheet=null,on=false,raf=0,mix=0,line=null,t0=0,speaking=false,prev=M,cur=M,since=0,sent=null,pace=75,rested=true;
    try{pace=Math.min(110,Math.max(50,+localStorage.getItem('tbtPace')||75));}catch{}
    const at={};for(const v of [vIdle,vTalk]){at[v.id]=0;if(v.requestVideoFrameCallback){const cb=(n,m)=>{at[v.id]=m.mediaTime;v.requestVideoFrameCallback(cb);};v.requestVideoFrameCallback(cb);}}
    const poster=stage.querySelector('#callPoster'),has=v=>v.readyState>=2&&!v.error; // a phone that blocks video still gets the photo with moving lips
    const ready=()=>!!(track&&sheet&&(has(vIdle)||(poster&&poster.naturalWidth)));
    fetch('/face-track.json?v=1').then(r=>r.ok?r.json():null).then(j=>{if(!j)return;const im=new Image();im.onload=()=>{sheet=im;track=j;};im.src='/media/face-mouths.webp?v=1';}).catch(()=>{});
    const spot=(v,name)=>{const t=v.requestVideoFrameCallback?at[v.id]:v.currentTime,a=track[name];return a[Math.min(a.length-1,Math.max(0,Math.round(t*track.fps)))];};
    function mouth(p,s,alpha){
      if(alpha<=.01)return;const w=sheet.width/4,h=sheet.height/4;cx.save();cx.globalAlpha=alpha;
      cx.setTransform(p[0]/track.k,p[1]/track.k,-p[1]/track.k,p[0]/track.k,p[2],p[3]);cx.drawImage(sheet,s%4*w,(s>>2)*h,w,h,0,0,w,h);cx.restore();
    }
    let last=0,seen=-1;
    function draw(now){
      raf=requestAnimationFrame(draw);if(!ready())return;
      if(now-last<15)return;const dt=Math.min(100,now-last);last=now;
      mix=Math.max(0,Math.min(1,mix+(speaking?dt:-dt)/260));
      // The shape for this moment, a touch ahead of the sound the way real lips are.
      let s=M;if(speaking&&line){const t=now-t0+45;let a=0,b=line.length-1;while(a<b){const c=(a+b+1)>>1;if(line[c].t<=t)a=c;else b=c-1;}s=line[a].s;}
      if(s!==cur&&now-since>45){prev=cur;cur=s;since=now;}
      const still=!has(vIdle),talk=!still&&has(vTalk);cx.globalAlpha=1;if(still){const k=Math.max(720/poster.naturalWidth,1280/poster.naturalHeight),w=poster.naturalWidth*k,h=poster.naturalHeight*k;cx.drawImage(poster,(720-w)/2,(1280-h)/2,w,h);}else cx.drawImage(vIdle,0,0,720,1280);
      if(mix>0){
        rested=false;const e=mix*mix*(3-2*mix);if(talk){cx.globalAlpha=e;cx.drawImage(vTalk,0,0,720,1280);cx.globalAlpha=1;}
        const p=still?track.idle[0]:talk?spot(vTalk,'talk'):spot(vIdle,'idle'),f=Math.min(1,(now-since)/55);mouth(p,prev,e);mouth(p,cur,e*f);
      }else if(!rested){rested=true;try{vTalk.currentTime=0;}catch{}} // next time he speaks he starts from rest
      if(seen<0){seen=1;cv.classList.add('active');stage.parentElement.classList.add('live-face');}
      api.shape=cur;api.frames++;
    }
    const api={get speaking(){return speaking;},shape:M,frames:0,plan,onVoice,
      get ready(){return ready();},
      open(){if(on)return;on=true;if(!has(vTalk)){vTalk.muted=true;vTalk.play().then(()=>{if(!speaking)vTalk.pause();}).catch(()=>{});}raf=requestAnimationFrame(draw);},
      close(){on=false;speaking=false;cancelAnimationFrame(raf);},
      // His voice as sound: lips follow the recording itself.
      start(text,ms,buffer){speaking=true;const st=plan(text);line=(buffer&&onVoice(st,buffer))||(ms?onClock(st,ms):null);t0=performance.now();},
      // The phone's own voice: one sentence at a time, corrected at every word the phone reports.
      sentence(text){const st=plan(text);speaking=true;sent={text,st,at:performance.now(),units:st.reduce((a,s)=>a+s.d,0),words:0};line=onClock(st,sent.units*pace);t0=sent.at;},
      word(i){if(!sent)return;sent.words++;const k=sent.st.findIndex(s=>s.i>=i);if(k<0)return;const rest=sent.st.slice(k);line=onClock(rest,rest.reduce((a,s)=>a+s.d,0)*pace);t0=performance.now();},
      sentenceEnd(){if(!sent)return;const real=(performance.now()-sent.at)/Math.max(1,sent.units);
        if(sent.units>12&&real>35&&real<160){pace=Math.min(110,Math.max(50,pace*.6+real*.4));try{localStorage.setItem('tbtPace',pace.toFixed(1));}catch{}}
        sent=null;line=null;},
      stop(){speaking=false;line=null;sent=null;}
    };
    return api;
  }
  window.TBTFace={create,plan,onVoice,onClock};
})();
