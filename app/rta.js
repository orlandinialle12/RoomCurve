/* RoomCurve - analizzatore in tempo reale (RTA) a 1/3 d'ottava, come quello dei processori cinema.
   Rumore rosa su un canale alla volta (o niente, per ascoltare un film), microfono con il suo file di calibrazione,
   barre a 1/3 d'ottava con la curva obiettivo sovrapposta. Il rumore può passare dal DSP (per controllare la correzione)
   oppure andare diretto alla scheda (risposta della sala senza correzione). */
{
const A=window.__app,CAL=window.CinemaCal;
const {$,esc,clamp}=A;
const NAMES=['Sinistro','Destro','Centrale','Subwoofer','Surround sin.','Surround des.','Posteriore sin.','Posteriore des.'];
const BANDS=[20,25,31.5,40,50,63,80,100,125,160,200,250,315,400,500,630,800,1000,1250,1600,2000,2500,3150,4000,5000,6300,8000,10000,12500,16000,20000];
const st={ch:null,path:'dsp',level:-20,avg:'slow',hold:false,on:false,mem:null,spl:115,tgt:'cal',refSpl:85,scale:'rel',micId:null,devs:[],noise:null,noiseRun:false,
  ctx:null,src:null,gain:null,mic:null,an:null,stream:null,bars:null,peak:null,acc:null,n:0,timer:null};
const C=()=>A.D.calib||{};
let tgtInit=false;function initTgt(){if(tgtInit||!A.D)return;tgtInit=true;const r=A.D.rta;if(r&&r.tgt)st.tgt=r.tgt}
const chans=()=>A.chList();
const fmt=f=>f>=1000?(f/1000)+'k':String(f);

function pink(ctx){const n=ctx.sampleRate*4,b=ctx.createBuffer(1,n,ctx.sampleRate),d=b.getChannelData(0);let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,s=0;
 for(let i=0;i<n;i++){const w=Math.random()*2-1;b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;const p=b0+b1+b2+b3+b4+b5+b6+w*.5362;b6=w*.115926;d[i]=p;s+=p*p}
 const k=1/Math.sqrt(s/n);for(let i=0;i<n;i++)d[i]*=k;return b}

async function outCtx(){
 // percorso diretto: la scheda vera, con il motore muto. Percorso DSP: la scheda virtuale, il motore applica la correzione.
 if(st.path==='direct'){A.audio();A.stopAll();return A.AC}
 if(!st.ctx){st.ctx=new AudioContext({latencyHint:'playback'});await A.sinkCtx(st.ctx,A.D.eng.inName)}
 return st.ctx}
const calMic=()=>(C().mics||[])[0]||{};
const micId=()=>calMic().deviceId||'';
const calPts=()=>{const m=calMic();return m.pts||null};
// 3.13: apertura del microfono sicura. «Could not start audio source» (NotReadableError) vuol dire che il sistema non ha dato
// il microfono: spesso è ancora aperto dalla calibrazione o da un altro programma (REW, Zoom), oppure è stato staccato e riattaccato.
// Si libera quello della calibrazione, si riprova una volta, e se il microfono salvato non c'è più si usa quello disponibile.
const AOPT=id=>({audio:{deviceId:id?{exact:id}:undefined,echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});
async function openStream(){const id=micId(),lab=calMic().label||'';st.err=null;st.note=null;
 if(window.RCCalMicsOff)try{window.RCCalMicsOff()}catch(e){}
 let devs=[];try{devs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput')}catch(e){}
 const here=!id||devs.some(d=>d.deviceId===id);
 if(!here&&devs.length){st.note=`Il microfono scelto${lab?' «'+lab+'»':''} non è collegato: uso quello disponibile. Ricollegalo o sceglilo qui sotto.`}
 const tryOpen=async useId=>navigator.mediaDevices.getUserMedia(AOPT(useId));
 try{return await tryOpen(here?id:'')}catch(e1){
  if(e1&&(e1.name==='NotReadableError'||e1.name==='AbortError'||/could not start/i.test(e1.message||''))){await new Promise(r=>setTimeout(r,400));try{return await tryOpen(here?id:'')}catch(e2){throw micErr(e2,lab)}}
  if(e1&&(e1.name==='OverconstrainedError'||e1.name==='NotFoundError')&&id){try{const s2=await tryOpen('');st.note=`Il microfono scelto${lab?' «'+lab+'»':''} non risponde: uso quello predefinito.`;return s2}catch(e2){throw micErr(e2,lab)}}
  throw micErr(e1,lab)}}
function micErr(e,lab){const n=e&&e.name||'',m=String(e&&e.message||e||''),who=lab?`«${lab}»`:'di misura',err=new Error(m);
 if(n==='NotAllowedError'||/permission|not allowed/i.test(m))err.ui=`Il sistema non lascia usare il microfono ${who}. Su Windows: Impostazioni › Privacy e sicurezza › Microfono › attiva «Consenti alle app desktop di accedere al microfono». Su Mac: Impostazioni di Sistema › Privacy e sicurezza › Microfono › RoomCurve.`;
 else if(n==='NotFoundError'||n==='OverconstrainedError')err.ui=`Non trovo il microfono ${who}: collegalo e sceglilo qui sotto.`;
 else err.ui=`Non riesco ad aprire il microfono ${who}. Di solito è usato da un altro programma (REW, Zoom, Teams…) oppure Windows lo tiene in modo esclusivo. Chiudi gli altri programmi e riprova. Se succede ancora: in Windows, Impostazioni audio › il microfono › Proprietà › Avanzate, togli «Consenti alle applicazioni di assumere il controllo esclusivo» e scegli 48000 Hz; oppure stacca e riattacca il microfono.`;
 err.raw=m;return err}
async function micOn(ctx){
 if(st.an&&st.an.context===ctx&&st.stream&&st.stream.active)return;micOff();
 st.stream=await openStream();
 const tr=st.stream.getAudioTracks()[0];if(tr)tr.onended=()=>{if(st.on){stop();st.err='Il microfono è stato scollegato. Ricollegalo e premi di nuovo un canale.';render()}};
 st.mic=ctx.createMediaStreamSource(st.stream);st.an=ctx.createAnalyser();st.an.fftSize=32768;st.an.smoothingTimeConstant=0;st.mic.connect(st.an)}
function micOff(){if(st.stream)st.stream.getTracks().forEach(t=>t.stop());try{st.mic&&st.mic.disconnect()}catch(e){}st.stream=null;st.an=null;st.mic=null}
function noiseOff(){st.refAn=null;if(st.src){try{st.src.stop()}catch(e){}st.src.disconnect();st.src=null}if(A.E&&A.E.testSig){A.E.testSig=false;A.applyDSP()}}
// livello del microfono senza rumore di prova (mezzo secondo): serve a capire se il rumore rosa arriva davvero alla stanza
function micTotal(){if(!st.an)return -200;const N=st.an.frequencyBinCount,fs=st.an.context.sampleRate,b=new Float32Array(N);st.an.getFloatFrequencyData(b);const bw=fs/(2*N);let p=0;for(let i=Math.floor(20/bw);i<Math.min(N,Math.ceil(20000/bw));i++)p+=Math.pow(10,b[i]/10);return 10*Math.log10(p+1e-20)}
async function quietLevel(){let p=0,n=0;for(let k=0;k<6;k++){await new Promise(r=>setTimeout(r,100));const v=micTotal();if(v>-190){p+=Math.pow(10,v/10);n++}}return n?10*Math.log10(p/n):null}
async function start(ch){
 try{
  noiseOff();st.ch=ch;if(ch==null&&!st.userScale)st.scale='abs';if(ch!=null&&!st.userScale)st.scale='rel';const ctx=await outCtx();await ctx.resume();await micOn(ctx);
  st.base=null;st.noSig=false;st.rise=null;
  if(ch!=null){st.base=st.noise?10*Math.log10(st.noise.reduce((a,v)=>a+Math.pow(10,v/10),0)):await quietLevel();st.chkAt=Date.now()+1800;
   const src=ctx.createBufferSource();src.buffer=pink(ctx);src.loop=true;const g=ctx.createGain();g.gain.value=Math.pow(10,st.level/20);
   let n=src;if(ch===3){const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=120;src.connect(f);n=f}
   const m=ctx.createChannelMerger(8);try{ctx.destination.channelInterpretation='discrete'}catch(e){}n.connect(g);g.connect(m,0,A.wch(ctx,ch));m.connect(ctx.destination);src.start();st.src=src;st.gain=g;st.refAn=ctx.createAnalyser();st.refAn.fftSize=st.an.fftSize;g.connect(st.refAn);cohReset();if(A.E&&!A.E.testSig){A.E.testSig=true;A.applyDSP()}}
  st.on=true;st.acc=null;st.n=0;st.peak=null;clearInterval(st.timer);st.timer=setInterval(tick,100);render();
 }catch(e){stop();st.err=e.ui||('Analizzatore: '+e.message);render();A.toast(st.err.length>90?'Analizzatore: microfono non disponibile, leggi il messaggio':st.err)}}
async function noiseFloor(){
 if(st.noiseRun)return;st.noiseRun=true;render();
 try{const was=st.on,ch=st.ch;noiseOff();const ctx=await outCtx();await ctx.resume();await micOn(ctx);
  if(!st.timer){st.timer=setInterval(tick,100)}st.on=true;
  const saveAvg=st.avg;st.avg='inf';st.acc=null;await new Promise(r=>setTimeout(r,3500));
  st.noise=st.bars?st.bars.slice():null;st.avg=saveAvg;st.acc=null;
  if(was&&ch!=null)await start(ch);else if(!was)stop();
  A.toast('Rumore di fondo misurato');
 }catch(e){st.err=e.ui||('Analizzatore: '+e.message);A.toast('Analizzatore: microfono non disponibile')}finally{st.noiseRun=false;render()}}
/* coerenza tra rumore rosa inviato e microfono: spettri incrociati mediati (1 = il microfono sente solo il segnale di prova,
   vicino a 0 = rumore della stanza, riflessi o segnale che non arriva). Riferimento preso dal generatore, stesso contesto del microfono. */
const COH={S:null,vals:null,mean:null,tick:0};
// il sub riceve il rumore solo fino a 120 Hz: sopra non c'è niente da confrontare
function cohTop(){return st.ch===3?125:8000}
function cohReset(){COH.S=CAL.cohNew();COH.vals=null;COH.mean=null}
function cohTick(){if(!st.refAn||!st.an||st.ch==null)return;if(++COH.tick%3)return;
 // i due analizzatori hanno la stessa lunghezza: con un vettore più corto il browser dà i campioni più VECCHI, non gli ultimi
 const N=st.an.fftSize,fs=st.an.context.sampleRate,rt=new Float32Array(N),mt=new Float32Array(N);
 try{st.refAn.getFloatTimeDomainData(rt);st.an.getFloatTimeDomainData(mt)}catch(e){return}
 if(!COH.S)cohReset();
 // appena acceso il rumore i vettori sono ancora in parte vuoti: si aspetta che siano pieni
 if(!rt[0]&&!rt[1]&&!rt[2])return;
 CAL.cohAdd(COH.S,rt,mt,fs);COH.vals=CAL.cohBands(COH.S,BANDS,fs);
 const mid=COH.vals.filter((v,i)=>v!=null&&BANDS[i]>=50&&BANDS[i]<=cohTop());
 COH.mean=mid.length?mid.reduce((x,y)=>x+y,0)/mid.length:null;
 const e=$('#rtCoh');if(e)e.textContent=cohText()}
function cohText(){if(COH.mean==null||!COH.S||COH.S.n<4)return'Coerenza: misuro… (rumore rosa acceso, microfono fermo)';
 const pc=Math.round(COH.mean*100),low=BANDS.filter((f,i)=>COH.vals[i]!=null&&COH.vals[i]<0.5&&f>=50&&f<=cohTop());
 return`Coerenza segnale/microfono: ${pc}% (50 Hz–${st.ch===3?'125 Hz':'8 kHz'})${pc>=80?' · ottima, la misura è affidabile':pc>=50?' · discreta':' · bassa: rumore della stanza o segnale debole'}${low.length?' · bande deboli: '+low.map(f=>f>=1000?(f/1000)+'k':f).join(', ')+' Hz':''}`}
/* ciclo rumore rosa: ogni canale a turno, con la coerenza di ciascuno */
const CY={on:false,cancel:false,msg:''};
async function cyclePink(){if(CY.on)return;CY.on=true;CY.cancel=false;CY.msg='';render();const out=[];
 try{for(const k of chans()){if(CY.cancel)break;await start(k);cohReset();
   for(let t=0;t<40&&!CY.cancel;t++)await new Promise(r=>setTimeout(r,100));
   out.push(A.LBL[k]+' '+(COH.mean!=null?Math.round(COH.mean*100)+'%':'—'))}
  CY.msg=CY.cancel?'Ciclo interrotto.':'Ciclo finito · coerenza per canale: '+out.join(' · ')+'. Sotto il 50% controlla collegamenti, volume e rumori della stanza.'}
 catch(e){CY.msg='Ciclo non riuscito: '+e.message}
 finally{CY.on=false;stop();render()}}
function stop(){CY.cancel=true;noiseOff();st.base=null;st.noSig=false;clearInterval(st.timer);st.timer=null;st.on=false;if(st.path==='direct')A.measureEnd();micOff();render()}

/* misura: potenza per banda da 1/3 d'ottava, con correzione del microfono */
function tick(){if(!st.an)return;const N=st.an.frequencyBinCount,fs=st.an.context.sampleRate,buf=new Float32Array(N);st.an.getFloatFrequencyData(buf);
 const cal=calPts();const bw=fs/(2*N);
 const cur=BANDS.map(fc=>{const lo=fc/Math.pow(2,1/6),hi=fc*Math.pow(2,1/6);const p=CAL.bandPower(buf,bw,lo,hi);
  return 10*Math.log10(p+1e-20)-(cal?CAL.interpLog(cal,fc):0)});
 if(!st.acc||st.avg==='fast'){st.acc=cur.map(v=>Math.pow(10,v/10));st.n=1}
 else if(st.avg==='slow'){const a=0.12;st.acc=st.acc.map((p,i)=>p*(1-a)+a*Math.pow(10,cur[i]/10))}
 else{st.acc=st.acc.map((p,i)=>(p*st.n+Math.pow(10,cur[i]/10))/(st.n+1));st.n++}
 st.bars=st.acc.map(p=>10*Math.log10(p+1e-20));
 st.peak=st.hold?(st.peak?st.peak.map((v,i)=>Math.max(v,st.bars[i])):st.bars.slice()):null;
 const tot=10*Math.log10(st.acc.reduce((a,b)=>a+b,0)+1e-20);
 if(st.ch!=null&&st.base!=null&&Date.now()>st.chkAt){st.rise=tot-st.base;const was=st.noSig;st.noSig=st.rise<6;if(was!==st.noSig)sigNote()}
 cohTick();draw();const e=$('#rtSpl');if(e)e.textContent=(tot+st.spl).toFixed(1)}
function sigNote(){const e=$('#rtSig');if(!e)return;e.hidden=!st.noSig;if(st.noSig)e.textContent='Il microfono non sente il rumore rosa (solo +'+Math.max(0,st.rise).toFixed(1)+' dB rispetto al silenzio): la cassa non suona. Controlla collegamenti, volume dell\'amplificatore e che la correzione sia avviata (percorso DSP). Le barre grigie sono solo il rumore della stanza.'}

// curva personalizzata dell'RTA (punti trascinabili), salvata con le impostazioni
const RT=()=>{const D=A.D;if(!D.rta)D.rta={tgt:'cal',pts:null};return D.rta};
function basePts(id){if(id&&id!=='cal'&&id!=='custom')return CAL.targetPts(id);const c=C(),g=c.groups&&(st.ch===3?c.groups.sub:c.groups.fr);return g&&g.pts&&g.pts.length?g.pts.map(p=>({...p})):CAL.targetPts('x')}
function targetPts(){if(st.tgt==='custom'){const r=RT();if(!r.pts||r.pts.length<2)r.pts=basePts('x');return r.pts}if(st.tgt&&st.tgt!=='cal')return CAL.targetPts(st.tgt);const c=C(),g=c.groups&&(st.ch===3?c.groups.sub:c.groups.fr);return g&&g.pts&&g.pts.length?g.pts:CAL.targetPts('x')}
// curva obiettivo per banda: relativa = 0 dB a 1 kHz; assoluta = ferma al livello di riferimento (somma delle bande = dB SPL scelti), come sui processori cinema
function targetLine(abs){const tp=targetPts(),tv=BANDS.map(f=>CAL.target(null,tp,f));if(!abs){const t=CAL.target(null,tp,1000);return tv.map(v=>v-t)}const sum=10*Math.log10(tv.reduce((a,v)=>a+Math.pow(10,v/10),0));return tv.map(v=>v+st.refSpl-sum)}
const GR=window.RCGraf;
function draw(){const cv=$('#rtGraph');if(!cv)return;const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 g.fillStyle='#0b0d10';g.fillRect(0,0,w,h);const L=52,R=GR.R,T=14,B=32,bw=(w-L-R)/BANDS.length;
 const bars=st.bars,abs=st.scale==='abs',i1k=BANDS.indexOf(1000);
 const ref=abs?-st.spl:(bars?(bars[i1k-2]+bars[i1k-1]+bars[i1k]+bars[i1k+1]+bars[i1k+2])/5:0);
 const ymax=abs?110:18,ymin=abs?20:-30,gy=d=>T+(ymax-d)/(ymax-ymin)*(h-T-B);
 g.font=GR.font(w);g.fillStyle='#8e98a5';g.strokeStyle='#20262d';
 for(let d=ymin;d<=ymax;d+=abs?10:6){const y=gy(d);g.beginPath();g.moveTo(L,y);g.lineTo(w-R,y);g.stroke();g.textAlign='right';g.fillText(abs?String(d):(d>0?'+':'')+d,L-8,y+5)}
 g.textAlign='center';BANDS.forEach((f,i)=>{if(i%(w>1500?1:w>760?2:3)===0)g.fillText(fmt(f),L+bw*(i+.5),h-10)});
 // curva obiettivo
 const TL=targetLine(abs);
 g.strokeStyle=GR.C.obiettivo;g.lineWidth=2;g.setLineDash([6,4]);g.beginPath();BANDS.forEach((f,i)=>{const x=L+bw*(i+.5),y=gy(TL[i]);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([]);
 // tolleranza ±3 dB come nelle tarature cinema
 g.fillStyle='rgba(255,207,92,.07)';g.beginPath();BANDS.forEach((f,i)=>{const x=L+bw*(i+.5),y=gy(TL[i]+3);i?g.lineTo(x,y):g.moveTo(x,y)});for(let i=BANDS.length-1;i>=0;i--)g.lineTo(L+bw*(i+.5),gy(TL[i]-3));g.closePath();g.fill();
 if(st.mem){g.strokeStyle='#cfd6de';g.lineWidth=1.5;g.setLineDash([2,3]);g.beginPath();st.mem.forEach((v,i)=>{const x=L+bw*(i+.5),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([])}
 if(st.noise){g.strokeStyle='#9aa3ad';g.lineWidth=2;g.beginPath();st.noise.forEach((v,i)=>{const x=L+bw*(i+.5),y=gy(clamp(v-ref,ymin,ymax));i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.fillStyle='#9aa3ad';g.textAlign='left';g.fillText('rumore di fondo',L+6,gy(clamp(st.noise[0]-ref,ymin,ymax))-6)}
 // niente barre: lo si dice chiaramente invece di lasciare il grafico vuoto
 const msgC=t=>{g.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--mu')||'#8a94a0';g.font='600 16px system-ui,sans-serif';g.textAlign='center';t.split('\n').forEach((l,j)=>g.fillText(l,(L+w-R)/2,gy((ymin+ymax)/2)+j*22))};
 const LG=window.RC_LANG,M1=LG==='en'?'No signal from the microphone\ncheck that the measurement microphone is connected and selected below':LG==='de'?'Kein Signal vom Mikrofon\nprüfe, ob das Messmikrofon angeschlossen und unten gewählt ist':'Nessun segnale dal microfono\ncontrolla che il microfono di misura sia collegato e scelto qui sotto',
  M0=LG==='en'?'No signal: connect the measurement microphone\nand press a channel (L, R…) for pink noise, or MIC to listen':LG==='de'?'Kein Signal: schließe das Messmikrofon an\nund drücke einen Kanal (L, R…) für Rosa Rauschen oder MIC zum Zuhören':'Nessun segnale: collega il microfono di misura\ne premi un canale (L, R…) per il rumore rosa, oppure MIC per ascoltare';
 if(!bars){drawDots(g,L,bw,gy,abs);msgC(st.on?M1:M0);return}
 if(Math.max(...bars)<-95){msgC(M1)}
 bars.forEach((v,i)=>{const d=v-ref,x=L+bw*i+2,y=gy(clamp(d,ymin,ymax)),tg=TL[i],err=Math.abs(d-tg);
  const weak=st.ch!=null&&(st.noSig||(st.noise&&v<st.noise[i]+10));
  g.fillStyle=st.ch==null?'#4c9be8':weak?'#4a525d':err<=3?GR.C.dopo:err<=6?'#d9a441':'#ff5c5c';g.fillRect(x,y,bw-4,gy(ymin)-y);
  if(d>ymax){g.fillStyle='#fff';g.beginPath();g.moveTo(x+(bw-4)/2,T-2);g.lineTo(x+2,T+8);g.lineTo(x+bw-6,T+8);g.fill()}
  if(st.peak){g.fillStyle='#fff';g.fillRect(x,gy(clamp(st.peak[i]-ref,ymin,ymax))-1,bw-4,2)}});
 g.strokeStyle=GR.C.obiettivo;g.lineWidth=2;g.setLineDash([6,4]);g.beginPath();BANDS.forEach((f,i)=>{const x=L+bw*(i+.5),y=gy(TL[i]);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([]);drawDots(g,L,bw,gy,abs);
 st.rel=bars.map(v=>v-ref)}
function drawDots(g,L,bw,gy,abs){const tp=targetPts(),TL=targetLine(abs),off=TL[BANDS.indexOf(1000)]-CAL.target(null,tp,1000);st.gb={L,bw,gy,off,abs};
 g.fillStyle=GR.C.obiettivo;g.strokeStyle='#0b0d10';g.lineWidth=2;for(const p of tp){if(p.f<20||p.f>20000)continue;const x=L+bw*(3*Math.log2(p.f/20)+.5),y=gy(p.db+off);g.beginPath();g.arc(x,y,6,0,Math.PI*2);g.fill();g.stroke()}}

/* ---------- calibrazione con rumore rosa (come CSA e i tecnici dei cinema) ----------
   Rumore rosa su ogni canale, attraverso il DSP, in più posizioni del microfono; media della potenza in terzi d'ottava;
   EQ a terzi d'ottava verso la curva obiettivo (si aggiunge ai filtri dello sweep), poi misura di controllo e ritocco. */
const DSP=window.CinemaDSP;
const PK={mmm:false,mmmSecs:20,on:false,cur:null,pos:0,data:{},lo:300,hi:16000,npos:4,secs:8,lv:true,undo:null,res:{},pass:1,msg:'',cancel:false,q:3};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pinkCh=()=>chans().filter(k=>k!==3||PK.lo<100);
function tPts(k){if(st.tgt==='custom'){const r=RT();return r.pts&&r.pts.length>1?r.pts:CAL.targetPts('x')}if(st.tgt&&st.tgt!=='cal')return CAL.targetPts(st.tgt);
 const c=C(),g=c.groups&&(k===3?c.groups.sub:c.groups.fr);return g&&g.pts&&g.pts.length?g.pts:CAL.targetPts('x')}
// con i bassi al sub, ogni cassa si corregge solo sopra il suo incrocio (sotto c'è il sub) e il sub solo sotto
function xoOf(k){const p=A.curPreset();if(!p.bm||!p.bm.on||A.D.dsp.layout==='2.0')return null;const x=p.ch[k]&&p.ch[k].xo;return x==='large'?null:(typeof x==='number'&&x>=20?x:p.bm.xover)}
const bandsOf=k=>{const x=xoOf(k),p=A.curPreset(),sx=p.bm&&p.bm.on?p.bm.xover:100;return BANDS.map((f,i)=>i).filter(i=>k===3?BANDS[i]>=25&&BANDS[i]<=Math.min(100,sx*1.25):BANDS[i]>=Math.max(PK.lo,x?x*1.6:0)&&BANDS[i]<=PK.hi)};
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
// media spaziale: potenza media delle posizioni misurate, in dB
function avgDb(k){const L=PK.data[k];if(!L||!L.length)return null;return BANDS.map((_,i)=>10*Math.log10(mean(L.map(a=>a[i]))+1e-20))}
// scarto dalla curva per banda, allineato al livello del canale
function devOf(k){const m=avgDb(k);if(!m)return null;const tp=tPts(k),t=BANDS.map(f=>CAL.target(null,tp,f)),B=bandsOf(k).filter(i=>!st.noise||m[i]>st.noise[i]+10);
 const ref=B.filter(i=>k===3||(BANDS[i]>=250&&BANDS[i]<=4000));const off=mean((ref.length?ref:B).map(i=>m[i]-t[i]));
 const dev=BANDS.map((_,i)=>m[i]-t[i]-off);return{m,t,B,dev,lvl:mean(BANDS.map((_,i)=>i).filter(i=>k===3?BANDS[i]>=31.5&&BANDS[i]<=80:BANDS[i]>=500&&BANDS[i]<=2000).map(i=>m[i]-t[i]))}}
function summary(k){const d=devOf(k);if(!d||!d.B.length)return null;const e=d.B.map(i=>d.dev[i]);return{rms:Math.sqrt(mean(e.map(x=>x*x))),out:e.filter(x=>Math.abs(x)>3).length,n:e.length}}
async function pinkMeasure(){
 if(PK.on)return;const E=A.E||{};if(!E.running){A.toast('Avvia prima la correzione al passo Collega: il rumore rosa passa dal DSP');return}
 PK.on=true;PK.cancel=false;const was={avg:st.avg,path:st.path};stop();st.path='dsp';st.avg='inf';
 const fail=[];
 try{for(const k of pinkCh()){if(PK.cancel)break;PK.cur=k;PK.msg=PK.mmm?`${NAMES[k]}: muovi lentamente il microfono intorno alla testa…`:`Posizione ${PK.pos+1}: ${NAMES[k]}…`;render();await start(k);await sleep(1800);st.acc=null;st.n=0;
   // microfono in movimento (MMM): una misura lunga mentre il microfono gira intorno al posto, media continua della potenza
   const secs=PK.mmm?PK.mmmSecs:PK.secs;for(let t=0;t<secs*10&&!PK.cancel;t++){if(PK.mmm&&t%10===0){const m=$('#pkMsg');if(m)m.textContent=`${NAMES[k]}: muovi lentamente il microfono in una sfera di 30–50 cm intorno alla testa (ancora ${secs-t/10} s)`}await sleep(100)}
   if(PK.cancel)break;if(st.noSig){fail.push(A.LBL[k]);continue}
   (PK.data[k]=PK.data[k]||[]).push(st.acc.slice())}
  const fm=fail.length?` Non misurati (il microfono non sente il rumore rosa): ${fail.join(', ')}. Controlla quelle casse e ripeti la posizione.`:'';
  if(!PK.cancel&&PK.mmm){PK.pos=PK.npos;PK.msg='Misura con il microfono in movimento fatta: premi "Calcola e applica".'+fm}
  else if(!PK.cancel){PK.pos++;PK.msg=(PK.pos<PK.npos?`Posizione ${PK.pos} fatta. Sposta il microfono di 30–60 cm intorno al posto principale (stessa altezza delle orecchie) e misura la posizione ${PK.pos+1}.`:`Fatte ${PK.pos} posizioni: premi "Calcola e applica".`)+fm}
  else PK.msg='Misura interrotta.'}
 catch(e){PK.msg='Errore: '+e.message}
 finally{stop();st.avg=was.avg;st.path=was.path;PK.on=false;PK.cur=null;render()}}
/* pareggio del livello fra i banchi: rumore rosa su sinistro e destro con ogni banco salvato, livello pesato C
   al microfono; ogni banco riceve un ritocco di volume (±6 dB) così il confronto ⇄ è alla pari */
const SM={on:false,cancel:false,msg:'',res:null};
const cW=f=>{const f2=f*f,a=12194*12194;return 20*Math.log10(a*f2/((f2+20.6*20.6)*(f2+a)))+0.06};
async function slotMatch(){
 if(SM.on||PK.on)return;const E=A.E||{};if(!E.running){A.toast('Avvia prima la correzione al passo Collega: il rumore rosa passa dal DSP');return}
 const sv=A.savedSlots();if(sv.length<2){A.toast('Salva almeno 2 banchi per pareggiarli');return}
 if(!A.D.dsp.on){A.toast('Metti «Dopo» (correzione accesa) prima di pareggiare i banchi');return}
 SM.on=true;SM.cancel=false;SM.res=null;const was={avg:st.avg,path:st.path,cur:A.D.dsp.cur};stop();st.path='dsp';st.avg='inf';
 const out=[];
 try{for(const {i,p} of sv){if(SM.cancel)break;A.setPreset(p.id,'pareggio livello');await A.applyDSP();A.applyVol();await sleep(1200);
   let pw=0,n=0;for(const k of [0,1]){if(SM.cancel)break;SM.msg=`Banco ${i+1} · ${NAMES[k]}…`;render();await start(k);await sleep(1800);st.acc=null;st.n=0;await sleep(5000);
    if(st.noSig)throw new Error('il microfono non sente il rumore rosa ('+NAMES[k]+')');
    pw+=st.acc.reduce((a,v,j)=>a+v*Math.pow(10,cW(BANDS[j])/10),0);n++}
   if(SM.cancel)break;
   // il ritocco già attivo è dentro la misura: lo tolgo per avere il livello «nudo» del banco
   out.push({i,p,db:10*Math.log10(pw/n+1e-20)-(A.D.abMatch===false?0:+p.lvlTrim||0)})}
  if(!SM.cancel&&out.length>1){const ref=out.reduce((a,x)=>a+x.db,0)/out.length;
   for(const x of out){x.trim=Math.round(Math.max(-6,Math.min(6,ref-x.db))*10)/10;x.p.lvlTrim=x.trim}A.save();
   SM.res=out.map(x=>({i:x.i,trim:x.trim}));SM.msg='Fatto: ora i banchi suonano allo stesso volume (rumore rosa, pesatura C). Il ritocco vale con «Dopo» e si spegne in Opzioni › «Pareggia il volume tra Prima e Dopo e tra le calibrazioni salvate».'}
  else if(SM.cancel)SM.msg='Pareggio interrotto.'}
 catch(e){SM.msg='Pareggio non riuscito: '+e.message}
 finally{stop();st.avg=was.avg;st.path=was.path;A.setPreset(was.cur,'fine pareggio');SM.on=false;render()}}
function slotMatchPanel(){const sv=A.savedSlots();if(sv.length<2)return'';
 const rows=sv.map(({i,p})=>`<tr><td>Banco ${i+1}</td><td>${esc(p.name.split(' · ').slice(1).join(' · ')||p.name)}</td><td>${isFinite(+p.lvlTrim)&&p.lvlTrim!=null?((+p.lvlTrim>0?'+':'')+(+p.lvlTrim).toFixed(1)+' dB'):'—'}</td></tr>`).join('');
 return`<div class="panel" style="margin-top:14px"><h3>Pareggia il livello dei banchi</h3>
  <p class="note" style="margin-top:0">Per confrontare due calibrazioni (es. sub tutti insieme e sub stereo) allo stesso volume: misura il rumore rosa sui canali sinistro e destro con ogni banco e mette a ogni banco un piccolo ritocco di volume. Microfono al posto d'ascolto, fermo.</p>
  <table class="peqt"><thead><tr><th>Banco</th><th>Calibrazione</th><th>Ritocco</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="row">${SM.on?'<button class="warn" data-r="smstop">Ferma</button>':'<button class="act" data-r="smgo">Pareggia il livello</button>'}${!SM.on&&sv.some(x=>x.p.lvlTrim)?'<button data-r="smclear">Togli i ritocchi</button>':''}</div>
  ${SM.msg?`<p class="note">${esc(SM.msg)}</p>`:''}</div>`}
// gain delle bande che, sommati come filtri veri, danno la forma voluta (le campane vicine si sovrappongono)
function solve(fcs,want,lim,fs){let g=want.slice();for(let it=0;it<60;it++){const r=DSP.peqResponse(fcs.map((f,i)=>({type:'peaking',f,g:g[i],q:PK.q})),fcs,fs);g=g.map((v,i)=>clamp(v+0.7*(want[i]-r[i]),lim[0]-3,lim[1]+3))}
 return g.map(v=>Math.round(v*10)/10)}
function pinkApply(){
 const p=A.curPreset(),c=C(),fs=48000,maxB=+c.maxBoost||3,ks=Object.keys(PK.data).map(Number).filter(k=>PK.data[k].length);if(!ks.length){A.toast('Prima misura almeno una posizione');return}
 PK.undo={id:p.id,ch:p.ch.map(x=>({geq:x.geq?JSON.parse(JSON.stringify(x.geq)):null,gain:x.gain}))};
 const D={};for(const k of ks)D[k]=devOf(k);
 for(const k of ks){const d=D[k],ch=p.ch[k];if(!d.B.length)continue;
  const cur={};(ch.geq&&ch.geq.b||[]).forEach(([f,g])=>cur[f]=g);
  const fcs=d.B.map(i=>BANDS[i]),want=fcs.map((f,j)=>clamp((cur[f]||0)-d.dev[d.B[j]],-12,maxB));
  const g=solve(fcs,want,[-12,maxB],fs);
  // le bande fuori dall'intervallo misurato restano come erano
  const keep=(ch.geq&&ch.geq.b||[]).filter(([f])=>!fcs.includes(f));
  ch.geq={q:PK.q,b:[...keep,...fcs.map((f,j)=>[f,g[j]])].filter(([,v])=>Math.abs(v)>=0.1).sort((a,b)=>a[0]-b[0])}}
 if(PK.lv){const mains=ks.filter(k=>k!==3),ref=mean(mains.map(k=>D[k].lvl));
  for(const k of ks){if(!mains.length)break;const want=k===3?ref+(+c.subOffset||0):ref;p.ch[k].gain=Math.round(clamp(p.ch[k].gain+(want-D[k].lvl),-30,12)*2)/2}}
 PK.data={};PK.pos=0;PK.pass++;PK.msg=`Correzione applicata al preset "${p.name}". Ora fai una misura di controllo (bastano 1–2 posizioni) e, se serve, premi di nuovo "Calcola e applica" per ritoccare.`;
 A.save();A.applyDSP();window.__renderDsp&&window.__renderDsp();render()}
function pinkUndo(){const u=PK.undo,p=A.curPreset();if(!u||u.id!==p.id){A.toast('Niente da annullare su questo preset');return}
 u.ch.forEach((x,k)=>{p.ch[k].geq=x.geq;p.ch[k].gain=x.gain});PK.undo=null;PK.msg='Ultima correzione annullata.';A.save();A.applyDSP();window.__renderDsp&&window.__renderDsp();render()}
function pinkClear(){const p=A.curPreset();PK.undo={id:p.id,ch:p.ch.map(x=>({geq:x.geq,gain:x.gain}))};p.ch.forEach(x=>x.geq=null);PK.msg=`EQ del rumore rosa tolta dal preset "${p.name}".`;A.save();A.applyDSP();render()}
function pinkPanel(){const p=A.curPreset(),E=A.E||{},has=p.ch.some(x=>x.geq&&x.geq.b.length);
 const rows=pinkCh().map(k=>{const n=(PK.data[k]||[]).length,sm=summary(k),eq=p.ch[k].geq;return`<tr><td><b>${A.LBL[k]}</b> ${NAMES[k]}</td><td>${n?'✓'.repeat(n):'—'}${PK.cur===k?' ⏺':''}</td><td>${sm?sm.rms.toFixed(1)+' dB':'—'}</td><td>${sm?sm.out+' su '+sm.n:'—'}</td><td>${eq&&eq.b.length?eq.b.length+' bande':'—'}</td></tr>`}).join('');
 return`<div class="panel" style="margin-top:14px"><h3>Calibrazione con rumore rosa</h3>
  <p class="note" style="margin-top:0">Come si tarano gli impianti dei cinema: rumore rosa su ogni canale, microfono in più posizioni, media in terzi d'ottava e correzione verso la curva obiettivo scelta qui sopra. Il rumore passa dal DSP, quindi la correzione si aggiunge a quella dello sweep (che resta utile per i bassi) e ogni passaggio ritocca il risultato.</p>
  <div class="row" style="margin:0;gap:14px;flex-wrap:wrap">
   <label class="chk" style="margin:0;white-space:nowrap">Correggi da <select data-r="pklo">${[[20,'20 Hz (tutto)'],[100,'100 Hz'],[200,'200 Hz'],[300,'300 Hz'],[500,'500 Hz']].map(([v,n])=>`<option value="${v}"${PK.lo===v?' selected':''}>${n}</option>`).join('')}</select></label>
   <label class="chk" style="margin:0;white-space:nowrap">fino a <select data-r="pkhi">${[[8000,'8 kHz'],[12500,'12,5 kHz'],[16000,'16 kHz'],[20000,'20 kHz']].map(([v,n])=>`<option value="${v}"${PK.hi===v?' selected':''}>${n}</option>`).join('')}</select></label>
   <label class="chk" style="margin:0;white-space:nowrap"><input type="checkbox" data-r="pkmmm"${PK.mmm?' checked':''}> Microfono in movimento</label>
   ${PK.mmm?`<label class="chk" style="margin:0;white-space:nowrap">Secondi per canale <select data-r="pkms">${[15,20,30,45].map(v=>`<option${PK.mmmSecs===v?' selected':''}>${v}</option>`).join('')}</select></label>`:`<label class="chk" style="margin:0;white-space:nowrap">Posizioni <select data-r="pkn">${[1,2,3,4,5,6,8].map(v=>`<option${PK.npos===v?' selected':''}>${v}</option>`).join('')}</select></label>
   <label class="chk" style="margin:0;white-space:nowrap">Secondi per canale <select data-r="pks">${[5,8,12,20].map(v=>`<option${PK.secs===v?' selected':''}>${v}</option>`).join('')}</select></label>`}
   <label class="chk" style="margin:0;white-space:nowrap"><input type="checkbox" data-r="pklv"${PK.lv?' checked':''}> Regola anche i livelli</label></div>
  ${PK.mmm?'<p class="note">Microfono in movimento (MMM): per ogni canale una misura lunga mentre muovi piano il microfono intorno alla testa, all\'altezza delle orecchie. La media di tutta la zona toglie i picchi e i buchi che cambiano spostandosi di pochi centimetri, soprattutto negli alti. Tieni il microfono lontano dal corpo (braccio teso o asta).</p>':''}
  <p class="note">Sotto i ${PK.lo} Hz lavora la correzione dello sweep${PK.lo>=100?' (il subwoofer non viene misurato)':''}. Aumento massimo ${C().maxBoost||3} dB per banda, come nella calibrazione. Preset: <b>${esc(A.bankNm(p.name))}</b>.</p>
  ${!E.running?'<p class="note bad">L\'audio è fermo: il rumore rosa deve passare dalla correzione. <button class="sm" data-aiu="start">Avvia l\'audio</button></p>':''}
  <table class="peqt"><thead><tr><th>Canale</th><th>Posizioni misurate</th><th>Scarto medio</th><th>Bande oltre ±3 dB</th><th>EQ rumore rosa</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="row">${PK.on?'<button class="warn" data-r="pkstop">Ferma</button>':`<button class="act" data-r="pkgo">${PK.mmm?'Misura con il microfono in movimento':`Misura la posizione ${PK.pos+1}`}</button><button data-r="pkapply"${PK.pos?'':' disabled'}>Calcola e applica</button>`}
   ${PK.pos&&!PK.on?'<button data-r="pkreset">Ricomincia le misure</button>':''}${PK.undo?'<button data-r="pkundo">Annulla l\'ultima correzione</button>':''}${has?'<button data-r="pkclear">Togli l\'EQ del rumore rosa</button>':''}</div>
  <p class="note" id="pkMsg">${esc(PK.msg)}</p>
  <p class="note">Passaggio ${PK.pass}. Di solito bastano 2 passaggi: misura e correzione, poi misura di controllo e ritocco. Lo scarto medio dovrebbe scendere sotto 1,5 dB.</p></div>`}

function render(){if(location.hash!=='#rta'||!A.D)return;initTgt();const D=A.D,E=A.E||{};
 $('#rtaView').innerHTML=`<div class="panel"><h3>Analizzatore in tempo reale · 1/3 d'ottava</h3>
  <div class="rtch">${chans().map(k=>`<button class="${st.on&&st.ch===k?'act':''}" data-r="ch" data-k="${k}"><b>${A.LBL[k]}</b><small>${NAMES[k]}</small></button>`).join('')}<button class="${st.on&&st.ch==null?'act':''}" data-r="ch" data-k="mic"><b>MIC</b><small>solo ascolto</small></button><button class="warn" data-r="stop"${st.on?'':' disabled'}><b>■</b><small>ferma</small></button></div>
  ${st.err?`<div class="rterr" role="alert"><b>Microfono non disponibile</b><p>${esc(st.err)}</p><button class="sm" data-r="retry">Riprova</button></div>`:''}${st.note?`<p class="note">${esc(st.note)}</p>`:''}
  <canvas id="rtGraph" class="rtgraph" aria-label="Barre RTA a un terzo d'ottava"></canvas>${window.RCGraf.dice('Quello che il microfono sente in questo momento, dai bassi a sinistra agli acuti a destra. Barra azzurra: vicina alla curva obiettivo, va bene. Rossa: lontana.')}<p class="note bad" id="rtSig" hidden></p><p class="note" id="rtCoh">${st.on&&st.ch!=null?esc(cohText()):'Coerenza: accendi il rumore rosa su un canale per misurarla.'}</p>
  <div class="leg"><span><i class="sw" style="background:${window.RCGraf.C.dopo}"></i> entro ±3 dB dall'obiettivo</span><span><i class="sw" style="background:#d9a441"></i> ±6 dB</span><span><i class="sw" style="background:#ff5c5c"></i> oltre</span><span><i class="sw" style="background:${window.RCGraf.C.obiettivo}"></i> curva obiettivo (${st.scale==='abs'?'ferma a '+st.refSpl+' dB SPL':'allineata a 1 kHz'})</span>${st.noise?'<span><i class="sw" style="background:#9aa3ad"></i> rumore di fondo · barre grigie: segnale troppo vicino al rumore</span>':''}${st.mem?'<span><i class="sw" style="background:#cfd6de"></i> memoria</span>':''}</div>
  ${st.on&&st.ch==null?'<p class="note">Modalità ascolto: senza rumore di prova il grafico mostra quello che il microfono sente (film, musica o il rumore della stanza). Con la stanza in silenzio è normale che i bassi siano più alti: ventole, ronzii e traffico stanno quasi tutti sotto i 200 Hz. Per tarare usa i tasti dei canali (L, R, C…).</p>':''}</div>
 <div class="ovg" style="margin-top:14px"><div class="panel" data-s="1"><h3>Rumore rosa</h3>
  <label class="lbl xp" style="margin-top:0">Percorso</label><select class="xp" data-r="path"><option value="dsp"${st.path==='dsp'?' selected':''}>Attraverso il DSP (controlla la correzione)</option><option value="direct"${st.path==='direct'?' selected':''}>Diretto alla scheda (sala senza correzione)</option></select>
  ${st.path==='dsp'&&!E.running?'<p class="note bad">L\'audio è fermo: senza, il rumore non arriva alle casse. <button class="sm" data-aiu="start">Avvia l\'audio</button></p>':''}
  <label class="lbl">Livello del rumore</label><div class="row" style="margin:0"><input type="range" min="-40" max="-6" step="1" value="${st.level}" data-r="level"><output class="tc" id="rtL">${st.level} dBFS</output></div>
  <p class="note">Come sui processori cinema: un canale alla volta, rumore rosa a banda intera (il sub con filtro a 120 Hz). Le barre dovrebbero stare dentro la fascia chiara.</p>
  <div class="row" style="margin:0">${CY.on?'<button class="warn" data-r="cyclestop">Ferma il ciclo</button>':'<button data-r="cycle">Ciclo rumore rosa su tutti i canali</button>'}</div>
  <p class="note">Il ciclo suona 4 secondi per canale e alla fine dice la coerenza di ciascuno: quanto il microfono sente il segnale di prova rispetto ai rumori della stanza.</p>
  ${CY.msg?`<p class="note">${esc(CY.msg)}</p>`:''}${(()=>{const pr=A.curPreset(),bm=pr&&pr.bm&&pr.bm.on&&A.D.dsp.layout!=='2.0'&&!pr.noSub;return bm&&st.path!=='direct'?`<p class="note">Gestione dei bassi attiva: sotto l'incrocio (${pr.bm.xover} Hz) il rumore di una cassa esce dal subwoofer, come al cinema. Se il sub è spento o lontano dal microfono i bassi sembrano tagliati: per vedere la cassa da sola a banda intera scegli «Diretto alla scheda».</p>`:''})()}</div>
 <div class="panel" data-s="2"><h3>Lettura</h3><div class="rtspl"><span class="tc" id="rtSpl">—</span><small>dB SPL (stima)</small></div>
  <div class="xp"><label class="lbl">Scala</label><select data-r="scale"><option value="rel"${st.scale==='rel'?' selected':''}>Relativa (1 kHz = 0 dB), per tarare</option><option value="abs"${st.scale==='abs'?' selected':''}>Assoluta (dB SPL)</option></select>
  ${st.scale==='abs'?`<label class="lbl">Livello di riferimento</label><select data-r="refspl">${[[85,'85 dB SPL (cinema, L C R a fader 7.0)'],[82,'82 dB SPL (cinema, ogni surround)'],[79,'79 dB SPL'],[75,'75 dB SPL (casa, volume moderato)']].map(([v,n])=>`<option value="${v}"${st.refSpl===v?' selected':''}>${n}</option>`).join('')}</select>`:''}
  <label class="lbl">Curva obiettivo</label><select data-r="tgt">${[['cal','Quella della calibrazione'],...Object.entries(CAL.TARGETS).map(([k,v])=>[k,v.name]),['custom','Personalizzata (punti trascinati)']].map(([k,n])=>`<option value="${k}"${st.tgt===k?' selected':''}>${esc(n)}</option>`).join('')}</select>
  <p class="note">Trascina i punti sul grafico per cambiare la curva (diventa "Personalizzata") · doppio clic per aggiungere o togliere un punto.${st.tgt==='custom'?' <button class="sm" data-r="treset">Ripristina dalla curva X</button>':''}</p>
  <p class="note">${st.scale==='abs'?'La curva resta ferma al livello scelto: alza o abbassa il volume finché le barre entrano nella fascia chiara.':'Scala relativa: curva e barre sono allineate a 1 kHz, quindi restano ferme anche se cambi il volume. Per tarare il livello usa la scala assoluta.'}</p>
  <label class="lbl">Media</label><select data-r="avg"><option value="fast"${st.avg==='fast'?' selected':''}>Veloce</option><option value="slow"${st.avg==='slow'?' selected':''}>Lenta</option><option value="inf"${st.avg==='inf'?' selected':''}>Continua (finché non riparti)</option></select>
  <label class="chk"><input type="checkbox" data-r="hold"${st.hold?' checked':''}> Mantieni i picchi</label>
  <div class="row"><button class="sm" data-r="noise"${st.noiseRun?' disabled':''}>${st.noiseRun?'Ascolto il silenzio…':'Misura il rumore di fondo'}</button>${st.noise?'<button class="sm" data-r="noisex">Togli</button>':''}</div>
  <div class="row"><button class="sm" data-r="mem">Memorizza</button>${st.mem?'<button class="sm" data-r="memx">Cancella memoria</button>':''}<button class="sm" data-r="reset">Azzera media</button></div></div></div>
 <div class="panel" data-s="3"><h3>Microfono</h3><select data-r="mic" id="rtMic" aria-label="Microfono"><option value="">${esc(calMic().label||'— scegli il microfono di misura —')}</option></select><p class="note" id="rtMicNote"></p>
  <p class="note">${calPts()?'Con il file di calibrazione del microfono.':'<span class="bad">Senza file di calibrazione.</span> Il microfono del PC o del telefono non è piatto e spesso Windows lo filtra (riduzione rumore, guadagno automatico): le barre mostrano soprattutto il microfono, non la stanza. Per tarare usa il microfono di misura con il suo file (Collega › Microfono).'}</p>
  <div class="xp"><label class="lbl">Taratura SPL (dB da aggiungere ai dBFS)</label><input type="number" step="0.5" value="${st.spl}" data-r="spl"></div>
  <p class="note xp">Il valore SPL è una stima: per averlo esatto confrontalo una volta con un fonometro e correggi questo numero. Il microfono si sceglie in Collega › Microfono.</p></div></div><details class="zdet xp"${window.__rtaExtra?" open":""} ontoggle="window.__rtaExtra=this.open"><summary>Funzioni aggiuntive: calibrazione con rumore rosa e pareggio banchi</summary>${pinkPanel()}${slotMatchPanel()}</details>`;
 requestAnimationFrame(draw);fillMics();sigNote()}
async function fillMics(){const sel=$('#rtMic');if(!sel)return;let d=[];try{d=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='audioinput'&&x.deviceId!=='default'&&x.deviceId!=='communications')}catch(e){}
 const cur=micId(),cm=calMic();sel.innerHTML=`<option value=""${cur?'':' selected'}>— scegli il microfono di misura —</option>`+d.map(x=>`<option value="${esc(x.deviceId)}"${x.deviceId===cur?' selected':''}>${esc(x.label||'Microfono')}${x.deviceId===cm.deviceId&&cm.pts?' · calibrato':''}</option>`).join('');
 // stesso microfono e stesso file di Calibra: lo stato si vede anche qui
 const nt=document.getElementById('rtMicNote');if(nt){nt.className='note'+(cur&&cm.pts?' good':' bad');nt.textContent=!cur?'Nessun microfono di misura scelto: sceglilo qui o in Collega › Microfono (vale per tutti e due).':cm.pts?'File di calibrazione caricato: '+(cm.file||'ok')+'.':'Senza file di calibrazione: le letture non sono corrette. Caricalo in Collega › Microfono.'}}

window.__slotMatch=slotMatch;window.__SM=SM;
document.addEventListener('click',e=>{const t=e.target.closest('[data-r]');if(!t||!t.closest('#rtaView'))return;const a=t.dataset.r;
 if(a==='ch'){const k=t.dataset.k==='mic'?null:+t.dataset.k;if(st.on&&st.ch===k){stop();return}start(k)}
 else if(a==='stop')stop();
 else if(a==='cycle')cyclePink();
 else if(a==='cyclestop'){CY.cancel=true;stop()}
 else if(a==='retry'){st.err=null;start(st.ch)}
 else if(a==='mem'){if(st.rel){st.mem=st.rel.slice();A.toast('Curva memorizzata')}render()}
 else if(a==='memx'){st.mem=null;render()}
 else if(a==='reset'){st.acc=null;st.peak=null}
 else if(a==='noise')noiseFloor();
 else if(a==='noisex'){st.noise=null;render()}
 else if(a==='treset'){RT().pts=CAL.targetPts('x');A.save();draw()}
 else if(a==='pkgo')pinkMeasure();
 else if(a==='smgo')slotMatch();
 else if(a==='smstop'){SM.cancel=true}
 else if(a==='smclear'){for(const {p} of A.savedSlots())delete p.lvlTrim;A.save();A.applyVol();SM.msg='Ritocchi tolti.';render()}
 else if(a==='pkstop'){PK.cancel=true}
 else if(a==='pkapply')pinkApply();
 else if(a==='pkundo')pinkUndo();
 else if(a==='pkclear')pinkClear();
 else if(a==='pkreset'){PK.data={};PK.pos=0;PK.msg='';render()}});
document.addEventListener('input',e=>{const t=e.target;if(!t.closest('#rtaView'))return;
 if(t.dataset.r==='level'){st.level=+t.value;$('#rtL').textContent=st.level+' dBFS';if(st.gain)st.gain.gain.value=Math.pow(10,st.level/20)}});
document.addEventListener('change',e=>{const t=e.target;if(!t.closest('#rtaView'))return;const r=t.dataset.r;
 if(r==='path'){const was=st.on,ch=st.ch;stop();st.path=t.value;if(was)start(ch);else render()}
 else if(r==='avg'){st.avg=t.value;st.acc=null}
 else if(r==='scale'){st.scale=t.value;st.userScale=true;render()}
 else if(r==='tgt'){if(t.value==='custom'&&!RT().pts)RT().pts=basePts(st.tgt);st.tgt=t.value;RT().tgt=st.tgt;A.save();render()}
 else if(r==='refspl'){st.refSpl=+t.value;render()}
 else if(r==='mic'){st.micId=null;{const c=C();c.mics=c.mics&&c.mics.length?c.mics:[{deviceId:'',label:'',orient:'90'}];const m=c.mics[0];if(m.deviceId!==t.value){c.mics[0]={...m,deviceId:t.value,label:t.selectedOptions[0]?t.selectedOptions[0].textContent.replace(/ · calibrato$/,''):'',pts:null,file:null};}A.save()}const was=st.on,ch=st.ch;micOff();if(was)start(ch);else render()}
 else if(r==='hold'){st.hold=t.checked;st.peak=null}
 else if(r==='spl'){st.spl=+t.value||0}
 else if(r==='pklo'){PK.lo=+t.value;PK.data={};PK.pos=0;render()}
 else if(r==='pkhi'){PK.hi=+t.value;render()}
 else if(r==='pkn'){PK.npos=+t.value;render()}
 else if(r==='pks'){PK.secs=+t.value}
 else if(r==='pkmmm'){PK.mmm=t.checked;PK.data={};PK.pos=0;PK.msg='';render()}
 else if(r==='pkms'){PK.mmmSecs=+t.value}
 else if(r==='pklv'){PK.lv=t.checked}});
// trascinamento dei punti della curva
let drag=null;
function cvPos(e){const cv=$('#rtGraph'),r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top,cv]}
function freqAt(x){const g=st.gb;return 20*Math.pow(2,((x-g.L)/g.bw-.5)/3)}
function hit(x,y){const g=st.gb;if(!g)return-1;const tp=targetPts();let bi=-1,bd=14;tp.forEach((p,i)=>{const px=g.L+g.bw*(3*Math.log2(p.f/20)+.5),py=g.gy(p.db+g.off),d=Math.hypot(px-x,py-y);if(d<bd){bd=d;bi=i}});return bi}
function toCustom(){if(st.tgt!=='custom'){RT().pts=targetPts().map(p=>({...p}));st.tgt='custom';RT().tgt='custom'}return RT().pts}
document.addEventListener('pointerdown',e=>{if(e.target.id!=='rtGraph'||!st.gb)return;const [x,y]=cvPos(e),i=hit(x,y);if(i<0)return;const pts=toCustom();drag={i,y0:y,db0:pts[i].db};e.target.setPointerCapture(e.pointerId);e.preventDefault()});
document.addEventListener('pointermove',e=>{if(!drag||e.target.id!=='rtGraph')return;const [x,y]=cvPos(e),g=st.gb,u=(g.gy(0)-g.gy(1));const p=RT().pts[drag.i];p.db=Math.round((drag.db0-(y-drag.y0)/u)*2)/2;draw()});
document.addEventListener('pointerup',e=>{if(!drag)return;drag=null;A.save();const sel=document.querySelector('#rtaView [data-r="tgt"]');if(sel&&sel.value!=='custom')render()});
document.addEventListener('dblclick',e=>{if(e.target.id!=='rtGraph'||!st.gb)return;const [x,y]=cvPos(e),i=hit(x,y);const pts=toCustom();
 if(i>=0){if(pts.length>2)pts.splice(i,1)}else{const f=Math.round(clamp(freqAt(x),20,20000));if(f<20||f>20000)return;pts.push({f,db:Math.round(CAL.target(null,pts,f)*2)/2});pts.sort((a,b)=>a.f-b.f)}
 A.save();render()});
window.__pink={PK,pinkApply,devOf,BANDS,summary};   // usato dalle prove automatiche
const prev=window.__routed;window.__routed=v=>{if(v==='rta')render();else if(st.on)stop();prev&&prev(v)};
window.addEventListener('resize',()=>{if(location.hash==='#rta')draw()});
if(location.hash==='#rta')setTimeout(render,0);
}
