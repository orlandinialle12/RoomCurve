/* RoomCurve - interfaccia: motore nativo, preset, calibrazione */
{
const X=window.cabina,DSP=window.CinemaDSP;
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const LBL=['L','R','C','LFE','Ls','Rs','Lr','Rr'];
const VIEWS=[['motore','Correzione','<path d="M3 12h4l3-8 4 16 3-8h4"/>'],['dsp','DSP','<path d="M4 20V10M4 6V4M12 20v-6M12 10V4M20 20v-4M20 12V4"/><path d="M2 10h4M10 10h4M18 16h4"/>'],['calibrazione','Calibra','<path d="M12 3v4M7 7l2 3M17 7l-2 3"/><circle cx="12" cy="14" r="5"/><path d="M12 19v2"/>'],['rta','RTA','<path d="M4 20v-6M8 20v-10M12 20v-14M16 20v-8M20 20v-4"/>'],['assistente','Assistente IA','<path d="M12 3v3M5.6 6.6l2.1 2.1M3 13h3M18 13h3M16.2 8.7l2.1-2.1"/><path d="M7 14a5 5 0 1 1 10 0c0 2-1.5 3-2.5 4h-5C8.5 17 7 16 7 14zM10 21h4"/>'],['guida','Guida','<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.5"/>'],['impostazioni','Opzioni','<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>']];
const KEYS=VIEWS.map(v=>v[0]);
$('#nav').innerHTML=VIEWS.map(([k,l,i])=>`<a href="#${k}"${k==='dsp'||k==='rta'?' class="adv"':''}${k==='impostazioni'?' style="margin-top:auto"':''}><svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg>${l}</a>`).join('')+
 // Semplice / Esperto sempre a portata di mano, in fondo alla barra laterale
 `<div class="uisw" role="group" aria-label="Interfaccia"><button data-a="ui" data-v="simple" id="swS">Semplice</button><button data-a="ui" data-v="expert" id="swE">Esperto</button></div>`;

/* ---------- dati ---------- */
const DEF={vol:0,volMax:6,abMatch:true,loud:false,loudRef:0,remote:{on:false,key:'',port:8780},mute:false,auto:true,ui:'',profile:'film',autoProf:true,tone:null,guide:{on:true},eng:{kind:'',in:'',out:'',inName:'',outName:'',mode:'exclusive',asio:''},
 cam:{path:'',backend:'',capture:'',playback:'',inCh:8,outCh:8,rate:48000,inOrder:'wav',outOrder:'wav',port:1234,chunk:1024,makeDefault:true},
 dsp:{on:true,layout:'5.1',cur:'',presets:[]},proc:{type:'none'},
 calib:{target:'xs',custom:[{f:20,db:3},{f:200,db:0},{f:2000,db:0},{f:20000,db:-4}],fmin:20,fmax:20000,maxBoost:3,mode:'peq',subOffset:10,positions:5,mic:null,firstWeight:2}};
function merge(d){d=d||{};const o={...DEF,...d};for(const k of ['eng','cam','dsp','calib','guide'])o[k]={...DEF[k],...(d[k]||{})};o.proc={type:'none'};
 // chi aveva già scelto il collegamento alla scheda lo tiene: la scelta automatica di ASIO vale solo per le installazioni nuove
 if(d.eng&&d.eng.mode&&o.eng.modeSet==null)o.eng.modeSet=true;
 // la vecchia "modalità notte" del preset diventa il profilo Notte
 if(!d.profile&&(d.dsp&&d.dsp.presets||[]).some(p=>p&&p.night))o.profile='night';
 // bassi, alti e dialoghi di ogni profilo (Notte parte con i dialoghi +3 dB, come prima)
 const T0={film:{b:0,t:0,d:0},music:{b:0,t:0,d:0},night:{b:0,t:0,d:3}};o.tone={};for(const k in T0)o.tone[k]={...T0[k],...((d.tone||{})[k]||{})};
 o.backups=Array.isArray(d.backups)?d.backups:[];o.history=Array.isArray(d.history)?d.history:[];o.myCurves=Array.isArray(d.myCurves)?d.myCurves:[];
 o.dsp.presets=(o.dsp.presets||[]).map(p=>{const q=DSP.normPreset(p);q.night=false;return q});if(!o.dsp.presets.length)o.dsp.presets=[DSP.normPreset({name:'Predefinito'})];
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
// spia di saturazione: resta accesa finché non la tocchi (picco a ≥ −0,1 dBFS)
const CLIP={in:new Array(8).fill(0),out:new Array(8).fill(0)};

/* ---------- impianti: canali usati (0 L, 1 R, 2 C, 3 LFE, 4 Ls, 5 Rs, 6 Lb, 7 Rb) ---------- */
const LAYOUTS={'2.0':[0,1],'2.1':[0,1,3],'5.1':[0,1,2,3,4,5],'7.1':[0,1,2,3,4,5,6,7]};
const chList=()=>LAYOUTS[D&&D.dsp.layout]||LAYOUTS['5.1'];

/* ---------- preset -> configurazione del motore ---------- */
const BW=DSP.BW_DB;
const coef=(t,f,q,g,fs)=>DSP.biquadCoefs(t,f,q,g||0,fs);
// la configurazione per il motore (Windows o CamillaDSP) la prepara dsp.js: una sola fonte per filtri e matrici
/* ---------- profili d'ascolto: Film (com'è il preset), Musica (bassi e alti propri; lo stereo segue «Contenuti stereo»), Notte (esplosioni più basse, dialoghi più alti) ---------- */
const PROFILES=[['film','Film'],['music','Musica'],['night','Notte']];
// bassi e alti "a gusto": due filtri a mensola su tutti i canali (gli alti non sul sub), sopra la calibrazione
function profiled(p){if(E.plain)return{...p,night:false};const f=D.profile||'film',T=D.tone[f]||{};const q={...p,night:f==='night',dialog:(+p.dialog||0)+(+T.d||0)};/* la scelta «Contenuti stereo» (Lascia in stereo / Converti in 5.1) vale in tutti i profili, anche Musica */
 if(+T.b||+T.t)q.ch=p.ch.map((c,k)=>{const add=[];if(+T.b)add.push({type:'lowshelf',f:120,q:0.7,g:+T.b,on:true,tone:true});if(+T.t&&k!==3)add.push({type:'highshelf',f:3500,q:0.7,g:+T.t,on:true});return{...c,peq:[...(c.peq||[]),...add]}});
 // dialoghi: più volume al centrale e più "presenza" (2,5 kHz) sul centrale e sulle frontali, così si sentono anche con i film in stereo
 // (in stereo il centrale non suona: alzarlo da solo non cambierebbe niente)
 if(+T.d)q.ch=(q.ch||p.ch).map((c,k)=>[0,1,2].includes(k)?{...c,peq:[...(c.peq||[]),{type:'peaking',f:2500,q:0.9,g:+T.d*(k===2?0.5:0.6),on:true}]}:c);
 // volume basso più pieno (loudness, come Dynamic EQ): a volume basso l'orecchio sente meno bassi e alti, quindi li alza un po'
 const L=loudGains();if(L.b||L.t)q.ch=(q.ch||p.ch).map((c,k)=>{const add=[];if(L.b)add.push({type:'lowshelf',f:100,q:0.7,g:L.b,on:true,tone:true});if(L.t&&k!==3)add.push({type:'highshelf',f:10000,q:0.7,g:L.t,on:true});return{...c,peq:[...(c.peq||[]),...add]}});
 return q}
// sotto il volume di riferimento (0 dB = quello della calibrazione): bassi +0,35 dB e alti +0,08 dB per ogni dB in meno, al massimo +10 e +3 dB
function loudGains(){if(!D||!D.loud)return{b:0,t:0};const a=Math.max(0,(+D.loudRef||0)-D.vol);return{b:Math.round(Math.min(10,a*0.35)*2)/2,t:Math.round(Math.min(3,a*0.08)*2)/2}}
let loudKey='',loudT=null;
// Prima/Dopo alla pari: senza correzione il volume scende di quanto la correzione abbassa in media le casse, così si confronta il suono e non il volume
// "Prima" bypassa il DSP; abOff mantiene il volume confrontabile con "Dopo".
function abOff(){if(D.dsp.on||D.abMatch===false)return 0;const c=curPreset().calib;return c&&isFinite(c.eqLevel)?Math.max(-10,Math.min(3,+c.eqLevel)):0}
const beforeMode=()=>!!D&&!D.dsp.on&&!E.measuring;
function neutral(p){return{...p,ch:p.ch.map(c=>({...c,peq:[],geq:null})),bassSup:[],bassMimo:false,useFir:false,dialog:0}}
// margine automatico contro la saturazione: calcolato a ogni compilazione sul profilo completo (vale anche con "Prima")
let HR=0;
// pareggio del livello fra gli slot (misurato con il rumore rosa nella pagina RTA)
function slotTrim(){if(D.abMatch===false||!D.dsp.on)return 0;const t=+curPreset().lvlTrim;return isFinite(t)?Math.max(-6,Math.min(6,t)):0}
const outVol=()=>D.vol+abOff()+slotTrim()-HR;
async function compile(){
 const bf=beforeMode(),p=bf?neutral(curPreset()):profiled(curPreset()),fs=(E.st&&E.st.output&&E.st.output.rate)||48000;
 const fir=p.useFir?await loadFir(p.id):null;
 try{/* margine solo per la correzione della stanza: i toni del profilo e il volume basso più pieno sono scelte d'ascolto, se servono li tiene a bada il limitatore (altrimenti +6 dB di bassi abbasserebbero di 6 dB medi e alti) */const full=curPreset(),ff=full.useFir?(fir&&!bf?fir:await loadFir(full.id)):null;HR=DSP.headroomDb(full,{layout:D.dsp.layout,fs,fir:ff})}catch(e){HR=0}
 return DSP.engineConfig(p,{art:true,layout:D.dsp.layout,fs,dspOn:D.dsp.on,vol:outVol(),mute:D.mute||(E.measuring&&!viaVirt()),firB64:fir?fir.map(a=>a?b64f(a):null):null,bypass:E.measuring&&viaVirt(),
  // misura di un sub in più: il segnale LFE va solo a lui, sull'uscita scelta in Calibra
  bypassSub:E.measSub||0,subOut:E.measSub&&D.calib.subs&&D.calib.subs.out?[[D.calib.subs.out[E.measSub-8],E.measSub]]:undefined})}
// motore: quello di Windows (engine/*.cs) oppure CamillaDSP (camengine.js), stessi comandi ed eventi
let PLAT='win32';
const camMode=()=>!!D&&D.eng.kind==='camilla';
const ENG=o=>camMode()?window.CamEngine.cmd(o):X.engine(o);
// dove suonano misure e prove: con CamillaDSP passano dalla scheda virtuale (il DSP va in passante durante le misure)
// con l'uscita esclusiva o ASIO la scheda vera è occupata dal motore: anche le misure passano dalla scheda virtuale, con il DSP in passante
const viaVirt=()=>camMode()||(D.eng.mode||'exclusive')!=='shared';
const measSink=()=>viaVirt()?D.eng.inName:D.eng.outName;
function camDefaults(){const c=D.cam,P=window.CinemaCamilla.PRESETS,pr=PLAT==='darwin'?P.mac:PLAT==='win32'?P.win:P.linux;
 if(!c.backend){c.backend=pr.capture.type;c.capture=pr.capture.device;c.inOrder=pr.inOrder;c.outOrder=pr.outOrder}
 D.eng.inName=c.backend==='Pulse'?'RoomCurve':c.backend==='CoreAudio'?(c.capture||'BlackHole'):c.backend==='Wasapi'?'CABLE Input':(c.capture||'');D.eng.outName=c.playback||''}
let apT=null;
// ogni profilo può ricordare il suo slot: cambiando profilo (a mano, in automatico, dal telefono o dal vassoio) si passa allo slot legato
let profSeen=null;
function followProfile(){const f=D.profile||'film';if(profSeen===null){profSeen=f;return}if(f===profSeen)return;profSeen=f;
 if(!D.profSlotOn)return;const id=(D.profSlot||{})[f];if(id&&id!==D.dsp.cur&&D.dsp.presets.some(p=>p.id===id)){D.dsp.prev=D.dsp.cur;D.dsp.cur=id;ev('dsp','preset '+curPreset().name+' (profilo '+f+')')}}
function applyDSP(){followProfile();return new Promise(res=>{clearTimeout(apT);apT=setTimeout(async()=>{try{const cfg=await compile();await ENG({cmd:'config',cfg})}catch(e){ev('err','config: '+e.message)}renderStatus();window.__dspChanged&&window.__dspChanged();res()},60)})}
// con chi confrontare: la calibrazione usata prima, altrimenti un altro slot salvato
function savedSlots(){return(D.calib.slots||[]).map((s,i)=>s&&D.dsp.presets.find(p=>p.id===s.id)?{i,p:D.dsp.presets.find(p=>p.id===s.id)}:null).filter(Boolean)}
function swapTarget(){const pv=D.dsp.prev;if(pv&&pv!==D.dsp.cur&&D.dsp.presets.some(q=>q.id===pv))return pv;const o=savedSlots().find(x=>x.p.id!==D.dsp.cur);return o?o.p.id:null}
function setPreset(id,why){if(!D.dsp.presets.some(p=>p.id===id))return;if(D.dsp.cur!==id)D.dsp.prev=D.dsp.cur;D.dsp.cur=id;if(D.profSlotOn){D.profSlot=D.profSlot||{};D.profSlot[D.profile||'film']=id}save();applyDSP();applyVol();ev('dsp','preset '+curPreset().name+(why?' ('+why+')':''))}
// volume massimo di sicurezza (Opzioni): vale per tutti i comandi, telefono e tastiera compresi
const vmax=()=>Math.max(-40,Math.min(12,D&&D.volMax!=null?+D.volMax:12));
function applyVol(){if(D.vol>vmax())D.vol=vmax();const lk=JSON.stringify(loudGains());if(lk!==loudKey){const first=!loudKey;loudKey=lk;if(!first){clearTimeout(loudT);loudT=setTimeout(()=>applyDSP(),300)}}const c=viaVirt();ENG({cmd:'volume',db:c&&E.measuring?0:outVol(),mute:c?D.mute&&!E.measuring:D.mute||E.measuring});renderStatus()}

/* ---------- Web Audio: solo per prove e misure ---------- */
let AC=null,TC=null,TN=null,TB=null,tCh=-1,cyc=null;
async function sinkFor(name){if(!name)return null;try{const L=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audiooutput'&&d.deviceId!=='default'&&d.deviceId!=='communications');
 const n=name.toLowerCase();return(L.find(d=>d.label.toLowerCase()===n)||L.find(d=>d.label&&(d.label.toLowerCase().includes(n)||n.includes(d.label.toLowerCase().replace(/\s*\(.*$/,'')))))?.deviceId||null}catch(e){return null}}
// canale RoomCurve (L R C LFE Ls Rs Lr Rr) -> posizione nell'uscita del browser. Con 8 canali Windows mette prima i posteriori (4,5) e poi i laterali (6,7)
function wch(ctx,ch){const n=ctx&&ctx.destination?ctx.destination.channelCount:2;return n>=8&&ch>=4&&ch<=7?[6,7,4,5][ch-4]:ch}
async function sinkCtx(ctx,name){const id=await sinkFor(name);if(id&&ctx.setSinkId){try{await ctx.setSinkId(id)}catch(e){}}try{ctx.destination.channelCount=ctx.destination.maxChannelCount}catch(e){}return!!id}
function audio(){if(AC){AC.resume().catch(()=>{});return}
 try{AC=new AudioContext({latencyHint:'playback'});sinkCtx(AC,measSink())}catch(e){AC=null;toast('Audio del browser non disponibile')}}
// La calibrazione misura gli altoparlanti senza correzione: durante la misura il motore resta muto
function stopAll(){stopTest();E.measuring=true;applyVol();if(viaVirt())applyDSP()}
function measureEnd(){E.measuring=false;applyVol();if(viaVirt())applyDSP()}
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
// driver ASIO della stessa scheda dell'uscita (per nome): se c'è è il collegamento migliore. I driver generici (ASIO4ALL, FlexASIO) no
function asioFor(outName,list){const W=s=>String(s||'').toLowerCase().replace(/\(.*?\)/g,' ').split(/[^a-z0-9]+/).filter(w=>w.length>=4&&!/^(altoparlanti|speakers?|audio|device|output|digital|driver|asio|high|definition|usb2?|interface|line|uscita|realtek)$/.test(w));
 const o=new Set([...W(outName),...(String(outName||'').match(/\(([^)]+)\)/)||['',''])[1].toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>=4)]);
 return(list||[]).filter(n=>!/asio4all|flexasio|generic|asio2wasapi/i.test(n)).find(n=>W(n).some(w=>o.has(w)))||null}
/* ---------- errori spiegati: cosa è successo e cosa fare, con il pulsante per farlo quando si può ---------- */
function explain(raw){const m=String(raw&&raw.message||raw||''),n=raw&&raw.name||'';
 const R=(t,f,fix)=>({t,f,fix,raw:m});
 if(n==='NotAllowedError'||/permission|not allowed/i.test(m))return R('Il microfono è bloccato dalle impostazioni del sistema.',PLAT==='darwin'?'Apri Impostazioni di Sistema > Privacy e sicurezza > Microfono e attiva RoomCurve, poi riapri il programma.':'Apri Impostazioni di Windows > Privacy e sicurezza > Microfono e attiva "Consenti alle app desktop di accedere al microfono".');
 if(n==='NotFoundError'||n==='OverconstrainedError'||/requested device not found|could not start audio source/i.test(m))return R('Il microfono scelto non si trova o è usato da un altro programma.','Collegalo di nuovo, chiudi gli altri programmi che lo usano (REW, Zoom…) e sceglilo nel passo Microfono.',['cal-mic','Vai al microfono']);
 if(/8889000A|DEVICE_IN_USE|in use|già in uso/i.test(m))return R('La scheda audio è già usata in modo esclusivo da un altro programma (per esempio REW, un lettore musicale o un altro programma audio).','Chiudi l\'altro programma e premi Avvia la correzione, oppure usa il modo condiviso.',['mode-shared','Usa il modo condiviso']);
 if(/ASIO non disponibile|nessun driver ASIO|il driver non/i.test(m))return R('Il driver ASIO non si è aperto (spesso è già usato da un altro programma, oppure non accetta 48 kHz): RoomCurve è passato a WASAPI esclusivo.','Chiudi gli altri programmi che usano la scheda, oppure resta in WASAPI esclusivo: la qualità è la stessa.',['mode-excl','Usa WASAPI esclusivo']);
 if(/modo esclusivo/i.test(m))return R('La scheda non accetta il modo esclusivo: RoomCurve usa il modo condiviso, che funziona ma passa dal mixer di Windows.','Nelle impostazioni audio classiche di Windows metti la scheda a 48 kHz e in 5.1 o 7.1, e togli i "miglioramenti audio".',['cpl','Apri le impostazioni audio']);
 if(/stessa scheda/i.test(m))return R('Sorgente e uscita sono la stessa scheda.','La sorgente deve essere la scheda virtuale (CABLE Input), l\'uscita la scheda audio vera collegata all\'impianto.');
 if(/Formato della scheda virtuale|nessun formato accettato/i.test(m))return R('La scheda audio non accetta questo formato.','Nelle impostazioni audio classiche di Windows metti la scheda a 48 kHz, 24 bit, in 5.1 o 7.1.',['cpl','Apri le impostazioni audio']);
 if(/8889000[456]|INVALIDATED|Element not found|dispositivo cambiato|Uscita fermata|Cattura fermata/i.test(m)){
  // la scheda d'uscita scelta non c'è proprio (cuffie staccate, altro PC): l'audio non passa da RoomCurve, quindi Prima e Dopo suonano uguali
  const ds=(typeof E!=='undefined'&&E.devs)||[],o=D.eng&&D.eng.out;
  if(o&&ds.length&&!ds.some(d=>d.id===o))return R(`La scheda d'uscita scelta${D.eng.outName?' ('+D.eng.outName+')':''} non è collegata: la correzione è ferma e l'audio non passa da RoomCurve, per questo Prima e Dopo suonano uguali.`,'Collegala, oppure in Correzione scegli come uscita la scheda collegata alle casse. Poi controlla che in Windows l\'uscita predefinita sia CABLE Input.');
  return R('La scheda audio è stata scollegata, oppure Windows l\'ha cambiata (cuffie, HDMI, aggiornamento dei driver).','RoomCurve riprova da solo ogni 3 secondi. Se non riparte, ricollega la scheda e premi Aggiorna schede.',['dev-ref','Aggiorna schede']);}
 if(/Non trovo il programma camilladsp/i.test(m))return R('Non trovo CamillaDSP, il programma che fa la correzione su Linux e Mac.','Scarica CamillaDSP versione 4 per il tuo sistema, mettilo nella cartella home oppure indicalo con Scegli….',['url:https://github.com/HEnquist/camilladsp/releases','Scarica CamillaDSP']);
 if(/CamillaDSP non risponde/i.test(m))return R('CamillaDSP è partito ma non risponde.','Controlla che sia la versione 4 e che nessun altro CamillaDSP sia già aperto, poi riavvia la correzione.');
 if(/pactl/i.test(m))return R('Su Linux manca il comando pactl, che serve per creare la scheda virtuale.','Installa il pacchetto pulseaudio-utils (sudo apt install pulseaudio-utils), poi riavvia la correzione.');
 if(/Motore audio non trovato/i.test(m))return R('Il motore audio di RoomCurve manca (forse l\'antivirus l\'ha tolto).','Reinstalla RoomCurve, ed eventualmente aggiungi la sua cartella alle eccezioni dell\'antivirus.');
 return R(m,'',m?['restart','Riavvia la correzione']:null)}
function errHtml(e){if(!e||!e.t)return'';return`<b>${esc(e.t)}</b>${e.f?` <span>${esc(e.f)}</span>`:''}${e.fix?` <button class="sm" data-a="fix" data-v="${esc(e.fix[0])}">${esc(e.fix[1])}</button>`:''}${e.t!==e.raw?`<small class="raw">${esc(e.raw)}</small>`:''}`}
const isReal=n=>/xmos|diyinhk|usb audio/i.test(n||'');
function renderDevs(){if(camMode()){renderCam();return}const R=E.devs;
 const opt=(sel,pick)=>R.map(d=>`<option value="${esc(d.id)}"${d.id===sel?' selected':''}>${esc(d.name)} · ${d.ch} canali · ${(d.rate/1000).toFixed(1)} kHz</option>`).join('');
 if(!R.some(d=>d.id===D.eng.in)){const v=R.find(d=>isVirt(d.name));if(v){D.eng.in=v.id;D.eng.inName=v.name}}
 if(!R.some(d=>d.id===D.eng.out)){const v=R.find(d=>isReal(d.name))||R.find(d=>!isVirt(d.name)&&d.ch>2);if(v){D.eng.out=v.id;D.eng.outName=v.name}}
 $('#eIn').innerHTML='<option value="">— scegli —</option>'+opt(D.eng.in);$('#eOut').innerHTML='<option value="">— scegli —</option>'+opt(D.eng.out);
 const AS=E.asio||[],rec=asioFor(D.eng.outName,AS);
 if(!D.eng.modeSet&&rec&&D.eng.mode!=='asio'){D.eng.mode='asio';D.eng.asio=rec;save()}
 const md=D.eng.mode||'exclusive';$('#eMode').value=md;$('#asioRow').hidden=md!=='asio';
 $('#eAsio').innerHTML=AS.length?AS.map(n=>`<option${n===D.eng.asio?' selected':''}>${esc(n)}</option>`).join(''):'<option value="">nessun driver ASIO installato</option>';
 const vi=R.find(d=>d.id===D.eng.in);let msg='';
 if(!R.some(d=>isVirt(d.name))){checkVbc();msg=VBC==='broken'?'VB-CABLE è installato ma Windows non riesce ad avviarlo (in Gestione dispositivi ha il triangolo giallo, di solito codice 10): premi "Ripara VB-CABLE" e poi riavvia il PC.':'Non vedo la scheda virtuale VB-CABLE: installala con il pulsante qui sotto (vedi Guida).'}
 else if(vi&&vi.ch<6)msg='La scheda virtuale è impostata a '+vi.ch+' canali: mettila in 5.1 o 7.1 da Windows (vedi Guida), altrimenti i film arrivano in stereo.';
 else if(vi&&!vi.isDefault)msg='Consiglio: rendi "'+vi.name+'" il dispositivo predefinito di Windows, così tutti i programmi passano dalla correzione.';
 const er=E.err||(E.running&&E.warn);$('#eMsg').innerHTML=er?errHtml(explain(er)):esc(msg);$('#eMsg').classList.toggle('errbox',!!er);
 const ar=$('#asioRec');if(ar){ar.hidden=!rec;ar.textContent=rec?(md==='asio'&&D.eng.asio===rec?'ASIO scelto da solo: è il driver della tua scheda ('+rec+'), il collegamento più diretto.':'Consiglio: la tua scheda ha il suo driver ASIO ('+rec+'), il collegamento più diretto.'):''}
 const vr=$('#vbcRow');if(vr){vr.hidden=R.some(d=>isVirt(d.name));const b=vr.querySelector('button');if(b)b.textContent=VBC==='broken'?'Ripara VB-CABLE (reinstalla)':'Scarica e installa VB-CABLE'}}
/* ---------- CamillaDSP: impostazioni ---------- */
let CAMDEV=null;
function renderEngKind(){if(!D)return;const k=$('#eKind');if(k){k.value=D.eng.kind||'native';k.options[0].disabled=PLAT!=='win32'}const c=camMode();$('#natBox').hidden=c;$('#camBox').hidden=!c;
 if(c)renderCam();else renderDevs()}
// cosa scaricare per CamillaDSP su questo sistema, con i pulsanti (prima la scheda virtuale, poi il programma)
function camGet(){const mac=PLAT==='darwin',win=PLAT==='win32';
 const f=mac?'camilladsp-macos-aarch64.tar.gz (Apple M1–M4) o camilladsp-macos-amd64.tar.gz (Intel)':win?'camilladsp-windows-amd64.zip':'camilladsp-linux-amd64.tar.gz';
 const bh=mac?'<li><b>BlackHole 16ch</b> (gratuito): la scheda virtuale dove suonano i programmi. <button class="sm" data-a="url" data-u="https://existential.audio/blackhole/">Scarica BlackHole</button></li>':'';
 return`<div class="note" style="margin:0 0 8px"><b>Serve${mac?'no':''}:</b><ul style="margin:4px 0 0 18px;padding:0">${bh}<li><b>CamillaDSP versione 4</b> (gratuito): il file ${f}. Estrai il programma camilladsp nella tua cartella utente (Home)${mac?' (poi la prima volta, se il Mac lo blocca: Impostazioni di Sistema › Privacy e sicurezza › Apri comunque)':''}, oppure sceglilo qui sotto. <button class="sm" data-a="url" data-u="https://github.com/HEnquist/camilladsp/releases/latest">Scarica CamillaDSP</button></li></ul></div>`}
function renderCam(){const b=$('#camBox');if(!b||!camMode())return;const c=D.cam,L=CAMDEV||{capture:[],playback:[]};
 // solo i sistemi audio che esistono su questo computer (idea di Antonio): niente CoreAudio su Linux o ALSA sul Mac
 const BE=[['Pulse','PulseAudio / PipeWire (Linux)','linux'],['Alsa','ALSA (Linux)','linux'],['CoreAudio','CoreAudio (macOS)','darwin'],['Wasapi','Wasapi (Windows)','win32']].filter(x=>x[2]===(PLAT==='darwin'||PLAT==='win32'?PLAT:'linux'));
 if(BE.length&&!BE.some(x=>x[0]===c.backend)){c.backend=BE[0][0];save()}
 const opts=(l,v)=>{const has=l.some(x=>x.id===v);return(v&&!has?`<option value="${esc(v)}" selected>${esc(v)}</option>`:'')+l.map(x=>`<option value="${esc(x.id)}"${x.id===v?' selected':''}>${esc(x.name)}</option>`).join('')};
 const hint=c.backend==='Pulse'?'RoomCurve crea da solo la scheda virtuale RoomCurve (8 canali) e la rende predefinita: tutti i programmi suonano lì e CamillaDSP manda il suono corretto alla scheda vera.'
  :c.backend==='CoreAudio'?'Installa BlackHole 16ch (gratuito, existential.audio/blackhole) e sceglilo come uscita del Mac in Impostazioni Suono: i programmi suonano lì e CamillaDSP manda il suono corretto alla scheda vera.'
  :c.backend==='Wasapi'?'Come con il motore di RoomCurve: i programmi suonano su CABLE Input, CamillaDSP lo ascolta da CABLE Output.'
  :'Con ALSA serve il modulo snd-aloop (sudo modprobe snd-aloop): i programmi suonano su Loopback,0 e CamillaDSP ascolta Loopback,1.';
 b.innerHTML=`${PLAT==='win32'?'<p class="warnline">CamillaDSP su Windows è sperimentale: il motore RoomCurve è consigliato. Se lo usi, in Pannello audio › Registrazione › CABLE Output › Proprietà › Avanzate scegli 8 canali, 48000 Hz (VB-CABLE parte con 2 canali), e la stessa frequenza sulla scheda di uscita.</p>':''}${camGet()}<label class="lbl" for="cBe">Sistema audio</label>${BE.length>1?`<select id="cBe">${BE.map(([v,l])=>`<option value="${v}"${v===c.backend?' selected':''}>${l}</option>`).join('')}</select>`:`<p style="margin:4px 0">${BE[0][1]}</p>`}
  <label class="lbl" for="cCap">Sorgente: scheda virtuale</label><select id="cCap"><option value="">— scegli —</option>${opts(L.capture,c.capture)}</select>
  <label class="lbl" for="cPlay">Uscita: scheda audio vera</label><select id="cPlay"><option value="">— scegli —</option>${opts(L.playback,c.playback)}</select>
  <div class="row" style="margin:6px 0 0"><label class="chk" style="margin:0;white-space:nowrap">Canali ingresso <select id="cInCh">${[2,6,8].map(n=>`<option${n==(c.inCh||8)?' selected':''}>${n}</option>`).join('')}</select></label><label class="chk" style="margin:0;white-space:nowrap">Canali uscita <select id="cOutCh">${[2,6,8].map(n=>`<option${n==c.outCh?' selected':''}>${n}</option>`).join('')}</select></label>
  <label class="chk" style="margin:0;white-space:nowrap">Frequenza <select id="cRate">${[44100,48000,96000].map(n=>`<option value="${n}"${n==c.rate?' selected':''}>${n/1000} kHz</option>`).join('')}</select></label>
  <label class="chk" style="margin:0;white-space:nowrap">Ordine canali <select id="cOrd"><option value="wav"${c.outOrder==='wav'?' selected':''}>standard (L R C LFE …)</option><option value="alsa"${c.outOrder==='alsa'?' selected':''}>ALSA hw (L R Ls Rs C LFE)</option></select></label></div>
  <label class="lbl" for="cPath">Programma camilladsp (versione 4)</label>
  <div class="row" style="margin:0"><input id="cPath" value="${esc(c.path)}" placeholder="cercato da solo (PATH, cartella home…)" style="flex:1;min-width:200px"><button data-a="cam-pick">Scegli…</button><button data-a="url" data-u="https://github.com/HEnquist/camilladsp/releases">Scarica</button></div>
  <p class="note">${hint}</p><p class="note">Con CamillaDSP "Converti in 5.1" non riconosce da solo i film già in 5.1: l'audio stereo resta in stereo.</p>${L.msg?`<p class="note bad">${esc(L.msg)}</p>`:''}
  <div class="row" style="margin:0"><button data-a="cam-yml">Esporta per CamillaDSP (.yml)</button></div>`;
 $('#eMsg').innerHTML=E.err?errHtml(explain(E.err)):'';$('#eMsg').classList.toggle('errbox',!!E.err);const vr=$('#vbcRow');if(vr)vr.hidden=true}
// stato del driver VB-CABLE (manca o guasto): chiesto a Windows una volta sola
let VBC=null,vbcAsk=false;function checkVbc(){if(vbcAsk||!X.vbcableStatus)return;vbcAsk=true;X.vbcableStatus().then(v=>{VBC=v;renderDevs()}).catch(()=>{})}
function startEngine(){E.warn='';
 if(camMode()){camDefaults();if(!D.cam.playback){toast('Scegli l\'uscita: la scheda audio vera');return}
  E.err='';applyDSP().then(()=>ENG({cmd:'start'})).then(()=>applyVol());D.eng.on=true;save();return}
 if(!D.eng.in||!D.eng.out){toast('Scegli sorgente e uscita');return}
 if(D.eng.in===D.eng.out){toast('Sorgente e uscita devono essere schede diverse');return}
 E.err='';applyDSP().then(()=>X.engine({cmd:'start',in:D.eng.in,out:D.eng.out,mode:D.eng.mode||'exclusive',asio:D.eng.asio||''}));D.eng.on=true;save()}
function stopEngine(){E.warn='';ENG({cmd:'stop'});D.eng.on=false;save()}
function onEng(m){
 switch(m.ev){
  case'ready':E.ready=true;E.err='';if(!camMode())X.engine({cmd:'devices'});break;
  case'camdevs':E.ready=true;CAMDEV=m;renderCam();if(!E.running&&D.auto&&D.eng.on!==false&&D.cam.playback&&!E.autoTried){E.autoTried=true;startEngine()}break;
  case'restarted':break;
  case'devices':E.ready=true;E.devs=m.render||[];E.asio=m.asio||[];renderDevs();
   if(!E.running&&D.auto&&D.eng.in&&D.eng.out&&!E.autoTried){E.autoTried=true;startEngine()}break;
  case'status':E.running=!!m.running;if(m.running){E.st=m;E.err='';if(camMode())camDefaults();else{D.eng.inName=m.input.name;D.eng.outName=m.output.name}save();if(!camMode())applyDSP();
    if(AC)sinkCtx(AC,measSink());if(TC){TC.close().catch(()=>{});TC=null}}else{LV.fill(0);LO.fill(0)}
   renderDevs();break;
  case'meters':E.m=m;autoProfile(m);for(let i=0;i<8;i++){LV[i]=Math.max(lv(m.inp[i]),LV[i]-.06);LO[i]=Math.max(lv(m.outp[i]),LO[i]-.06);if(m.inp[i]>=0.989)CLIP.in[i]=1;if(m.outp[i]>=0.989)CLIP.out[i]=1}
   if(m.up!==E.up){E.up=m.up;$('#upBadge').hidden=!m.up}break;
  case'upmix':E.up=m.active;$('#upBadge').hidden=!m.active;break;
  // i ripieghi (ASIO -> esclusivo -> condiviso) arrivano prima dello stato "attivo": restano visibili finché la correzione va
  case'error':if(/: uso (il modo condiviso|WASAPI esclusivo)/.test(m.msg))E.warn=m.msg;else E.err=m.msg;ev('motore',m.msg);toast(explain(m.msg).t);renderDevs();break;
  case'exit':E.running=false;E.ready=false;break;
 }
 renderStatus()}
X.on('engine',m=>{if(!camMode())onEng(m)});
window.CamEngine.on(m=>{if(camMode())onEng(m)});
const lv=pk=>pk>0?clamp((20*Math.log10(pk)+60)/60,0,1):0;
/* ---------- profilo automatico: audio con centrale/surround = Film, solo sinistro e destro = Musica.
   Cambia dopo qualche secondo di audio dello stesso tipo; la Notte scelta a mano non si tocca ---------- */
const AP={kind:'',t:0};
function autoProfile(m){if(!D||!D.autoProf||D.profile==='night'||E.measuring||!m.inp)return;
 const multi=[2,3,4,5,6,7].some(k=>(m.inp[k]||0)>0.002),st=(m.inp[0]||0)>0.003||(m.inp[1]||0)>0.003,kind=multi?'film':st?'music':'';
 if(!kind)return;const now=Date.now();if(kind!==AP.kind){AP.kind=kind;AP.t=now;return}
 if(now-AP.t<(kind==='music'?10000:3000)||D.profile===kind)return;   // 10 s di solo stereo, 3 s di multicanale
 D.profile=kind;save();applyDSP();applyVol();X.setTray&&X.setTray({profile:D.profile,dspOn:D.dsp.on});toast(kind==='film'?'Profilo automatico: Film (audio multicanale)':'Profilo automatico: Musica (audio stereo)')}

/* ---------- interfaccia ---------- */
function buildMeters(){$$('[data-met]').forEach(m=>m.innerHTML=LBL.map((l,i)=>`<div class="ch" data-ch="${i}"><b class="clip" data-a="clip-reset" title="Saturazione: tocca per spegnere"></b><div class="mt"><i data-c="${i}"></i></div><small>${l}</small></div>`).join(''))}
buildMeters();
const mIn=$$('[data-met="in"] .mt i'),mOut=$$('[data-met="out"] .mt i');
function frame(){const CL=D?chList():LAYOUTS['5.1'];
 mIn.forEach((m,i)=>m.style.height=(100-LV[i]*100)+'%');mOut.forEach((m,i)=>m.style.height=(100-(CL.includes(i)?LO[i]:0)*100)+'%');
 $$('[data-met="out"] .ch').forEach((c,i)=>c.style.opacity=CL.includes(i)?1:.3);
 $$('[data-met="in"] .clip').forEach((c,i)=>c.classList.toggle('on',!!CLIP.in[i]));$$('[data-met="out"] .clip').forEach((c,i)=>c.classList.toggle('on',!!CLIP.out[i]));
 requestAnimationFrame(frame)}
// nome breve della scheda: «CABLE Input (VB-Audio Virtual Cable)» → «CABLE Input», «Altoparlanti (DIYINHK USB Audio)» → «DIYINHK USB Audio»
function shortDev(n){n=String(n||'');const m=n.match(/^(.*?)\s*\((.+)\)\s*$/);if(!m)return n;return/^(altoparlanti|speakers?|cuffie|headphones|uscita digitale|digital output|line|linea|realtek.*|output)$/i.test(m[1].trim())?m[2].replace(/\s+(high definition )?audio$/i,'').trim()||m[2]:m[1]}
function renderStatus(){if(!D)return;remotePush();queueMicrotask(()=>document.querySelectorAll('.top .info dd').forEach(d=>{if(d.id!=='iIn'&&d.id!=='iOut'&&d.title!==d.textContent)d.title=d.textContent}));if(location.hash==='#guida')renderChecklist();const p=curPreset(),r=E.running;
 $('#iEng').textContent=!E.ready?'non pronto':r?'attivo':'fermo';
 {const a=r?E.st.input.name:'—',o=r?E.st.output.name:'—';$('#iIn').textContent=shortDev(a);$('#iIn').title=a;$('#iOut').textContent=shortDev(o);$('#iOut').title=o}
 const pn=(PROFILES.find(x=>x[0]===D.profile)||PROFILES[0])[1];
 $('#iDsp').textContent=D.dsp.layout+(D.dsp.on?'':' · prima (senza EQ)');{const sw=$('.swapb');if(sw){const t=swapTarget();sw.disabled=!t;sw.title=t?'Passa a: '+(D.dsp.presets.find(p=>p.id===t)||{}).name:'Salva almeno 2 slot per confrontarli'}}
 // calibrazione attiva: menu rapido con gli slot (e gli altri preset) nella barra in alto
 {const sl=$('#slotSel');if(sl){
  // prima gli slot salvati, poi gli altri preset; i nomi ripetuti (es. tanti «Predefinito») diventano «Predefinito 2», «Predefinito 3»…
  const sv=savedSlots().map(x=>x.p),ids=new Set(sv.map(p=>p.id)),oth=D.dsp.presets.filter(p=>!ids.has(p.id)),cnt={};
  const opt=q=>{const n=cnt[q.name]=(cnt[q.name]||0)+1;return`<option value="${esc(q.id)}"${q.id===D.dsp.cur?' selected':''}>${esc(q.name)}${n>1?' '+n:''}</option>`};
  const h=sv.map(opt).join('')+(oth.length?(sv.length?`<optgroup label="Altri preset">`:'')+oth.map(opt).join('')+(sv.length?'</optgroup>':''):'');if(sl.__h!==h&&document.activeElement!==sl){sl.__h=h;sl.innerHTML=h}sl.title=curPreset().name}}
 const pb=PROFILES.map(([k,l])=>`<button data-a="prof" data-v="${k}" class="${(D.profile||'film')===k?'act':''}">${l}</button>`).join('');
 if($('#prof').innerHTML!==pb)$('#prof').innerHTML=pb;if($('#profRow').innerHTML!==pb)$('#profRow').innerHTML=pb;
 const ab=$('#bAB'),ao=abOff();ab.classList.toggle('before',!D.dsp.on);
 ab.innerHTML=D.dsp.on?'Dopo<small>con la correzione</small>':'Prima<small>senza correzione'+(ao?' · '+ao.toFixed(1)+' dB':'')+'</small>';
 document.body.classList.toggle('simple',D.ui!=='expert');{const a=$('#swS'),b=$('#swE');if(a){a.classList.toggle('act',D.ui!=='expert');b.classList.toggle('act',D.ui==='expert')}}
 renderSum();renderGuide();renderTones();renderVlc();window.__refBox&&window.__refBox();
 $('#onair').className='led'+(r?(D.dsp.on?' ok':''):'');
 $('#pSt').textContent=r?(E.measuring?'Misura in corso':D.dsp.on?'Correzione attiva':'Passante (DSP spento)'):'Spento';
 $('#pSub').textContent=r?(D.mute?'Muto':'Tutto l\'audio del PC passa dal DSP'):'Correzione non attiva';
 const fd=faderTxt();$('#vv').innerHTML=fd?`${fd}<small>${(D.vol>0?'+':'')+D.vol.toFixed(1)} dB</small>`:(D.vol>0?'+':'')+D.vol.toFixed(1)+' dB';$('#vv').classList.toggle('fdr',!!fd);
 $('#bMute').classList.toggle('on',D.mute);$('#bMute').textContent=D.mute?'Muto attivo':'Muto';
 $('#bEng').textContent=r?'Ferma la correzione':'Avvia la correzione';$('#bEng').classList.toggle('on',r);
 document.querySelectorAll('[data-a="lay"]').forEach(b=>b.classList.toggle('act',b.dataset.v===D.dsp.layout));
 $('#upOff').classList.toggle('act',(p.upmix||'off')==='off');$('#upAuto').classList.toggle('act',p.upmix==='auto'||p.upmix==='on');{const r=$('#upStyleRow');if(r){r.hidden=(p.upmix||'off')==='off';r.querySelectorAll('[data-a="ups"]').forEach(b=>b.classList.toggle('act',(p.upStyle||'full')===b.dataset.v))}}
 $('#bDsp').classList.toggle('pri',D.dsp.on);$('#bDsp').textContent=D.dsp.on?'DSP attivo':'DSP spento';
 $('#eAuto').checked=!!D.auto;
 const m=E.m,st=E.st;
 $('#eInfo').innerHTML=r&&st?[
  ['Ingresso',st.input.ch+' canali · '+st.input.rate+' Hz'],['Uscita',st.output.ch+' canali · '+st.output.rate+' Hz'],...(st.output.mode?[['Collegamento',({exclusive:'WASAPI esclusivo',asio:'ASIO',shared:'WASAPI condiviso'})[st.output.mode]||st.output.mode],['Formato',st.output.format||'—']]:[]),
  ['Ritardo aggiunto',vlcMs()!=null?vlcMs()+' ms · nel lettore anticipa l\'audio di '+vlcMs()+' ms':'—'],...(camMode()?[['CamillaDSP',m&&m.adj!=null?String(m.adj):'—'],['Campioni tagliati',m&&m.under!=null?String(m.under):'—']]:[['Deriva orologi',m&&m.adj!=null?m.adj+' ppm':'—'],['Interruzioni',m&&m.under!=null?String(m.under):'—']]),
  ['Stereo → 5.1',E.up?'attivo':'no']].map(([a,b])=>`<dt>${a}</dt><dd>${esc(b)}</dd>`).join(''):'<dt>Stato</dt><dd>fermo</dd>'}
// manopola come sui processori cinema: 7.0 = livello di riferimento tarato con il microfono
const faderTxt=()=>D.ref&&D.ref.vol!=null&&D.showFader!==false?window.CinemaCal.faderOf(D.vol-D.ref.vol).toFixed(1):'';
// bassi, alti e dialoghi del profilo attivo
function renderTones(){const b=$('#tones');if(!b)return;const f=D.profile||'film',T=D.tone[f],pn=(PROFILES.find(x=>x[0]===f)||PROFILES[0])[1];$('#eAutoProf').checked=!!D.autoProf;
 const row=(k,l,mn,mx)=>`<label class="tone"><span>${l}</span><input type="range" min="${mn}" max="${mx}" step="0.5" value="${+T[k]||0}" data-tone="${k}" aria-label="${l}"><output class="tc">${(+T[k]>0?'+':'')+(+T[k]||0).toFixed(1)} dB</output></label>`;
 const h=`<div class="tonesh">Regolazioni del profilo <b>${pn}</b></div>${row('b','Bassi',-6,6)}${row('t','Alti',-6,6)}${row('d','Dialoghi',0,6)}<button class="sm" data-a="tone-reset">Azzera</button><label class="loud"><input type="checkbox" id="eLoud"${D.loud?' checked':''}> <span>Volume basso più pieno</span><small class="note">${D.loud?(()=>{const L=loudGains();return L.b||L.t?'ora: bassi +'+L.b.toFixed(1)+' dB, alti +'+L.t.toFixed(1)+' dB':'al volume della calibrazione non cambia niente'})():'alza bassi e alti quando abbassi il volume'}</small></label>${profSlotHtml()}`;
 if(b.__h!==h&&!b.contains(document.activeElement)){b.__h=h;b.innerHTML=h}}
function profSlotHtml(){const sv=savedSlots();if(sv.length<2&&!D.profSlotOn)return'';const m=D.profSlot||{};
 const lst=PROFILES.map(([k,l])=>{const p=D.dsp.presets.find(q=>q.id===m[k]);return l+': '+(p?esc(p.name.split(' · ')[0]):'—')}).join(' · ');
 return`<label class="loud"><input type="checkbox" id="eProfSlot"${D.profSlotOn?' checked':''}> <span>Ogni profilo ricorda il suo slot</span><small class="note">${D.profSlotOn?lst+'. Per cambiare: scegli il profilo, poi lo slot dal menu in alto.':'es. Film con i sub tutti insieme, Musica con i sub stereo'}</small></label>`}
// ritardo da mettere in VLC per avere audio e video a tempo
function vlcMs(){const m=E.m;if(!E.running||!m||m.latencyMs==null)return null;const p=curPreset();return Math.round((+m.latencyMs+(p.useFir&&p.calib&&p.calib.latencyMs||0))/5)*5}
function renderVlc(){const r=$('#vlcRow');if(!r)return;const ms=vlcMs();r.hidden=ms==null;if(ms==null)return;const v='−'+(ms/1000).toFixed(3).replace('.',',');
 const h=`<span>Sincronia per VLC (Strumenti › Sincronizzazione traccia › audio): <b class="tc">${v} s</b></span><button class="sm" data-a="vlc-copy" data-v="${(-ms/1000).toFixed(3)}">Copia</button>`;if(r.__h!==h){r.__h=h;r.innerHTML=h}}
/* ---------- test delle vibrazioni: sweep lento da 20 a 120 Hz sul sub (o su L e R senza sub), passando dal DSP ---------- */
let VIB=null;
async function vibStart(){if(VIB){vibStop();return}if(!E.running){toast('Prima avvia la correzione');return}stopTest();
 if(!TC){TC=new AudioContext({latencyHint:'playback'});await sinkCtx(TC,D.eng.inName)}TC.resume().catch(()=>{});
 const n=TC.destination.channelCount,M=TC.createChannelMerger(n);M.connect(TC.destination);const o=TC.createOscillator(),g=TC.createGain(),T=60,t0=TC.currentTime+0.2;
 o.frequency.setValueAtTime(20,t0);o.frequency.exponentialRampToValueAtTime(120,t0+T);g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(0.1,t0+1);g.gain.setValueAtTime(0.1,t0+T-1);g.gain.linearRampToValueAtTime(0,t0+T);
 o.connect(g);const ch=chList().includes(3)?[3]:[0,1];for(const k of ch)if(wch(TC,k)<n)g.connect(M,0,wch(TC,k));o.start(t0);o.stop(t0+T+0.1);
 VIB={o,M,t0,T,tm:setInterval(()=>{const t=TC.currentTime-t0;if(t>T){vibStop();return}$('#vibF').textContent=t<0?'':Math.round(20*Math.pow(6,Math.max(0,t)/T))+' Hz'},100)};$('#bVib').textContent='Ferma il test';$('#bVib').classList.add('act')}
function vibStop(){if(!VIB)return;clearInterval(VIB.tm);try{VIB.o.stop()}catch(e){}try{VIB.M.disconnect()}catch(e){}VIB=null;$('#vibF').textContent='';$('#bVib').textContent='Avvia (bassi da 20 a 120 Hz, 1 minuto)';$('#bVib').classList.remove('act')}
/* ---------- novità della versione: la prima volta che si apre una versione nuova ---------- */
const NEWS={'3.8.1':['<b>Traduzione tedesca migliorata</b>: formulazioni riviste e terminologia audio uniformata in tutta l’interfaccia.'],'3.7.9':['<b>Bassi attivi: livello del sub corretto</b>: con «Bassi attivi» acceso il sub veniva abbassato per errore di circa 20 dB (la somma di sub e casse era su un\'altra scala), così i bassi sparivano. Ora il livello resta quello giusto: risalva lo slot. <b>Correzione ferma spiegata</b>: se la scheda d\'uscita scelta non è collegata, il programma lo dice chiaramente (in quel caso Prima e Dopo suonano uguali perché l\'audio non passa da RoomCurve).'],'3.7.8':['<b>Finestra delle novità sempre chiudibile</b>: non è mai più alta dello schermo, mostra al massimo le ultime 8 novità (il resto è nell\'elenco completo) e si chiude anche con Esc. Prima, aggiornando da una versione vecchia, l\'elenco era così lungo che il pulsante «Ho capito» restava fuori dallo schermo.'],'3.7.7':['<b>Bassi più sani con il FIR</b>: i buchi stretti (cancellazioni dovute alle pareti o al pavimento) non vengono più riempiti, perché alzarli spreca solo potenza; gli avvallamenti larghi si correggono come prima e i picchi si tagliano sempre. <b>Picchi dei bassi sopra l\'incrocio</b>: i rimbombi della stanza appena sopra il taglio delle casse (es. 80–120 Hz) ora si correggono; prima la correzione partiva troppo in alto. <b>Sub più chiaro</b>: la nota sotto l\'incrocio mostra come si arriva al ritardo del DSP (es. 4,15 + 10,30 = 14,45 ms) e quella del Livello LFE spiega il livello del sub.'],'3.7.6':['<b>Menu a tendina leggibili</b> su Windows (prima l\'elenco aperto era grigio chiaro su bianco); gli slot salvati sono in cima e i nomi ripetuti sono numerati.','<b>Copia grafico</b>: in Risultato › Prima e dopo copia negli appunti il grafico con la firma RoomCurve, da incollare su Facebook, Discord o nei forum.','<b>Voto della stanza più severo</b>: 100 solo con una risposta quasi perfetta; il «dopo» calcolato si ferma a 97 (il voto vero lo dà la Misura di verifica).','<b>Più chiaro</b>: incroci leggibili per intero, nomi degli slot più corti, distanze nel DSP spiegate, nota del sub nel grafico con il vero «Livello LFE», modalità Semplice più essenziale anche in Correzione, volume massimo di serie +6 dB.'],'3.7.5':['<b>Confronto fra slot alla pari</b> (idea di hansbkk): nella pagina RTA «Pareggia il livello degli slot» misura il rumore rosa con ogni slot e mette a ognuno un ritocco di volume, così il tasto ⇄ confronta allo stesso volume (es. sub tutti insieme contro sub stereo).','<b>Ogni profilo ricorda il suo slot</b>: in Correzione, sotto le regolazioni del profilo, per avere per esempio Film con uno slot e Musica con un altro.','<b>CamillaDSP più semplice</b> (idee di Antonio): il menu Sistema audio mostra solo quelli del tuo sistema (niente CoreAudio su Linux) e sopra ci sono i pulsanti per scaricare CamillaDSP e, sul Mac, BlackHole.'],'3.7.4':['<b>Importa misure</b>: ora accetta anche il file progetto (progetto-roomcurve.json), che prima dava «File non valido», e imposta da sola la disposizione con cui sono state fatte le misure (così la misura successiva non le cancella).'],'3.7.3':['<b>Aggiornamenti dal programma più sicuri</b>: l\'installazione parte solo quando RoomCurve è chiuso del tutto e aspetta che ogni suo processo sia sparito, invece di fallire e riaprire la versione vecchia. Anche l\'installazione di riserva chiude prima il programma.','<b>Impostazioni al sicuro</b>: se config.json manca o è rovinato, RoomCurve riprende da solo l\'ultima copia di sicurezza. In Aiuto c\'è «Ripristina una copia di sicurezza» per tornare a un giorno a scelta (slot e calibrazioni compresi).'],'3.7.2':['<b>Intensità della correzione</b> (Calibra › Correzione): Delicata, Normale o Decisa. Sotto i 300 Hz, dove ci sono i rimbombi della stanza, la correzione resta sempre piena; sopra i 500 Hz «Delicata» rispetta di più il suono delle casse.','Nomi più chiari: «Bassi per canale (sperimentale)» e «Bassi attivi: altre casse aiutano il sub», con una nota onesta sui risultati, che dipendono molto dalla stanza.'],'3.7.1':['<b>Bassi per canale anche su Mac e Linux</b>: ora funzionano anche con CamillaDSP, con lo stesso risultato del motore di Windows (verificato dalle prove automatiche).','<b>Microfono in movimento</b> (Analizzatore › Calibrazione con rumore rosa): per ogni canale una misura lunga mentre muovi piano il microfono intorno alla testa, come nei cinema. Più affidabile negli alti dei punti fissi. Idea di Mauro.','<b>Una stella per RoomCurve</b>: in Aiuto c\'è «Lascia una stella su GitHub»; aiuta altre persone a trovarlo.'],'3.7.0':['<b>Bassi per canale (sperimentale)</b>: in Calibra › Gestione dei bassi scegli «Per canale». Ogni canale porta i suoi bassi a tutti i sub (e, se scelte, alle altre casse) con filtri calcolati sulle misure di tutti i punti: posti più uguali e rimbombo più corto. Si tiene solo dove migliora davvero. Aggiunge circa 45 ms di ritardo; solo con il motore di Windows.','<b>Sub indipendenti</b>: con più sub puoi dire quali sono a sinistra e quali a destra; i canali di sinistra usano solo i sub di sinistra e viceversa (centrale e LFE vanno a tutti).'],'3.6.13':['<b>CamillaDSP</b>: «Canali ingresso» ora si salva davvero (tornava sempre a 8), e scegliendo la scheda virtuale si imposta da solo sul numero di canali che ha.'],'3.6.12':['<b>CamillaDSP (Mac e Linux)</b>: nuova scelta «Canali ingresso» (2, 6 o 8) accanto a «Canali uscita», per le schede virtuali a 6 canali come BlackHole 6ch: prima l\'ingresso era sempre a 8 canali.'],'3.6.11':['<b>Volume dopo la calibrazione</b>: il margine anti-saturazione ora guarda solo le casse principali e non supera i 6 dB. Prima un sub calibrato a +10 dB abbassava di 10 dB tutte le altre casse e sembrava che la correzione spegnesse il suono.','<b>Bassi e alti del profilo</b>: alzare i bassi non abbassa più medi e alti (e lo stesso vale per «Volume basso più pieno»); i rari picchi li ferma il limitatore. Se una nuova versione è appena uscita, il programma ricontrolla dopo 2 minuti invece che dopo un\'ora.'],'3.6.10':['<b>Converti in 5.1</b> rifatto: ora il programma riconosce, frequenza per frequenza, cosa è al centro (la voce) e cosa è ambienza. «Solo voce al centrale» porta davvero la voce nel centrale e la toglie da sinistra e destra; gli strumenti ai lati restano ai lati.','<b>Surround più naturali</b>: ricevono solo l\'ambienza, mai la voce e mai in controfase tra loro (prima suonavano vuoti e strani), con un piccolo ritardo diverso a sinistra e a destra.'],'3.6.9':['<b>Converti in 5.1</b> ora funziona anche con il profilo Musica (e quindi con il profilo automatico, che mette Musica sull\'audio stereo): prima il profilo Musica lo spegneva sempre. Se vuoi lo stereo puro, scegli «Lascia in stereo».','<b>Discord</b>: in Opzioni › Chiedere aiuto c\'è il pulsante per il server Discord di RoomCurve (aiuto, grafici, novità).'],'3.6.8':['<b>Aggiornamenti dal programma</b>: ora è l\'installazione stessa a chiudere RoomCurve, installare e riaprirlo (prima uno script poteva essere bloccato dall\'antivirus e il programma restava alla versione vecchia). Se un aggiornamento non riesce, al riavvio RoomCurve lo dice e apre l\'installazione normale.'],'3.6.7':['<b>Alti più corretti</b>: sopra gli 8 kHz la correzione ora segue l\'andamento generale (media su 1/3–1/2 ottava, punto 1 più importante) e non si ferma più per un buco stretto in mezzo agli acuti. In alto alza al massimo 3 dB e abbassa al massimo 6.','<b>Finestra che si accorcia con la frequenza</b>: in alto conta il suono diretto della cassa, non le riflessioni delle pareti; sotto i 200 Hz resta tutta la stanza.','<b>EQ più sicura</b>: gli aumenti sono sempre larghi (i buchi stretti sono cancellazioni e non si riempiono), i tagli restano precisi; i filtri hanno la stessa forma a 44,1, 48 e 96 kHz.','<b>Margine automatico contro la saturazione</b> (DSP › Ascolto in casa): il volume scende di quanto alzano al massimo EQ, livelli e FIR, così l\'uscita non satura mai.'],'3.6.6':['Profili: «Azzera» ora rimette subito bassi, alti e dialoghi ai valori di partenza (prima i cursori restavano dove erano).'],
 '3.6.5':['Aggiornamenti: «Installa» ora aspetta che RoomCurve e il motore audio siano chiusi davvero prima di installare, così al riavvio si apre la versione nuova (prima a volte si riapriva quella vecchia).'],
 '3.6.4':['Consigli per la stanza più leggeri: i rimbombi simili sono raccolti in un solo riquadro (es. «Rimbombi rilevati: 78 Hz · 92 Hz · 116 Hz»), con la spiegazione una volta sola; lo stesso per i buchi dei bassi.'],
 '3.6.3':['Calibra › Misure: i punti hanno i numeri cliccabili sotto il disegno (✓ = misurato) per sceglierli, rimisurarli o cancellarli; ogni numero spiega dove mettere il microfono. «Regola automaticamente» ora avvisa se la correzione non è avviata o se il microfono non sente una cassa. CamillaDSP su Windows segnato come sperimentale, con le impostazioni di VB-CABLE da controllare.'],
 '3.6.2':['Licenza: RoomCurve resta gratis e aperto, ora con licenza GPL-3.0. Chi ne distribuisce una versione modificata deve pubblicarne il codice con la stessa licenza.'],
 '3.6.1':['<b>Senza microfono</b>: la guida in alto ha solo 3 passi (Scheda audio, Stanza, Salva e ascolta) con «Salva e attiva»; la stanza e le casse restano salvate. <b>Slot</b>: il tasto ⇄ si accende solo quando c\'è un\'altra calibrazione con cui confrontare; sul telefono compaiono solo gli slot salvati. <b>Tasti rapidi</b>: M muto, B Prima/Dopo, + e − volume, S confronta slot, 1-2-3 profili (elenco in Opzioni). Nomi delle schede più puliti in alto (es. «CABLE Input», «DIYINHK USB») e note lunghe aperte su due righe.'],
 '3.6.0':['<b>Senza microfono</b>: in Calibra › Impianto scegli «Senza microfono» e disegna la stanza: casse e posto trascinabili, distanze in m, cm o piedi, ritardi e livelli stimati, angoli ITU/Dolby, risonanze della stanza, incroci per tipo di cassa; salva uno slot «Geometria». <b>Calibrazione</b>: tende rapide (solo bassi ≤300/≤500 Hz o tutta la gamma), preset «Un posto solo / Equilibrato / Area ampia», curva da «Rinforzo bassi» e «Inclinazione alti», ritocco di ritardo e fase del sub all\'incrocio, decadimento dei bassi, controllo dei cavi e della fase a pastiglie, «Rimisura solo questa cassa». <b>Ascolto</b>: tasto ⇄ per confrontare due slot (anche dal telefono), nomi degli slot modificabili, volume massimo, Prima/Dopo allo stesso volume, spie di saturazione, ritardo per il lip-sync, rumore di fondo nei Volumi, immagine del risultato, upmix con voce al centrale o solo ambienza. Barra in alto più compatta e messaggi d\'errore con il pulsante per ripartire.'],
 '3.5.0':['<b>Più ordinato</b>: barra in alto più pulita con il menu della calibrazione (slot) sempre a portata, interruttore Semplice/Esperto in fondo alla barra laterale, note lunghe chiuse in una riga (tocca il «?» per leggerle), colori con un significato (verde = a posto, blu = azione, giallo = selezione, rosso = ferma o troppo alto). <b>Guida</b>: ora è una lista che si spunta da sola. <b>Curve e filtri</b> diviso in 3 schede. <b>Volumi</b>: zona giusta del microfono segnata con due linee verdi. <b>Bassi</b>: «Livello LFE» (+10, solo per il canale LFE dei film) e «Bassi reindirizzati» (0 = stesso livello delle casse) ora sono separati e chiari. <b>Telecomando</b>: codice QR e «Copia link». Avviso se manca il file del microfono, pulsanti «Ripristina» in DSP e Curve e filtri.'],
 '3.4.1':['<b>Grafico Tutte le casse</b>: intorno alla linea «dopo la correzione» ora c\'è una fascia colorata con i singoli punti, così si vede quanto cambia da un posto all\'altro (la linea è la media e per questo è così liscia). Il telecomando si avvia anche aprendo Opzioni. La nota sulla Curva X compare solo con le curve da cinema.'],
 '3.4.0':['<b>Volume basso più pieno</b>: in Correzione, sotto le regolazioni del profilo. Quando abbassi il volume alza un po\' bassi e alti (come il Dynamic EQ dei sintoamplificatori), perché a volume basso l\'orecchio li sente meno. <b>Curva automatica</b>: in Calibra › Curve e filtri scegli «Automatica»: i bassi sono come «Musica» e gli alti seguono la discesa naturale delle tue casse, così la correzione non le snatura. <b>Telecomando dal telefono</b>: in Opzioni accendi il telecomando e apri il link sul telefono (stessa rete Wi-Fi): volume, muto, Prima/Dopo, profili, slot e volume basso più pieno.'],
 '3.3.2':['<b>Prima/Dopo più onesto</b>: «Prima» ora toglie solo l\'EQ della stanza e tiene livelli, ritardi, incroci e subwoofer, così il confronto non cambia i bassi e il volume. <b>Curve</b>: la curva predefinita ora è «Musica»; le curve da cinema (Curva X) sono in fondo all\'elenco perché in casa spengono gli alti. <b>Aggiornamenti</b>: controllo ogni ora anche a programma aperto, e dopo l\'installazione RoomCurve si apre da solo.'],
 '3.3.1':['<b>Profili</b>: «Alti» ora agisce da 3,5 kHz in su (si sente di più) e «Dialoghi» alza anche la presenza della voce sulle frontali, così funziona anche con i film in stereo. Sistemata la scritta «Volume» in alto che si sovrapponeva al pulsante Prima/Dopo.'],
 '3.3.0':['<b>Calibra più corta</b>: niente più passo Collegamenti. Il controllo dei cavi si fa da solo con le prime due misure, e con il pulsante «Basta così» puoi finire anche senza misurare tutti i punti.',
 '<b>Modalità cinema tolta</b>: RoomCurve è pensato per casa, hi-fi e studi di registrazione.',
 '<b>Incroci scelti da soli</b>: per ogni gruppo di casse RoomCurve prova tutte le frequenze (60–150 Hz) e consiglia quella con i bassi più uguali tra i posti e più lisci.',
 '<b>Filtri MIMO dei bassi</b>: con i bassi attivi, ogni cassa di supporto riceve un filtro FIR calcolato su tutti i punti; si tiene solo se rende i bassi più uguali e lisci.',
 '<b>Express</b>: in Misure spunta Express e, finite le misure, RoomCurve applica incroci e bassi e salva i filtri nello slot 1 da solo.',
 '<b>Polarità</b>: avviso se una cassa sembra collegata al contrario. <b>Tre curve nuove</b>: da ascolto in casa, in discesa costante, musica.'],
 '3.2.2':['<b>Cinema</b>: punti scelti in automatico in base ai posti, numerati nel percorso più corto, punto 1 in oro, scritta SCHERMO nel 3D e avviso se file o posti non entrano nella sala.'],
 '3.2.1':['<b>Cinema</b>: i punti di misura ora seguono la norma SMPTE RP 2096-1 e i manuali Dolby: punto 1 a 2/3 della sala appena fuori dalla linea centrale, gli altri a rombo storto intorno, mai simmetrici né sulla linea centrale, lontani da muri e schermo. 5 punti (standard), 9 o 13 per le sale grandi.'],
 '3.2.0':['<b>Cinema</b>: in Calibra › Misure scegli «Cinema» e inserisci le misure vere della sala (lunghezza, larghezza, file, posti per fila, gradini). Il programma disegna la sala con lo schermo e distribuisce i punti di misura sulla zona dei posti, con il posto di riferimento a 2/3 della sala come nella taratura dei cinema.',
 '<b>Interfaccia in inglese</b>: corretti alcuni pulsanti tradotti male (per esempio «Mi of ra» al posto di «Measure»).'],
 '3.1.1':['<b>Senza subwoofer</b>: in DSP togli la spunta «Ho un subwoofer» e i bassi del canale LFE vanno a tutte le casse, surround compresi.',
 '<b>Letto</b>: disegni nuovi con la schiena appoggiata alla testiera e punti di misura intorno alla testa, non più verso i piedi.'],
 '3.1.0':['<b>Bassi, alti e dialoghi</b> per ogni profilo, e profilo <b>automatico</b>: Film con l\'audio multicanale, Musica con quello stereo.',
 '<b>Verifica con il microfono</b> dopo il salvataggio: il voto misurato, e lo <b>storico</b> dei voti nel tempo.',
 '<b>Consigli per la stanza</b> (rimbombi, buchi, dove spostare il sub) e <b>posizione delle casse</b> dal controllo dei collegamenti.',
 '<b>Volume di riferimento come al cinema</b>: con il microfono il 7.0 della manopola diventa 85 dB.',
 '<b>Test delle vibrazioni</b>, <b>sincronia per VLC</b> da copiare, <b>curve salvate</b> con il tuo nome, <b>backup</b> delle calibrazioni e pacchetto per chiedere aiuto.']};
NEWS['3.8.2']=[
 '<b>DSP attivo e spento ora si distinguono davvero</b>: attivo applica i filtri dello slot; spento invia l’audio in bypass, senza EQ, upmix, incroci o altre elaborazioni DSP (restano volume e instradamento).',
 '<b>Calibrazione senza microfono in tedesco</b>: completate le traduzioni di geometria, guida e messaggi dinamici.'
];
NEWS['3.8.3']=[
 '<b>Assistente IA locale</b>: Ollama va scaricato e avviato separatamente; in Opzioni trovi il pulsante per scaricarlo e i passaggi per usarlo con l’assistente.',
 '<b>Esportazione SigmaStudio / ADAU170x</b>: in Calibra › Esporta crea schede biquad 5.23, una per canale. I coefficienti valgono solo al sample rate della calibrazione; in modo FIR/misto viene esportata un’approssimazione PEQ, non il FIR.'
];
NEWS['3.8.4']={
 it:[
  '<b>Pacchetto RPM per Fedora</b>: su Fedora e altre distribuzioni RPM puoi installare RoomCurve senza FUSE 2 e senza usare `--appimage-extract-and-run`. Il pacchetto è scaricabile separatamente dalle release.',
  '<b>Aggiornamenti Linux più corretti</b>: l’AppImage cerca l’AppImage nuova, il pacchetto DEB cerca il DEB e il pacchetto RPM cerca il RPM.'
 ],
 en:[
  '<b>Fedora RPM package</b>: install RoomCurve on Fedora and other RPM-based distributions without FUSE 2 or the `--appimage-extract-and-run` workaround. Download the package from Releases.',
  '<b>Improved Linux updates</b>: AppImage installs check for AppImage updates, DEB installs for DEB updates, and RPM installs for RPM updates.'
 ],
 de:[
  '<b>Fedora-RPM-Paket</b>: RoomCurve lässt sich auf Fedora und anderen RPM-basierten Distributionen ohne FUSE 2 und ohne den Umweg `--appimage-extract-and-run` installieren. Das Paket steht unter Releases bereit.',
  '<b>Verbesserte Linux-Updates</b>: AppImage-Installationen suchen nach AppImage-Updates, DEB-Installationen nach DEB-Updates und RPM-Installationen nach RPM-Updates.'
 ]
};
const vcmp=(a,b)=>{const A=String(a).split('.').map(Number),B=String(b).split('.').map(Number);for(let i=0;i<3;i++){const d=(A[i]||0)-(B[i]||0);if(d)return d}return 0};
// mostra le novità di tutte le versioni uscite dopo quella che si usava prima
function news(ver,from){const ks=Object.keys(NEWS).filter(k=>vcmp(k,ver)<=0&&(!from||vcmp(k,from)>0)).sort((a,b)=>vcmp(b,a));const lang=window.RC_LANG||'it';const all=[].concat(...ks.map(k=>{const n=NEWS[k];return Array.isArray(n)?n:(n[lang]||n.en)}));if(!all.length)return;const m=$('#modal');m.classList.add('welcome');
 // al massimo le ultime 8 novità (chi aggiorna da una versione vecchia vedeva un elenco lunghissimo); il resto è nel changelog
 const L=all.slice(0,8),more=all.length-L.length;
 const labels={it:{title:'Novità di RoomCurve',more:'…e altre',items:'novità',full:'elenco completo',ok:'Ho capito'},en:{title:"What's new in RoomCurve",more:'…and',items:'more updates',full:'full changelog',ok:'Got it'},de:{title:'Neu in RoomCurve',more:'…und',items:'weitere Neuigkeiten',full:'vollständiges Änderungsprotokoll',ok:'Verstanden'}}[lang]||{title:"What's new in RoomCurve",more:'…and',items:'more updates',full:'full changelog',ok:'Got it'};
 $('#mbox').innerHTML=`<h3>${labels.title} ${esc(ver)}</h3><ul class="newsl">${L.map(x=>`<li>${x}</li>`).join('')}</ul>${more>0?`<p class="note">${labels.more} ${more} ${labels.items}: <a href="#" data-a="url" data-u="https://github.com/orlandinialle12/RoomCurve/blob/main/CHANGELOG.md">${labels.full}</a>.</p>`:''}<div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="big" data-a="news-ok">${labels.ok}</button></div>`;m.hidden=false;
 setTimeout(()=>{const b=$('#mbox [data-a="news-ok"]');if(b)b.focus()},50)}
// Esc chiude la finestra delle novità
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const m=$('#modal');const b=m&&!m.hidden&&m.querySelector('[data-a="news-ok"]');if(b)b.click()});
/* ---------- pacchetto per chiedere aiuto: impostazioni, misure e registro in un solo file ---------- */
async function helpPack(){try{const i=await X.appInfo(),logs=X.readLogs?await X.readLogs(3):[];let mis=null;try{mis=JSON.parse(await X.loadBlob('misure.json')||'null')}catch(e){}
 const cfg=JSON.parse(JSON.stringify(D));(cfg.calib&&cfg.calib.mics||[]).forEach(m=>{m.deviceId=''});
 const pack={type:'roomcurve-help',v:1,date:new Date().toISOString(),app:{version:i.version,platform:i.platform,arch:i.arch},engine:{running:E.running,status:E.st,err:E.err,warn:E.warn,devices:E.devs.map(d=>({name:d.name,ch:d.ch,rate:d.rate})),asio:E.asio||[]},config:cfg,misure:mis,logs};
 const d=new Date().toISOString().slice(0,10);const ok=await X.saveText('roomcurve-aiuto-'+d+'.json',JSON.stringify(pack));
 if(ok)toast('Pacchetto salvato: allegalo alla segnalazione su GitHub')}catch(e){toast('Errore: '+e.message)}}
/* ---------- figure della guida: un disegno semplice per ogni passo ---------- */
const GART=[
 `<svg viewBox="0 0 120 60"><rect x="4" y="18" width="26" height="20" rx="3"/><text x="17" y="31">PC</text><path d="M30 28h12"/><rect x="42" y="18" width="30" height="20" rx="3" class="hl"/><text x="57" y="31">DSP</text><path d="M72 28h12"/><rect x="84" y="12" width="12" height="32" rx="2"/><rect x="100" y="12" width="12" height="32" rx="2"/></svg>`,
 `<svg viewBox="0 0 120 60"><rect x="30" y="4" width="60" height="4" rx="2"/><rect x="26" y="12" width="10" height="10" rx="2"/><rect x="55" y="12" width="10" height="10" rx="2"/><rect x="84" y="12" width="10" height="10" rx="2"/><rect x="8" y="34" width="10" height="10" rx="2"/><rect x="102" y="34" width="10" height="10" rx="2"/><rect x="48" y="34" width="24" height="16" rx="4" class="hl"/></svg>`,
 `<svg viewBox="0 0 120 60"><path d="M60 8v34M48 56l12-14 12 14"/><rect x="55" y="4" width="10" height="20" rx="5" class="hl"/><path d="M60 0v4" class="up"/><path d="M72 20q14 0 18 14" class="dash"/><rect x="88" y="34" width="22" height="12" rx="2"/><text x="99" y="43">USB</text></svg>`,
 `<svg viewBox="0 0 120 60"><circle cx="40" cy="16" r="8"/><path d="M40 24v18M28 56l12-14 12 14"/><path d="M52 16h18" class="dash"/><rect x="74" y="8" width="8" height="16" rx="4" class="hl"/><path d="M78 24v20M70 56l8-12 8 12"/><text x="62" y="12">orecchie</text></svg>`,
 `<svg viewBox="0 0 120 60"><rect x="38" y="26" width="44" height="22" rx="5"/><g class="pts"><circle cx="60" cy="18" r="4" class="hl"/><circle cx="44" cy="18" r="4"/><circle cx="76" cy="18" r="4"/><circle cx="60" cy="8" r="4"/><circle cx="36" cy="10" r="4"/><circle cx="84" cy="10" r="4"/></g></svg>`,
 `<svg viewBox="0 0 120 60"><path d="M6 40 Q18 10 30 34 T54 26 T78 40 T102 22 T116 32" class="dash"/><path d="M6 30H116" class="hl2"/><text x="60" y="56">prima → dopo</text></svg>`];
// in Correzione solo un distintivo con il voto: i dettagli sono in Calibra › Risultato
function renderSum(){const b=$('#sumMain');if(!b)return;const p=curPreset(),s=p.calib&&p.calib.summary,m=p.calib&&p.calib.measured;
 const h=s?`<a class="scorebadge" href="#calibrazione" data-a="sum-open"><b>${m?m.score:s.scoreAfter}</b><span>Voto della stanza${m?' (misurato)':''}<small>da ${s.scoreBefore} a ${m?m.score:s.scoreAfter} su 100 · dettagli</small></span></a>`:'';if(b.__h!==h){b.__h=h;b.innerHTML=h}}
/* ---------- guida passo passo: dalla scheda audio al risultato ---------- */
const GUIDE=[['eng','Scheda audio','Scegli la scheda audio collegata all\'impianto e premi <b>Avvia la correzione</b>. RoomCurve sceglie da solo il collegamento migliore.'],
 ['imp','Impianto','Scegli il tuo impianto (da 2.0 a 7.1) e quanti subwoofer hai.'],
 ['mic','Microfono','Collega il microfono di misura (per esempio UMIK-1), sceglilo e carica il suo file di calibrazione.'],
 ['vol','Volumi','Metti il microfono al tuo posto, all\'altezza delle orecchie, e premi <b>Regola automaticamente</b>.'],
 ['mis','Misure','Scegli dove ti siedi, poi misura i punti che indica il disegno, uno alla volta. Dopo i primi due punti RoomCurve controlla da solo i cavi (casse scambiate o che non suonano).'],
 ['fil','Risultato','Guarda quanto migliora, scegli la curva e salva in uno slot: la correzione parte subito.']];
const guideOn=()=>!!D&&D.guide.on!==false;
function curView(){const h=location.hash.replace('#','');return KEYS.includes(h)?h:'motore'}
function guideCur(){const v=curView();if(v==='motore')return 0;if(v!=='calibrazione')return -1;return({imp:1,mic:2,vol:3,chk:4,dis:4,mis:4,fil:5,esp:5})[D.calib.step||'imp']??1}
function guideDone(i,S){S=S||(window.__calState?window.__calState():{});return i===0?!!E.running:!!S[GUIDE[i][0]]}
function guideGo(i){if(i<0||i>=GUIDE.length)return;const g=GUIDE[i][0];if(g==='eng'){location.hash='motore';return}
 const S=window.__calState?window.__calState():{};window.__calGo&&window.__calGo(g==='mis'?(S.some?'mis':'dis'):g)}
window.__guideOn=guideOn;window.__guideGo=d=>{const i=guideCur();guideGo(i<0?0:i+d)};
function renderGuide(){const b=$('#gbar');if(!b)return;const i=guideCur(),on=guideOn()&&i>=0;b.hidden=!on;if(!on){b.__h='';return}
 // percorso senza microfono: solo 3 passi, niente Microfono / Volumi / Misure
 if(curView()==='calibrazione'&&D.calib.step==='geo'){const geoSaved=(D.calib.slots||[]).some(s=>s&&s.geo&&D.dsp.presets.some(p=>p.id===s.id));
  const G3=[['eng','Scheda audio',!!E.running],['geo','Stanza senza microfono',true],['save','Salva e ascolta',geoSaved&&curPreset().geo]];
  const h=`<div class="gsteps">${G3.map((g,j)=>`<button ${j===0?'data-a="g-go" data-v="0"':''} class="${j===1?'cur':''}${g[2]&&j!==1?' done':''}"${j===2?' disabled':''}><span>${g[2]&&j!==1?'✓':j+1}</span>${g[1]}</button>`).join('')}<button class="gx" data-a="g-off">Nascondi la guida</button></div>
  <div class="ghint"><div class="gart" aria-hidden="true">${GART[1]||''}</div><p><b>Passo 2 di 3 · Stanza senza microfono.</b> Metti le misure della stanza, trascina casse e posto d'ascolto, poi salva: ritardi, livelli stimati e incroci partono subito.</p><button data-a="geo-back">← Con il microfono</button><button class="big" data-a="geo-save">Salva e attiva →</button></div>`;
  if(b.__h!==h){b.__h=h;b.innerHTML=h}return}
 const S=window.__calState?window.__calState():{},last=i===GUIDE.length-1,done=guideDone(i,S);
 const h=`<div class="gsteps">${GUIDE.map((g,j)=>`<button data-a="g-go" data-v="${j}" class="${j===i?'cur':''}${guideDone(j,S)?' done':''}"><span>${guideDone(j,S)?'✓':j+1}</span>${g[1]}${g[0]==='mic'&&!((D.calib.mics||[])[0]||{}).pts?' <b class="warnb" title="Manca il file di calibrazione del microfono">!</b>':''}</button>`).join('')}<button class="gx" data-a="g-off">Nascondi la guida</button></div>
  <div class="ghint"><div class="gart" aria-hidden="true">${GART[i]||''}</div><p><b>Passo ${i+1} di ${GUIDE.length} · ${GUIDE[i][1]}.</b> ${GUIDE[i][2]}</p>${i>0?'<button data-a="g-prev">← Indietro</button>':''}${last?(done?'<button class="big" data-a="g-end">Finito</button>':''):`<button class="big${done?'':' soft'}" data-a="g-next">Avanti: ${GUIDE[i+1][1]} →</button>`}</div>`;
 if(b.__h!==h){b.__h=h;b.innerHTML=h}}
/* ---------- primo avvio: semplice o esperto ---------- */
function welcome(){const m=$('#modal'),hasCal=D.calib.slots&&D.calib.slots.some(Boolean);m.classList.add('welcome');
 $('#mbox').innerHTML=`<h3>Benvenuto in RoomCurve</h3><p class="note" style="margin:0">RoomCurve misura la tua stanza con un microfono e corregge il suono di tutte le casse. ${hasCal?'Questa versione ha una guida passo passo e un\'interfaccia più semplice.':'Una guida ti accompagna passo passo: ci vogliono circa 20 minuti.'}</p>
  <div class="opts"><button class="big" data-a="ui-first" data-v="simple"><b>Semplice</b><small>Consigliato. Solo quello che serve, con la guida passo passo.</small></button><button data-a="ui-first" data-v="expert"><b>Esperto</b><small>Tutte le regolazioni: pagina DSP, analizzatore RTA, filtri a mano.</small></button></div>
  <p class="note" style="margin:6px 0 0">Puoi cambiare quando vuoi da Opzioni.</p>`;m.hidden=false}
/* ---------- Guida: lista di controllo che si aggiorna da sola ---------- */
function renderChecklist(){const ul=$('#gCheck');if(!ul||!D)return;const cs=(window.__calState&&window.__calState())||{},win=PLAT==='win32';
 const virt=E.devs.find(d=>isVirt(d.name)),need=D.dsp.layout==='7.1'?8:D.dsp.layout==='5.1'?6:2,m0=(D.calib&&D.calib.mics||[])[0]||{};
 const it=[
  win&&!camMode()?[!!virt,'Scheda virtuale VB-CABLE installata',virt?esc(virt.name):'Manca: installala da Correzione','motore']:[E.ready,'CamillaDSP trovato',E.ready?'pronto':'scegli il programma in Correzione','motore'],
  win&&!camMode()?[!!virt&&virt.ch>=need,'Scheda virtuale a '+D.dsp.layout,virt?virt.ch+' canali'+(virt.ch<need?': mettila in '+D.dsp.layout+' da Windows':''):'—','guida']:null,
  win&&!camMode()?[!!(virt&&virt.isDefault),'CABLE Input predefinito in Windows',virt&&virt.isDefault?'tutti i programmi passano da RoomCurve':'rendilo predefinito nelle impostazioni audio','guida']:null,
  [E.running,'Correzione avviata',E.running?esc((E.st&&E.st.output&&E.st.output.name)||''):'premi Avvia la correzione','motore'],
  [!!(m0.pts&&m0.deviceId),'Microfono con il suo file di calibrazione',m0.pts&&m0.deviceId?esc(m0.label||m0.file||''):m0.pts?'file caricato, ma scegli il microfono in Calibra › Microfono':'carica il file in Calibra › Microfono','calibrazione'],
  [!!cs.some,'Misure fatte',cs.some?'fatto':'Calibra › Misure','calibrazione'],
  [!!cs.fil,'Calibrazione salvata in uno slot',cs.fil?esc(curPreset().name):'Calibra › Risultato › Salva','calibrazione'],
  [!!D.dsp.on,'Correzione accesa (Dopo)',D.dsp.on?'stai ascoltando con la correzione':'premi Prima/Dopo in alto','motore']].filter(Boolean);
 const next=it.findIndex(x=>!x[0]);
 const h=it.map((x,i)=>`<li class="${x[0]?'ok':i===next?'nx':''}"><i>${x[0]?'✓':i+1}</i><div><b>${x[1]}</b><small>${x[2]}</small></div>${!x[0]&&i===next?`<a class="sm btn" href="#${x[3]}">Vai</a>`:''}</li>`).join('');
 if(ul.__h!==h){ul.__h=h;ul.innerHTML=h}
 document.querySelectorAll('#v-guida .gd').forEach(d=>{const pl=PLAT==='win32'?'win':PLAT==='darwin'?'mac':'linux';const cl=[...d.classList].filter(c=>c.startsWith('plat-'));d.hidden=cl.length>0&&!cl.includes('plat-'+pl)})}
function route(){const h=location.hash.replace('#','');const v=KEYS.includes(h)?h:'motore';
 if(D&&D.ui!=='expert'&&(v==='dsp'||v==='rta')){location.hash='motore';return}
 KEYS.forEach(x=>$('#v-'+x).classList.toggle('cur',x===v));$$('#nav a').forEach(a=>a.classList.toggle('cur',a.getAttribute('href')==='#'+v));
 if(v==='impostazioni')renderSettings();if(v==='guida')renderChecklist();window.__routed&&window.__routed(v);if(D)renderGuide()}
window.addEventListener('hashchange',route);
// controlla su GitHub se c'è una versione più nuova (solo lettura, nessun dato inviato)
const REPO='orlandinialle12/RoomCurve';let UPD=null;
const vnum=v=>String(v||'').replace(/^v/,'').split('.').map(x=>parseInt(x)||0);
const newer=(a,b)=>{const x=vnum(a),y=vnum(b);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0)}return false};
// il file giusto per questo computer
function updAsset(j,info){const n=PLAT==='win32'?'RoomCurve-Windows.exe':PLAT==='darwin'?(info.arch==='arm64'?'RoomCurve-Mac-AppleSilicon.dmg':'RoomCurve-Mac-Intel.dmg'):(info.packageType==='rpm'?'RoomCurve-Linux.rpm':info.appimage?'RoomCurve-Linux.AppImage':'RoomCurve-Linux.deb');
 const a=(j.assets||[]).find(x=>x.name===n);return a?{name:n,url:a.browser_download_url}:null}
const UPS={state:'',p:0,file:null,msg:''};   // '' | 'down' | 'ready' | 'err'
async function checkUpdate(){try{const i=await X.appInfo();
 const rd=X.updateReady&&await X.updateReady();if(rd){UPD=UPD||{v:rd.version,url:'https://github.com/'+REPO+'/releases/latest'};UPS.state='ready';UPS.file=rd.file;updBox();return}
 const c=new AbortController();setTimeout(()=>c.abort(),8000);
 const r=await fetch('https://api.github.com/repos/'+REPO+'/releases/latest',{signal:c.signal,headers:{Accept:'application/vnd.github+json'}});if(!r.ok)return;const j=await r.json();
 if(j&&j.tag_name&&newer(j.tag_name,i.version)){const first=!UPD;UPD={v:j.tag_name.replace(/^v/,''),url:j.html_url||('https://github.com/'+REPO+'/releases/latest'),asset:updAsset(j,i)};
  if(first)toast('È disponibile RoomCurve '+UPD.v);updBox();
  if(D.autoUpd!==false&&UPD.asset&&!UPS.state)updDownload(true);
  // appena pubblicata, GitHub prepara ancora i file da scaricare: riprova tra 2 minuti invece che tra un'ora
  if(!UPD.asset){clearTimeout(checkUpdate.t);checkUpdate.t=setTimeout(checkUpdate,120000)}}}catch(e){}}
async function updDownload(auto){if(!UPD||!UPD.asset||UPS.state==='down')return;UPS.state='down';UPS.p=0;updBox();
 const r=await X.updateDownload({url:UPD.asset.url,name:UPD.asset.name,version:UPD.v,auto:!!auto});
 if(r&&r.ok){UPS.state='ready';UPS.file=r.file;toast('RoomCurve '+UPD.v+' è pronto da installare')}else{UPS.state='err';UPS.msg=r&&r.msg||''}
 updBox();if(!auto&&r&&r.ok)updInstall()}
async function updInstall(){if(!UPS.file)return;const r=await X.updateInstall(UPS.file);
 if(r&&r.manual)toast(PLAT==='darwin'?'Si è aperto il file: trascina RoomCurve nella cartella Applicazioni e sostituisci quella vecchia':'Si è aperto il pacchetto: installalo e riapri RoomCurve');
 else if(r&&!r.ok)toast('Aggiornamento non riuscito: '+(r.msg||''))}
X.on('upd',m=>{UPS.p=m.p||0;const e=document.querySelector('[data-upp]');if(e)e.textContent=Math.round(UPS.p*100)+'%'});
// avviso in cima alla pagina Correzione e riquadro in Opzioni
function updBox(){const html=!UPD?'':UPS.state==='down'?`<b>Scarico RoomCurve ${esc(UPD.v)}…</b> <span data-upp>${Math.round(UPS.p*100)}%</span>`
  :UPS.state==='ready'?`<b>RoomCurve ${esc(UPD.v)} è pronto.</b> <button data-a="upd-inst">Installa ora</button> <span class="note">${PLAT==='win32'||PLAT==='linux'?'Il programma si chiude e si riapre aggiornato (circa un minuto). Se non lo fai ora, si installa da solo al prossimo avvio. Il programma controlla gli aggiornamenti ogni ora anche se resta aperto.':'Si apre il file da installare.'}</span>`
  :`<b>È disponibile RoomCurve ${esc(UPD.v)}.</b> ${UPD.asset?'<button data-a="upd-get">Scarica e installa</button> ':'<span class="note">I file si stanno ancora preparando su GitHub: tra pochi minuti compare il pulsante per scaricarlo.</span> '}<button class="sm" data-a="upd">Novità</button>${UPS.state==='err'?` <span class="bad">Download non riuscito${UPS.msg?': '+esc(UPS.msg):''}</span>`:''}`;
 for(const id of ['updBox','updTop']){const b=$('#'+id);if(!b)continue;b.hidden=!UPD;b.innerHTML=html}}
async function renderSettings(){$('#uiS').classList.toggle('act',D.ui!=='expert');$('#uiE').classList.toggle('act',D.ui==='expert');$('#sGuide').checked=guideOn();const au=$('#sAutoUpd');if(au)au.checked=D.autoUpd!==false;{const a=$('#sVolMax');if(a&&document.activeElement!==a)a.value=vmax();const b2=$('#sAbMatch');if(b2)b2.checked=D.abMatch!==false}{const kl=$('#keyList');if(kl&&!kl.__h){kl.__h=1;kl.innerHTML=HOTKEYS.map(([a,b])=>`<dt><kbd>${a}</kbd></dt><dd>${b}</dd>`).join('')}}const sr=$('#sRemote');if(sr)sr.checked=!!(D.remote&&D.remote.on);if(D.remote&&D.remote.on&&!remInfo)remoteApply();else remBox();$('#sLogin').checked=await X.getLogin();const i=await X.appInfo();$('#appInfo').textContent='Versione '+i.version+' · dati in '+i.data+(i.engine?'':' · MOTORE NON TROVATO');updBox()}

document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,p=curPreset();
 if(b.tagName==='A')e.preventDefault();
 switch(a){
  case'eng-start':E.running?stopEngine():startEngine();break;
  case'dev-ref':ENG({cmd:'devices'});break;
  case'rem-copy':try{await navigator.clipboard.writeText(b.dataset.v);toast('Link copiato')}catch(e){toast(b.dataset.v)}break;
  case'rem-new':D.remote={...(D.remote||{}),key:remKeyNew()};save();await remoteApply();toast('Nuovo codice: riapri il link sul telefono');break;
  case'geo-save':{const q=document.querySelector('[data-c="geosave"]');if(q)q.click();setTimeout(renderGuide,300);break}
  case'geo-back':window.__calGo&&window.__calGo('imp');break;
  case'clip-reset':CLIP.in.fill(0);CLIP.out.fill(0);break;
  case'swap':{const pv=swapTarget();if(!pv){toast('Salva almeno 2 slot per confrontarli');break}setPreset(pv,'confronto');renderStatus();toast('Ora: '+curPreset().name);break}
  case'v-up':D.vol=Math.min(12,Math.round((D.vol+1)*10)/10);applyVol();save();break;
  case'v-dn':D.vol=Math.max(-60,Math.round((D.vol-1)*10)/10);applyVol();save();break;
  case'mute':D.mute=!D.mute;applyVol();save();break;
  case'lay':D.dsp.layout=b.dataset.v;save();applyDSP();renderTest();break;
  case'up':p.upmix=b.dataset.v;save();applyDSP();break;
  case'ups':p.upStyle=b.dataset.v;save();applyDSP();renderStatus();toast(b.textContent);break;
  case'dsp-on':D.dsp.on=!D.dsp.on;save();await applyDSP();applyVol();break;
  case'prof':D.profile=b.dataset.v;AP.kind='';save();applyDSP();applyVol();X.setTray&&X.setTray({profile:D.profile,dspOn:D.dsp.on});toast('Profilo '+(PROFILES.find(x=>x[0]===D.profile)||PROFILES[0])[1]);break;
  case'ab':D.dsp.on=!D.dsp.on;save();await applyDSP();applyVol();X.setTray&&X.setTray({profile:D.profile,dspOn:D.dsp.on});toast((window.RC_tr||((s)=>s))(D.dsp.on?'Dopo: con la correzione':'Prima: segnale passante (DSP spento)'));break;
  case'ui':case'ui-first':D.ui=b.dataset.v;if(a==='ui-first'){$('#modal').hidden=true;$('#modal').classList.remove('welcome');D.guide.on=!(D.calib.slots&&D.calib.slots.some(Boolean));if(D.guide.on)location.hash='motore'}
   if(D.ui!=='expert'&&/^(dsp|rta)$/.test(curView()))location.hash='motore';save();renderSettings();renderStatus();break;
  case'sum-open':window.__calGo&&window.__calGo('esp');location.hash='calibrazione';break;
  case'g-go':guideGo(+b.dataset.v);break;
  case'tone-reset':{const f=D.profile||'film';D.tone[f]={b:0,t:0,d:f==='night'?3:0};try{document.activeElement&&document.activeElement.blur()}catch(e){}$('#tones').__h='';renderTones();save();applyDSP();toast('Bassi, alti e dialoghi azzerati');break}
  case'vlc-copy':try{await navigator.clipboard.writeText(b.dataset.v);toast('Copiato: '+b.dataset.v+' s (in VLC si scrive in secondi)')}catch(e){toast('Valore: '+b.dataset.v+' s')}break;
  case'vib':vibStart();break;
  case'news-ok':$('#modal').hidden=true;$('#modal').classList.remove('welcome');break;
  case'help-pack':helpPack();break;
  case'quick-verify':window.__calVerify&&window.__calVerify();break;
  case'ref-go':if(D.ref){D.vol=D.ref.vol;applyVol();save()}break;
  case'g-next':guideGo(guideCur()+1);break;
  case'g-prev':guideGo(guideCur()-1);break;
  case'g-off':D.guide.on=false;save();toast('Guida nascosta: la riattivi da Opzioni');break;
  case'g-end':D.guide.on=false;save();location.hash='motore';toast('Calibrazione finita. Prova Prima/Dopo in alto e scegli il profilo d\'ascolto');break;
  case'fix':{const v=b.dataset.v;if(v==='mode-shared'||v==='mode-excl'){D.eng.mode=v==='mode-shared'?'shared':'exclusive';D.eng.modeSet=true;E.err='';save();renderDevs();startEngine()}
   else if(v==='cpl')X.openSoundCpl();else if(v==='dev-ref'){E.err='';ENG({cmd:'devices'})}else if(v==='cal-mic')window.__calGo&&window.__calGo('mic');else if(v==='restart'){E.err='';ENG({cmd:'devices'});setTimeout(()=>startEngine(),600)}else if(v==='rem-port'){D.remote={...(D.remote||{}),port:((D.remote&&D.remote.port)||8780)+1};save();remoteApply()}else if(v.startsWith('url:'))X.openUrl(v.slice(4));break}
  case'tch':{const i=+b.dataset.i;if(i===tCh)stopTest();else test(i);break}
  case'tstop':stopTest();break;
  case'tcyc':if(cyc){stopTest()}else{let i=0;const L=chList();test(L[0],true);cyc=setInterval(()=>{i=(i+1)%L.length;test(L[i],true)},2500);renderTest()}break;
  case'url':X.openUrl(b.dataset.u);break;
  case'cpl':X.openSoundCpl();break;
  case'quit':X.quit();break;
  case'logs':X.openLogs();break;
  case'cfg-bk':if(X.restoreCfg)X.restoreCfg();else toast('Disponibile solo nel programma installato');break;
  case'cfg-exp':{const ok=await X.saveText('roomcurve-configurazione.json',JSON.stringify(D,null,1));if(ok)toast('Configurazione esportata');break}
  case'cfg-imp':{const f=await X.openText(['json']);if(!f)break;try{const o=JSON.parse(f.text);if(!o.dsp)throw 0;D=merge({...o,eng:D.eng});save();await applyDSP();window.__renderDsp&&window.__renderDsp();toast('Configurazione importata')}catch(err){toast('File non valido')}break}
  case'upd':{if(UPD)X.openUrl(UPD.url);break}
  case'upd-get':updDownload(false);break;
  case'upd-inst':updInstall();break;
  case'cam-pick':{const f=await X.camPick();if(f){D.cam.path=f;save();renderCam();ENG({cmd:'devices'})}break}
  case'cam-yml':{try{camDefaults();const y=await window.CamEngine.exportYaml(await compile());const ok=await X.saveText('roomcurve-camilladsp.yml',y);if(ok)toast('Configurazione CamillaDSP salvata')}catch(err){toast('Errore: '+err.message)}break}
  case'vbcable':{if(!X.installVbcable){toast('Disponibile solo nel programma installato');break}toast('Scarico VB-CABLE dal sito ufficiale…');const c=await X.installVbcable();toast(c===0?'Setup di VB-CABLE chiuso: riavvia il PC, poi imposta CABLE Input in 5.1':'VB-CABLE non installato: scaricalo da vb-audio.com/Cable');break}
 }
 renderStatus()});
document.addEventListener('input',e=>{const t=e.target;if(t.dataset&&t.dataset.tone){const f=D.profile||'film';D.tone[f][t.dataset.tone]=+t.value;const o=t.nextElementSibling;if(o)o.textContent=(+t.value>0?'+':'')+(+t.value).toFixed(1)+' dB';save();applyDSP()}});
document.addEventListener('change',e=>{const t=e.target;
 if(t.id==='sVolMax'){D.volMax=Math.max(-40,Math.min(12,+t.value||12));save();applyVol();toast('Volume massimo: '+D.volMax+' dB');return}
 if(t.id==='sAbMatch'){D.abMatch=t.checked;save();applyVol();return}
 if(t.id==='slotSel'){setPreset(t.value,'barra in alto');renderStatus();return}
 if(t.id==='sRemote'){D.remote={...(D.remote||{}),on:t.checked};save();remoteApply();return}
 if(t.id==='eLoud'){D.loud=t.checked;save();applyDSP();t.blur();$('#tones').__h='';renderTones();toast(t.checked?'Volume basso più pieno acceso':'Volume basso più pieno spento');return}
 if(t.id==='eProfSlot'){D.profSlotOn=t.checked;D.profSlot=D.profSlot||{};if(t.checked)D.profSlot[D.profile||'film']=D.dsp.cur;save();renderTones();toast(t.checked?'Ora ogni profilo ricorda il suo slot':'Profili e slot non più legati');return}
 if(t.id==='eAutoProf'){D.autoProf=t.checked;AP.kind='';save();toast(t.checked?'Profilo automatico acceso':'Profilo automatico spento');return}
 if(t.id==='eKind'){if(E.running)stopEngine();D.eng.kind=t.value;E.running=false;E.ready=false;E.autoTried=true;if(camMode())camDefaults();save();renderEngKind();ENG({cmd:'devices'});renderStatus();return}
 if(/^c(Be|Cap|Play|InCh|OutCh|Rate|Ord|Path)$/.test(t.id)){const c=D.cam;
  if(t.id==='cBe'){c.backend=t.value;const P=window.CinemaCamilla.PRESETS,pr=t.value==='Alsa'?P['linux-alsa']:t.value==='CoreAudio'?P.mac:t.value==='Wasapi'?P.win:P.linux;c.capture=pr.capture.device;c.playback='';c.inOrder=pr.inOrder;c.outOrder=pr.outOrder;CAMDEV=null}
  else if(t.id==='cCap'){c.capture=t.value;const d=(CAMDEV&&CAMDEV.capture||[]).find(x=>x.id===t.value);if(d&&d.ch)c.inCh=d.ch>=8?8:d.ch>=6?6:2}else if(t.id==='cPlay'){c.playback=t.value;const d=(CAMDEV&&CAMDEV.playback||[]).find(x=>x.id===t.value);if(d&&d.ch)c.outCh=d.ch>=8?8:d.ch>=6?6:2}
  else if(t.id==='cInCh')c.inCh=+t.value;else if(t.id==='cOutCh')c.outCh=+t.value;else if(t.id==='cRate')c.rate=+t.value;else if(t.id==='cOrd')c.outOrder=t.value;else if(t.id==='cPath')c.path=t.value.trim();
  camDefaults();save();renderCam();if(t.id==='cBe'||t.id==='cPath')ENG({cmd:'devices'});if(E.running)startEngine();return}
 if(t.id==='eMode'||t.id==='eAsio'){if(t.id==='eMode')D.eng.mode=t.value;else D.eng.asio=t.value;D.eng.modeSet=true;save();renderDevs();if(E.running)startEngine();return}
 if(t.id==='eIn'||t.id==='eOut'){const d=E.devs.find(x=>x.id===t.value);if(t.id==='eIn'){D.eng.in=t.value;D.eng.inName=d?d.name:''}else{D.eng.out=t.value;D.eng.outName=d?d.name:''}save();renderDevs();if(E.running)startEngine()}
 else if(t.id==='eAuto'){D.auto=t.checked;save()}
 else if(t.id==='sAutoUpd'){D.autoUpd=t.checked;save();if(t.checked)checkUpdate()}
 else if(t.id==='sGuide'){D.guide.on=t.checked;save();renderStatus();if(t.checked)guideGo(Math.max(0,GUIDE.findIndex((g,i)=>!guideDone(i))))}
 else if(t.id==='sLogin'){X.setLogin(t.checked)}});
/* ---------- telecomando dal telefono ---------- */
let remInfo=null;
const remKeyNew=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>'abcdefghjkmnpqrstuvwxyz23456789'[b%31]).join('');
async function remoteApply(){if(!X.remoteSet)return;const R0=D.remote||{};
 if(!R0.on){remInfo=null;await X.remoteSet({on:false});remBox();return}
 if(!R0.key){R0.key=remKeyNew();D.remote=R0;save()}
 const r=await X.remoteSet({on:true,port:R0.port||8780,key:R0.key});remInfo=r;remBox();remotePush()}
function remBox(){const b=$('#remBox');if(!b)return;const R0=D.remote||{};
 if(!R0.on){b.innerHTML='';return}if(!remInfo){b.textContent='Avvio…';return}
 if(!remInfo.ok){b.innerHTML='<span class="bad">Telecomando non avviato: '+esc(remInfo.msg||'')+'</span> <button class="sm" data-a="fix" data-v="rem-port">Usa un\'altra porta</button> <button class="sm" data-a="rem-new">Nuovo codice</button>';return}
 const links=(remInfo.ips||[]).map(ip=>`http://${ip}:${remInfo.port}/?k=${R0.key}`);
 let qr='';try{qr=links.length&&window.RCQR?window.RCQR.svg(links[0],168):''}catch(e){}
 b.innerHTML=links.length?`<div class="remq">${qr?`<div class="qr">${qr}</div>`:''}<div>Inquadra il codice con la fotocamera del telefono, oppure apri:<br>${links.map(l=>`<b class="mono" style="user-select:all">${esc(l)}</b> <button class="sm" data-a="rem-copy" data-v="${esc(l)}">Copia link</button>`).join('<br>')}<div class="row" style="margin-top:8px"><button class="sm" data-a="rem-new">Nuovo codice</button></div></div></div>`:'Nessuna rete trovata: collega il PC al Wi-Fi o al router. <button class="sm" data-a="rem-new">Nuovo codice</button>'}
function remotePush(){if(!X.remoteState||!(D.remote&&D.remote.on))return;
 X.remoteState({v:1,vol:D.vol,volMax:vmax(),canSwap:!!swapTarget(),mute:!!D.mute,dspOn:!!D.dsp.on,running:!!E.running,loud:!!D.loud,profile:D.profile||'film',profiles:PROFILES.map(([k,l])=>[k,(window.RC_tr||(x=>x))(l)]),
  preset:D.dsp.cur,presets:(()=>{const L=savedSlots().map(x=>[x.p.id,x.p.name]);if(!L.some(x=>x[0]===D.dsp.cur))L.unshift([D.dsp.cur,curPreset().name]);return L})()})}
X.on('remote',async m=>{if(!m||!m.c)return;const v=m.v;
 switch(m.c){case'vol':D.vol=clamp(Math.round((D.vol+(+v>0?1:-1))*10)/10,-60,12);applyVol();break;
  case'volset':if(isFinite(+v)){D.vol=clamp(Math.round(+v),-60,12);applyVol()}break;
  case'mute':D.mute=!D.mute;applyVol();break;
  case'ab':D.dsp.on=!D.dsp.on;await applyDSP();applyVol();break;
  case'prof':if(PROFILES.some(p=>p[0]===v)){D.profile=v;AP.kind='';await applyDSP();applyVol()}break;
  case'preset':setPreset(v,'telefono');break;
  case'loud':D.loud=v==='1';await applyDSP();break;
  case'swap':{const pv=swapTarget();if(pv)setPreset(pv,'telefono')}break}
 save();X.setTray&&X.setTray({profile:D.profile,dspOn:D.dsp.on});renderStatus();remotePush()});
X.on('tray',async v=>{if(v==='toggle-dsp'){D.dsp.on=!D.dsp.on;save();await applyDSP();applyVol();toast(D.dsp.on?'Dopo: con la correzione':'Prima: senza correzione')}
 else if(typeof v==='string'&&v.startsWith('profile:')){D.profile=v.slice(8);save();await applyDSP();applyVol()}
 X.setTray&&X.setTray({profile:D.profile,dspOn:D.dsp.on});renderStatus()});


/* ---------- tasti rapidi (non quando stai scrivendo in un campo) ---------- */
const HOTKEYS=[['M','Muto'],['B','Prima / Dopo'],['+ / −','Volume su / giù (1 dB)'],['S','Confronta slot (⇄)'],['1 · 2 · 3','Profilo Film · Musica · Notte']];
document.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;if(!D||!$('#modal').hidden)return;
 const k=e.key,cl=sel=>{const b=document.querySelector(sel);if(b&&!b.disabled){b.click();e.preventDefault()}};
 if(k==='m'||k==='M')cl('[data-a="mute"]');else if(k==='b'||k==='B')cl('#bAB');else if(k==='+'||k==='=')cl('[data-a="v-up"]');else if(k==='-'||k==='_')cl('[data-a="v-dn"]');
 else if(k==='s'||k==='S')cl('.swapb');else if(k==='1'||k==='2'||k==='3')cl(`.top [data-a="prof"][data-v="${['film','music','night'][+k-1]}"]`)});

window.__app={get HR(){return HR},news,savedSlots,slotTrim,outVol,explain,errHtml,guideOn,test,stopTest,profiled,applyVol,camMode,viaVirt,get PLAT(){return PLAT},wch,chList,LAYOUTS,get AC(){return AC},get D(){return D},get E(){return E},sinkCtx,save,ev,toast,esc,$,$$,uid,clamp,LBL,audio,applyDSP,curPreset,setPreset,saveFir,loadFir,FIRS,X,
 stopAll,measureEnd,renderStatus,renderTest,buildMeters:()=>{}};

(async()=>{let raw=null;try{raw=JSON.parse(await X.loadCfg()||'null')}catch(e){}D=merge(raw);
 renderTest();renderStatus();route();requestAnimationFrame(frame);
 if(!location.hash)location.hash='motore';
 let ver='';try{ver=(await X.appInfo()).version}catch(e){}
 if(!raw||!raw.ui)welcome();else if(ver&&D.seenVer&&D.seenVer!==ver)news(ver,D.seenVer);else if(ver&&!D.seenVer&&raw)news(ver,'3.0.9');
 if(ver&&D.seenVer!==ver){D.seenVer=ver;save()}X.setTray&&X.setTray({profile:D.profile,dspOn:D.dsp.on});
 try{const i=await X.appInfo();PLAT=i.platform||'win32'}catch(e){}
 if(!D.eng.kind)D.eng.kind=PLAT==='win32'?'native':'camilla';if(camMode())camDefaults();renderEngKind();
 ENG({cmd:'devices'});setTimeout(checkUpdate,4000);setInterval(checkUpdate,3600*1000);remoteApply()})();
}

/* ---------- note lunghe: si vede la prima riga, il resto con il "?" ---------- */
(function(){let q=false;
 function clampNotes(){q=false;document.querySelectorAll('p.note:not([data-cl])').forEach(p=>{p.dataset.cl='1';
  if(p.id||p.classList.contains('bad')||p.classList.contains('good')||p.closest('#modal,.gbar,.sumbox,.checklist,.welcome'))return;
  if(p.querySelector('button,input,select,textarea'))return;if((p.textContent||'').trim().length<110)return;
  p.classList.add('clamp');p.title=(p.textContent||'').trim().replace(/\s+/g,' ');p.setAttribute('role','button');p.tabIndex=0;p.setAttribute('aria-expanded','false')})}
 new MutationObserver(()=>{if(!q){q=true;requestAnimationFrame(clampNotes)}}).observe(document.body,{childList:true,subtree:true});
 const tog=p=>{const o=p.classList.toggle('open');p.setAttribute('aria-expanded',String(o))};
 document.addEventListener('click',e=>{const p=e.target.closest('p.note.clamp');if(!p||e.target.closest('a,button'))return;tog(p)});
 document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('p.note.clamp')){e.preventDefault();tog(e.target)}});
 clampNotes()})();
