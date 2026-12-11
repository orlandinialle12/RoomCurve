/* RoomCurve - calibrazione della sala guidata.
   7 passi: impianto, microfoni (uno o più, con file di calibrazione), volumi, disposizione della seduta,
   misure in più punti, curve obiettivo con tende trascinabili (curva X SMPTE di riferimento), esportazione negli slot. */
{
const A=window.__app,CAL=window.CinemaCal,DSP=window.CinemaDSP;
const {$,esc,clamp}=A;
const GRID=CAL.GRID,SWEEP_T=3,GAP=1.6,PRE=0.1,IR_MS=400;   // 400 ms di risposta all'impulso: servono a misurare quanto dura il rimbombo dei bassi
const NAMES=['Sinistro','Destro','Centrale','Subwoofer','Surround sinistro','Surround destro','Posteriore sinistro','Posteriore destro','Sub 2','Sub 3','Sub 4','Sub 5','Sub 6'];
const COL=['#4c9be8','#e86a6a','#d9a441','#9b8fe0','#4fb3a9','#e08fc4','#8fd16a','#f09a4a','#b9a4ff','#7f6fd0','#c3b6ff','#6a5cc0','#a99af0'];
const STEPS=[['imp','Impianto'],['mic','Microfoni'],['vol','Volumi'],['dis','Disposizione'],['mis','Misura'],['fil','Curve e filtri'],['esp','Esporta']];
const GROUPS=[{id:'fr',name:'Frontali L/R',ch:[0,1]},{id:'c',name:'Centrale',ch:[2]},{id:'sur',name:'Surround',ch:[4,5]},{id:'rear',name:'Posteriori',ch:[6,7]},{id:'sub',name:'Subwoofer',ch:[3]}];
// disposizioni: [x a destra, y indietro, z in alto] in metri rispetto al punto principale
const ARR={
 chair:{name:'Poltrona · un posto, immagine precisa',seat:'chair',pts:[[0,0,0],[-.3,0,0],[.3,0,0],[0,-.3,0],[0,.3,0],[0,0,.15],[-.3,-.3,-.1],[.3,-.3,.1],[0,.3,-.15]]},
 sofa:{name:'Divano · 2-3 posti',seat:'sofa',pts:[[0,0,0],[-.45,0,0],[.45,0,0],[-.9,0,0],[.9,0,0],[0,-.35,.1],[-.45,-.35,-.1],[.45,-.35,-.1],[0,.3,-.1],[-.9,-.3,.1],[.9,-.3,.1],[-.45,.3,.15],[.45,.3,.15]]},
 desk:{name:'Scrivania o studio · ascolto ravvicinato',seat:'chair',pts:[[0,0,0],[-.15,0,0],[.15,0,0],[0,-.15,0],[0,.15,0],[0,0,.1],[0,0,-.1],[-.15,-.15,.05],[.15,-.15,.05]]},
 // a letto la testa sta contro la testiera: i punti girano intorno alla testa (lati, un po' avanti, sopra e sotto), niente punti verso i piedi
 bed1:{name:'Letto singolo · una persona',seat:'bed1',pts:[[0,0,0],[-.3,0,0],[.3,0,0],[0,-.25,0],[0,0,.15],[0,0,-.15],[-.25,-.2,0],[.25,-.2,0],[0,-.15,-.25]]},
 bed:{name:'Letto · due persone',seat:'bed',pts:[[0,0,0],[-.4,0,0],[.4,0,0],[-.7,0,0],[.7,0,0],[0,-.25,0],[-.4,-.25,0],[.4,-.25,0],[0,0,.15],[-.4,0,-.2],[.4,0,-.2]]},
 room:{name:'Sala · più file, 17 punti',seat:'rows',pts:[[0,0,0],[-.5,0,0],[.5,0,0],[-1,0,0],[1,0,0],[0,-.9,0],[-.5,-.9,0],[.5,-.9,0],[-1,-.9,0],[1,-.9,0],[0,.9,0],[-.5,.9,0],[.5,.9,0],[-1,.9,0],[1,.9,0],[0,0,.15],[0,-.9,-.1]]}};
const MODES={peq:'EQ parametrica (fino a 12 filtri per canale)',fir:'FIR a fase minima (correzione precisa della risposta)',mix:'FIR a fase mista (corregge anche la risposta all\'impulso dei bassi)'};
let M=null,R=null,busy=false,cancel=false,msg='',selG='fr',view={spread:true,meas:true,target:true,pred:true,curtain:true,snap:true,time:false},snap=null,progress=0;
let mimoKey='',mimoRes=null;
let filTab='curve',selPt=null,undo={},redo={},mics=[],levelTest=null,meterT=null,autoVol=false,recalcT=null,drag=null,gbox=null;
const C=()=>A.D.calib;
// sub in più (S2..S6 = canali 8..12): ci sono solo se l'impianto ha il sub
const extraSubs=()=>{const c=C(),s=c.subs||{n:1};return A.chList().includes(3)&&!(c.excl||[]).includes(3)?Array.from({length:Math.max(0,Math.min(6,s.n||1)-1)},(_,j)=>8+j).filter(k=>(s.out||[])[k-8]!=null):[]};
const chans=()=>A.chList().filter(k=>!(C().excl||[]).includes(k));
const r3=a=>a.map(v=>Math.round(v*1000)/1000);
const groupOf=k=>GROUPS.find(g=>g.ch.includes(k)).id;
const liveGroups=()=>GROUPS.filter(g=>g.ch.some(k=>chans().includes(k)));
// gruppi delle curve: per gruppo (L/R insieme) oppure una curva per ogni cassa
const CHN=['Sinistro (L)','Destro (R)','Centrale (C)','Subwoofer (LFE)','Surround sinistro (Ls)','Surround destro (Rs)','Posteriore sinistro (Lr)','Posteriore destro (Rr)'];
const CGS=[0,1,2,4,5,6,7].map(k=>({id:'k'+k,name:CHN[k],ch:[k]})).concat([GROUPS[4]]);
const curveGroups=()=>C().perCh?CGS:GROUPS;
const cgFind=id=>curveGroups().find(g=>g.id===id)||GROUPS.find(g=>g.id===id)||GROUPS[0];
const cgOf=k=>C().perCh?(k===3?'sub':'k'+k):groupOf(k);
const liveCG=()=>curveGroups().filter(g=>g.ch.some(k=>chans().includes(k)));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const errMsg=e=>{const x=A.explain(e);return x.t+(x.f?' '+x.f:'')};

function arrKey(){return C().arr}
const arrBase=k=>String(k||'').split(':')[0];

/* ---------- configurazione (con i valori mancanti) ---------- */
function ensure(){const c=C();
 if(!c.mics){c.mics=c.mic?[{...c.mic,orient:'90'}]:[{deviceId:'',label:'',orient:'90'}]}
 if(!c.mics.length)c.mics=[{deviceId:'',label:'',orient:'90'}];
 if(c.step==='chk')c.step='dis';c.step=STEPS.some(s=>s[0]===c.step)||c.step==='geo'?c.step:'imp';c.arr=ARR[c.arr]?c.arr:'chair';if(!(c.cur<ARR[c.arr].pts.length))c.cur=0;
 if(c.level==null||c.level>-3)c.level=-15;c.chGain=c.chGain||{};c.volRead=c.volRead||{};c.excl=c.excl||[];
 if(!MODES[c.mode])c.mode='fir';if(c.maxBoost==null)c.maxBoost=3;if(c.maxCut==null)c.maxCut=12;if(c.subOffset==null)c.subOffset=10;if(c.bassTrim==null)c.bassTrim=0;if(!c.firstWeight)c.firstWeight=2;
 c.fMix=c.fMix||350;c.pre=c.pre||1024;c.slots=c.slots||[null,null,null,null];c.cur=c.cur||0;
 if(!c.bm){const b=A.curPreset().bm;c.bm={on:b.on!==false,xover:b.xover||80}}
 if(!c.art)c.art={on:false,set:'front',hp:40};
 if(!c.subs)c.subs={n:1,out:[]};c.seen=c.seen||{};
 c.groups=c.groups||{};for(const g of GROUPS){const o=c.groups[g.id]||{};c.groups[g.id]={base:o.base||'music',pts:o.pts&&o.pts.length>1?o.pts:CAL.targetPts(o.base||'music'),lo:o.lo??null,hi:o.hi??null}}
 // curve delle singole casse: se mancano partono da quella del loro gruppo
 for(const g of CGS){if(g.id==='sub'||c.groups[g.id])continue;const o=c.groups[groupOf(g.ch[0])];c.groups[g.id]={base:o.base,pts:o.pts.map(p=>({...p})),lo:o.lo,hi:o.hi}}
 if(c.perCh&&c.same)c.same=false;
 if(c.same==null)c.same=true;
 return c}
async function loadM(){if(M)return M;try{const t=await A.X.loadBlob('misure.json');if(t)M=JSON.parse(t)}catch(e){}return M}
async function saveM(){await A.X.saveBlob('misure.json',M?JSON.stringify(M):'')}
const measured=()=>(M&&M.positions||[]).map((p,i)=>p?i:-1).filter(i=>i>=0);

/* ---------- uscita di misura: direttamente sulla scheda vera, il motore resta muto ---------- */
let outM=null;
function measOut(){const AC=A.AC;if(!outM||outM.context!==AC||outM.numberOfInputs<Math.min(32,Math.max(8,AC.destination.channelCount))){outM=AC.createChannelMerger(Math.min(32,Math.max(8,AC.destination.channelCount)));try{AC.destination.channelInterpretation='discrete'}catch(e){}outM.connect(AC.destination)}return outM}
const chDb=k=>(+C().chGain[k]||0);
// livello d'uscita del segnale di prova: mai sopra 0 dBFS (oltre si taglierebbe lo sweep)
const outDb=k=>Math.min(0,C().level+chDb(k)),outGain=k=>Math.pow(10,outDb(k)/20);
function pinkBuf(AC){const n=AC.sampleRate*3,b=AC.createBuffer(1,n,AC.sampleRate),d=b.getChannelData(0);let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,s=0;
 for(let i=0;i<n;i++){const w=Math.random()*2-1;b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;const p=b0+b1+b2+b3+b4+b5+b6+w*.5362;b6=w*.115926;d[i]=p;s+=p*p}
 const k=1/Math.sqrt(s/n)*0.5;for(let i=0;i<n;i++)d[i]*=k;return b}
function startLevel(ch){if(camOff())return;stopLevel();A.audio();const AC=A.AC;if(!AC)return;A.stopAll();
 const src=AC.createBufferSource();src.buffer=pinkBuf(AC);src.loop=true;const g=AC.createGain();g.gain.value=outGain(ch);
 let n=src;if(ch===3){const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=100;src.connect(f);n=f}else{const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=1000;f.Q.value=0.25;src.connect(f);n=f}
 n.connect(g);g.connect(measOut(),0,A.wch(A.AC,ch));src.start();levelTest={src,g,ch};paintVol()}
function stopLevel(){if(levelTest){try{levelTest.src.stop()}catch(e){}levelTest.src.disconnect();levelTest=null;if(!busy)A.measureEnd()}paintVol()}

/* ---------- microfoni (uno o più) ---------- */
async function micDevices(){try{return(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId!=='default'&&d.deviceId!=='communications')}catch(e){return[]}}
async function openMics(){A.audio();const AC=A.AC;if(!AC)throw new Error('audio non disponibile');
 if(mics.length&&mics.every(m=>m.stream.active))return mics;closeMics();
 const code=`class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.port.onmessage=e=>{this.on=e.data}}process(i){const c=i[0]&&i[0][0];if(this.on&&c)this.port.postMessage({f:currentFrame,d:c.slice(0)});return true}}registerProcessor('cdsp-rec',R)`;
 if(!AC.__rec){await AC.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'application/javascript'})));AC.__rec=true}
 const z=AC.createGain();z.gain.value=0;z.connect(AC.destination);
 for(const [i,m] of C().mics.entries()){
  const stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:m.deviceId?{exact:m.deviceId}:undefined,echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});
  const src=AC.createMediaStreamSource(stream),an=AC.createAnalyser();an.fftSize=8192;src.connect(an);
  const node=new AudioWorkletNode(AC,'cdsp-rec',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});src.connect(node);node.connect(z);
  const tr=stream.getAudioTracks()[0];if(tr&&!m.deviceId){m.deviceId=tr.getSettings().deviceId||'';m.label=tr.label}
  mics.push({i,stream,src,an,node})}
 return mics}
function closeMics(){for(const m of mics){m.stream.getTracks().forEach(t=>t.stop());try{m.src.disconnect();m.node.disconnect()}catch(e){}}mics=[]}
function micLevel(m){const b=new Float32Array(m.an.fftSize);m.an.getFloatTimeDomainData(b);let s=0,p=0;for(const v of b){s+=v*v;p=Math.max(p,Math.abs(v))}return{rms:10*Math.log10(s/b.length+1e-20),peak:20*Math.log10(p+1e-10)}}
function recordAll(){return mics.map(m=>{const chunks=[];let first=null;m.node.port.onmessage=e=>{if(first==null)first=e.data.f;chunks.push(e.data.d)};m.node.port.postMessage(true);
 return{stop(){m.node.port.postMessage(false);m.node.port.onmessage=null;const n=chunks.reduce((t,c)=>t+c.length,0),out=new Float32Array(n);let o=0;for(const c of chunks){out.set(c,o);o+=c.length}return{data:out,first}}}})}

/* ---------- regolazione automatica dei volumi ---------- */
// Prima ascolta tutti i canali, poi sceglie il livello generale (fino a 0 dBFS) e quello di ogni cassa:
// così con un microfono poco sensibile si alza il segnale di prova invece del guadagno del microfono.
async function autoVolume(){if(busy)return;if(camOff()){msg=A.camMode()?'Con CamillaDSP il segnale di prova passa dalla correzione: avviala nella pagina Correzione, poi premi di nuovo «Regola automaticamente».':'Con l\'uscita esclusiva o ASIO il segnale di prova passa dalla correzione: avviala nella pagina Correzione, poi premi di nuovo «Regola automaticamente».';render();return}autoVol=true;busy=true;
 try{await openMics();const m=mics[0],goal=-28,c=C(),read={};
  for(const k of chans()){if(cancel)break;msg=`Ascolto ${NAMES[k]}…`;paintVol();startLevel(k);await sleep(1400);
   let s=0;for(let j=0;j<6;j++){s+=micLevel(m).rms;await sleep(120)}read[k]=s/6}
  stopLevel();
  const ok=Object.keys(read).map(Number).filter(k=>read[k]>-75);
  if(ok.length){const old={},need={};for(const k of ok){old[k]=outDb(k);need[k]=old[k]+(goal-read[k])}   // livello d'uscita che servirebbe a ogni cassa
   c.level=clamp(Math.round(Math.max(...ok.map(k=>need[k]))-6),-40,0);          // le casse più deboli hanno ancora 6 dB di margine nel loro cursore
   for(const k of ok){c.chGain[k]=clamp(Math.round((Math.min(0,need[k])-c.level)*2)/2,-20,12);c.volRead[k]=Math.round((read[k]+outDb(k)-old[k])*10)/10}}
  for(const k of Object.keys(read).map(Number))if(read[k]<=-75)c.volRead[k]=null;
  const low=ok.filter(k=>c.volRead[k]<goal-6),deaf=Object.keys(read).map(Number).filter(k=>read[k]<=-75);
  msg=!ok.length?'Il microfono non ha sentito nessuna cassa: controlla che il microfono scelto sia quello giusto, che la correzione sia avviata e che l\'amplificatore sia acceso e non in muto. I volumi non sono stati cambiati.'
   :deaf.length?`Il microfono non ha sentito ${deaf.map(k=>A.LBL[k]).join(', ')}: controlla cavi e uscite di queste casse. Le altre sono state regolate.`
   :low.length?`Anche con il segnale di prova al massimo, ${low.map(k=>A.LBL[k]).join(', ')} arriva basso al microfono: alza il volume dell'amplificatore o del processore. Lo sweep misura bene anche intorno a −45 dBFS, non serve alzare il guadagno del microfono.`
   :`Volumi regolati: tutti i canali arrivano al microfono intorno a ${goal} dBFS (segnale di prova a ${c.level} dBFS).`;
 }catch(e){msg=errMsg(e)}
 finally{stopLevel();busy=false;autoVol=false;cancel=false;A.measureEnd();A.save();render()}}

/* ---------- misura di verifica: lo sweep passa dalla scheda virtuale e dalla correzione, come un film ---------- */
/* ---------- verifica dei bassi in più punti: lo sweep sul canale LFE passa dal DSP (sub, sub in più, casse di supporto, EQ)
   e si misura nel punto scelto; nel grafico dei bassi diventa la linea blu "misurato" ---------- */
let vbPt=0;
async function verifyBass(){
 if(busy)return;if(!A.E.running){A.toast('Prima avvia la correzione nella pagina Correzione');return}
 if(!A.D.dsp.on){A.toast('La correzione è spenta: riaccendila per verificarla');return}
 stopLevel();busy=true;cancel=false;const c=C();let TC=null;
 try{
  await openMics();const AC=A.AC,fs=AC.sampleRate;
  TC=new AudioContext({latencyHint:'playback',sampleRate:fs});const ok=await A.sinkCtx(TC,A.D.eng.inName);
  if(!ok)throw new Error('non trovo la scheda virtuale ('+(A.D.eng.inName||'CABLE Input')+')');
  const n=TC.destination.channelCount;try{TC.destination.channelInterpretation='discrete'}catch(e){}
  const mer=TC.createChannelMerger(n);mer.connect(TC.destination);await TC.resume();
  const sweep=CAL.makeSweep(fs,SWEEP_T),sb=TC.createBuffer(1,sweep.length,fs);sb.getChannelData(0).set(sweep);
  const recs=recordAll();await sleep(400);
  const off=AC.currentTime-TC.currentTime,t0=TC.currentTime+0.4,src=TC.createBufferSource(),g=TC.createGain();src.buffer=sb;g.gain.value=Math.pow(10,c.level/20);src.connect(g);g.connect(mer,0,A.wch(TC,3));src.start(t0);
  const st=t0+off,end=st+SWEEP_T+GAP+0.3;
  while(AC.currentTime<end){if(cancel)break;msg=`Verifica dei bassi al punto ${vbPt+1}…`;paintFil();await sleep(150)}
  const outs=recs.map(r=>r.stop());if(cancel){msg='Verifica annullata';return}
  const {data,first}=outs[0],cal=c.mics[0].pts,sf=Math.round(st*fs)-first,a=Math.max(0,sf-Math.round(PRE*fs)),b=Math.min(data.length,sf+Math.round((SWEEP_T+GAP)*fs));
  const ir=CAL.deconvolve(data.subarray(a,b),sweep,fs),o=CAL.onset(ir,fs),res=CAL.response(ir,fs,Math.max(0,o.onset-Math.round(fs*0.002)));
  M.vbass=M.vbass||{};M.vbass[vbPt]={date:new Date().toISOString(),mag:r3(res.mag.map((x,j)=>x-c.level-(A.D.vol||0)-(cal?CAL.interpLog(cal,GRID[j]):0)))};
  await saveM();const np=M.positions.length;msg=`Bassi verificati al punto ${vbPt+1}: linea blu nel grafico.`+(vbPt+1<np?` Sposta il microfono sul punto ${vbPt+2} e ripeti.`:'');
  vbPt=Math.min(np-1,vbPt+1);A.toast('Verifica dei bassi fatta');
 }catch(e){msg='Errore nella verifica: '+e.message;A.ev('err',msg)}
 finally{if(TC)TC.close().catch(()=>{});busy=false;render()}}
async function verify(){
 if(busy)return;if(!A.E.running){A.toast('Prima avvia la correzione nella pagina Correzione');return}
 if(!A.D.dsp.on){A.toast('La correzione è spenta: riaccendila per verificarla');return}
 stopLevel();busy=true;cancel=false;const c=C();let TC=null;
 try{
  await openMics();const AC=A.AC,fs=AC.sampleRate,chs=only!=null?[only]:chans();
  TC=new AudioContext({latencyHint:'playback',sampleRate:fs});const ok=await A.sinkCtx(TC,A.D.eng.inName);
  if(!ok)throw new Error('non trovo la scheda virtuale ('+(A.D.eng.inName||'CABLE Input')+')');
  const n=TC.destination.channelCount;if(chs.some(k=>A.wch(TC,k)>=n))throw new Error('la scheda virtuale ha solo '+n+' canali: impostala in 5.1 o 7.1');
  try{TC.destination.channelInterpretation='discrete'}catch(e){}
  const mer=TC.createChannelMerger(n);mer.connect(TC.destination);await TC.resume();
  const sweep=CAL.makeSweep(fs,SWEEP_T),sb=TC.createBuffer(1,sweep.length,fs);sb.getChannelData(0).set(sweep);
  const recs=recordAll();await sleep(400);
  const off=AC.currentTime-TC.currentTime,t0=TC.currentTime+0.4,starts=[],g0=Math.pow(10,c.level/20);
  chs.forEach((k,i)=>{const s=TC.createBufferSource();s.buffer=sb;const g=TC.createGain();g.gain.value=g0;s.connect(g);g.connect(mer,0,A.wch(TC,k));const t=t0+i*(SWEEP_T+GAP);s.start(t);starts.push(t+off)});
  const end=starts[starts.length-1]+SWEEP_T+GAP+0.3;
  while(AC.currentTime<end){if(cancel)break;const i=clamp(Math.floor((AC.currentTime-starts[0])/(SWEEP_T+GAP)),0,chs.length-1);msg=`Verifica: misuro ${NAMES[chs[i]]} con la correzione attiva…`;paintFil();await sleep(150)}
  const outs=recs.map(r=>r.stop());if(cancel){msg='Verifica annullata';return}
  const {data,first}=outs[0],cal=c.mics[0].pts,v={date:new Date().toISOString(),pt:0,vol:A.D.vol||0,ch:{}};
  for(const [i,k] of chs.entries()){const sf=Math.round(starts[i]*fs)-first,a=Math.max(0,sf-Math.round(PRE*fs)),b=Math.min(data.length,sf+Math.round((SWEEP_T+GAP)*fs));
   const ir=CAL.deconvolve(data.subarray(a,b),sweep,fs),o=CAL.onset(ir,fs);
   let nn=0,cnt=0;for(let j=Math.min(ir.length-1,o.peak+Math.round(fs*0.6));j<Math.min(ir.length,o.peak+Math.round(fs*0.9));j++){nn+=ir[j]*ir[j];cnt++}
   const snr=20*Math.log10(o.amp/Math.sqrt(nn/Math.max(1,cnt)+1e-30));
   const res=CAL.response(ir,fs,Math.max(0,o.onset-Math.round(fs*0.002)));
   v.ch[k]={mag:r3(res.mag.map((x,j)=>x-c.level-(A.D.vol||0)-(cal?CAL.interpLog(cal,GRID[j]):0))),snr:Math.round(snr)}}
  // voto misurato: la risposta vera al punto 1, con la correzione attiva, confrontata con la curva obiettivo
  R=R||compute();if(R){const Rm={ch:{}};for(const k of Object.keys(v.ch)){const r=R.ch[k];if(r&&r.target)Rm.ch[k]={meas:r.meas,target:r.target,pred:CAL.smooth(v.ch[k].mag,12),range:r.range,trim:r.trim,delay:r.delay}}
   const sm=CAL.summary(Rm);if(sm){v.score=sm.scoreAfter;const D=A.D,p=A.curPreset();if(p.calib)p.calib.measured={score:v.score,date:v.date};D.history.push({date:v.date,kind:'ver',score:v.score,name:p.name});if(D.history.length>60)D.history.splice(0,D.history.length-60);A.save()}}
  M.verify=v;await saveM();av.what='ver';av.pt='0';
  const weak=chs.filter(k=>v.ch[k].snr<25).map(k=>A.LBL[k]);
  msg=(v.score!=null?'Voto misurato: '+v.score+' su 100. ':'')+(weak.length?'Verifica fatta, ma segnale debole su '+weak.join(', ')+': controlla volume e microfono.':'Verifica fatta: nel grafico "Tutte le casse" la linea spessa è la risposta misurata con la correzione.');
  A.ev('info','Calibrazione: '+msg);A.toast('Verifica completata');
 }catch(e){msg='Errore nella verifica: '+e.message;A.ev('err',msg)}
 finally{if(TC)TC.close().catch(()=>{});busy=false;render()}}

// dati di un canale in un punto: risposta (dal riferimento di tempo comune t0), arrivo e risposta all'impulso
function chData({ir,o,snr,off},kGain,t0,cal,fs){const res=CAL.response(ir,fs,t0),gk=outDb(kGain);
 const mag=res.mag.map((v,i)=>v-gk-(cal?CAL.interpLog(cal,GRID[i]):0)),sc=Math.pow(10,-gk/20)*1e3;
 const a=Math.max(0,o.onset-Math.round(fs*0.02)),seg=ir.slice(a,a+Math.round(fs*IR_MS/1000)).map(v=>v*Math.pow(10,-gk/20));
 return{mag:r3(mag),re:r3(res.re.map(v=>v*sc)),im:r3(res.im.map(v=>v*sc)),arr:(o.onset+off)/fs,snr:Math.round(snr),ir:CAL.irEnc(Float32Array.from(seg))}}
/* ---------- misura di un punto (con più microfoni: più punti insieme) ---------- */
const camOff=()=>{if(A.viaVirt()&&!A.E.running){A.toast(A.camMode()?'Con CamillaDSP le misure passano dalla scheda virtuale: prima avvia la correzione':'Con l\'uscita esclusiva o ASIO le misure passano dalla scheda virtuale: prima avvia la correzione');return true}return false};
async function measure(pi,only){
 if(busy||camOff())return;busy=true;cancel=false;stopLevel();A.stopAll();
 const c=C(),nm=c.mics.length,pts=ARR[c.arr].pts;
 try{
  await openMics();const AC=A.AC,fs=AC.sampleRate,chs=chans();
  const sweep=CAL.makeSweep(fs,SWEEP_T),sb=AC.createBuffer(1,sweep.length,fs);sb.getChannelData(0).set(sweep);
  const recs=recordAll();await sleep(400);
  const t0=AC.currentTime+0.3,starts=[];
  chs.forEach((k,i)=>{const s=AC.createBufferSource();s.buffer=sb;const g=AC.createGain();g.gain.value=outGain(k);s.connect(g);g.connect(measOut(),0,A.wch(AC,k));const t=t0+i*(SWEEP_T+GAP);s.start(t);starts.push(t)});
  const end=t0+chs.length*(SWEEP_T+GAP)+0.3;
  while(AC.currentTime<end){if(cancel)break;const i=clamp(Math.floor((AC.currentTime-t0)/(SWEEP_T+GAP)),0,chs.length-1);progress=(AC.currentTime-t0)/(end-t0);msg=`Punto ${pi+1}${nm>1?'–'+Math.min(pts.length,pi+nm):''}: misuro ${NAMES[chs[i]]}…`;paintMeas();await sleep(150)}
  const outs=recs.map(r=>r.stop());progress=0;
  if(cancel){msg='Misura annullata';return}
  msg='Calcolo…';paintMeas();await sleep(30);
  if(!M||M.fs!==fs||M.layout!==A.D.dsp.layout||M.arr!==arrKey())M={v:2,fs,layout:A.D.dsp.layout,arr:arrKey(),positions:[]};
  const warn=[];
  outs.forEach(({data,first},mi)=>{
   const p=pi+mi;if(p>=pts.length)return;const cal=c.mics[mi].pts;
   let clip=0;for(let j=0;j<data.length;j++)if(Math.abs(data[j])>0.98)clip++;if(clip>10)warn.push(`microfono ${mi+1}: segnale saturato, abbassa il volume`);
   const irs={};
   chs.forEach((k,i)=>{const sf=Math.round(starts[i]*fs)-first,a=Math.max(0,sf-Math.round(PRE*fs)),b=Math.min(data.length,sf+Math.round((SWEEP_T+GAP)*fs));
    const ir=CAL.deconvolve(data.subarray(a,b),sweep,fs);const o=CAL.onset(ir,fs);
    let n=0,cnt=0;for(let j=Math.min(ir.length-1,o.peak+Math.round(fs*0.6));j<Math.min(ir.length,o.peak+Math.round(fs*0.9));j++){n+=ir[j]*ir[j];cnt++}
    const snr=20*Math.log10(o.amp/Math.sqrt(n/Math.max(1,cnt)+1e-30));irs[k]={ir,o,snr,off:a-sf};
    if(snr<25)warn.push(`${NAMES[k]} al punto ${p+1}: segnale debole (${Math.round(snr)} dB)`)});
   // rimisura di una sola cassa: il resto del punto resta com'era (stessa scala dei tempi: ogni risposta è riferita all'inizio del suo sweep)
   if(only!=null&&M.positions[p]){const pos=M.positions[p];pos.ch[only]=chData(irs[only],only,pos.t0,cal,fs);pos.date=new Date().toISOString();return}
   const start=Math.min(...chs.map(k=>irs[k].o.onset))-Math.round(fs*0.002);
   const pos={ch:{},mic:mi,date:new Date().toISOString(),t0:Math.max(0,start)};
   for(const k of chs)pos.ch[k]=chData(irs[k],k,pos.t0,cal,fs);
   M.positions[p]=pos});
  // sub in più: uno alla volta, con il segnale del canale LFE mandato solo a lui (stessa scala dei tempi degli altri canali)
  for(const k of (only!=null?[]:extraSubs())){if(cancel)break;
   A.E.measSub=k;await A.applyDSP();await sleep(600);
   const recs2=recordAll();await sleep(400);const t1=AC.currentTime+0.3,src=AC.createBufferSource(),g=AC.createGain();src.buffer=sb;g.gain.value=outGain(3);src.connect(g);
   g.connect(measOut(),0,A.viaVirt()?A.wch(AC,3):+C().subs.out[k-8]);src.start(t1);
   const end2=t1+SWEEP_T+GAP;while(AC.currentTime<end2){if(cancel)break;progress=(AC.currentTime-t1)/(end2-t1);msg=`Punto ${pi+1}${nm>1?'–'+Math.min(pts.length,pi+nm):''}: misuro ${NAMES[k]}…`;paintMeas();await sleep(150)}
   const outs2=recs2.map(r=>r.stop());if(cancel)break;
   outs2.forEach(({data,first},mi)=>{const p=pi+mi,pos=M.positions[p];if(!pos||p>=pts.length)return;
    const sf=Math.round(t1*fs)-first,a=Math.max(0,sf-Math.round(PRE*fs)),b=Math.min(data.length,sf+Math.round((SWEEP_T+GAP)*fs));
    const ir=CAL.deconvolve(data.subarray(a,b),sweep,fs),o=CAL.onset(ir,fs);let n=0,cnt=0;for(let j=Math.min(ir.length-1,o.peak+Math.round(fs*0.6));j<Math.min(ir.length,o.peak+Math.round(fs*0.9));j++){n+=ir[j]*ir[j];cnt++}
    const snr=20*Math.log10(o.amp/Math.sqrt(n/Math.max(1,cnt)+1e-30));if(snr<25)warn.push(`${NAMES[k]} al punto ${p+1}: segnale debole (${Math.round(snr)} dB)`);
    pos.ch[k]=chData({ir,o,snr,off:a-sf},3,pos.t0??Math.max(0,o.onset-Math.round(fs*0.002)),c.mics[mi].pts,fs)})}
  if(A.E.measSub){A.E.measSub=0;await A.applyDSP()}
  // controllo: un punto troppo lontano dal principale
  const p0=M.positions[0];
  if(p0)for(let mi=0;mi<outs.length;mi++){const p=M.positions[pi+mi];if(!p||pi+mi===0)continue;const d=Math.max(...chs.filter(k=>k!==3&&p.ch[k]&&p0.ch[k]).map(k=>Math.abs(p.ch[k].arr-p0.ch[k].arr)*343));if(d>1.3)warn.push(`punto ${pi+mi+1}: sembra a ${d.toFixed(1)} m dal punto 1, controlla la posizione`)}
  M.date=new Date().toISOString();await saveM();R=null;
  // controllo dei collegamenti fatto con le misure vere: dopo il punto 1 (casse che non suonano, livelli, sub/centrale)
  // e dopo il punto 2, che sta a sinistra del primo (sinistra/destra scambiate, posizione delle casse)
  const ck=autoCheck();if(ck&&!ck.ok)warn.unshift('controlla i collegamenti (riquadro qui sotto)');
  const next=pts.findIndex((_,i)=>!M.positions[i]);if(next>=0)c.cur=next;
  msg=warn.length?'Misurato, ma attenzione: '+warn.join(' · '):`Punto ${pi+1}${nm>1?'–'+Math.min(pts.length,pi+nm):''} misurato.`+(next>=0?` Sposta il microfono sul punto ${next+1}.`:' Tutti i punti sono misurati: vai a Curve e filtri.');
  if(only!=null&&!warn.length)msg=`${NAMES[only]} rimisurata al punto ${pi+1}.`;
  A.ev('info','Calibrazione: '+msg);A.toast(warn.length?'Misurato con avvisi: guarda sotto il grafico':'Punto misurato');selPt=null;A.save();
 }catch(e){msg=errMsg(e);A.ev('err','Calibrazione: '+e.message)}
 finally{busy=false;A.measureEnd();render()}
 if(only==null&&C().express&&M&&ARR[C().arr].pts.every((_,i)=>M.positions[i]))await expressFinish()}
/* ---------- modalità Express: finite le misure fa da solo il resto (come i programmi "1 clic"):
   incroci consigliati, bassi su tutti i punti, filtri salvati e accesi nello slot 1, poi la verifica col microfono ---------- */
async function expressFinish(){const c=C();if(busy)return;busy=true;
 try{msg='Express: calcolo incroci, bassi e filtri…';render();await sleep(30);
  R=compute();if(!R)return;
  if(R.xoRec&&Object.keys(R.xoRec).length&&c.bm.on){c.bmx=c.bmx||{};const vals=Object.values(R.xoRec),gen=Math.max(...vals);c.bm.xover=[40,50,60,70,80,90,100,110,120,150].includes(gen)?gen:80;for(const [g,v] of Object.entries(R.xoRec))c.bmx[g]=v===c.bm.xover?null:v;R=compute()}
  busy=false;await exportSlot(0);c.step='esp';A.save();
  msg='Express: fatto. Filtri salvati e accesi nello slot 1. Ora premi "Verifica con il microfono" al posto principale.';A.toast('Express: calibrazione salvata nello slot 1')}
 catch(e){msg=errMsg(e)}finally{busy=false;render()}}

/* ---------- controllo dei collegamenti: due misure brevi, al posto principale e 40 cm più a sinistra ----------
   trova casse che non suonano o suonano poco, volumi molto diversi, centrale e sub scambiati, sinistra e destra scambiati */
const CHK_T=1.5,CHK_GAP=1.2;let chk0=null;
async function runCheck(ph){
 if(busy||camOff())return;busy=true;cancel=false;stopLevel();A.stopAll();const c=C();
 try{
  await openMics();const AC=A.AC,fs=AC.sampleRate,chs=chans();
  const sweep=CAL.makeSweep(fs,CHK_T),sb=AC.createBuffer(1,sweep.length,fs);sb.getChannelData(0).set(sweep);
  const recs=recordAll();await sleep(400);
  const t0=AC.currentTime+0.3,starts=[];
  chs.forEach((k,i)=>{const s=AC.createBufferSource();s.buffer=sb;const g=AC.createGain();g.gain.value=outGain(k);s.connect(g);g.connect(measOut(),0,A.wch(AC,k));const t=t0+i*(CHK_T+CHK_GAP);s.start(t);starts.push(t)});
  const end=t0+chs.length*(CHK_T+CHK_GAP)+0.3;
  while(AC.currentTime<end){if(cancel)break;const i=clamp(Math.floor((AC.currentTime-t0)/(CHK_T+CHK_GAP)),0,chs.length-1);progress=(AC.currentTime-t0)/(end-t0);msg=`Controllo ${ph+1} di 2: suona ${NAMES[chs[i]]}…`;paintMeas();await sleep(150)}
  const outs=recs.map(r=>r.stop());progress=0;
  if(cancel){msg='Controllo annullato';return}
  const {data,first}=outs[0],cal=c.mics[0].pts,P={};
  chs.forEach((k,i)=>{const sf=Math.round(starts[i]*fs)-first,a=Math.max(0,sf-Math.round(PRE*fs)),b=Math.min(data.length,sf+Math.round((CHK_T+CHK_GAP)*fs));
   const ir=CAL.deconvolve(data.subarray(a,b),sweep,fs),o=CAL.onset(ir,fs);let n=0,cnt=0;for(let j=Math.min(ir.length-1,o.peak+Math.round(fs*0.6));j<Math.min(ir.length,o.peak+Math.round(fs*0.9));j++){n+=ir[j]*ir[j];cnt++}
   const res=CAL.response(ir,fs,Math.max(0,o.onset-Math.round(fs*0.002))),gk=outDb(k);
   P[k]={arr:(o.onset+a-sf)/fs,mag:res.mag.map((v,j)=>v-gk-(cal?CAL.interpLog(cal,GRID[j]):0)),snr:Math.round(20*Math.log10(o.amp/Math.sqrt(n/Math.max(1,cnt)+1e-30)))}});
  const AR=Q=>Object.fromEntries(Object.entries(Q).map(([k,v])=>[k,[v.arr,v.snr]]));
  if(ph===0){chk0={P,chs:chs.join()};const r=CAL.checkConn(P,null,chs);c.check={date:new Date().toISOString(),lay:A.D.dsp.layout,phase:1,ok:false,items:r.items,pairs:[],a0:AR(P)};
   msg='Prima misura fatta. Ora sposta il microfono di 40 cm verso sinistra (verso la cassa sinistra, guardando lo schermo) e premi il pulsante 2.'}
  else{if(!chk0||chk0.chs!==chs.join()){msg='Rifai prima la misura 1 al tuo posto.';return}
   const r=CAL.checkConn(chk0.P,P,chs);c.check={date:new Date().toISOString(),lay:A.D.dsp.layout,phase:2,ok:r.ok,items:r.items,pairs:r.pairs,a0:AR(chk0.P),a1:AR(P)};
   msg=r.ok?(r.items.length?'Controllo finito: niente di grave, guarda gli avvisi qui sotto.':'Controllo finito: tutto collegato bene.'):'Controllo finito: c\'è qualcosa da sistemare, guarda qui sotto.';
   A.ev('info','Controllo collegamenti: '+JSON.stringify({items:r.items,pairs:r.pairs}))}
 }catch(e){msg=errMsg(e);A.ev('err','Controllo collegamenti: '+e.message)}
 finally{busy=false;A.measureEnd();A.save();render()}}
function autoCheck(){const c=C(),chs=chans(),pts=ARR[c.arr].pts;if(!M)return null;const p0=M.positions[0];if(!p0)return null;
 const p1=pts[1]&&pts[1][0]<0?M.positions[1]:null;
 const P=q=>Object.fromEntries(chs.filter(k=>q.ch[k]).map(k=>[k,{arr:q.ch[k].arr,mag:q.ch[k].mag,snr:q.ch[k].snr}]));
 const AR=Q=>Object.fromEntries(Object.entries(Q).map(([k,v])=>[k,[v.arr,v.snr]]));
 const a=P(p0),b=p1?P(p1):null,r=CAL.checkConn(a,b,chs);
 c.check={date:new Date().toISOString(),lay:A.D.dsp.layout,phase:b?2:1,ok:r.ok,items:r.items,pairs:r.pairs||[],a0:AR(a),a1:b?AR(b):null,shift:p1?Math.abs(pts[1][0]):0.4,auto:true};
 A.ev('info','Controllo collegamenti (dalle misure): '+JSON.stringify({items:r.items,pairs:r.pairs}));return r}
// riepilogo visivo: una pastiglia per ogni cassa (OK, muta, scambiata) e la fase
function chkBadges(ck){const chs=chans(),bad=new Map();for(const x of ck.items)if(x.k!=null&&!bad.has(x.k))bad.set(x.k,x);
 let pol=[];try{if(M&&measured().length>=2)pol=CAL.polarityCheck(M.positions,chs,M.fs)}catch(e){}
 const b=chs.map(k=>{const x=bad.get(k),pv=pol.find(q=>q.k===k);const cls=x?(x.sev==='bad'?'bad':'warn'):pv?'warn':'ok';const tx=x?(x.code==='silent'?'muta':x.code==='swapped'||x.code==='mirrored'?'scambiata':x.code==='weak'||x.code==='quiet'?'debole':x.code==='loud'?'troppo forte':'da controllare'):pv?'fase invertita?':'OK';return`<span class="cb ${cls}" title="${esc(x?chkText(x):pv?'Rispetto alle altre casse ha la polarità opposta in '+pv.opp+' punti su '+pv.n+': controlla rosso/nero dei cavi.':'Collegamento corretto')}"><b>${A.LBL[k]}</b> ${tx}</span>`}).join('');
 return`<div class="cbadges">${b}<span class="cb ${pol.length?'warn':'ok'}"><b>Fase</b> ${pol.length?'controlla '+pol.map(q=>A.LBL[q.k]).join(', '):'OK'}</span></div>`}
function chkBox(){const c=C(),ck=c.check&&c.check.auto&&c.check.lay===A.D.dsp.layout?c.check:null;if(!ck)return'';
 const bad=ck.items.filter(x=>x.sev==='bad'),warn=ck.items.filter(x=>x.sev!=='bad');
 if(!bad.length&&!warn.length)return`<div class="chkauto"><h4 class="sub">Controllo dei collegamenti${ck.phase===2?' (anche sinistra e destra)':''}</h4>${chkBadges(ck)}</div>`;
 return`<div class="chkauto"><h4 class="sub">Controllo dei collegamenti</h4>${chkBadges(ck)}<ul class="chkl">${ck.items.map(x=>`<li class="${x.sev}"><i>${x.sev==='bad'?'✕':'!'}</i>${esc(chkText(x))}</li>`).join('')}</ul>
  ${bad.length?'<p class="note bad">Sistema i cavi e rimisura i punti 1 e 2: con un collegamento sbagliato la correzione verrebbe calcolata male.</p>':''}</div>`}
function skipCheck2(){const c=C();if(!chk0||!c.check)return;const r=CAL.checkConn(chk0.P,null,chans());c.check={...c.check,phase:2,ok:r.ok,items:r.items,pairs:[],skipped:true};A.save();msg='Secondo passo saltato: sinistra e destra non sono state controllate.'}
const nmK=k=>NAMES[k];
function chkText(x){const k=x.k,v=x.v;switch(x.code){
 case'silent':return`${nmK(k)}: non si sente. Controlla il cavo, che l'amplificatore sia acceso e che il canale sia collegato all'uscita giusta.`;
 case'weak':return`${nmK(k)}: si sente poco (${v} dB sopra il rumore della stanza). Alza il volume dell'amplificatore, poi ripeti.`;
 case'loud':return`${nmK(k)}: circa ${v} dB più forte delle altre casse. Controlla il volume di quel canale sull'amplificatore o sul processore.`;
 case'quiet':return`${nmK(k)}: circa ${v} dB più piano delle altre casse. Controlla il volume di quel canale sull'amplificatore o sul processore.`;
 case'fullrange-on-lfe':return'Sul canale del subwoofer suona una cassa normale, con gli alti: probabilmente centrale e subwoofer sono scambiati. Controlla i cavi (con CamillaDSP anche l\'ordine dei canali in Correzione).';
 case'sub-on-center':return'Sul canale centrale non ci sono alti: forse lì è collegato il subwoofer. Controlla i cavi del centrale e del sub.';
 case'swapped':return`${nmK(k)} e ${nmK(x.k2)} sono scambiati: il suono di sinistra esce a destra. Scambia i due cavi sull'amplificatore o sulla scheda.`;
 case'swapped-or-mirrored':return`${nmK(k)} e ${nmK(x.k2)} sembrano scambiati. Controlla che il punto 2 sia stato misurato a sinistra del punto 1 (guardando lo schermo) e rimisuralo: se il risultato non cambia, scambia i due cavi.`;
 case'mirrored':return'Tutte le coppie risultano al contrario: quasi sicuramente il punto 2 è stato misurato a destra invece che a sinistra. Rimisura il punto 2 dal lato della cassa sinistra.';
 case'unclear':return`${nmK(k)} e ${nmK(x.k2)}: non riesco a capire se sono al posto giusto: i punti 1 e 2 sono troppo vicini. Non è un errore, solo un controllo in meno.`;
 default:return x.code}}
// disegno visto dall'alto: schermo in alto, casse, poltrona e microfono (al posto o spostato a sinistra)
function chkArt(ph){const L=A.chList(),pos={0:[-100,40],1:[100,40],2:[0,32],3:[52,40],4:[-160,170],5:[160,170],6:[-80,240],7:[80,240]};
 const spk=L.map(k=>{const [x,y]=pos[k];return`<g><rect x="${x-18}" y="${y-14}" width="36" height="28" rx="5" class="cab"/><text x="${x}" y="${y+5}">${A.LBL[k]}</text></g>`}).join('');
 const mx=ph===1?-44:0;
 return`<svg viewBox="-200 -22 400 290" class="chkart" role="img" aria-label="Stanza vista dall'alto"><text x="0" y="-8" class="lab">${(window.RC_tr||(s=>s))('schermo')}</text><rect x="-130" y="0" width="260" height="8" rx="3" class="scr"/>${spk}
  <rect x="-30" y="120" width="60" height="54" rx="10" class="seat"/><text x="0" y="194" class="lab">il tuo posto</text>
  ${ph===1?`<circle cx="0" cy="138" r="9" class="ghost"/><path d="M-12 138H${mx+14}" class="arr"/><path d="M${mx+21} 131l-8 7 8 7" class="arr"/><text x="${mx/2-4}" y="122" class="lab b">40 cm</text>`:''}
  <circle cx="${mx}" cy="138" r="10" class="mic"/></svg>`}
window.__chkArt=chkArt;
/* ---------- posizione delle casse e consigli per la stanza ---------- */
function angles(){const ck=C().check;if(!ck||!ck.a0||!ck.a1||ck.lay!==A.D.dsp.layout)return null;const U=a=>Object.fromEntries(Object.entries(a).map(([k,v])=>[k,{arr:v[0],snr:v[1]}]));return CAL.speakerAngles(U(ck.a0),U(ck.a1),chans(),ck.shift||0.4)}
function placeText(x){const n=nmK(x.k),v=x.v;switch(x.code){
 case'front':return x.sev==='ok'?`${n}: circa ${v}° dal centro (consigliato 22–30°): bene.`:v<15?`${n}: circa ${v}° dal centro, troppo stretta: allargala verso 22–30°.`:`${n}: circa ${v}° dal centro, troppo larga: avvicinala verso 22–30°.`;
 case'asym':return`Sinistro e destro non sono simmetrici (${v}° di differenza): mettili alla stessa distanza dal centro dello schermo.`;
 case'lr-side':return'Il sinistro sembra a destra o il destro a sinistra: controlla i cavi o rifai il controllo spostando il microfono verso sinistra.';
 case'side':case'side71':return x.sev==='ok'?`${n}: di lato (circa ${v}° oppure ${180-v}°): bene.`:`${n}: troppo avanti o troppo dietro (circa ${v}° oppure ${180-v}° dal centro). Per il ${x.code==='side71'?'7.1':'5.1'} il consigliato è 90–110°.`;
 case'rear':return x.sev==='ok'?`${n}: dietro (circa ${180-v}°): bene.`:`${n}: troppo di lato. Nel 7.1 le posteriori vanno dietro, a 135–150°.`;
 case'near':return`${n}: circa ${v} m più vicina della cassa più lontana. I ritardi lo compensano, ma se puoi allontanala un po'.`;
 default:return x.code}}
function placeHtml(){const a=angles();if(!a)return`<p class="note">Misura i punti 1 e 2: da queste due misure RoomCurve calcola dove sono le casse.</p>`;
 const L=CAL.placementAdvice(a,A.D.dsp.layout);return`<ul class="chkl">${L.map(x=>`<li class="${x.sev}"><i>${x.sev==='ok'?'✓':'!'}</i>${esc(placeText(x))}</li>`).join('')}</ul><p class="note">Angoli calcolati da quanto si è spostato il microfono (40 cm): sono indicativi, ±5°. Davanti e dietro non si distinguono: un surround a 70° o a 110° dà lo stesso valore.</p>`}
const DIMN={l:'lunghezza',w:'larghezza',h:'altezza'};
function advText(x){const md=x.mode;switch(x.code){
 case'peak':return`Rimbombo a ${x.f} Hz (+${x.db} dB): ${md?`è l'onda stazionaria della ${DIMN[md.key]} della stanza (${md.L} m)${md.n>1?', armonica '+md.n:''}`:`probabile onda stazionaria tra due superfici distanti circa ${x.dist} m (o un multiplo)`}. La correzione lo abbassa; per accorciarlo nel tempo aiutano trappole per i bassi negli angoli e più subwoofer.`;
 case'dip':return`Buco a ${x.f} Hz (−${x.db} dB) che la correzione non può riempire: lì le onde si annullano e alzare il volume non serve${md?` (è legato alla ${DIMN[md.key]} della stanza)`:''}. Prova a spostare il subwoofer di 30–50 cm, verso un angolo o a un quarto della parete, oppure il posto d'ascolto di 20–40 cm, poi rimisura.`;
 case'seats':return`I bassi cambiano molto da un posto all'altro (${x.v} dB)${x.fixed?': i bassi attivi lo stanno già riducendo.':': attiva i bassi attivi o aggiungi un subwoofer, e misura più punti.'}`;
 case'boom':return`Il rimbombo dei bassi dura ${x.v} ms${x.after!=null?` (${x.after} ms con i bassi attivi)`:''}: sopra i 300 ms la stanza trattiene molto i bassi. Aiutano trappole per i bassi negli angoli, tende pesanti, tappeti e mobili imbottiti.`;
 case'lr-treble':return`Sinistro e destro hanno alti diversi (${x.v} dB, più alti sul ${x.louder===0?'sinistro':'destro'}): di solito una parete o un vetro vicino a una sola cassa, casse girate in modo diverso, oppure un tweeter che non funziona bene. Orientale tutte e due verso il posto principale e controlla il tweeter della più debole.`;
 case'seat':return`Con la stanza lunga ${x.L} m evita di sederti esattamente a metà: intorno al 38% della lunghezza dalla parete dello schermo (circa ${x.v} m) i bassi di solito sono più regolari.`;
 case'peaks':{const T=window.RC_tr||(z=>z);return`Rimbombi rilevati: ${x.list.map(q=>`${q.f} Hz (+${q.db} dB, ${q.mode?T(DIMN[q.mode.key])+' '+q.mode.L+' m':'≈ '+q.dist+' m'})`).join(' · ')}. Sono onde stazionarie tra due superfici distanti quanto indicato (o un multiplo). La correzione li abbassa; per accorciarli nel tempo aiutano trappole per i bassi negli angoli e più subwoofer.`}
 case'dips':{const T=window.RC_tr||(z=>z);return`Buchi che la correzione non può riempire: ${x.list.map(q=>`${q.f} Hz (−${q.db} dB${q.mode?', '+T(DIMN[q.mode.key]):''})`).join(' · ')}. Lì le onde si annullano e alzare il volume non serve. Prova a spostare il subwoofer di 30–50 cm, verso un angolo o a un quarto della parete, oppure il posto d'ascolto di 20–40 cm, poi rimisura.`}
 case'fine':return'Nelle misure non ci sono problemi importanti della stanza.';
 default:return x.code}}
function groupAdv(adv){const out=[];for(const [code,grp] of [['peak','peaks'],['dip','dips']]){const L=adv.filter(x=>x.code===code);if(L.length<2)continue;const i=adv.indexOf(L[0]);L.sort((p,q)=>p.f-q.f);adv=adv.filter(x=>x.code!==code);adv.splice(Math.min(i,adv.length),0,{code:grp,sev:L.some(x=>x.sev==='warn')?'warn':L[0].sev,list:L})}return adv}
function roomPanel(){if(!R)return'';const c=C(),d=c.room||{};let adv=groupAdv(CAL.roomAdvice(R,d.l||d.w||d.h?d:null));
 if(d.l>2)adv.push({sev:'info',code:'seat',L:d.l,v:Math.round(d.l*0.38*10)/10});
 const inp=(k,l)=>`<label class="dim">${l} <input type="number" min="1" max="30" step="0.1" value="${d[k]||''}" data-v="room${k}" placeholder="m"></label>`;
 return`<div class="panel roomp"><h3>Consigli per la stanza</h3><div class="ovg2"><div>
  <ul class="chkl">${adv.map(x=>`<li class="${x.sev==='info'?'warn':x.sev}"><i>${x.sev==='ok'?'✓':x.sev==='warn'?'!':'i'}</i>${esc(advText(x))}</li>`).join('')}</ul>
  <div class="row" style="align-items:center;margin:4px 0 0">${inp('l','Lunghezza')}${inp('w','Larghezza')}${inp('h','Altezza')}</div>
  <p class="note">Facoltativo: con le misure della stanza in metri RoomCurve riconosce quale parete crea ogni rimbombo.</p></div>
  <div><h4 class="sub">Posizione delle casse</h4>${placeHtml()}</div></div></div>`}

function vChk(){const c=C(),ck=c.check&&c.check.lay===A.D.dsp.layout?c.check:null,ph=ck&&ck.phase===1&&chk0?1:0;
 const items=ck?ck.items:[],pairs=ck?ck.pairs||[]:[];
 const play=chans().filter(k=>!items.some(x=>x.k===k&&x.code==='silent'));
 const okL=ck&&ck.phase===2?[...(play.length?[`<li class="ok"><i>✓</i>Suonano: ${play.map(k=>A.LBL[k]).join(' ')}</li>`]:[]),...pairs.filter(p=>p.res==='ok').map(p=>`<li class="ok"><i>✓</i>${esc(nmK(p.l))} e ${esc(nmK(p.r))} al posto giusto</li>`)]:[];
 return`<div class="ovg2"><div class="panel"><h3>Controllo dei collegamenti</h3>
  <p class="note" style="margin-top:0">Prima delle misure RoomCurve controlla i cavi: suona ogni cassa per un secondo e ascolta con il microfono. Due misure brevi, circa ${Math.round(chans().length*(CHK_T+CHK_GAP)*2)} secondi in tutto.</p>
  <div class="chkart-w">${chkArt(ph)}</div>
  <ol class="howto"><li${ph===0?' class="cur"':''}><b>Microfono al tuo posto</b>, all'altezza delle orecchie, poi premi 1.</li><li${ph===1?' class="cur"':''}><b>Sposta il microfono di 40 cm verso sinistra</b>, cioè verso la cassa sinistra guardando lo schermo, poi premi 2.</li></ol>
  <div class="miclive"><span>Microfono</span><div class="mbar"><i data-mm="0"></i></div><b data-ms="0">—</b></div>
  <div class="prog"><i id="cProg" style="width:${progress*100}%"></i></div><p class="note" id="cMsg">${esc(msg)}</p>
  <div class="row">${busy?'<button class="warn" data-c="cancel">Annulla</button>':`<button class="${ph===0?'big':''}" data-c="chk" data-v="0">1 · Misura al tuo posto</button><button class="${ph===1?'big':''}" data-c="chk" data-v="1"${chk0?'':' disabled'}>2 · Misura 40 cm a sinistra</button>${ph===1?'<button class="sm" data-c="chkskip">Salta il passo 2</button>':''}`}</div></div>
 <div class="panel"><h3>Risultato del controllo</h3>${ck?`<ul class="chkl">${items.map(x=>`<li class="${x.sev}"><i>${x.sev==='bad'?'✕':'!'}</i>${esc(chkText(x))}</li>`).join('')}${okL.join('')}</ul>
  ${ck.phase===1?'<p class="note">Manca la misura 2: sinistra e destra non sono ancora controllate.</p>':ck.skipped?'<p class="note">Sinistra e destra non sono state controllate (passo 2 saltato).</p>':''}
  ${ck.phase===2&&ck.ok?'<p class="note good">Puoi passare alle misure.</p>':ck.phase===2?'<p class="note bad">Sistema i problemi segnati con ✕ e ripeti il controllo: con un cavo sbagliato la calibrazione verrebbe sbagliata.</p>':''}`:'<p class="empty">Qui comparirà il risultato.</p>'}
  ${ck&&ck.phase===2&&!ck.skipped?`<h4 class="sub">Posizione delle casse</h4>${placeHtml()}`:''}
  <p class="note">Il controllo trova: casse che non suonano o suonano poco, volumi molto diversi tra le casse, centrale e sub scambiati, sinistra e destra scambiati (con la misura 2). La polarità (+ e − dei cavi) non si può controllare in modo affidabile con un microfono in stanza: per il sub la calcola la calibrazione.</p></div></div>`}

/* ---------- calcolo dei filtri ---------- */
function weightsFor(k){return M.positions.map((p,i)=>p&&p.ch[k]?(i===0?C().firstWeight:1):0)}
// incrocio di un canale: numero in Hz oppure 'large' (nessun taglio); senza gestione bassi = 'large'
function xoFor(k){const c=C();if(!c.bm.on||k===3||A.D.dsp.layout==='2.0')return'large';const v=(c.bmx||{})[groupOf(k)];return v==null?c.bm.xover:v}
function subTop(){const c=C(),xs=chans().filter(k=>k!==3).map(xoFor).filter(v=>typeof v==='number');return (xs.length?Math.max(...xs):(c.bm.on?c.bm.xover:90))*1.8}
function rangeFor(g,k,pr){const c=C(),o=c.groups[g],isSub=k===3,x=xoFor(k);
 if(o.lo!=null||o.hi!=null)return{fmin:o.lo??(isSub?15:20),fmax:o.hi??(isSub?subTop():20000),fixed:true};
 return{fmin:isSub?15:(x==='large'?20:x*0.7),fmax:isSub?subTop():20000,fixed:false}}
// curva automatica: bassi come «Musica», alti che seguono la discesa naturale delle casse misurate (media dei punti, 1/3 d'ottava),
// così la correzione non combatte il carattere delle casse (come le curve automatiche dei processori). Mai sopra lo 0 e mai a salire.
function autoTarget(ks){const rows=[];for(const p of (M&&M.positions)||[])if(p)for(const k of ks)if(k!==3&&p.ch[k])rows.push(p.ch[k].mag);
 const mus=f=>CAL.target('music',null,f);if(!rows.length)return CAL.targetPts('auto');
 const avg=GRID.map((_,i)=>10*Math.log10(rows.reduce((t,m)=>t+Math.pow(10,m[i]/10),0)/rows.length)),sm=CAL.smooth(avg,3),ref=CAL.bandMean(sm,500,2000);
 const pts=[[20,3],[60,3],[120,1.8],[250,0.5],[500,0],[1000,0]];let prev=0;
 for(const f of [2000,4000,8000,12000,16000,20000]){let v=CAL.bandMean(sm,f/1.25,Math.min(20000,f*1.25))-ref;v=Math.max(mus(f)-4,Math.min(v,mus(f)+1,0,prev));prev=v;pts.push([f,Math.round(v*10)/10])}
 return pts.map(([f,db])=>({f,db}))}
// risposta con finestra che si accorcia salendo in frequenza (FDW): sotto i 200 Hz tutta la stanza, in alto solo il suono diretto
// della cassa e le prime riflessioni. Si calcola dalla risposta all'impulso salvata e si tiene in memoria per ogni misura.
const FDWC=new WeakMap();
function fdwMag(e,fs){if(!e||!e.ir||C().fdw===false)return e.mag;let r=FDWC.get(e);if(r)return r;try{const d=CAL.fdwDelta(CAL.irDec(e.ir),fs);r=e.mag.map((v,i)=>v+d[i])}catch(x){r=e.mag}FDWC.set(e,r);return r}
function compute(only){
 if(!M||!measured().length)return null;const c=C(),fs=M.fs;
 const chs=chans().filter(k=>M.positions.some(p=>p&&p.ch[k]));
 for(const [g,o] of Object.entries(c.groups||{}))if(o&&o.base==='auto'){const ks=g==='fr'&&c.same?chs.filter(k=>k!==3):chs.filter(k=>cgOf(k)===g);o.pts=g==='sub'?CAL.targetPts('auto').slice(0,6).concat([{f:20000,db:0}]):autoTarget(ks)}
 const out=R&&only?R:{ch:{},fs,date:Date.now()};
 const avg={},sm={};for(const k of chs){const L=[],W=[];let MI=-1;M.positions.forEach((p,i)=>{if(p&&p.ch[k]){if(i===0)MI=L.length;L.push(k===3?p.ch[k].mag:fdwMag(p.ch[k],fs));W.push(i===0?c.firstWeight:1)}});
  avg[k]=CAL.averageW(L,W,MI);sm[k]=CAL.smooth(avg[k],3)}
 const tg=k=>c.groups[c.same&&k!==3?'fr':cgOf(k)];
 const lvl=k=>{const t=GRID.map(f=>CAL.target(null,tg(k).pts,f)),d=sm[k].map((v,i)=>v-t[i]);return k===3?CAL.bandMean(d,35,80):CAL.bandMean(d,500,2000)};
 const mains=chs.filter(k=>k!==3),ref=mains.reduce((t,k)=>t+lvl(k),0)/Math.max(1,mains.length);
 const p0=M.positions.find(p=>p),arr={};for(const k of chs)arr[k]=p0.ch[k]?p0.ch[k].arr:null;
 const amax=Math.max(...chs.filter(k=>k!==3&&arr[k]!=null).map(k=>arr[k]));
 const delay={};for(const k of chs)delay[k]=arr[k]!=null?Math.max(0,(amax-arr[k])*1000):0;
 // più subwoofer e bassi attivi (come Dirac ART): l'uscita del sub esce anche dai sub in più e, se scelto, da altre casse,
 // con livello, ritardo e polarità calcolati su tutti i punti: bassi uguali tra i posti, senza buchi, rimbombo più corto
 let art=null;const subPos=p=>p&&p.ch[3];
 if(chs.includes(3)&&A.D.dsp.layout!=='2.0'){
  const xs=extraSubs().filter(k=>M.positions.some(p=>p&&p.ch[k]));
  const ms=c.art&&c.art.on?(c.art.set==='all'?chs.filter(k=>k!==3):[0,1].filter(k=>chs.includes(k))):[];
  const items=[...xs.map(k=>({k,hp:0,gmax:6})),...ms.map(k=>({k,hp:+c.art.hp||40,gmax:0}))],ks=items.map(x=>x.k);
  const PI=M.positions.map((p,i)=>subPos(p)&&ks.every(k=>p.ch[k])?i:-1).filter(i=>i>=0);
  const P=PI.map(i=>{const p=M.positions[i];return{w:i===0?c.firstWeight:1,sub:p.ch[3],it:Object.fromEntries(ks.map(k=>[k,p.ch[k]]))}});
  if(P.length&&items.length){art=CAL.bassSupport(P,{fs,xover:c.bm.on?c.bm.xover:90,items});art.subs=xs;
   if(art.sup.length){const L=[],W=[];art.comb={};
    // la parte complessa delle misure (re/im) non ha la taratura del microfono che c'è nel modulo (mag): la somma va riportata
    // sulla stessa scala del sub, altrimenti il livello del sub risultava sbagliato di molti dB (es. −19 dB con i bassi attivi)
    const scl=(h,ref)=>{const d=[];GRID.forEach((f,j)=>{if(f>=25&&f<=200)d.push(ref.mag[j]-10*Math.log10(ref.re[j]*ref.re[j]+ref.im[j]*ref.im[j]+1e-24))});d.sort((x,y)=>x-y);const o=d.length?d[d.length>>1]:0;return{...h,mag:h.mag.map(v=>v+o)}};
    M.positions.forEach((p,i)=>{if(!subPos(p)||!ks.every(k=>p.ch[k]))return;const h=scl(CAL.withSupport(p.ch[3],art.sup.map(s=>({...s,h:p.ch[s.ch]})),fs,art.own),p.ch[3]);art.comb[i]=h;L.push(h.mag);W.push(i===0?c.firstWeight:1)});
    // bassi MIMO: i filtri delle casse di supporto diventano FIR calcolati su tutti i punti (si tengono solo se migliorano)
    if(c.art.mimo!==false){const xoA=c.bm.on?c.bm.xover:90,key=JSON.stringify([art.sup,art.own,xoA,PI,M.date||0,measured().length]);
     if(key!==mimoKey){mimoKey=key;try{mimoRes=CAL.mimoRefine(P,art,{fs,xover:xoA})}catch(e){mimoRes=null}}
     if(mimoRes&&mimoRes.better){art.mimo=mimoRes;L.length=0;W.length=0;PI.forEach((i,j)=>{const h=scl(mimoRes.comb[j],M.positions[i].ch[3]);art.comb[i]=h;L.push(h.mag);W.push(i===0?c.firstWeight:1)})}}
    avg[3]=GRID.map((_,i)=>{let s=0,w=0;L.forEach((m,j)=>{s+=W[j]*Math.pow(10,m[i]/10);w+=W[j]});return 10*Math.log10(s/w)});sm[3]=CAL.smooth(avg[3],3)}}}
 // allineamento del sub (o di tutti i sub insieme) con le casse frontali, su tutti i punti
 let sub=null;
 if(chs.includes(3)&&p0.ch[3]&&p0.ch[0]){const x0=xoFor(0),L=[];
  M.positions.forEach((p,i)=>{if(!p||!p.ch[3])return;const sr=art&&art.comb&&art.comb[i]||p.ch[3];for(const k of [0,1,2])if(p.ch[k]&&chs.includes(k))L.push({main:{re:p.ch[k].re,im:p.ch[k].im},sub:{re:sr.re,im:sr.im},w:i===0?c.firstWeight:1,shiftMs:(delay[k]||0)-(delay[0]||0)})});
  sub=CAL.alignSubMulti(L,{fs,xover:typeof x0==='number'?x0:90,bm:typeof x0==='number'});
  // ritocco a mano attorno all'incrocio (come Bass Control di Dirac): ritardo in più o in meno e polarità
  if(+c.subNudge||c.subFlip){sub={...sub,auto:{delayMs:sub.delayMs,invert:sub.invert},delayMs:sub.delayMs+(+c.subNudge||0),invert:c.subFlip?!sub.invert:sub.invert}}
  delay[3]=(delay[0]||0)+sub.delayMs;const mn=Math.min(...chs.map(k=>delay[k]));if(mn<0)for(const k of chs)delay[k]-=mn}
 for(const k of chs){
  if(only&&!only.includes(k)&&out.ch[k])continue;
  const g=c.same&&k!==3?'fr':cgOf(k),isSub=k===3,rg=rangeFor(cgOf(k),k);
  const trim=clamp((isSub?ref+(+c.subOffset||0):ref)-lvl(k),-15,15);
  const it=INTENS[c.intensity]||INTENS.normal;
  const opts={target:null,custom:tg(k).pts,fmin:rg.fmin,fmax:rg.fmax,fixedRange:rg.fixed,maxBoost:(+c.maxBoost||0)+it.boost,maxCut:(+c.maxCut||12)+it.cut,maxFilters:12,isSub,subMax:subTop(),fs,taps:8192};
  if(it.k<1&&!isSub)avg[k]=softer(avg[k],tg(k).pts,it.k);
  let res;
  if(c.mode==='peq')res=CAL.autoPEQ(avg[k],opts);
  else if(c.mode==='fir')res=CAL.designFIR(avg[k],opts);
  else if(isSub&&art&&art.sup.length){const f=CAL.designFIR(avg[k],opts);res={...f,fir:CAL.delayFir(f.fir,c.pre,16384)}}
  else{const irs=M.positions.map(p=>p&&p.ch[k]&&p.ch[k].ir?CAL.irDec(p.ch[k].ir):null);
   res=irs.some(Boolean)?CAL.designMixed(avg[k],irs,weightsFor(k),{...opts,taps:16384,pre:c.pre,fMix:isSub?Math.min(c.fMix,150):c.fMix}):(()=>{const f=CAL.designFIR(avg[k],opts);return{...f,fir:CAL.delayFir(f.fir,c.pre,16384)}})()}
  const L=M.positions.filter(p=>p&&p.ch[k]).map(p=>p.ch[k].mag);
  out.ch[k]={trim:Math.round(trim*10)/10,delay:Math.round(delay[k]*100)/100,dist:arr[k]!=null&&k!==3?Math.round((arr[k]-amax)*343*100):null,
   peq:res.filters||[],fir:res.fir||null,meas:CAL.smooth(avg[k],12),spread:L.length>1?CAL.spread(L):null,target:res.target,pred:res.predicted,range:res.range,
   snr:Math.min(...M.positions.filter(p=>p&&p.ch[k]).map(p=>p.ch[k].snr)),inv:isSub&&sub?sub.invert:false,g,src:{avg:avg[k],opts},
   corr:res.predicted&&res.smoothed?res.predicted.map((v,i)=>v-res.smoothed[i]):null}}
 // incrocio consigliato: dove la cassa (media dei punti) scende di 6 dB sotto i medi, con un margine di un terzo d'ottava
 out.xoRec={};for(const k of chs){if(k===3)continue;const v=sm[k],ref=CAL.bandMean(v,300,2000);let f6=null;
  for(let i=GRID.findIndex(f=>f>=250);i>0;i--){const f=GRID[i];if(f<25)break;if(CAL.bandMean(v,f/1.26,f)<ref-6&&CAL.bandMean(v,f/2,f/1.26)<ref-6){f6=f;break}}
  const want=f6?Math.max(60,f6*1.12):60,rec=[60,70,80,90,100,110,120,150].find(x=>x>=want)||150,gk=groupOf(k);
  out.xoRec[gk]=Math.max(out.xoRec[gk]||0,rec)}
 // ricerca dell'incrocio (come i programmi di ottimizzazione): per ogni gruppo prova tutte le frequenze dal limite della cassa in su
 // e tiene quella con i bassi più uguali tra i posti e più lisci, sommando cassa (passa-alto) e sub (passa-basso) con i ritardi veri
 out.xoWhy={};
 if(chs.includes(3)&&A.D.dsp.layout!=='2.0'){const CANDS=[60,70,80,90,100,110,120,150];
  for(const gk of Object.keys(out.xoRec)){const ks2=chs.filter(k=>k!==3&&groupOf(k)===gk);if(!ks2.length)continue;
   const lim=out.xoRec[gk],L=[];M.positions.forEach((p,i)=>{if(!p||!p.ch[3])return;const sr=art&&art.comb&&art.comb[i]||p.ch[3];for(const k of ks2)if(p.ch[k])L.push({main:p.ch[k],sub:sr,w:i===0?c.firstWeight:1,mainMs:delay[k]||0,subMs:delay[3]||0})});
   if(!L.length)continue;let best=null;
   for(const x of CANDS.filter(x=>x>=lim)){const r=CAL.xoScore(L,x,fs,sub?sub.invert:false);if(!best||r.s<best.r.s-0.15)best={x,r}}
   if(best){out.xoRec[gk]=best.x;out.xoWhy[gk]=best.r}}}
 // polarità: una cassa con il segno opposto alle altre in quasi tutti i punti
 try{out.pol=CAL.polarityCheck(M.positions,chs,fs)}catch(e){out.pol=[]}
 // controllo delle casse: alti molto diversi dalle altre (tweeter guasto, cavo, EQ del processore)
 out.warn=[];const mm=chs.filter(k=>k!==3);if(mm.length>=3){const d={};for(const k of mm)d[k]=CAL.bandMean(sm[k],3000,12000)-CAL.bandMean(sm[k],300,2000);
  const v=mm.map(k=>d[k]).sort((a,b)=>a-b),med=v[Math.floor(v.length/2)];
  for(const k of mm){const x=d[k]-med;if(x<-6)out.warn.push(`${A.LBL[k]}: sopra i 3 kHz è circa ${Math.round(-x)} dB più bassa delle altre casse. Controlla tweeter, cavi e impostazioni del processore: la correzione può alzarla al massimo di ${c.maxBoost} dB.`);
   else if(x>6)out.warn.push(`${A.LBL[k]}: sopra i 3 kHz è circa ${Math.round(x)} dB più alta delle altre casse. Controlla le impostazioni del processore o dell'amplificatore.`)}}
 for(const q of out.pol||[])out.warn.push(`${A.LBL[q.k]}: sembra collegata al contrario (+ e − invertiti) in ${q.opp} punti su ${q.n}. Controlla i cavi della cassa o dell'amplificatore; se è voluto, puoi invertirla in DSP.`);
 out.sub=sub;out.art=art;out.mode=c.mode;return out}
function scheduleCalc(chs){clearTimeout(recalcT);recalcT=setTimeout(async()=>{msg='Ricalcolo…';paintFil();await sleep(20);R=compute(chs&&R?chs:null);msg='';render()},120)}

/* ---------- misure importate da REW ---------- */
function resample(x,fi,fo){if(fi===fo)return x;const n=Math.floor(x.length*fo/fi),y=new Float32Array(n),r=fi/fo;for(let i=0;i<n;i++){const t=i*r,j=Math.floor(t),f=t-j;y[i]=(x[j]||0)*(1-f)+(x[j+1]||0)*f}return y}
async function importIrs(items,opt){const c=C(),fs=items[0].fs;const cal=opt.cal?c.mics[0].pts:null;
 M={v:2,fs,layout:A.D.dsp.layout,arr:arrKey(),positions:[],src:'REW'};
 const byPt={};for(const it of items)(byPt[it.pt]=byPt[it.pt]||[]).push({...it,ir:resample(it.ir,it.fs,fs),t0:it.t0||0});
 for(const [pt,list] of Object.entries(byPt)){const pos={ch:{},mic:0,date:new Date().toISOString(),src:'REW'};
  const on=list.map(it=>({it,o:CAL.onset(it.ir,fs)}));
  for(const {it,o} of on){const st=Math.max(0,o.onset-Math.round(fs*0.002));const res=CAL.response(it.ir,fs,st);
   let n=0,cnt=0;for(let j=Math.min(it.ir.length-1,o.peak+Math.round(fs*0.6));j<Math.min(it.ir.length,o.peak+Math.round(fs*0.9));j++){n+=it.ir[j]*it.ir[j];cnt++}
   const snr=cnt?Math.round(20*Math.log10(o.amp/Math.sqrt(n/cnt+1e-30))):40;
   const mag=res.mag.map((v,i)=>v-(cal?CAL.interpLog(cal,GRID[i]):0)),sc=1e3;
   const a=Math.max(0,o.onset-Math.round(fs*0.02)),seg=it.ir.slice(a,a+Math.round(fs*IR_MS/1000));
   // senza riferimento di tempo i ritardi non si possono misurare: tutti i canali arrivano insieme (usa le distanze nella pagina DSP)
   pos.ch[it.ch]={mag:r3(mag),re:r3(res.re.map(v=>v*sc)),im:r3(res.im.map(v=>v*sc)),arr:opt.timing?it.t0+o.onset/fs:0.01,snr:Math.min(99,Math.max(0,snr)),ir:CAL.irEnc(Float32Array.from(seg))}}
  M.positions[+pt]=pos}
 M.date=new Date().toISOString();await saveM();R=null;
 msg=`${items.length} misure importate da REW${opt.timing?'':': senza riferimento di tempo i ritardi restano a 0, impostali con le distanze nella pagina DSP'}.`;A.toast('Misure importate da REW')}

/* ---------- esportazione in uno slot (preset del DSP) ---------- */
/* ---------- backup automatico: prima di sovrascrivere uno slot ne tiene una copia (ultime 10) ---------- */
async function backupPreset(p,slot){const D=A.D,id='bk'+A.uid(),cp=JSON.parse(JSON.stringify(p));cp.id=id;
 if(p.useFir){const f=await A.loadFir(p.id);await A.saveFir(id,f)}
 D.backups.unshift({id,date:new Date().toISOString(),slot,name:p.name,score:p.calib&&p.calib.summary?p.calib.summary.scoreAfter:null,preset:cp});
 for(const b of D.backups.splice(10))await A.X.saveBlob('fir-'+b.id+'.json','')}
async function restoreBackup(i){const D=A.D,c=C(),b=D.backups[i];if(!b)return;const n=b.slot||0,cur=c.slots[n]&&D.dsp.presets.find(p=>p.id===c.slots[n].id);
 if(cur)await backupPreset(cur,n);const p=DSP.normPreset(JSON.parse(JSON.stringify(b.preset)));p.id=A.uid();
 if(p.useFir){await A.saveFir(p.id,await A.loadFir(b.id))}
 if(cur)Object.assign(cur,p,{id:cur.id});else D.dsp.presets.push(p);const id=cur?cur.id:p.id;if(cur&&p.useFir)await A.saveFir(cur.id,await A.loadFir(b.id));
 c.slots[n]={id,name:p.name,date:(p.calib&&p.calib.date)||b.date};D.dsp.cur=id;A.save();await A.applyDSP();A.toast('Ripristinata la versione del '+new Date(b.date).toLocaleString()+' nello slot '+(n+1));render()}
async function exportSlot(n){
 R=R||compute();if(!R){A.toast('Fai prima almeno una misura');return}
 const D=A.D,c=C(),old=c.slots[n]&&D.dsp.presets.find(p=>p.id===c.slots[n].id);
 if(old&&old.calib)await backupPreset(old,n);
 const base=old||A.curPreset(),p=DSP.normPreset(JSON.parse(JSON.stringify(base)));if(!old)p.id=A.uid();
 const tn=(CAL.TARGETS[c.groups.fr.base]||{name:'Curva personalizzata'}).name.split(' (')[0];
 p.name=`Slot ${n+1} · ${tn}${c.mode==='mix'?' · fase mista':c.mode==='fir'?' · FIR':' · EQ'}`;
 const fir=[];for(let k=0;k<8;k++){const r=R.ch[k];const ch=p.ch[k];if(!r){fir.push(null);continue}
  ch.gain=r.trim;ch.delay=r.delay;ch.dist=null;ch.inv=!!r.inv;ch.peq=c.mode==='peq'?r.peq.map(f=>({...f})):[];ch.geq=null;fir.push(c.mode==='peq'?null:r.fir)}
 p.bassSup=R.art&&R.art.sup?R.art.sup.filter(x=>x.ch<8).map(x=>({...x})):[];
 const cs=C().subs||{n:1};p.subs=R.art&&R.art.subs&&R.art.subs.length?{n:R.art.subs.length+1,list:R.art.subs.map(k=>{const x=(R.art.sup||[]).find(s=>s.ch===k)||{gainDb:0,delayMs:R.art.own||0,inv:false};return{out:+cs.out[k-8],gainDb:x.gainDb,delayMs:x.delayMs,inv:x.inv}})}:{n:1,list:[]};
 p.subOwn=R.art&&R.art.sup&&R.art.sup.length?R.art.own||0:0;
 p.useFir=c.mode!=='peq'||!!(R.art&&R.art.mimo);if(R.art&&R.art.mimo){for(const x of R.art.sup)fir[16+x.ch]=R.art.mimo.fir[x.ch]||null;p.bassMimo=true}else p.bassMimo=false;p.noSub=A.chList().includes(3)&&(c.excl||[]).includes(3);p.bm={...p.bm,on:!!c.bm.on&&!p.noSub,xover:c.bm.xover,lfeTrim:+c.subOffset||0,subGain:(+c.bassTrim||0)-(+c.subOffset||0)};for(let k=0;k<8;k++)p.ch[k].xo=k===3?null:((c.bmx||{})[groupOf(k)]??null);
 p.artch=null;delete p.lvlTrim;   // nuova calibrazione: il vecchio pareggio di livello non vale più
 if(c.art.mode==='perch'){A.toast('Calcolo dei bassi per canale… (qualche secondo)');await new Promise(r=>setTimeout(r,60));
  let a;try{a=artPerCh(p,fir)}catch(e){a={err:'Calcolo dei bassi per canale non riuscito: '+e.message}}
  if(a.art){p.artch=a.art;p.bassSup=[];p.subOwn=0;p.bassMimo=false;for(const x of [16,17,18,19,20,21,22,23,24,25,26,27,28])fir[x]=null;p.useFir=c.mode!=='peq'}
  c.artMsg=a.err||null;c.artStats=a.art?a.art.stats:a.stats||null}
 p.calib={date:new Date().toISOString(),target:c.groups.fr.base,mode:c.mode,positions:measured().length,arr:c.arr,latencyMs:c.mode==='mix'?Math.round(c.pre/R.fs*1000):0,summary:CAL.summary(R)};
 // copia dei valori calcolati: dalla pagina DSP si possono ripristinare dopo le prove a mano
 {const L=[];for(const k of [0,1,2]){const r=R.ch[k];if(r&&r.corr)GRID.forEach((f,i)=>{if(f>=200&&f<=4000)L.push(r.corr[i])})}p.calib.eqLevel=L.length?Math.round(L.reduce((a,b)=>a+b,0)/L.length*10)/10:0}
 p.calibOrig=JSON.parse(JSON.stringify({ch:p.ch,bm:p.bm,subs:p.subs||null,bassSup:p.bassSup||null,noSub:!!p.noSub,useFir:!!p.useFir}));
 if(!old)D.dsp.presets.push(p);else Object.assign(old,p);
 c.slots[n]={id:p.id,name:p.name,date:p.calib.date};D.dsp.cur=p.id;
 if(p.useFir)await A.saveFir(p.id,fir);else await A.saveFir(p.id,null);
 {const sm=p.calib.summary;if(sm){D.history.push({date:p.calib.date,kind:'cal',score:sm.scoreAfter,before:sm.scoreBefore,name:p.name});if(D.history.length>60)D.history.splice(0,D.history.length-60)}}
 if(!A.D.starAsked){A.D.starAsked=true;setTimeout(()=>A.toast('Se RoomCurve ti è utile, una ⭐ su GitHub aiuta altre persone a trovarlo (Aiuto › Lascia una stella). Grazie!'),6000)}
 A.save();await A.applyDSP();A.ev('info','Calibrazione esportata nello slot '+(n+1));A.toast((c.mics[0]&&c.mics[0].pts)?'Salvato nello slot '+(n+1)+' e attivato':'Salvato nello slot '+(n+1)+' · senza il file del microfono la correzione non compensa il microfono');render()}
// intensità della correzione: sotto i 300 Hz (modi della stanza) sempre piena; sopra i 500 Hz «Delicata» corregge metà dello scarto
// (rispetta di più il carattere delle casse), «Decisa» concede 1 dB in più di aumento e 3 dB in più di taglio
window.__calSofter=(m,p,k)=>softer(m,p,k);
const INTENS={soft:{k:0.5,boost:0,cut:0},normal:{k:1,boost:0,cut:0},strong:{k:1,boost:1,cut:3}};
function softer(mag,pts,k){const t=GRID.map(f=>CAL.target(null,pts,f)),off=CAL.bandMean(mag.map((v,i)=>v-t[i]),500,2000);
 return mag.map((v,i)=>{const f=GRID[i],w=f<=300?1:f>=500?k:1-(1-k)*Math.log2(f/300)/Math.log2(500/300);return t[i]+off+w*(v-t[i]-off)})}
// bassi per canale: scelta, sub indipendenti per lato e risultato dell'ultimo calcolo
function artChBox(){const c=C(),xs=extraSubs(),subs=[3,...xs],NM=k=>k===3?'Sub 1':'Sub '+(k-6);
 const st=c.artStats?Object.entries(c.artStats).map(([j,x])=>`<li>${esc(NAMES[j])}: ${x.used?`differenza tra i posti ${x.before.sdSeats.toFixed(1)} → ${x.after.sdSeats.toFixed(1)} dB, rimbombo ${Math.round(x.before.edt)} → ${Math.round(x.after.edt)} ms`:'nessun miglioramento, resta come prima'}</li>`).join(''):'';
 return`<div class="artch"><label class="lbl">Come escono i bassi</label><select data-v="artmode"><option value="sum"${c.art.mode!=='perch'?' selected':''}>Somma di tutti i canali al sub (classico)</option><option value="perch"${c.art.mode==='perch'?' selected':''}>Per canale (sperimentale)</option></select>
 ${c.art.mode==='perch'?`<p class="note">Ogni canale porta i suoi bassi a tutti i sub${c.art.on?' e alle casse scelte qui sotto':''}, ognuno con un filtro calcolato sulle misure di tutti i punti: stessi bassi in ogni posto e rimbombo più corto, canale per canale. Si calcola quando salvi nello slot (qualche secondo). Aggiunge circa 45 ms di ritardo a tutto l'audio (se serve, sposta l'audio nel lettore video). Funziona con il motore di RoomCurve e con CamillaDSP. I risultati dipendono molto dalla stanza e da quanti posti misuri, meglio se distanti: confronta sempre con Prima/Dopo.</p>
 ${subs.length>1?`<label class="chk"><input type="checkbox" data-v="artst"${c.art.stereo?' checked':''}> Sub indipendenti: i canali di sinistra usano solo i sub a sinistra, quelli di destra solo i sub a destra</label>${c.art.stereo?`<div class="xog">${subs.map(k=>`<span>${NM(k)}</span><select data-side="${k}">${[['C','Al centro (tutti i canali)'],['L','A sinistra'],['R','A destra']].map(([v,n])=>`<option value="${v}"${((c.art.sides||{})[k]||'C')===v?' selected':''}>${n}</option>`).join('')}</select>`).join('')}</div><p class="note">Centrale e LFE vanno sempre a tutti i sub.</p>`:''}`:''}
 ${c.artMsg?`<p class="note bad">${esc(c.artMsg)}</p>`:''}${st?`<p class="note">Ultimo calcolo:</p><ul class="note">${st}</ul>`:''}`:''}</div>`}
/* bassi per canale: calcolati sul preset appena esportato (livelli, ritardi, EQ e FIR veri di ogni cassa) */
function artPerCh(p,fir){
 const c=C(),fs=R.fs,chs=A.chList().filter(k=>M.positions.some(q=>q&&q.ch[k]));if(!chs.includes(3)||!p.bm.on)return{err:'Servono il sub e la gestione dei bassi accesa.'};
 const xs=extraSubs().filter(k=>M.positions.some(q=>q&&q.ch[k])),subs=[3,...xs],isSub=s=>s===3||s>=8;
 const mainsOut=c.art.on?(c.art.set==='all'?chs.filter(k=>k!==3):[0,1].filter(k=>chs.includes(k))):[];
 const sources=[...chs.filter(k=>k!==3&&p.ch[k].xo!=='large'),3];
 const outs=[...new Set([...subs,...mainsOut,...sources.filter(k=>k!==3)])];
 const P=M.positions.map((q,i)=>q&&outs.every(k=>q.ch[k])&&sources.every(k=>q.ch[k])?{w:i===0?c.firstWeight:1,ch:q.ch}:null).filter(Boolean);
 if(P.length<3)return{err:'Servono almeno 3 punti misurati con tutte le casse e i sub.'};
 const cache=new Map(),ex=(f,ms)=>[Math.cos(-2*Math.PI*f*ms/1000),Math.sin(-2*Math.PI*f*ms/1000)],mul=(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]];
 const chain=(k,f)=>{const key=k+'_'+f;let v=cache.get(key);if(v)return v;const ch=p.ch[k];v=[Math.pow(10,(+ch.gain||0)/20)*(ch.inv?-1:1),0];v=mul(v,ex(f,+ch.delay||0));
  for(const q of DSP.allPeq(ch))if(q.on!==false)v=mul(v,DSP.biquadH(DSP.biquadCoefs(q.type,q.f,q.q,q.g||0,fs),f,fs));
  const h=p.useFir&&fir[k];if(h){let re=0,im=0;const w=2*Math.PI*f/fs;for(let n=0;n<h.length;n++){const x=h[n];if(x){re+=x*Math.cos(w*n);im-=x*Math.sin(w*n)}}v=mul(v,[re,im])}
  cache.set(key,v);return v};
 const side=s=>(c.art.sides||{})[s]||'C',lSide=j=>[0,4,6].includes(j),rSide=j=>[1,5,7].includes(j);
 const allowed=(j,s)=>{if(!isSub(s))return true;if(!c.art.stereo||j===2||j===3)return true;const d=side(s);return d==='C'||(lSide(j)&&d==='L')||(rSide(j)&&d==='R')};
 // sub indipendenti: un canale che usa solo una parte dei sub parte con quei sub più forti, così il livello dei bassi resta uguale
 const kSide=j=>{const n=subs.filter(s=>allowed(j,s)).length;return n?Math.sqrt(subs.length/n):1};
 const sg=Math.pow(10,(+p.bm.subGain||0)/20),own=+p.subOwn||0,sx=Object.fromEntries((DSP.subsOf(p)||[]).map(x=>[x.ch,x]));
 const sub0=(j,s,f)=>{if(!allowed(j,s))return[0,0];const g=(j===3?1:sg)*kSide(j);if(s===3)return mul([g,0],mul(chain(3,f),ex(f,xs.length?own:0)));const x=sx[s];if(s>=8&&x)return mul([g*Math.pow(10,x.gainDb/20)*(x.inv?-1:1),0],mul(chain(3,f),ex(f,x.delayMs)));return[0,0]};

 const r=CAL.artPerChannel(P,{fs,sources,outs,allowed,isSub,xoOf:j=>typeof p.ch[j].xo==='number'?p.ch[j].xo:p.bm.xover,lfeLpf:p.bm.lfeLpf||120,chain,sub0,delayOf:j=>+p.ch[j].delay||0,hpProt:+c.art.hp||40,mainLim:s=>1.41*Math.pow(10,(+p.ch[s].gain||0)/20)});
 if(!r)return{err:'Mancano le risposte all\'impulso di alcune misure: rifai le misure con la versione attuale.'};
 if(!Object.values(r.stats).some(x=>x.used))return{err:'Con queste misure i bassi per canale non migliorano: resta la gestione dei bassi di sempre.',stats:r.stats};
 const taps={};for(const [j,t] of Object.entries(r.taps)){taps[j]={};/* anche i canali non migliorati: tengono il percorso di sempre verso i sub */for(const [s,v] of Object.entries(t)){if(v.some(x=>Math.abs(x)>1e-7))taps[j][s]=Array.from(v,x=>Math.round(x*1e8)/1e8)}}
 return{art:{fs,dec:r.dec,dly:r.dly,latMs:r.latMs,taps,stats:r.stats,stereo:!!c.art.stereo}}}
function useSlot(n){const s=C().slots[n];if(!s||!A.D.dsp.presets.some(p=>p.id===s.id)){A.toast('Slot vuoto');return}A.setPreset(s.id,'slot '+(n+1));A.toast('Attivo lo slot '+(n+1));render()}

/* ---------- disegni ---------- */
const V3={mode:'3d',yaw:145,pitch:24};let dragMoved=false;
function seatInner(sel){const c=C(),o={cur:c.step==='mis'?c.cur:null,nm:c.mics.length,done:M&&M.arr===arrKey()?measured():[],sel,yaw:V3.yaw,pitch:V3.pitch};
 return V3.mode==='3d'?window.RCArt.seat3d(ARR[c.arr].seat,ARR[c.arr].pts,o):window.RCArt.seat(ARR[c.arr].seat,ARR[c.arr].pts,o)}
function seatSvg(sel){const b=(k,l,y,p)=>`<button class="sm${(k==='art'?V3.mode==='art':V3.mode==='3d'&&V3.yaw===y&&V3.pitch===p)?' act':''}" data-c="v3" data-m="${k}"${y!=null?` data-y="${y}" data-p="${p}"`:''}>${l}</button>`;
 return`<div class="svb">${b('3d','3D',145,24)}${b('3d','Da dietro',180,55)}${b('3d','Dallo schermo',0,8)}${b('3d','Di lato',-90,8)}${b('3d','Dall\'alto',180,90)}${b('art','Disegno')}<span class="note" style="margin:0">${V3.mode==='3d'?'trascina per ruotare':''}</span></div><div id="seatBox" data-sel="${sel??''}">${seatInner(sel)}</div>`}
function bindSeat(){const box=$('#seatBox');if(!box)return;let st=null,raf=0;
 box.onpointerdown=e=>{if(V3.mode!=='3d')return;st={x:e.clientX,y:e.clientY,yaw:V3.yaw,pitch:V3.pitch,m:false};dragMoved=false};
 box.onpointermove=e=>{if(!st)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;if(!st.m&&Math.hypot(dx,dy)<5)return;if(!st.m){st.m=true;try{box.setPointerCapture(e.pointerId)}catch(_){}}
  V3.yaw=Math.round(st.yaw-dx*0.5);V3.pitch=clamp(Math.round(st.pitch-dy*0.4),0,90);dragMoved=true;
  if(!raf)raf=requestAnimationFrame(()=>{raf=0;const s2=box.dataset.sel;box.innerHTML=seatInner(s2===''?null:+s2)})};
 box.onpointerup=box.onpointercancel=()=>{if(st&&st.m){document.querySelectorAll('.svb [data-c="v3"]').forEach(x=>x.classList.remove('act'))}st=null;setTimeout(()=>{dragMoved=false},50)}}
function ptText(i){const [x,y,z,meta]=ARR[C().arr].pts[i]||[0,0,0];
 if(meta)return(i===0?'Posto di riferimento: ':'')+`Fila ${meta.r}, posto ${meta.s}`+' (file contate dallo schermo, posti da sinistra guardando lo schermo). Microfono su asta puntato al soffitto, circa 45 cm sopra lo schienale.';
 if(i===0)return'Punto principale: la testa di chi guarda, all\'altezza delle orecchie.';
 const cm=v=>Math.round(Math.abs(v)*100)+' cm',p=[];if(x)p.push(cm(x)+(x<0?' a sinistra':' a destra'));if(y)p.push(cm(y)+(y<0?' più avanti (verso lo schermo)':' più indietro'));p.push(z?cm(z)+(z>0?' più in alto':' più in basso'):'stessa altezza');
 return'Rispetto al punto 1: '+p.join(', ')+'.'+(x?' Destra e sinistra come le vedi seduto, guardando lo schermo.':'')}

/* ---------- grafico interattivo (curve e filtri) ---------- */
const FMIN=20,FMAX=20000;
function gx(f,w){return 46+(Math.log10(f/FMIN)/Math.log10(FMAX/FMIN))*(w-60)}
function fx(x,w){return FMIN*Math.pow(FMAX/FMIN,clamp((x-46)/(w-60),0,1))}
function drawFil(){const cv=$('#cfGraph');if(!cv)return;const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const c=C(),grp=c.groups[c.same&&selG!=='sub'?'fr':selG],ks=cgFind(selG).ch.filter(k=>R&&R.ch[k]);
 // canali del gruppo allineati al livello del primo (la differenza di livello la corregge il volume del canale)
 const i1k=GRID.findIndex(f=>f>=1000),sh={};for(const k of ks)sh[k]=ks.length>1&&R.ch[k].target&&R.ch[ks[0]].target?R.ch[ks[0]].target[i1k]-R.ch[k].target[i1k]:0;const S=(a,k)=>sh[k]?a.map(v=>v+sh[k]):a;
 let lo=Infinity,hi=-Infinity;for(const k of ks)S(R.ch[k].meas,k).forEach((v,i)=>{if(GRID[i]>25&&GRID[i]<16000){lo=Math.min(lo,v);hi=Math.max(hi,v)}});
 if(!isFinite(lo)){lo=-20;hi=10}const ymax=Math.ceil((hi+6)/5)*5,ymin=Math.max(ymax-60,Math.floor((lo-8)/5)*5);
 const gy=db=>12+(ymax-db)/(ymax-ymin)*(h-40),dy=y=>ymax-(y-12)/(h-40)*(ymax-ymin);gbox={w,h,gy,dy,ymin,ymax};
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.font='11px IBM Plex Sans, sans-serif';g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.lineWidth=1;
 for(const f of [20,30,40,50,60,80,100,200,300,400,500,800,1000,2000,3000,4000,5000,8000,10000,20000]){const x=gx(f,w);g.beginPath();g.moveTo(x,12);g.lineTo(x,h-28);g.stroke();if([20,50,100,200,500,1000,2000,5000,10000,20000].includes(f)){g.textAlign='center';g.fillText(f>=1000?f/1000+'k':f,x,h-12)}}
 for(let d=ymin;d<=ymax;d+=5){const y=gy(d);g.beginPath();g.moveTo(46,y);g.lineTo(w-14,y);g.stroke();g.textAlign='right';g.fillText(d+' dB',42,y+4)}
 const line=(arr,col,wd,dash)=>{g.strokeStyle=col;g.lineWidth=wd;g.setLineDash(dash||[]);g.beginPath();arr.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([])};
 if(view.spread)for(const k of ks){const s=R.ch[k].spread;if(!s)continue;g.fillStyle=COL[k]+'26';g.beginPath();s.hi.forEach((v,i)=>{v+=sh[k];const x=gx(GRID[i],w);i?g.lineTo(x,gy(v)):g.moveTo(x,gy(v))});for(let i=s.lo.length-1;i>=0;i--)g.lineTo(gx(GRID[i],w),gy(s.lo[i]+sh[k]));g.closePath();g.fill()}
 if(view.meas)for(const k of ks)line(S(R.ch[k].meas,k),COL[k]+'80',1.1);
 if(view.snap&&snap&&snap.g===selG)for(const k of ks)if(snap.ch[k])line(S(snap.ch[k],k),'#c8ccd2',1.2,[3,3]);
 if(view.pred)for(const k of ks){if(ks.length>1){line(S(R.ch[k].pred,k),'#0f1216',4.4)}line(S(R.ch[k].pred,k),ks.length>1?COL[k]:'#3fcf8e',2.4)}
 // curva obiettivo (allineata al livello del primo canale del gruppo) con i punti trascinabili
 if(view.target&&ks.length){const r=R.ch[ks[0]],off=r.target[GRID.findIndex(f=>f>=1000)]-CAL.target(null,grp.pts,1000);grp._off=off;
  line(GRID.map(f=>CAL.target(null,grp.pts,f)+off),'#ffcf5c',2.4,[8,5]);
  grp.pts.forEach((p,i)=>{const x=gx(p.f,w),y=gy(p.db+off);g.fillStyle=drag&&drag.t==='pt'&&drag.i===i?'#fff':'#ffcf5c';g.beginPath();g.arc(x,y,6,0,7);g.fill();g.strokeStyle='#121418';g.lineWidth=2;g.stroke()})}
 // tende: le zone escluse dalla correzione
 if(view.curtain&&ks.length){const rg=R.ch[ks[0]].range,x1=gx(rg[0],w),x2=gx(rg[1],w);g.fillStyle='rgba(255,77,77,.13)';g.fillRect(46,12,x1-46,h-40);g.fillRect(x2,12,w-14-x2,h-40);
  g.strokeStyle='#ff6b6b';g.lineWidth=2;for(const x of [x1,x2]){g.beginPath();g.moveTo(x,12);g.lineTo(x,h-28);g.stroke();g.fillStyle='#ff6b6b';g.fillRect(x-5,h/2-16,10,32)}
  g.fillStyle='#ffb3b3';g.textAlign='left';g.fillText(Math.round(rg[0])+' Hz',x1+8,26);g.textAlign='right';g.fillText((rg[1]>=1000?(rg[1]/1000).toFixed(1)+' kHz':Math.round(rg[1])+' Hz'),x2-8,26)}}
function drawTime(){const cv=$('#cfTime');if(!cv||!R)return;const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);const ks=cgFind(selG).ch.filter(k=>R.ch[k]);const p0=M.positions.find(p=>p);if(!p0)return;
 const ms=selG==='sub'?250:60,X=t=>46+(t+5)/(ms+5)*(w-60),Y=v=>h/2-v*(h/2-20);
 g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.font='11px IBM Plex Sans, sans-serif';g.textAlign='center';
 for(let t=0;t<=ms;t+=ms/6){const x=X(t);g.beginPath();g.moveTo(x,10);g.lineTo(x,h-24);g.stroke();g.fillText(Math.round(t)+' ms',x,h-8)}
 g.beginPath();g.moveTo(46,Y(0));g.lineTo(w-14,Y(0));g.stroke();
 for(const k of ks){const e=p0.ch[k];if(!e||!e.ir)continue;const ir=CAL.irDec(e.ir),fs=M.fs;
  const plot=(ir2,col,wd,dash)=>{const s=CAL.stepResp(ir2,fs,ms);g.strokeStyle=col;g.lineWidth=wd;g.setLineDash(dash||[]);g.beginPath();s.step.forEach((v,i)=>{const x=X(s.t0+i*s.dt),y=Y(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([])};
  plot(ir,COL[k]+'99',1.3,[4,3]);
  const r=R.ch[k];let cor=null;if(r.fir)cor=CAL.convolve(ir,r.fir,ir.length+r.fir.length);else if(r.peq.length){cor=Float32Array.from(ir);for(const f of r.peq){const q=DSP.biquadCoefs(f.type,f.f,f.q,f.g,fs);let z1=0,z2=0;for(let i=0;i<cor.length;i++){const v=cor[i],y=q[0]*v+z1;z1=q[1]*v-q[4]*y+z2;z2=q[2]*v-q[5]*y;cor[i]=y}}}
  if(cor)plot(cor,COL[k],2)}
 g.fillStyle='#cfd6de';g.textAlign='left';g.fillText('Risposta al gradino al punto 1 · tratteggio: prima · linea piena: dopo la correzione',52,22)}
function bindGraph(){const cv=$('#cfGraph');if(!cv)return;
 const pos=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
 const grp=()=>C().groups[C().same&&selG!=='sub'?'fr':selG];
 cv.onpointerdown=e=>{if(!R||!gbox)return;const [x,y]=pos(e),G=grp(),off=G._off||0,ks=cgFind(selG).ch.filter(k=>R.ch[k]);
  const pi=G.pts.findIndex(p=>Math.hypot(gx(p.f,gbox.w)-x,gbox.gy(p.db+off)-y)<10);
  if(pi>=0){snapT();drag={t:'pt',i:pi};cv.setPointerCapture(e.pointerId);return}
  if(ks.length&&view.curtain){const rg=R.ch[ks[0]].range;for(const [j,f] of rg.entries())if(Math.abs(gx(f,gbox.w)-x)<9){snapT();drag={t:'cu',j};cv.setPointerCapture(e.pointerId);return}}};
 cv.onpointermove=e=>{const [x,y]=pos(e);if(!drag){if(!R||!gbox)return;const G=grp(),off=G._off||0;const near=G.pts.some(p=>Math.hypot(gx(p.f,gbox.w)-x,gbox.gy(p.db+off)-y)<10);cv.style.cursor=near?'grab':'crosshair';return}
  const G=grp();if(drag.t==='pt'){const p=G.pts[drag.i],f=fx(x,gbox.w),lo=drag.i?G.pts[drag.i-1].f*1.05:20,hi=drag.i<G.pts.length-1?G.pts[drag.i+1].f/1.05:20000;
   p.f=Math.round(clamp(drag.i===0?20:drag.i===G.pts.length-1?20000:f,lo,hi));p.db=Math.round(clamp(gbox.dy(y)-(G._off||0),-30,20)*10)/10;G.base='custom';
   const ks=cgFind(selG).ch.filter(k=>R.ch[k]);for(const k of ks){R.ch[k].target=GRID.map(f=>CAL.target(null,G.pts,f)+(G._off||0))}drawFil();tipPt(p)}
  else{const ks=cgFind(selG).ch.filter(k=>R.ch[k]);const f=Math.round(fx(x,gbox.w));const o=C().groups[selG];const rg=R.ch[ks[0]].range;
   if(drag.j===0)o.lo=clamp(f,15,(o.hi??rg[1])/2);else o.hi=clamp(f,(o.lo??rg[0])*2,20000);if(o.lo==null)o.lo=Math.round(rg[0]);if(o.hi==null)o.hi=Math.round(rg[1]);
   for(const k of ks)R.ch[k].range=[o.lo,o.hi];drawFil()}};
 cv.onpointerup=e=>{if(!drag)return;drag=null;A.save();const ks=C().same&&selG!=='sub'?chans().filter(k=>k!==3):cgFind(selG).ch;scheduleCalc(ks)};
 cv.ondblclick=e=>{if(!R||!gbox)return;snapT();const [x,y]=pos(e),G=grp(),off=G._off||0;const pi=G.pts.findIndex(p=>Math.hypot(gx(p.f,gbox.w)-x,gbox.gy(p.db+off)-y)<10);
  if(pi>0&&pi<G.pts.length-1)G.pts.splice(pi,1);else if(pi<0){G.pts.push({f:Math.round(fx(x,gbox.w)),db:Math.round((gbox.dy(y)-off)*10)/10});G.pts.sort((a,b)=>a.f-b.f)}else return;
  G.base='custom';A.save();scheduleCalc(C().same&&selG!=='sub'?chans().filter(k=>k!==3):cgFind(selG).ch)}}
function tipPt(p){const t=$('#cfTip');if(t)t.textContent=`Punto: ${p.f>=1000?(p.f/1000).toFixed(2)+' kHz':p.f+' Hz'} · ${p.db>0?'+':''}${p.db} dB`}

/* ---------- interfaccia ---------- */
function stepper(){const c=C(),i=STEPS.findIndex(s=>s[0]===c.step);
 return`<nav class="steps" aria-label="Passi della calibrazione">${STEPS.map(([k,l],j)=>`<button data-c="step" data-s="${k}" class="${k===c.step?'cur':''}${j<i?' done':''}"><span>${j+1}</span>${l}${k==='mic'&&!(c.mics[0]&&c.mics[0].pts)?' <b class="warnb" title="Manca il file di calibrazione del microfono">!</b>':''}</button>`).join('')}</nav>`}
function navBtns(g){const c=C(),i=STEPS.findIndex(s=>s[0]===c.step);
 // con la guida accesa avanti e indietro li fa la guida in alto: qui restano solo i passaggi dentro "Misure" e "Risultato"
 if(g){const fw={dis:['mis','Misura'],fil:['esp','Salva negli slot']},bk={mis:['dis','Disposizione'],esp:['fil','Curve e filtri']};
  return`<div class="row navb">${bk[c.step]?`<button data-c="step" data-s="${bk[c.step][0]}">← ${bk[c.step][1]}</button>`:'<span></span>'}${fw[c.step]?`<button class="big" data-c="step" data-s="${fw[c.step][0]}">${fw[c.step][1]} →</button>`:''}</div>`}return`<div class="row navb">${i>0?`<button data-c="step" data-s="${STEPS[i-1][0]}">← ${STEPS[i-1][1]}</button>`:'<span></span>'}${i<STEPS.length-1?`<button class="big" data-c="step" data-s="${STEPS[i+1][0]}">${STEPS[i+1][1]} →</button>`:''}</div>`}
async function render(){
 if(location.hash!=='#calibrazione'||!A.D)return;await loadM();const c=ensure();
 let body='';
 if(c.step==='geo')body=window.RCGeo?window.RCGeo.html():'';else if(c.step==='imp')body=await vImp();else if(c.step==='mic')body=await vMic();else if(c.step==='vol')body=vVol();else if(c.step==='chk')body=vChk();else if(c.step==='dis')body=vDis();else if(c.step==='mis')body=vMis();else if(c.step==='fil')body=vFil();else body=vEsp();
 const g=A.guideOn();$('#calView').innerHTML=c.step==='geo'?body:(g?'':stepper())+body+navBtns(g);
 if(c.step==='geo'&&window.RCGeo)window.RCGeo.bind(geoRe);
 if(['vol','chk','mis'].includes(c.step)&&!busy)openMics().catch(()=>{});
 if(c.step==="mis")requestAnimationFrame(drawMeas);
 if(c.step==="mis"||c.step==="dis")bindSeat();
 if(c.step==="fil"){requestAnimationFrame(()=>{drawFil();drawAll();drawDecay();drawBass();bindGraph();if(view.time)drawTime()})}
 clearInterval(meterT);if(['mic','vol','chk','mis'].includes(c.step))meterT=setInterval(paintMeters,200);A.renderStatus()}
const slotName=i=>{const s=C().slots[i],p=s&&A.D.dsp.presets.find(q=>q.id===s.id);return p?p.name:(s&&s.name)||''};
function slotBar(){const c=C();return`<div class="slots">${c.slots.map((s,i)=>{const ok=s&&A.D.dsp.presets.some(p=>p.id===s.id),cur=ok&&A.D.dsp.cur===s.id;return`<button class="${cur?'act':''}" data-c="useslot" data-i="${i}"${ok?'':' disabled'} title="${ok?esc(slotName(i)):'vuoto'}">Slot ${i+1} · ${cur?'attivo':ok?'salvato':'vuoto'}</button>`}).join('')}<button data-c="ab" class="${A.D.dsp.on?'':'warn'}">${A.D.dsp.on?'Ascolta senza correzione':'Correzione spenta · riaccendi'}</button></div>`}

// quanti subwoofer e su quali uscite della scheda (il sub 1 è il canale LFE)
// risultato di più sub / bassi attivi: prima e dopo, e che cosa fa ogni sorgente
function artBox(){if(!R||!R.art)return'';const r=R.art,b=r.before,a=r.after;const nm=k=>k>=8?NAMES[k]:A.LBL[k];
 if(!r.sup.length)return`<p class="note">Con queste misure i bassi attivi non migliorano i bassi (differenza tra i posti ${b.sdSeats.toFixed(1)} dB${r.decay?', rimbombo '+Math.round(b.edt)+' ms':''}): restano spenti.</p>`;
 return`<p class="note"><b>Bassi su tutti i punti, prima → dopo:</b> differenza tra i posti ${b.sdSeats.toFixed(1)} → ${a.sdSeats.toFixed(1)} dB · irregolarità ${b.sdFreq.toFixed(1)} → ${a.sdFreq.toFixed(1)} dB${r.decay?` · rimbombo (EDT) ${Math.round(b.edt)} → ${Math.round(a.edt)} ms`:''}.</p>
  ${r.mimo?`<p class="note"><b>Filtri MIMO</b> (rispetto a solo livello e ritardo): differenza tra i posti ${r.mimo.before.sdSeats.toFixed(1)} → ${r.mimo.after.sdSeats.toFixed(1)} dB · irregolarità ${r.mimo.before.sdFreq.toFixed(1)} → ${r.mimo.after.sdFreq.toFixed(1)} dB · rimbombo ${Math.round(r.mimo.before.edt)} → ${Math.round(r.mimo.after.edt)} ms.</p>`:''}
  <p class="note">${r.sup.map(x=>`${nm(x.ch)}: ${x.gainDb>0?'+':''}${x.gainDb} dB, ${x.delayMs} ms${x.inv?', polarità invertita':''}`).join(' · ')}${r.own?` · <span>Sub 1: +${r.own} ms</span>`:''}</p><canvas id="bassGraph" class="rtgraph" style="width:100%;height:240px" aria-label="Bassi su tutti i punti prima e dopo"></canvas>
  <div class="row" style="align-items:center;margin:6px 0 0"><button data-c="vbass"${busy?' disabled':''}>Verifica i bassi</button><label class="chk" style="margin:0;white-space:nowrap">al punto <select data-v="vbpt">${(M?M.positions:[]).map((p,i)=>p?`<option value="${i}"${i===vbPt?' selected':''}>${i+1}${M.vbass&&M.vbass[i]?' ✓':''}</option>`:'').join('')}</select></label>${M&&M.vbass&&Object.keys(M.vbass).length?'<button class="sm" data-c="vbassx">Cancella le verifiche</button>':''}</div>
  <p class="note">Dopo aver esportato in uno slot: metti il microfono su un punto e premi Verifica. Lo sweep passa dalla correzione e la linea blu mostra i bassi veri in quel punto, da confrontare con la previsione verde.</p>`}
function subsPanel(mx){const c=C(),s=c.subs,nOut=Math.max(8,mx||8,16),ord=window.CinemaCamilla.orderOf('wav',Math.min(8,mx||8)),lay=A.chList();
 const used=j=>{const k=ord[j];return k!=null&&k>=0&&lay.includes(k)};
 const free=Array.from({length:nOut},(_,j)=>j).filter(j=>!used(j));
 const rows=Array.from({length:Math.max(0,(s.n||1)-1)},(_,j)=>{const v=(s.out||[])[j];return`<div class="row" style="margin:4px 0"><b style="min-width:60px">Sub ${j+2}</b><select data-v="subout" data-j="${j}"><option value="">— uscita —</option>${Array.from({length:nOut},(_,d)=>`<option value="${d}"${v===d?' selected':''}${used(d)?' disabled':''}>Uscita ${d+1}${used(d)?' (usata da '+A.LBL[ord[d]]+')':''}</option>`).join('')}</select></div>`}).join('');
 return`<div class="panel"><h3>Subwoofer</h3><label class="lbl">Quanti subwoofer</label><div class="row" style="margin:0">${[1,2,3,4,5,6].map(n=>`<button data-c="subn" data-v="${n}" class="${(s.n||1)===n?'act':''}">${n}</button>`).join('')}</div>
  ${rows}
  <p class="note">Il sub 1 è quello collegato al canale LFE. Gli altri vanno collegati a uscite libere della scheda audio, ognuno alla sua: per esempio con un impianto 5.1 su una scheda a 8 canali sono libere le uscite 5 e 6; per 4 o 6 sub serve una scheda con più uscite (con ASIO si usano tutte, fino a 16). La misura li prova uno alla volta e la calibrazione calcola per ognuno livello, ritardo e polarità, perché insieme diano bassi uguali in tutti i posti.</p>
  ${free.length<(s.n||1)-1?'<p class="note bad">Non ci sono abbastanza uscite libere per tutti i sub.</p>':''}</div>`}
// ridisegno veloce della pianta durante il trascinamento (solo il contenuto della pagina geometria)
function geoRe(fast){if(C().step!=='geo')return;if(fast){const v=$('#calView');if(!v)return;const y=window.scrollY;v.innerHTML=window.RCGeo.html();window.RCGeo.bind(geoRe);window.scrollTo(0,y);return}render()}
function wayCards(){return`<div class="ways"><div class="way cur"><b>Con il microfono</b><span>consigliata · misura vera della stanza: correzione completa (FIR/PEQ, tempi, livelli)</span></div>
 <button class="way" data-c="step" data-s="geo"><b>Senza microfono</b><span>dalla pianta della stanza: ritardi, livelli stimati, incroci, risonanze · niente EQ</span></button></div>`}
async function vImp(){const c=C(),D=A.D;A.audio();const AC=A.AC,all=A.chList();
 // con il motore acceso (esclusivo o ASIO) le misure passano dalla scheda virtuale e il DSP le manda in passante alla scheda vera:
 // contano i canali della scheda virtuale, non quelli dell'audio del browser
 const virt=!!(A.viaVirt&&A.viaVirt()),vd=virt?((A.E&&A.E.devs)||[]).find(d=>d.id===D.eng.in||d.name===D.eng.inName):null;
 const mx=virt?(vd?vd.ch:0):(AC?AC.destination.maxChannelCount:0),rate=virt?(vd&&vd.rate):(AC&&AC.sampleRate);
 return`${wayCards()}<div class="ovg2"><div class="panel"><h3>Impianto</h3>
  <dl class="kv"><dt>Uscita delle misure</dt><dd>${virt?esc((vd&&vd.name)||D.eng.inName||'scheda virtuale')+' → DSP in passante → '+esc(D.eng.outName||''):esc(D.eng.outName||'— scegli l\'uscita in Correzione')}</dd><dt>Canali</dt><dd class="${mx&&mx<all.length?'bad':''}">${mx||'—'}</dd><dt>Frequenza</dt><dd>${rate?rate+' Hz':'—'}</dd></dl>
  <label class="lbl">Impianto</label><div class="row" style="margin:0">${['2.0','2.1','5.1','7.1'].map(l=>`<button data-c="lay" data-v="${l}" class="${D.dsp.layout===l?'act':''}">${l}</button>`).join('')}</div>
  <label class="lbl">Diffusori da misurare</label><div class="chks">${all.map(k=>`<label class="chk" style="margin:0"><input type="checkbox" data-ex="${k}"${c.excl.includes(k)?'':' checked'}> ${NAMES[k]}</label>`).join('')}</div>
  ${mx&&mx<all.length?(virt?`<p class="note bad">La scheda virtuale è impostata a ${mx} canali: mettila in ${D.dsp.layout} dalle impostazioni audio di Windows (Guida).</p>`:`<p class="note bad">L'uscita ha solo ${mx} canali: imposta la scheda audio in ${D.dsp.layout} dalle impostazioni audio di Windows (Guida).</p>`):''}
  <p class="note">${virt?'Le misure passano dalla scheda virtuale e il DSP le manda alla scheda vera senza correzione.':`Le misure escono direttamente sulla scheda vera (${esc(D.eng.outName||'scheda audio')}) senza correzione.`} L'amplificatore deve stare a un volume fisso, quello che userai sempre.</p></div>${all.includes(3)?subsPanel(mx):''}
 <div class="panel"><h3>Come funziona</h3><ol class="howto">
  <li><b>Microfoni</b>: scegli l'UMIK-1 e carica il suo file di calibrazione (puoi usarne anche più di uno insieme).</li>
  <li><b>Volumi</b>: ogni canale deve arrivare al microfono a un livello buono, né troppo basso né saturato.</li>
  <li><b>Disposizione</b>: scegli dove ti siedi (poltrona, divano, letto): il programma ti dice dove mettere il microfono.</li>
  <li><b>Misura</b>: misura tutti i punti. Più punti = correzione valida per una zona più grande.</li>
  <li><b>Curve e filtri</b>: la curva obiettivo (curva X di riferimento) si trascina con il mouse e le tende rosse decidono fin dove correggere.</li>
  <li><b>Esporta</b>: salva fino a 4 versioni negli slot e passa dall'una all'altra al volo.</li></ol>
  <p class="note">Una misura completa con 9 punti e 6 canali dura circa ${Math.round(9*chans().length*(SWEEP_T+GAP)/60)} minuti con un solo microfono.</p></div></div>`}

async function vMic(){const c=C(),devs=await micDevices();
 const rows=c.mics.map((m,i)=>`<div class="microw"><div class="micid">${window.RCArt.mic(m.orient)}<b>Microfono ${i+1}</b></div>
  <select data-mic="${i}" data-k="deviceId"><option value="">— scegli —</option>${devs.map(d=>`<option value="${esc(d.deviceId)}"${d.deviceId===m.deviceId?' selected':''}>${esc(d.label||'Microfono')}</option>`).join('')}</select>
  <select data-mic="${i}" data-k="orient"><option value="90"${m.orient!=='0'?' selected':''}>90° · rivolto verso il soffitto (consigliato)</option><option value="0"${m.orient==='0'?' selected':''}>0° · rivolto verso lo schermo</option></select>
  <div class="row" style="margin:0"><button data-c="calfile" data-i="${i}">${m.pts?'Cambia file di calibrazione':'Carica file di calibrazione'}</button>${c.mics.length>1?`<button class="sm warn" data-c="micdel" data-i="${i}">Rimuovi</button>`:''}</div>
  <span class="note" style="margin:0">${m.pts?`${esc(m.file||'')} · ${m.serial?'n. '+esc(m.serial)+' · ':''}${m.pts.length} punti${m.sens!=null?' · sensibilità '+m.sens+' dB':''}${m.file&&/90/.test(m.file)!==(m.orient!=='0')?' · <span class="bad">il file non sembra quello per questo orientamento</span>':''}`:'<span class="bad">Nessun file: le misure non saranno corrette per il microfono</span>'}</span>
  <div class="mbar big"><i data-mm="${i}"></i><s></s></div><span class="tc" data-ml="${i}">—</span></div>`).join('');
 return`<div class="panel"><h3>Microfoni di misura</h3>${rows}
  <div class="row"><button data-c="micadd">Aggiungi un altro microfono</button><button data-c="miclisten" class="${mics.length?'act':''}">${mics.length?'Ferma l\'ascolto':'Ascolta i microfoni'}</button></div>
  <p class="note">L'UMIK-1 ha due file: <b>_90deg</b> per il microfono verticale (punta verso il soffitto) e quello normale per il microfono puntato verso lo schermo. Per le misure in più punti si usa il 90°. In Windows: volume di registrazione dell'UMIK-1 al 100%, nessun "miglioramento" audio.</p>
  <p class="note">Con più microfoni (anche di marche diverse, ognuno con il suo file) si misurano più punti insieme: il microfono 1 va sul punto indicato, il 2 sul successivo e così via.</p></div>`}

function vVol(){const c=C();const strip=(k)=>`<div class="strip"><div class="spkw">${window.RCArt.speaker(k)}</div><b style="color:${COL[k]}">${A.LBL[k]}</b><small>${NAMES[k]}</small>
  <div class="vs"><input type="range" class="vert" min="-20" max="12" step="0.5" value="${chDb(k)}" data-v="ch" data-k="${k}" aria-label="Volume di prova ${NAMES[k]}"><div class="mbar vmeter"><i data-vm="${k}"></i><s></s></div></div>
  <output class="tc" data-o="${k}">${chDb(k)>0?'+':''}${chDb(k)} dB</output><button class="sm ${levelTest&&levelTest.ch===k?'act':''}" data-c="play" data-k="${k}" aria-label="Prova ${NAMES[k]}">${levelTest&&levelTest.ch===k?'■':'▶'}</button><span class="tc rd" data-r="${k}">${c.volRead[k]!=null?c.volRead[k]+' dBFS':'—'}</span></div>`;
 return`<div class="panel"><h3>Calibrazione dei volumi</h3><div class="mixer">
  <div class="strip mst"><div class="spkw"><svg viewBox="0 0 60 70" class="spk"><path d="M12 26h12l16-14v46L24 44H12z" class="cab"/><path d="M46 24q8 11 0 22" class="dr" fill="none"/></svg></div><b>Generale</b><small>segnale di prova</small>
   <div class="vs"><input type="range" class="vert" min="-40" max="0" step="1" value="${c.level}" data-v="level" aria-label="Livello generale"></div><output class="tc" id="cvL">${c.level} dBFS</output></div>
  <div class="strip mst"><div class="spkw">${window.RCArt.mic(c.mics[0]&&c.mics[0].orient)}</div><b>Microfono</b><small>${esc(((c.mics[0]&&c.mics[0].label)||'—').slice(0,22))}</small>
   <div class="vs"><div class="mbar vmeter big"><i data-mmv="0"></i><s></s></div></div><output class="tc" data-ml="0">—</output></div>
  <div class="sep"></div>${chans().map(strip).join('')}</div>
  <div class="row"><button class="pri" data-c="autovol"${busy?' disabled':''}>Regola automaticamente</button>${busy?'<button class="warn" data-c="cancel">Annulla</button>':''}<button data-c="stop">Ferma</button></div>
  <p class="note" id="cMsg">${esc(msg)}</p>
  <p class="noisel" id="noiseL" aria-live="polite"></p><p class="note">Premi ▶ su ogni cassa: il microfono deve leggere tra <b>−45 e −18 dBFS</b>: la barra diventa <b class="ok">verde</b> tra le due linee verdi. <b style="color:var(--red)">Rossa</b> = troppo alto, abbassa; gialla = basso, alza il cursore Generale o l'amplificatore.</p></div>`}

function vDis(){const c=C();
 return`<div class="disg"><div class="panel"><h3>Dove ti siedi</h3>
  <div class="arrs">${Object.entries(ARR).map(([k,a])=>`<button data-c="arr" data-v="${k}" class="${c.arr===k?'act':''}">${esc(a.name)} <small>${a.pts.length} punti</small></button>`).join('')}</div>
  <p class="note">Il punto 1 è il posto principale e pesa di più nel calcolo (peso <b id="cwN">${c.firstWeight}</b>). Gli altri punti coprono la zona intorno alla testa: più ampia è la disposizione, più la correzione vale per tutti i posti, ma è meno precisa su quello principale.</p>
  <div class="adv"><label class="lbl">Peso del punto principale</label><div class="row" style="margin:0"><input type="range" min="1" max="4" step="0.5" value="${c.firstWeight}" data-v="w"><output class="tc" id="cwO">${c.firstWeight}</output></div>
   <div class="row" style="margin:6px 0 0"><button class="sm${c.firstWeight>=4?' act':''}" data-c="fwp" data-v="4">Un posto solo</button><button class="sm${c.firstWeight===2?' act':''}" data-c="fwp" data-v="2">Equilibrato</button><button class="sm${c.firstWeight<=1?' act':''}" data-c="fwp" data-v="1">Area ampia</button></div>
  <p class="note">1 = tutti i punti contano uguale (bene per due persone) · 2 = consigliato · 4 = quasi solo il posto principale.</p></div>
  ${M&&M.arr&&M.arr!==arrKey()&&measured().length?'<p class="note bad">Attenzione: le misure fatte sono per un\'altra disposizione e verranno cancellate alla prossima misura.</p>':''}</div>
 <div class="panel"><h3>Punti di misura</h3>${seatSvg()}<p class="note">Passa sopra un punto per il suo nome. I punti dietro sono disegnati più in alto e più piccoli. Il microfono va su un'asta, all'altezza delle orecchie di chi è seduto, mai in mano.</p></div></div>`}

function vMis(){const c=C(),pts=ARR[c.arr].pts,done=measured(),nm=c.mics.length;
 const sel=selPt!=null&&M&&M.positions[selPt]?selPt:null,last=sel??[...done].pop();
 return`<div class="misg"><div class="panel seatp"><h3>Misura · ${esc(ARR[c.arr].name)} <span class="tc">${done.length}/${pts.length} punti</span></h3>${seatSvg(sel)}
  <div class="ptchips" role="group" aria-label="Punti di misura">${pts.map((q,i)=>`<button class="sm${M&&M.positions[i]?' done':''}${i===sel?' act':''}${i===c.cur&&sel==null?' cur':''}" data-c="pt" data-i="${i}" title="${esc(window.RCPtName(q)+' · '+ptText(i))}">${i+1}${M&&M.positions[i]?' ✓':''}</button>`).join('')}</div>
  ${sel!=null?`<p class="selpt"><b>Punto ${sel+1} · ${esc(window.RCPtName(pts[sel]))}</b><br>${esc(ptText(sel))}<br><small>Usa i pulsanti sotto per rimisurarlo o cancellarlo.</small></p>`:''}
  <p class="next">${nm>1?Array.from({length:Math.min(nm,pts.length-c.cur)},(_,j)=>`<small>Microfono ${j+1} → punto ${c.cur+j+1} · ${esc(window.RCPtName(pts[c.cur+j]))}</small>${esc(ptText(c.cur+j))}`).join('<br>'):`<small>Prossimo: punto ${c.cur+1} · ${esc(window.RCPtName(pts[c.cur]))}</small>${esc(ptText(c.cur))}`}</p></div>
 <div class="panel graphp"><h3>${last!=null?`Risposta al punto ${last+1} · ${esc(window.RCPtName(pts[last]))}`:'Risposta misurata'}</h3>
  ${last!=null?`<canvas id="cmGraph" class="mgraph" data-p="${last}"></canvas><div class="leg">${chans().map(k=>`<span><i class="sw" style="background:${COL[k]}"></i> ${A.LBL[k]}${M.positions[last].ch[k]?` · ${M.positions[last].ch[k].snr} dB`:''}</span>`).join('')}</div>`:'<p class="empty">Qui comparirà la risposta di ogni cassa dopo la prima misura.</p>'}
  <div class="miclive"><span>Microfono</span><div class="mbar"><i data-mm="0"></i></div><b data-ms="0">—</b></div>
  <div class="prog" style="margin-top:10px"><i id="cProg" style="width:${progress*100}%"></i></div><p class="note" id="cMsg">${esc(msg)}</p>
  ${chkBox()}
  <label class="chk"><input type="checkbox" data-v="express"${c.express?' checked':''}> <span><b>Express</b>: finite le misure, applico da solo incroci e bassi e salvo nello slot 1</span></label>
  <p class="note">Ogni punto dura circa ${Math.round(chans().length*(SWEEP_T+GAP))} s: silenzio in stanza. Il numero accanto a ogni cassa è il rapporto segnale/rumore (sopra 35 dB ottimo, sotto 25 rimisura). Tocca un punto (sul disegno o nei numeri sotto) per vederlo, rimisurarlo o cancellarlo.</p></div></div>
 ${!(c.mics[0]&&c.mics[0].pts)?'<p class="warnline">⚠ Manca il file di calibrazione del microfono: le misure non saranno corrette. <button class="sm" data-c="step" data-s="mic">Caricalo</button></p>':''}
 <div class="mbtns">${busy?'<button class="warn" data-c="cancel">Annulla la misura</button>':`<button class="big" data-c="meas">${done.length===pts.length?'Tutti misurati · rimisura il punto '+(c.cur+1):'Misura il prossimo punto ('+(c.cur+1)+(nm>1?'–'+Math.min(pts.length,c.cur+nm):'')+')'}</button>${done.length<pts.length?`<button data-c="skip" title="Per i punti che non si possono raggiungere (per esempio dentro il muro)">Salta questo punto</button>`:''}
  ${!busy&&done.length>=3&&done.length<pts.length?`<button data-c="finish">Basta così: usa i ${done.length} punti misurati</button>`:''}
  <button class="pink" data-c="remeas"${sel==null?' disabled':''}>Rimisura il punto scelto${sel!=null?' ('+(sel+1)+')':''}</button><span class="remone"><select id="remCh" aria-label="Cassa da rimisurare"${sel==null||!M||!M.positions[sel]?' disabled':''}>${chans().map(k=>`<option value="${k}">${A.LBL[k]}</option>`).join('')}</select><button class="pink" data-c="remch"${sel==null||!M||!M.positions[sel]?' disabled':''}>Rimisura solo questa cassa</button></span><button class="pink" data-c="delpt"${sel==null?' disabled':''}>Cancella il punto${sel!=null?' ('+(sel+1)+')':''}</button>`}
  <span class="sp1"></span><span class="adv">${done.length?`<button class="sm" data-c="export">Esporta misure</button><button class="sm" data-c="rew">Per REW</button><button class="sm" data-c="torew">Invia a REW</button><button class="sm" data-c="clear">Cancella tutto</button>`:''}<button class="sm" data-c="import">Importa</button><button class="sm" data-c="fromrewapi">Da REW aperto</button><button class="sm" data-c="fromrewwav">Da file WAV di REW</button></span></div>`}
function drawMeas(){const cv=$('#cmGraph');if(!cv||!M)return;const p=M.positions[+cv.dataset.p];if(!p)return;
 const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const L=chans().filter(k=>p.ch[k]).map(k=>[k,CAL.smooth(p.ch[k].mag,6)]);let hi=-1e9;L.forEach(([k,m])=>m.forEach((v,i)=>{if(GRID[i]>25&&GRID[i]<16000)hi=Math.max(hi,v)}));
 const ymax=Math.ceil((hi+5)/10)*10,ymin=ymax-60,gy=d=>10+(ymax-d)/(ymax-ymin)*(h-34);
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.font='11px IBM Plex Sans, sans-serif';
 for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){const x=gx(f,w);g.beginPath();g.moveTo(x,10);g.lineTo(x,h-24);g.stroke();g.textAlign='center';g.fillText(f>=1000?f/1000+'k':f,x,h-8)}
 for(let d=ymin;d<=ymax;d+=10){const y=gy(d);g.beginPath();g.moveTo(46,y);g.lineTo(w-14,y);g.stroke();g.textAlign='right';g.fillText(d+' dB',42,y+4)}
 for(const [k,m] of L){g.strokeStyle=COL[k];g.lineWidth=1.6;g.beginPath();m.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke()}}

function saveRow(){const c=C(),i=c.slots.findIndex(s=>s&&A.D.dsp.presets.some(p=>p.id===s.id)&&A.D.dsp.cur===s.id),n=i>=0?i:Math.max(0,c.slots.findIndex(s=>!s));
 return`<div class="row" style="margin:0 0 12px;align-items:center"><button class="big" data-c="toslot" data-i="${n}">${i>=0?'Salva di nuovo e attiva (slot '+(n+1)+')':'Salva e attiva la correzione'}</button><span class="note" style="margin:0">Il voto cambia mentre provi curve diverse: salva quando ti piace.</span></div>${!(c.mics[0]&&c.mics[0].pts)?'<p class="warnline">⚠ Manca il file di calibrazione del microfono: puoi salvare lo stesso, ma la correzione non compensa il microfono. <button class="sm" data-c="step" data-s="mic">Caricalo</button></p>':''}`}
function vFil(){const c=C();if(!M||!measured().length)return'<div class="panel"><p class="empty">Prima fai almeno una misura.</p></div>';
 if(!R)R=compute();const gl=liveCG();if(!gl.some(g=>g.id===selG))selG=gl[0].id;
 const grp=c.groups[c.same&&selG!=='sub'?'fr':selG],ks=cgFind(selG).ch.filter(k=>R.ch[k]);
 const cp=A.curPreset();
 const S=CAL.summary(R),tb=[['curve','1 · Curva e incroci'],['room','2 · Livelli, ritardi e consigli'],['check','3 · Prima e dopo']];
 return`<div class="sumline"><b class="tc">${S.scoreBefore} → ${S.scoreAfter}</b> voto della stanza (calcolato) <button data-c="goesp" class="sm">dettagli</button></div>${saveRow()}${slotBar()}
 <div class="ftabs ftab-${filTab}"><div class="tabbar" role="tablist">${tb.map(([k,l])=>`<button role="tab" aria-selected="${filTab===k}" class="${filTab===k?'act':''}" data-c="ftab" data-v="${k}">${l}</button>`).join('')}</div>
 <div class="filg"><div class="panel graphp"><h3>Curva obiettivo · ${esc(cgFind(selG).name)}<span class="tc" id="cfTip"></span></h3>
  <canvas id="cfGraph" class="fgraph" aria-label="Risposta misurata, obiettivo e risultato"></canvas>
  ${view.time?'<canvas id="cfTime" class="tgraph" aria-label="Risposta al gradino"></canvas>':''}
  <div class="leg">${ks.map(k=>`<span><i class="sw" style="background:${COL[k]}"></i> ${NAMES[k]}</span>`).join('')}<span><i class="sw" style="background:#ffcf5c"></i> obiettivo</span><span>linea sottile: misura · linea spessa: dopo la correzione</span><span><i class="sw" style="background:rgba(255,77,77,.5)"></i> non corretto (tende)</span></div>
  <p class="note">Trascina i punti gialli per modificare la curva · doppio clic per aggiungere o togliere un punto · trascina le maniglie rosse per decidere da dove a dove correggere.${msg?` <span>${esc(msg)}</span>`:''}</p></div>
 <div class="side2">
  <div class="panel adv"><h3>Gruppi di canali</h3>${gl.map(g=>`<button class="grpb ${g.id===selG?'cur':''}" data-c="grp" data-v="${g.id}">${esc(g.name)}<small>${g.ch.filter(k=>R.ch[k]).map(k=>A.LBL[k]).join(' ')}</small></button>`).join('')}
   <label class="chk"><input type="checkbox" data-v="same"${c.same?' checked':''}> Stessa curva per tutti i diffusori (non il sub)</label>
   <label class="chk"><input type="checkbox" data-v="perch"${c.perCh?' checked':''}> Una curva per ogni cassa (L e R separati)</label>
   <p class="note">Ogni cassa viene sempre misurata da sola e ha i suoi filtri nel DSP: sinistra e destra hanno già correzioni diverse. Il gruppo (es. L + R) decide solo la <b>curva obiettivo</b> da raggiungere. Con la casella qui sopra puoi dare una curva diversa anche a ogni cassa.</p></div>
  <div class="panel"><h3>Curva di riferimento</h3><select data-v="base">${Object.entries(CAL.TARGETS).map(([k,t])=>`<option value="${k}"${grp.base===k?' selected':''}>${esc(t.name)}</option>`).join('')}${grp.base==='custom'?'<option value="custom" selected>Modificata a mano</option>':''}${(A.D.myCurves||[]).length?`<optgroup label="Le tue curve">${A.D.myCurves.map((m,i)=>`<option value="my:${i}">★ ${esc(m.name)}</option>`).join('')}</optgroup>`:''}</select>
   <div class="row mycv" style="align-items:center"><input id="cvName" placeholder="nome della curva" maxlength="30" style="flex:1;min-width:120px"><button class="sm" data-c="cvsave">Salva la curva</button><button class="sm" data-c="cvimp">Importa</button><button class="sm" data-c="cvexp">Esporta</button></div>
   ${(A.D.myCurves||[]).length?`<div class="mycl">${A.D.myCurves.map((m,i)=>`<span>★ ${esc(m.name)} <button class="sm x" data-c="cvdel" data-i="${i}" aria-label="Elimina ${esc(m.name)}">×</button></span>`).join('')}</div>`:''}
   <div class="row adv"><button class="sm" data-c="undo"${(undo[gKey()]||[]).length?'':' disabled'}>↶ Annulla</button><button class="sm" data-c="redo"${(redo[gKey()]||[]).length?'':' disabled'}>↷ Ripeti</button><button class="sm" data-c="treset">Ripristina</button></div><div class="row adv"><button class="sm" data-c="tgall">Applica a tutti i gruppi</button><button class="sm" data-c="chi" data-v="300">Solo bassi (≤300 Hz)</button><button class="sm" data-c="chi" data-v="500">Solo bassi (≤500 Hz)</button><button class="sm" data-c="chi" data-v="0">Tutta la gamma</button><button class="sm" data-c="cauto">Tende automatiche</button>${selG!=='sub'?'<button class="sm" data-c="tfit">Adatta i bassi al diffusore</button>':''}</div>
   <div class="f2c adv shapeb"><div><label class="lbl">Rinforzo bassi (dB sotto 100 Hz)</label><input type="number" min="0" max="10" step="0.5" value="${c.shape?c.shape.b:3}" id="shB"></div><div><label class="lbl">Inclinazione alti (dB/ottava sopra 1 kHz)</label><input type="number" min="-3" max="1" step="0.25" value="${c.shape?c.shape.t:-0.5}" id="shT"></div></div>
   <div class="row adv"><button class="sm" data-c="shape">Crea la curva con questi valori</button></div>
   <p class="note">La linea spessa segue la curva solo tra le tende rosse e può alzare al massimo di ${c.maxBoost} dB: fuori dalle tende, o dove la cassa non arriva, resta uguale alla misura. Con i bassi al sub, sotto l\'incrocio lavora la curva del gruppo Subwoofer.</p>
   <p class="note"><b>Sopra gli 8 kHz la correzione è dolce</b>: lassù basta spostare il microfono di pochi centimetri per cambiare picchi e buchi, quindi segue solo l\'andamento generale (media su 1/3–1/2 ottava, il punto 1 pesa di più, conta il suono diretto della cassa e non le riflessioni), alza al massimo 3 dB e abbassa al massimo 6 dB. Così non insegue riflessioni di pochi millimetri e non affatica i tweeter.</p>${/^x/.test(grp.base)?'<p class="note">Curva X (SMPTE ST 202): piatta fino a 2 kHz, poi −3 dB per ottava, come si tarano gli impianti dei cinema. In casa di solito rende gli alti spenti: prova «Musica» o «Automatica».</p>':grp.base==='auto'?'<p class="note">Automatica: bassi come «Musica», alti che seguono la discesa naturale delle tue casse (media dei punti misurati).</p>':''}</div>
  <div class="panel"><h3>Gestione dei bassi</h3><label class="chk" style="margin-top:0"><input type="checkbox" data-v="bm"${c.bm.on?' checked':''}> Bassi dei diffusori al subwoofer</label>
   <label class="lbl">Incrocio generale (Hz)</label><select data-v="xo">${[40,50,60,70,80,90,100,110,120,150].map(f=>`<option${f===c.bm.xover?' selected':''}>${f}</option>`).join('')}</select>
   ${c.bm.on?`<div class="adv"><label class="lbl">Incrocio di ogni gruppo</label><div class="xog">${liveGroups().filter(g=>g.id!=='sub').map(g=>{const v=(c.bmx||{})[g.id];const rc=R&&R.xoRec?R.xoRec[g.id]:null;return`<span>${esc(g.name)}${rc?`<small class="tc xrec"> · consigliato ${rc} Hz</small>`:''}</span><select data-bmx="${g.id}" aria-label="Incrocio ${esc(g.name)}"><option value="g"${v==null?' selected':''}>Generale (${c.bm.xover})</option>${[40,50,60,70,80,90,100,110,120,150].map(f=>`<option value="${f}"${v===f?' selected':''}>${f} Hz</option>`).join('')}<option value="large"${v==='large'?' selected':''}>Grande, nessun taglio</option></select>`}).join('')}</div>${R&&R.xoRec&&Object.keys(R.xoRec).length?`<div class="row"><button class="sm" data-c="xorec">Usa gli incroci consigliati</button><button class="sm" data-c="bmreset">Ripristina i valori calcolati</button></div>`:''}<p class="note">Casse piccole (es. surround) con incrocio più alto, casse grandi più basso o "Grande". Il consigliato è calcolato dalle tue misure: dove la cassa scende di 6 dB sotto i medi, più un margine.</p></div>`:''}
   <div class="f2c"><div><label class="lbl">Livello LFE (dB)</label><input type="number" min="0" max="15" step="0.5" value="${c.subOffset}" data-v="subo"></div>
   <div><label class="lbl">Bassi reindirizzati (dB)</label><input type="number" min="-10" max="10" step="0.5" value="${c.bassTrim}" data-v="basst"></div></div>
   <p class="note">LFE +10 = standard dei film: il canale LFE è registrato 10 dB più basso degli altri. Bassi reindirizzati 0 = al livello delle casse; alzali se vuoi più bassi.${R&&R.ch[3]?` Il «Livello» del sub che vedi in Livelli e nel DSP (${(R.ch[3].trim>0?'+':'')+R.ch[3].trim.toFixed(1)} dB) è già calcolato per arrivare a questo valore.`:''}</p>
   ${R.sub?`<div class="adv"><label class="lbl">Ritocco del sub all'incrocio</label><div class="f2c"><div><label class="lbl" style="margin-top:0">Ritardo in più (ms)</label><input type="number" min="-10" max="10" step="0.25" value="${+c.subNudge||0}" data-v="subn"></div><div><label class="chk" style="margin-top:22px"><input type="checkbox" data-v="subf"${c.subFlip?' checked':''}> Inverti la fase del sub</label></div></div>
   <p class="note">Calcolato: ${(R.sub.auto||R.sub).delayMs.toFixed(2)} ms${(R.sub.auto||R.sub).invert?', fase invertita':''}. Ora: ${R.sub.delayMs.toFixed(2)} ms${R.sub.invert?', fase invertita':''}, rispetto al sinistro${R.ch[3]&&R.ch[0]?`: nel DSP il sub ha ${(R.ch[0].delay||0).toFixed(2)} + ${R.sub.delayMs.toFixed(2)} = ${(R.ch[3].delay||0).toFixed(2)} ms`:''}. Il grafico dei bassi e il voto si aggiornano subito: se il buco all'incrocio peggiora, torna a 0.</p></div>`:''}
   <label class="chk"><input type="checkbox" data-v="art"${c.art.on?' checked':''}> Bassi attivi: altre casse aiutano il sub</label>
   ${c.art.on||extraSubs().length?`<label class="chk"><input type="checkbox" data-v="mimo"${c.art.mimo!==false?' checked':''}> Filtri MIMO dei bassi (un FIR per ogni cassa di supporto, calcolato su tutti i punti)</label>`:''}
   ${c.bm.on?artChBox():''}
   ${c.art.on?`<div class="f2c"><div><label class="lbl">Casse che aiutano il sub</label><select data-v="artset"><option value="front"${c.art.set==='front'?' selected':''}>Frontali L e R</option><option value="all"${c.art.set==='all'?' selected':''}>Tutte le casse</option></select></div><div><label class="lbl">Protezione (passa-alto)</label><select data-v="arthp">${[30,40,50,60].map(v=>`<option value="${v}"${(+c.art.hp||40)===v?' selected':''}>${v} Hz</option>`).join('')}</select></div></div>`:''}
   <p class="note">Il segnale del sub esce anche da altre casse, con livello, ritardo e polarità calcolati sulle misure di tutti i punti: le onde stazionarie della stanza si compensano, i bassi diventano più uguali tra i posti e il rimbombo dura meno. Serve misurare più punti, meglio se distanti (divano, letto, sala).</p>${artBox()}${R.sub?`<p class="note">Controllo dei bassi su ${measured().length} punti: sub ${R.sub.delayMs>=0?'ritardato':'anticipato'} di ${Math.abs(R.sub.delayMs).toFixed(1)} ms${R.sub.invert?', fase invertita':''}. All'incrocio la somma guadagna ${Math.max(0,R.sub.gainDb).toFixed(1)} dB e la differenza tra i posti passa da ${R.sub.spreadBefore.toFixed(1)} a ${R.sub.spreadDb.toFixed(1)} dB.</p>`:''}</div>
  <div class="panel adv"><h3>Correzione</h3><select data-v="mode">${Object.entries(MODES).map(([k,n])=>`<option value="${k}"${c.mode===k?' selected':''}>${esc(n)}</option>`).join('')}</select>
   <label class="lbl">Intensità della correzione</label><select data-v="intens">${[['soft','Delicata: rispetta di più il suono delle casse'],['normal','Normale'],['strong','Decisa: corregge di più']].map(([v,n])=>`<option value="${v}"${(c.intensity||'normal')===v?' selected':''}>${n}</option>`).join('')}</select>
   <p class="note">Sotto i 300 Hz (rimbombi della stanza) la correzione è sempre piena; l'intensità cambia quanto si interviene sopra i 500 Hz.</p>
   <div class="f2c"><div><label class="lbl">Aumento max (dB)</label><input type="number" min="0" max="9" step="0.5" value="${c.maxBoost}" data-v="mb"></div><div><label class="lbl">Taglio max (dB)</label><input type="number" min="3" max="20" step="1" value="${c.maxCut}" data-v="mc"></div></div>
   ${c.mode==='mix'?`<div class="f2c"><div><label class="lbl">Fase corretta fino a (Hz)</label><input type="number" min="80" max="1000" step="10" value="${c.fMix}" data-v="fmix"></div><div><label class="lbl">Ritardo aggiunto</label><select data-v="pre">${[512,1024,2048].map(n=>`<option value="${n}"${c.pre===n?' selected':''}>${Math.round(n/R.fs*1000)} ms</option>`).join('')}</select></div></div>
   <p class="note">La fase mista aggiunge ${Math.round(c.pre/R.fs*1000)} ms di ritardo: in VLC sposta l'audio di −${(c.pre/R.fs).toFixed(3)} s in più.</p>`:''}</div>
  <div class="panel adv"><h3>Vista</h3><div class="chks">${[['meas','Misura (media)'],['spread','Dispersione tra i punti'],['target','Obiettivo'],['pred','Dopo la correzione'],['curtain','Tende'],['snap','Istantanea'],['time','Risposta al gradino']].map(([k,l])=>`<label class="chk" style="margin:0"><input type="checkbox" data-view="${k}"${view[k]?' checked':''}> ${l}</label>`).join('')}</div>
   <div class="row"><button class="sm" data-c="snap">Scatta istantanea</button></div></div>
  <div class="panel t-room"><h3>Risultato</h3>${(R.warn||[]).map(w=>`<p class="note bad">⚠ ${esc(w)}</p>`).join('')}<table><thead><tr><th>Canale</th><th class="n">Livello</th><th class="n">Ritardo</th><th class="n">Diff. distanza</th></tr></thead><tbody>${Object.entries(R.ch).map(([k,r])=>`<tr><td>${A.LBL[k]}</td><td class="n tc">${r.trim>0?'+':''}${r.trim}</td><td class="n tc">${r.delay} ms</td><td class="n tc">${r.dist!=null?(r.dist>0?'+':'')+r.dist+' cm':'—'}</td></tr>`).join('')}</tbody></table><p class="note">Diff. distanza: di quanto ogni cassa è più vicina (−) a te rispetto alla più lontana, misurato al punto 1. I ritardi la compensano.</p></div>
</div></div><div class="t-room">${roomPanel()}</div><div class="t-check"><div class="row" style="margin:0 0 10px"><button class="pri" data-c="saveimg">Salva immagine del risultato</button><button data-c="copyimg" title="Copia il grafico prima/dopo negli appunti, con la firma RoomCurve">Copia grafico</button></div>${allPanel()}${decayPanel()}</div></div>${navBtnsInline()}`}
function navBtnsInline(){return''}
/* ---------- risultato in parole semplici, con un voto da 0 a 100 ---------- */
function sumHtml(s,meta,live){if(!s)return'';const f=v=>(Math.round(v*10)/10).toFixed(1),L=[];
 if(s.accBefore!=null&&s.accAfter!=null)L.push(`Precisione rispetto alla curva: da ±${f(s.accBefore)} a <b>±${f(s.accAfter)} dB</b>`);
 if(s.bassBefore!=null&&s.bassAfter!=null)L.push(`Picchi e buchi dei bassi: da ${f(s.bassBefore)} a <b>${f(s.bassAfter)} dB</b>`);
 if(s.seatsBefore!=null)L.push(`Differenza dei bassi tra i posti: da ${f(s.seatsBefore)} a <b>${f(s.seatsAfter)} dB</b>`);
 if(s.edtBefore!=null)L.push(`Rimbombo dei bassi: da ${s.edtBefore} a <b>${s.edtAfter} ms</b>`);
 if(s.voiceBefore!=null&&s.voiceAfter!=null&&s.voiceBefore-s.voiceAfter>=0.3)L.push(`Voce più chiara: scostamento da ±${f(s.voiceBefore)} a <b>±${f(s.voiceAfter)} dB</b> tra 300 Hz e 4 kHz`);
 L.push(`<b>${s.n} canali allineati</b>: livelli pareggiati e ritardi compensati (fino a ${f(s.maxDelay)} ms)`);
 const col=s.scoreAfter>=80?'var(--ok)':s.scoreAfter>=60?'var(--cue)':'var(--red)';
 return`<div class="sumbox"><div class="score" style="border-color:${col}">${s.scoreAfter}<small>su 100</small></div><h4>Voto della stanza: da ${s.scoreBefore} a ${s.scoreAfter} su 100${meta&&meta.date?` <small class="note">· ${esc(new Date(meta.date).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}</small>`:''}</h4><ul>${L.map(x=>`<li>${x}</li>`).join('')}</ul>
  <div class="sumver">${meta&&meta.measured?`<span>Voto misurato con il microfono: <b>${meta.measured.score}</b> su 100 <small class="note">· ${esc(new Date(meta.measured.date).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}</small></span>`:'<span class="note">Il voto qui sopra è calcolato. Dopo il salvataggio verificalo con il microfono.</span>'}<button class="sm" data-${live?'c':'a'}="${live?'verify':'quick-verify'}">Verifica con il microfono</button></div></div>`}
window.__sumHtml=sumHtml;
const gKey=()=>C().same&&selG!=='sub'?'fr':selG;
/* ---------- tutte le casse insieme (come "All SPL" di REW) ---------- */
const av={sm:6,what:'both',pt:'avg',norm:false,hide:[]};
function allPanel(){if(!R)return'';const c=C(),ks=Object.keys(R.ch).map(Number),pts=measured();
 const o=(v,l,cur)=>`<option value="${v}"${String(cur)===String(v)?' selected':''}>${l}</option>`;
 return`<div class="panel allp adv"><h3>Tutte le casse · risposta in frequenza</h3>
  <div class="row avrow"><label class="lbl">Mostra</label><select data-av="what">${o('meas','Misura (prima della correzione)',av.what)}${o('pred','Dopo la correzione',av.what)}${o('both','Prima e dopo',av.what)}${M&&M.verify?o('ver','Verifica: calcolata e misurata',av.what):''}</select>
   <label class="lbl">Punto</label><select data-av="pt">${o('avg','Media di tutti i punti',av.pt)}${pts.map(i=>o(i,'Punto '+(i+1)+' · '+window.RCPtName(ARR[C().arr].pts[i]),av.pt)).join('')}</select>
   <label class="lbl">Smussatura</label><select data-av="sm">${[[1,'1/1 ottava'],[3,'1/3 ottava'],[6,'1/6 ottava'],[12,'1/12 ottava'],[24,'1/24 ottava'],[48,'1/48 ottava']].map(([v,l])=>o(v,l,av.sm)).join('')}</select>
   <label class="chk" style="margin:0"><input type="checkbox" data-av="norm"${av.norm?' checked':''}> Allinea i livelli (confronta solo la forma)</label></div>
  <canvas id="cfAll" class="agraph" aria-label="Risposte in frequenza di tutte le casse"></canvas>
  <div class="leg">${ks.map(k=>`<button class="sm avk${av.hide.includes(k)?'':' act'}" data-c="avk" data-k="${k}"><i class="sw" style="background:${COL[k]}"></i> ${A.LBL[k]}</button>`).join('')}<span>${av.what==='ver'?'linea sottile: calcolata · linea spessa: misurata con la correzione (punto 1)':(av.what==='meas'?'linea: prima della correzione':`linea sottile: prima · linea spessa: dopo la correzione (con i livelli; il sub più alto di ${(+c.subOffset||0)>0?'+':''}${(+c.subOffset||0)} dB, il «Livello LFE»)`)+(av.what!=='meas'&&av.pt==='avg'?' · fascia: i singoli punti dopo la correzione':'')}</span></div>
  <p class="note">Tocca il nome di una cassa per nasconderla o mostrarla. "Dopo la correzione" è la risposta prevista dal calcolo sulla media dei punti, per questo è così liscia: la fascia colorata mostra quanto cambia da un posto all'altro. Il suono vero lo dice la Misura di verifica.</p>
  <div class="row" style="align-items:center"><button data-c="verify"${busy?' disabled':''}>Misura di verifica</button><span class="note" style="margin:0">Salva e attiva prima la calibrazione in uno slot, metti il microfono sul <b>punto 1</b> e avvia la correzione: ogni cassa viene rimisurata passando dalla correzione, come un film.${M&&M.verify?` Ultima verifica: ${new Date(M.verify.date).toLocaleString()}.`:''}</span></div>
  ${av.what==='ver'&&M&&M.verify?`<p class="note" id="avDev">${verDev()}</p>`:''}</div>`}
function verDev(){if(!R||!M||!M.verify)return'';const p0=M.positions[0];const out=[];for(const k of Object.keys(M.verify.ch).map(Number)){const r=R.ch[k];if(!r||!r.corr||!p0||!p0.ch[k])continue;
 const pr=CAL.smooth(p0.ch[k].mag,6).map((x,i)=>x+r.corr[i]+(r.trim||0)),me=CAL.smooth(M.verify.ch[k].mag,6);let s=0,n=0;
 const lo=k===3?30:150,hi=k===3?120:8000;GRID.forEach((f,i)=>{if(f>=lo&&f<=hi){s+=Math.abs(me[i]-pr[i]);n++}});
 const lv=k===3?CAL.bandMean(me,40,80)-CAL.bandMean(pr,40,80):CAL.bandMean(me,500,2000)-CAL.bandMean(pr,500,2000);
 out.push(`<span>${A.LBL[k]}: scarto medio ${(s/Math.max(1,n)).toFixed(1)} dB, livello ${lv>=0?'+':''}${lv.toFixed(1)} dB</span>`)}
 return out.length?'<span>Misurata rispetto a calcolata (punto 1):</span> '+out.join(' · ')+' <span>Sotto i 2 dB di scarto la correzione lavora come previsto.</span>':''}
// bassi su tutti i punti: prima (solo il sub 1, grigio) e dopo (tutti i sub / casse di supporto e la correzione, colorati)
function drawBass(){const cv=$('#bassGraph');if(!cv||!R||!R.art||!R.art.comb||!M)return;const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const fs=R.fs,xo=C().bm.on?C().bm.xover:90,lpc=DSP.biquadCoefs('lowpass',xo,DSP.BW_DB,0,fs),LP=GRID.map(f=>{const[a,b]=DSP.biquadH(lpc,f,fs);return 20*Math.log10(Math.hypot(a,b)*Math.hypot(a,b)+1e-12)});
 const corr=R.ch[3]&&R.ch[3].corr?R.ch[3].corr:GRID.map(()=>0),idx=GRID.map((f,i)=>i).filter(i=>GRID[i]>=20&&GRID[i]<=200);
 const bef=[],aft=[];M.positions.forEach((p,i)=>{if(!p||!p.ch[3]||!R.art.comb[i])return;bef.push(CAL.smooth(p.ch[3].mag,12).map((v,j)=>v+LP[j]));aft.push(CAL.smooth(R.art.comb[i].mag,12).map((v,j)=>v+LP[j]+corr[j]))});
 const norm=L=>{const m=L.flatMap(a=>idx.filter(i=>GRID[i]>=30&&GRID[i]<=80).map(i=>a[i]));const mu=m.reduce((x,y)=>x+y,0)/Math.max(1,m.length);return L.map(a=>a.map(v=>v-mu))};
 const B=norm(bef),Af=norm(aft),L=46,Rr=12,T=12,Bm=26,ymin=-24,ymax=12,x=f=>L+(Math.log10(f/20)/1)*(w-L-Rr),y=d=>T+(ymax-Math.max(ymin,Math.min(ymax,d)))/(ymax-ymin)*(h-T-Bm);
 g.fillStyle='#0b0d10';g.fillRect(0,0,w,h);g.font='11px IBM Plex Mono, monospace';g.fillStyle='#8e98a5';g.strokeStyle='#20262d';
 for(let d=ymin;d<=ymax;d+=6){g.beginPath();g.moveTo(L,y(d));g.lineTo(w-Rr,y(d));g.stroke();g.textAlign='right';g.fillText((d>0?'+':'')+d,L-6,y(d)+4)}
 g.textAlign='center';for(const f of [20,30,40,50,60,80,100,150,200]){g.beginPath();g.moveTo(x(f),T);g.lineTo(x(f),h-Bm);g.stroke();g.fillText(String(f),x(f),h-8)}
 const line=(a,col,wd)=>{g.strokeStyle=col;g.lineWidth=wd;g.beginPath();idx.forEach((i,j)=>{const X=x(GRID[i]),Y=y(a[i]);j?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke()};
 B.forEach(a=>line(a,'rgba(160,168,178,.55)',1.2));Af.forEach(a=>line(a,'#3fcf8e',1.8));
 // bassi misurati attraverso la correzione (verifica), allineati come la previsione
 const V=M.vbass?Object.values(M.vbass).map(v=>CAL.smooth(v.mag,12)):[];if(V.length)norm(V).forEach(a=>line(a,'#4c9be8',2.4));
 g.textAlign='left';g.fillStyle='#a0a8b2';g.fillText('prima',L+8,T+12);g.fillStyle='#3fcf8e';g.fillText('dopo',L+8,T+26);if(V.length){g.fillStyle='#4c9be8';g.fillText('misurato',L+8,T+40)}}
// decadimento dei bassi nel tempo: le righe che restano alte sono risonanze della stanza
let dec={k:null,pt:0};
function decayPanel(){const chs=Object.keys(R.ch).map(Number).filter(k=>M.positions.some(p=>p&&p.ch[k]&&p.ch[k].ir));if(!chs.length)return'';if(dec.k==null||!chs.includes(dec.k))dec.k=chs.includes(3)?3:chs[0];
 const pts=M.positions.map((p,i)=>p&&p.ch[dec.k]&&p.ch[dec.k].ir?i:-1).filter(i=>i>=0);if(!pts.includes(dec.pt))dec.pt=pts[0];
 const gm=A.D.geo&&A.D.geo.room,modes=gm?CAL.roomModes(gm.L,gm.W,gm.H,300):[];
 return`<div class="panel"><h3>Decadimento dei bassi</h3><div class="row decsel" style="margin:0 0 8px"><select data-dec="k" aria-label="Cassa">${chs.map(k=>`<option value="${k}"${k===dec.k?' selected':''}>${A.LBL[k]}</option>`).join('')}</select><select data-dec="pt" aria-label="Punto">${pts.map(i=>`<option value="${i}"${i===dec.pt?' selected':''}>Punto ${i+1}</option>`).join('')}</select></div>
  <canvas id="cfDec" height="260" style="width:100%;height:260px;display:block" aria-label="Decadimento dei bassi"></canvas><p class="note tc" id="decLeg" style="margin:2px 0 0"></p>
  <p class="note">Ogni riga è lo spettro 30 ms dopo la precedente (dalla più chiara alla più scura). Dove le righe restano alte a lungo c'è una risonanza della stanza: l'EQ, i bassi MIMO o un pannello la accorciano. Se tutto cala insieme è il normale riverbero.${modes.length?' Le tacche gialle sono le risonanze calcolate dalle misure della stanza.':''}</p></div>`}
function drawDecay(){const cv=$('#cfDec');if(!cv||dec.k==null)return;const p=M.positions[dec.pt],m=p&&p.ch[dec.k];if(!m||!m.ir)return;
 const w=cv.width=cv.clientWidth*devicePixelRatio,h=cv.height=260*devicePixelRatio,g=cv.getContext('2d');g.scale(devicePixelRatio,devicePixelRatio);const W=w/devicePixelRatio,H=260;
 let wf;try{wf=CAL.waterfall(CAL.irDec(m.ir),M.fs,{fmax:300,slices:10})}catch(e){return}
 const x=f=>44+Math.log10(f/15)/Math.log10(300/15)*(W-56),y=d=>12+(-Math.max(-45,Math.min(5,d))+5)/50*(H-36);
 g.font='11px system-ui';g.fillStyle='#8b95a1';g.strokeStyle='#2b313b';
 for(const f of [20,30,40,50,60,80,100,150,200,300]){g.beginPath();g.moveTo(x(f),12);g.lineTo(x(f),H-24);g.stroke();g.fillText(f,x(f)-8,H-8)}
 for(let d=0;d>=-40;d-=10){g.beginPath();g.moveTo(44,y(d));g.lineTo(W-12,y(d));g.stroke();g.fillText(d+' dB',4,y(d)+4)}
 const gm=A.D.geo&&A.D.geo.room;if(gm){g.fillStyle='#d9a441';for(const md of CAL.roomModes(gm.L,gm.W,gm.H,300))g.fillRect(x(md.f)-1,12,2,8)}
 wf.slices.forEach((sl,j)=>{const a=1-j/wf.slices.length*0.85;g.strokeStyle=`rgba(${Math.round(76+150*(1-a))},${Math.round(155*a+60)},${Math.round(232*a+40)},${a})`;g.lineWidth=j?1.3:2;g.beginPath();sl.db.forEach((d,i)=>{const X=x(wf.f[i]),Y=y(d);i?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke()});
 const lg=$('#decLeg');if(lg)lg.textContent=`da 0 ms (più chiara) a ${wf.slices.at(-1).t|0} ms (più scura)`}
function drawAll(){const cv=$('#cfAll');if(!cv||!R)return;
 const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const ks=Object.keys(R.ch).map(Number).filter(k=>!av.hide.includes(k)),pt=av.pt==='avg'?null:M.positions[+av.pt];
 const raw=k=>pt&&pt.ch[k]?pt.ch[k].mag:R.ch[k].src.avg;
 const lines=[],bands=[];for(const k of ks){const r=R.ch[k],m=CAL.smooth(raw(k),av.sm);
  const ref=v=>av.norm?(k===3?CAL.bandMean(v,40,100):CAL.bandMean(v,500,2000)):0;
  if(av.what!=='pred'&&av.what!=='ver'){const o=ref(m);lines.push({k,v:m.map(x=>x-o),wd:av.what==='both'?1.1:1.8,a:av.what==='both'?.55:1})}
  if(av.what==='ver'){const vc=M.verify&&M.verify.ch[k],p0=M.positions[0];if(r.corr&&p0&&p0.ch[k]){const p=CAL.smooth(p0.ch[k].mag,av.sm).map((x,i)=>x+r.corr[i]+(r.trim||0)),o=ref(p);lines.push({k,v:p.map(x=>x-o),wd:1.1,a:.55})}
   if(vc){const q=CAL.smooth(vc.mag,av.sm),o=ref(q);lines.push({k,v:q.map(x=>x-o),wd:2,a:1})}continue}
  if(av.what!=='meas'&&r.corr){const p=m.map((x,i)=>x+r.corr[i]+(r.trim||0)),o=ref(p);lines.push({k,v:p.map(x=>x-o),wd:2,a:1});
   // fascia: ogni punto misurato con la stessa correzione (la linea è la media; i posti veri stanno dentro la fascia)
   if(!pt){const P=M.positions.filter(q=>q&&q.ch[k]).map(q=>CAL.smooth(q.ch[k].mag,av.sm).map((x,i)=>x+r.corr[i]+(r.trim||0)-o));
    if(P.length>1)bands.push({k,lo:GRID.map((_,i)=>Math.min(...P.map(a=>a[i]))),hi:GRID.map((_,i)=>Math.max(...P.map(a=>a[i])))})}}}
 let hi=-1e9;lines.forEach(l=>l.v.forEach((v,i)=>{if(GRID[i]>25&&GRID[i]<16000)hi=Math.max(hi,v)}));if(hi<-1e8)hi=0;
 const ymax=Math.ceil((hi+5)/10)*10,ymin=ymax-60,gy=d=>10+(ymax-Math.max(ymin-5,d))/(ymax-ymin)*(h-34);
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.font='11px IBM Plex Sans, sans-serif';
 for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){const x=gx(f,w);g.beginPath();g.moveTo(x,10);g.lineTo(x,h-24);g.stroke();g.textAlign='center';g.fillText(f>=1000?f/1000+'k':f,x,h-8)}
 for(let d=ymin;d<=ymax;d+=10){const y=gy(d);g.beginPath();g.moveTo(46,y);g.lineTo(w-14,y);g.stroke();g.textAlign='right';g.fillText(d+' dB',42,y+4)}
 g.save();g.beginPath();g.rect(46,10,w-60,h-34);g.clip();
 for(const b of bands){g.globalAlpha=.16;g.fillStyle=COL[b.k];g.beginPath();b.hi.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});for(let i=b.lo.length-1;i>=0;i--)g.lineTo(gx(GRID[i],w),gy(b.lo[i]));g.closePath();g.fill()}
 for(const l of lines){g.globalAlpha=l.a;g.strokeStyle=COL[l.k];g.lineWidth=l.wd;g.beginPath();l.v.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke()}
 g.restore();g.globalAlpha=1}
function snapT(){const c=C(),k=gKey(),g=c.groups[k];(undo[k]=undo[k]||[]).push(JSON.stringify({pts:g.pts,base:g.base,lo:c.groups[selG].lo,hi:c.groups[selG].hi}));if(undo[k].length>50)undo[k].shift();redo[k]=[]}
function restoreT(st){const c=C(),o=JSON.parse(st),g=c.groups[gKey()];g.pts=o.pts;g.base=o.base;c.groups[selG].lo=o.lo;c.groups[selG].hi=o.hi}
function curT(){const c=C(),g=c.groups[gKey()];return JSON.stringify({pts:g.pts,base:g.base,lo:c.groups[selG].lo,hi:c.groups[selG].hi})}

function vEsp(){const c=C();if(!M||!measured().length)return'<div class="panel"><p class="empty">Prima fai le misure.</p></div>';
 R=R||compute();
 const cp=A.curPreset(),T=window.RC_tr||((s)=>s);
 return`${sumHtml(CAL.summary(R),cp.calib&&cp.calib.measured?{measured:cp.calib.measured}:null,true)}<div class="ovg2"><div class="panel"><h3>Salva i filtri in uno slot</h3>
  <p class="note" style="margin-top:0">Puoi tenere fino a 4 calibrazioni diverse (per esempio curva X, curva X per sale piccole, fase mista) e passare dall'una all'altra al volo per confrontarle.</p>
  ${c.slots.map((s,i)=>{const ok=s&&A.D.dsp.presets.some(p=>p.id===s.id),cur=ok&&A.D.dsp.cur===s.id;return`<div class="slotrow${cur?' cur':''}"><b>Slot ${i+1}${cur?' · attivo':ok?' · salvato':' · vuoto'}</b><span>${ok?`<input class="slotnm" data-c="slotnm" data-i="${i}" value="${esc(slotName(i))}" aria-label="Nome dello slot ${i+1}" title="Scrivi un nome (es. Divano film) e premi Invio">`+'<small>'+new Date(s.date).toLocaleString('it-IT')+'</small>':'<small>vuoto</small>'}</span><button class="pri" data-c="toslot" data-i="${i}">Salva qui</button>${ok?`<button data-c="useslot" data-i="${i}"${cur?' disabled':''}>${cur?'Attivo':'Attiva'}</button>`:''}</div>`}).join('')}
  <div class="row"><button data-c="ab" class="${A.D.dsp.on?'':'warn'}">${A.D.dsp.on?'Ascolta senza correzione':'Correzione spenta · riaccendi'}</button></div></div>
 <div class="panel adv"><h3>Progetto</h3><p class="note" style="margin-top:0">Il progetto contiene misure, curve, tende e impostazioni: puoi riaprirlo e rifare i filtri senza rimisurare.</p>
  <div class="row"><button data-c="psave">Salva progetto</button><button data-c="pload">Apri progetto</button></div>
  <p class="note">${measured().length} punti misurati · ${esc(ARR[arrBase(M.arr||c.arr)]?.name||'')} · ${M.date?new Date(M.date).toLocaleString({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT'):''}</p>
  <p class="note">Dopo il salvataggio lo slot diventa un preset nella pagina DSP: lì puoi ritoccare livelli, ritardi ed EQ a mano.</p></div>
 ${histPanel()}${bkPanel()}
 <div class="panel adv"><h3>Filtri per altri programmi</h3><p class="note" style="margin-top:0">Esporta la calibrazione per usarla senza il motore di RoomCurve: FIR in WAV (JRiver, Roon, HQPlayer, convoluzione), Equalizer APO, CamillaDSP, filtri PEQ nel formato di REW, biquad per miniDSP e la tabella di livelli e ritardi.</p>
  <p class="note">${T(c.mode==='peq'?'Esporta i coefficienti biquad 5.23 per SigmaStudio / ADAU170x alla frequenza di campionamento della calibrazione.':'Modo FIR/misto: SigmaStudio esporta solo un’approssimazione PEQ; i filtri FIR originali non sono inclusi.')}</p>
  <div class="row"><button data-c="expfilt">Esporta filtri…</button><button data-c="expsigma">${T('Esporta SigmaStudio…')}</button></div></div></div>`}

/* ---------- storico dei voti e versioni precedenti ---------- */
function histPanel(){const H=(A.D.history||[]).slice(-20);if(!H.length)return'';const W=520,Hh=150,x=i=>30+i*(W-50)/Math.max(1,H.length-1),y=v=>Hh-22-(v/100)*(Hh-40);
 const ln=k=>{const P=H.map((h,i)=>h.kind===k?[x(i),y(h.score)]:null).filter(Boolean);return P.length>1?`<polyline points="${P.map(p=>p.join(',')).join(' ')}" class="l-${k}"/>`:''};
 const df=d=>new Date(d).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT'),{day:'2-digit',month:'2-digit'});
 return`<div class="panel"><h3>Storico dei voti</h3><svg viewBox="0 0 ${W} ${Hh}" class="hist" role="img" aria-label="Voti nel tempo">${[0,50,100].map(v=>`<line x1="28" x2="${W-14}" y1="${y(v)}" y2="${y(v)}"/><text x="22" y="${y(v)+4}" class="ax">${v}</text>`).join('')}${ln('cal')}${ln('ver')}
  ${H.map((h,i)=>`<circle cx="${x(i)}" cy="${y(h.score)}" r="5" class="d-${h.kind}"><title>${esc(df(h.date))} · ${h.score}</title></circle>`).join('')}${H.map((h,i)=>i%Math.ceil(H.length/6)===0?`<text x="${x(i)}" y="${Hh-6}" class="ax" text-anchor="middle">${esc(df(h.date))}</text>`:'').join('')}</svg>
  <div class="leg"><span><i class="sw" style="background:var(--ok)"></i> calcolato al salvataggio</span><span><i class="sw" style="background:var(--blue)"></i> misurato con il microfono</span></div>
  <p class="note">Rifai la verifica ogni tanto, o dopo aver spostato qualcosa: se il voto misurato scende molto, conviene ricalibrare.</p></div>`}
function bkPanel(){const B=A.D.backups||[];if(!B.length)return'';
 return`<div class="panel"><h3>Versioni precedenti</h3><p class="note" style="margin-top:0">Ogni volta che sovrascrivi uno slot, RoomCurve tiene una copia della versione di prima (le ultime 10).</p>
  ${B.map((b,i)=>`<div class="slotrow"><b>Slot ${(b.slot||0)+1}</b><span>${esc(b.name)}<small>${esc(new Date(b.date).toLocaleString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}${b.score!=null?' · voto '+b.score:''}</small></span><button data-c="bkrest" data-i="${i}">Ripristina</button></div>`).join('')}</div>`}

/* ---------- volume di riferimento come al cinema: rumore rosa a −20 dBFS su ogni canale = 85 dB SPL (manopola 7.0) ---------- */
let REF={busy:false,msg:'',meter:null};
const refSens=()=>{const m=C().mics[0]||{};return m.sens!=null?+m.sens:m.sensUser!=null?+m.sensUser:null};
async function refMeasure(){const A0=A,ks=chans().filter(k=>k!==3),out={};const m=mics[0];
 for(const k of ks){REF.msg='Misuro '+NAMES[k]+'…';paintRef();await A0.test(k);await sleep(1800);let p=0;for(let j=0;j<10;j++){p+=Math.pow(10,micLevel(m).rms/10);await sleep(200)}out[k]=10*Math.log10(p/10)}
 A0.stopTest();return out}
async function refCal(){if(REF.busy||busy)return;if(!A.E.running){A.toast('Prima avvia la correzione');return}if(!A.D.dsp.on){A.toast('Accendi la correzione (Dopo)');return}
 const D=A.D,vol0=D.vol;REF.busy=true;REF.msg='';busy=true;
 try{await openMics();D.vol=0;A.E.plain=true;await A.applyDSP();A.applyVol();await sleep(300);
  const rms=await refMeasure();let sens=refSens();
  if(sens==null){REF.meter={rms};REF.msg='Il file del microfono non ha la sensibilità: serve un fonometro per un solo canale.';return}
  refDone(rms,sens)}
 catch(e){REF.msg=errMsg(e)}
 finally{D.vol=vol0;A.E.plain=false;await A.applyDSP();A.applyVol();busy=false;REF.busy=false;paintRef(true)}}
function refDone(rms,sens){const D=A.D,spl={};for(const k in rms)spl[k]=Math.round(CAL.splOf(rms[k],sens)*10)/10;const v=Object.values(spl),avg=v.reduce((a,b)=>a+b,0)/v.length,vol=Math.round((85-avg)*10)/10;
 D.ref={vol,spl,date:new Date().toISOString(),avg:Math.round(avg*10)/10};A.save();const sp=Math.max(...v)-Math.min(...v);
 REF.msg=(vol>12?'Anche con il volume al massimo l\'impianto non arriva a 85 dB: alza il volume dell\'amplificatore e rifai la taratura. ':'Taratura fatta: 7.0 = '+(vol>0?'+':'')+vol.toFixed(1)+' dB. ')+(sp>2?'I canali differiscono di '+sp.toFixed(1)+' dB: rifai la calibrazione e poi la taratura.':'');REF.meter=null;A.renderStatus()}
// senza sensibilità nel file: il fonometro legge il centrale (o il sinistro) e da lì si ricava la sensibilità del microfono
async function refMeterPlay(){const k=chans().includes(2)?2:0;REF.meter.k=k;A.D.vol=0;A.E.plain=true;await A.applyDSP();A.applyVol();await A.test(k);REF.msg='Suona '+NAMES[k]+': leggi il fonometro (pesatura C, lento) e scrivi il valore.';paintRef(true)}
async function refMeterOk(){const v=parseFloat(($('#refSpl')||{}).value);if(!(v>40&&v<130)){A.toast('Scrivi i dB letti sul fonometro');return}
 await openMics();let p=0;for(let j=0;j<10;j++){p+=Math.pow(10,micLevel(mics[0]).rms/10);await sleep(150)}const rmsNow=10*Math.log10(p/10);A.stopTest();
 const sens=rmsNow-v+94;C().mics[0].sensUser=Math.round(sens*100)/100;const rms=REF.meter.rms;A.E.plain=false;await A.applyDSP();A.applyVol();refDone(rms,sens);paintRef(true)}
function refHtml(){const D=A.D,r=D.ref,f=v=>(v>0?'+':'')+v.toFixed(1);
 return`<p class="note" style="margin-top:0">Nei cinema il riferimento è 85 dB per canale con rumore rosa a −20 dBFS: è il <b>7.0</b> della manopola dei processori Dolby. Con la taratura il volume di RoomCurve si legge anche così, e sai quando senti un film al livello in cui è stato mixato.</p>
  ${r?`<p>Tarato il ${esc(new Date(r.date).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}: <b>7.0 = ${f(r.vol)} dB</b>. Livelli misurati al riferimento: ${Object.entries(r.spl).map(([k,v])=>`${A.LBL[k]} ${(v+r.vol).toFixed(1)}`).join(' · ')} dB.</p>
  <div class="row"><button data-r="go">Vai al 7.0</button><button data-r="cal"${REF.busy?' disabled':''}>Rifai la taratura</button></div>
  <label class="chk"><input type="checkbox" id="sFader"${D.showFader!==false?' checked':''}> Mostra il volume come manopola cinema</label>
  <p class="note">In casa molti preferiscono tra 5.5 e 6.0 (da 5 a 3,3 dB sotto il riferimento): il cinema è grande, la stanza no.</p>`
  :`<div class="row"><button class="big" data-r="cal"${REF.busy?' disabled':''}>Taratura con il microfono</button></div><p class="note">Serve: correzione avviata, microfono di misura al posto principale (lo stesso della calibrazione, con il suo file), volume del PC al 100%. Ogni cassa suona per qualche secondo.</p>`}
  ${REF.meter?`<div class="row" style="align-items:center">${REF.meter.k==null?'<button data-r="mplay">Suona il centrale per il fonometro</button>':`<input id="refSpl" type="number" min="40" max="130" step="0.1" placeholder="dB" style="width:7em"><button class="act" data-r="mok">Conferma</button>`}</div>`:''}
  <p class="note" id="refMsg">${esc(REF.msg)}</p>`}
function paintRef(full){const b=$('#refBox');if(!b)return;if(full||!b.__h){const h=refHtml();if(b.__h!==h){b.__h=h;b.innerHTML=h}}else{const m=$('#refMsg');if(m)m.textContent=REF.msg}}
window.__refBox=()=>paintRef(true);
document.addEventListener('click',async e=>{const t=e.target.closest('[data-r]');if(!t||!t.closest('#refBox'))return;const a=t.dataset.r;
 if(a==='cal')refCal();else if(a==='go'){A.D.vol=A.D.ref.vol;A.applyVol();A.save()}else if(a==='mplay')refMeterPlay();else if(a==='mok')refMeterOk();paintRef(true)});
document.addEventListener('change',e=>{if(e.target.id==='sFader'){A.D.showFader=e.target.checked;A.save();A.renderStatus()}});
window.__calVerify=()=>{window.__calGo('esp');setTimeout(()=>verify(),400)};

/* ---------- aggiornamenti leggeri ---------- */
// colore del livello del microfono: verde nella zona giusta (−45…−18 dBFS), rosso sopra (troppo alto o picchi), giallo sotto
const lvCls=l=>l.peak>-2||l.rms>-18?'r':l.rms>=-45?'g':l.rms<-60?'':'y';
const lvTxt=l=>{const T=window.RC_tr||(x=>x);return l.rms<-150?T('nessun segnale'):l.rms.toFixed(1)+' dBFS\n'+T(l.peak>-2||l.rms>-18?'troppo alto':l.rms<-45?'basso':'ok')};
function paintNoise(l){const e=$('#noiseL');if(!e)return;if(levelTest||autoVol){e.textContent='';return}const T=window.RC_tr||(x=>x);
 const v=l.rms,cls=v<-150?'':v>-50?'bad':v>-60?'warn':'ok';e.className='noisel '+cls;
 e.textContent=v<-150?'':T('Rumore di fondo (senza suono)')+': '+v.toFixed(1)+' dBFS · '+T(v>-50?'alto: spegni ventilatori e condizionatori, chiudi le finestre':v>-60?'un po\' alto: i bassi possono sporcarsi':'ok')}
function paintMeters(){for(const m of mics){const l=micLevel(m),p=clamp((l.rms+70)/70,0,1);if(m.i===0&&C().step==='vol')paintNoise(l);document.querySelectorAll(`[data-mm="${m.i}"]`).forEach(b=>{b.style.width=(p*100)+'%';b.className=lvCls(l)});document.querySelectorAll(`[data-ml="${m.i}"]`).forEach(e=>{e.textContent=lvTxt(l);e.classList.toggle('bad',lvCls(l)==='r')});
  document.querySelectorAll(`[data-mmv="${m.i}"]`).forEach(b=>{b.style.height=(p*100)+'%';b.className=lvCls(l)});if(levelTest&&m.i===0){const v=$(`[data-vm="${levelTest.ch}"]`);if(v){v.style.height=(p*100)+'%';v.className=lvCls(l)}}
  if(levelTest&&m.i===0&&!autoVol){const r=$(`[data-r="${levelTest.ch}"]`);if(r){r.textContent=lvTxt(l);r.classList.toggle('bad',lvCls(l)==='r')}}
  // durante le misure: livello in parole (troppo forte, buono, troppo basso); da fermo il rumore della stanza
  document.querySelectorAll(`[data-ms="${m.i}"]`).forEach(e=>{let c='',t;
   if(l.rms<-150)t='nessun segnale';else if(busy){if(l.peak>-3){c='r';t='Troppo forte!'}else if(l.rms>-55){c='g';t='Livello buono'}else{c='y';t='Troppo basso'}}
   else if(l.rms>-45){c='y';t='Stanza rumorosa ('+l.rms.toFixed(0)+' dBFS)'}else t='Silenzio: pronto ('+l.rms.toFixed(0)+' dBFS)';
   e.className=c;e.textContent=t})}}
function paintVol(){if(C().step!=='vol')return;document.querySelectorAll('[data-c="play"]').forEach(b=>{const on=levelTest&&levelTest.ch===+b.dataset.k;b.classList.toggle('act',!!on);b.textContent=on?'■':'▶'});const m=$('#cMsg');if(m)m.textContent=msg}
function paintMeas(){const m=$('#cMsg');if(m)m.textContent=msg;const p=$('#cProg');if(p)p.style.width=(progress*100)+'%'}
function paintFil(){const t=$('#cfTip');if(t&&msg)t.textContent=msg}

/* ---------- eventi ---------- */
document.addEventListener('click',async e=>{const t=e.target.closest('[data-c]');if(!t||!t.closest('#calView'))return;const a=t.dataset.c,c=C();
 switch(a){
  case'step':if(busy){A.toast('Aspetta la fine della misura');return}stopLevel();msg='';selPt=null;c.seen[c.step]=true;c.step=t.dataset.s;A.save();if(!['mic','vol','mis','chk'].includes(c.step))closeMics();break;
  case'chk':runCheck(+t.dataset.v);render();return;
  case'finish':if(c.express){expressFinish();return}stopLevel();msg='';c.seen[c.step]=true;c.step='fil';A.save();break;
  case'chkskip':skipCheck2();break;
  case'lay':A.D.dsp.layout=t.dataset.v;A.save();A.applyDSP();R=null;break;
  case'subn':{const s=C().subs;s.n=+t.dataset.v;s.out=(s.out||[]).slice(0,s.n-1);A.save();R=null;break}
  case'calfile':{const i=+t.dataset.i,r=await A.X.openText(['txt','cal','frd']);if(!r)return;const p=CAL.parseCal(r.text);if(p.pts.length<10){A.toast('File di calibrazione non riconosciuto');return}
   const m=c.mics[i];Object.assign(m,{pts:p.pts,sens:p.sens,serial:p.serial,file:r.name});if(/90/.test(r.name))m.orient='90';A.save();R=null;A.toast('File caricato'+(p.serial?' (n. '+p.serial+')':''));break}
  case'micadd':c.mics.push({deviceId:'',label:'',orient:'90'});closeMics();A.save();break;
  case'micdel':c.mics.splice(+t.dataset.i,1);closeMics();A.save();break;
  case'miclisten':if(mics.length)closeMics();else{try{await openMics()}catch(err){msg=errMsg(err);A.toast(A.explain(err).t)}}break;
  case'play':{const k=+t.dataset.k;if(levelTest&&levelTest.ch===k){stopLevel();return}try{await openMics()}catch(err){}startLevel(k);return}
  case'stop':cancel=true;stopLevel();return;
  case'autovol':autoVolume();return;
  case'cancel':cancel=true;return;
  case'arr':if(M&&measured().length&&M.arr&&arrBase(M.arr)!==t.dataset.v&&!confirmed(t))return;c.arr=t.dataset.v;c.cur=0;A.save();break;
  case'v3':V3.mode=t.dataset.m;if(t.dataset.y!=null){V3.yaw=+t.dataset.y;V3.pitch=+t.dataset.p}break;
  case'pt':{if(busy||dragMoved)return;const i=+t.dataset.i;if(c.step==='dis'){c.step='mis';c.cur=i;selPt=null}else if(M&&M.positions[i]){selPt=selPt===i?null:i}else{c.cur=i;selPt=null}A.save();break}
  case'remeas':if(selPt!=null){c.cur=selPt;measure(selPt);return}break;
  case'remch':if(selPt!=null&&M&&M.positions[selPt]){const k=+($('#remCh')||{}).value;measure(selPt,k);return}break;
  case'delpt':if(selPt==null||!M)return;if(!confirmed(t))return;M.positions[selPt]=null;await saveM();R=null;c.cur=selPt;msg=`Punto ${selPt+1} cancellato: misuralo di nuovo.`;selPt=null;break;
  case'meas':measure(c.cur);return;
  case'verify':verify();render();return;
  case'bmreset':{c.subOffset=10;c.bassTrim=0;c.maxBoost=3;c.maxCut=12;c.bmx={};if(R&&R.xoRec){const vals=Object.values(R.xoRec);const gen=Math.max(...vals);c.bm.xover=[40,50,60,70,80,90,100,110,120,150].includes(gen)?gen:80;for(const [g,v] of Object.entries(R.xoRec))c.bmx[g]=v===c.bm.xover?null:v}A.save();R=null;msg='Incroci, livelli dei bassi e limiti riportati ai valori calcolati';break}
  case'xorec':{if(!R||!R.xoRec)return;c.bmx=c.bmx||{};const vals=Object.values(R.xoRec);const gen=Math.max(...vals);c.bm.xover=[40,50,60,70,80,90,100,110,120,150].includes(gen)?gen:80;for(const [g,v] of Object.entries(R.xoRec))c.bmx[g]=v===c.bm.xover?null:v;A.save();R=null;msg='Incroci consigliati applicati: risalva la calibrazione nello slot.';break}
  case'avk':{const k=+t.dataset.k;av.hide=av.hide.includes(k)?av.hide.filter(x=>x!==k):[...av.hide,k];t.classList.toggle('act',!av.hide.includes(k));drawAll();return}
  case'skip':{const pts=ARR[c.arr].pts,n=pts.length;for(let j=1;j<n;j++){const i=(c.cur+j)%n;if(!M||!M.positions[i]){c.cur=i;break}}selPt=null;msg=`Punto saltato: ora il punto ${c.cur+1}.`;A.save();break}
  case'clear':if(!confirmed(t))return;M=null;R=null;await saveM();c.cur=0;msg='Misure cancellate';break;
  case'export':{const r=await A.X.saveText('misure-roomcurve.json',JSON.stringify(M));if(r)A.toast('Misure esportate');return}
  case'rew':{R=R||compute();const k=+Object.keys(R.ch)[0],sel=cgFind(selG).ch.find(x=>R.ch[x])??k,r=R.ch[sel];const txt='* RoomCurve - '+NAMES[sel]+' (media di '+measured().length+' punti)\n'+GRID.map((f,i)=>f.toFixed(2)+' '+r.meas[i].toFixed(2)).join('\n');const x=await A.X.saveText('roomcurve-'+A.LBL[sel]+'.txt',txt);if(x)A.toast('Esportato per REW');return}
  case'expfilt':{R=R||compute();if(!R){A.toast('Fai prima almeno una misura');return}if(!A.X.saveBundle){A.toast('Disponibile solo nel programma installato');return}
   const tn=(CAL.TARGETS[c.groups.fr.base]||{name:'Curva personalizzata'}).name;const x0=xoFor(0);
   const peqAlt=k=>{const r=R.ch[k];return r.src?CAL.autoPEQ(r.src.avg,r.src.opts).filters||[]:(r.peq||[])};
   const xoverOf=k=>{const x=xoFor(k===3?0:k);return typeof x==='number'?x:null};
   A.toast('Preparo i filtri…');try{const d=await window.RCRew.exportFilters(R,{mode:c.mode,target:tn,peqAlt,xover:c.bm.on&&typeof x0==='number'?x0:null,xoverOf});if(d)A.toast('Filtri esportati in '+d)}catch(err){A.toast('Errore: '+err.message)}return}
  case'expsigma':{R=R||compute();if(!R){A.toast('Fai prima almeno una misura');return}if(!A.X.saveBundle){A.toast('Disponibile solo nel programma installato');return}
   const tn=(CAL.TARGETS[c.groups.fr.base]||{name:'Curva personalizzata'}).name;const x0=xoFor(0);
   const peqAlt=k=>{const r=R.ch[k];return r.src?CAL.autoPEQ(r.src.avg,r.src.opts).filters||[]:(r.peq||[])};
   const xoverOf=k=>{const x=xoFor(k===3?0:k);return typeof x==='number'?x:null};
   A.toast('Preparo i filtri…');try{const d=await window.RCRew.exportSigmaStudio(R,{mode:c.mode,target:tn,peqAlt,xover:c.bm.on&&typeof x0==='number'?x0:null,xoverOf});if(d)A.toast((window.RC_tr||((s)=>s))('Filtri SigmaStudio esportati in')+' '+d)}catch(err){A.toast('Errore: '+err.message)}return}
  case'torew':{if(!M||!measured().length)return;if(!A.X.rewReq){A.toast('Disponibile solo nel programma installato');return}A.toast('Invio le misure a REW…');const r=await window.RCRew.sendToRew(M);A.toast(r.ok?r.n+' misure inviate a REW (con il file del microfono caricato in REW, se c\'è).':(r.msg||'Errore'));return}
  case'fromrewapi':case'fromrewwav':{if(busy)return;if(!A.X.openWavs){A.toast('Disponibile solo nel programma installato');return}
   let items=[];try{if(a==='fromrewapi'){A.toast('Leggo le misure da REW…');items=await window.RCRew.fromRewApi()}else items=await window.RCRew.fromWavFiles()}catch(err){A.toast(err.message);return}
   if(!items.length)return;const pts=ARR[c.arr].pts;
   const r=await window.RCRew.importDialog(items,{points:pts.length,pointName:i=>window.RCPtName(pts[i]),chans:chans()});if(!r||!r.items.length)return;
   await importIrs(r.items,r.opts);break}
  case'import':{const r=await A.X.openText(['json']);if(!r)return;let j;try{j=JSON.parse(r.text.replace(/^\uFEFF/,''))}catch(err){A.toast('File non leggibile: non è un file di misure di RoomCurve');return}
   // vanno bene sia le misure esportate (misure-roomcurve.json) sia un progetto (progetto-roomcurve.json, misure dentro)
   const m=j&&j.positions?j:j&&j.misure&&j.misure.positions?j.misure:null;
   if(!m||!m.positions.some(Boolean)){A.toast('In questo file non ci sono misure');return}
   M=m;if(m.arr&&ARR[arrBase(m.arr)])c.arr=arrBase(m.arr);c.cur=0;await saveM();R=null;A.save();
   A.toast(`Misure importate: ${measured().length} punti${m.arr?' · '+(ARR[arrBase(m.arr)]?.name||m.arr):''}${j.misure?' (dal progetto)':''}`);break}
  case'grp':selG=t.dataset.v;break;
  case'ftab':filTab=t.dataset.v;break;
  case'goesp':window.__calGo('esp');return;
  case'undo':{const k=gKey();if(!(undo[k]||[]).length)return;(redo[k]=redo[k]||[]).push(curT());restoreT(undo[k].pop());A.save();R=null;break}
  case'redo':{const k=gKey();if(!(redo[k]||[]).length)return;(undo[k]=undo[k]||[]).push(curT());restoreT(redo[k].pop());A.save();R=null;break}
  case'treset':{snapT();const g=c.groups[gKey()];if(g.base==='custom')g.base='music';g.pts=CAL.targetPts(g.base);c.groups[selG].lo=null;c.groups[selG].hi=null;A.save();R=null;break}
  case'tfit':{R=R||compute();const ks=cgFind(selG).ch.filter(k=>R.ch[k]);if(!ks.length)return;
   const sm=CAL.smooth(GRID.map((_,i)=>ks.reduce((a,k)=>a+R.ch[k].meas[i],0)/ks.length),3),ref=CAL.bandMean(sm,300,2000);let f3=20;for(let i=GRID.findIndex(f=>f>=200);i>0;i--)if(sm[i]<ref-6){f3=GRID[i];break}
   if(f3<=25){A.toast('Il diffusore arriva già in fondo ai bassi: curva invariata');break}snapT();
   const g=c.groups[gKey()],keep=g.pts.filter(p=>p.f>f3*1.6),k16=CAL.target(null,g.pts,f3*1.6);g.pts=[{f:20,db:Math.round(-12*Math.log2(f3/20)*10)/10},{f:Math.round(f3),db:Math.round((k16-6)*10)/10},{f:Math.round(f3*1.6),db:Math.round(k16*10)/10},...keep];g.base='custom';
   A.save();R=null;A.toast(`Curva adattata: il diffusore scende sotto ${Math.round(f3)} Hz`);break}

  case'tgall':{snapT();const src=c.groups[c.same&&selG!=='sub'?'fr':selG];for(const id of Object.keys(c.groups))if(id!==selG)c.groups[id]={...c.groups[id],base:src.base,pts:src.pts.map(p=>({...p}))};A.save();R=null;break}
  case'geosave':{const n=+(($('[data-g="slot"]')||{}).value||0);window.RCGeo.save(n);break}
  case'saveimg':case'copyimg':{const S=CAL.summary(R),cv1=$('#cfAll'),cv2=$('#cfDec'),W=1600,pad=40;
   const hs=[cv1,cv2].filter(Boolean).map(c=>Math.round(c.height*(W-pad*2)/c.width));const H=210+hs.reduce((a,b)=>a+b+30,0);
   const o=document.createElement('canvas');o.width=W;o.height=H;const g=o.getContext('2d');g.fillStyle='#15181d';g.fillRect(0,0,W,H);
   g.fillStyle='#f3f4f6';g.font='600 34px system-ui';g.fillText('RoomCurve · risultato della calibrazione',pad,62);
   g.font='20px system-ui';g.fillStyle='#98a2ae';g.fillText(new Date().toLocaleString({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')+' · '+A.D.dsp.layout+' · '+measured().length+' punti · '+(MODES[c.mode]||c.mode).split(' (')[0]+' · curva '+(CAL.TARGETS[c.groups.fr.base]||{name:'a mano'}).name.split(' (')[0],pad,98);
   g.font='600 30px system-ui';g.fillStyle='#3ccf91';const cp=A.curPreset(),mm=cp.calib&&cp.calib.measured;g.fillText('Voto della stanza: '+S.scoreBefore+' → '+S.scoreAfter+' su 100 (calcolato)'+(mm?' · '+mm.score+' misurato':''),pad,142);
   let y=170;[cv1,cv2].filter(Boolean).forEach((c,i)=>{g.drawImage(c,pad,y,W-pad*2,hs[i]);y+=hs[i]+30});
   // firma in basso a destra: chi vede il grafico su un forum sa da dove viene
   g.font='600 20px system-ui';g.fillStyle='rgba(243,244,246,.55)';g.textAlign='right';g.fillText('RoomCurve · free room correction · github.com/orlandinialle12/RoomCurve',W-pad,H-18);g.textAlign='left';
   if(t.dataset.c==='copyimg'){let ok=false;try{const blob=await new Promise(r=>o.toBlob(r,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);ok=true}catch(e){}
    if(!ok&&A.X.copyImage)ok=await A.X.copyImage(o.toDataURL('image/png')).catch(()=>false);
    A.toast(ok?'Grafico copiato: incollalo su Facebook, Discord o in un forum (Ctrl+V)':'Non riesco a copiare: usa «Salva immagine del risultato»');return}
   const r=await (A.X.saveImage?A.X.saveImage('RoomCurve-risultato.png',o.toDataURL('image/png')):Promise.resolve(false));
   if(r)A.toast('Immagine salvata');else if(!A.X.saveImage)A.toast('Disponibile solo nel programma installato');return}
  case'chi':{snapT();const v=+t.dataset.v,g=c.same&&selG!=='sub'?Object.keys(c.groups).filter(x=>x!=='sub'):[selG];for(const id of g){c.groups[id].lo=null;c.groups[id].hi=v||null}A.save();R=null;msg=v?'Correzione solo fino a '+v+' Hz: sopra resta il suono delle casse':'Correzione su tutta la gamma';break}
  case'shape':{snapT();const b=clamp(+($('#shB')||{}).value||0,0,10),tl=clamp(+($('#shT')||{}).value||0,-3,1);c.shape={b,t:tl};const g=c.groups[gKey()];
   g.pts=[[20,b],[50,b],[100,b/2],[200,b/8],[500,0],[1000,0],[2000,tl],[4000,tl*2],[8000,tl*3],[16000,tl*4],[20000,tl*4.32]].map(([f,db])=>({f,db:Math.round(db*10)/10}));g.base='custom';A.save();R=null;msg='Curva creata: bassi +'+b+' dB, alti '+tl+' dB/ottava';break}
  case'fwp':c.firstWeight=+t.dataset.v;A.save();R=null;break;
  case'cauto':{snapT();const g=c.same&&selG!=='sub'?Object.keys(c.groups).filter(x=>x!=='sub'):[selG];for(const id of g){c.groups[id].lo=null;c.groups[id].hi=null}A.save();R=null;break}
  case'snap':if(R){snap={g:selG,ch:{}};for(const k of cgFind(selG).ch)if(R.ch[k])snap.ch[k]=R.ch[k].pred.slice();view.snap=true;A.toast('Istantanea salvata: ora cambia la curva e confronta')}break;
  case'toslot':await exportSlot(+t.dataset.i);return;
  case'bkrest':await restoreBackup(+t.dataset.i);return;
  case'vbass':await verifyBass();return;
  case'cvsave':{const nm=($('#cvName')&&$('#cvName').value||'').trim();if(!nm){A.toast('Scrivi un nome per la curva');return}const G=c.groups[gKey()];const L=A.D.myCurves,i=L.findIndex(x=>x.name===nm),o={name:nm,pts:G.pts.map(p=>({f:p.f,db:p.db}))};if(i>=0)L[i]=o;else L.push(o);A.save();A.toast('Curva "'+nm+'" salvata');break}
  case'cvdel':{if(!confirmed(t))return;A.D.myCurves.splice(+t.dataset.i,1);A.save();break}
  case'cvexp':{const G=c.groups[gKey()],nm=($('#cvName')&&$('#cvName').value||'').trim()||'curva';const r=await A.X.saveText('curva-'+nm.replace(/[^\w\- ]+/g,'')+'.txt','* RoomCurve: curva obiettivo "'+nm+'" (frequenza Hz, livello dB)\n'+G.pts.map(p=>p.f+' '+p.db).join('\n'));if(r)A.toast('Curva esportata');return}
  case'cvimp':{const r=await A.X.openText(['txt','csv']);if(!r)return;let P=r.text.split(/\r?\n/).map(l=>l.trim().split(/[\s,;]+/).map(Number)).filter(a=>a.length>=2&&a[0]>=10&&a[0]<=24000&&isFinite(a[1])).map(a=>({f:Math.round(a[0]),db:Math.round(a[1]*10)/10}));
   if(P.length<2){A.toast('Nel file non ci sono punti frequenza / dB');return}P.sort((a,b)=>a.f-b.f);if(P.length>24){const st=(P.length-1)/23;P=Array.from({length:24},(_,i)=>P[Math.round(i*st)])}
   const nm=(r.name||'curva').replace(/\.[^.]+$/,'').replace(/^curva-/,'').slice(0,30);A.D.myCurves.push({name:nm,pts:P});snapT();const G=c.groups[gKey()];G.base='custom';G.pts=P.map(p=>({...p}));A.save();R=null;A.toast('Curva "'+nm+'" importata e applicata');break}
  case'vbassx':if(M){delete M.vbass;await saveM();render()}return;
  case'useslot':useSlot(+t.dataset.i);return;
  case'ab':A.D.dsp.on=!A.D.dsp.on;A.save();await A.applyDSP();A.toast(A.D.dsp.on?'Correzione accesa':'Correzione spenta: ascolti l\'impianto senza DSP');break;
  case'psave':{const r=await A.X.saveText('progetto-roomcurve.json',JSON.stringify({type:'roomcurve-project',v:2,calib:{...c,mics:c.mics.map(m=>({...m,deviceId:''}))},misure:M}));if(r)A.toast('Progetto salvato');return}
  case'pload':{const r=await A.X.openText(['json']);if(!r)return;try{const o=JSON.parse(r.text);if(!/^(roomcurve|roomcurve)-project$/.test(o.type))throw 0;const keep=c.mics;Object.assign(c,o.calib);c.mics=keep;M=o.misure;await saveM();R=null;A.save();A.toast('Progetto aperto')}catch(err){A.toast('Non è un progetto di RoomCurve')}break}
  default:return}
 render()});
function confirmed(t){if(t.dataset.ok==='1')return true;t.dataset.ok='1';const o=t.textContent;t.textContent='Sicuro? Tocca di nuovo';t.classList.add('warn');setTimeout(()=>{if(t.isConnected){t.dataset.ok='';t.textContent=o;t.classList.remove('warn')}},3500);return false}
document.addEventListener('input',e=>{const t=e.target;if(!t.closest('#calView'))return;const c=C(),v=t.dataset.v;
 if(v==='level'){c.level=+t.value;$('#cvL').textContent=c.level+' dBFS';if(levelTest)levelTest.g.gain.value=outGain(levelTest.ch);A.save()}
 else if(v==='ch'){const k=+t.dataset.k;c.chGain[k]=+t.value;const o=$(`[data-o="${k}"]`);if(o)o.textContent=(c.chGain[k]>0?'+':'')+c.chGain[k]+' dB';if(levelTest&&levelTest.ch===k)levelTest.g.gain.value=outGain(k);A.save()}
 else if(v==='w'){c.firstWeight=+t.value;$('#cwO').textContent=c.firstWeight;$('#cwN').textContent=c.firstWeight;R=null;A.save()}});
document.addEventListener('change',e=>{const t=e.target;if(t.classList&&t.classList.contains('slotnm')){const i=+t.dataset.i,s=C().slots[i],p=s&&A.D.dsp.presets.find(q=>q.id===s.id),nm=t.value.trim().slice(0,60);if(p&&nm){p.name=nm;s.name=nm;A.save();A.renderStatus();A.toast('Slot '+(i+1)+' rinominato: '+nm)}return}});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.dec&&t.closest('#calView')){dec[t.dataset.dec]=+t.value;render();return}});
document.addEventListener('change',e=>{const t=e.target;if(!t.closest||!t.closest('#calView')||!window.RCGeo||C().step!=='geo')return;if(window.RCGeo.onInput(t)){A.save();render()}});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-gu]');if(!b||!b.closest('#calView')||!window.RCGeo)return;window.RCGeo.setUnit(b.dataset.gu);render()});
document.addEventListener('change',e=>{const t=e.target;if(!t.closest('#calView'))return;const c=C(),v=t.dataset.v;
 if(t.dataset.mic!=null){const m=c.mics[+t.dataset.mic];m[t.dataset.k]=t.value;if(t.dataset.k==='deviceId')m.label=t.options[t.selectedIndex].text;closeMics();A.save();render();return}
 if(t.dataset.side!=null){c.art.sides=c.art.sides||{};c.art.sides[t.dataset.side]=t.value;A.save();render();return}
 if(t.dataset.bmx!=null){c.bmx=c.bmx||{};c.bmx[t.dataset.bmx]=t.value==='g'?null:t.value==='large'?'large':+t.value;A.save();R=null;msg='Ricalcolo…';render();return}
 if(t.dataset.ex!=null){const k=+t.dataset.ex;c.excl=t.checked?c.excl.filter(x=>x!==k):[...c.excl,k];R=null;A.save();return}
 if(t.dataset.view){view[t.dataset.view]=t.checked;render();return}
 if(t.dataset.av){const a=t.dataset.av;av[a]=a==='norm'?t.checked:a==='sm'?+t.value:t.value;if(a==='what')render();else drawAll();return}
 const grp=c.groups[c.same&&selG!=='sub'?'fr':selG];
 switch(v){
  case'same':c.same=t.checked;if(c.same)c.perCh=false;break;
  case'perch':c.perCh=t.checked;if(c.perCh)c.same=false;ensure();break;
  case'base':snapT();if(/^my:/.test(t.value)){const mc=(A.D.myCurves||[])[+t.value.slice(3)];if(!mc)return;grp.base='custom';grp.pts=mc.pts.map(p=>({...p}));A.toast('Curva '+mc.name+' applicata');break}
   grp.base=t.value;grp.pts=CAL.targetPts(t.value);if(c.same&&selG!=='sub'&&c.groups.sub){c.groups.sub.base=t.value;c.groups.sub.pts=CAL.targetPts(t.value)}break;
  case'express':c.express=t.checked;A.save();return;
  case'mimo':c.art.mimo=t.checked;mimoKey='';R=null;break;
  case'bm':c.bm.on=t.checked;break;case'xo':c.bm.xover=+t.value;break;
  case'subo':c.subOffset=clamp(+t.value,0,15);break;case'basst':c.bassTrim=clamp(+t.value,-10,10);break;case'subn':c.subNudge=clamp(+t.value||0,-10,10);R=null;break;case'subf':c.subFlip=t.checked;R=null;break;
  case'art':c.art.on=t.checked;break;case'artmode':c.art.mode=t.value;c.artMsg=null;c.artStats=null;break;case'artst':c.art.stereo=t.checked;break;
  case'vbpt':vbPt=+t.value;return;
  case'rooml':case'roomw':case'roomh':{c.room=c.room||{};const x=parseFloat(t.value);c.room[v.slice(4)]=x>1&&x<40?x:null;A.save();render();return}
  case'subout':{const s=c.subs;s.out=s.out||[];s.out[+t.dataset.j]=t.value===''?null:+t.value;break}case'artset':c.art.set=t.value;break;case'arthp':c.art.hp=+t.value;break;
  case'mode':c.mode=t.value;break;case'intens':c.intensity=t.value;break;case'mb':c.maxBoost=clamp(+t.value,0,9);break;case'mc':c.maxCut=clamp(+t.value,3,20);break;
  case'fmix':c.fMix=clamp(+t.value,80,1000);break;case'pre':c.pre=+t.value;break;
  default:return}
 A.save();R=null;msg='Ricalcolo…';render()});
window.__calState=()=>{if(!A.D)return{};const c=ensure(),tot=ARR[c.arr].pts.length,n=measured().length;
 return{imp:!!c.seen.imp,mic:!!(c.mics[0]&&c.mics[0].deviceId&&c.seen.mic),vol:Object.values(c.volRead||{}).some(v=>v!=null),chk:!!(c.check&&c.check.ok&&c.check.phase===2&&c.check.lay===A.D.dsp.layout),
  mis:n>0&&(n>=tot||!!c.seen.mis),some:n>0,fil:c.slots.some(s=>s&&A.D.dsp.presets.some(p=>p.id===s.id))}};
window.__calAutoCheck=()=>{const r=autoCheck();A.save();render();return r};
window.__calGo=st=>{if(busy){A.toast('Aspetta la fine della misura');return}const c=ensure();if(c.step!==st){stopLevel();msg='';selPt=null;c.seen[c.step]=true;c.step=st;A.save()}
 if(location.hash!=='#calibrazione')location.hash='calibrazione';else render()};
window.__calR=()=>{if(!R&&M&&A.D){ensure();R=compute()}return R};
window.__calData=k=>{if(!M||!measured().length||!A.D)return null;ensure();if(!R)R=compute();return R&&R.ch[k]?{meas:R.ch[k].meas,target:R.ch[k].target}:null};
const prevRouted=window.__routed;window.__routed=v=>{if(v==='calibrazione')render();else{stopLevel();if(!busy)closeMics();clearInterval(meterT)}prevRouted&&prevRouted(v)};
window.addEventListener('resize',()=>{if(location.hash==='#calibrazione'&&C().step==='mis')drawMeas();if(location.hash==='#calibrazione'&&C().step==='fil'){drawFil();drawAll();drawBass();if(view.time)drawTime()}});
loadM().then(()=>{if(location.hash==='#calibrazione')render()});
}
