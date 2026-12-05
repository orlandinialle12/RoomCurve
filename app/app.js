/* RoomCurve - interfaccia: motore nativo, preset, calibrazione */
{
const X=window.cabina,DSP=window.CinemaDSP;
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const LBL=['L','R','C','LFE','Ls','Rs','Lr','Rr'];
const VIEWS=[['motore','Correzione','<path d="M3 12h4l3-8 4 16 3-8h4"/>'],['dsp','DSP','<path d="M4 20V10M4 6V4M12 20v-6M12 10V4M20 20v-4M20 12V4"/><path d="M2 10h4M10 10h4M18 16h4"/>'],['calibrazione','Calibra','<path d="M12 3v4M7 7l2 3M17 7l-2 3"/><circle cx="12" cy="14" r="5"/><path d="M12 19v2"/>'],['rta','RTA','<path d="M4 20v-6M8 20v-10M12 20v-14M16 20v-8M20 20v-4"/>'],['guida','Guida','<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.5"/>'],['impostazioni','Opzioni','<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>']];
const KEYS=VIEWS.map(v=>v[0]);
$('#nav').innerHTML=VIEWS.map(([k,l,i])=>`<a href="#${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg>${l}</a>`).join('');

/* ---------- dati ---------- */
const DEF={vol:0,mute:false,auto:true,eng:{in:'',out:'',inName:'',outName:''},
 dsp:{on:true,layout:'5.1',cur:'',presets:[]},proc:{type:'none'},
 calib:{target:'xs',custom:[{f:20,db:3},{f:200,db:0},{f:2000,db:0},{f:20000,db:-4}],fmin:20,fmax:20000,maxBoost:3,mode:'peq',subOffset:10,positions:5,mic:null,firstWeight:2}};
function merge(d){d=d||{};const o={...DEF,...d};for(const k of ['eng','dsp','calib'])o[k]={...DEF[k],...(d[k]||{})};o.proc={type:'none'};
 o.dsp.presets=(o.dsp.presets||[]).map(p=>DSP.normPreset(p));if(!o.dsp.presets.length)o.dsp.presets=[DSP.normPreset({name:'Predefinito'})];
 if(!o.dsp.presets.some(p=>p.id===o.dsp.cur))o.dsp.cur=o.dsp.presets[0].id;return o}
let D=null,svT=null;
function save(){clearTimeout(svT);svT=setTimeout(()=>X.saveCfg(JSON.stringify(D,null,1)),300)}
let tt;const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),3800)};
function ev(k,msg){X.log(`[${k}] ${msg}`)}
const curPreset=()=>D.dsp.presets.find(p=>p.id===D.dsp.cur)||D.dsp.presets[0];

/* ---------- FIR salvati ---------- */
const FIRS={};
const b64f=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
const fb64=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new Float32Array(u.buffer)};
async function loadFir(id){if(id in FIRS)return FIRS[id];try{const t=await X.loadBlob('fir-'+id+'.json');FIRS[id]=t?JSON.parse(t).map(s=>s?fb64(s):null):null}catch(e){FIRS[id]=null}return FIRS[id]}
async function saveFir(id,arr){FIRS[id]=arr;await X.saveBlob('fir-'+id+'.json',JSON.stringify((arr||[]).map(a=>a?b64f(a):null)))}

/* ---------- stato del motore ---------- */
const E={ready:false,running:false,devs:[],st:null,m:null,err:'',up:false,measuring:false};
const LV=new Array(8).fill(0),LO=new Array(8).fill(0);

/* ---------- impianti: canali usati (0 L, 1 R, 2 C, 3 LFE, 4 Ls, 5 Rs, 6 Lb, 7 Rb) ---------- */
const LAYOUTS={'2.0':[0,1],'2.1':[0,1,3],'5.1':[0,1,2,3,4,5],'7.1':[0,1,2,3,4,5,6,7]};
const chList=()=>LAYOUTS[D&&D.dsp.layout]||LAYOUTS['5.1'];

/* ---------- preset -> configurazione del motore ---------- */
const BW=DSP.BW_DB;
const coef=(t,f,q,g,fs)=>DSP.biquadCoefs(t,f,q,g||0,fs);
const lr4=(t,f,fs)=>{const c=coef(t,f,BW,0,fs);return[c,c.slice()]};
function matrices(n7,lay){
 const I=()=>Array.from({length:8},()=>new Array(8).fill(0));
 if(lay==='2.0'||lay==='2.1'){
  // riduzione a stereo (come i lettori: centrale e surround a -3 dB sui due lati), poi tutto a -3 dB per non saturare
  const pass=I(),g=Math.SQRT1_2;pass[0][0]=g;pass[1][1]=g;pass[0][2]=pass[1][2]=g*g;pass[0][4]=pass[1][5]=g*g;pass[0][6]=pass[1][7]=g*0.5;
  if(lay==='2.1')pass[3][3]=1;else{pass[0][3]=pass[1][3]=g*0.5}
  const up=I();up[0][0]=1;up[1][1]=1;if(lay==='2.1')up[3][3]=1;return{pass,up}}
 const pass=I();for(let k=0;k<(n7?8:6);k++)pass[k][k]=1;
 if(!n7){pass[4][6]=Math.SQRT1_2;pass[5][7]=Math.SQRT1_2}
 const up=I();up[0][0]=1;up[1][1]=1;up[2][0]=.35;up[2][1]=.35;up[4][0]=.5;up[4][1]=-.5;up[5][1]=.5;up[5][0]=-.5;
 if(n7){up[6][0]=.35;up[6][1]=-.35;up[7][1]=.35;up[7][0]=-.35}
 return{pass,up}}
async function compile(){
 const p=curPreset(),fs=(E.st&&E.st.output&&E.st.output.rate)||48000,n7=D.dsp.layout==='7.1';
 const fir=p.useFir?await loadFir(p.id):null;
 const {pass,up}=matrices(n7,D.dsp.layout);
 const CL=chList(),anySolo=p.ch.some((c,k)=>CL.includes(k)&&c.solo);
 const ch=p.ch.map((c,k)=>{let g=Math.pow(10,(c.gain+(k===2?(p.dialog||0):0))/20)*(c.inv?-1:1);if(c.mute||(anySolo&&!c.solo)||!CL.includes(k))g=0;
  const xo=k===3?null:c.xo,hasX=typeof xo==='number'&&xo>=20;
  return{Gain:g,DelayMs:+c.delay||0,Peq:c.peq.filter(f=>f.on!==false).map(f=>coef(f.type,f.f,f.q,f.g,fs)),Fir:fir&&fir[k]?b64f(fir[k]):null,
   BmHp:hasX?lr4('highpass',xo,fs):null,BmLp:hasX?lr4('lowpass',xo,fs):null,Large:xo==='large'}});
 return{Layout:n7?8:6,Bypass:!D.dsp.on,Upmix:p.upmix||'off',MatPass:pass,MatUp:up,UpPost:[coef('lowpass',7000,BW,0,fs)],UpPostDelayMs:12,
  BmOn:!!p.bm.on&&D.dsp.layout!=='2.0',BmHp:lr4('highpass',p.bm.xover,fs),BmLp:lr4('lowpass',p.bm.xover,fs),BmLfe:lr4('lowpass',p.bm.lfeLpf,fs),BmSubGain:Math.pow(10,p.bm.subGain/20),
  Ch:ch,Night:!!p.night,LimOn:p.limiter?p.limiter.on!==false:true,LimCeilDb:p.limiter?+p.limiter.ceil||-1:-1,MasterDb:D.vol,Mute:D.mute||E.measuring}}
let apT=null;
function applyDSP(){return new Promise(res=>{clearTimeout(apT);apT=setTimeout(async()=>{try{const cfg=await compile();await X.engine({cmd:'config',cfg})}catch(e){ev('err','config: '+e.message)}renderStatus();window.__dspChanged&&window.__dspChanged();res()},60)})}
function setPreset(id,why){if(!D.dsp.presets.some(p=>p.id===id))return;D.dsp.cur=id;save();applyDSP();ev('dsp','preset '+curPreset().name+(why?' ('+why+')':''))}
function applyVol(){X.engine({cmd:'volume',db:D.vol,mute:D.mute||E.measuring});renderStatus()}

/* ---------- Web Audio: solo per prove e misure ---------- */
let AC=null,TC=null,TN=null,TB=null,tCh=-1,cyc=null;
async function sinkFor(name){if(!name)return null;try{const L=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audiooutput'&&d.deviceId!=='default'&&d.deviceId!=='communications');
 const n=name.toLowerCase();return(L.find(d=>d.label.toLowerCase()===n)||L.find(d=>d.label&&(d.label.toLowerCase().includes(n)||n.includes(d.label.toLowerCase().replace(/\s*\(.*$/,'')))))?.deviceId||null}catch(e){return null}}
// canale RoomCurve (L R C LFE Ls Rs Lr Rr) -> posizione nell'uscita del browser. Con 8 canali Windows mette prima i posteriori (4,5) e poi i laterali (6,7)
function wch(ctx,ch){const n=ctx&&ctx.destination?ctx.destination.channelCount:2;return n>=8&&ch>=4&&ch<=7?[6,7,4,5][ch-4]:ch}
async function sinkCtx(ctx,name){const id=await sinkFor(name);if(id&&ctx.setSinkId){try{await ctx.setSinkId(id)}catch(e){}}try{ctx.destination.channelCount=ctx.destination.maxChannelCount}catch(e){}return!!id}
function audio(){if(AC){AC.resume().catch(()=>{});return}
 try{AC=new AudioContext({latencyHint:'playback'});sinkCtx(AC,D.eng.outName)}catch(e){AC=null;toast('Audio del browser non disponibile')}}
// La calibrazione misura gli altoparlanti senza correzione: durante la misura il motore resta muto
function stopAll(){stopTest();E.measuring=true;applyVol()}
function measureEnd(){E.measuring=false;applyVol()}
function noiseBuf(ctx){const n=ctx.sampleRate*4,b=ctx.createBuffer(1,n,ctx.sampleRate),d=b.getChannelData(0);let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,s=0;
 for(let i=0;i<n;i++){const w=Math.random()*2-1;b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;const p=b0+b1+b2+b3+b4+b5+b6+w*.5362;b6=w*.115926;d[i]=p;s+=p*p}
 const k=Math.pow(10,-20/20)/Math.sqrt(s/n);for(let i=0;i<n;i++)d[i]*=k;return b}
function stopTest(keepCyc){if(TN){try{TN.stop()}catch(e){}TN.disconnect();TN=null}tCh=-1;if(!keepCyc){clearInterval(cyc);cyc=null}renderTest()}
async function test(ch,keepCyc){stopTest(keepCyc);
 if(!E.running){toast('Prima avvia la correzione');return}
 // la prova suona sulla scheda virtuale: passa dal DSP come un film
 if(!TC){TC=new AudioContext({latencyHint:'playback'});const ok=await sinkCtx(TC,D.eng.inName);if(!ok)toast('Non trovo la scheda virtuale nel browser: la prova esce sulla predefinita di Windows')}
 TC.resume().catch(()=>{});
 const n=TC.destination.channelCount;if(ch>=n){toast('La scheda virtuale ha solo '+n+' canali: impostala su 5.1 o 7.1 (vedi Guida)');return}
 const M=TC.createChannelMerger(n);M.connect(TC.destination);
 TB=TB&&TB.sampleRate===TC.sampleRate?TB:noiseBuf(TC);TN=TC.createBufferSource();TN.buffer=TB;TN.loop=true;let x=TN;
 if(ch===3){const f=TC.createBiquadFilter();f.type='lowpass';f.frequency.value=120;TN.connect(f);x=f}
 x.connect(M,0,wch(TC,ch));TN.onended=()=>{try{M.disconnect()}catch(e){}};TN.start();tCh=ch;renderTest()}
function renderTest(){$('#tBtns').innerHTML=chList().map(i=>[LBL[i],i]).map(([l,i])=>`<button class="sm ${i===tCh?'act':''}" data-a="tch" data-i="${i}" style="min-width:56px;min-height:44px">${l}</button>`).join('');$('#bCyc').classList.toggle('act',!!cyc)}

/* ---------- motore: comandi ed eventi ---------- */
const isVirt=n=>/cable|vb-audio|voicemeeter|virtual/i.test(n||'');
const isReal=n=>/xmos|diyinhk|usb audio/i.test(n||'');
function renderDevs(){const R=E.devs;
 const opt=(sel,pick)=>R.map(d=>`<option value="${esc(d.id)}"${d.id===sel?' selected':''}>${esc(d.name)} · ${d.ch} canali · ${(d.rate/1000).toFixed(1)} kHz</option>`).join('');
 if(!R.some(d=>d.id===D.eng.in)){const v=R.find(d=>isVirt(d.name));if(v){D.eng.in=v.id;D.eng.inName=v.name}}
 if(!R.some(d=>d.id===D.eng.out)){const v=R.find(d=>isReal(d.name))||R.find(d=>!isVirt(d.name)&&d.ch>2);if(v){D.eng.out=v.id;D.eng.outName=v.name}}
 $('#eIn').innerHTML='<option value="">— scegli —</option>'+opt(D.eng.in);$('#eOut').innerHTML='<option value="">— scegli —</option>'+opt(D.eng.out);
 const vi=R.find(d=>d.id===D.eng.in);let msg='';
 if(!R.some(d=>isVirt(d.name))){checkVbc();msg=VBC==='broken'?'VB-CABLE è installato ma Windows non riesce ad avviarlo (in Gestione dispositivi ha il triangolo giallo, di solito codice 10): premi "Ripara VB-CABLE" e poi riavvia il PC.':'Non vedo la scheda virtuale VB-CABLE: installala con il pulsante qui sotto (vedi Guida).'}
 else if(vi&&vi.ch<6)msg='La scheda virtuale è impostata a '+vi.ch+' canali: mettila in 5.1 o 7.1 da Windows (vedi Guida), altrimenti i film arrivano in stereo.';
 else if(vi&&!vi.isDefault)msg='Consiglio: rendi "'+vi.name+'" il dispositivo predefinito di Windows, così tutti i programmi passano dalla correzione.';
 $('#eMsg').textContent=E.err||msg;const vr=$('#vbcRow');if(vr){vr.hidden=R.some(d=>isVirt(d.name));const b=vr.querySelector('button');if(b)b.textContent=VBC==='broken'?'Ripara VB-CABLE (reinstalla)':'Scarica e installa VB-CABLE'}}
// stato del driver VB-CABLE (manca o guasto): chiesto a Windows una volta sola
let VBC=null,vbcAsk=false;function checkVbc(){if(vbcAsk||!X.vbcableStatus)return;vbcAsk=true;X.vbcableStatus().then(v=>{VBC=v;renderDevs()}).catch(()=>{})}
function startEngine(){
 if(!D.eng.in||!D.eng.out){toast('Scegli sorgente e uscita');return}
 if(D.eng.in===D.eng.out){toast('Sorgente e uscita devono essere schede diverse');return}
 E.err='';applyDSP().then(()=>X.engine({cmd:'start',in:D.eng.in,out:D.eng.out}));D.eng.on=true;save()}
function stopEngine(){X.engine({cmd:'stop'});D.eng.on=false;save()}
X.on('engine',m=>{
 switch(m.ev){
  case'ready':E.ready=true;E.err='';X.engine({cmd:'devices'});break;
  case'restarted':break;
  case'devices':E.ready=true;E.devs=m.render||[];renderDevs();
   if(!E.running&&D.auto&&D.eng.in&&D.eng.out&&!E.autoTried){E.autoTried=true;startEngine()}break;
  case'status':E.running=!!m.running;if(m.running){E.st=m;E.err='';D.eng.inName=m.input.name;D.eng.outName=m.output.name;save();applyDSP();
    if(AC)sinkCtx(AC,D.eng.outName);if(TC){TC.close().catch(()=>{});TC=null}}else{LV.fill(0);LO.fill(0)}
   renderDevs();break;
  case'meters':E.m=m;for(let i=0;i<8;i++){LV[i]=Math.max(lv(m.inp[i]),LV[i]-.06);LO[i]=Math.max(lv(m.outp[i]),LO[i]-.06)}
   if(m.up!==E.up){E.up=m.up;$('#upBadge').hidden=!m.up}break;
  case'upmix':E.up=m.active;$('#upBadge').hidden=!m.active;break;
  case'error':E.err=m.msg;ev('motore',m.msg);toast(m.msg);renderDevs();break;
  case'exit':E.running=false;E.ready=false;break;
 }
 renderStatus()});
const lv=pk=>pk>0?clamp((20*Math.log10(pk)+60)/60,0,1):0;

/* ---------- interfaccia ---------- */
function buildMeters(){$$('[data-met]').forEach(m=>m.innerHTML=LBL.map((l,i)=>`<div class="ch" data-ch="${i}"><div class="mt"><i data-c="${i}"></i></div><small>${l}</small></div>`).join(''))}
buildMeters();
const mIn=$$('[data-met="in"] .mt i'),mOut=$$('[data-met="out"] .mt i');
function frame(){const CL=D?chList():LAYOUTS['5.1'];
 mIn.forEach((m,i)=>m.style.height=(100-LV[i]*100)+'%');mOut.forEach((m,i)=>m.style.height=(100-(CL.includes(i)?LO[i]:0)*100)+'%');
 $$('[data-met="out"] .ch').forEach((c,i)=>c.style.opacity=CL.includes(i)?1:.3);
 requestAnimationFrame(frame)}
function renderStatus(){if(!D)return;const p=curPreset(),r=E.running;
 $('#iEng').textContent=!E.ready?'non pronto':r?'attivo':'fermo';
 $('#iIn').textContent=r?E.st.input.name:'—';$('#iOut').textContent=r?E.st.output.name:'—';
 $('#iDsp').textContent=(D.dsp.on?p.name:'DSP spento')+' · '+D.dsp.layout+(p.night?' · notte':'');
 $('#onair').className='led'+(r?(D.dsp.on?' ok':''):'');
 $('#pSt').textContent=r?(E.measuring?'Misura in corso':D.dsp.on?'Correzione attiva':'Passante (DSP spento)'):'Spento';
 $('#pSub').textContent=r?(D.mute?'Muto':'Tutto l\'audio del PC passa dal DSP'):'Correzione non attiva';
 $('#vv').textContent=(D.vol>0?'+':'')+D.vol.toFixed(1)+' dB';
 $('#bMute').classList.toggle('on',D.mute);$('#bMute').textContent=D.mute?'Muto attivo':'Muto';
 $('#bEng').textContent=r?'Ferma la correzione':'Avvia la correzione';$('#bEng').classList.toggle('on',r);
 document.querySelectorAll('[data-a="lay"]').forEach(b=>b.classList.toggle('act',b.dataset.v===D.dsp.layout));
 $('#upOff').classList.toggle('act',(p.upmix||'off')==='off');$('#upAuto').classList.toggle('act',p.upmix==='auto'||p.upmix==='on');
 $('#bDsp').classList.toggle('act',D.dsp.on);$('#bDsp').textContent=D.dsp.on?'DSP attivo':'DSP spento';
 $('#bNight').classList.toggle('act',!!p.night);$('#eAuto').checked=!!D.auto;
 const m=E.m,st=E.st;
 $('#eInfo').innerHTML=r&&st?[
  ['Ingresso',st.input.ch+' canali · '+st.input.rate+' Hz'],['Uscita',st.output.ch+' canali · '+st.output.rate+' Hz'],
  ['Ritardo aggiunto',m?m.latencyMs+' ms':'—'],['Deriva orologi',m?m.adj+' ppm':'—'],['Interruzioni',m?String(m.under):'—'],
  ['Stereo → 5.1',E.up?'attivo':'no']].map(([a,b])=>`<dt>${a}</dt><dd>${esc(b)}</dd>`).join(''):'<dt>Stato</dt><dd>fermo</dd>'}
function route(){const h=location.hash.replace('#','');const v=KEYS.includes(h)?h:'motore';
 KEYS.forEach(x=>$('#v-'+x).classList.toggle('cur',x===v));$$('#nav a').forEach(a=>a.classList.toggle('cur',a.getAttribute('href')==='#'+v));
 if(v==='impostazioni')renderSettings();window.__routed&&window.__routed(v)}
window.addEventListener('hashchange',route);
// controlla su GitHub se c'è una versione più nuova (solo lettura, nessun dato inviato)
const REPO='orlandinialle12/RoomCurve';let UPD=null;
const vnum=v=>String(v||'').replace(/^v/,'').split('.').map(x=>parseInt(x)||0);
const newer=(a,b)=>{const x=vnum(a),y=vnum(b);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0)}return false};
async function checkUpdate(){try{const i=await X.appInfo();const c=new AbortController();setTimeout(()=>c.abort(),8000);
 const r=await fetch('https://api.github.com/repos/'+REPO+'/releases/latest',{signal:c.signal,headers:{Accept:'application/vnd.github+json'}});if(!r.ok)return;const j=await r.json();
 if(j&&j.tag_name&&newer(j.tag_name,i.version)){UPD={v:j.tag_name.replace(/^v/,''),url:j.html_url||('https://github.com/'+REPO+'/releases/latest')};toast('È disponibile RoomCurve '+UPD.v+': scaricala da Opzioni');updBox()}}catch(e){}}
function updBox(){const b=$('#updBox');if(!b)return;b.hidden=!UPD;if(UPD)b.innerHTML='<b>È disponibile RoomCurve '+esc(UPD.v)+'</b><div class="row"><button data-a="upd">Scarica la nuova versione</button></div>'}
async function renderSettings(){try{$('#pCinema').hidden=!(await X.hasCinema())}catch(e){}$('#sLogin').checked=await X.getLogin();const i=await X.appInfo();$('#appInfo').textContent='Versione '+i.version+' · dati in '+i.data+(i.engine?'':' · MOTORE NON TROVATO');updBox()}

document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,p=curPreset();
 if(b.tagName==='A')e.preventDefault();
 switch(a){
  case'eng-start':E.running?stopEngine():startEngine();break;
  case'dev-ref':X.engine({cmd:'devices'});break;
  case'v-up':D.vol=Math.min(12,Math.round((D.vol+1)*10)/10);applyVol();save();break;
  case'v-dn':D.vol=Math.max(-60,Math.round((D.vol-1)*10)/10);applyVol();save();break;
  case'mute':D.mute=!D.mute;applyVol();save();break;
  case'lay':D.dsp.layout=b.dataset.v;save();applyDSP();renderTest();break;
  case'up':p.upmix=b.dataset.v;save();applyDSP();break;
  case'dsp-on':D.dsp.on=!D.dsp.on;save();applyDSP();break;
  case'night':p.night=!p.night;save();applyDSP();break;
  case'tch':{const i=+b.dataset.i;if(i===tCh)stopTest();else test(i);break}
  case'tstop':stopTest();break;
  case'tcyc':if(cyc){stopTest()}else{let i=0;const L=chList();test(L[0],true);cyc=setInterval(()=>{i=(i+1)%L.length;test(L[i],true)},2500);renderTest()}break;
  case'url':X.openUrl(b.dataset.u);break;
  case'cpl':X.openSoundCpl();break;
  case'quit':X.quit();break;
  case'logs':X.openLogs();break;
  case'cfg-exp':{const ok=await X.saveText('roomcurve-configurazione.json',JSON.stringify(D,null,1));if(ok)toast('Configurazione esportata');break}
  case'cfg-imp':{const f=await X.openText(['json']);if(!f)break;try{const o=JSON.parse(f.text);if(!o.dsp)throw 0;D=merge({...o,eng:D.eng});save();await applyDSP();window.__renderDsp&&window.__renderDsp();toast('Configurazione importata')}catch(err){toast('File non valido')}break}
  case'upd':{if(UPD)X.openUrl(UPD.url);break}
  case'vbcable':{if(!X.installVbcable){toast('Disponibile solo nel programma installato');break}toast('Scarico VB-CABLE dal sito ufficiale…');const c=await X.installVbcable();toast(c===0?'Setup di VB-CABLE chiuso: riavvia il PC, poi imposta CABLE Input in 5.1':'VB-CABLE non installato: scaricalo da vb-audio.com/Cable');break}
  case'imp-cinema':{const r=await X.importCinema();if(!r.ok){toast(r.msg);break}
   try{const o=JSON.parse(r.cfg);D.dsp={...D.dsp,...o.dsp,presets:(o.dsp.presets||[]).map(q=>DSP.normPreset(q))};if(!D.dsp.presets.length)D.dsp.presets=[DSP.normPreset({name:'Predefinito'})];if(!D.dsp.presets.some(q=>q.id===D.dsp.cur))D.dsp.cur=D.dsp.presets[0].id;
    if(o.calib)D.calib={...DEF.calib,...o.calib};for(const k in FIRS)delete FIRS[k];save();await applyDSP();window.__renderDsp&&window.__renderDsp();
    toast('Importati '+D.dsp.presets.length+' preset da Cinema'+(r.files?' e '+r.files+' file di misure/FIR':''))}catch(err){toast('Configurazione di Cinema non leggibile')}break}
 }
 renderStatus()});
document.addEventListener('change',e=>{const t=e.target;
 if(t.id==='eIn'||t.id==='eOut'){const d=E.devs.find(x=>x.id===t.value);if(t.id==='eIn'){D.eng.in=t.value;D.eng.inName=d?d.name:''}else{D.eng.out=t.value;D.eng.outName=d?d.name:''}save();renderDevs();if(E.running)startEngine()}
 else if(t.id==='eAuto'){D.auto=t.checked;save()}
 else if(t.id==='sLogin'){X.setLogin(t.checked)}});
X.on('tray',v=>{if(v==='toggle-dsp'){D.dsp.on=!D.dsp.on;save();applyDSP();toast(D.dsp.on?'DSP attivo':'DSP spento')}});

window.__app={wch,chList,LAYOUTS,get AC(){return AC},get D(){return D},get E(){return E},sinkCtx,save,ev,toast,esc,$,$$,uid,clamp,LBL,audio,applyDSP,curPreset,setPreset,saveFir,loadFir,FIRS,X,
 stopAll,measureEnd,renderStatus,renderTest,buildMeters:()=>{}};

(async()=>{let raw=null;try{raw=JSON.parse(await X.loadCfg()||'null')}catch(e){}D=merge(raw);
 renderTest();renderStatus();route();requestAnimationFrame(frame);
 if(!location.hash)location.hash='motore';
 X.engine({cmd:'devices'});setTimeout(checkUpdate,4000)})();
}
