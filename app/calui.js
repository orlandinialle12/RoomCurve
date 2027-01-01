/* RoomCurve - calibrazione della sala guidata.
   7 passi: impianto, microfoni (uno o più, con file di calibrazione), volumi, disposizione della seduta,
   misure in più punti, curve obiettivo trascinabili (curva X SMPTE di riferimento), esportazione nei banchi. */
(function(window){
const A=window.__app,CAL=window.CinemaCal,DSP=window.CinemaDSP;
const {$,esc,clamp}=A;
const GRID=CAL.GRID,SWEEP_T=3,GAP=1.6,PRE=0.1,TB_G=0.6,IR_MS=400;   // 400 ms di risposta all'impulso: servono a misurare quanto dura il rimbombo dei bassi
const NAMES=['Sinistro','Destro','Centrale','Subwoofer','Surround sinistro','Surround destro','Posteriore sinistro','Posteriore destro','Sub 2','Sub 3','Sub 4','Sub 5','Sub 6'];
const GR=window.RCGraf||{},GC=GR.C,GL=GR.L,GR2=GR.R,GW=GL+GR2,COL=GR.CH;   // colori e misure dei grafici: grafici.js
// stessi passi e stessi nomi in Semplice ed Esperto: è lo stesso percorso
const STEPS=[['out','Schede audio'],['imp','Impianto'],['mic','Microfono'],['cas','Casse da vicino'],['vol','Livelli'],['dis','Posizione'],['mis','Misura'],['fil','Curva'],['esp','Salva']];
// la strada in quattro passi: a quale passo appartiene ogni schermata
const MAIN={out:1,imp:1,mic:1,via:1,cas:2,vol:2,dis:2,mis:2,fil:3,esp:4,geo:2};
const GROUPS=[{id:'fr',name:'Frontali L/R',ch:[0,1]},{id:'c',name:'Centrale',ch:[2]},{id:'sur',name:'Surround',ch:[4,5]},{id:'rear',name:'Posteriori',ch:[6,7]},{id:'sub',name:'Subwoofer',ch:[3]}];
// disposizioni: [x a destra, y indietro, z in alto] in metri rispetto al punto principale
const ARR={
 chair:{name:'Poltrona · un posto, immagine precisa',seat:'chair',pts:[[0,0,0],[-.3,0,0],[.3,0,0],[0,-.3,0],[0,.3,0],[0,0,.15],[-.3,-.3,-.1],[.3,-.3,.1],[0,.3,-.15]]},
 sofa:{name:'Divano · 2-3 posti',seat:'sofa',pts:[[0,0,0],[-.45,0,0],[.45,0,0],[-.9,0,0],[.9,0,0],[0,-.35,.1],[-.45,-.35,-.1],[.45,-.35,-.1],[0,.3,-.1],[-.9,-.3,.1],[.9,-.3,.1],[-.45,.3,.15],[.45,.3,.15]]},
 desk:{name:'Scrivania o studio · ascolto ravvicinato',seat:'desk',pts:[[0,0,0],[-.15,0,0],[.15,0,0],[0,-.15,0],[0,.15,0],[0,0,.1],[0,0,-.1],[-.15,-.15,.05],[.15,-.15,.05]]},
 // a letto la testa sta contro la testiera: i punti girano intorno alla testa (lati, un po' avanti, sopra e sotto), niente punti verso i piedi
 bed1:{name:'Letto singolo · una persona',seat:'bed1',pts:[[0,0,0],[-.3,0,0],[.3,0,0],[0,-.25,0],[0,0,.15],[0,0,-.15],[-.25,-.2,0],[.25,-.2,0],[0,-.15,-.25]]},
 bed:{name:'Letto · due persone',seat:'bed',pts:[[0,0,0],[-.4,0,0],[.4,0,0],[-.7,0,0],[.7,0,0],[0,-.25,0],[-.4,-.25,0],[.4,-.25,0],[0,0,.15],[-.4,0,-.2],[.4,0,-.2]]},
 room:{name:'Sala · più file, 17 punti',seat:'rows',pts:[[0,0,0],[-.5,0,0],[.5,0,0],[-1,0,0],[1,0,0],[0,-.9,0],[-.5,-.9,0],[.5,-.9,0],[-1,-.9,0],[1,-.9,0],[0,.9,0],[-.5,.9,0],[.5,.9,0],[-1,.9,0],[1,.9,0],[0,0,.15],[0,-.9,-.1]]}};
const MODES={peq:'Equalizzatore (fino a 12 filtri per canale)',fir:'FIR a fase minima (correzione precisa della risposta)',mix:'FIR a fase mista (corregge anche la risposta all\'impulso dei bassi)',lin:'FIR a fase lineare, solo ampiezza (il ritardo più alto: circa 85 ms a 48 kHz)'};
const LINTAPS=fs=>M&&!M.lp?8192:CAL.linTaps(fs);   // misure fatte fino alla 3.19.0: lunghezza di allora, stesso filtro
   // «solo ampiezza»: FIR a fase lineare, ritardo = metà dei tap
let M=null,R=null,busy=false,cancel=false,msg='',selG='fr',view={spread:true,meas:true,target:true,pred:true,snap:true,time:false},snap=null,progress=0;
let mimoKey='',mimoRes=null;
// Worker-only cache scoped to one fixed set of measurements and choices.
let crossoverCache=null;
let filTab='curve',selPt=null,undo={},redo={},mics=[],levelTest=null,meterT=null,autoVol=false,misPt=null,recalcT=null,drag=null,gbox=null;
let slotChoices=null;
const C=()=>slotChoices||A.D.calib;
// During a target calculation even layout comes from the saved measurement.
// The entry guard compares it to the live output layout before switching.
const calcLayout=()=>slotChoices?M.layout:A.D.dsp.layout;
const calcChList=()=>A.LAYOUTS[calcLayout()]||A.LAYOUTS['5.1'];
// sub in più (S2..S6 = canali 8..12): ci sono solo se l'impianto ha il sub
const extraSubs=()=>{const c=C(),s=c.subs||{n:1};return calcChList().includes(3)&&!(c.excl||[]).includes(3)?Array.from({length:Math.max(0,Math.min(6,s.n||1)-1)},(_,j)=>8+j).filter(k=>(s.out||[])[k-8]!=null):[]};
const chans=()=>calcChList().filter(k=>!(C().excl||[]).includes(k));
const exAll=()=>A.chList().filter(k=>(C().excl||[]).includes(k)),exMain=()=>exAll().filter(k=>k!==3);
const exBox=()=>exAll().length&&!busy?`<p class="wzline exb"><span>Escluse dalla misura: ${exAll().map(k=>NAMES[k]).join(', ')}</span> <button class="sm" data-c="exno">Misura anche queste</button></p>`:'';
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
// errore dentro un passo: cosa è successo, cosa fare e il pulsante giusto (lo stesso di explain)
let msgFix=null;const errMsg=e=>{const x=A.explain(e),t=x.t+(x.f?' '+x.f:'');msgFix=x.fix?{t,fix:x.fix}:null;return t};
// un punto non salvato si deve vedere subito: rosso e più grande
const grave=()=>/^(Nessuna misura|Punto \d+ non salvato)/.test(msg)?' grave':'';
const msgH=m=>msgFix&&msgFix.t===m?`${esc(m)} <button class="sm" data-a="fix" data-v="${esc(msgFix.fix[0])}">${esc(msgFix.fix[1])}</button>`:window.RCAiuti?window.RCAiuti.html(m):esc(m);

function arrKey(){return C().arr}
const arrBase=k=>String(k||'').split(':')[0];

/* ---------- configurazione (con i valori mancanti) ---------- */
let wzBoot=true;
// audio avviato o fermato: Livelli e Misura tolgono o mostrano il riquadro
window.__calAudio=()=>{if(A&&A.D&&location.hash==='#calibrazione'&&!busy&&!levelTest&&['vol','mis'].includes(C().step))setTimeout(()=>{if(!busy&&!levelTest)render()},0)};
const audBox=()=>A.viaVirt()&&!A.E.running&&!busy&&window.RCAutoStart?window.RCAutoStart.calHtml(A.autoCheck(),window.RC_LANG||'it'):'';
window.__calRefresh=()=>{if(location.hash==='#calibrazione'&&!busy)render()};
// Un solo limite manuale per stato, cursore e canale successivo.
/* volume delle prove (richiesta di Mauro Ottonello): quanto forte devono arrivare al microfono. Di serie 10 dB più piano di prima: con lo sweep la curva
   cambia di 0,1 dB in una stanza normale. Chi ha rumore in casa può alzarlo. Vale da quando si regola il volume; i livelli già salvati restano. */
const VPQ=[['low','Molto basso',-42],['soft','Basso (consigliato)',-38],['loud','Più forte, per stanze rumorose',-28],['spl75','75 dB veri, con fonometro',-38,75],['spl85','85 dB veri, con fonometro (forte)',-38,85]];
/* 75 e 85 dB veri: gli altri livelli sono letture del microfono, e quanti dB fanno in stanza cambia da un microfono all'altro. Qui serve una lettura del fonometro
   (sensUser): il «Sens Factor» del file non basta, perché dipende anche dal guadagno interno del microfono. Vale per una cassa alla volta; insieme suonano più forte */
const vqOf=c=>VPQ.find(x=>x[0]===c.vq)||VPQ[1],splSens=c=>{const m=(c.mics||[])[0];return m&&m.sensUser!=null&&Number.isFinite(+m.sensUser)?+m.sensUser:null},
 splOn=c=>vqOf(c)[3]!=null&&splSens(c)!=null,goalOf=c=>splOn(c)?vqOf(c)[3]-94+splSens(c):vqOf(c)[2],MIC_TOP=-15;   // MIC_TOP: più su il microfono si satura sui picchi del rumore
const volTxt=(c,v)=>v==null?'—':splOn(c)?Math.round(CAL.splOf(v,splSens(c)))+' dB SPL':v+' dB';
// sweep, che ha la stessa ampiezza a ogni frequenza: a 0,4 ha la forza media del rumore di «Regola il volume» (−11 dBFS RMS); intero sarebbe 8 dB più forte
const SW_SPL=0.4;
const vpBox=()=>`<label class="vpq">Volume delle prove <select data-v="vq" aria-label="Volume delle prove">${VPQ.map(([k,l])=>`<option value="${k}"${vqOf(C())[0]===k?' selected':''}>${l}</option>`).join('')}</select></label>${vqOf(C())[3]!=null?splBox():''}`;
// taratura con il fonometro: una cassa suona, il microfono legge, si scrive quanto segna il fonometro
let FT=null;
function splBox(){const c=C();if(FT)return`<div class="wzrow"><span>Metti il fonometro accanto al microfono (pesatura C, lento) e scrivi i dB che leggi.</span><input id="vmSpl" type="number" min="50" max="100" step="0.1" placeholder="dB" aria-label="dB letti sul fonometro" style="width:7em"><button class="act" data-c="vmok">Conferma</button><button data-c="vmno">Annulla</button></div>`;
 return splSens(c)==null?`<p class="note">Per avere dB veri il microfono va tarato una volta con un fonometro. Abbassa l'amplificatore prima di cominciare.</p><div class="wzrow"><button data-c="vmgo">Tara con il fonometro</button></div>`
  :`<p class="note">Microfono tarato con il fonometro. Vale finché non cambi il suo volume. I dB sono per una cassa alla volta: quando suonano insieme il totale è più alto.</p><div class="wzrow"><button class="sm" data-c="vmgo">Rifai la taratura</button></div>`}
const micPow=async()=>{let p=0,pk=-150;for(let j=0;j<10;j++){const l=micLevel(mics[0]);p+=Math.pow(10,l.rms/10);pk=Math.max(pk,l.peak);await sleep(150)}return{rms:10*Math.log10(p/10),pk}};
async function vmGo(){if(busy)return;if(camOff()){A.toast('Prima avvia la correzione');return}stopLevel();busy=true;
 try{await openMics();await sleep(300);const k=chans().includes(2)?2:chans()[0],q=await micPow();FT={quiet:q.rms};startLevel(k)}catch(e){FT=null;msg=errMsg(e)}finally{busy=false;render()}}
function vmNo(){FT=null;stopLevel();render()}
async function vmOk(){const v=parseFloat(String(($('#vmSpl')||{}).value).replace(',','.'));if(busy||!FT)return;if(!(v>=50&&v<=100)){A.toast('Scrivi i dB letti sul fonometro, tra 50 e 100');return}
 if(!levelTest){A.toast('Il suono di prova si è fermato: rifai la taratura');vmNo();return}
 const q=FT.quiet;busy=true;let r;try{r=await micPow()}catch(e){r=null}finally{busy=false}
 if(!r||!FT||!levelTest){vmNo();return}
 if(r.pk>-1){A.toast('Il microfono è saturo: abbassa il suo volume in Windows e rifai la taratura');vmNo();return}
 if(r.rms<q+10){A.toast('Il suono di prova è troppo vicino al rumore della stanza: alza un po\' l\'amplificatore e rifai la taratura');vmNo();return}
 const c=C();c.mics[0].sensUser=Math.round((r.rms-v+94)*100)/100;c.volRead={};A.save();msg='';vmNo();A.toast('Microfono tarato: ora premi «Regola il volume»')}
/* 3.21.0 (prova di Mauro Ottonello sulla 3.20.0: con 2 dB i bassi non si sentivano): di serie l'aumento massimo è 6 dB, sempre con le protezioni (vedi protOn).
   Il valore nuovo entra solo quando si misura di nuovo il punto 1 (o si caricano misure): riaprire una calibrazione di prima non cambia niente */
const MB0=6;function newBase(){const c=C();M.bz=1;M.z2=1;M.sb=2;if(!c.mb3){c.mb3=1;if(c.maxBoost===2)c.maxBoost=MB0}}
function testLevel(v){
 return v==null||v===''||!Number.isFinite(+v)?-25:clamp(+v,-52,-3)
}
function ensure(){const c=C();if(wzBoot){wzBoot=false;if(!window.__noWzBoot)c.classic=false}
 if(!c.mics){c.mics=c.mic?[{...c.mic,orient:'90'}]:[{deviceId:'',label:'',orient:'90'}]}
 if(!c.mics.length)c.mics=[{deviceId:'',label:'',orient:'90'}];
 if(c.step==='chk')c.step='dis';if(c.step==='fir')c.step='esp';c.step=STEPS.some(s=>s[0]===c.step)||c.step==='geo'||c.step==='via'&&c.prima?c.step:'out';if(A.D&&A.D.ui!=='expert')c.mode='fir';   // Semplice: FIR a fase minima di serie (dalla 3.22.2), le altre scelte solo in Esperto
 c.arr=ARR[c.arr]?c.arr:'chair';if(!(c.cur<ARR[c.arr].pts.length))c.cur=0;
 c.level=testLevel(c.level);
 // fino alla 3.23.0 il volume dell'ascolto abbassava anche le prove: la prima volta passa dentro il volume delle prove, così la forza resta quella di prima e niente suona all'improvviso più forte
 if(!c.lvA&&A.D){c.lvA=1;if(A.viaVirt()&&A.D.vol<0)c.level=testLevel(Math.round(c.level+A.D.vol))}
 c.chGain=c.chGain||{};c.volRead=c.volRead||{};c.excl=c.excl||[];
 if(!MODES[c.mode])c.mode='fir';if(!c.firStep){c.firStep=1;c.mode='fir'}   // passo FIR (3.10): la scelta consigliata già scelta. Dalla 3.22.2 è la fase minima: nelle stanze provate la correzione di fase non migliorava i bassi
if(c.maxBoost==null){c.maxBoost=MB0;c.mb2=c.mb3=1}if(!c.mb2){c.mb2=1;if(c.maxBoost===3)c.maxBoost=2}if(!c.bigBoost)delete c.bigBoost;if(c.limit==null)c.limit=500;if(c.maxCut==null)c.maxCut=12;if(c.subOffset==null)c.subOffset=10;if(c.bassTrim==null)c.bassTrim=0;if(!c.firstWeight)c.firstWeight=2;
 c.fMix=c.fMix||200;if(!c.fm2){c.fm2=1;if(c.fMix===350)c.fMix=200}   // dal controllo audio: 200 Hz di serie (meno pre-ringing)
 c.pre=c.pre||1024;c.slots=c.slots||[null,null,null,null];c.cur=c.cur||0;
 if(!c.bm){const b=A.curPreset().bm;c.bm={on:b.on!==false,xover:b.xover||80}}
 if(!c.art)c.art={on:false,set:'front',hp:40};
 if(!c.subs)c.subs={n:1,out:[]};c.seen=c.seen||{};
 // prima volta in assoluto, in Semplice: una domanda sola («Che impianto hai?»), poi il programma propone tutto il resto (passo «via»)
 if(c.prima==null&&A.D)c.prima=!A.savedSlots().length&&!(M&&M.positions&&M.positions.some(Boolean))&&!c.seen.imp&&!c.seen.out&&c.step==='out'&&!A.camMode()&&!window.__noWzBoot;
 if(c.prima&&c.step==='out'&&!c.seen.imp)c.step='imp';if(c.step==='via'&&!c.prima)c.step='out';
 // curva Musica di serie fino alla 3.9.5 (alti piatti fino a 5 kHz): chi non l'aveva cambiata passa alla nuova, con gli alti in leggera discesa
 const OLDMUS='20,3|60,3|120,1.8|250,0.5|500,0|5000,0|10000,-1|20000,-2';
 // curve tolte nella 3.9.9 (curva X per sale piccole e curva X con bassi da casa): si passa a «Cinema in casa»; la curva X segue la tabella ST 202
 const GONE={xs:'20,0|200,0|2000,0|10000,-3.5|20000,-5',xh:'20,5|60,4|150,1|300,0|2000,0|10000,-7|16000,-9|20000,-10'},OLDX='20,0|200,0|2000,0|10000,-7|16000,-9|20000,-10';
 for(const id in (c.groups||{})){const o=c.groups[id];if(!o)continue;const key=o.pts?o.pts.map(p=>p.f+','+p.db).join('|'):'';
  if(GONE[o.base]){if(o.pts&&key!==GONE[o.base])o.base='custom';else{o.base='home';o.pts=null}}
  else if(o.base==='x'&&(!o.pts||key===OLDX))o.pts=null}
 c.groups=c.groups||{};for(const g of GROUPS){const o=c.groups[g.id]||{};if(g.id!=='sub'&&(o.base||'music')==='music'&&o.pts&&o.pts.map(p=>p.f+','+p.db).join('|')===OLDMUS)o.pts=null;c.groups[g.id]={base:o.base||'music',pts:o.pts&&o.pts.length>1?o.pts:CAL.targetPts(o.base||'music'),lo:o.lo??null,hi:o.hi??null,...(o.zone?{zone:o.zone}:{})}}
 // curve delle singole casse: se mancano partono da quella del loro gruppo
 for(const g of CGS){if(g.id==='sub'||c.groups[g.id])continue;const o=c.groups[groupOf(g.ch[0])];c.groups[g.id]={base:o.base,pts:o.pts.map(p=>({...p})),lo:o.lo,hi:o.hi,...(o.zone?{zone:o.zone}:{})}}
 if(c.perCh&&c.same)c.same=false;
 if(c.same==null)c.same=true;
 return c}
async function loadM(forza){if(M)return M;if(typeof RCDiario!=='undefined'){await RCDiario.pronto;if(RCDiario.attesa&&!forza)return null}if(M)return M;try{const t=await A.X.loadBlob('misure.json');if(t){const j=JSON.parse(t),r=RCMisure.pulisci(j,0);M=r?r.m:j&&Array.isArray(j.positions)&&!j.positions.some(Boolean)?j:null;
  if(!M||r&&r.scarti.length)A.ev('warn','Misure salvate con pezzi che non si leggono: '+(M?r.scarti.length+' tolti':'non usate'))}}catch(e){}return M}
/* File di misure e progetti: prima si prova se il calcolo riesce, poi si salva. Se qualcosa non va torna tutto com'era: un file sbagliato non blocca più il programma.
   Quello che c'era prima resta in una copia: «Rimetti le misure di prima». */
const copiaC=()=>JSON.parse(JSON.stringify(C())),mettiC=o=>{const c=C();for(const k of Object.keys(c))delete c[k];Object.assign(c,o)},PRIMA='misure-prima.json';
async function usaFile(m,cambia){const g0=selG,c0=copiaC(),D=A.D;let c1;
 // prova di calcolo in un lavoro a parte, con le scelte che si userebbero: qui non è ancora cambiato niente
 try{if(cambia)cambia(C());ensure();c1=copiaC()}finally{mettiC(c0);selG=g0}
 let R1=null;if(m&&m.positions.some(Boolean)){const r=await RCCarica.calcola({...m,layout:D.dsp.layout},c1);if(r.annullato){A.toast('Annullato: non è cambiato niente.');return false}if(r.err){RCCarica.rifiuta(r);return false}R1=r.R||null}
 const M0=M,cp=copiaC();try{const cera=!!(M0&&M0.positions&&M0.positions.some(Boolean));if(cera)await A.X.saveBlob(PRIMA,JSON.stringify({M:M0,c:cp}));try{if(A.X.backupCfg)await A.X.backupCfg('prima-del-file')}catch(e){}
  M=m;R=null;mimoKey='';mimoRes=null;if(cambia)cambia(C());ensure();if(R1&&!(A.spkOn&&A.spkOn())){R=R1;avvisiFine(R);calcDate=M.date}else if(M&&measured().length)R=compute();
  D.precM=cera?1:0;await saveM();A.save();return true}
 catch(e){M=M0;mettiC(cp);selG=g0;R=null;mimoKey='';mimoRes=null;A.ev('err','file non usato: '+(e&&e.stack||e));try{await saveM();A.save()}catch(x){}RCCarica.rifiuta({err:RCMisure.errore('RC-FILE-09',[]),msg:String(e&&e.message||e)});return false}}
async function rimettiPrima(){let d=null;try{const t=await A.X.loadBlob(PRIMA);d=t?JSON.parse(t):null}catch(e){}if(!d||!d.M){A.D.precM=0;A.save();RCLavoro.fatto({bad:1,t:'Non è cambiato niente',x:[],miss:['Non ci sono misure di prima da rimettere']});return}
 const c0=copiaC(),mie=RCMisure.calib(c0,{});if(await usaFile(d.M,()=>{mettiC({...d.c,...mie})}))A.toast('Rimesse le misure di prima')}
async function toglieMisure(){const c0=copiaC();if(M&&measured().length)try{await A.X.saveBlob(PRIMA,JSON.stringify({M,c:c0}));A.D.precM=1}catch(e){}M=null;R=null;mettiC(RCMisure.calib(c0,{}));C().prima=false;C().step='mis';ensure();await saveM();A.save()}
// dopo un blocco: si riparte senza il file che lo ha causato. Se c'è la copia di prima si rimette quella, altrimenti le misure aperte si mettono da parte
window.__calSenza=async()=>{M=null;R=null;let d=null;try{const t=A.D.precM?await A.X.loadBlob(PRIMA):null;d=t?JSON.parse(t):null}catch(e){d=null}
 const r=d&&RCMisure.pulisci(d.M,GRID.length);
 if(r){const mie=RCMisure.calib(copiaC(),{});M=r.m;mettiC({...RCMisure.calib({},d.c),...mie});C().step='mis';ensure();await saveM();A.D.precM=0;A.save()}else{await loadM(true);await toglieMisure()}
 if(location.hash==='#calibrazione')render();else A.renderStatus()};
const annBtn=()=>A.D.precM?'<button class="sm" data-c="fileann">Rimetti le misure di prima</button>':'';
const scartiTxt=s=>{const L=(s||[]).map(x=>'punto '+(x.p+1)+(x.k!=null?' '+(A.LBL[x.k]||'Sub '+(x.k-6)):''));return L.length?['Parti del file che non si leggono, lasciate fuori: '+L.slice(0,6).join(', ')+(L.length>6?'…':'')]:[]};
// durante la scelta del file il riquadro «Sto leggendo…» non deve stare davanti: sembra che il programma sia fermo
async function scegliFile(ext,tipo){const LV=window.RCLavoro;LV.aspetta(true);try{const f=await A.X.openText(ext);if(f)RCDiario.suFile({tipo:tipo||'testo',est:String(f.name||'').split('.').pop(),byte:f.byte||(f.text||'').length});return f}finally{LV.aspetta(false)}}
async function saveM(){await A.X.saveBlob('misure.json',M?JSON.stringify(M):'')}
const measured=()=>(M&&M.positions||[]).map((p,i)=>p?i:-1).filter(i=>i>=0);

/* ---------- uscita di misura: direttamente sulla scheda vera, il motore resta muto ---------- */
let outM=null;
// microfono collegato alla macchina (server leggero, RoomCurve OS): suoni e registrazione passano dal server, vedi macaudio.js
const macOn=()=>!!(window.RCMac&&RCMac.on()&&RCMac.is((C().mics[0]||{}).deviceId)),ctxM=()=>macOn()?RCMac.ctx:A.AC;
function measOut(){if(macOn())return RCMac.sink;const AC=A.AC;if(!outM||outM.context!==AC||outM.numberOfInputs<Math.min(32,Math.max(8,AC.destination.channelCount))){outM=AC.createChannelMerger(Math.min(32,Math.max(8,AC.destination.channelCount)));try{AC.destination.channelInterpretation='discrete'}catch(e){}outM.connect(AC.destination)}return A.viaVirt()?outM:spkStage(outM)}
/* scheda condivisa: le misure vanno dritte alla scheda, senza passare dal motore. Se la correzione della cassa è accesa va messa qui,
   con lo stesso filtro e lo stesso abbassamento di volume del motore: la stanza si misura con la cassa già corretta */
let spkM=null;
function spkStage(out){const AC=A.AC,key=A.spkKey();if(!key)return out;if(spkM&&spkM.key===key&&spkM.out===out)return spkM.mer;
 const n=out.numberOfInputs,F=A.spkFirs(AC.sampleRate),by={},mer=AC.createChannelMerger(n),sp=AC.createChannelSplitter(n),g=Math.pow(10,-A.spkHR()/20);for(const k in F)by[A.wch(AC,+k)]=F[k];
 mer.connect(sp);for(let i=0;i<n;i++){const v=AC.createGain();v.gain.value=g;v.connect(out,0,i);if(!by[i]){sp.connect(v,i);continue}
  const b=AC.createBuffer(1,by[i].length,AC.sampleRate),c=AC.createConvolver();b.getChannelData(0).set(by[i]);c.normalize=false;c.buffer=b;sp.connect(c,i);c.connect(v)}
 spkM={key,out,mer};return mer}
// I sub in più senza un livello loro seguono la regolazione automatica del sub (nei progetti vecchi: il livello del sub, come prima).
// subAuto è quel livello, messo da parte quando il sub si muove a mano: così un cursore sposta solo la sua cassa.
const chDb=k=>+(C().chGain[k]??(k>=8?C().subAuto??C().chGain[3]:0))||0;
const levelChannels=()=>A.camMode()||macOn()?chans():chans().concat(extraSubs());
function subTrim(k){
 if(k<8||A.trial)return '';
 const p=A.curPreset(),out=C().subs.out[k-8];
 if(!DSP.subsOf(p).some(x=>x.ch===k&&x.out===out))return '';
 const label=({en:'Lower while listening',de:'Beim Hören absenken'})[window.RC_LANG]||'Abbassa in ascolto';
 return '<label class="tc">'+label+' (dB)<input style="width:5em" type="number" min="-20" max="0" step="0.5" data-v="subTrim" data-k="'+k+'" value="'+DSP.subTrimDb(p,k,out)+'"></label>';
}
function subReady(k){
 const out=C().subs.out[k-8],base=outBaseNow();
 return extraSubs().includes(k)&&Number.isInteger(out)&&out>=0&&base&&out<base.length&&
  !A.chList().includes(base[out])&&extraSubs().filter(j=>C().subs.out[j-8]===out).length===1&&
  !macOn()&&!A.camMode()&&!A.D.eng.bits;
}
// livello d'uscita del segnale di prova: mai sopra 0 dBFS (oltre si taglierebbe il segnale)
// outDb = quanto esce davvero dalla scheda; mai sopra il volume massimo scelto in Opzioni. outGain = quanto se ne mette nel segnale: il resto lo fa il motore (provaTop in app.js)
const outDb=k=>Math.min(0,A.optCap(),C().level+chDb(k)),provaLv=()=>Math.max(-60,...levelChannels().map(outDb)),provaSu=()=>A.viaVirt()&&A.E.testDb!=null?A.provaTop():0,outGain=k=>Math.pow(10,(outDb(k)-provaSu())/20);
const provaDi=()=>A.stopAll(provaLv());
// cambiando il volume delle prove mentre suona: segnale e motore cambiano insieme
function provaCambia(){if(!levelTest)return;A.provaIn(provaLv());levelTest.g.gain.value=outGain(levelTest.ch);A.applyVol()}
window.__calProva=k=>k==null?provaLv():outDb(k);
function pinkBuf(AC){const n=AC.sampleRate*3,b=AC.createBuffer(1,n,AC.sampleRate),d=b.getChannelData(0);let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,s=0;
 for(let i=0;i<n;i++){const w=Math.random()*2-1;b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;const p=b0+b1+b2+b3+b4+b5+b6+w*.5362;b6=w*.115926;d[i]=p;s+=p*p}
 const k=1/Math.sqrt(s/n)*0.5;for(let i=0;i<n;i++)d[i]*=k;return b}
function levelChain(AC,src,ch){
 const g=AC.createGain();g.gain.value=outGain(ch);
 let n=src;if(ch===3||ch>=8){const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=100;src.connect(f);n=f}else{const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=1000;f.Q.value=0.25;src.connect(f);n=f}
 n.connect(g);return g;
}
// Solo ascolto manuale: non cambiare tempi o rumore della regolazione automatica.
const previewFade=.020;
let previewSub=0;
let previewId=0, previewReady=null, previewTimer, previewNoise, previewEnd=0;
function loopNoise(ac){
 if(previewNoise?.sampleRate===ac.sampleRate)return previewNoise;
 const b=pinkBuf(ac),d=b.getChannelData(0),n=Math.round(ac.sampleRate*previewFade);
 // Sovrapponi la coda all'inizio e ripeti dal termine della sovrapposizione.
 for(let i=0;i<n;i++){
  const a=i*Math.PI/(2*(n-1)),j=d.length-n+i;
  d[j]=d[j]*Math.cos(a)+d[i]*Math.sin(a);
 }
 return previewNoise=b;
}
function fadePreview(){
 const r=levelTest;if(!r?.env)return;
 levelTest=null;
 const now=r.src.context.currentTime,p=r.env.gain;
 if(now<=r.start){r.src.stop();r.src.disconnect();r.env.disconnect();return}
 p.cancelAndHoldAtTime(now);
 previewEnd=now+previewFade;
 p.linearRampToValueAtTime(0,previewEnd);
 r.src.stop(previewEnd);
}
function endPreview(){
 clearTimeout(previewTimer);
 if(!previewReady)return;
 previewReady=null;
 if(previewSub){A.E.measSub=0;previewSub=0}
 if(!busy)A.measureEnd();
}
function pausePreview(){
 ++previewId;
 fadePreview();
 clearTimeout(previewTimer);
 // Lascia svuotare la coda audio. Un nuovo Play riusa il bypass.
 if(previewReady)previewTimer=setTimeout(endPreview,180);
 paintVol();
}
// il muto acceso prima della prova non la ferma (alla fine torna com'era); quello premuto mentre suona sì
const mutoOra=()=>A.D.mute&&!!A.E?.inProva&&!A.E.muteWas;
async function playPreview(ch){
 if(busy||camOff())return;
 if(ch>=8&&!subReady(ch)){A.toast(NAMES[ch]+' · '+(({en:'check which output it is connected to',de:'prüfe, an welchem Ausgang er angeschlossen ist'})[window.RC_LANG]||'controlla a quale uscita è collegato'));return}
 if(levelTest?.ch===ch){if(macOn())stopLevel();else pausePreview();return}
 const id=++previewId;
 try{await openMics()}catch{}
 if(id!==previewId||busy||mutoOra()||camOff())return;
 if(macOn()){if(levelTest)stopLevel();startLevel(ch);return}
 A.audio();const ac=A.AC;if(!ac)return;
 clearTimeout(previewTimer);
 try{
  // The native bypass carries just one LFE. Drain before switching routes.
  const sub=ch>=8?ch:0;
  if(previewSub!==sub){
   fadePreview();
   if(previewReady)await sleep(200);
   if(id!==previewId||busy)return;
   if(mutoOra()||sub&&!subReady(sub)){pausePreview();return}
   previewSub=A.E.measSub=sub;
   previewReady=Promise.resolve(provaDi()).then(()=>sleep(600));
  }
  if(!previewReady)previewReady=Promise.resolve(provaDi());
  await previewReady;
  if(id!==previewId)return;
  if(busy||mutoOra()||camOff()){pausePreview();return}
  if(sub&&(!subReady(sub)||!A.viaVirt()&&C().subs.out[sub-8]>=ac.destination.channelCount||A.viaVirt()&&A.E.st.outputMap?.[C().subs.out[sub-8]]!==sub)){
   pausePreview();A.toast(NAMES[sub]+' · '+(({en:'this output is not available now',de:'dieser Ausgang ist gerade nicht verfügbar'})[window.RC_LANG]||'questa uscita adesso non è disponibile'));return
  }
  const src=ac.createBufferSource(),env=ac.createGain();
  src.buffer=loopNoise(ac);src.loop=true;src.loopStart=previewFade;
  const g=levelChain(ac,src,ch);
  g.connect(env);env.connect(measOut(),0,sub&&!A.viaVirt()?C().subs.out[sub-8]:A.wch(ac,sub?3:ch));
  src.onended=()=>{src.disconnect();env.disconnect()};
  fadePreview();
  const start=Math.max(ac.currentTime,previewEnd);
  env.gain.setValueAtTime(0,start);
  env.gain.linearRampToValueAtTime(1,start+previewFade);
  src.start(start);levelTest={src,g,ch,env,start};paintVol();
 }catch(err){if(id===previewId){pausePreview();A.toast(String(err))}}
}
function startLevel(ch){if(camOff())return;stopLevel();if(macOn()){provaDi();levelTest=RCMac.noise(ch,outGain(ch));paintVol();return}A.audio();const AC=A.AC;if(!AC)return;provaDi();
 const src=AC.createBufferSource();src.buffer=pinkBuf(AC);src.loop=true;const g=levelChain(AC,src,ch);g.connect(measOut(),0,A.wch(A.AC,ch));src.start();levelTest={src,g,ch};paintVol()}
function stopLevel(){
 ++previewId;
 if(previewReady){fadePreview();endPreview()}
 else if(levelTest){try{levelTest.src.stop()}catch(e){}levelTest.src.disconnect();levelTest=null;if(!busy)A.measureEnd()}
 paintVol();
}

/* ---------- microfoni (uno o più) ---------- */
async function micDevices(){const mac=window.RCMac?await RCMac.mics():[];if(!navigator.mediaDevices)return mac;try{return mac.concat((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId!=='default'&&d.deviceId!=='communications'))}catch(e){return mac}}
// una sola apertura alla volta: la barra del microfono e la misura che aprivano insieme mettevano ogni microfono due volte
// nell'elenco, e la misura finiva con «Cannot read properties of undefined (reading 'pts')» senza passare al punto dopo
let micsP=null;
function openMics(){if(!micsP)micsP=openMics1().finally(()=>{micsP=null});return micsP}
async function openMics1(){if(macOn()){if(mics.length&&mics[0].mac&&mics[0].stream.active)return mics;closeMics();const mk=await RCMac.open(C().mics[0],0);mics.push(mk);setCh(mk,micChOf(C().mics[0])??0);return mics}
 A.audio();const AC=A.AC;if(!AC)throw new Error('audio non disponibile');
 if(mics.length&&mics.every(m=>m.stream.active))return mics;closeMics();
 const code=`class R extends AudioWorkletProcessor {
 constructor(){
  super(); this.ch=0;this.id=0;this.live=false;
  this.port.onmessage=({data:m})=>{
   if(m&&m.ch!=null){this.ch=m.ch;return}
   if(typeof m==='boolean'){this.live=m;return}
   if(m.cmd==='begin'){
    this.id=m.id;this.next=null;this.gap=null;this.count=0;this.used=0;this.live=false;
    this.warm=true;this.resets=0;this.lastReset=null;
    this.blocks=null;this.channels=0;
   }else if(this.id===m.id&&m.cmd==='end'){
    if(!this.warm)this.flush();
    this.port.postMessage({id:this.id,end:true,count:this.count,next:this.next,gap:this.gap});
    this.id=0;this.blocks=null;
   }
  }
 }
 flush(){
  if(!this.used)return;
  const x=this.blocks.map(v=>v.subarray(0,this.used)),d=x[this.ch]||x[0];
  this.port.postMessage({id:this.id,f:this.next-this.used,d,x:x.length>1?x:null},x.map(v=>v.buffer));
  this.used=0;this.blocks=null;
 }
 process(inputs){
  const a=inputs[0],c=a&&(a[this.ch]||a[0]);
  if(!this.id){if(this.live&&c)this.port.postMessage({f:currentFrame,d:c.slice(0),x:a.length>1?a.map(v=>v.slice(0)):null});return true}
  // Discard only uncommitted pre-roll. No source can be scheduled before ready.
  if(this.warm){
   if(this.next!==null&&(!c?.length||this.next!==currentFrame)){
    this.lastReset={expected:this.next,actual:currentFrame,missing:!c?.length};
    this.resets++;this.used=this.count=0;this.next=null;
   }
   if(!c?.length)return true;
   if(this.next===null)this.origin=currentFrame;
  }
  if(!c?.length){
   if(this.next!==null&&this.gap?.missingAt==null)this.gap={expected:this.next,...this.gap,missingAt:currentFrame};
   return true;
  }
  if(this.next!==null&&currentFrame!==this.next){
   this.gap??={expected:this.next,actual:currentFrame};this.flush();
  }

  if(!this.channels)this.channels=a.length;
  if(a.length!==this.channels){this.gap={...this.gap,channels:a.length,expectedChannels:this.channels};return true}
  this.next=currentFrame;
  for(let i=0;i<c.length;){
   this.blocks??=a.map(()=>new Float32Array(this.warm?Math.ceil(sampleRate*.6):4096));
   const n=Math.min(c.length-i,this.blocks[0].length-this.used);
   for(let j=0;j<a.length;j++)this.blocks[j].set(n===c.length?a[j]:a[j].subarray(i,i+n),this.used);
   this.used+=n;this.next+=n;this.count+=n;i+=n;
   if(this.used===this.blocks[0].length){
    if(this.warm){
     this.warm=false;
     this.port.postMessage({id:this.id,ready:true,f:this.origin,resets:this.resets,lastReset:this.lastReset});
    }
    this.flush();
   }
  }
  return true;
 }
}
registerProcessor('cdsp-rec',R)`;
 if(!AC.__rec){await AC.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'application/javascript'})));AC.__rec=true}
 const z=AC.createGain();z.gain.value=0;z.connect(AC.destination);
 for(const [i,m] of C().mics.entries()){
  const stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:m.deviceId?{exact:m.deviceId}:undefined,echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});
  const src=AC.createMediaStreamSource(stream);
  const node=new AudioWorkletNode(AC,'cdsp-rec',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});src.connect(node);node.connect(z);
  const tr=stream.getAudioTracks()[0];if(tr&&!m.deviceId){m.deviceId=tr.getSettings().deviceId||'';m.label=tr.label}
  // un analizzatore per ogni canale: la barra e «Regola il volume» leggono lo stesso canale della misura (prima li sommavano tutti)
  const nc=Math.max(1,Math.min(8,tr&&tr.getSettings().channelCount||1)),sp=nc>1?AC.createChannelSplitter(nc):null,ans=Array.from({length:nc},(_,j)=>{const a=AC.createAnalyser();a.fftSize=8192;if(sp)sp.connect(a,j);else src.connect(a);return a});if(sp)src.connect(sp);
  const mk={i,stream,src,sp,ans,an:ans[0],node};mics.push(mk);setCh(mk,micChOf(m)??0)}
 return mics}
// 3.13: l'Analizzatore chiede di liberare i microfoni della calibrazione prima di aprire il suo (solo se non si sta misurando)
window.RCCalMicsOff=()=>{if(!busy)closeMics()};
// canale scelto per questo microfono (vale solo per lo stesso dispositivo); null = non ancora deciso
const micChOf=m=>m&&m.ch!=null&&m.chDev===(m.deviceId||'')?m.ch:null;
function setCh(mk,ch){if(!mk)return;ch=ch<mk.ans.length?ch:0;mk.ch=ch;mk.an=mk.ans[ch];mk.node.port.postMessage({ch})}
function keepCh(mi,ch){const m=C().mics[mi];if(m){m.ch=ch;m.chDev=m.deviceId||''}setCh(mics[mi],ch)}
// registrazione con più canali: hears(dati) dice quali casse si sentono. Sceglie il canale, lo ricorda e mette i suoi dati in o.data
function micSel(o,mi,chs,hears,lev,tab){const mk=mics[mi];if(o&&mk&&tab&&!o.all)C().micSeen={mic:C().mics[mi].label||'',date:new Date().toISOString(),used:0,levels:[tab(o.data)]};if(!o||!o.all||!mk)return{ch:0,pc:false};const cur=micChOf(C().mics[mi]),r=window.RCMicCh.pick(o.all.map(hears),chs,cur??0,lev?o.all.map(lev):null,tab?o.all.map(tab):null);if(mk&&tab)C().micSeen={mic:C().mics[mi].label||'',date:new Date().toISOString(),used:r.pc?null:r.ch,levels:o.all.map(tab)};
 if(!r.pc){const old=mk.ch;keepCh(mi,r.ch);o.data=o.all[r.ch];r.moved=old!==r.ch}return r}
const pcMsg=l=>`Hai scelto «${l||'—'}»: è il suono del PC, non un microfono. Destra e sinistra arrivano su due canali separati, e in una stanza non succede. Scegli il microfono di misura.`;
function closeMics(){for(const m of mics){m.stream.getTracks().forEach(t=>t.stop());try{m.src.disconnect();m.node.disconnect()}catch(e){}}mics=[]}
function micLevel(m){if(m.ans&&m.ans.length>1&&micChOf(C().mics[m.i])==null)return m.ans.map(anLevel).reduce((a,b)=>b.rms>a.rms?b:a);return anLevel(m.an)}   // canale non ancora deciso: il più forte
function anLevel(an){if(an.mac)return an.last;const b=new Float32Array(an.fftSize);an.getFloatTimeDomainData(b);let s=0,p=0;for(const v of b){s+=v*v;p=Math.max(p,Math.abs(v))}return{rms:10*Math.log10(s/b.length+1e-20),peak:20*Math.log10(p+1e-10)}}
function recordAll(){if(macOn()){const j=RCMac.begin();return[{stop:()=>cancel?j.stop().then(()=>({data:new Float32Array(1),first:0,all:null})):j.end()}]}
 return mics.map(m=>{const chunks=[],xs=[];let first=null;m.node.port.onmessage=e=>{if(first==null)first=e.data.f;chunks.push(e.data.d);if(m.ans&&m.ans.length>1)xs.push(e.data.x)};m.node.port.postMessage(true);
 return{stop(){m.node.port.postMessage(false);m.node.port.onmessage=null;const n=chunks.reduce((t,c)=>t+c.length,0),out=new Float32Array(n);let o=0;for(const c of chunks){out.set(c,o);o+=c.length}
  const all=xs.length?m.ans.map((_,j)=>{const a=new Float32Array(n);let q=0;xs.forEach((x,i)=>{const v=x?x[j]:j===0?chunks[i]:null;if(v)a.set(v,q);q+=chunks[i].length});return a}):null;return{data:out,first,all}}}})}

/* ---------- regolazione automatica dei volumi ---------- */
// Prima ascolta tutti i canali, poi sceglie il livello generale (fino a 0 dBFS) e quello di ogni cassa:
// così con un microfono poco sensibile si alza il segnale di prova invece del guadagno del microfono.
// rumore di fondo ascoltato alla fine di «Regola il volume», confrontato con la misura fascia per fascia. È solo un consiglio: il volume lo cambia chi misura
let noiseB=null;
// il numero lo fanno stanza, microfono e volume: nessun filtro lo può alzare, e si dice
function noiseSay(){const RUML='<small class="note keep">Dipende da stanza, microfono e volume delle casse, non dalla correzione: con ogni tipo di filtro resta lo stesso. Sale solo con più silenzio o con le casse più forti.</small>';const c=C(),r=busy?null:CAL.noiseCheck(noiseB,c.volRead);if(!r)return'';
 if(!r.low.length)return`<p class="noisel ok">Rumore di fondo: la misura gli sta sopra di almeno ${r.min} dB in ogni fascia. ${RUML}</p>`;
 const hz=r.low.map(f=>f<1000?Math.floor(f):f/1000+'k').join(', '),su=goalOf(c)<-28&&c.vq!=='spl85'&&Object.keys(c.volRead).every(k=>c.volRead[k]==null||outDb(+k)<=-10);
 return su?`<p class="noisel warn">Rumore di fondo vicino alla misura a ${hz} Hz: mancano circa ${r.miss} dB. Spegni ventole e condizionatori e chiudi le finestre; se non basta, scegli un «Volume delle prove» più forte. ${RUML}</p>`
  :`<p class="noisel warn">Rumore di fondo vicino alla misura a ${hz} Hz: mancano circa ${r.miss} dB. Spegni ventole e condizionatori e chiudi le finestre; se non basta, alza un po' l'amplificatore e regola di nuovo il volume. ${RUML}</p>`;
}
async function autoVolume(){if(busy)return;stopLevel();FT=null;
 if(vqOf(C())[3]!=null&&(!splOn(C())||goalOf(C())>MIC_TOP)){msg=splOn(C())?'Il microfono si saturerebbe a questo volume: abbassa il suo volume in Windows e rifai la taratura con il fonometro.':'Il microfono va prima tarato con il fonometro: premi «Tara con il fonometro», oppure scegli un altro volume delle prove.';render();return}
 if(camOff()){msg=A.camMode()?'Con CamillaDSP il segnale di prova passa dalla correzione: avviala al passo Collega, poi premi di nuovo «Regola il volume».':'Con l\'uscita esclusiva o ASIO il segnale di prova passa dalla correzione: avviala al passo Collega, poi premi di nuovo «Regola il volume».';render();return}autoVol=true;busy=true;cancel=false;noiseB=null;
 try{await openMics();const m=mics[0],c=C(),goal=goalOf(c),read={},RX=m.ans.map(()=>({})),lev=async(n,put)=>{const S=m.ans.map(()=>0);for(let j=0;j<n;j++){m.ans.forEach((a,q)=>{S[q]+=anLevel(a).rms});await sleep(120)}S.forEach((v,q)=>put(q,v/n))},Q=m.ans.map(()=>-150);
  if(m.ans.length>1)await lev(5,(q,v)=>{Q[q]=v});
  for(const k of chans()){if(cancel)break;msg=`Ascolto ${NAMES[k]}…`;paintVol();startLevel(k);await sleep(1400);
   await lev(6,(q,v)=>{RX[q][k]=v})}
  stopLevel();
  if(m.ans.length>1&&!cancel){const ks=Object.keys(RX[0]).map(Number),r=window.RCMicCh.pick(RX.map((x,q)=>ks.filter(k=>x[k]>-75&&x[k]>Q[q]+6)),ks,micChOf(c.mics[0])??0,RX.map(x=>Math.max(...ks.map(k=>x[k]))),RX.map(x=>Object.fromEntries(ks.filter(k=>k!==3).map(k=>[k,x[k]]))));
   if(r.pc){msg=pcMsg(c.mics[0].label);A.ev('warn','Volume: '+msg);return}keepCh(0,r.ch)}
  Object.assign(read,RX[m.ch||0]);
  const ok=Object.keys(read).map(Number).filter(k=>read[k]>-75);
  if(ok.length){const old={},need={};for(const k of ok){old[k]=outDb(k);need[k]=old[k]+(goal-read[k])}   // livello d'uscita che servirebbe a ogni cassa
   c.level=clamp(Math.round(Math.max(...ok.map(k=>need[k]))-6),-52,-6);         // tetto di sicurezza -6 dBFS: oltre, prima si controlla il volume ingresso del microfono
   for(const k of ok){c.chGain[k]=clamp(Math.round((Math.min(-6,need[k])-c.level)*2)/2,-20,12);c.volRead[k]=Math.round((read[k]+outDb(k)-old[k])*10)/10}}
  for(const k of Object.keys(read).map(Number))if(read[k]<=-75)c.volRead[k]=null;
  if(ok.includes(3))delete c.subAuto;   // nuova regolazione automatica del sub: gli altri la seguono
  const SP=splOn(c),low=ok.filter(k=>c.volRead[k]<goal-(SP?1.5:6)),deaf=Object.keys(read).map(Number).filter(k=>read[k]<=-75);
  msg=!ok.length?'Il microfono non ha sentito nessuna cassa: controlla che il microfono scelto sia quello giusto, che la correzione sia avviata e che l\'amplificatore sia acceso e non in muto. I volumi non sono stati cambiati.'
   :deaf.length?`Il microfono non ha sentito ${deaf.map(k=>A.LBL[k]).join(', ')}: controlla cavi e uscite di queste casse. Le altre sono state regolate.`
   :low.length&&SP?`Alza il volume dell'amplificatore e regola di nuovo: non arrivano a ${vqOf(c)[3]} dB ${low.map(k=>`${A.LBL[k]} (${volTxt(c,c.volRead[k])})`).join(', ')}. RoomCurve non spinge il segnale di prova sopra −6 dB.`
   :low.length?`Il microfono legge basso (${low.map(k=>A.LBL[k]).join(', ')}). Prima controlla che il volume di ingresso del microfono in Windows sia a 100: se è basso, l'impianto dovrebbe suonare troppo forte per compensare, e RoomCurve non spinge il segnale di prova sopra −6 dB. Con il microfono a 100, alza semmai un po' il volume dell'amplificatore. La misura riesce bene anche intorno a −45 dB.`
   :SP?`Livelli a posto: ogni cassa da sola arriva a circa ${vqOf(c)[3]} dB veri (segnale di prova a ${c.level} dB).`
   :`Livelli a posto: tutti i canali arrivano al microfono intorno a ${goal} dB (segnale di prova a ${c.level} dB).`;
  // due secondi e mezzo di silenzio, senza alcun suono: il rumore della stanza per fasce
  // (sul Mac con l'ingresso del sistema la registrazione parte solo insieme a un suono: resta il numero unico qui accanto)
  if(ok.length&&!cancel&&!macOn()){const dopo=msg;msg='Ascolto il rumore della stanza: resta in silenzio…';paintVol();await sleep(500);
   try{const rec=recordAll()[0];for(let j=0;j<25&&!cancel;j++)await sleep(100);const o=await rec.stop();if(!cancel)noiseB=CAL.noiseBands(o.all&&o.all[m.ch||0]||o.data,o.fs||A.AC.sampleRate)}
   catch(e){A.ev('warn','Rumore di fondo non letto: '+errMsg(e))}msg=dopo}
 }catch(e){msg=errMsg(e)}
 finally{stopLevel();busy=false;autoVol=false;cancel=false;A.measureEnd();A.save();render()}}

/* ---------- misura di verifica: il rumore di misura passa dalla scheda virtuale e dalla correzione, come un film ---------- */
/* ---------- verifica dei bassi in più punti: il rumore sul canale LFE passa dal DSP (sub, sub in più, casse di supporto, EQ)
   e si misura nel punto scelto; nel grafico dei bassi diventa la linea più scura (bianca nel tema scuro) "misurato" ---------- */
let vbPt=0;
async function verifyBass(){
 if(busy)return;if(!A.E.running){A.toast('Prima avvia l\'audio (pulsante in alto a destra)');return}
 if(!A.D.dsp.on){A.toast('La correzione è spenta: riaccendila per verificarla');return}
 stopLevel();busy=true;cancel=false;const c=C();let TC=null;
 try{
  await openMics();const AC=ctxM(),fs=AC.sampleRate;
  if(AC.mac)TC=AC;else TC=new AudioContext({latencyHint:'playback',sampleRate:fs});const ok=AC.mac||await A.sinkCtx(TC,A.D.eng.inName);
  if(!ok)throw new Error('non trovo la scheda virtuale ('+(A.D.eng.inName||'CABLE Input')+')');
  const n=TC.destination.channelCount;try{TC.destination.channelInterpretation='discrete'}catch(e){}
  const mer=TC.createChannelMerger(n);mer.connect(TC.destination);await TC.resume();
  const rg=righeSig(fs,1),sb=rgBufs(TC,rg)[0];
  await verPure(true);const vb0=verTot();
  const recs=recordAll();await sleep(400);
  const off=AC.currentTime-TC.currentTime,t0=TC.currentTime+0.4,src=TC.createBufferSource(),g=TC.createGain();src.buffer=sb;g.gain.value=Math.pow(10,verG()/20);src.connect(g);g.connect(mer,0,A.wch(TC,3));src.start(t0);
  const st=t0+off,end=st+rg.secs+0.55;
  while(AC.currentTime<end){if(cancel)break;msg=`Verifica dei bassi al punto ${vbPt+1}…`;paintFil();await sleep(150)}
  const outs=await Promise.all(recs.map(r=>r.stop()));if(cancel){msg='Verifica annullata';return}
  const {data,first}=outs[0],cal=c.mics[0].pts,RG=RCRighe.measure(data,Math.round(st*fs)-first,rg);if(!RG.ch)throw rgBad(RG);
  const ir=RG.ch[0].ir,o=CAL.onset(ir,fs),res=CAL.response(ir,fs,Math.max(0,o.onset-Math.round(fs*0.002)));
  M.vbass=M.vbass||{};M.vbass[vbPt]={date:new Date().toISOString(),mag:r3(res.mag.map((x,j)=>x-vb0-(cal?CAL.interpLog(cal,GRID[j]):0)))};
  await saveM();const np=M.positions.length;msg=`Bassi verificati al punto ${vbPt+1}: è la linea più scura nel grafico (bianca nel tema scuro).`+(vbPt+1<np?` Sposta il microfono sul punto ${vbPt+2} e ripeti.`:'');
  vbPt=Math.min(np-1,vbPt+1);A.toast('Verifica dei bassi fatta');
 }catch(e){msg='Errore nella verifica: '+(A.explain(e).t||e.message);A.ev('err',msg)}
 finally{if(TC)TC.close().catch(()=>{});await verPure(false);busy=false;render()}}
// durante la verifica si misura solo la correzione: senza toni, bilanciamento e profilo Notte, e senza All Channels
// (un suono di misura sembra stereo e dopo 2 s si sarebbe sparso sulle altre casse). Alla fine tutto torna com'era.
async function verPure(on){if(!!A.E.verPure===on)return;if(on)A.provaIn(C().level);A.E.verPure=on;A.E.plain=on;A.E.testSig=on;if(on){await A.cambiaProva();await sleep(700)}else{A.provaOut();A.applyVol();await A.applyDSP();A.applyVol()}}
// verifica: quanto entra nel segnale, e quanto esce in tutto (segnale + motore), uguale con e senza correzione
const verG=()=>A.E.testDb-A.provaTop(),verTot=()=>verG()+A.engineVolume().vol;
async function verify(){
 if(busy)return;if(!A.E.running){A.toast('Prima avvia l\'audio (pulsante in alto a destra)');return}
 if(!A.D.dsp.on){A.toast('La correzione è spenta: riaccendila per verificarla');return}
 stopLevel();busy=true;cancel=false;const c=C(),verifiedPreset=A.curPreset(),verifiedDate=verifiedPreset.calib?.date,verifiedKey=verifiedPreset.slotCurve?.key||'saved';let TC=null;
 try{
  await openMics();const AC=ctxM(),fs=AC.sampleRate,chs=chans();
  if(AC.mac)TC=AC;else TC=new AudioContext({latencyHint:'playback',sampleRate:fs});const ok=AC.mac||await A.sinkCtx(TC,A.D.eng.inName);
  if(!ok)throw new Error('non trovo la scheda virtuale ('+(A.D.eng.inName||'CABLE Input')+')');
  const n=TC.destination.channelCount;if(chs.some(k=>A.wch(TC,k)>=n))throw new Error('la scheda virtuale ha solo '+n+' canali: impostala in 5.1 o 7.1');
  try{TC.destination.channelInterpretation='discrete'}catch(e){}
  const mer=TC.createChannelMerger(n);mer.connect(TC.destination);await TC.resume();
  const rg=righeSig(fs,chs.length),rb=rgBufs(TC,rg);
  const cal=c.mics[0].pts;
  // una passata: ogni cassa una volta, risposta al punto del microfono
  // il volume vero di ogni passata comprende il pareggio Prima/Dopo, il pareggio tra banchi e il margine: va tolto tutto, non solo
  // il volume dell'utente (prima «prima» e «dopo» misurati potevano stare a livelli diversi di molti dB)
  await verPure(true);
  const pass=async what=>{const V0=verTot();const recs=recordAll();await sleep(400);
   const off=AC.currentTime-TC.currentTime,t0=TC.currentTime+0.4,g0=Math.pow(10,verG()/20);
   chs.forEach((k,i)=>{const s=TC.createBufferSource(),g=TC.createGain();s.buffer=rb[i];g.gain.value=g0;s.connect(g);g.connect(mer,0,A.wch(TC,k));s.start(t0)});
   const st=t0+off,end=st+rg.secs+0.55;
   while(AC.currentTime<end){if(cancel)break;msg=`Verifica (${what}): tutte le casse suonano insieme…`;paintFil();await sleep(150)}
   const outs=await Promise.all(recs.map(r=>r.stop()));if(cancel)return null;
   const {data,first}=outs[0],ch={};
   const RG=RCRighe.measure(data,Math.round(st*fs)-first,rg);if(!RG.ch)throw rgBad(RG);
   const ons=Object.fromEntries(chs.map((k,i)=>[k,CAL.onset(RG.ch[i].ir,fs).onset]));
   for(const [i,k] of chs.entries()){const ir=RG.ch[i].ir,o=CAL.onset(ir,fs),snr=Math.min(99,rgS(RG.ch[i],k)),da=CAL.inizioCurva(ons,k,fs);
    const res=CAL.response(ir,fs,da);
    // risposta all'impulso (400 ms, stessa scala della curva) per «Esporta per REW (prima e dopo)»
    const ia=Math.max(0,Math.min(o.onset,da)-Math.round(fs*0.02)),gv=Math.pow(10,-V0/20);
    ch[k]={arr:(o.onset+RG.ch[i].off)/fs,mag:r3(res.mag.map((x,j)=>x-V0-(cal?CAL.interpLog(cal,GRID[j]):0))),snr:Math.round(snr),ir:CAL.irEnc(Float32Array.from(ir.slice(ia,ia+Math.round(fs*IR_MS/1000)),v=>v*gv))}}
   return ch};
  // prima senza correzione e poi con la correzione, nello stesso punto e con lo stesso calcolo: il confronto è alla pari
  // (prima il voto misurato «dopo» si confrontava con un «prima» calcolato sulla media dei punti)
  A.D.dsp.on=false;await A.applyDSP();await sleep(700);
  let chB;try{chB=await pass('senza correzione')}finally{A.D.dsp.on=true;await A.applyDSP()}
  if(!chB){msg='Verifica annullata';return}
  await sleep(700);
  const chA=await pass('con la correzione');if(!chA){msg='Verifica annullata';return}
  if(A.curPreset()!==verifiedPreset||verifiedPreset.calib?.date!==verifiedDate||(verifiedPreset.slotCurve?.key||'saved')!==verifiedKey){msg=TR('Verifica annullata');return}
  const v={date:new Date().toISOString(),targetKey:verifiedKey,pt:0,vol:A.D.vol||0,ch:chA,before:chB,mic:c.mics[0].label||'',out:(A.E.st&&A.E.st.output&&A.E.st.output.name)||A.D.eng.outName||''};
  R=R||compute();if(R){const Rm={ch:{}},target=verifiedKey==='saved'?null:GRID.map(f=>CAL.target(null,CAL.targetPts(verifiedKey),f));for(const k of Object.keys(chA)){const r=R.ch[k];if(r&&r.target&&chB[k])Rm.ch[k]={meas:CAL.smooth(chB[k].mag,12),target:target||r.target,pred:CAL.smooth(chA[k].mag,12),range:r.range,trim:r.trim,delay:r.delay}}
   const sm=CAL.summary(Rm);if(sm){v.score=sm.scoreAfter;v.scoreBefore=sm.scoreBefore;const D=A.D,p=A.curPreset();if(p.calib)p.calib.measured={score:v.score,before:v.scoreBefore,date:v.date,targetKey:v.targetKey,...(RCVerifica.finto(v.mic)?{sim:1}:{})};D.history.push({date:v.date,kind:'ver',score:v.score,before:v.scoreBefore,name:p.name});if(D.history.length>60)D.history.splice(0,D.history.length-60);A.save()}}
  try{v.g=await verGiudizio(v,chA,chB)}catch(e){A.ev('err','giudizio della verifica: '+e.message)}
  M.verify=v;await saveM();av.what='ver';av.pt='0';
  const vt=verTimes();
  const weak=chs.filter(k=>chA[k].snr<25||chB[k].snr<25).map(k=>A.LBL[k]);
  msg=(v.score!=null?`Voto misurato al punto 1: senza correzione ${v.scoreBefore}, con la correzione ${v.score}. `:'')+(weak.length?'Verifica fatta, ma segnale debole su '+weak.join(', ')+': controlla volume e microfono.':'Verifica fatta: nel grafico "Tutte le casse" la linea spessa è la risposta misurata con la correzione.')+(vt&&vt.has0?' '+TR(`Misurato con la correzione: le casse arrivano entro ${vt.dA} ms e sono allo stesso livello entro ${vt.dL} dB (senza correzione: ${vt.dA0} ms e ${vt.dL0} dB).`):'');
  A.ev('info','Calibrazione: '+msg);A.toast('Verifica completata');
 }catch(e){msg='Errore nella verifica: '+(A.explain(e).t||e.message);A.ev('err',msg);RCDiario.errore('Verifica con il microfono',e);A.toast(msg)}
 finally{if(TC)TC.close().catch(()=>{});await verPure(false);busy=false;render()}}
// quello che il banco fa davvero a ogni cassa (EQ e FIR, senza toni) contro quello che il microfono ha sentito: il giudizio lo dà verifica.js
async function verGiudizio(v,chA,chB){const p=A.curPreset(),q=p,fs=+(p.firFs||p.calib&&p.calib.fs)||48000,fir=p.useFir&&!A.D.dsp.firOff?await A.loadFir(p.id):null,bm=!!(p.bm&&p.bm.on)&&!p.noSub,p0=M.positions[0],ch={};
 for(const k of Object.keys(chA).map(Number)){if(k>7||!chB[k]||!q.ch[k]||(k===3&&(p.artch||(p.bassSup||[]).length)))continue;
  let f=DSP.peqResponse(DSP.allPeq(q.ch[k]),GRID,fs);if(fir&&fir[k]){const h=DSP.firResponse(fir[k],GRID,fs);f=f.map((x,i)=>x+h[i])}
  const xo=typeof q.ch[k].xo==='number'?q.ch[k].xo:p.bm&&+p.bm.xover||80;   // sotto l'incrocio la cassa passa i bassi al sub: lì non si confronta
  ch[k]={prima:chB[k].mag,dopo:chA[k].mag,filtro:f,lo:k===3?25:bm&&q.ch[k].xo!=='large'?xo*1.6:40,hi:k===3?Math.min(100,bm?xo:120):16000,snr:Math.min(chA[k].snr,chB[k].snr),misura:p0&&p0.ch[k]&&p0.ch[k].mag}}
 v.pid=p.id;v.cal=p.calib&&p.calib.date;return RCVerifica.giudizio({grid:GRID,ch,prima:v.scoreBefore,dopo:v.score})}
// dove tornare se il risultato è peggiore: la versione di prima dello stesso banco, oppure l'altro banco usato per ultimo
function verPrima(){const D=A.D,n=C().slots.findIndex(s=>s&&s.id===D.dsp.cur),i=(D.backups||[]).findIndex(b=>(b.slot||0)===n);if(n>=0&&i>=0)return{i,t:`${TR('Torna alla versione di prima')} · ${esc(A.bankNm(D.backups[i].name))}, ${esc(new Date(D.backups[i].date).toLocaleDateString({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT'))}`};
 const o=A.savedSlots().find(x=>x.p.id===D.dsp.prev&&x.p.id!==D.dsp.cur);return o?{id:o.p.id,t:`${TR('Passa al banco')} ${o.i+1} · ${esc(A.calNm(o.p.name))}`}:null}
let vK=0;
function verPanel(){const V=M&&M.verify,g=V&&V.g;if(!g||V.pid!==A.D.dsp.cur||V.cal!==(A.curPreset().calib||{}).date||!A.slotVerificationMatches(A.curPreset(),V))return'';const ks=Object.keys(g.ch).map(Number),t=verTimes(),st={bene:'ok',peggio:'no',canale:'no',manca:'no',muta:'no',diversa:'no'}[g.esito],pr=st==='no'?verPrima():null,f=(v,d)=>{const x=+v.toFixed(d);return(x>0?'+':'')+(x||0).toFixed(d).replace('.',window.RC_LANG==='en'?'.':',')};if(!ks.includes(vK))vK=ks[0];
 const fin=RCVerifica.finto(V.mic),snr=Math.min(...ks.map(k=>Math.min(V.ch[k].snr,(V.before[k]||V.ch[k]).snr))),hz=x=>x>=1000?f(x/1000,1).replace('+','')+' kHz':Math.round(x)+' Hz';
 return`<div class="panel verp ${fin&&st==='ok'?'no':st}" id="verPan" data-no-i18n><h3>${TR('Verifica con il microfono')} <small>${esc(new Date(V.date).toLocaleString({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT'))}</small></h3>${fin?`<p class="bad verfin"><b>${TR('Prova simulata')}</b> · ${TR('il suono arriva da un cavo virtuale, non da un microfono: questi numeri non dicono come suona la stanza.')}</p>`:''}<div class="verg"><div>
  <p class="verf"><i class="pst${st==='ok'&&!fin?' ok':''}"></i><b>${fin&&st==='ok'?TR('Il percorso funziona: la correzione passa dal programma alla scheda. Per sapere come suona la stanza serve un microfono vero.'):esc(RCVerifica.frase(g,A.LBL))}</b></p>${g.voto&&!fin?`<p class="gsay keep">${TR(`Voto misurato al punto 1: ${g.voto[0]} senza correzione, ${g.voto[1]} con la correzione.`)}</p>`:''}
  <table class="tst vert"><thead><tr><th rowspan="2">${TR('Cassa')}</th><th rowspan="2">${TR('Correzione arrivata')}</th><th colspan="2" class="vgr">${TR('Dove corregge di più')}</th><th rowspan="2">${TR('Scarto medio')}</th><th colspan="2" class="vgr">${fin?TR('Simulati con la correzione'):TR('Misurati con la correzione')}</th></tr><tr><th>${TR('Calcolata')}</th><th>${fin?TR('Simulata'):TR('Misurata')}</th><th>${TR('Livello')}</th><th>${TR('Arrivo')}</th></tr></thead><tbody>${ks.map(k=>{const x=g.ch[k],r=t&&t.rows.find(q=>q.k===k),z=x.f&&x.forza>=.5&&x.st!=='muta';return`<tr><td><i class="pst${x.st==='ok'||x.st==='piccola'?' ok':''}"></i>${A.LBL[k]}</td><td>${esc(RCVerifica.parola(x))}${x.st==='altra'?' ('+A.LBL[x.da]+')':''}</td><td>${z?f(x.cal,1)+' dB · '+hz(x.f):'—'}</td><td>${z?f(x.mis,1)+' dB':'—'}</td><td>${f(x.scarto,1).replace('+','')} dB</td><td>${r?f(r.l,1)+' dB':'—'}</td><td>${r?f(r.a,2)+' ms':'—'}</td></tr>`}).join('')}</tbody></table>
  ${fin?'':`<p class="gsay keep verd">${TR('«Calcolata» viene dai filtri del banco. Tutto il resto è misurato: due registrazioni al punto 1, senza e con la correzione.')}</p>`}
  <p class="gsay keep verd">${[V.mic?TR('Microfono')+': '+esc(V.mic):'',V.out?TR('Uscita')+': '+esc(V.out):'',Number.isFinite(snr)?TR('Suono sopra il rumore')+': '+Math.round(snr)+' dB':''].filter(Boolean).join(' · ')}</p>
  <div class="row"><button data-c="verify"${busy?' disabled':''}>${TR('Rifai la verifica')}</button>${pr?`<button data-c="verback">${pr.t}</button>`:''}${g.esito==='canale'||g.esito==='muta'?`<button data-c="verprova">${TR('Prova le casse una alla volta')}</button>`:''}</div></div>
  <div><div class="crch">${ks.map(k=>`<button class="sm${k===vK?' act':''}" data-c="verk" data-k="${k}">${A.LBL[k]}</button>`).join('')}</div><div class="vertela"><canvas id="verGraph" aria-label="${TR('Prima e dopo, misurati dal microfono')}"></canvas></div></div></div></div>`}
// scheda Verifica prima di averla fatta: che cosa serve e il pulsante
function verVuoto(){const cal=!!(A.curPreset()&&A.curPreset().calib);return`<div class="panel verp vuo"><h3>Verifica con il microfono <small>non ancora fatta</small></h3><p class="keep">Finora il voto e i grafici sono calcolati. Con la verifica il microfono sente davvero le casse, al punto 1, senza e con la correzione, e qui trovi le due misure una accanto all'altra.</p><p class="gsay keep">${cal?'Metti il microfono al punto 1, dove hai fatto la prima misura, e fai silenzio per qualche secondo.':'Prima salva la calibrazione in un banco.'}</p><div class="row"><button class="pri" data-c="verify"${busy||!cal?' disabled':''}>Verifica con il microfono</button></div></div>`}
function drawVer(){const cv=$('#verGraph'),V=M&&M.verify;if(!cv||!cv.clientWidth||!V||!V.ch[vK]||!V.before||!V.before[vK])return;const b=CAL.smooth(V.before[vK].mag,6),a=CAL.smooth(V.ch[vK].mag,6),lo=vK===3?40:500,hi=vK===3?80:2000,m=CAL.bandMean(b,lo,hi),n=CAL.bandMean(a,lo,hi);
 window.__graph(cv,[{name:RCVerifica.finto(V.mic)?TR('Prima, simulato'):TR('Prima, misurato'),data:b.map(x=>x-m),color:GC.prima,width:1.6,dash:GR.TR},{name:RCVerifica.finto(V.mic)?TR('Dopo, simulato'):TR('Dopo, misurato'),data:a.map(x=>x-n),color:GC.dopo,width:2.3}],{ymin:-24,ymax:15,legend:true})}
// ritardo tra sinistra e destra dalla fase del suono diretto: solo per le misure fatte da questa versione in poi (M.lp). Quelle di prima e le
// calibrazioni salvate usano gli arrivi, come sempre. null = non si usa; ok:false = c'era un dubbio e restano gli arrivi
let lrC=null;
function lrFix(){if(!M||!M.lp||timeBad())return null;const key=[M.date,M.arr,M.positions.map(p=>p&&p.date)].join('|');if(lrC&&lrC.M===M&&lrC.key===key)return lrC.v;
 let v=null;try{v=CAL.lrPhase(M.positions,(ARR[arrBase(M.arr||C().arr)]||{}).pts,M.fs||48000)}catch(e){v=null}lrC={M,key,v};return v}
// arrivi e livelli MISURATI dalla verifica (casse principali, senza sub): quanto sono lontani tra loro, prima e dopo
function verTimes(){const V=M&&M.verify;if(!V||!V.before)return null;const c=C(),ks=Object.keys(V.ch).map(Number).filter(k=>k!==3&&k<8&&V.before[k]);if(ks.length<2||!ks.every(k=>V.ch[k].arr!=null))return null;const has0=ks.every(k=>V.before[k].arr!=null);   // passata «senza correzione» con un salto di tempo: resta quella con la correzione
 const lv=(m,k)=>{const p=(c.groups[c.same?'fr':cgOf(k)]||c.groups.fr).pts,s=CAL.smooth(m,3);return CAL.bandMean(s.map((v,i)=>v-CAL.target(null,p,GRID[i])),500,2000)},sp=a=>Math.max(...a)-Math.min(...a),n=(x,d)=>x.toFixed(d).replace('.',',');
 const A1=ks.map(k=>V.ch[k].arr*1000),A0=ks.map(k=>has0?V.before[k].arr*1000:NaN),lp=lrFix(),fx=A=>{const a=ks.indexOf(0),b=ks.indexOf(1);if(lp&&lp.ok&&!c.lrSame&&a>=0&&b>=0){A[a]+=lp.d/2;A[b]-=lp.d/2}},L1=(fx(A1),fx(A0),ks.map(k=>lv(V.ch[k].mag,k))),L0=ks.map(k=>lv(V.before[k].mag,k)),b=ks.indexOf(0)>=0?ks.indexOf(0):0,mL=L1.reduce((x,y)=>x+y,0)/L1.length;
 return{has0,dA:n(sp(A1),2),dA0:n(sp(A0),2),dL:n(sp(L1),1),dL0:n(sp(L0),1),rows:ks.map((k,i)=>({k,a:A1[i]-A1[b],a0:has0?A0[i]-A0[b]:null,l:L1[i]-mL}))}}

// dati di un canale in un punto: risposta (dal riferimento di tempo comune t0), arrivo e risposta all'impulso
function chData({ir,o,snr,off},kGain,t0,cal,fs){const res=CAL.response(ir,fs,t0),gk=outDb(kGain);
 const mag=res.mag.map((v,i)=>v-gk-(cal?CAL.interpLog(cal,GRID[i]):0)),sc=Math.pow(10,-gk/20)*1e3;
 const a=Math.max(0,o.onset-Math.round(fs*0.02)),seg=ir.slice(a,a+Math.round(fs*IR_MS/1000)).map(v=>v*Math.pow(10,-gk/20));
 // tempo di riverbero per ottava sulla risposta intera (non solo i 400 ms salvati): serve alla curva calcolata per la stanza. Con il rumore rosa la risposta dura 683 ms:
 // basta fino a 1 s di riverbero, mentre dai soli 400 ms salvati oltre 0,7 s non si leggeva più niente
 let rt;if(kGain<3&&ir.length>fs*0.6)try{rt=CAL.rtPack(CAL.rt60(ir.subarray(Math.max(0,o.onset-Math.round(fs*0.001)),Math.min(ir.length,o.onset+Math.round(fs*1.2))),fs))}catch(e){rt=undefined}
 return{mag:r3(mag),re:r3(res.re.map(v=>v*sc)),im:r3(res.im.map(v=>v*sc)),arr:(o.onset+off)/fs,snr:Math.round(snr),ir:CAL.irEnc(Float32Array.from(seg)),rt,lz:latSnap(),fp:zfp()}}
/* ---------- 3.14 distanze reali con lo «zero» (idea di Mauro Ottonello) ----------
   Il tempo d'arrivo di ogni misura = ritardo del sistema (browser, scheda virtuale, motore, scheda, microfono) + viaggio del suono.
   Con il microfono appoggiato a una cassa il viaggio è quasi zero: quel tempo è il ritardo del sistema. Dopo, a ogni misura:
   distanza = (tempo d'arrivo − zero − variazione del ritardo misurata dal motore e dal browser) × 343 m/s.
   Solo informativo (Esperto): non cambia livelli, ritardi o filtri. Vale finché non cambiano schede, collegamento o microfono. */
// impronta di scheda, collegamento e microfono: decide se zero e null test valgono ancora. Senza frequenza di campionamento
// (era 0 quando l'audio della pagina non era ancora aperto: zero e null test sembravano da rifare a ogni cambio di punto)
const directDriver=()=>window.RCAutoStart?.direct?.(A.D.eng,A.D.dsp.layout)?A.D.eng.asio:'';
function zfp(){const D=A.D,c=C(),m=(c.mics||[])[0]||{},cam=A.camMode&&A.camMode();
 return['v2',cam?(D.cam&&D.cam.playback)||D.eng.outName||'':directDriver()||D.eng.out||D.eng.outName||'',cam?(D.cam&&D.cam.capture)||D.eng.inName||'':D.eng.in||D.eng.inName||'',D.eng.mode||'',cam?'cam':'',m.deviceId||m.label||''].join('|')}
// stesse condizioni? le impronte salvate prima della 3.16.11 (nomi delle schede + frequenza) si confrontano senza la frequenza
function fpSame(a,b){if(!a||!b)return false;if(a===b)return true;const P=x=>{const v=String(x).split('|');return v[0]==='v2'?{v2:true,f:v.slice(1)}:{v2:false,f:v}};const x=P(a),y=P(b);
 if(x.v2&&y.v2)return false;if(!x.v2&&!y.v2)return x.f.slice(0,5).join('|')===y.f.slice(0,5).join('|');return x.f[2]===y.f[2]&&x.f[3]===y.f[3]&&x.f[4]===y.f[4]}
const fpNow=fp=>fpSame(fp,zfp());
function latSnap(){const AC=A.AC,br=AC?((AC.baseLatency||0)+(AC.outputLatency||0))*1000:0,eng=A.viaVirt&&A.viaVirt()&&window.RCLatNow?window.RCLatNow():0;return Math.round((br+(eng||0))*100)/100}
function zDist(e){const z=C().zero;if(!z||!e||e.arr==null||e.lz==null||!fpSame(e.fp,z.fp))return null;const d=(e.arr-z.arr-(e.lz-z.lz)/1000)*343;return d>0.15&&d<25?Math.round(d*100)/100:null}
let zBusy=false,zMsg='';
/* ---------- null test a 1 kHz sulla coppia anteriore (L/R) ----------
 tono su L e R insieme → livello memorizzato; poi R in polarità invertita e ricerca del ritardo di R che dà il minimo,
 in un intervallo ridotto (±0,5 ms = mezzo periodo a 1 kHz) attorno alla differenza d'arrivo misurata. Il ritardo trovato
 fissa R − L nei ritardi finali (fuoco centrale). La polarità finale resta normale. */
let nBusy=false,nMsg='';
const NT_F=1000,NT_RANGE=0.5,NT_TOL=0.12;
function goertzel(x,fs,f){const w=2*Math.PI*f/fs,cw=2*Math.cos(w);let s1=0,s2=0;for(let i=0;i<x.length;i++){const s0=x[i]+cw*s1-s2;s2=s1;s1=s0}return Math.sqrt(Math.max(0,s1*s1+s2*s2-cw*s1*s2))/(x.length/2)}
function ntCenter(){const c=C();if(M&&M.positions[0]){const p=M.positions[0].ch;if(p[0]&&p[1]&&p[0].arr!=null&&p[1].arr!=null)return(p[0].arr-p[1].arr)*1000}return 0}
async function nullTest(){const c=C();if(busy||nBusy||camOff())return;nBusy=busy=true;cancel=false;stopLevel();provaDi();nMsg='Null test: tono a 1 kHz su L e R…';render();
 let osc,gL,gR,dL,dR;
 try{const ms=await openMics(),AC=A.AC,fs=AC.sampleRate,an=ms[0].an,buf=new Float32Array(an.fftSize);
  const lvl=async()=>{await sleep(220);an.getFloatTimeDomainData(buf);return 20*Math.log10(goertzel(buf,fs,NT_F)+1e-12)};
  const D0=0.01,t0=ntCenter();osc=AC.createOscillator();osc.frequency.value=NT_F;gL=AC.createGain();gR=AC.createGain();dL=AC.createDelay(0.1);dR=AC.createDelay(0.1);
  const g=Math.min(outGain(0),outGain(1))*Math.pow(10,-6/20);gL.gain.value=g;gR.gain.value=g;dL.delayTime.value=D0;dR.delayTime.value=D0+t0/1000;
  osc.connect(dL);dL.connect(gL);gL.connect(measOut(),0,A.wch(AC,0));osc.connect(dR);dR.connect(gR);gR.connect(measOut(),0,A.wch(AC,1));osc.start();
  await sleep(300);const ref=await lvl();if(ref<-90)throw new Error('il microfono non sente il tono a 1 kHz: controlla volume e microfono');
  gR.gain.value=-g;   // inversione di fase su R
  const at=async t=>{dR.delayTime.setValueAtTime(D0+t/1000,AC.currentTime);return lvl()};
  let best={t:t0,v:Infinity};
  for(let t=t0-NT_RANGE;t<=t0+NT_RANGE+1e-9;t+=0.05){if(cancel)throw new Error('annullato');const v=await at(t);if(v<best.v)best={t,v}}
  const c0=best.t;for(let t=c0-0.05;t<=c0+0.05+1e-9;t+=0.005){if(cancel)throw new Error('annullato');const v=await at(t);if(v<best.v)best={t,v}}
  const depth=ref-best.v;if(c.seqSkip)delete c.seqSkip.null;c.nullT={ms:Math.round(best.t*1000)/1000,depth:Math.round(depth*10)/10,fp:zfp(),date:new Date().toISOString()};R=null;A.save();
  nMsg=depth<10?`Null trovato con R ${fmtMs(best.t)}, ma poco profondo (${Math.round(depth)} dB): microfono non centrato o stanza molto riflettente. Puoi ricentrare e rifarlo.`:`Null trovato: ${Math.round(depth)} dB più basso con R ${fmtMs(best.t)}. Il fuoco centrale usa questo ritardo.`;
 }catch(e){nMsg=/annullato/.test(e.message)?'Annullato':errMsg(e)}finally{try{osc&&osc.stop();[osc,dL,dR,gL,gR].forEach(n=>n&&n.disconnect())}catch(e){}nBusy=false;busy=false;A.measureEnd();render()}}
function fmtMs(t){return(t>=0?'in ritardo di ':'in anticipo di ')+Math.abs(t).toFixed(3).replace('.',',')+' ms'}
// controlli automatici dalle misure: centrale, surround e posteriori rispetto alle frontali, e subwoofer. Una riga per cassa, in parole semplici:
// [cassa, com'è, cosa fare, stato]. Un solo «Salta» per tutto il controllo (phSkip B e C insieme; i vecchi «Salta» di una cassa sola restano validi)
function ctlRows(){const c=C(),ks=chans(),ph=c.phSkip||{},fr=R&&R.front||[],ms=v=>Math.abs(v).toFixed(Math.abs(v)<1?2:1).replace('.',',')+' ms',lrOpp=!!R&&(R.pol||[]).some(q=>q.k===0&&q.k2===1),L=[],nm=k=>NAMES[k].replace(/ \(.*\)/,''),gir=R&&R.girate||[],lrSure=!!R&&(R.pol||[]).some(q=>q.k===0&&q.k2===1&&q.sure),
  DUBBIA='dalle misure non si capisce se è collegata al contrario.',POCHI=!!M&&(M.positions||[]).filter(Boolean).length<3,DOPO=POCHI?'Servono almeno 3 punti per dirlo.':'Controlla una volta i fili + e −.',
  giraB=(k,t)=>` <button class="sm" data-c="polfix" data-k="${k}">${t}</button>`,rimettiS='Se sistemi i fili + e −, premi «Rimetti com\'era» e rimisura il punto 1.',rimettiD=POCHI?'Servono almeno 3 punti per dirlo.':'Con il controllo nuovo non è sicuro che fosse collegata al contrario. Controlla i fili + e −: se sono giusti, premi «Rimetti com\'era», salva e riascolta.',dub=k=>(R.dubbie||[]).includes(k),rimetti=k=>dub(k)?rimettiD:rimettiS;
 if(ks.includes(0)&&ks.includes(1)&&R){const q=(R.coppie||[]).find(x=>x.tipo==='lr'),g=gir.find(k=>k<2);
  if(g!=null)L.push(['Sinistra e destra',`<span>${dub(g)?'RoomCurve ne gira una':'una era collegata al contrario'}</span>: <b data-no-i18n>${A.LBL[g]}</b> ${dub(g)?'':'<span>la gira RoomCurve.</span>'}`,`<span>${rimetti(g)}</span>`+giraB(g,'Rimetti com\'era'),dub(g)?'att':'ok']);
  else if(lrOpp&&!lrSure)L.push(['Sinistra e destra',DUBBIA,DOPO,'att']);
  else if(lrOpp)L.push(['Sinistra e destra','una sembra collegata al contrario dell\'altra.','<span>Meglio sistemare i fili: spegni l\'amplificatore e controlla + e −, poi rimisura il punto 1. Se non puoi, la gira RoomCurve.</span>'+giraB(1,'Girala con RoomCurve'),'bad']);
  else if(q)L.push(['Sinistra e destra',q.st==='ok'?'arrivano insieme e allo stesso volume.':'non sono ancora uguali: guarda i numeri qui sotto.',q.st==='ok'?'Non devi fare niente.':'Rimisura il punto 1 con il microfono proprio al centro.',q.st==='ok'?'ok':'att'])}
 for(const k of ks.filter(k=>k===2||(k>=4&&k<8))){const q=fr.find(x=>x.k===k);
  L.push([nm(k),...(ph.B||ph[k]?['controllo saltato.','','no']:!R?['si controlla da solo dopo le misure.','','att']
   :lrOpp&&!lrSure&&!gir.includes(k)?[DUBBIA,DOPO,'att']
   :lrOpp&&!gir.includes(k)?['non posso confrontarla: le due frontali sembrano collegate una al contrario dell\'altra.','Controlla prima i fili + e − delle due frontali, poi rimisura il punto 1.','bad']
   :!q||!q.n?['non sono riuscito a controllarla: la misura non è abbastanza chiara.','Se vuoi il controllo, rimisura il punto 1 in silenzio.','att']
   :gir.includes(k)?[dub(k)?'RoomCurve la sta girando.':'era collegata al contrario: la gira RoomCurve.',`<span>${rimetti(k)}</span>`+giraB(k,'Rimetti com\'era'),dub(k)?'att':'ok']
   :q.inv&&!q.sure?[DUBBIA,DOPO,'att']
   :q.inv?['i fili sembrano girati rispetto alle frontali.','<span>Meglio sistemare i fili: spegni l\'amplificatore e controlla + e −, poi rimisura il punto 1. Se non puoi, la gira RoomCurve.</span>'+giraB(k,'Girala con RoomCurve'),'bad']
   :k===2&&q.apply?[`l'ho messo a tempo con le frontali (${ms(q.delta)}).`,'Non devi fare niente.','ok']
   :k!==2&&q.far?[`il suono arriva ${ms(q.delta)} ${q.delta>0?'prima':'dopo'} di quanto mi aspettavo.`,'Controlla che l\'amplificatore non aggiunga un ritardo a questa cassa. Se è a posto, lascia così.','bad']
   :['va d\'accordo con le frontali.','Non devi fare niente.','ok'])])}
 if(ks.includes(3)){const n=1+extraSubs().length,x=R&&R.ch&&R.ch[3],d=x&&+x.delay||0;
  L.push([n>1?`Subwoofer (${n})`:'Subwoofer',...(ph.C?['controllo saltato: resta com\'è.','','no']:!R?['si controlla da solo dopo le misure.','','att']:!x?['non è stato misurato.','','att']
   :[x.inv?'l\'ho messo a tempo con le casse e ho girato la fase, così i bassi si sommano.':d>0?`l'ho messo a tempo con le casse (aspetta ${ms(d)}).`:'è già a tempo con le casse.','Non devi fare niente.','ok'])])}
 return L}
// ogni coppia di casse, prima e dopo il calcolo. Solo numeri da leggere (CAL.coppie)
function coppieHtml(){const L=R&&R.coppie||[];if(!L.length)return'';const n=(v,d,u)=>v==null?'—':(Math.abs(v)<.5*10**-d?'':v>0?'+':'−')+Math.abs(v).toFixed(d).replace('.',window.RC_LANG==='en'?'.':',')+' '+u,lb=k=>A.LBL[k],
  say=q=>q.inv&&q.tipo!=='sub'?'al contrario':{ok:'a posto',att:q.chiaro===false?'misura poco chiara':'da guardare',bad:'sbagliata'}[q.st],st=q=>`<td class="cps ${q.st}"><b>${{ok:'✓',att:'·',bad:'✕'}[q.st]} ${say(q)}</b></td>`,
  C1=L.filter(q=>q.tipo!=='sub'),C2=L.filter(q=>q.tipo==='sub'),nomi=q=>q.tipo==='lr'?`${lb(0)} – ${lb(1)}`:`${lb(q.a)} – ${lb(0)}+${lb(1)}`,as=R.art&&R.art.subs&&R.art.subs.length&&R.art.before&&R.art.after&&R.art.after.sdSeats!=null?R.art:null;
 return`<div class="cpt">${C1.length?`<table class="wztab"><thead><tr><th>Casse</th><th>Prima</th><th>Dopo (calcolato)</th><th></th></tr></thead><tbody>${C1.map(q=>`<tr><td data-no-i18n><b>${nomi(q)}</b></td><td class="tc" data-no-i18n>${n(q.ms0,2,'ms')} · ${n(q.db0,1,'dB')}</td><td class="tc" data-no-i18n>${n(q.ms1,2,'ms')} · ${n(q.db1,1,'dB')}</td>${st(q)}</tr>`).join('')}</tbody></table><p class="note keep">Quanto una arriva dopo l'altra e quanto suona più forte: vicino a zero è meglio.</p>`:''}
 ${C2.length?`<table class="wztab"><thead><tr><th>Sub con</th><th>Incrocio</th><th>Prima</th><th>Dopo (calcolato)</th><th></th></tr></thead><tbody>${C2.map(q=>`<tr><td data-no-i18n><b>${lb(q.b)}</b></td><td class="tc" data-no-i18n>${q.hz} Hz</td><td class="tc" data-no-i18n>${n(q.s0,1,'dB')}</td><td class="tc" data-no-i18n>${n(q.s1,1,'dB')}</td>${st(q)}</tr>`).join('')}</tbody></table><p class="note keep">Quanto si perde dove cassa e sub suonano insieme: 0 dB è il massimo, fino a −3,5 dB è normale in una stanza.</p>${C2.some(q=>q.st!=='ok')?'<p class="note keep">Il sub ha un ritardo solo e lo si sceglie sulle casse davanti: per una cassa che resta indietro prova un incrocio diverso, o sposta il sub.</p>':''}`:''}
 ${as?`<p class="note keep"><b>${T0('Sub tra loro')}</b> (${as.subs.length+1}): <span>differenza dei bassi tra un posto e l'altro</span> <b data-no-i18n>${n(as.before.sdSeats,1,'dB').replace('+','')} → ${n(as.after.sdSeats,1,'dB').replace('+','')}</b></p>`:''}</div>`}
const T0=x=>TR(x);
// misure fatte prima della 3.24.0 con più sub: il calcolo resta quello di allora finché non lo si chiede (il banco salvato non cambia finché non si salva)
const subNuovo=()=>R&&M&&!(M.sb>=2)&&C().bm.on&&R.art&&((R.art.subs||[]).length||(R.art.sup||[]).length)?`<div class="spkbox wait subn"><b class="spkt">I bassi si possono sommare meglio</b><p>Queste misure sono di prima della 3.26.0. Il calcolo nuovo controlla come si sommano davvero casse e subwoofer, anche vicino all'incrocio. Non serve rimisurare, e il banco salvato non cambia finché non premi Salva.</p><div class="row"><button class="big" data-c="subnuovo">Ricalcola i bassi</button></div></div>`:'';
// una cassa collegata male non deve restare nascosta sotto «Vedi i dettagli»
const ctlMale=()=>R&&ctlRows().some(x=>x[3]==='bad')?zeroBox():'';
function layerBC(){const ph=C().phSkip||{},L=ctlRows();if(!L.length)return'';const sk=Object.keys(ph).some(k=>ph[k]);
 return`<ul class="ctl">${L.map(([n,t,f,k])=>`<li class="${k}"><i aria-hidden="true">${{ok:'✓',bad:'!',no:'–',att:'·'}[k]}</i><span><b>${n}</b>: <span>${t}</span>${f?` <small>${f}</small>`:''}</span></li>`).join('')}</ul>
  <div class="row"><button class="sm" data-c="phskip">${sk?'Riprendi i controlli':'Salta'}</button><small>${sk?'Le casse saltate restano come sono.':'Salta tutto il controllo: centrale, surround e subwoofer restano come sono.'}</small></div>${R?`<details class="cpd"${C().cpOpen?' open':''}><summary data-c="cpopen">I numeri, coppia per coppia</summary>${coppieHtml()}</details>`:''}`}
// 3.16.16: zero, centratura e null test tolti (Mauro: in near field sbagliavano livelli e ritardi). Restano i controlli
// automatici dalle misure dei punti (centrale, surround, posteriori e sub), con il loro «Salta».
function zeroBox(){const bc=layerBC();if(!bc)return'';const n=ctlRows().filter(x=>x[3]==='bad').length;return`<details class="zbox seq seqdone" id="ctlBox"${n?' open':''}><summary>Controlli automatici dalle misure: centrale, surround e sub${n?` <b class="bad">${n===1?'1 cosa da guardare':n+' cose da guardare'}</b>`:''}</summary>${bc}</details>`}
/* ---------- misura di un punto (con più microfoni: più punti insieme) ---------- */
// sotto questo rapporto segnale/rumore il microfono non sente la cassa: la misura non si salva (stessa soglia di «non si sente» nel controllo dei collegamenti)
const MIN_SNR=12,MIN_RISE=6;   // e il livello deve salire almeno di 6 dB sopra il silenzio mentre suona la cassa
const camOff=()=>{if(A.viaVirt()&&!A.E.running){A.toast(A.camMode()?'Con CamillaDSP le misure passano dalla scheda virtuale: prima avvia l\'audio (passo Collega)':'Con l\'uscita esclusiva o ASIO le misure passano dalla scheda virtuale: prima avvia l\'audio (passo Collega)');return true}return false};
// arrivo spostato di dt secondi (dt>0 = prima): la stessa correzione va anche sulla fase della risposta salvata,
// se no il sub (allineato con la fase) resta sfasato. Un ritardo d moltiplica la risposta per e^(-jωd): si toglie con e^(+jω·dt).
function shiftResp(e,dt){if(!e||!dt||!e.re||!e.im)return e;for(let i=0;i<e.re.length&&i<GRID.length;i++){const w=2*Math.PI*GRID[i]*dt,c=Math.cos(w),sn=Math.sin(w),a=e.re[i],b=e.im[i];e.re[i]=Math.round((a*c-b*sn)*1000)/1000;e.im[i]=Math.round((a*sn+b*c)*1000)/1000}return e}
const TR=x=>(window.RC_tr||(y=>y))(x);   // messaggi con numeri: tradotti subito, pezzo per pezzo
const TREF_MIN=0.00004;
const REP_TOL=0.0001,REP_TOL_SUB=0.0005;   // limiti con cui si rileggono le misure fatte fino alla 3.20.0 (tre passate al punto 1)
/* ---------- controllo dei tempi, solo da leggere: i numeri salvati con il punto (in millisecondi).
   Vanno nel pacchetto di aiuto e nella riga di dettaglio in Esperto: nessun calcolo delle misure li usa. ---------- */
const ms3=x=>x==null?null:Math.round(x*1e6)/1000;
function timeRep(rp){const v={},arr={};for(const k of Object.keys(rp.v)){v[k]=rp.v[k].map(ms3);arr[k]=ms3(rp.arr[k])}return{v,arr,off:rp.off.map(ms3)}}
function timeDet(tr,starts,chs,tRef,mic,fs){const cor={};if(tr)chs.forEach((k,i)=>{cor[k]=tr.ok?ms3(tr.fix(starts[i])):0});
 const o=A.D.eng.outName||'',st=A.E.running&&A.E.st&&A.E.st.output&&A.E.st.output.name;
 return{s:Math.round((tRef-starts[0])*10)/10,fixed:!!(tr&&tr.ok&&tr.rate),cor,mic:String(mic&&mic.label||''),out:String(st||o),mode:A.viaVirt()?(A.camMode()?'CamillaDSP':A.D.eng.mode||''):'',fs}}
// una misura del punto 1 o di un altro punto -> righe da leggere. tol: 0,1 ms le casse, 0,5 ms il sub (limiti usati fino alla 3.20.0)
function timeRows(q){const n=(x,d=3)=>x==null?'—':(+x).toFixed(d).replace('.',window.RC_LANG==='en'?'.':','),L=[],rep=q.rep,t=q.tref,d=q.tdet;
 if(rep&&rep.v)for(const k of Object.keys(rep.v).sort((a,b)=>a-b)){const v=rep.v[k].filter(x=>x!=null),sp=Math.max(...v)-Math.min(...v),tol=(+k===3?REP_TOL_SUB:REP_TOL)*1000;L.push({k:+k,v:rep.v[k].map(x=>n(x)),sp:n(sp),keep:n(rep.arr[k]),ok:sp<=tol+0.0005,tol:n(tol,1)})}
 const drift=!t?TR('non controllato'):!t.ok?TR(`salto di ${n(Math.abs(t.ms),2)} ms: ritardi non sicuri, rimisurare il punto`):d&&d.fixed||!d&&Math.abs(t.ms)>=TREF_MIN*1000?TR(`scivolamento di ${n(t.ms,2)} ms (${t.ppm} ppm): corretto`):TR(`${n(t.ms,2)} ms: niente da correggere`);
 return{L,drift,bad:!!(t&&!t.ok),old:!!(rep&&!rep.v)}}
function timeText(M){if(!M||!M.positions||!M.positions.some(p=>p&&(p.rep||p.tref)))return[TR('Nessuna misura con il controllo dei tempi.')];const o=[],nm=k=>TR(NAMES[k]||A.LBL[k]||'');
 const one=(q,t)=>{const r=timeRows(q),d=q.tdet;o.push(t+(q.date?' · '+q.date.slice(0,16).replace('T',' ')+' UTC':''));if(d)o.push(`   ${TR('Microfono')}: ${d.mic||'—'} · ${TR('Uscita')}: ${d.out||'—'}${d.mode?' ('+d.mode+')':''} · ${d.fs} Hz`);
  for(const x of r.L)o.push(`   ${nm(x.k)}: ${TR('arrivi')} ${x.v.join(' / ')} ms · ${TR('scarto')} ${x.sp} ms (${TR('limite')} ${x.tol}) · ${TR('tenuto')} ${x.keep} ms · ${TR(x.ok?'coerente':'da rimisurare')}`);
  if(r.old)o.push('   '+TR('I tre arrivi non sono salvati in questa misura: rimisura il punto 1.'));o.push(`   ${TR('Microfono e scheda')}: ${r.drift}${d&&d.s?` (${String(d.s).replace('.',window.RC_LANG==='en'?'.':',')} s)`:''}`)};
 M.positions.forEach((q,i)=>{if(q&&(q.rep||q.tref))one(q,`${TR('Punto')} ${i+1}`)});
 const p0=M.positions[0],lg=(M.tlog||[]).filter(q=>!p0||q.date!==p0.date).reverse();if(lg.length){o.push('',TR('Misure precedenti del punto 1, dalla più recente'));lg.forEach(q=>one(q,`${TR('Punto')} 1`))}return o}
window.RCTimeText=timeText;
/* righe per il file d'aiuto: per ogni punto e cassa il livello medio in 6 fasce, l'arrivo e il segnale/rumore, poi cosa portava ogni ingresso del microfono.
   Si vede subito se a una cassa mancano i bassi e se dipende dal canale letto (chieste dal caso del canale destro di Mauro Ottonello) */
window.RCBandText=m=>{if(!m||!m.positions)return[];const B=[[30,80],[80,250],[250,700],[700,1500],[1500,5000],[5000,15000]],L=['punto · cassa · '+B.map(b=>b.join('-')+' Hz').join(' · ')+' · arrivo ms · S/N dB'];
 m.positions.forEach((p,i)=>{if(p)for(const [k,x] of Object.entries(p.ch))L.push([i+1,NAMES[k]||k,...B.map(b=>CAL.bandMean(x.mag,b[0],b[1]).toFixed(1)),(x.arr*1000).toFixed(2),x.snr].join(' · '))});
 const s=C().micSeen;if(s)L.push(`microfono «${s.mic}», ${s.levels.length} canali, usato ${s.used==null?'nessuno (suono del PC)':s.used+1}: `+s.levels.map((v,j)=>`canale ${j+1} `+Object.entries(v).map(([k,d])=>`${A.LBL[k]} ${d}`).join(', ')).join(' | '));return L};
// riga in Esperto, nel passo Misura: chiusa, si apre con un clic
let tdOpen=false;
function timeBox(i){const q=M&&M.positions[i];if(!q||!(q.rep||q.tref))return'';const r=timeRows(q),bad=r.bad||r.L.some(x=>!x.ok);
 return`<details class="tdet"${tdOpen?' open':''}><summary>${TR('Controllo dei tempi')} · ${TR('Punto')} ${i+1}: <b class="${bad?'bad':'ok'}">${TR(bad?'da rimisurare':r.L.length?'ritardi coerenti':'in ordine')}</b></summary>
  ${r.L.length?`<table><thead><tr><th></th><th>1</th><th>2</th><th>3</th><th>Scarto</th><th>Tenuto</th><th></th></tr></thead><tbody>${r.L.map(x=>`<tr><td><i class="sw" style="background:${COL[x.k]}"></i> ${A.LBL[x.k]}</td>${x.v.map(v=>`<td>${v}</td>`).join('')}<td>${x.sp}</td><td>${x.keep}</td><td class="${x.ok?'ok':'bad'}">${TR(x.ok?'coerente':'da rimisurare')}</td></tr>`).join('')}</tbody></table>`:r.old?'<p>I tre arrivi non sono salvati in questa misura: rimisura il punto 1.</p>':''}
  <p><span>Microfono e scheda</span>: <span class="${r.bad?'bad':''}">${r.drift}</span> <button class="sm" data-c="tcopy">Copia i dati</button></p></details>`}
if(typeof document!=='undefined')document.addEventListener('toggle',e=>{if(e.target.classList&&e.target.classList.contains('tdet')&&e.target.isConnected)tdOpen=e.target.open},true);
/* ---------- 3.16.20 misura di una cassa da vicino, per la «Correzione della cassa» (pagina in spkui.js) ----------
   Stesso percorso delle misure dei punti (rumore rosa a righe, registratore, uscita giusta per ogni canale), ma una cassa sola e senza salvare niente nelle
   misure della stanza. Prima un rumore corto e piano per scegliere il volume, poi quello vero. filter=false toglie l'eventuale correzione della
   cassa mentre si misura (serve la cassa nuda); filter=true la lascia, per controllare il risultato. */
// Computer molto carico: il registratore può perdere qualche decina di millisecondi, e al loro posto restano campioni tutti a zero (un microfono
// vero ha sempre un po' di rumore). Nella stanza se ne accorge il controllo del tempo; qui c'è una sola misura, quindi si cerca il buco e si rifà.
const GAP_MIN=64;
function audioGap(x,a,b){let n=0,run=0;for(let i=Math.max(0,a);i<Math.min(x.length,b);i++){if(x[i]===0){if(++run>n)n=run}else run=0}return n>=GAP_MIN}
const NEAR_GOAL=-12,NEAR_MAX=-6;   // picco voluto al microfono e tetto del segnale di prova, in dBFS (lo stesso tetto di «Regola automaticamente»)
async function nearMeasure(k,{filter=false,say=()=>{}}={}){
 if(busy)return{fail:'occupato'};if(camOff())return{fail:'motore'};stopLevel();busy=true;cancel=false;A.E.spkOff=!filter;provaDi();
 try{await openMics();const AC=ctxM(),fs=AC.sampleRate,m0=mics[0];if(!m0)throw new Error('audio non disponibile');
  if(A.viaVirt()){await A.applyDSP();await sleep(700)}
  const play=async(P,gDb,what)=>{const rg=righeSig(fs,1,P),sb=rgBufs(AC,rg)[0],T=rg.secs;
   const recs=recordAll();await sleep(400);const t0=AC.currentTime+0.3,src=AC.createBufferSource(),g=AC.createGain();src.buffer=sb;A.provaIn(gDb);A.applyVol();g.gain.value=Math.pow(10,(A.E.testDb-provaSu())/20);src.connect(g);g.connect(measOut(),0,A.wch(AC,k));src.start(t0);
   while(AC.currentTime<t0+T+0.8){if(cancel)break;say(what,Math.max(0,Math.min(1,(AC.currentTime-t0)/(T+0.8))));await sleep(100)}
   g.disconnect();if(cancel){try{src.stop()}catch(e){}await Promise.allSettled(recs.map(r=>r.stop()));return null}   // Annulla: il suono si ferma subito, anche su RoomCurve OS
   const o0=(await Promise.all(recs.map(r=>r.stop())))[0];try{src.stop()}catch(e){}if(cancel)return null;
   micSel(o0,0,[k],d=>{const sf=Math.round(t0*fs)-o0.first,q=sf-Math.round(fs*0.02);return CAL.levelRise(d,sf,sf+Math.round(T*fs),q-Math.round(fs*0.25),q)>=MIN_RISE?[k]:[]});let {data,first}=o0;
   const sf=Math.round(t0*fs)-first,rip=what==='mis'?RCRighe.riparaSicuro(data,null,sf,rg):null;if(rip)data=rip.data;   // pezzi di zeri aggiunti dal browser: si tolgono solo se poi il tempo è regolare
   let pk=0,clip=0;for(let j=0;j<data.length;j++){const v=Math.abs(data[j]);if(v>pk)pk=v;if(v>0.98)clip++}
   const q=sf-Math.round(fs*0.02);return{data,sf,rg,gap:audioGap(data,sf+Math.round(0.05*T*fs),sf+Math.round(0.95*T*fs)),pk:20*Math.log10(pk+1e-9),clip:clip>10,rise:CAL.levelRise(data,sf,sf+Math.round(T*fs),q-Math.round(fs*0.25),q)}};
  // volume: si parte piano e si sale solo se il microfono non sente
  let L=-36,r=null;for(;;){r=await play(16384*RCRighe.volte(fs),L,'vol');if(!r)return null;if(r.clip||r.rise>=15||L>=-12)break;L+=12}
  if(!r.clip&&r.rise<MIN_RISE)return{fail:'deaf'};
  let g=clamp(r.clip?L-20:L+NEAR_GOAL-r.pk,-50,Math.min(NEAR_MAX,A.optCap()));
  for(let t=0,q=0;t<2;t++){r=await play(65536*RCRighe.volte(fs),g,'mis');if(!r)return null;if(r.gap&&!r.clip&&q<2){q++;t--;continue}if(!r.clip)break;g-=12}
  if(r.clip)return{fail:'clip'};if(r.gap&&r.pk>-60)return{fail:'gap'};
  const RG=RCRighe.measure(r.data,r.sf,r.rg);if(!RG.ch)return{fail:'gap'};const ir=RG.ch[0].ir,o=CAL.onset(ir,fs);
  let n=0,c=0;for(let j=Math.min(ir.length-1,o.peak+Math.round(fs*0.35));j<Math.min(ir.length,o.peak+Math.round(fs*0.5));j++){n+=ir[j]*ir[j];c++}
  const snr=20*Math.log10(o.amp/Math.sqrt(n/Math.max(1,c)+1e-30));if(!(snr>=MIN_SNR))return{fail:'deaf'};
  const i0=Math.max(0,o.peak-Math.round(fs*0.02)),sc=Math.pow(10,-g/20);
  return{ir:Float32Array.from(ir.slice(i0,o.peak+Math.round(fs*0.15)),v=>v*sc),fs,snr:Math.round(snr),level:Math.round(g),peak:Math.round(r.pk)}
 }finally{A.E.spkOff=false;busy=false;cancel=false;A.measureEnd()}}
window.RCNear={measure:nearMeasure,cancel:()=>{cancel=true},busy:()=>busy,devices:micDevices,close:()=>{if(!busy)closeMics()},open:openMics,level:()=>mics[0]?micLevel(mics[0]):null,
 setMic(id,label){const c=ensure(),m=c.mics[0];if(m.deviceId===id)return;delete m.sensUser;m.deviceId=id;m.label=label;closeMics();A.save()},mic:()=>ensure().mics[0]};
/* 3.16.21: con WASAPI esclusivo e ASIO il suono di misura passa dal motore, che per l'ascolto cambia di pochissimo la velocità per seguire i due orologi.
   In misura spostava gli arrivi (circa 3 ms falsi tra L e R) e spalmava la fase: si aspetta che il motore sia davvero in «misura», a velocità fissa */
async function clockHold(){if(A.viaVirt()){await A.applyDSP();await sleep(700)}}
let rgSig=new Map();function righeSig(fs,n,P,sub=-1){const k=[fs,n,P||0,sub].join();if(!rgSig.has(k)){if(rgSig.size>3)rgSig.clear();rgSig.set(k,RCRighe.make(fs,n,P,sub))}return rgSig.get(k)}
// i suoni di una misura, pronti prima di partire: il calcolo non deve rubare tempo alla partenza
const rgBufs=(AC,rg,tail)=>Array.from({length:rg.n},(_,i)=>{const y=RCRighe.render(rg,i,tail),b=AC.createBuffer(1,y.length,rg.fs);b.getChannelData(0).set(y);return b});
const isSub=k=>k===3||k>=8,rgS=(x,k)=>(isSub(k)&&x.snrLo!=null?x.snrLo:x.snr)-10;
// con lo sweep, a sub spento il numero sotto 200 Hz arriva a 22 e a sub acceso col rumore forte parte da 32 (test/sub-polarita.js)
const rgMin=(x,k)=>isSub(k)&&x.minSub||MIN_SNR;   // stessa soglia di sempre per «il microfono non sente»
const rgBad=r=>{RCDiaMis.registra({motivo:r.bad,salto:r.n,ppm:r.ppm});return new Error(r.bad==='orologio'?'il tempo tra microfono e scheda non è stabile: rimisura il punto':'la registrazione si è interrotta: rimisura il punto')};
// registro della misura (diamis.js): scheda, buffer, frequenze, buchi e motivo di un punto scartato
const diaApri=cosa=>{const m=mics[0],c=C();RCDiaMis.apri({cosa,segnale:swOn()?'sweep':'rumore rosa',livello:A.E.testDb,impianto:A.D.dsp.layout,motoreTipo:macOn()?'mac':A.camMode()?'camilla':A.viaVirt()?'windows':'diretto'},macOn()?null:A.AC,A.E,A.D,{nome:c.mics[0]&&c.mics[0].label,traccia:m&&m.stream&&m.stream.getAudioTracks?m.stream.getAudioTracks()[0]:null})};
// chiude il registro. Se il punto è stato scartato aggiunge al messaggio da dove viene il problema
const diaChiudi=(esito,motivo)=>{const x=RCDiaMis.chiudi({esito,...(motivo?{motivo:String(motivo).slice(0,200)}:{})});if(!x)return'';A.ev(esito==='salvato'?'info':'warn',RCDiaMis.riga(x));return esito==='scartato'?RCDiaMis.frase(x):''};
// due segnali: rumore rosa a righe alterne di Mauro Ottonello (di serie) oppure sweep. Con lo sweep le casse suonano una dopo l'altra e alla fine, per qualche
// secondo, tutte insieme: le differenze d'arrivo vengono da lì, quindi con lo stesso metodo e la stessa precisione del rumore rosa (RCRighe.times)
const swOn=()=>C().segnale==='sweep';
const ptSecs=()=>{const n=chans().length;return Math.round(swOn()?n*(SWEEP_T+GAP)+(n>1?RCRighe.timeSecs(48000,n):0)+1:RCRighe.secs(n,chans().indexOf(3))/48000+1)};
const sigSel=()=>`<label class="wztimer">Segnale di misura <select data-v="segnale" aria-label="Segnale di misura"><option value="rosa"${swOn()?'':' selected'}>Rumore rosa veloce (consigliato)</option><option value="sweep"${swOn()?' selected':''}>Sweep</option></select></label>`;
/* ---------- il punto dopo parte da solo ----------
   Finito bene un punto si ha il tempo di spostare il microfono e il successivo parte da sé, senza tornare al PC. Si ferma con un tocco, con Esc, cambiando
   pagina o se il punto appena fatto ha un avviso. CD = conto in corso */
let CD=null;const autoS=()=>{const v=C().autoPt;return v==null?15:+v||0};
function cdPaint(){const n=$('#cdN');if(n&&CD)n.textContent=CD.left;if(window.RCStrada)window.RCStrada.render()}
function cdStop(say){if(!CD)return;CD=null;if(say)msg='Partenza da sola fermata: premi «Misura» quando sei pronto.';render()}
function cdBeep(k){try{if(macOn())return;const AC=A.AC,o=AC.createOscillator(),g=AC.createGain(),t=AC.currentTime+0.02,v=Math.min(0.1,outGain(k));o.frequency.value=880;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+0.01);g.gain.setValueAtTime(v,t+0.09);g.gain.linearRampToValueAtTime(0,t+0.12);o.connect(g);g.connect(measOut(),0,A.wch(AC,k));o.start(t);o.stop(t+0.14)}catch(e){}}
async function cdRun(s,p,snd){const me=CD={left:s,p};render();const end=Date.now()+s*1000;let was=s;while(CD===me){me.left=Math.max(0,Math.ceil((end-Date.now())/1000));if(!me.left)break;if(me.left!==was){was=me.left;cdPaint();if(snd&&me.left<=3)cdBeep(chans()[0])}await sleep(100)}
 if(CD!==me)return false;CD=null;return true}
async function autoNext(p){if(busy||CD||C().step!=='mis'||location.hash!=='#calibrazione')return;if(await cdRun(autoS(),p,true)&&!busy&&C().step==='mis'&&(!M||!M.positions[p]))measure(p)}
if(typeof document!=='undefined')window.addEventListener('hashchange',()=>{if(location.hash!=='#calibrazione')cdStop()});
if(typeof document!=='undefined')document.addEventListener('keydown',e=>{if(e.key==='Escape'&&CD){e.stopPropagation();cdStop(1)}},true);
// registrazione non buona (PR 30 di cheekit56): il punto non si salva e lo si dice in parole semplici
const capSay=e=>{const m=String(e&&e.message||'');return!/Point not saved/.test(m)?'':/start timeout/.test(m)?TR('Il microfono non manda un suono continuo: punto non salvato. Controlla il cavo, chiudi i programmi che usano il microfono e riprova.'):TR('Durante la misura il microfono ha perso un pezzo di suono: punto non salvato, quelli di prima restano. Misuralo di nuovo.')};
let pointCaptureId=0;
function pointRecorder(m){
 const port=m.node.port,id=++pointCaptureId,chunks=[];
 let first=null,next=null,count=0,gap=null,conta=null,closed=false,ending=false,readyResolve,doneResolve;
 const ready=new Promise(r=>readyResolve=r),done=new Promise(r=>doneResolve=r);
 function finish(reason){
  if(closed)return;
  closed=true;clearTimeout(timer);port.removeEventListener('message',receive);
  readyResolve(false);doneResolve({first,count,chunks,gap:gap||reason,conta,id});
 }
 function stop(){
  if(!ending&&!closed){
   ending=true;clearTimeout(timer);timer=setTimeout(()=>finish('drain timeout'),4000);
   port.postMessage({cmd:'end',id});
  }
  return done;
 }
 function receive({data:b}){
  if(b.id!==id||closed)return;
  if(b.ready){
   if(ending)return;
   first=next=b.f;clearTimeout(timer);readyResolve(true);
   A.ev('info','mic warmup '+JSON.stringify({id,first,resets:b.resets,lastReset:b.lastReset}));return;
  }
  if(b.end){
   // tutti i pezzi sono arrivati e il registratore non ne ha saltati: è solo il contatore di Chromium che ha fatto un passo (visto su Windows e su Linux con il suono intero)
   if(ending&&b.count===count&&b.next===next&&b.gap&&Number.isFinite(b.gap.actual)&&b.gap.missingAt==null&&b.gap.channels==null)conta=b.gap.actual-b.gap.expected;
   if(!ending||b.count!==count||b.next!==next)gap={received:count,produced:b.count,expected:next,actual:b.next};
   finish(b.gap);return;
  }
  if(b.f!==next)gap??={expected:next,actual:b.f};
  next=b.f+b.d.length;count+=b.d.length;chunks.push(b);
 }
 const timerStart=()=>{readyResolve(false);stop()};
 let timer=setTimeout(timerStart,3000);
 port.addEventListener('message',receive);port.start();port.postMessage({cmd:'begin',id});
 return {ready,stop};
}
async function beginPointCapture(){
 if(macOn()){const j=RCMac.begin();return[{mac:j,stop:j.stop}]}
 const list=mics.map(pointRecorder);
 if(!list.length||!(await Promise.all(list.map(r=>r.ready))).every(Boolean)){
  await Promise.all(list.map(r=>r.stop()));
  throw Error('Microphone start timeout. Point not saved.');
 }
 return list;
}
// righe: con il rumore rosa il tempo si controlla sul suono (RCRighe.measure), quindi un passo del solo contatore non butta il punto. Con lo sweep sì
async function finishPointCapture(list,label,start,end,righe){
 if(list[0]&&list[0].mac){const o=await list[0].mac.end();return cancel?[]:[o]}
 const result=await Promise.all(list.map(r=>r.stop()));
 if(cancel)return [];
 return result.map(({first,count,chunks,gap,conta,id},mic)=>{
  if(righe&&conta!=null&&Math.abs(conta)<=4800){RCDiaMis.registra({contatore:conta});gap=null}
  const info={id,label,mic,first,count,start,end,gap,lead:first==null?null:start-first,tail:first==null?null:first+count-end};
  RCDiaMis.registra({gap:gap||undefined,campioni:count});
  const reason=gap?'frame gap / transport':first==null?'no input':first>start?'late start':first+count<end?'short tail':'';
  A.ev(reason?'err':'info','mic capture '+JSON.stringify({...info,reason}));
  if(reason)throw Error(label+' microphone '+reason+'. Point not saved.');
  const data=new Float32Array(count),all=chunks[0].x?.map(()=>new Float32Array(count))||null;
  let p=0;
  for(const {d,x} of chunks){
   data.set(d,p);
   if(all)all.forEach((v,j)=>v.set(x[j],p));
   p+=d.length;
  }
  chunks.length=0;
  return {data,first,all,gap:false};
 });
}
async function measure(pi){let auto=-1;
 if(busy||camOff())return;busy=true;misPt=pi;cancel=false;stopLevel();provaDi();render();   // 3.16.12: subito «Annulla la misura» al posto di «Misura» (prima restava il pulsante di partenza)
 let activeCapture=null,saved=false,ptToast='';
 const scheduled=[],previous=M;
 const c=C(),nm=c.mics.length,pts=ARR[c.arr].pts;
 // i punti di una stessa calibrazione devono avere tutti la stessa correzione della cassa
 const spk=A.spkKey(),spkOld=RCSpeakerFir.measKey(M),spkNew=spkOld!==null&&spkOld!==spk;
 try{
  if(macOn())RCMac.fresh();await openMics();await clockHold();const AC=ctxM(),fs=AC.sampleRate,chs=chans();diaApri('punto '+(pi+1));
  // rumore rosa a righe alterne, tutte le casse insieme (righe.js, metodo di Mauro Ottonello). Suonando insieme, uno scivolamento o un salto del tempo
  // tra scheda e microfono sposta tutte le casse allo stesso modo: la differenza tra loro resta quella vera. Con lo sweep (SW) serve a prendere i tempi
  const SW=swOn(),rg=SW?chs.length>1?RCRighe.timeSig(fs,chs.length):null:righeSig(fs,chs.length,0,chs.indexOf(3)),rb=rg?rgBufs(AC,rg):null,sweep=SW?CAL.makeSweep(fs,SWEEP_T):null,sb=SW?AC.createBuffer(1,sweep.length,fs):null;if(SW){if(splOn(C()))for(let i=0;i<sweep.length;i++)sweep[i]*=SW_SPL;sb.getChannelData(0).set(sweep)}   // lo stesso sweep abbassato serve anche al conto: la risposta non cambia livello
  const again=!!(M&&M.positions[pi]&&!spkNew&&M.arr===arrKey());
  const recs=activeCapture=await beginPointCapture();if(cancel){msg='Misura annullata';return}
  const t0=AC.currentTime+0.3,starts=chs.map((_,i)=>SW?t0+i*(SWEEP_T+GAP):t0),tB=SW?t0+chs.length*(SWEEP_T+GAP):t0,tRef=rg?tB+rg.secs:tB-GAP,end=(rg?tRef:tB)+0.55,suona=(b,k,t,g0)=>{const s=AC.createBufferSource(),g=AC.createGain();s.buffer=b;g.gain.value=outGain(k)*g0;s.connect(g);g.connect(measOut(),0,A.wch(AC,k));scheduled.push(s);s.start(t)};
  chs.forEach((k,i)=>{if(SW)suona(sb,k,starts[i],1);if(rg)suona(rb[i],k,tB,SW?TB_G:1)});
  while(AC.currentTime<end){if(cancel)break;progress=clamp((AC.currentTime-t0)/(end-t0),0,1);msg=chs.length>1&&(!SW||AC.currentTime>=tB)?`Punto ${pi+1}${nm>1?'–'+Math.min(pts.length,pi+nm):''}: tutte le casse suonano insieme…`:`Punto ${pi+1}${nm>1?'–'+Math.min(pts.length,pi+nm):''}: misuro ${NAMES[chs[SW?clamp(Math.floor((AC.currentTime-t0)/(SWEEP_T+GAP)),0,chs.length-1):0]]}…`;paintMeas();await sleep(150)}
  if(cancel){msg='Misura annullata';return}
  const outs=await finishPointCapture(recs,'P'+(pi+1),t0*fs,tRef*fs,!SW);
  activeCapture=null;progress=0;if(outs[0])RCDiaMis.registra({vuotoMs:Math.round(RCDiaMis.vuoto(outs[0].data,t0*fs-outs[0].first,tRef*fs-outs[0].first)*10000/fs)/10});
  if(cancel){msg='Misura annullata';return}
  msg='Calcolo…';paintMeas();await sleep(30);
  if(!SW)for(const o of outs){const p=RCRighe.riparaSicuro(o.data,o.all,Math.round(t0*fs)-o.first,rg);if(p){o.data=p.data;o.all=p.all;RCDiaMis.registra({riparatiMs:Math.round(p.tolti*10000/fs)/10})}}
  // le modifiche restano da parte finché non sono passate anche le registrazioni dei sub in più
  if(M)M=structuredClone(M);
  if(!M||M.fs!==fs||M.layout!==A.D.dsp.layout||M.arr!==arrKey()||spkNew)M={v:2,fs,layout:A.D.dsp.layout,arr:arrKey(),positions:[]};if(pi===0){M.lp=1;newBase()}   // misura nuova: ritardo L/R dalla fase del suono diretto (vedi lrFix)
  // ingresso con più canali: quale porta il microfono? Se destra e sinistra sono separate è il suono del PC e non si salva niente
  // righe alterne: una sola analisi per registrazione, dà la risposta di tutte le casse
  const swA=(d,first)=>({ppm:0,ch:chs.map((k,i)=>{const sf=Math.round(starts[i]*fs)-first,a=Math.max(0,sf-Math.round(PRE*fs)),b=Math.min(d.length,sf+Math.round((SWEEP_T+GAP)*fs)),ir=CAL.deconvolve(d.subarray(a,b),sweep,fs),o=CAL.onset(ir,fs);
    let n=0,c=0;for(let j=Math.min(ir.length-1,o.peak+Math.round(fs*0.6));j<Math.min(ir.length,o.peak+Math.round(fs*0.9));j++){n+=ir[j]*ir[j];c++}return{ir,off:a-sf,snr:20*Math.log10(o.amp/Math.sqrt(n/Math.max(1,c)+1e-30))+10,...(isSub(k)?{snrLo:CAL.snrBassi(ir,fs)+10,minSub:27}:{})}})});
  const rgC=new Map(),rgA=(d,first)=>{if(!rgC.has(d))rgC.set(d,SW?swA(d,first):RCRighe.analyze(d,Math.round(t0*fs)-first,rg));return rgC.get(d)},rgOff=[];
  const hears=d=>(r=>r.ch?chs.filter((k,i)=>rgS(r.ch[i],k)>=rgMin(r.ch[i],k)):[])(rgA(d,outs[0].first)),
   lv=d=>{const a=Math.round(starts[0]*fs)-outs[0].first,b=Math.round(tRef*fs)-outs[0].first;let e=0,n=0;for(let j=Math.max(0,a);j<Math.min(d.length,b);j+=7){e+=d[j]*d[j];n++}return 10*Math.log10(e/Math.max(1,n)+1e-20)};
  const lvK=d=>(r=>r.ch?Object.fromEntries(chs.map((k,i)=>[k,Math.round(200*Math.log10(CAL.onset(r.ch[i].ir,fs).amp*Math.pow(10,outDb(k)/20)+1e-9))/10]).filter(x=>x[0]!==3)):{})(rgA(d,outs[0].first));
  const pcs=[],moved=[];outs.forEach((o,mi)=>{const r=micSel(o,mi,chs,hears,lv,lvK);if(r.pc)pcs.push(mi);if(r.moved)moved.push(r.ch+1)});
  if(pcs.length){msg=pcMsg(c.mics[pcs[0]].label);A.ev('warn','Calibrazione: '+msg);window.RCLavoro.nota('Misura non salvata',[msg]);A.toast('Nessuna misura: hai scelto il suono del PC, non un microfono');return}
  const warn=[],fail=[],notes=[];if(moved.length)notes.push(TR(`il microfono è nell'ingresso ${moved[0]}: RoomCurve legge quello`));for(const [mi,m] of c.mics.entries())if(mi<outs.length&&window.RCMicCh.pcName(m.label))warn.push(TR(`«${m.label}» di solito è il suono del PC, non un microfono`));if(exMain().length)warn.push(TR(`non misurate perché escluse: ${exMain().map(k=>NAMES[k]).join(', ')}`));if(spkNew)warn.push('la correzione della cassa è cambiata: le misure di prima non valgono più, rifai tutti i punti');
  outs.forEach(({data,first},mi)=>{
   const p=pi+mi;if(p>=pts.length||!c.mics[mi])return;const cal=c.mics[mi].pts;
   let clip=0;for(let j=0;j<data.length;j++)if(Math.abs(data[j])>0.98)clip++;if(clip>10)warn.push(`microfono ${mi+1}: segnale saturato, abbassa il volume`);
   const irs={},r0=rgA(data,first),RG=SW?r0:RCRighe.measure(data,Math.round(t0*fs)-first,rg,r0);if(!RG.ch)throw rgBad(RG);rgOff[p]=RG.ch[0].off;
   chs.forEach((k,i)=>{const sf=Math.round(starts[i]*fs)-first,x=RG.ch[i],q1=Math.round(t0*fs)-first-Math.round(fs*0.02);irs[k]={ir:x.ir,o:CAL.onset(x.ir,fs),snr:rgS(x,k),min:rgMin(x,k),off:x.off,rise:CAL.levelRise(data,sf,sf+Math.round(2*fs),q1-Math.round(fs*0.25),q1)};if(irs[k].snr>=MIN_SNR&&irs[k].snr<25)warn.push(`${NAMES[k]} al punto ${p+1}: segnale debole (${Math.round(irs[k].snr)} dB)`)});
   // il microfono non sente il segnale (scollegato, sbagliato, cassa spenta): niente misura invece di una curva inventata
   // fatta solo di rumore (prima si salvava una «risposta» inventata dal rumore di fondo, salendo verso gli alti)
   let pk=0;for(let j=0;j<data.length;j++){const v=Math.abs(data[j]);if(v>pk)pk=v}
   const deaf=chs.filter(k=>(irs[k].snr<irs[k].min||irs[k].rise<MIN_RISE));
   // cassa spenta: quello che si sente sulle sue righe viene dall'altra cassa. Il punto non si salva (trovato da una prova con un canale spento)
   if(!deaf.length){const t=Math.max(0,Math.min(...chs.map(k=>irs[k].o.onset))-Math.round(fs*0.002)),mu=CAL.muti(Object.fromEntries(chs.map(k=>[k,CAL.livCassa(CAL.response(irs[k].ir,fs,t).mag,k)-outDb(k)])));
    if(mu.muta.length){fail.push({p,mi,all:false,muta:mu.muta,chs:mu.muta.map(x=>x.k)});return}for(const x of mu.debole)warn.push(TR(`${NAMES[x.k]} suona ${x.db} dB più piano di ${NAMES[x.c]}: controlla volume, cavo e amplificatore`))}
   if(pk<1e-4||deaf.length){fail.push({p,mi,all:pk<1e-4||deaf.length===chs.length,chs:deaf,rombo:deaf.length>0&&deaf.every(k=>isSub(k)&&irs[k].rise>=MIN_RISE)});return}
   // un solo tempo per tutte le casse: niente ritardi da correggere. Resta scritto quanto differiscono i due orologi, già compensato (RCRighe.analyze)
   // sweep: di quanto spostare ogni cassa rispetto alla prima, preso da quando suonano insieme. Se non è sicuro il punto non si salva
   let tb=null;if(SW&&rg){tb=RCRighe.times(data,Math.round(tB*fs)-first,rg,chs.map(k=>({ir:irs[k].ir,off:irs[k].off,sub:k===3})));if(!tb.ok)throw rgBad({bad:'orologio'})}
   const tr=tb?{ms:Math.round(Math.max(...tb.a.map(Math.abs))*1e6)/1000,ppm:Math.round(tb.ppm),ok:true,rate:1,fix:t=>tb.a[starts.indexOf(t)]||0}:{ms:0,ppm:Math.round(RG.ppm),ok:true,rate:0,fix:()=>0};
   const start=Math.min(...chs.map(k=>irs[k].o.onset))-Math.round(fs*0.002);
   const pos={ch:{},mic:mi,spk,sig:SW?'sweep':'righe',date:new Date().toISOString(),t0:Math.max(0,start),clk:1};pos.tref={ms:tr.ms,ppm:tr.ppm,ok:tr.ok};
   chs.forEach((k,i)=>{const e=pos.ch[k]=chData(irs[k],k,pos.t0,cal,fs),d=tb?tb.d[i]:0;if(tb)e.arr-=tb.a[i];if(d)shiftResp(e,d)});pos.tdet=timeDet(tr,starts,chs,tRef,c.mics[mi],fs);if(p===0)M.tlog=[...(M.tlog||[]),{date:pos.date,rep:null,tref:pos.tref,tdet:pos.tdet}].slice(-20);
   M.positions[p]=pos});
  if(fail.length){const f=fail[0],more=fail.length>1?` (anche ${fail.length-1} altro microfono)`:'';
   msg=f.all?`Nessuna misura: il microfono${nm>1?' '+(f.mi+1):''} non sente il segnale di prova${more}. Controlla che sia collegato e scelto nel passo Microfono, che le casse suonino e che il volume dell'amplificatore non sia a zero, poi misura di nuovo.`
    :f.muta?`Punto ${f.p+1} non salvato: ${f.muta.map(x=>`${NAMES[x.k]} (${x.db} dB sotto le altre)`).join(', ')} sembra spento o scollegato. Quello che si sente viene dalle altre casse, quindi non lo correggo. Controlla cavo, amplificatore e volume, poi misura di nuovo il punto.`
    :f.rombo?`Nessuna misura al punto ${f.p+1}: il sub si sente, ma c'è troppo rumore basso. Spegni clima o frigo e misura di nuovo il punto.`
    :`Nessuna misura al punto ${f.p+1}: il microfono non sente ${f.chs.map(k=>NAMES[k]).join(', ')}${more}. Controlla che quelle casse suonino (cavi, amplificatore acceso) e misura di nuovo il punto.`;
   if(!outs.some((_,mi)=>!fail.some(x=>x.mi===mi))){A.ev('warn','Calibrazione: '+msg);A.toast(f.muta?'Punto non salvato: una cassa sembra spenta':'Nessuna misura: il microfono non sente il segnale');return}}
  // sub in più: uno alla volta, con il segnale del canale LFE mandato solo a lui (stessa scala dei tempi degli altri canali)
  const rif=chs.find(k=>k!==3);for(const k of extraSubs()){if(cancel)break;const two=rif!=null,rg2=righeSig(fs,two?2:1),rb2=rgBufs(AC,rg2),ks=two?[rif,k]:[k];
   A.E.measSub=k;await A.applyDSP();await sleep(600);
   const recs2=activeCapture=await beginPointCapture();if(cancel)break;const t1=AC.currentTime+0.3;
   ks.forEach((q,i)=>{const src=AC.createBufferSource(),g=AC.createGain();src.buffer=rb2[i];g.gain.value=outGain(q);src.connect(g);g.connect(measOut(),0,q!==k?A.wch(AC,q):A.viaVirt()?A.wch(AC,3):+C().subs.out[k-8]);scheduled.push(src);src.start(t1)});
   const end2=t1+rg2.secs+0.55;while(AC.currentTime<end2){if(cancel)break;progress=(AC.currentTime-t1)/(end2-t1);msg=`Punto ${pi+1}${nm>1?'–'+Math.min(pts.length,pi+nm):''}: misuro ${NAMES[k]}…`;paintMeas();await sleep(150)}
   if(cancel)break;
   const outs2=await finishPointCapture(recs2,'P'+(pi+1)+' sub '+k,t1*fs,(t1+rg2.secs)*fs,true);
   activeCapture=null;if(cancel)break;
   outs2.forEach(({data,first},mi)=>{const p=pi+mi,pos=M.positions[p];if(!pos||p>=pts.length)return;
    const RG=RCRighe.measure(data,Math.round(t1*fs)-first,rg2);if(!RG.ch)throw rgBad(RG);const x=RG.ch[two?1:0],ir=x.ir,o=CAL.onset(ir,fs),snr=rgS(x,k);
    if(snr<rgMin(x,k)){warn.push(`${NAMES[k]} al punto ${p+1}: il microfono non lo sente, non salvato`);return}if(snr<25)warn.push(`${NAMES[k]} al punto ${p+1}: segnale debole (${Math.round(snr)} dB)`);
    // dov'è, in questa registrazione, l'inizio comune del punto: lo dice la prima cassa, che ha suonato in tutte e due
    const a1=two&&pos.ch[rif]?(CAL.onset(RG.ch[0].ir,fs).onset+RG.ch[0].off)/fs-pos.ch[rif].arr:0,st=((pos.t0||0)+(rgOff[p]||0))/fs+a1,ix=st*fs-x.off,i0=Math.max(0,Math.round(ix));
    const e=chData({ir,o,snr,off:x.off},k,i0,c.mics[mi].pts,fs);e.arr-=a1;shiftResp(e,(ix-i0)/fs);pos.ch[k]=e})}
  if(A.E.measSub){A.E.measSub=0;await A.applyDSP()}
  // controllo: un punto troppo lontano dal principale
  const p0=M.positions[0];
  if(p0)for(let mi=0;mi<outs.length;mi++){const p=M.positions[pi+mi];if(!p||pi+mi===0)continue;const q=CAL.pointShift(p,p0,chs.filter(k=>k!==3));if(!q||!(q.d>CAL.PT_FAR))continue;const dm=q.d.toFixed(1);
   warn.push(q.common?TR(`punto ${pi+mi+1}: tutte le casse arrivano circa ${String(Math.abs(q.ms)).replace('.',',')} ms ${q.ms<0?'prima':'dopo'} rispetto al punto 1. O il microfono è a ${dm} m, o è cambiato il ritardo della scheda: se la posizione è giusta va bene così`):`punto ${pi+mi+1}: sembra a ${dm} m dal punto 1, controlla la posizione`)}
  if(cancel){msg='Misura annullata';return}
  M.date=new Date().toISOString();await saveM();saved=true;R=null;
  // controllo dei collegamenti fatto con le misure vere: dopo il punto 1 (casse che non suonano, livelli, sub/centrale)
  // e dopo il punto 2, che sta a sinistra del primo (sinistra/destra scambiate, posizione delle casse)
  const ck=autoCheck();if(ck&&!ck.ok)warn.unshift('controlla i collegamenti (riquadro qui sotto)');
  const next=pts.findIndex((_,i)=>!M.positions[i]);if(next>=0)c.cur=next;
  if(fail.length)warn.unshift(fail.map(f=>`punto ${f.p+1} non salvato (il microfono non sente ${f.all?'niente':f.chs.map(k=>NAMES[k]).join(', ')})`).join(' · '));
  {const v=subDoubt().filter(x=>x.p>=pi&&x.p<pi+outs.length);if(v.length)warn.push(subText(v))}
  const nDone=pts.filter((_,i)=>M.positions[i]).length,fastDone=c.fast3&&nDone>=Math.min(3,pts.length);
  msg=(warn.length?'Misurato, ma attenzione: '+warn.join(' · '):`✓ Punto fatto.`+(fastDone?' Hai misurato i 3 punti: vai ad Ascolta.':next>=0?` Sposta il microfono al punto ${next+1}.`:' Tutti i punti sono misurati: vai ad Ascolta.'))+(notes.length?' '+TR('Nota:')+' '+notes.join(' · ')+'.':'');
  if(!again&&!warn.length&&!fail.length&&next>=0&&!fastDone&&autoS())auto=next;
  A.ev('info','Calibrazione: '+msg);window.RCLavoro.nota(`Punto ${pi+1} misurato`,warn);ptToast=warn.length?'Misurato con avvisi: guarda sotto il grafico':'Punto misurato';selPt=null;A.save();
 }catch(e){msg=capSay(e)||errMsg(e);A.ev('err','Calibrazione: '+e.message);const da=diaChiudi('scartato',e.message);if(da)msg=TR(msg)+(/[.!?]$/.test(msg)?' ':'. ')+TR(da)}
 finally{
  for(const src of scheduled){try{src.stop();src.disconnect()}catch{}}
  if(activeCapture)await Promise.all(activeCapture.map(r=>r.stop()));
  if(RCDiaMis.aperta)diaChiudi(saved?'salvato':cancel?'annullato':'scartato',saved||cancel?'':msg);
  if(!saved)M=previous;
  A.E.measSub=0;busy=false;A.measureEnd();render();
  // l'esito è già scritto nella pagina Misura: il messaggio in basso, che copriva i pulsanti, serve solo a chi è su un'altra pagina
  if(ptToast&&!$('#cMsg'))A.toast(ptToast);
 }
 if(saved&&auto>=0)autoNext(auto);
 if(saved&&C().express&&M&&ARR[C().arr].pts.every((_,i)=>M.positions[i]))await expressFinish()}
/* ---------- modalità Express: finite le misure fa da solo il resto (come i programmi "1 clic"):
   incroci consigliati, bassi su tutti i punti, filtri salvati e accesi nel banco 1, poi la verifica col microfono ---------- */
async function expressFinish(){const c=C();if(busy)return;busy=true;
 try{msg='Veloce: calcolo incroci, bassi e filtri…';render();await sleep(30);
  R=compute();if(!R)return;
  if(R.xoRec&&Object.keys(R.xoRec).length&&c.bm.on){c.bmx=c.bmx||{};const vals=Object.values(R.xoRec),gen=Math.max(...vals);c.bm.xover=[40,50,60,70,80,90,100,110,120,150].includes(gen)?gen:80;for(const [g,v] of Object.entries(R.xoRec))c.bmx[g]=v===c.bm.xover?null:v;R=compute()}
  busy=false;await exportSlot(0);c.step='esp';A.save();
  msg='Veloce: fatto. Filtri salvati e accesi nel banco 1. Ora premi "Verifica con il microfono" al posto principale.';A.toast('Veloce: calibrazione salvata nel banco 1')}
 catch(e){msg=errMsg(e)}finally{busy=false;render()}}

/* ---------- controllo dei collegamenti: due misure brevi, al posto principale e 40 cm più a sinistra ----------
   trova casse che non suonano o suonano poco, volumi molto diversi, centrale e sub scambiati, sinistra e destra scambiati */
function autoCheck(){const c=C(),chs=chans(),pts=ARR[c.arr].pts;if(!M)return null;const p0=M.positions[0];if(!p0)return null;
 const p1=pts[1]&&pts[1][0]<0?M.positions[1]:null;
 const P=q=>Object.fromEntries(chs.filter(k=>q.ch[k]).map(k=>[k,{arr:q.ch[k].arr,mag:q.ch[k].mag,snr:q.ch[k].snr,ir:q.ch[k].ir}]));
 const AR=Q=>Object.fromEntries(Object.entries(Q).map(([k,v])=>[k,[v.arr,v.snr]]));
 const a=P(p0),b=p1?P(p1):null,r=CAL.checkConn(a,b,chs,{fs:M.fs||48000});
 c.check={date:new Date().toISOString(),lay:A.D.dsp.layout,phase:b?2:1,ok:r.ok,items:r.items,pairs:r.pairs||[],a0:AR(a),a1:b?AR(b):null,shift:p1?Math.abs(pts[1][0]):0.4,auto:true};
 A.ev('info','Controllo collegamenti (dalle misure): '+JSON.stringify({items:r.items,pairs:r.pairs}));return r}
// riepilogo visivo: una pastiglia per ogni cassa (OK, muta, scambiata) e la fase
function chkBadges(ck){const chs=chans(),bad=new Map();for(const x of ck.items)if(x.k!=null&&!bad.has(x.k))bad.set(x.k,x);
 let pol=[];try{if(M&&measured().length>=2)pol=CAL.polarityCheck(M.positions,chs,M.fs)}catch(e){}
 const b=chs.map(k=>{const x=bad.get(k),pv=pol.find(q=>q.k===k||q.k2===k);const cls=x?(x.sev==='bad'?'bad':'warn'):pv?'warn':'ok';const tx=x?(x.code==='silent'?'non si sente?':x.code==='swapped'||x.code==='mirrored'?'scambiata?':x.code==='weak'||x.code==='quiet'?'debole?':x.code==='loud'?'più forte?':'da controllare'):pv?'fase invertita?':'OK';return`<span class="cb ${cls}" title="${esc(x?chkText(x):pv?(pv.k2!=null?`${A.LBL[pv.k]} e ${A.LBL[pv.k2]} hanno polarità opposta tra loro in ${pv.opp} punti su ${pv.n}: una delle due potrebbe avere rosso/nero invertiti. Da verificare.`:`Rispetto a L e R ha la polarità opposta in ${pv.opp} punti su ${pv.n}: da verificare (rosso/nero dei cavi).`):'Collegamento corretto')}"><b>${A.LBL[k]}</b> ${tx}</span>`}).join('');
 return`<div class="cbadges">${b}<span class="cb ${pol.length?'warn':'ok'}"><b>Fase</b> ${pol.length?'da verificare: '+pol.map(q=>q.k2!=null?A.LBL[q.k]+'/'+A.LBL[q.k2]:A.LBL[q.k]).join(', '):'OK'}</span></div>`}
function chkBox(){const c=C(),ck=c.check&&c.check.auto&&c.check.lay===A.D.dsp.layout?c.check:null;if(!ck)return'';
 const bad=ck.items.filter(x=>x.sev==='bad'),warn=ck.items.filter(x=>x.sev!=='bad');
 if(!bad.length&&!warn.length)return`<div class="chkauto"><h4 class="sub">Controllo dei collegamenti${ck.phase===2?' (anche sinistra e destra)':''}</h4>${chkBadges(ck)}</div>`;
 return`<div class="chkauto"><h4 class="sub">Controllo dei collegamenti</h4>${chkBadges(ck)}<ul class="chkl">${ck.items.map(x=>`<li class="${x.sev}"><i>!</i>${esc(chkText(x))}</li>`).join('')}</ul>
  ${bad.length?'<p class="note bad">Sono controlli automatici e possono sbagliare: verifica i cavi e, se serve, rimisura i punti 1 e 2. Se un collegamento fosse davvero sbagliato, la correzione verrebbe calcolata male.</p>':''}</div>`}
const nmK=k=>NAMES[k];
function chkText(x){const k=x.k,v=x.v;switch(x.code){
 case'silent':return`${nmK(k)}: non sono riuscito a sentirla. Controlla il cavo, che l'amplificatore sia acceso e che il canale sia collegato all'uscita giusta.`;
 case'weak':return`${nmK(k)}: sembra debole (solo ${v} dB sopra il rumore della stanza). Se puoi, alza un po' il volume dell'amplificatore e ripeti.`;
 case'loud':return`${nmK(k)}: sembra circa ${v} dB più forte delle altre casse. Se non è voluto, controlla il volume di quel canale sull'amplificatore o sul processore.`;
 case'quiet':return`${nmK(k)}: sembra circa ${v} dB più piano delle altre casse. Se non è voluto, controlla il volume di quel canale sull'amplificatore o sul processore.`;
 case'nolow':return`${nmK(k)}: sotto 1 kHz arriva circa ${v} dB più piano della cassa gemella (${nmK(x.k2)}), come se ci fosse un taglio di banda. Non usare questa misura per calibrare. Scambia tra loro i due cavi all'uscita della scheda e rimisura. Se nel grafico il difetto passa a ${nmK(x.k2)}, viene dal cavo, dall'amplificatore o dalla cassa; se resta su ${nmK(k)}, viene dalla scheda o dal programma.`;
 case'late':return`${nmK(k)}: arriva ${v} ms dopo le altre casse, e in una stanza non può succedere: l'audio è saltato durante la misura. Rimisura il punto.`;
 case'fullrange-on-lfe':return x.k2!=null&&x.k2!==2?`Sul canale del subwoofer sembra suonare una cassa normale, con gli alti, e su ${nmK(x.k2)} gli alti mancano: forse sono scambiati. Vale la pena controllare i cavi (con CamillaDSP anche l'ordine dei canali in Correzione).`:'Sul canale del subwoofer sembra suonare una cassa normale, con gli alti: forse centrale e subwoofer sono scambiati. Vale la pena controllare i cavi (con CamillaDSP anche l\'ordine dei canali in Correzione).';
 case'highs-on-lfe':return'Dal canale del subwoofer arrivano anche gli alti, ma le altre casse suonano bene: i cavi non sembrano scambiati. Controlla che il taglio del subwoofer sia acceso, sul sub o sull\'amplificatore, e che la scheda non ripeta lo stesso suono su più casse.';
 case'sub-on-center':return'Sul canale centrale non sento alti: forse lì è collegato il subwoofer. Vale la pena controllare i cavi del centrale e del sub.';
 case'swapped':return`${nmK(k)} e ${nmK(x.k2)} potrebbero essere scambiati: dalla misura il suono di sinistra sembra arrivare da destra. Prima di toccare i cavi, controlla che il punto 2 fosse davvero a sinistra del punto 1 e rimisuralo; se il risultato non cambia, prova a scambiare i due cavi.`;
 case'swapped-or-mirrored':return`${nmK(k)} e ${nmK(x.k2)} sembrano scambiati. Controlla che il punto 2 sia stato misurato a sinistra del punto 1 (guardando lo schermo) e rimisuralo: se il risultato non cambia, prova a scambiare i due cavi.`;
 case'mirrored':return'Tutte le coppie risultano al contrario: probabilmente il punto 2 è stato misurato a destra invece che a sinistra. Prova a rimisurare il punto 2 dal lato della cassa sinistra.';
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
 case'seats':return`I bassi cambiano molto da un posto all'altro (${x.v} dB)${x.fixed?': i bassi coordinati lo stanno già riducendo.':': attiva i bassi coordinati o aggiungi un subwoofer, e misura più punti.'}`;
 case'boom':return`Il rimbombo dei bassi dura ${x.v} ms${x.after!=null?` (${x.after} ms con i bassi coordinati)`:''}: sopra i 300 ms la stanza trattiene molto i bassi. Aiutano trappole per i bassi negli angoli, tende pesanti, tappeti e mobili imbottiti.`;
 case'lr-treble':return`Sinistro e destro hanno alti diversi (${x.v} dB, più alti sul ${x.louder===0?'sinistro':'destro'}): di solito una parete o un vetro vicino a una sola cassa, casse girate in modo diverso, oppure un tweeter che non funziona bene. Orientale tutte e due verso il posto principale e controlla il tweeter della più debole.`;
 case'seat':return`Con la stanza lunga ${x.L} m evita di sederti esattamente a metà: intorno al 38% della lunghezza dalla parete dello schermo (circa ${x.v} m) i bassi di solito sono più regolari.`;
 case'peaks':{const T=window.RC_tr||(z=>z);return`Rimbombi rilevati: ${x.list.map(q=>`${q.f} Hz (+${q.db} dB, ${q.mode?T(DIMN[q.mode.key])+' '+q.mode.L+' m':'≈ '+q.dist+' m'})`).join(' · ')}. Sono onde stazionarie tra due superfici distanti quanto indicato (o un multiplo). La correzione li abbassa; per accorciarli nel tempo aiutano trappole per i bassi negli angoli e più subwoofer.`}
 case'dips':{const T=window.RC_tr||(z=>z);return`Buchi che la correzione non può riempire: ${x.list.map(q=>`${q.f} Hz (−${q.db} dB${q.mode?', '+T(DIMN[q.mode.key]):''})`).join(' · ')}. Lì le onde si annullano e alzare il volume non serve. Prova a spostare il subwoofer di 30–50 cm, verso un angolo o a un quarto della parete, oppure il posto d'ascolto di 20–40 cm, poi rimisura.`}
 case'fine':return'Nelle misure non ci sono problemi importanti della stanza.';
 default:return x.code}}
function groupAdv(adv){const out=[];for(const [code,grp] of [['peak','peaks'],['dip','dips']]){const L=adv.filter(x=>x.code===code);if(L.length<2)continue;const i=adv.indexOf(L[0]);L.sort((p,q)=>p.f-q.f);adv=adv.filter(x=>x.code!==code);adv.splice(Math.min(i,adv.length),0,{code:grp,sev:L.some(x=>x.sev==='warn')?'warn':L[0].sev,list:L})}return adv}
/* ---------- curva calcolata per la stanza (formule in CAL.roomTarget) ----------
   Mai attiva da sola: si vede come linea azzurra tratteggiata e si usa solo con «Usala come base». Con qualsiasi dato mancante
   o misura poco affidabile si propone lo stesso, con valori tipici e un'affidabilità più bassa (mai un errore o un blocco). */
const SPKN={dome:'Scaffale o colonna (tweeter a cupola)',wave:'Con guida d\'onda o tromba',mon:'Monitor da studio o coassiali',dip:'Dipolo o pannello',omni:'Omnidirezionali',wall:'A parete o da incasso',bar:'Soundbar',screen:'Casse cinema dietro lo schermo'};
const FURNN={bare:'Stanza spoglia, pareti nude',furn:'Arredata (divano, tende, tappeto)',treat:'Trattata acusticamente',lib:'Molto arredata, con librerie',open:'Aperta su un altro ambiente'};
// RT60 di una misura: salvato con la misura (dalla 3.9.9) oppure calcolato una volta dai 400 ms salvati (misure vecchie) e tenuto
function chRT(e){if(!e)return null;if(Array.isArray(e.rt))return e.rt;if(!e.ir||!M)return null;let v=null;try{v=CAL.rtPack(CAL.rt60(CAL.irDec(e.ir),M.fs||48000))}catch(err){v=null}e.rt=v||[];return e.rt}
let rtKey='',rtVal=[];
function roomRT(){if(!M)return[];const key=(M.date||'')+'|'+measured().join(',');if(key===rtKey)return rtVal;
 const vals=CAL.RT_BANDS.map(()=>[]);let tot=0;
 for(const p of M.positions||[]){if(!p||!p.ch)continue;for(const k of [0,1,2]){const r=chRT(p.ch[k]);if(!r||!r.length)continue;tot++;r.forEach((v,i)=>{if(v>0)vals[i].push(v)})}}
 const need=Math.max(2,Math.ceil(tot*0.3));rtKey=key;rtVal=vals.map(a=>{if(a.length<need)return 0;a.sort((x,y)=>x-y);return a[a.length>>1]});return rtVal}
function roomInputs(){const c=C(),d=c.room||{},g=A.D.geo,src={};let V=null,r=null,S=null;
 const planOk=g&&g.room&&g.room.L>0&&!(g.room.L===5&&g.room.W===4&&g.room.H===2.7);
 const sf=(l,w,h)=>2*(l*w+l*h+w*h);
 if(d.l>1&&d.w>1){const h=d.h>1?d.h:2.7;V=d.l*d.w*h;S=sf(d.l,d.w,h);src.V='user'}else if(planOk){const h=g.room.H||2.7;V=g.room.L*g.room.W*h;S=sf(g.room.L,g.room.W,h);src.V='plan'}else src.V='typ';
 const hy=(a,b)=>a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
 if(d.dist>0.3){r=d.dist;src.r='user'}else if(planOk&&g.seat&&g.spk&&g.spk[0]&&g.spk[1]){r=(hy(g.spk[0],g.seat)+hy(g.spk[1],g.seat))/2;src.r=r>0.3?'plan':'typ'}else src.r='typ';
 const spk=CAL.SPK[d.spk]?d.spk:null,furn=CAL.FURN[d.furn]?d.furn:null;src.spk=spk?'user':'typ';src.furn=furn?'user':'typ';
 let rt=[];try{rt=roomRT()}catch(e){rt=[]}
 return{V,S,r,spk,furn,rt,src}}
function roomProp(grp){const c=C();let inp={};try{inp=roomInputs()}catch(e){inp={}}
 try{return CAL.roomTarget(inp,grp&&grp.pts,(c.roomComp??100)/100)}catch(e){return CAL.roomTarget({},null,(c.roomComp??100)/100)}}
const fmtN=(v,d)=>{const s=String(Math.round(v*Math.pow(10,d))/Math.pow(10,d));return window.RC_LANG==='en'?s:s.replace('.',',')};
let rbOpen=false;if(typeof document!=='undefined')document.addEventListener('toggle',e=>{if(e.target.classList&&e.target.classList.contains('rball')&&e.target.isConnected)rbOpen=e.target.open},true);
function roomBox(){const c=C(),grp=c.groups[c.same&&selG!=='sub'?'fr':selG],P=roomProp(grp),s=P.src||{},comp=c.roomComp??100;
 const iT=i=>fmtN(P.T[i],2)+' s',meas=P.rtMeasured.filter(Boolean).length;
 const srcT=meas>=4?'misurato':meas>=1?'in parte misurato, il resto stimato':s.furn==='user'?'stimato dall\'arredamento':'valore tipico di una stanza arredata';
 const srcOf=x=>x==='user'?'inserito':x==='plan'?'dalla pianta':'valore tipico';
 const cf={high:'alta',mid:'media',low:'bassa'}[P.conf];
 return`<div class="wzroombox" role="dialog" aria-label="Curva calcolata per la tua stanza"><div class="rbh"><b>Curva calcolata per la tua stanza</b><button class="sm" data-c="wroom" aria-label="Chiudi">✕</button></div>
  <p class="rbconf ${P.conf}">Affidabilità: ${cf}</p>${P.conf==='high'?'':`<p class="rbtx rbwhyc">${P.conf==='low'?'Bassa':'Media'} ${s.V!=='user'&&s.V!=='plan'&&s.r!=='user'&&s.r!=='plan'?'perché mancano i dati della stanza: inseriscili al passo Collega.':meas<2?'perché il riverbero non si è potuto misurare bene: rimisura con la stanza in silenzio.':'perché manca qualche dato: completali al passo Collega.'} La proposta si può usare lo stesso.</p>`}
  <label class="rbcomp"><span>Quanta compensazione</span><input type="range" min="0" max="100" step="5" value="${comp}" data-v="rcomp" aria-label="Quanta compensazione"><output id="rcompO" class="tc">${comp}%</output></label>
  <div class="row" style="margin:6px 0 4px"><button class="pri" data-c="ruse">Usala come base</button><button data-c="rdata">Dati della stanza</button></div>
  <p class="rbtx">La linea azzurra tratteggiata è la proposta: si usa solo se premi «Usala come base».</p>
  ${isEx()?`<details class="rbwhy rball"${rbOpen?' open':''}><summary>Perché</summary>
  ${P.conf!=='high'?'<p class="rbtx">Mancano dati: dove non ci sono, la proposta usa valori tipici. Inseriscili al passo Collega per renderla più precisa.</p>':''}
  <h4>Da dove viene</h4>
  <ul class="rbing"><li>Tempo di riverbero: ${iT(2)} a 500 Hz, ${iT(5)} a 4 kHz · ${srcT}</li>
   <li>Volume della stanza: ${Math.round(P.V)} m³ · ${srcOf(s.V)}</li>
   <li>Distanza d'ascolto: ${fmtN(P.r,1)} m · ${srcOf(s.r)}</li>
   <li>Casse: ${SPKN[P.spk]} · ${s.spk==='user'?'scelto':'valore tipico'}</li>
   <li>Suono riflesso rispetto al diretto: ${P.rev500>0?'+':''}${fmtN(P.rev500,0)} dB a 500 Hz, ${P.rev4k>0?'+':''}${fmtN(P.rev4k,0)} dB a 4 kHz</li>
   <li>Sotto ${P.fsch} Hz (frequenza di Schroeder) la stanza è dominata dai modi: lì restano i bassi della curva scelta.</li>
   <li>Fino a ${P.ftr} Hz il suono riflesso non è ancora uniforme (zona di transizione): anche lì resta la curva scelta, il calcolo vale sopra.</li></ul>
  ${P.full10k>=-3?`<p class="rbtx"><b>Stanza molto assorbente</b>: il suono riflesso è poco, quindi la proposta resta quasi piatta (${fmtN(P.full10k,1)} dB a 10 kHz). Se preferisci una taratura piatta, porta «Quanta compensazione» a 0% o scegli la curva «Piatta».</p>`:P.room==='live'?'<p class="rbtx"><b>Stanza riverberante</b>: tanto suono riflesso, quindi la proposta scende di più sugli alti, ma mai più di 1,5 dB per ottava.</p>':''}
  <h4>Perché la curva scende sugli alti</h4><p class="rbtx">In una stanza all'orecchio arrivano il suono diretto della cassa e quello riflesso dalle pareti. Sui bassi e sui medi il riflesso pesa di più; sugli alti le casse sono più direttive e la stanza assorbe di più, quindi il riflesso pesa meno. Per questo il microfono misura un suono che scende piano verso gli alti anche quando all'orecchio è giusto. In una stanza molto trattata il riflesso è poco a tutte le frequenze e la proposta resta quasi piatta; in una stanza spoglia scende di più. RoomCurve calcola quanto deve scendere nella tua stanza con formule pubbliche dell'acustica (distanza critica, teoria rivista di Barron, formula di Eyring e frequenza di Schroeder): è lo stesso ragionamento da cui nacque la curva X del cinema, fatto con i numeri della tua stanza.</p>
  <p class="rbtx">Sopra i 500 Hz RoomCurve corregge solo l'andamento largo: lì questa curva cambia l'equilibrio generale (più o meno brillante), non i singoli picchi. Conta di più con «Decisa» o con il limite alzato.</p></details>`:''}</div>`}
function roomPanel(){if(!R)return'';const c=C(),d=c.room||{};let adv=groupAdv(CAL.roomAdvice(R,d.l||d.w||d.h?d:null));
 if(d.l>2)adv.push({sev:'info',code:'seat',L:d.l,v:Math.round(d.l*0.38*10)/10});
 const inp=(k,l)=>`<label class="dim">${l} <input type="number" min="1" max="30" step="0.1" value="${d[k]||''}" data-v="room${k}" placeholder="m"></label>`;
 return`<div class="panel roomp"><h3>Consigli per la stanza</h3><div class="ovg2"><div>
  <ul class="chkl">${adv.map(x=>`<li class="${x.sev==='info'?'warn':x.sev}"><i>${x.sev==='ok'?'✓':x.sev==='warn'?'!':'i'}</i>${esc(advText(x))}</li>`).join('')}</ul>
  <div class="row" style="align-items:center;margin:4px 0 0">${inp('l','Lunghezza')}${inp('w','Larghezza')}${inp('h','Altezza')}</div>
  <p class="note">Facoltativo: con le misure della stanza in metri RoomCurve riconosce quale parete crea ogni rimbombo.</p></div>
  <div><h4 class="sub">Posizione delle casse</h4>${placeHtml()}</div></div></div>`}

/* ---------- calcolo dei filtri ---------- */
/* ---------- peso dei punti dalle distanze (facoltativo: solo con lo zero valido e l'opzione accesa) ----------
 vicino a una cassa pochi centimetri cambiano molto il livello: 20·log10(1+r/d). Rispetto a una distanza di riferimento di 3 m
 i punti lontani dal punto 1 contano meno, in proporzione (mai meno di ZMIN). Da 3 m in su, sub e bassi: nessun cambiamento. */
const ZREF=3,ZMIN=0.25;
function zWeights(k){return null;   // 3.16.16: zero tolto, pesi standard per tutti i punti
 const c=C();if(!c.zero||!M||k===3||k>=8)return null;
 const a=ARR[arrBase(M.arr||c.arr)],pts=a&&a.pts,p1=M.positions[0];if(!pts||!p1||!p1.ch[k])return null;
 const d=zDist(p1.ch[k]);if(d==null||d<0.3)return null;
 const s=(r,x)=>20*Math.log10(1+r/x);let n=0,bad=0,min=1;
 const w=M.positions.map((p,i)=>{if(!p||!p.ch[k]||i===0||!pts[i])return 1;const g=pts[i],r=Math.hypot(g[0],g[1],g[2]);if(!(r>0))return 1;
  // controllo di coerenza: tra due punti la distanza non può cambiare più dello spostamento del microfono (+25 cm di tolleranza)
  const di=zDist(p.ch[k]);if(di!=null){n++;if(Math.abs(di-d)>r+0.25)bad++}
  const v=d>=ZREF?1:Math.max(ZMIN,Math.min(1,s(r,ZREF)/s(r,d)));min=Math.min(min,v);return v});
 if(n&&bad>n/3)return{d,bad:true,w:null,min:1};
 return{d,w,min}}
const zwOf=(zw,i)=>zw&&zw.w?zw.w[i]:1;
function weightsFor(k){const zw=zWeights(k);return M.positions.map((p,i)=>p&&p.ch[k]?(i===0?C().firstWeight:1)*zwOf(zw,i):0)}
// incrocio di un canale: numero in Hz oppure 'large' (nessun taglio); senza gestione bassi = 'large'
function xoFor(k){const c=C();if(!c.bm.on||k===3||calcLayout()==='2.0')return'large';const v=(c.bmx||{})[groupOf(k)];return v==null?c.bm.xover:v}
function subTop(){const c=C(),xs=chans().filter(k=>k!==3).map(xoFor).filter(v=>typeof v==='number');return (xs.length?Math.max(...xs):(c.bm.on?c.bm.xover:90))*1.8}
/* «Dove correggere»: fin dove arriva la correzione di una cassa. Con una curva sola e «Delicata» o «Normale» vale c.limit, uguale in Semplice ed Esperto.
   Con «Decisa», o con curve diverse per gruppo, vale la scelta del gruppo (zone). Prima quella scelta si salvava ma il calcolo non la leggeva:
   i filtri restavano su tutta la gamma (Decisa) o fino al limite comune (curve per gruppo). I vecchi valori lo/hi restano ignorati, così le calibrazioni
   già fatte danno gli stessi filtri finché non si tocca la scelta. */
const rangeAll=c=>c.same&&(c.intensity||'normal')!=='strong';
function limitOf(c,id){const z=!rangeAll(c)&&c.groups[id]&&c.groups[id].zone;return z||((c.intensity||'normal')==='strong'?20000:(+c.limit||500))}
function rangeFor(g,k,pr){const c=C(),o=c.groups[g],isSub=k===3,x=xoFor(k),lb=+c.loB||0;
 return{...(!isSub&&lb?{loSet:true}:{}),fmin:isSub?15:Math.max(lb,x==='large'?20:x*0.7),fmax:isSub?subTop():20000,fixed:false}}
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
function fdwMag(e,fs){if(!e||!e.ir||C().fdw===false)return e.mag;let r=FDWC.get(e);if(r)return r;try{const d=CAL.fdwDelta(CAL.irDec(e.ir),fs,!(M&&M.lp));r=e.mag.map((v,i)=>v+d[i])}catch(x){r=e.mag}FDWC.set(e,r);return r}
// punti misurati entro 35 cm dal punto 1 (null se manca il punto 1, se la disposizione non è nota o se sono già tutti vicini)
const NEAR_R=0.355;
function nearPoints(){const a=ARR[arrBase(M.arr||C().arr)],pts=a&&a.pts;if(!pts||!M.positions[0])return null;const all=measured(),ix=all.filter(i=>pts[i]&&Math.hypot(pts[i][0],pts[i][1],pts[i][2]||0)<=NEAR_R);return ix.length&&ix.length<all.length?ix:null}
// avvisi che dipendono da quello che si vede: a parte, così il calcolo può venire anche dal lavoro separato
function avvisiFine(out){const t=timeBad();if(t)out.warn.unshift(TIMEBAD[t]);const v=subDoubt();if(v.length)out.warn.unshift(subText(v))}
/* Una cassa con + e − girati si può raddrizzare anche qui (scelta di chi misura, mai da sola): le sue misure si leggono con il segno opposto, così centro, sub e incroci si calcolano
   su come suonerà davvero, e nel banco quel canale esce girato. Vale finché il punto 1 resta quello: se si sistemano i fili e si rimisura, la scelta cade da sé */
const polSet=()=>{const f=C().polFix,p=M&&(M.positions||[]).find(Boolean);return f&&p&&f.d===(p.date||M.date||'')?f.ks.filter(k=>k!==3&&k<8&&p.ch[k]):[]};
const POLC=new WeakMap(),girata=e=>{let x=POLC.get(e);if(!x){const n=a=>a&&a.map(v=>-v);x={...e,re:n(e.re),im:n(e.im)};if(e.ir)x.ir=CAL.irEnc(CAL.irDec(e.ir).map(v=>-v));POLC.set(e,x)}return x};
function compute(only){const f=polSet();if(!f.length)return computeCon(only);
 const M0=M;M={...M0,positions:M0.positions.map(p=>p&&{...p,ch:Object.fromEntries(Object.entries(p.ch).map(([k,e])=>[k,f.includes(+k)?girata(e):e]))})};mimoKey='';mimoRes=null;
 // girate con il controllo di prima, che si fidava troppo: si dice, ma decide sempre chi usa il programma
 const dubbie=f.filter(k=>!CAL.giraSicura(M0.positions,k,k<2?[1-k]:[0,1],M0.fs||48000));
 try{const r=computeCon(only);for(const k of f)if(r.ch[k])r.ch[k].inv=true;r.girate=f;r.dubbie=dubbie;return r}finally{M=M0;mimoKey='';mimoRes=null}}
/* ---------- 3.26.0 (misure nuove, M.sb 2): bassi coordinati giudicati sul suono finale ----------
   Si calcolano prima le casse da sole, con i loro filtri veri. Poi si provano più soluzioni per gli aiuti e per i sub in più, si calcola di ognuna la somma vera
   in ogni punto (cassa tagliata + sub + aiuti, con EQ, livelli e ritardi definitivi) e si tiene quella che suona meglio. Così gli aiuti non scavano più un buco
   vicino all'incrocio (segnalazione 83 di cheekit56) */
let provaArt=null;const scelte=new Map(),prC={sup:new Map(),mimo:new Map()},prMetti=(m,k,v)=>{if(m.size>=(m===prC.mimo?24:16))m.delete(m.keys().next().value);m.set(k,v)};
const prK=(t,xo,items)=>JSON.stringify([t,provaArt.p,xo,items,M.date||0,M.positions.map(p=>p&&p.date),M.positions.map(p=>p&&p.ch[3]?[p.ch[3].arr,p.ch[3].mag[60]]:0),C().firstWeight,polSet(),calcLayout()]);
function risposta(r,k,f,fs){const x=r.ch[k],t=-2*Math.PI*f/fs;let a=1,b=0;if(C().mode==='peq')for(const q of x.peq||[]){if(q.on===false)continue;const h=DSP.biquadH(DSP.biquadCoefs(q.type,q.f,q.q,q.g,fs),f,fs);[a,b]=[a*h[0]-b*h[1],a*h[1]+b*h[0]]}
 else if(x.fir){const u=Math.cos(t),v=Math.sin(t);a=0;b=0;for(let i=x.fir.length-1;i>=0;i--){const y=a*u-b*v+x.fir[i];b=b*u+a*v;a=y}}
 const g=Math.pow(10,(x.trim||0)/20);return[a*g,b*g]}
// quello che non cambia tra una soluzione e l'altra: le casse frontali come suoneranno sopra l'incrocio (filtro, livello, ritardo e taglio veri), in ogni punto
function casseVere(r,fs,xo){const ks=[0,1].filter(k=>r.ch[k]&&!(r.muta||[]).some(x=>x.k===k)&&M.positions.every(p=>!p||p.ch[k]));if(!ks.length)return null;
 const d0=r.ch[ks[0]].delay||0,ii=GRID.map((_,i)=>i).filter(i=>GRID[i]>=30&&GRID[i]<=Math.min(200,xo*2)&&i%2===0),mul=CXM;
 const H=Object.fromEntries(ks.map(k=>[k,ii.map(i=>{const f=GRID[i],w=-2*Math.PI*f*((r.ch[k].delay||0)-d0)/1000;return mul(mul(risposta(r,k,f,fs),[Math.cos(w),Math.sin(w)]),CAL.lr4H('highpass',xo,f,fs))})]));
 return{ks,ii,casse:M.positions.map(p=>p&&p.ch[3]?ks.map(k=>{const m=p.ch[k];return ii.map((i,j)=>{const g=Math.pow(10,m.mag[i]/20)/(Math.hypot(m.re[i],m.im[i])||1e-12);return mul([m.re[i]*g,m.im[i]*g],H[k][j])})}):null),
  scala:M.positions.map(p=>{if(!p||!p.ch[3])return 1;const e=p.ch[3],d=ii.map(i=>Math.pow(10,e.mag[i]/20)/(Math.hypot(e.re[i],e.im[i])||1e-12)).sort((a,b)=>a-b);return d[d.length>>1]}),tgt:ii.map(i=>r.ch[ks[0]].target[i])}}
const CXM=(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]];
// EQ, livello, ritardo e taglio del sub in una soluzione già calcolata
function catenaSub(r,F,fs,xo){const c=C(),g=Math.pow(10,((+c.bassTrim||0)-(+c.subOffset||0))/20)*(r.sub&&r.sub.invert?-1:1);
 return F.ii.map(i=>{const f=GRID[i],w=-2*Math.PI*f*(r.sub?r.sub.delayMs:0)/1000;return CXM(CXM(risposta(r,3,f,fs),CAL.lr4H('lowpass',xo,f,fs)),[g*Math.cos(w),g*Math.sin(w)])})}
// voto della somma finale: r viene da calcolaR([3])
function sommaVera(r,F,cat){const c=C(),W=[],T=F.ii.map(()=>[]);
 M.positions.forEach((p,q)=>{if(!F.casse[q])return;const b=r.art&&r.art.comb&&r.art.comb[q]||p.ch[3],s=F.scala[q];W.push(q===0?c.firstWeight:1);F.ii.forEach((i,j)=>{const l=CXM([b.re[i]*s,b.im[i]*s],cat[j]);T[j].push(F.casse[q].map(m=>10*Math.log10((m[j][0]+l[0])**2+(m[j][1]+l[1])**2+1e-30)))})});
 const w=W.reduce((a,b)=>a+b,0),n=F.ks.length;let sf=0,ss=0;for(let m=0;m<n;m++){let sd=0;const e=F.tgt.map((t,j)=>{let a=0,b=0;T[j].forEach((v,q)=>{a+=W[q]*v[m];b+=W[q]*v[m]*v[m]});a/=w;sd+=Math.sqrt(Math.max(0,b/w-a*a));return a-t}),mc=e.reduce((a,b)=>a+b,0)/e.length;sf+=Math.sqrt(e.reduce((t,v)=>t+(v<mc?1.6:1)*(v-mc)**2,0)/e.length);ss+=sd/e.length}
 const a=r.art,edt=a?(a.mimo?a.mimo.after.edt:(a.after||a.before).edt):0;return{posti:ss/n,forma:sf/n,edt,s:CAL.votoSomma(ss/n,sf/n,edt)}}
function computeCon(only){
 const c=C();if(!(M&&M.sb>=2)||provaArt||crossoverCache||!measured().length||!c.bm.on||!M.positions.some(p=>p&&p.ch[3])||!(c.art&&c.art.on||extraSubs().length))return calcolaR(only);
 const xo=(c.bmx||{}).fr??c.bm.xover;if(typeof xo!=='number')return calcolaR(only);
 const key=JSON.stringify([calKey(),M.fs,measured().length,M.positions.map(p=>p&&[p.date,Object.values(p.ch).map(e=>[e.arr,e.mag&&e.mag[60]])]),c.groups,c.firstWeight,c.arr,c.pre,c.fdw,c.fMix,c.phSkip,c.roomComp,c.room,c.zero,c.mbPrev,!!(c.mics&&c.mics[0]&&c.mics[0].pts),polSet(),calcLayout()]);
 let sc=scelte.get(key);
 if(sc===undefined){sc=null;const R0=R,k0=mimoKey,m0=mimoRes,fs=M.fs;try{
   // casse frontali e sub come sono senza aiuti: non dipendono dalla soluzione dei bassi
   provaArt={n:'base',p:true};const on=c.art;let base;try{c.art={...on,on:false};R=null;base=calcolaR([0,1,3])}finally{c.art=on}
   const F=casseVere(base,fs,xo);
   if(F){const senza=catenaSub(base,F,fs,xo),q0=sommaVera(base,F,senza);for(const n of['A','B']){const p=n==='A',prova=v=>{provaArt=v;R={...base,ch:{...base.ch}};mimoKey='';mimoRes=null;const r=calcolaR([3]);if(!r.art||!r.art.sup.length)return null;
     const cat=catenaSub(r,F,fs,xo),q=sommaVera(r,F,cat);q0.edt=r.art.before.edt;if(!sc||q.s<sc.q.s-1e-6)sc={v,q};return{r,cat}};
    // prima la soluzione di sempre; poi, partendo da lì, gli stessi filtri ritoccati sulla somma finale
    const x=prova({n,p});if(x&&x.r.art.mimo)prova({n:n+'2',p,k:key,fin:{...F,catena:x.cat,da:x.r.art.mimo.coef}})}
    if(sc){q0.s=CAL.votoSomma(q0.posti,q0.forma,q0.edt);sc.q0=q0;}}
  }finally{provaArt=null;R=R0;mimoKey=k0;mimoRes=m0}
  prMetti(scelte,key,sc)}
 if(!sc)return calcolaR(only);
 provaArt=sc.v;try{const r=calcolaR(only);if(r&&r.art)r.art.somma={con:sc.q,senza:sc.q0};return r}finally{provaArt=null}}
function calcolaR(only){
 if(!M||!measured().length)return null;const c=C(),fs=M.fs;
 const chs=chans().filter(k=>M.positions.some(p=>p&&p.ch[k]));
 for(const [g,o] of Object.entries(c.groups||{}))if(o&&o.base==='auto'){const ks=g==='fr'&&c.same?chs.filter(k=>k!==3):chs.filter(k=>cgOf(k)===g);o.pts=g==='sub'?CAL.targetPts('auto').slice(0,6).concat([{f:20000,db:0}]):autoTarget(ks)}
 // L e R collegati: si ricalcolano sempre insieme (un ricalcolo di una sola delle due lasciava l'altra con la fase vecchia)
 if(only&&c.linkLR!==false&&(only.includes(0)||only.includes(1)))only=[...new Set([...only,0,1])];
 const out=R&&only?R:{ch:{},fs,date:Date.now()};
 const avg={},sm={},cw={};for(const k of chs){const L=[],W=[],zw=zWeights(k);let MI=-1;M.positions.forEach((p,i)=>{if(p&&p.ch[k]){if(i===0)MI=L.length;L.push(k===3?p.ch[k].mag:fdwMag(p.ch[k],fs));W.push((i===0?c.firstWeight:1)*zwOf(zw,i))}});
  // più punti: si corregge ciò che resta uguale tra i punti, non i picchi e i buchi che cambiano da un punto all'altro
  const ca=CAL.consistentAvg(L,W,MI);avg[k]=ca.avg;cw[k]=c.consistent===false||L.length<3?null:ca.sigma;sm[k]=CAL.smooth(avg[k],3)}
 // 3.13 livelli in casa (1–3 m, solo ambienti chiusi): il livello di ogni cassa è la media di tutti i punti dove ascolti,
 // quindi distanza e riflessioni della stanza sono già nella misura. Nessun punto viene tolto perché è vicino a una cassa
 // (1–1,2 m in casa è normale) e non si aggiunge nessuna compensazione di distanza: si conterebbe due volte.
 // Solo un avviso, senza cambiare niente, se un punto è più di 9 dB sopra gli altri: di solito il microfono quasi attaccato alla cassa.
 const nearPts=[];for(const k of chs){if(k===3||k>=8)continue;const pl=[];M.positions.forEach((p,i)=>{if(p&&p.ch[k])pl.push({i,v:CAL.bandMean(CAL.smooth(fdwMag(p.ch[k],fs),3),500,2000)})});
  if(pl.length<3)continue;const so=pl.map(x=>x.v).sort((a,b)=>a-b),med=so[so.length>>1];for(const x of pl)if(x.v-med>9)nearPts.push({k,i:x.i,db:Math.round((x.v-med)*10)/10})}
 const tg=k=>c.groups[c.same&&k!==3?'fr':cgOf(k)];
 const lvlOf=(m,k)=>{const t=GRID.map(f=>CAL.target(null,tg(k).pts,f)),d=m.map((v,i)=>v-t[i]);return k===3?CAL.bandMean(d,35,80):CAL.bandMean(d,500,2000)};
 // una cassa spenta durante la misura (misure fatte prima della 3.22.2) non si corregge e non entra nella media di sinistra e destra né nei livelli
 const mutiL=CAL.muti(Object.fromEntries(chs.filter(k=>sm[k]).map(k=>[k,CAL.livCassa(sm[k],k)]))),muta=new Set(mutiL.muta.map(x=>x.k));
 const mains=chs.filter(k=>k!==3&&!muta.has(k));
 // 3.16.17 casse vicine e punti larghi: alcuni punti finiscono quasi addosso a una cassa e la media sballa i livelli (simulato:
 // casse a 1 m, 17 punti, 15 dB di errore tra le casse). Se la media di tutti i punti e quella dei punti entro 35 cm dal punto 1
 // danno livelli diversi tra una cassa e l'altra di oltre 3 dB, i livelli (sub compreso) si prendono solo dai punti vicini.
 // Con le casse lontane lo scarto resta sotto 2 dB (60 prove) e non cambia niente. Curve e filtri usano sempre tutti i punti.
 const nearIx=nearPoints(),smN={};let nearLvl=null;
 const avgOn=(ix,get)=>{const L=[],W=[];for(const i of ix){const m=get(i);if(m){L.push(m);W.push(i===0?c.firstWeight:1)}}return L.length?CAL.smooth(CAL.consistentAvg(L,W,0).avg,3):null};
 if(nearIx&&mains.length>1){for(const k of chs)smN[k]=avgOn(nearIx,i=>{const e=M.positions[i].ch[k];return e?(k===3?e.mag:fdwMag(e,fs)):null});
  if(mains.every(k=>smN[k])){const d=mains.map(k=>lvlOf(sm[k],k)-lvlOf(smN[k],k)),gap=Math.max(...d)-Math.min(...d);if(gap>(nearIx.length>1?3:5))nearLvl={n:nearIx.length,db:Math.round(gap*10)/10}}}
 const lvl=k=>lvlOf(nearLvl&&smN[k]?smN[k]:sm[k],k);
 const ref=mains.reduce((t,k)=>t+lvl(k),0)/Math.max(1,mains.length);
 const p0=M.positions.find(p=>p),arr={};for(const k of chs)arr[k]=p0.ch[k]?p0.ch[k].arr:null;
 const amax=Math.max(...chs.filter(k=>k!==3&&arr[k]!=null).map(k=>arr[k]));
 const avgOwn={...avg};   // 3.12.1: la misura vera di ogni canale, per il grafico (prima L e R sopra i 300 Hz si vedevano uguali)
 if(c.linkLR!==false&&avg[0]&&avg[1]&&!muta.has(0)&&!muta.has(1)){
  // la media di sinistra e destra sopra i 200 Hz si fa a pari livello (3.22.2): con una cassa più debole di 14 dB nasceva un gradino di 7 dB, corretto una seconda volta oltre al livello
  const a0=avg[0],a1=avg[1],q=M.z2||mutiL.debole.length?(CAL.bandMean(a0,300,3000)-CAL.bandMean(a1,300,3000))/2:0,mix=(v,i,d)=>{const w=Math.min(1,Math.max(0,Math.log2(GRID[i]/200)*2+0.5));return v*(1-w)+((a0[i]+a1[i])/2+d)*w};avg[0]=a0.map((v,i)=>mix(v,i,q));avg[1]=a1.map((v,i)=>mix(v,i,-q))}
 const delay={};for(const k of chs)delay[k]=arr[k]!=null?Math.max(0,(amax-arr[k])*1000):0;
 // sinistra e destra in fase: metà ritocco per parte, così la loro media (a cui sono allineate le altre casse) resta ferma. La differenza cade su un
 // campione intero, come la fa il motore
 const lrp=!c.lrSame&&arr[0]!=null&&arr[1]!=null?lrFix():null,lrOk=!!(lrp&&lrp.ok);
 if(lrOk){const w=1000/fs,df=Math.round((delay[0]-delay[1]-lrp.d)/w)*w,m=(delay[0]+delay[1])/2;delay[0]=m+df/2;delay[1]=m-df/2;const mn=Math.min(delay[0],delay[1]);if(mn<0)for(const k of chs)delay[k]-=mn}
 if(c.lrSame&&arr[0]!=null&&arr[1]!=null){const m=(delay[0]+delay[1])/2;delay[0]=delay[1]=m}
 // «Delicata» = ritocco per un impianto già tarato: livelli, ritardi e sub restano come sono; le differenze grandi
 // (oltre 1 dB, 0,2 ms) si mostrano e si correggono solo se l'utente lo chiede (c.softFixBig)
 const soft=c.intensity==='soft',softBig=[];
 // centro L/R: differenze sotto 0,1 ms sono rumore della misura (3 cm), non un errore delle casse: L e R restano uguali
 if(c.linkLR!==false&&!c.lrSame&&!lrOk&&arr[0]!=null&&arr[1]!=null&&Math.abs(delay[0]-delay[1])<0.1){const m=(delay[0]+delay[1])/2;delay[0]=delay[1]=m}
 // null test a 1 kHz (passo 3): fissa R − L al ritardo che ha dato il minimo, con lo stesso centro; poi nessun ritardo negativo
 // usato SOLO se coerente con gli arrivi del punto 1 (entro 0,12 ms ≈ 4 cm): fatto in un altro punto, o sul ciclo sbagliato
 // a 1 kHz (microfono non centrato), spostava L/R fino a 1 ms e il centro dell'immagine spariva; in quel caso restano gli arrivi
 let ntUse=null;const nt=null;/* 3.16.16: null test tolto, L e R dagli arrivi delle misure */if(nt&&fpNow(nt.fp)&&arr[0]!=null&&arr[1]!=null&&chs.includes(0)&&chs.includes(1)&&Math.abs(nt.ms)<=5){const dA=delay[1]-delay[0];ntUse={ms:nt.ms,dA,ok:Math.abs(nt.ms-dA)<=NT_TOL}}
 if(ntUse&&ntUse.ok){const nt=ntUse;const m=(delay[0]+delay[1])/2;delay[0]=m-nt.ms/2;delay[1]=m+nt.ms/2;
  const mn=Math.min(...chs.map(k=>delay[k]));if(mn<0)for(const k of chs)delay[k]-=mn}
 // strato B (solo multicanale): C allineato alla media L+R nella zona voce; surround/posteriori solo verificati (vedi avvisi)
 let front=[];const phs=c.phSkip||{};
 if(!phs.B&&M&&(chs.includes(2)||chs.some(k=>k>=4&&k<8))){try{front=CAL.frontPhase(M.positions,chs,M.fs||48000)}catch(e){front=[]}
  const q=front.find(x=>x.k===2);if(q&&q.apply&&!phs[2]){delay[2]+=q.delta;const mn2=Math.min(...chs.map(k=>delay[k]));if(mn2<0)for(const k of chs)delay[k]-=mn2}}
 if(soft)for(const k of chs){if(k===3)continue;if(delay[k]>0.2){softBig.push({k,kind:'delay',v:Math.round(delay[k]*100)/100});if(!c.softFixBig)delay[k]=0}else delay[k]=0}
 // più subwoofer e bassi coordinati: l'uscita del sub esce anche dai sub in più e, se scelto, da altre casse,
 // con livello, ritardo e polarità calcolati su tutti i punti: bassi uguali tra i posti, senza buchi, rimbombo più corto
 let art=null,artFew=false;const subPos=p=>p&&p.ch[3];
 if(chs.includes(3)&&calcLayout()!=='2.0'){
  const xs=extraSubs().filter(k=>M.positions.some(p=>p&&p.ch[k]));
  const ms=c.art&&c.art.on?(c.art.set==='all'?chs.filter(k=>k!==3):[0,1].filter(k=>chs.includes(k))):[];
  const items=[...xs.map(k=>({k,hp:0,gmax:6})),...ms.map(k=>({k,hp:+c.art.hp||40,gmax:0}))],ks=items.map(x=>x.k);
  let PI=M.positions.map((p,i)=>subPos(p)&&ks.every(k=>p.ch[k])?i:-1).filter(i=>i>=0);
  // 3.13: le casse d'appoggio solo con almeno 3 punti misurati (con meno il calcolo si adatta a un solo posto e può peggiorare gli altri)
  if(ms.length&&PI.length<3){artFew=true;for(const k of ms){const j=items.findIndex(x=>x.k===k);if(j>=0)items.splice(j,1)}ks.length=0;ks.push(...items.map(x=>x.k));PI=M.positions.map((p,i)=>subPos(p)&&ks.every(k=>p.ch[k])?i:-1).filter(i=>i>=0)}
  const P=PI.map(i=>{const p=M.positions[i];return{w:i===0?c.firstWeight:1,sub:p.ch[3],it:Object.fromEntries(ks.map(k=>[k,p.ch[k]]))}});
  if(P.length&&items.length){const xo=c.bm.on?c.bm.xover:90;
   if(!provaArt&&crossoverCache?.support.has(xo))art=structuredClone(crossoverCache.support.get(xo));
   else if(provaArt&&prC.sup.has(prK('s',xo,items)))art=structuredClone(prC.sup.get(prK('s',xo,items)));
   else{
    art=CAL.bassSupport(P,{fs,xover:xo,items,piatta:!!M.sb&&!(provaArt&&provaArt.p===false)});
    if(crossoverCache&&!provaArt)crossoverCache.support.set(xo,structuredClone(art));
    if(provaArt)prMetti(prC.sup,prK('s',xo,items),structuredClone(art));
   }
   art.subs=xs;
   if(art.sup.length){const L=[],W=[];art.comb={};
    // la parte complessa delle misure (re/im) non ha la taratura del microfono che c'è nel modulo (mag): la somma va riportata
    // sulla stessa scala del sub, altrimenti il livello del sub risultava sbagliato di molti dB (es. −19 dB con i bassi coordinati)
    const scl=(h,ref)=>{const d=[];GRID.forEach((f,j)=>{if(f>=25&&f<=200)d.push(ref.mag[j]-10*Math.log10(ref.re[j]*ref.re[j]+ref.im[j]*ref.im[j]+1e-24))});d.sort((x,y)=>x-y);const o=d.length?d[d.length>>1]:0;return{...h,mag:h.mag.map(v=>v+o)}};
    M.positions.forEach((p,i)=>{if(!subPos(p)||!ks.every(k=>p.ch[k]))return;const h=scl(CAL.withSupport(p.ch[3],art.sup.map(s=>({...s,h:p.ch[s.ch]})),fs,art.own),p.ch[3]);art.comb[i]=h;L.push(h.mag);W.push(i===0?c.firstWeight:1)});
    // bassi coordinati: i filtri delle casse di supporto diventano FIR calcolati su tutti i punti (si tengono solo se migliorano)
    if(c.art.mimo!==false){const xoA=c.bm.on?c.bm.xover:90,key=JSON.stringify([M.sb,provaArt?[provaArt.n,provaArt.fin?provaArt.k:0]:0,art.sup,art.own,xoA,PI,M.date||0,measured().length,fs,c.firstWeight,calcLayout(),c.excl||[],M.positions.map(q=>q&&q.ch[3]?q.ch[3].mag.slice(0,8):null)]);
     if(key!==mimoKey){
      mimoKey=key;
      if(provaArt&&prC.mimo.has(key))mimoRes=prC.mimo.get(key);
      else if(crossoverCache?.mimo.has(key))mimoRes=structuredClone(crossoverCache.mimo.get(key));
      else try{
       if(provaArt&&provaArt.fin){const F=provaArt.fin;mimoRes=(x=>x&&{...x,better:true})(CAL.mimoRefine(P,art,{fs,xover:xoA,piatta:provaArt.p!==false,da:F.da,finale:{ii:F.ii,tgt:F.tgt,catena:F.catena,casse:PI.map(i=>F.casse[i]),scala:PI.map(i=>F.scala[i])}}))}
       else mimoRes=CAL.mimoRefine(P,art,{fs,xover:xoA,piatta:M.sb&&!(provaArt&&provaArt.p===false)});
       if(provaArt)prMetti(prC.mimo,key,mimoRes);else if(crossoverCache)crossoverCache.mimo.set(key,structuredClone(mimoRes));
      }catch(e){mimoRes=null}
     }
     if(mimoRes&&mimoRes.better){art.mimo=mimoRes;L.length=0;W.length=0;PI.forEach((i,j)=>{const h=scl(mimoRes.comb[j],M.positions[i].ch[3]);art.comb[i]=h;L.push(h.mag);W.push(i===0?c.firstWeight:1)})}}
    avg[3]=GRID.map((_,i)=>{let s=0,w=0;L.forEach((m,j)=>{s+=W[j]*Math.pow(10,m[i]/10);w+=W[j]});return 10*Math.log10(s/w)});sm[3]=CAL.smooth(avg[3],3);
    if(nearLvl){const n3=avgOn(nearIx,i=>art.comb[i]&&art.comb[i].mag);if(n3)smN[3]=n3}}}}
 // allineamento del sub (o di tutti i sub insieme) con le casse frontali, su tutti i punti
 let sub=null;
 if(chs.includes(3)&&p0.ch[3]&&p0.ch[0]){const x0=xoFor(0),L=[];
  // con i livelli che avranno davvero (pareggio delle casse e del sub): se il sub misurato era molto più forte o più debole
  // delle casse, la scelta di ritardo e polarità veniva falsata
  const gS=Math.pow(10,(lvl(0)-lvl(3)+(+c.bassTrim||0))/20),sc=(z,g)=>({re:z.re.map(v=>v*g),im:z.im.map(v=>v*g)});
  M.positions.forEach((p,i)=>{if(!p||!p.ch[3])return;const sr=art&&art.comb&&art.comb[i]||p.ch[3];for(const k of [0,1,2])if(p.ch[k]&&chs.includes(k))L.push({main:sc(p.ch[k],Math.pow(10,(lvl(0)-lvl(k))/20)),sub:sc(sr,gS),w:i===0?c.firstWeight:1,shiftMs:(delay[k]||0)-(delay[0]||0)})});
  sub=CAL.alignSubMulti(L,{fs,xover:typeof x0==='number'?x0:90,bm:typeof x0==='number'});
  // ritocco a mano attorno all'incrocio: ritardo in più o in meno e polarità
  if(+c.subNudge||c.subFlip){sub={...sub,auto:{delayMs:sub.delayMs,invert:sub.invert},delayMs:sub.delayMs+(+c.subNudge||0),invert:c.subFlip?!sub.invert:sub.invert}}
  // con «Delicata» e l'incrocio fatto da un altro apparecchio, anche il sub resta com'è (salvo differenze grandi)
  if(soft&&!c.bm.on&&!(+c.subNudge||c.subFlip)){const bigS=Math.abs(sub.delayMs)>0.5||sub.invert;if(bigS)softBig.push({k:3,kind:'sub',v:sub.delayMs,inv:sub.invert});if(!bigS||!c.softFixBig)sub={...sub,delayMs:0,invert:false}}
  if((c.phSkip||{}).C)sub={...sub,delayMs:0,invert:false};
  delay[3]=(delay[0]||0)+sub.delayMs;const mn=Math.min(...chs.map(k=>delay[k]));if(mn<0)for(const k of chs)delay[k]-=mn}
 // livelli L/R: sotto 0,5 dB di differenza la misura non basta a dire quale è più forte: stesso livello per tutte e due
 const lvlAdj={};if(c.linkLR!==false&&chs.includes(0)&&chs.includes(1)&&!muta.size){const a=lvl(0),b=lvl(1);if(Math.abs(a-b)<0.5)lvlAdj[0]=lvlAdj[1]=(a+b)/2}
 // fase mista: la parte che raddrizza la fase si calcola su L e R insieme, così le due casse hanno la stessa fase (centro stabile)
 const irsOf=k=>M.positions.map(p=>p&&p.ch[k]&&p.ch[k].ir?CAL.irDec(p.ch[k].ir):null),lrLink=c.linkLR!==false&&chs.includes(0)&&chs.includes(1)&&!muta.has(0)&&!muta.has(1);
 // 3.22.2 (misure nuove): fin dove scende davvero la cassa. Prima un vuoto della stanza fra 50 e 80 Hz si scambiava per la fine della cassa e di serie non si correggeva sotto i 100 Hz
 const giu={};if(M.z2&&!(+c.loB)){for(const k of chs)if(k!==3)giu[k]=CAL.autoLo(avg[k],tg(k).pts);if(giu[0]&&giu[1]&&!muta.has(0)&&!muta.has(1))giu[0]=giu[1]=Math.min(giu[0],giu[1])}
 const mixNotes=[];
 const keptCh=[];
 for(const k of chs){
  if(only&&!only.includes(k)&&(out.ch[k]||provaArt))continue;
  const g=c.same&&k!==3?'fr':cgOf(k),isSub=k===3,rg=rangeFor(cgOf(k),k);if(giu[k]){rg.loSet=true;rg.fmin=Math.max(rg.fmin,giu[k])}
  const trim0=(isSub?ref+(+c.subOffset||0):ref)-(lvlAdj[k]??lvl(k));let trim=muta.has(k)?0:clamp(trim0,-15,15);
  if(soft){if(Math.abs(trim)>1){softBig.push({k,kind:'level',v:Math.round(trim*10)/10});if(!c.softFixBig)trim=0}else trim=0}
  const it=INTENS[c.intensity]||INTENS.normal,big=bigOn(),prot=protOn();
  const opts={target:null,custom:tg(k).pts,fmin:rg.fmin,fmax:rg.fmax,fixedRange:rg.fixed,...(rg.loSet?{loSet:true}:{}),maxBoost:big?Math.min(CAL.SAFE_MAX,(+c.maxBoost||0)+it.boost):(+c.maxBoost||0)+it.boost,...(prot?{safe:true,extra:spkUp(k)}:{}),...(big?{sblocco:true}:{}),maxCut:(+c.maxCut||12)+it.cut,maxFilters:12,isSub,...(M.lp?{low0:true}:{}),...(M.bz?{intero:true}:{}),...(M.z2&&!isSub?{vicino:true}:{}),subMax:subTop(),fs,taps:8192,deadband:it.dz,natural:!!it.nat,limit:isSub?(it.full?20000:(+c.limit||500)):limitOf(c,cgOf(k)),...(c.ampPct!=null&&c.ampPct<100?{amp:c.ampPct/100}:{}),...(c.phasePct!=null&&c.phasePct<100?{phaseAmt:c.phasePct/100}:{}),...(+c.res?{res:+c.res}:{})};
  if(c.mode==='peq'&&!isSub&&!rg.fixed&&opts.limit<20000)opts.fmax=Math.min(opts.fmax,opts.limit*1.2);
  // più punti: dove le curve dei punti non sono d'accordo si corregge meno (la media si avvicina all'obiettivo); con «Delicata» resta com'è
  const av=cw[k]&&!opts.natural?CAL.towardTarget(avg[k],CAL.autoPEQ(avg[k],{...opts,maxFilters:0,limit:20000,natural:false}).target,cw[k]):avg[k];
  let res;
  if(c.mode==='peq')res=CAL.autoPEQ(av,opts);
  else if(c.mode==='fir')res=CAL.designFIR(av,opts);
  else if(c.mode==='lin'&&M.lp)res=CAL.linearDesign(CAL.designFIR(av,opts),fs,opts.low0,opts.intero);
  else if(c.mode==='lin'){const T0=LINTAPS(fs),f=CAL.designFIR(av,{...opts,taps:T0});res={...f,fir:CAL.linearFir(f.correction,fs,T0,opts.low0)}}
  else if(isSub&&art&&art.sup.length){const f=CAL.designFIR(av,opts);res={...f,fir:CAL.delayFir(f.fir,c.pre,16384)}}
  else{const two=lrLink&&(k===0||k===1),irs=two?irsOf(0).concat(irsOf(1)):irsOf(k),wts=two?weightsFor(0).concat(weightsFor(1)):weightsFor(k);
   res=irs.some(Boolean)?CAL.designMixed(av,irs,wts,{...opts,taps:16384,pre:c.pre,fMix:isSub?Math.min(c.fMix,150):c.fMix}):(()=>{const f=CAL.designFIR(av,opts);return{...f,fir:CAL.delayFir(f.fir,c.pre,16384)}})()}
  // L e R collegati: se una delle due ha dovuto ridurre la correzione di fase (pre-eco), la stessa riduzione vale per l'altra.
  // Prima una cassa poteva avere la fase corretta in pieno e l'altra a metà o per niente: suono «fuori fase» tra sinistra e destra
  if(c.mode==='mix'&&lrLink&&k===1&&res.phaseStrength!=null&&out.ch[0]&&out.ch[0].phase!=null&&out.ch[0].phase!==res.phaseStrength){
   const lo=Math.min(out.ch[0].phase,res.phaseStrength),irs=irsOf(0).concat(irsOf(1)),wts=weightsFor(0).concat(weightsFor(1)),mo=o=>({...o,taps:16384,pre:c.pre,fMix:c.fMix,maxStrength:lo});
   if(res.phaseStrength!==lo)res=CAL.designMixed(av,irs,wts,mo(opts));
   if(out.ch[0].phase!==lo){const r0=CAL.designMixed((out.ch[0].src.av||out.ch[0].src.avg),irs,wts,mo(out.ch[0].src.opts));out.ch[0].fir=r0.fir;out.ch[0].phase=r0.phaseStrength;mixNotes.forEach(n=>{if(n.k===0)n.st=r0.phaseStrength});if(r0.phaseStrength<1&&!mixNotes.some(n=>n.k===0))mixNotes.push({k:0,st:r0.phaseStrength})}}
  if(c.mode==='mix'&&res.phaseStrength!=null&&res.phaseStrength<1)mixNotes.push({k,st:res.phaseStrength,why:res.phaseWhy});
  const L=M.positions.filter(p=>p&&p.ch[k]).map(p=>p.ch[k].mag);
  // «dopo» = la stessa misura del «prima» (lisciata a 1/12 d'ottava) più la correzione: prima il dopo usava una lisciatura più
  // larga (1/6 d'ottava) e una parte del miglioramento mostrato veniva solo da quella, non dalla correzione
  const meas12=CAL.smooth(avgOwn[k]||avg[k],12),corr=res.predicted&&res.smoothed?res.predicted.map((v,i)=>v-res.smoothed[i]):null;
  // 3.16.17: il livello del sub si calcola DOPO l'EQ. L'EQ taglia i picchi e alza poco i buchi: il livello medio scendeva e il sub
  // usciva 0,7-1,4 dB sotto quello richiesto. Con «Delicata» i livelli restano com'erano, salvo scelta diversa
  if(isSub&&corr&&!muta.has(k)&&(!soft||(c.softFixBig&&Math.abs(trim0)>1)))trim=clamp(trim0-CAL.bandMean(corr,35,80),-15,15);
  out.ch[k]={trim:Math.round(trim*10)/10,delay:Math.round((lrOk&&k<2?Math.round(delay[k]*fs/1000)*1000/fs:delay[k])*100)/100,dist:arr[k]!=null&&k!==3?Math.round((arr[k]-amax)*343*100):null,
   peq:res.filters||[],fir:res.fir||null,meas:meas12,spread:L.length>1?CAL.spread(L):null,target:res.target,pred:corr?meas12.map((v,i)=>v+corr[i]):res.predicted,range:res.range,
   snr:Math.min(...M.positions.filter(p=>p&&p.ch[k]).map(p=>p.ch[k].snr)),inv:isSub&&sub?sub.invert:false,g,src:{avg:avg[k],av,opts},phase:res.phaseStrength??null,
   corr};
  // 3.12 «non peggiorare»: se nella sua banda il canale è già vicino all'obiettivo, o la correzione lo migliorerebbe poco,
  // Si giudica solo la parte che si corregge davvero (3.21.0: misure nuove; prima solo per chi aveva scelto la zona): contando anche gli alti, che con «Normale»
  // non si toccano, il miglioramento nei bassi spariva nella media e una stanza da correggere restava com'era.
  // resta com'è (solo livello e ritardo). Utile con impianti già tarati (es. processore cinema con la sua EQ).
  if(!isSub||muta.has(k)){   // regola fissa, senza interruttore
  const o=out.ch[k],rg=o.range||[60,16000],top=c.zs||M.bz?Math.min(rg[1],opts.limit):rg[1],ix=GRID.map((f,i)=>f>=rg[0]&&f<=top?i:-1).filter(i=>i>=0);
   const dev=a0=>{if(!a0||!o.target||!ix.length)return null;const a=CAL.smooth(a0,3),d=ix.map(i=>a[i]-o.target[i]),m=d.reduce((x,y)=>x+y,0)/d.length;return Math.sqrt(d.reduce((x,y)=>x+(y-m)*(y-m),0)/d.length)};
   const b=dev(o.meas),af=dev(o.pred);o.dev={before:b,after:af};
   if(muta.has(k)||b!=null&&af!=null&&(af>b*0.95||b<1.0)){
    o._orig={fir:o.fir,peq:o.peq,pred:o.pred,corr:o.corr};
    if(o.fir){const f=o.fir,n=f.length;let pk=0,pi=0;for(let i=0;i<n;i++){const v=Math.abs(f[i]);if(v>pk){pk=v;pi=i}}const id=new Float32Array(n);id[c.mode==='lin'?(n>>1):c.mode==='mix'?Math.min(n-1,c.pre):pi]=1;o.fir=id}
    o.peq=[];o.pred=o.meas.slice();o.corr=o.meas.map(()=>0);o.kept=true;keptCh.push(k)}}}
 // L e R collegati: si lasciano com'erano solo se lo sono tutte e due, altrimenti la correzione resta uguale su entrambe
 if(lrLink&&keptCh.includes(0)!==keptCh.includes(1)){for(const k of [0,1]){const o=out.ch[k];if(o&&o.kept&&o._orig){Object.assign(o,o._orig);o.kept=false;keptCh.splice(keptCh.indexOf(k),1)}}}
 for(const k of chs)if(out.ch[k])delete out.ch[k]._orig;
 out.kept=keptCh.filter(k=>!muta.has(k));out.muta=mutiL.muta;
 // incrocio consigliato: dove la cassa (media dei punti) scende di 6 dB sotto i medi, con un margine di un terzo d'ottava
 out.xoFloors={};out.xoRec={};for(const k of chs){if(k===3)continue;const v=sm[k],ref=CAL.bandMean(v,300,2000);let f6=null;
  for(let i=GRID.findIndex(f=>f>=250);i>0;i--){const f=GRID[i];if(f<25)break;if(CAL.bandMean(v,f/1.26,f)<ref-6&&CAL.bandMean(v,f/2,f/1.26)<ref-6){f6=f;break}}
  const want=f6?Math.max(60,f6*1.12):60,rec=[60,70,80,90,100,110,120,150].find(x=>x>=want)||150,gk=groupOf(k);
  out.xoFloors[gk]=Math.max(out.xoFloors[gk]||0,want);
  out.xoRec[gk]=Math.max(out.xoRec[gk]||0,rec)}
 // ricerca dell'incrocio (come i programmi di ottimizzazione): per ogni gruppo prova tutte le frequenze dal limite della cassa in su
 // e tiene quella con i bassi più uguali tra i posti e più lisci, sommando cassa (passa-alto) e sub (passa-basso) con i ritardi veri
 out.xoWhy={};out.xoScores={};
 if(chs.includes(3)&&calcLayout()!=='2.0'){const CANDS=[60,70,80,90,100,110,120,150];
  for(const gk of Object.keys(out.xoRec)){const ks2=chs.filter(k=>k!==3&&groupOf(k)===gk);if(!ks2.length)continue;
   out.xoScores[gk]={};const lim=out.xoRec[gk],L=[];M.positions.forEach((p,i)=>{if(!p||!p.ch[3])return;const sr=art&&art.comb&&art.comb[i]||p.ch[3];for(const k of ks2)if(p.ch[k])L.push({main:p.ch[k],sub:sr,w:i===0?c.firstWeight:1,mainMs:delay[k]||0,subMs:delay[3]||0})});
   if(!L.length)continue;let best=null;
   for(const x of CANDS.filter(x=>x>=lim)){const r=CAL.xoScore(L,x,fs,sub?sub.invert:false);out.xoScores[gk][x]=r;if(!best||r.s<best.r.s-0.15)best={x,r}}
   if(best){out.xoRec[gk]=best.x;out.xoWhy[gk]=best.r}}}
 // polarità: una cassa con il segno opposto alle altre in quasi tutti i punti
 try{out.pol=CAL.polarityCheck(M.positions,chs,fs)}catch(e){out.pol=[]}
 out.front=front;out.nullUse=ntUse;const frontWarn=[],lrOpp=(out.pol||[]).some(q=>q.k===0&&q.k2===1);   // L e R opposte tra loro: la loro media si annulla e il confronto con il fronte darebbe avvisi falsi sulle altre casse
 if(ntUse&&!ntUse.ok)frontWarn.push(`Null test non usato: è stato fatto con il microfono in un'altra posizione rispetto al punto 1 (L/R ${(ntUse.ms).toFixed(2).replace('.',',')} ms contro ${(ntUse.dA).toFixed(2).replace('.',',')} ms delle misure). L e R restano allineati sugli arrivi del punto 1; per usarlo rifallo con il microfono al punto 1.`);for(const q of front){if(!q.n||phs[q.k]||lrOpp)continue;
  if(q.inv&&q.sure)frontWarn.push(`${A.LBL[q.k]}: polarità opposta al fronte (L+R) in quasi tutti i punti. Controlla i cavi + e − di questa cassa.`);
  else if(q.k!==2&&q.far)frontWarn.push(`${A.LBL[q.k]}: rispetto al fronte arriva ${Math.abs(q.delta).toFixed(1).replace('.',',')} ms ${q.delta>0?'prima':'dopo'} del previsto: controlla distanza o ritardi interni (DSP).`)}
 // controllo delle casse: alti molto diversi dalle altre (tweeter guasto, cavo, EQ del processore)
 out.warn=[...frontWarn];const mm=chs.filter(k=>k!==3);if(mm.length>=3){const d={};for(const k of mm)d[k]=CAL.bandMean(sm[k],3000,12000)-CAL.bandMean(sm[k],300,2000);
  const v=mm.map(k=>d[k]).sort((a,b)=>a-b),med=v[Math.floor(v.length/2)];
  for(const k of mm){const x=d[k]-med;if(x<-6)out.warn.push(`${A.LBL[k]}: sopra i 3 kHz sembra circa ${Math.round(-x)} dB più bassa delle altre casse (può dipendere anche da dove punta il microfono). Se non è voluto, controlla tweeter, cavi e impostazioni del processore: la correzione può alzarla al massimo di ${protOn()?Math.min(3,c.maxBoost):c.maxBoost} dB.`);
   else if(x>6)out.warn.push(`${A.LBL[k]}: sopra i 3 kHz sembra circa ${Math.round(x)} dB più alta delle altre casse (può dipendere anche da dove punta il microfono). Se non è voluto, controlla le impostazioni del processore o dell'amplificatore.`)}}
 for(const x of nearPts)out.warn.push(`Punto ${x.i+1}: ${A.LBL[x.k]} si sente ${x.db} dB più forte che negli altri punti. Il microfono era forse quasi attaccato alla cassa: controlla quel punto e, se serve, rimisuralo. ${nearLvl?'I livelli sono calcolati solo con i punti vicini al punto 1.':'I livelli restano calcolati su tutti i punti.'}`);
 if(nearLvl)out.warn.push(`Casse vicine: i livelli sono calcolati solo con i punti entro 35 cm dal punto 1 (${nearLvl.n}), perché negli altri punti una cassa si sente molto più forte delle altre (${String(nearLvl.db).replace('.',',')} dB). Le curve usano tutti i punti.`);
 out.nearLvl=nearLvl;
 if(out.kept&&out.kept.length)out.warn.push(`Già a posto, lasciati come sono (solo livello e ritardo): ${out.kept.map(k=>A.LBL[k]).join(', ')}. La correzione li avrebbe migliorati troppo poco o li avrebbe peggiorati.`);
 for(const x of mutiL.debole)out.warn.unshift(`${A.LBL[x.k]} suona ${x.db} dB più piano di ${A.LBL[x.c]}. Prima di salvare controlla volume, cavo e amplificatore, poi rimisura.`);
 if(muta.size)out.warn.unshift(`${mutiL.muta.map(x=>`${A.LBL[x.k]} (${x.db} dB sotto le altre)`).join(', ')}: durante la misura sembrava spento o scollegato. Non lo correggo. Controllalo e rimisura tutti i punti.`);
 if(typeof document!=='undefined'){const t=timeBad();if(t)out.warn.unshift(TIMEBAD[t]);const v=subDoubt();if(v.length)out.warn.unshift(subText(v))}
 // lo stesso avviso per più casse sta in una riga sola, con i nomi delle casse
 {const L=mixNotes.filter(q=>!(q.st>0)&&q.why==='uguale').map(q=>A.LBL[q.k]);if(L.length)out.warn.push(`${L.join(', ')}: qui la fase mista non renderebbe i bassi più asciutti nei punti misurati: si usa la fase minima.`)}
 for(const half of[true,false]){const L=mixNotes.filter(q=>q.st>0===half&&!(q.why==='uguale'&&!(q.st>0))).map(q=>A.LBL[q.k]),nm=L.join(', ');if(!L.length)continue;
  out.warn.push(half?`${nm}: fase mista con la correzione di fase dimezzata, per non avere pre-ringing (un pre-eco sui colpi dei bassi).`:L.length>1?`${nm}: qui la fase mista darebbe pre-ringing (un pre-eco sui colpi dei bassi): per queste casse si usa la fase minima.`:`${nm}: qui la fase mista darebbe pre-ringing (un pre-eco sui colpi dei bassi): per questa cassa si usa la fase minima.`)}
 for(const q of out.pol||[])if(q.sure)out.warn.push(q.k2!=null?`${A.LBL[q.k]} e ${A.LBL[q.k2]}: hanno polarità opposta tra loro in ${q.opp} punti su ${q.n}. Una delle due potrebbe avere + e − invertiti: da verificare sui cavi della cassa o dell'amplificatore.`:`${A.LBL[q.k]}: rispetto a sinistra e destra ha la polarità opposta in ${q.opp} punti su ${q.n}. Da verificare sui cavi (+ e −); se è voluto, puoi invertirla in DSP.`);
 out.mixOff=c.mode==='mix'&&Object.values(out.ch).some(x=>x.phase!=null)&&!Object.values(out.ch).some(x=>x.phase>0);
 // misure nuove: se la fase non si corregge in nessuna cassa si toglie anche il ritardo aggiunto, che non servirebbe a niente
 if(out.mixOff&&M.z2&&!(art&&art.sup.length)&&Object.values(out.ch).every(x=>x.fir)){for(const x of Object.values(out.ch)){const h=new Float32Array(x.fir.length);h.set(x.fir.subarray(c.pre));x.fir=h}out.preOff=true;out.warn.push('Qui correggere la fase non aiuta: la fase mista usa gli stessi filtri della fase minima, senza ritardo aggiunto.')}
 else if(out.mixOff)out.warn.push(`Qui la fase mista suona come la fase minima, ma arriva ${Math.round(c.pre/fs*1000)} ms dopo: conviene scegliere «FIR a fase minima».`);
 {const lv={};for(const k of chs)if(k!==3&&sm[k])lv[k]=lvl(k);try{out.coppie=CAL.coppie(M.positions,{fs,chans:chs.filter(k=>!muta.has(k)),ch:out.ch,lv,front,pol:out.pol,lrd:lrOk?lrp.d:0,art,xo:xoFor})}catch(e){out.coppie=[]}}
 out.sub=sub;out.art=art;out.artFew=artFew;out.mode=c.mode;out.softBig=soft?softBig:null;return out}
/* ---------- aumenti sopra i 2 dB di serie e «Aumento fino a 12 dB» (scelta da Esperto, da confermare) ----------
   Protezioni, con e senza lo sblocco (prima solo con lo sblocco: scrivendo 9 in «Aumento max» i bassi profondi salivano di 9 dB, segnalato da Stefano Barucchi):
   tetto per frequenza e sulla somma con la correzione della cassa (CAL.safeCap), nei buchi stretti al massimo i 2 dB di serie, volume generale
   abbassato di quanto si alza, sub compreso (DSP.headroomDb con p.safeBoost). Fino a 2 dB non cambia niente. */
const bigOn=()=>C().bigBoost===true;
// misure fatte dalla 3.22.2 in poi (M.z2) con l'aumento sbloccato: limiti più alti fra 30 e 100 Hz (CAL.tettoAlto)
const alti=()=>bigOn()&&!!(M&&M.z2);
const protOn=()=>{const c=C();return bigOn()||(+c.maxBoost||0)+(INTENS[c.intensity]||INTENS.normal).boost>2};
// quanto alza già la «Correzione della cassa» di quel canale, sulla griglia delle misure
function spkUp(k){const s=A.spkOn&&A.spkOn()&&A.SPK&&A.SPK.r&&A.SPK.r[k];if(!s||!s.corr)return null;const P=RCSpeakerFir.GRID.map((f,i)=>[f,s.corr[i]||0]);return GRID.map(f=>f<P[0][0]||f>P[P.length-1][0]?0:Math.max(0,CAL.interpLog(P,f)))}
// di quanto scende il volume, e quanto alza davvero la correzione calcolata
function bigCut(r){if(!r||!protOn())return 0;const c=C(),ch=Array.from({length:8},()=>({})),fir=Array(8).fill(null);for(const [k,x] of Object.entries(r.ch))if(+k<8){ch[k]={gain:x.trim,peq:c.mode==='peq'?x.peq:[]};fir[k]=c.mode==='peq'?null:x.fir}const sup=(r.art&&r.art.sup||[]).filter(x=>x.ch<8),mm=r.art&&r.art.mimo;if(mm)for(const x of sup)fir[16+x.ch]=mm.fir[x.ch]||null;for(const k of Object.keys(ch))ch[k].xo=+k===3?null:((c.bmx||{})[groupOf(+k)]??null);
 return DSP.headroomDb({safeBoost:true,bassSup:sup,bassMimo:!!mm,ch,bm:{on:!!c.bm.on,xover:c.bm.xover,subGain:(+c.bassTrim||0)-(+c.subOffset||0)}},{layout:A.D.dsp.layout,fs:r.fs,fir})}
function bigUsed(r){let v=0,f=0,k0=null;if(r)for(const [k,x] of Object.entries(r.ch))if(x.corr)x.corr.forEach((y,i)=>{if(y>v){v=y;f=GRID[i];k0=+k}});return{v,f,k:k0}}
// per gli altri programmi il volume non lo abbassa nessuno: i livelli dei file esportati partono già più bassi
const expR=()=>{const h=bigCut(R);return h?{...R,ch:Object.fromEntries(Object.entries(R.ch).map(([k,x])=>[k,{...x,trim:Math.round(((x.trim||0)-h)*10)/10}]))}:R};
const dB1=x=>(Math.round(x*10)/10).toFixed(1).replace('.',window.RC_LANG==='en'?'.':',');
// senza lo sblocco, sopra i 2 dB: stesse protezioni, e si dice quanto scende il volume
const volTop=h=>h+(A.D.dsp.layout[0]==='2'?3:0);   // in stereo c'è anche il margine per i film a più canali (vedi DSP.engineConfig)
function protLine(full){if(bigOn()||!protOn()||!R)return'';const h=volTop(bigCut(R)),u=bigUsed(R);return`<p class="${full?'note':'wzline'}">${TR(`Protezioni attive sugli aumenti. Il volume più alto possibile è −${dB1(h)} dB, per non saturare: sotto quel punto il tuo volume non cambia.`)}${full?' '+TR(`Usati davvero: ${dB1(u.v)} dB${u.v>0.05?` a ${Math.round(u.f)} Hz (${A.LBL[u.k]})`:''}.`)+' '+TR('Limiti: 3 dB sotto i 50 Hz, 6 dB a 60 Hz, 9 dB a 80 Hz, 3 dB negli alti; nei buchi stretti 2 dB.'):''}</p>`}
// Quanto alza davvero una cassa e, se resta sotto la curva voluta, dove manca di più e quale regola la ferma (CAL.fermo)
function mbStop(x){if(!x||!x.corr||!x.src||!x.src.opts)return null;if(x._st)return x._st;let v=0,i=0;x.corr.forEach((y,j)=>{if(y>v){v=y;i=j}});let z=null;try{z=CAL.fermo(x.src.av||x.src.avg,x.src.opts)}catch(e){}
 if(z){const n=GRID.findIndex(f=>f>=z.f-1e-6);z.used=Math.max(0,x.corr[n]||0)}
 return x._st={v,f:GRID[i],mb:+x.src.opts.maxBoost||0,top:v>=.25,stop:z}}
// una riga per L e una per R (più la cassa che alza di più, se è un'altra), in parole semplici
function mbWhy(){if(!R)return'';const c=C(),ks=Object.keys(R.ch).map(Number).filter(k=>k!==3&&k<8&&R.ch[k].corr),q=ks.filter(k=>k<2),u=bigUsed(R);if(u.k!=null&&!q.includes(u.k)&&ks.includes(u.k)&&u.v>Math.max(0,...q.map(k=>(mbStop(R.ch[k])||{v:0}).v))+.3)q.push(u.k);
 const say=k=>{const z=mbStop(R.ch[k]);if(!z)return'';const q=z.stop,f=q?Math.round(q.f):0,n=`<b data-no-i18n>${A.LBL[k]}</b> `+(z.top?TR(`alza fino a ${dB1(z.v)} dB (${Math.round(z.f)} Hz).`):TR('non alza niente.'))+' ';if(!q)return n+TR('Arriva già alla curva.');
  return n+`<span class="mbx" title="${esc(TR(`Per arrivare alla curva a ${f} Hz servirebbero ${dB1(q.need)} dB. Più punti di correzione non cambiano questo limite.`))}">${q.why==='protezione'?(+c.maxBoost>MB0?TR(`A ${f} Hz fermato a ${dB1(q.cap)} dB per protezione, anche con ${String(z.mb).replace('.',',')}.`):TR(`A ${f} Hz fermato a ${dB1(q.cap)} dB per protezione.`)):
   q.why==='scelta'?TR(`A ${f} Hz fermato a ${String(z.mb).replace('.',',')} dB: è il massimo scelto.`):q.why==='bordo'?TR(`A ${f} Hz sale poco: lì comincia la zona corretta.`):q.used>3?TR(`A ${f} Hz fermato a ${dB1(q.used)} dB: il calo è in parte stretto.`):TR(`A ${f} Hz fermato a ${dB1(q.used)} dB: calo stretto, alzare non lo riempie.`)}</span>`};
 return`<ul class="mbw">${q.map(k=>`<li>${say(k)}</li>`).join('')}<li>${TR(`Volume massimo: −${dB1(volTop(bigCut(R)))} dB.`)}</li></ul>${+c.maxBoost>MB0?`<p class="note keep">${alti()?TR('Limiti di protezione con lo sblocco: 3 dB fino a 30 Hz, 6 dB a 40 Hz, 8 dB a 50 Hz, 10 dB a 60 Hz, 12 dB da 80 Hz a 1 kHz, poi meno.'):TR('Limiti di protezione: 3 dB fino a 50 Hz, 6 dB a 60 Hz, 9 dB a 80 Hz, 12 dB da 100 Hz a 1 kHz, poi meno.')}</p>`:''}`}
// i tre pulsanti sempre in vista: 9 e 12 chiedono conferma una volta sola, poi si ricalcola subito
const mbRow=()=>{const c=C(),alt=![6,9,12].includes(+c.maxBoost)||(+c.maxBoost>MB0&&!bigOn());return`<div class="mbr"><span class="mbt">Aumento massimo</span>${alt?`<b class="mbn">${+c.maxBoost>MB0&&!bigOn()?MB0:+c.maxBoost||0} dB</b>`:''}<div class="mbs" role="group" aria-label="Aumento massimo">${[[6,'normale, va bene per quasi tutti'],[9,'casse robuste, a volume moderato'],[12,'solo da vicino e con molta riserva']].map(([k,d])=>{const on=+c.maxBoost===k&&(k<=MB0||bigOn());return`<button data-c="mbq" data-v="${k}" class="${on?'act':''}" aria-pressed="${on}" title="${d}">${k} dB</button>`}).join('')}</div></div>`};
function bigBox(){const c=C();if(!bigOn())return`<div class="bigb">${protLine(true)}</div>`;
 const u=bigUsed(R),h=volTop(bigCut(R));return`<div class="bigb on"><p class="keep"><b>⚠ Aumento oltre 6 dB: parti a volume basso.</b> ${TR(`Usati davvero: ${dB1(u.v)} dB${u.v>0.05?` a ${Math.round(u.f)} Hz (${A.LBL[u.k]})`:''}. Il volume più alto possibile è −${dB1(h)} dB.`)}</p>
  <p class="note"${alti()?' hidden':''}>Limiti fissi: 3 dB sotto i 50 Hz, 6 dB a 60 Hz, 9 dB a 80 Hz, 12 dB da 100 Hz a 1 kHz, poi sempre meno fino a 3 dB negli alti. Valgono per la somma di tutti i filtri. Un buco stretto da solo sale al massimo di 2 dB; due vicini possono salire di più.</p>
  <button class="sm" data-c="bigoff">Torna ai limiti normali</button></div>`}
// Sopra i 6 dB si sceglie apposta: l'avviso si legge una volta sola (D.bigOk), poi la scelta resta di ogni banco. v = valore chiesto; senza v si sblocca soltanto
let bigV=null;
function bigAsk(v){bigV=v>MB0?Math.min(CAL.SAFE_MAX,v):null;const m=document.getElementById('modal');document.getElementById('mbox').innerHTML=`<h3>Aumento oltre 6 dB: leggi prima</h3><ul class="adyl"><li><b>Attenzione al livello sonoro: casse e amplificatore lavorano molto più forte.</b> 6 dB chiedono 4 volte la potenza, 9 dB 8 volte, 12 dB 16 volte. A volume alto possono distorcere o rovinarsi.</li><li><b>Parti a volume basso</b> e alza poco alla volta. Se ascolti da vicino le casse fanno meno fatica; a 3 metri molta di più.</li><li><b>Il volume massimo scende da solo</b> di quanto la correzione alza, sub compreso, per non distorcere.</li><li><b>I cali larghi dei bassi si alzano fino al limite:</b> senza lo sblocco il programma si ferma prima. Il valore lo scegli tu in «Aumento max».</li>${M&&M.z2?'<li><b>Protezioni sempre attive, ma nei bassi più larghe:</b> 6 dB a 40 Hz, 8 a 50, 10 a 60 e 12 da 80 Hz; 3 dB sotto i 30 Hz e negli alti. Gli altoparlanti si muovono molto di più: solo se ascolti da vicino e hanno riserva.</li>':'<li><b>Protezioni sempre attive:</b> massimo 3 dB sotto i 50 Hz e negli alti, 6 dB a 60 Hz, limite sulla somma dei filtri, un buco stretto da solo sale al massimo di 2 dB, due vicini possono salire di più.</li>'}<li>Se senti distorsione, colpi secchi o fruscii, abbassa subito e torna ai limiti normali.</li></ul><div class="row" style="justify-content:flex-end;margin-bottom:0"><button data-a="news-ok">Torna indietro</button><button class="big" data-c="bigon">Ho capito, continua</button></div>`;m.hidden=false;setTimeout(()=>{const b=document.querySelector('#mbox [data-a="news-ok"]');if(b)b.focus()},50)}
// scelta dell'aumento massimo: fino a 6 dB subito, oltre solo dopo l'avviso (una volta) e con lo sblocco del banco
// scelto = premuto apposta «9 dB» o «12 dB»: anche se il banco (della 3.21.0) aveva già quel numero senza lo sblocco
function setMb(v,scelto){const c=C();v=clamp(v,0,CAL.SAFE_MAX);if(v>MB0&&!bigOn()&&(scelto||v!==c.maxBoost)){if(!A.D.bigOk){bigAsk(v);return false}c.mbPrev=Math.min(MB0,c.maxBoost);c.bigBoost=true}
 if(v<=MB0&&bigOn()){delete c.bigBoost;delete c.mbPrev}c.maxBoost=v;return true}
function scheduleCalc(chs){clearTimeout(recalcT);recalcT=setTimeout(async()=>{msg='Ricalcolo…';paintFil();await sleep(20);R=compute(chs&&R?chs:null);msg='';render()},120)}

/* ---------- misure importate da REW ---------- */
// «7 casse e 1 sub»: quante ne contiene un elenco di canali
const nCasse=ks=>{const a=ks.filter(k=>k!==3&&k<8).length,b=ks.length-a,x=a===1?'1 cassa':a+' casse';return a&&b?x+' e '+b+' sub':a?x:b+' sub'};
const chOf=m=>[...new Set((m&&m.positions||[]).flatMap(p=>p?Object.keys(p.ch).map(Number):[]))];
// dopo una lettura: cosa c'è, cosa manca, cosa fare adesso
function letto(saltate,timing,bad){const c=C(),ks=chOf(M),n=measured().length,tot=ARR[arrBase(c.arr)].pts.length,miss=[],no=chans().filter(k=>!ks.includes(k)&&!(c.excl||[]).includes(k)),P=M.positions;
 if(M.layout&&M.layout!==A.D.dsp.layout)miss.push('Il file è di un impianto '+M.layout+', il tuo è '+A.D.dsp.layout+': si usano solo le casse che hai anche tu.');
 if(no.length)miss.push('Nessuna misura per: '+no.map(k=>A.LBL[k]||'Sub '+(k-6)).join(', ')+'. Restano senza correzione.');
 for(const k of ks){const L=P.map((p,i)=>p&&!p.ch[k]?i+1:0).filter(Boolean);if(L.length)miss.push(`${A.LBL[k]||'Sub '+(k-6)}: manca nei punti ${L.join(', ')}`)}
 const low=P.reduce((a,p)=>a+(p?Object.values(p.ch).filter(x=>x.snr!=null&&x.snr<25).length:0),0);if(low)miss.push(`Misure con poco segnale: ${low}. Se puoi, rifalle a volume più alto.`);
 if(timing===false)miss.push('Senza riferimento di tempo: i ritardi restano a 0. In REW usa il riferimento acustico, oppure scrivi le distanze nella pagina DSP.');
 if(saltate)miss.push(`Misure saltate perché senza risposta all'impulso: ${saltate}`);
 if(bad&&bad.length)miss.push('File che non si leggono: '+bad.slice(0,5).join(', ')+(bad.length>5?'…':''));
 return{t:'Fatto: '+nCasse(ks),x:[`Punti letti: ${n} su ${tot}`+(n<tot?', bastano':'')],miss,then:'Adesso premi «Avanti: ascolta»: RoomCurve calcola la correzione.'}}
async function importIrs(items,opt){const c=C(),fs=items[0].fs;const cal=opt.cal?c.mics[0].pts:null,LV=window.RCLavoro;let nI=0;
 M={v:2,fs,layout:A.D.dsp.layout,arr:arrKey(),positions:[],src:'REW',...(opt.timing?{lp:1}:{})};newBase();
 const byPt={};for(const it of items){await LV.passo(`Preparo la misura ${++nI} di ${items.length}`,nI,items.length*2);(byPt[it.pt]=byPt[it.pt]||[]).push({...it,ir:DSP.resampleIr(it.ir,it.fs,fs),t0:it.t0||0})}
 for(const [pt,list] of Object.entries(byPt)){const pos={ch:{},mic:0,date:new Date().toISOString(),src:'REW'};
  const on=list.map(it=>({it,o:CAL.onset(it.ir,fs)})),t00=Math.min(...on.map(({it,o})=>it.t0+Math.max(0,o.onset-Math.round(fs*0.002))/fs));   // inizio comune del punto: la fase di ogni cassa va riferita a questo
  for(const {it,o} of on){await LV.passo(`Calcolo la risposta ${++nI-items.length} di ${items.length}`,nI,items.length*2);const st=Math.max(0,o.onset-Math.round(fs*0.002));const res=CAL.response(it.ir,fs,st);
   let n=0,cnt=0;for(let j=Math.min(it.ir.length-1,o.peak+Math.round(fs*0.6));j<Math.min(it.ir.length,o.peak+Math.round(fs*0.9));j++){n+=it.ir[j]*it.ir[j];cnt++}
   const snr=cnt?Math.round(20*Math.log10(o.amp/Math.sqrt(n/cnt+1e-30))):40;
   const mag=res.mag.map((v,i)=>v-(cal?CAL.interpLog(cal,GRID[i]):0)),sc=1e3;
   const a=Math.max(0,o.onset-Math.round(fs*0.02)),seg=it.ir.slice(a,a+Math.round(fs*IR_MS/1000));
   // senza riferimento di tempo i ritardi non si possono misurare: tutti i canali arrivano insieme (usa le distanze nella pagina DSP)
   pos.ch[it.ch]={mag:r3(mag),re:r3(res.re.map(v=>v*sc)),im:r3(res.im.map(v=>v*sc)),arr:opt.timing?it.t0+o.onset/fs:0.01,snr:Math.min(99,Math.max(0,snr)),ir:CAL.irEnc(Float32Array.from(seg))};
   // con il riferimento di tempo anche la fase deve contenere il ritardo vero (come nelle misure di RoomCurve): prima ogni risposta
   // partiva dal proprio arrivo e il sub si allineava come se arrivasse insieme alle casse
   if(opt.timing)shiftResp(pos.ch[it.ch],-(it.t0+st/fs-t00))}
  M.positions[+pt]=pos}
 M.date=new Date().toISOString();await saveM();R=null;
 msg=`${items.length} misure importate da REW${opt.timing?'':': senza riferimento di tempo i ritardi restano a 0, impostali con le distanze nella pagina DSP'}.`;LV.esito(letto(opt.saltate||0,!!opt.timing,opt.bad))}

/* ---------- esportazione in un banco (preset del DSP) ---------- */
/* ---------- backup automatico: prima di sovrascrivere un banco ne tiene una copia (ultime 10) ---------- */
async function backupPreset(p,slot){const D=A.D,id='bk'+A.uid(),cp=A.plainPreset(p);cp.id=id;
 if(p.useFir){const f=await A.loadFirOf(p);await A.saveFir(id,f)}let cal=null;try{cal=await A.X.loadBlob('cal-'+p.id+'.json')}catch(e){}
 D.backups.unshift({id,date:new Date().toISOString(),slot,name:p.name,score:p.calib&&p.calib.summary?p.calib.summary.scoreAfter:null,preset:cp,cal});
 for(const b of D.backups.splice(10))await A.X.saveBlob('fir-'+b.id+'.json','')}
async function restoreBackup(i){const D=A.D,c=C(),b=D.backups[i];if(!b)return;const n=b.slot||0,cur=c.slots[n]&&D.dsp.presets.find(p=>p.id===c.slots[n].id);
 if(cur)await backupPreset(cur,n);const p=DSP.normPreset(JSON.parse(JSON.stringify(b.preset)));p.id=A.uid();
 if(p.useFir){await A.saveFir(p.id,await A.loadFir(b.id))}
 if(cur){Object.assign(cur,p,{id:cur.id,slotCurve:p.slotCurve||null});if(!p.safeBoost)delete cur.safeBoost;if(!p.tetto)delete cur.tetto;if(!p.suono)delete cur.suono;if(!p.subTrim)delete cur.subTrim}else D.dsp.presets.push(p);const id=cur?cur.id:p.id;if(cur&&p.useFir)await A.saveFir(cur.id,await A.loadFir(b.id));
 c.slots[n]={id,name:p.name,date:(p.calib&&p.calib.date)||b.date};if(!p.useFir)await A.saveFir(id,null);if(b.cal!=null)await A.X.saveBlob('cal-'+id+'.json',b.cal);A.setPreset(id,'backup');await A.applyDSP();A.toast('Ripristinata la versione del '+new Date(b.date).toLocaleString()+' nel banco '+(n+1));render()}
// Use the slot snapshot, never the measurements currently open in the wizard.
// This scope must stay synchronous: restore the wizard and its MIMO cache before returning.
// Curva di ascolto di un banco, con EQ o con filtri FIR (quindi anche per le calibrazioni fatte in Semplice): si rifà il calcolo della calibrazione con la curva scelta
window.__slotCurveCalc=(data,key,p,orig)=>{
 if(busy||slotChoices||!data||!data.c||!data.M||data.M.layout!==A.D.dsp.layout||!data.c.groups||(data.c.art&&data.c.art.mode==='perch'))return null;
 const prev={M,mimoKey,mimoRes,R};
 try{
  slotChoices=JSON.parse(JSON.stringify(data.c));M=data.M;mimoKey='';mimoRes=null;
  // ritardi e polarità calcolati con la curva di partenza: servono a riconoscere i ritocchi fatti a mano (selectSlotTarget in app.js)
  if(!orig){R=compute();if(R){const q0=DSP.normPreset(JSON.parse(JSON.stringify(p)));calCore(q0);orig={};for(const k of Object.keys(R.ch))if(+k<8)orig[k]={delay:q0.ch[k].delay||0,inv:!!q0.ch[k].inv}}mimoKey='';mimoRes=null}
  for(const g of Object.values(slotChoices.groups)){g.base=key;g.pts=CAL.targetPts(key)}
  R=compute();if(!R)return null;
  const q=DSP.normPreset(JSON.parse(JSON.stringify(p))),fir=calCore(q),ch={};calSeal(q);
  for(const k of Object.keys(R.ch))if(+k<8){const x=q.ch[k];ch[k]={gain:x.gain,peq:x.peq,delay:x.delay,inv:x.inv}}
  return{fir,v:{ch,summary:q.calib.summary,eqLevel:q.calib.eqLevel,rest:{bassSup:q.bassSup,subs:q.subs,subOwn:q.subOwn,bassMimo:q.bassMimo}},full:q,orig};
 }finally{slotChoices=null;M=prev.M;mimoKey=prev.mimoKey;mimoRes=prev.mimoRes;R=prev.R}
};
// dal calcolo (R) al preset: livelli, ritardi, EQ, FIR, bassi. La stessa strada per salvare, per provare prima di salvare e per le curve di ascolto dei banchi
function calName(n,old){const c=C(),tn=(CAL.TARGETS[c.groups.fr.base]||{name:'Curva personalizzata'}).name.split(' (')[0],Tr=window.RC_tr||(z=>z);
 const own=(c.slotNames||{})[n]||(old&&!/^(?:Slot|Banco|Bank|Platz) \d+ · /.test(old.name)?old.name:'');return own||`Slot ${n+1} · ${Tr(tn)}${c.mode==='mix'?' · '+Tr('fase mista'):c.mode==='fir'?' · '+Tr('fase minima'):c.mode==='lin'?' · '+Tr('fase lineare'):' · EQ'}`}   // nella lingua dell'interfaccia
function calCore(p){const c=C();
 const fir=Array(29).fill(null);for(let k=0;k<8;k++){const r=R.ch[k];const ch=p.ch[k];if(!r){fir[k]=null;continue}
  ch.gain=r.trim;ch.delay=r.delay;ch.dist=null;ch.inv=!!r.inv;ch.peq=c.mode==='peq'?r.peq.map(f=>({...f})):[];ch.geq=null;fir[k]=c.mode==='peq'?null:r.fir}
 // cassa girata da RoomCurve: il calcolo la vede già girata, ma il motore gira solo il suo canale e non l'aiuto che dà al sub. Prima quindi aiutava al contrario (3.24.0–3.25.0)
 const gir=new Set(R.girate||[]);
 p.bassSup=R.art&&R.art.sup?R.art.sup.filter(x=>x.ch<8).map(x=>gir.has(x.ch)?{...x,inv:!x.inv}:{...x}):[];
 const cs=C().subs||{n:1};p.subs=R.art&&R.art.subs&&R.art.subs.length?{n:R.art.subs.length+1,list:R.art.subs.map(k=>{const x=(R.art.sup||[]).find(s=>s.ch===k)||{gainDb:0,delayMs:R.art.own||0,inv:false};return{out:+cs.out[k-8],gainDb:x.gainDb,delayMs:x.delayMs,inv:x.inv}})}:{n:1,list:[]};
 p.subOwn=R.art&&R.art.sup&&R.art.sup.length?R.art.own||0:0;
 p.useFir=c.mode!=='peq'||!!(R.art&&R.art.mimo);if(R.art&&R.art.mimo){for(const x of R.art.sup){const h=R.art.mimo.fir[x.ch]||null;fir[16+x.ch]=h&&gir.has(x.ch)?h.map(v=>-v):h}p.bassMimo=true}else p.bassMimo=false;p.noSub=A.chList().includes(3)&&(c.excl||[]).includes(3);p.bm={...p.bm,on:!!c.bm.on&&!p.noSub,xover:c.bm.xover,lfeTrim:+c.subOffset||0,subGain:(+c.bassTrim||0)-(+c.subOffset||0)};for(let k=0;k<8;k++)p.ch[k].xo=k===3?null:((c.bmx||{})[groupOf(k)]??null);
 p.artch=null;delete p.lvlTrim;   // nuova calibrazione: il vecchio pareggio di livello non vale più
 return fir}
function calSeal(p){const c=C();p.suono=2;
 p.spk=RCSpeakerFir.measKey(M)||'';if(p.geo)p.geo=false;p.firFs=R.fs;p.calib={date:new Date().toISOString(),meas:(M&&M.date)||'',fs:R.fs,target:c.groups.fr.base,mode:c.mode,positions:measured().length,bassFew:!!R.artFew,arr:c.arr,latencyMs:R.preOff?0:c.mode==='mix'?Math.round(c.pre/R.fs*1000):c.mode==='lin'?Math.round(LINTAPS(R.fs)/2/R.fs*1000):0,summary:CAL.summary(R),warn:[...new Set((R.warn||[]).map(String))].slice(0,20).map(x=>x.slice(0,400))};
 // copia dei valori calcolati: dalla pagina DSP si possono ripristinare dopo le prove a mano
 // Prima/Dopo alla pari: quanto la correzione (filtri e livelli) cambia il volume percepito, su tutta la banda
 p.calib.eqLevel=Math.round(CAL.loudDiff(R,[0,1,2,4,5,6,7].filter(k=>R.ch[k]))*10)/10;p.calib.eqLevelV=2;
 p.calibOrig=JSON.parse(JSON.stringify({ch:p.ch,bm:p.bm,subs:p.subs||null,bassSup:p.bassSup||null,bassMimo:!!p.bassMimo,bassCoord:p.bassCoord||null,calChoice:p.calChoice||null,artch:p.artch||null,upmix:p.upmix,listen:p.listen||null,noSub:!!p.noSub,useFir:!!p.useFir,...(p.safeBoost?{safeBoost:true}:{})}));}
async function calBuild(p,n,old){const c=C();p.name=calName(n,old);const fir=calCore(p);
 if(c.art.mode==='perch'){A.toast('Calcolo dei bassi per canale… (qualche secondo)');await new Promise(r=>setTimeout(r,60));
  let a;try{a=artPerCh(p,fir)}catch(e){a={err:'Calcolo dei bassi per canale non riuscito: '+e.message}}
  if(a.art){p.artch=a.art;p.bassSup=[];p.subOwn=0;p.bassMimo=false;for(const x of [16,17,18,19,20,21,22,23,24,25,26,27,28])fir[x]=null;p.useFir=c.mode!=='peq'}
  c.artMsg=a.err||null;c.artStats=a.art?a.art.stats:a.stats||null}
 calSeal(p);return fir}
function calBase(old){const c=C(),base=old||A.curPreset(),p=DSP.normPreset(JSON.parse(JSON.stringify(base)));p.listen=old&&old.listen?JSON.parse(JSON.stringify(old.listen)):A.listenSnapshot();p.bassCoord=A.bassCoordOf({bassCoord:c.art});p.calChoice=A.calChoiceOf({calChoice:c,bassCoord:p.bassCoord});p.bassSup=[];p.bassMimo=false;p.artch=null;p.subs={n:1,list:[]};p.subOwn=0;p.limiter={...p.limiter,on:false,auto:false};p.tetto=true;if(protOn())p.safeBoost=true;else delete p.safeBoost;return p}   // ogni nuova calibrazione parte con limitatore e margine automatico spenti (si accendono a mano in DSP)
async function exportSlot(n){
 R=R||compute();await tryStop();if(!R){A.toast('Fai prima almeno una misura');return}
 const D=A.D,c=C(),old=c.slots[n]&&D.dsp.presets.find(p=>p.id===c.slots[n].id);
 if(old&&old.calib)await backupPreset(old,n);
 const p=calBase(old);if(!old)p.id=A.uid();
 p.slotCurve=null;p.subTrim={};
 await window.RCLavoro.passo('Preparo i filtri di ogni cassa');const fir=await calBuild(p,n,old);await window.RCLavoro.passo('Salvo e accendo la correzione');
 if(!old)D.dsp.presets.push(p);else{Object.assign(old,p);if(!p.safeBoost)delete old.safeBoost;if(!p.tetto)delete old.tetto}
 c.slots[n]={id:p.id,name:p.name,date:p.calib.date};c.sourceSlotId=p.id;c.savedKey=calKey();delete c.saveTo;A.setPreset(p.id,'slot '+(n+1));
 if(p.useFir)await A.saveFir(p.id,fir);else await A.saveFir(p.id,null);
 // 3.12: misure e scelte della calibrazione restano con il banco, così si può riaprire e modificare senza misurare di nuovo
 try{const keep={};for(const [k,v] of Object.entries(c))if(!['slots','slotNames','justSaved','step','classic','seen','check','artMsg','artStats'].includes(k))keep[k]=v;
  await A.X.saveBlob('cal-'+p.id+'.json',JSON.stringify({v:1,date:p.calib.date,M,c:JSON.parse(JSON.stringify(keep))}));p.calib.hasData=true}catch(e){p.calib.hasData=false}
 {const sm=p.calib.summary;if(sm){D.history.push({date:p.calib.date,kind:'cal',score:sm.scoreAfter,before:sm.scoreBefore,name:p.name});if(D.history.length>60)D.history.splice(0,D.history.length-60)}}
 if(!A.D.starAsked){A.D.starAsked=true;setTimeout(()=>A.toast('Se RoomCurve ti è utile, una ⭐ su GitHub aiuta altre persone a trovarlo (Aiuto › Lascia una stella). Grazie!'),6000)}
 // dopo Salva e attiva la correzione parte da sola: DSP acceso, FIR acceso, motore avviato se è pronto
 c.savedKey=calKey();D.dsp.on=true;D.dsp.firOff=false;c.justSaved={n,date:Date.now()};   // una prova non salvata nel Sinottico non deve coprire la calibrazione appena fatta
 A.save();await A.applyDSP();if(A.E&&!A.E.running&&(A.camMode()||(D.eng.in&&(directDriver()||D.eng.out))))try{A.startEngine()}catch(e){}A.ev('info','Calibrazione esportata nel banco '+(n+1));window.RCLavoro.esito({t:'Fatto: correzione salvata nel banco '+(n+1)+' e attiva',x:[A.calNm(p.name),nCasse(chOf(M))+' · Punti: '+measured().length],miss:(c.mics[0]&&c.mics[0].pts)||(M&&M.src==='REW')?[]:['Manca il file di calibrazione del microfono: la correzione è affidabile solo nei bassi.'],then:A.E.running||A.camMode()||D.eng.in&&D.eng.out?'Adesso metti la tua musica: volume e curve di ascolto sono nella pagina Volume.':'Adesso premi «Avvia l\'audio» per sentirla.'});render()}
// intensità della correzione: «Delicata» = ritocco (curva naturale, solo tagli, livelli e ritardi come sono),
// «Normale» segue la curva fino al limite, «Decisa» tutta la banda con 1 dB in più di aumento e 3 dB in più di taglio
const INTENS={soft:{boost:0,cut:0,nat:true,dz:1},normal:{boost:0,cut:0,dz:1},strong:{boost:1,cut:3,full:true,dz:0.5}};
// carica-worker.js: prova di calcolo di un file prima di aprirlo. Lì non c'è nessuna pagina: il resto non serve
if(typeof document==='undefined'){
 window.provaCalcolo=(m,choices)=>{M=m;slotChoices=choices;R=null;mimoKey='';mimoRes=null;R=compute();return R};
  // A worker owns its measurement snapshot and never reaches the UI or loadM().
 window.solveCrossover=(measurement,choices,preset,cache=null)=>{
  M=measurement;slotChoices=choices;R=null;mimoKey='';mimoRes=null;
  crossoverCache=cache;
  try{R=compute()}finally{crossoverCache=null}
  if(!R||!R.ch[3])throw Error('Incomplete bass measurements');
  const p=DSP.normPreset(preset);
  if(protOn())p.safeBoost=true;else delete p.safeBoost;
  const fir=calCore(p);
  p.suono=2;
  return {result:R,preset:p,fir};
 };
 return;
}
// bassi per canale: scelta, sub indipendenti per lato e risultato dell'ultimo calcolo
function cleanSupport(c,mode){
 const all=A.chList();
 c.art.exclude=RCArtMatrix.exclusions(c.art,all.filter(k=>k===3||xoFor(k)!=='large'),[3,...extraSubs()],all,mode);
 c.artStats=null;c.artMsg=null;A.syncBassCoord()
}
function artChBox(){const c=C(),xs=extraSubs(),subs=[3,...xs],NM=k=>k===3?'Sub 1':'Sub '+(k-6);
 const st=c.artStats?Object.entries(c.artStats).map(([j,x])=>`<li>${esc(NAMES[j])}: ${x.used?`differenza tra i posti ${x.before.sdSeats.toFixed(1)} → ${x.after.sdSeats.toFixed(1)} dB, rimbombo ${Math.round(x.before.edt)} → ${Math.round(x.after.edt)} ms`:'nessun miglioramento, resta come prima'}</li>`).join(''):'';
 return`<div class="artch"><label class="lbl">Come escono i bassi</label><select data-v="artmode"><option value="sum"${c.art.mode!=='perch'?' selected':''}>Somma di tutti i canali al sub (classico)</option><option value="perch"${c.art.mode==='perch'?' selected':''}>Per canale (sperimentale)</option></select>
 ${c.art.mode==='perch'?`<p class="note">Ogni canale porta i suoi bassi a tutti i sub${c.art.on?' e alle casse scelte qui sotto':''}, ognuno con un filtro calcolato sulle misure di tutti i punti: bassi più uguali tra i posti, senza allungare il rimbombo (dove può lo accorcia). Parte dai bassi coordinati classici e si tiene solo se è meglio. Si calcola quando salvi nel banco (qualche secondo). Funziona con il motore di RoomCurve e con CamillaDSP. I risultati dipendono molto dalla stanza e da quanti posti misuri, meglio se distanti: confronta sempre con Prima/Dopo.</p><p class="note keep">Aggiunge circa 45 ms di ritardo a tutto l'audio (se serve, sposta l'audio nel lettore video).</p>
 ${subs.length>1?`<label class="chk"><input type="checkbox" data-v="artst"${c.art.stereo?' checked':''}> Sub indipendenti: i canali di sinistra usano solo i sub a sinistra, quelli di destra solo i sub a destra</label>${c.art.stereo?`<div class="xog">${subs.map(k=>`<span>${NM(k)}</span><select data-side="${k}">${[['C','Al centro (tutti i canali)'],['L','A sinistra'],['R','A destra']].map(([v,n])=>`<option value="${v}"${((c.art.sides||{})[k]||'C')===v?' selected':''}>${n}</option>`).join('')}</select>`).join('')}</div><p class="note">Centrale e LFE vanno sempre a tutti i sub.</p>`:''}`:''}
 ${RCArtMatrix.table(c.art,A.chList().filter(k=>k===3||xoFor(k)!=='large'),subs,k=>k===3?'LFE':k>=8?NM(k):NAMES[k],true,A.chList())}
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
 const allowed=(j,s)=>RCArtMatrix.allowed(c.art,j,s,mainsOut,subs);
 // sub indipendenti: un canale che usa solo una parte dei sub parte con quei sub più forti, così il livello dei bassi resta uguale
 const kSide=j=>{const n=subs.filter(s=>allowed(j,s)).length;return n?Math.sqrt(subs.length/n):1};
 const sg=Math.pow(10,(+p.bm.subGain||0)/20),own=+p.subOwn||0,sx=Object.fromEntries((DSP.subsOf(p)||[]).map(x=>[x.ch,x]));
 // si parte dai bassi coordinati di sempre, se ci sono (casse di supporto con livello, ritardo e filtri già calcolati): il risultato non può essere peggiore
 const sup=(p.bassSup||[]).filter(x=>mainsOut.includes(x.ch)),supC=new Map(),supH=(s,f)=>{const h=p.bassMimo&&fir[16+s];if(!h)return null;const key=s+'_'+f;let v=supC.get(key);if(!v){let re=0,im=0;const w=2*Math.PI*f/fs;for(let n=0;n<h.length;n++){const x=h[n];if(x){re+=x*Math.cos(w*n);im-=x*Math.sin(w*n)}}supC.set(key,v=[re,im])}return v};
 const sub0=(j,s,f)=>{if(!allowed(j,s))return[0,0];const g=(j===3?1:sg)*kSide(j);if(s===3)return mul([g,0],mul(chain(3,f),ex(f,xs.length||sup.length?own:0)));const x=sx[s];if(s>=8&&x)return mul(mul([g,0],chain(3,f)),supH(s,f)||mul([Math.pow(10,x.gainDb/20)*(x.inv?-1:1),0],ex(f,x.delayMs)));const y=sup.find(q=>q.ch===s);if(y)return mul(mul([g,0],chain(3,f)),mul(DSP.biquadH(DSP.biquadCoefs('highpass',+y.hp||40,DSP.BW_DB,0,fs),f,fs),supH(s,f)||mul([Math.pow(10,(+y.gainDb||0)/20)*(y.inv?-1:1),0],ex(f,+y.delayMs||0))));return[0,0]};

 const r=CAL.artPerChannel(P,{fs,sources,outs,allowed,isSub,xoOf:j=>typeof p.ch[j].xo==='number'?p.ch[j].xo:p.bm.xover,lfeLpf:p.bm.lfeLpf||120,chain,sub0,delayOf:j=>+p.ch[j].delay||0,hpProt:+c.art.hp||40,intero:!!M.bz,mainLim:s=>1.41*Math.pow(10,(+p.ch[s].gain||0)/20)});
 if(!r)return{err:'Mancano le risposte all\'impulso di alcune misure: rifai le misure con la versione attuale.'};
 if(!Object.values(r.stats).some(x=>x.used))return{err:'Con queste misure i bassi per canale non migliorano: resta la gestione dei bassi di sempre.',stats:r.stats};
 const taps={};for(const [j,t] of Object.entries(r.taps)){taps[j]={};/* anche i canali non migliorati: tengono il percorso di sempre verso i sub */for(const [s,v] of Object.entries(t)){if(v.some(x=>Math.abs(x)>1e-7))taps[j][s]=Array.from(v,x=>Math.round(x*1e8)/1e8)}}
 return{art:{fs,dec:r.dec,dly:r.dly,latMs:r.latMs,taps,stats:r.stats,stereo:!!c.art.stereo}}}
function useSlot(n){const s=C().slots[n];if(!s||!A.D.dsp.presets.some(p=>p.id===s.id)){A.toast('Banco vuoto');return}A.setPreset(s.id,'slot '+(n+1));A.toast('In uso: '+A.calNm(slotName(n)));render()}

/* ---------- disegni ---------- */
const V3={mode:'3d',yaw:145,pitch:24};let dragMoved=false;
// il punto giallo è uno solo: quello da misurare adesso (in Posizione il primo che manca)
function seatInner(sel){const c=C(),same=M&&(!M.arr||M.arr===arrKey()),done=same?measured():[],cur=c.step==='mis'?(rewIn()?-1:c.cur):ARR[c.arr].pts.findIndex((_,i)=>!done.includes(i));
 return window.RCArt.seat3d(ARR[c.arr].seat,ARR[c.arr].pts,{cur:cur<0?null:cur,done,sel,yaw:V3.yaw,pitch:V3.pitch})}
function seatSvg(sel){const b=(k,l,y,p)=>`<button class="sm${(k==='art'?V3.mode==='art':V3.mode==='3d'&&V3.yaw===y&&V3.pitch===p)?' act':''}" data-c="v3" data-m="${k}"${y!=null?` data-y="${y}" data-p="${p}"`:''}>${l}</button>`;
 return`<div class="svb">${b('3d','3D',145,24)}${b('3d','Da dietro',180,55)}${b('3d','Dallo schermo',0,8)}${b('3d','Di lato',-90,8)}${b('3d','Dall\'alto',180,90)}<span class="note xp" style="margin:0">${V3.mode==='3d'?'trascina per ruotare':''}</span></div><div class="seatz${seatBig?' big':''}" id="seatZ"><div id="seatBox" data-sel="${sel??''}">${seatInner(sel)}</div><p class="note seathint" id="seatHint">${seatHint()}</p></div>`}
// 3.16.11: doppio clic ingrandisce il disegno della poltrona (resta cliccabile e girevole), un clic lo riporta piccolo
let seatBig=false;
const seatHint=()=>seatBig?'Un clic per rimpicciolire il disegno':'Doppio clic sul disegno per ingrandirlo';
function seatSize(big){seatBig=big;const z=$('#seatZ');if(!z)return;z.classList.toggle('big',big);const h=$('#seatHint');if(h)h.textContent=seatHint()}
// mentre si gira il disegno resta lo stesso elemento e cambia solo quello che c'è dentro: tiene la grandezza che gli ha dato la pagina
// (prima si ricreava a ogni movimento, tornava piccolo e la pagina lo ringrandiva: scattava e sembrava bloccato)
function seatTurn(box,h){const old=box.querySelector('svg'),t=document.createElement('div');t.innerHTML=h;const nw=t.querySelector('svg');if(!old||!nw||t.children.length!==1||box.children.length!==1){box.innerHTML=h;return}
 for(const a of [...nw.attributes])if(a.name!=='style'&&old.getAttribute(a.name)!==a.value)old.setAttribute(a.name,a.value);old.innerHTML=nw.innerHTML}
function bindSeat(){const box=$('#seatBox');if(!box)return;let st=null,raf=0;const z=$('#seatZ');
 if(z){z.ondblclick=e=>{if(seatBig||e.target.closest('[data-c]'))return;e.preventDefault();seatSize(true)};
  z.onclick=e=>{if(!seatBig||dragMoved||e.target.closest('[data-c]'))return;seatSize(false)}}
 box.onpointerdown=e=>{if(V3.mode!=='3d')return;st={x:e.clientX,y:e.clientY,yaw:V3.yaw,pitch:V3.pitch,m:false};dragMoved=false};
 box.onpointermove=e=>{if(!st)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;if(!st.m&&Math.hypot(dx,dy)<5)return;if(!st.m){st.m=true;try{box.setPointerCapture(e.pointerId)}catch(_){}}
  V3.yaw=Math.round(st.yaw-dx*0.5);V3.pitch=clamp(Math.round(st.pitch-dy*0.4),0,90);dragMoved=true;
  if(!raf)raf=requestAnimationFrame(()=>{raf=0;const s2=box.dataset.sel;seatTurn(box,seatInner(s2===''?null:+s2))})};
 box.onpointerup=box.onpointercancel=()=>{if(st&&st.m){document.querySelectorAll('.svb [data-c="v3"]').forEach(x=>x.classList.remove('act'))}st=null;setTimeout(()=>{dragMoved=false},50)}}
function ptText(i){const [x,y,z,meta]=ARR[C().arr].pts[i]||[0,0,0];
 if(meta)return(i===0?'Posto di riferimento: ':'')+`Fila ${meta.r}, posto ${meta.s}`+' (file contate dallo schermo, posti da sinistra guardando lo schermo). Microfono su asta puntato al soffitto, circa 45 cm sopra lo schienale.';
 if(i===0)return'Punto principale: la testa di chi guarda, all\'altezza delle orecchie.';
 const cm=v=>Math.round(Math.abs(v)*100)+' cm',p=[];if(x)p.push(cm(x)+(x<0?' a sinistra':' a destra'));if(y)p.push(cm(y)+(y<0?' più avanti (verso lo schermo)':' più indietro'));p.push(z?cm(z)+(z>0?' più in alto':' più in basso'):'stessa altezza');
 return'Rispetto al punto 1: '+p.join(', ')+'.'+(x?' Destra e sinistra come le vedi seduto, guardando lo schermo.':'')}

/* ---------- grafico interattivo (curve e filtri) ---------- */
const FMIN=20,FMAX=20000;
function gx(f,w){return GL+(Math.log10(f/FMIN)/Math.log10(FMAX/FMIN))*(w-GW)}
function fx(x,w){return FMIN*Math.pow(FMAX/FMIN,clamp((x-GL)/(w-GW),0,1))}
function drawFil(){const cv=$('#cfGraph');if(!cv)return;const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const c=C(),grp=c.groups[c.same&&selG!=='sub'?'fr':selG],ks=cgFind(selG).ch.filter(k=>R&&R.ch[k]);
 // canali del gruppo allineati al livello del primo (la differenza di livello la corregge il volume del canale)
 const i1k=GRID.findIndex(f=>f>=1000),sh={};for(const k of ks)sh[k]=ks.length>1&&R.ch[k].target&&R.ch[ks[0]].target?R.ch[ks[0]].target[i1k]-R.ch[k].target[i1k]:0;const S=(a,k)=>sh[k]?a.map(v=>v+sh[k]):a;
 let lo=Infinity,hi=-Infinity;for(const k of ks)S(R.ch[k].meas,k).forEach((v,i)=>{if(GRID[i]>25&&GRID[i]<16000){lo=Math.min(lo,v);hi=Math.max(hi,v)}});
 if(!isFinite(lo)){lo=-20;hi=10}const ymax=Math.ceil((hi+6)/5)*5,ymin=Math.max(ymax-60,Math.floor((lo-8)/5)*5);
 const gy=db=>12+(ymax-db)/(ymax-ymin)*(h-40),dy=y=>ymax-(y-12)/(h-40)*(ymax-ymin);gbox={w,h,gy,dy,ymin,ymax};
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.font=GR.font(w);g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.lineWidth=1;
 for(const f of [20,30,40,50,60,80,100,200,300,400,500,800,1000,2000,3000,4000,5000,8000,10000,20000]){const x=gx(f,w);g.beginPath();g.moveTo(x,12);g.lineTo(x,h-28);g.stroke();if([20,50,100,200,500,1000,2000,5000,10000,20000].includes(f)){g.textAlign='center';g.fillText(f>=1000?f/1000+'k':f,x,h-12)}}
 const og=GR.ogni((h-40)/((ymax-ymin)/5),w);for(let d=ymin,n=0;d<=ymax;d+=5,n++){const y=gy(d);g.beginPath();g.moveTo(GL,y);g.lineTo(w-GR2,y);g.stroke();g.textAlign='right';if(n%og===0&&y<h-34)g.fillText(d+' dB',GL-7,y+5)}
 g.save();g.beginPath();g.rect(GL-7,5,w-GL+7-GR2+7,h-26);g.clip();   // le curve restano dentro il riquadro del grafico
 const line=(arr,col,wd,dash)=>{g.strokeStyle=col;g.lineWidth=wd;g.setLineDash(dash||[]);g.beginPath();arr.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([])};
 if(view.spread)for(const k of ks){const s=R.ch[k].spread;if(!s)continue;g.fillStyle=COL[k]+'1c';g.beginPath();s.hi.forEach((v,i)=>{v+=sh[k];const x=gx(GRID[i],w);i?g.lineTo(x,gy(v)):g.moveTo(x,gy(v))});for(let i=s.lo.length-1;i>=0;i--)g.lineTo(gx(GRID[i],w),gy(s.lo[i]+sh[k]));g.closePath();g.fill()}
 if(view.meas)for(const k of ks)line(S(R.ch[k].meas,k),ks.length>1?COL[k]+'b0':GC.prima,1.8,GR.TR);   // prima: tratteggiata sottile, come in legenda
 if(view.snap&&snap&&snap.g===selG)for(const k of ks)if(snap.ch[k])line(S(snap.ch[k],k),'#c8ccd2',1.2,[3,3]);
 if(view.pred)for(const k of ks){if(ks.length>1){line(S(R.ch[k].pred,k),'#0f1216',3.6)}line(S(R.ch[k].pred,k),ks.length>1?COL[k]:GC.dopo,2.3)}   // dopo: piena spessa, come in legenda
 // curva obiettivo (allineata al livello del primo canale del gruppo) con i punti trascinabili
 if(view.target&&ks.length){const r=R.ch[ks[0]],off=r.target[GRID.findIndex(f=>f>=1000)]-CAL.target(null,grp.pts,1000);grp._off=off;
  {const t=GRID.map(f=>CAL.target(null,grp.pts,f)+off),xs=selG==='sub'?FMAX:Math.min(limitOf(c,cgOf(ks[0])),FMAX);for(const [x0,x1,al] of xs<FMAX?[[0,gx(xs,w),1],[gx(xs,w),w,.32]]:[[0,w,1]]){g.save();g.globalAlpha=al;g.beginPath();g.rect(x0,0,x1-x0,h);g.clip();line(t,GC.obiettivo,2.4,[8,5]);g.restore()}}   // oltre la zona corretta è solo un confronto
  if(view.room&&selG!=='sub'){const P=roomProp(grp);line(GRID.map(f=>CAL.target(null,P.pts,f)+off),GC.stanza,2.2,[3,4])}
  grp.pts.forEach((p,i)=>{const x=gx(p.f,w),y=gy(p.db+off);g.fillStyle=drag&&drag.t==='pt'&&drag.i===i?'#fff':GC.obiettivo;g.beginPath();g.arc(x,y,6,0,7);g.fill();g.strokeStyle='#121418';g.lineWidth=2;g.stroke()})}
 g.restore();}
// fin dove arriva la correzione del gruppo: scritto sotto il grafico (le tende colorate sono state tolte)
/* fin dove si corregge davvero. Con «Correggi fino a» sotto tutta la banda, sopra quel limite il filtro non tocca il suono della cassa
   (calmath designFIR: sfuma in mezza ottava); tra 300 e 500 Hz passa dai singoli picchi all'andamento largo. Il grafico diceva «fino a 20 kHz». */
function rangeInfo(){const k=R&&(cgFind(selG)||{ch:[]}).ch.find(k=>R.ch[k]);if(k==null)return null;const c=C(),r=R.ch[k],lim=k===3?20000:limitOf(c,cgOf(k));
 return{k,lo:r.range[0],hi:Math.min(r.range[1],lim>=20000?20000:lim),lim,full:lim>=20000,kept:!!r.kept,sub:k===3}}
const fHz=v=>v>=1000?(v/1000).toFixed(1).replace('.0','').replace('.',window.RC_LANG==='en'?'.':',')+' kHz':Math.round(v)+' Hz';
function rangeTxt(){const q=rangeInfo();return!q?'':q.kept?`<span>${TR(q.full?'nessun filtro qui: questa cassa è già a posto':'nessun filtro qui: fino a '+fHz(q.hi)+' questa cassa è già a posto')}</span>`:`<span>zona corretta: ${fHz(q.lo)} – ${fHz(q.hi)}</span>`}
function rangeHelp(){const q=rangeInfo();if(!q)return'';let t;
 if(q.kept)t='Questa cassa è già a posto: resta com\'è, cambiano solo livello e ritardo.';
 else if(q.sub)t=`Subwoofer: corregge a fondo da ${fHz(q.lo)} a ${fHz(q.hi)}.`;
 else{const a=Math.min(300,q.hi);t=q.lo<a?`Da ${fHz(q.lo)} a ${fHz(a)} corregge forte, picco per picco.`:'';
  if(q.hi>300)t+=(t?' ':'')+`Da ${fHz(Math.max(300,q.lo))} a ${fHz(q.hi)} corregge solo l'andamento largo.`;
  t+=q.full?'':` Sopra ${fHz(q.hi)} il suono della cassa non si tocca.`}
 return`<p class="note rngh">${t}</p>`}
function drawTime(){const cv=$('#cfTime');if(!cv||!R)return;const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);const ks=cgFind(selG).ch.filter(k=>R.ch[k]);const p0=M.positions.find(p=>p);if(!p0)return;
 const ms=selG==='sub'?250:60,X=t=>GL+(t+5)/(ms+5)*(w-GW),Y=v=>h/2-v*(h/2-20);
 g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.font=GR.font(w);g.textAlign='center';
 for(let t=0;t<=ms;t+=ms/6){const x=X(t);g.beginPath();g.moveTo(x,10);g.lineTo(x,h-24);g.stroke();g.fillText(Math.round(t)+' ms',x,h-8)}
 g.beginPath();g.moveTo(GL,Y(0));g.lineTo(w-GR2,Y(0));g.stroke();
 for(const k of ks){const e=p0.ch[k];if(!e||!e.ir)continue;const ir=CAL.irDec(e.ir),fs=M.fs;
  const plot=(ir2,col,wd,dash)=>{const s=CAL.stepResp(ir2,fs,ms);g.strokeStyle=col;g.lineWidth=wd;g.setLineDash(dash||[]);g.beginPath();s.step.forEach((v,i)=>{const x=X(s.t0+i*s.dt),y=Y(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([])};
  plot(ir,ks.length>1?COL[k]+'b0':GC.prima,1.6,GR.TR);
  const r=R.ch[k];let cor=null;if(r.fir)cor=CAL.convolve(ir,r.fir,ir.length+r.fir.length);else if(r.peq.length){cor=Float32Array.from(ir);for(const f of r.peq){const q=DSP.biquadCoefs(f.type,f.f,f.q,f.g,fs);let z1=0,z2=0;for(let i=0;i<cor.length;i++){const v=cor[i],y=q[0]*v+z1;z1=q[1]*v-q[4]*y+z2;z2=q[2]*v-q[5]*y;cor[i]=y}}}
  if(cor)plot(cor,ks.length>1?COL[k]:GC.dopo,2.8)}
 g.fillStyle='#cfd6de';g.textAlign='left';g.fillText('Risposta al gradino al punto 1 · tratteggio: prima · linea piena: dopo la correzione',52,22)}
function bindGraph(){const cv=$('#cfGraph');if(!cv)return;
 const pos=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
 const grp=()=>C().groups[C().same&&selG!=='sub'?'fr':selG];
 cv.onpointerdown=e=>{if(!R||!gbox)return;const [x,y]=pos(e),G=grp(),off=G._off||0,ks=cgFind(selG).ch.filter(k=>R.ch[k]);
  const pi=G.pts.findIndex(p=>Math.hypot(gx(p.f,gbox.w)-x,gbox.gy(p.db+off)-y)<10);
  if(pi>=0){snapT();drag={t:'pt',i:pi};cv.setPointerCapture(e.pointerId);return}
  };   // 3.16.16: niente maniglie rosse da trascinare (tornavano al loro posto)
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
/* ---------- procedura guidata (interfaccia semplice, una cosa per schermata) ----------
   Stesse misure, stessi calcoli e stessi pulsanti di sempre: cambia solo come sono presentati.
   Tutto il resto (incroci, bassi coordinati, FIR/PEQ, REW, esportazioni…) sta in «Avanzate», cioè la vista completa di prima. */
const wz=()=>!(A.D&&A.D.ui==='expert')||!!(A.D&&A.D.calib&&A.D.calib.prima);   // Esperto: vista completa; Semplice: procedura guidata senza passo FIR (fase minima di serie)
// Semplice: una domanda per schermata, con la risposta giusta già proposta. «Cambia» apre tutte le altre scelte (le stesse di Esperto): niente è stato tolto
const WZQ={out:['Dove sono collegate le casse?','RoomCurve manda il suono corretto a questa scheda.'],imp:['Che impianto hai?','Tocca il disegno che somiglia al tuo. Al resto pensa RoomCurve.'],via:['Ecco cosa ho preparato','Se qualcosa non è giusto premi «Cambia».'],cas:['Le casse da vicino','Un passo in più, facoltativo.'],mic:['Quale microfono usi?','Serve un microfono di misura, meglio se con il suo file di calibrazione.'],
 vol:['Regoliamo il volume','Metti il microfono al tuo posto, all\'altezza delle orecchie, poi premi il pulsante in basso. Ogni cassa suona per un paio di secondi.'],dis:['Dove ti siedi?','Serve per sapere dove mettere il microfono.'],
 mis:['Misuriamo la stanza','Metti il microfono sul punto bianco e premi il pulsante in basso. Resta in silenzio mentre le casse suonano.'],fil:['Ascolta la differenza','Passa da «Prima» a «Dopo» con la tua musica. Se ti piace, salva.'],esp:['Salviamo la correzione','Da qui in poi parte da sola ogni volta che apri RoomCurve.']};
let SQ={};const sqBtn=(k,t)=>`<button class="sqc${SQ[k]?' act':''}" data-c="sq" data-v="${k}" aria-expanded="${!!SQ[k]}">${SQ[k]?'Chiudi':t||'Cambia'}</button>`;
const ICO={spk:'<rect x="12" y="4" width="24" height="40" rx="4" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="30" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="14" r="3.5" fill="currentColor"/>',ok:'<path d="M10 25l9 9 19-20" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',save:'<path d="M10 8h22l6 6v26H10zM16 8v10h14V8M16 40V28h16v12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>'};
const ico=k=>`<svg viewBox="0 0 48 48" class="sqi" aria-hidden="true">${ICO[k]}</svg>`;
// riquadro con la risposta proposta: disegno, risposta, perché, «Cambia» e (se aperto) le altre scelte
const sqBox=(k,o)=>`<div class="sq${o.bad?' bad':''}"><div class="sqp">${o.art||''}<div class="sqt">${o.tag?`<small class="sqg">${esc(o.tag)}</small>`:''}<b>${o.raw?o.t:esc(o.t)}</b>${o.s?`<span>${o.s}</span>`:''}</div>${o.no?'':sqBtn(k,o.btn)}</div>${SQ[k]&&o.more?`<div class="sqm">${o.more}</div>`:''}</div>`;
const LAYQ={'2.0':'Due casse','2.1':'Due casse e un subwoofer','5.1':'Cinque casse e un subwoofer','7.1':'Sette casse e un subwoofer'};
const layQ=()=>{const l=A.D.dsp.layout,n=A.chList().includes(3)?(C().subs||{}).n||1:0;return n>1?LAYQ[l].replace('un subwoofer',n+' subwoofer'):LAYQ[l]};
// la prima volta: con una scheda a 2 canali si propone un impianto a due casse, se no non partirebbe chiedendo una scheda virtuale a 6 canali
function layGuess(){const c=C(),D=A.D;if(directDriver()||c.layAuto||c.seen.imp||A.savedSlots().length||measured().length||A.camMode()||!D.eng.out)return;const d=((A.E&&A.E.devs)||[]).find(x=>x.id===D.eng.out);if(!d)return;c.layAuto=1;if(d.ch===2&&D.dsp.layout==='5.1'){D.dsp.layout='2.0';A.applyDSP();setTimeout(()=>A.tryAuto(),0)}A.save()}
function wOut(){layGuess();const D=A.D,cam=A.camMode&&A.camMode(),all=((A.E&&A.E.devs)||[]),devs=all.filter(d=>d.id!==D.eng.in&&(!isFakeOut(d.name)||d.id===D.eng.out)),d=directDriver()?{name:"ASIO · "+directDriver(),ch:A.E.st?.directAsio?A.E.st.output.ch:0}:all.find(x=>x.id===D.eng.out);
 const card=x=>`<button class="wzcard${x.id===D.eng.out?' sel':''}" data-c="wout" data-id="${esc(x.id)}"><svg viewBox="0 0 48 48" class="wzi" aria-hidden="true">${ICO.spk}</svg><b>${esc(x.name||'Scheda audio')}</b><small>${isFakeOut(x.name)?'<span class="bad">non scegliere: non è l\'uscita vera verso le casse</span>':`${x.ch||'?'} canali · ${x.rate?(x.rate/1000)+' kHz':'—'}`}</small></button>`;
 const more=`${cam?camOut():directDriver()?'':devs.length?`<div class="wzcards">${devs.slice(0,8).map(card).join('')}</div>`:'<p class="wzline">Nessuna scheda trovata: collega la scheda audio e premi Aggiorna.</p>'}<div class="wzrow"><button class="sm" data-a="dev-ref">Aggiorna</button><button class="sm" data-c="wgo" data-v="motore">Altre impostazioni audio</button></div>`;
 const chk=A.autoCheck(),run=A.E.running,x=run||chk.k==='ok'||chk.k==='wait'?null:window.RCAutoStart.text(chk,window.RC_LANG||'it'),nm=cam?((((A.CAMDEV||{}).playback||[]).find(q=>q.id===D.cam.playback)||{}).name||D.cam.playback):(d?d.name:'');
 if(x&&['out0','outgone','outvirt','same','in0','ingone','sys'].includes(chk.k))SQ.out=true;
 return`<div class="wzwrap sqw">${x?(chk.k==='cable'?`<div class="vbbox"><b class="vbt">${esc(x.t)}</b><p>${esc(x.p)}</p><p class="vbn">Dopo l'installazione è consigliato riavviare il PC.</p></div>`:window.RCAutoStart.html(chk,window.RC_LANG||'it')):''}
  ${sqBox('out',{art:ico('spk'),tag:nm?(run?'Collegata':'Trovata da RoomCurve'):'',t:nm||(chk.k==='wait'?'Cerco le schede audio…':'Nessuna scheda scelta'),s:d?.ch?`${d.ch} canali`:'',bad:!nm&&chk.k!=='wait',more})}</div>`}
const WZT={out:'Scheda virtuale, scheda delle casse e collegamento.',imp:'Scegli la scheda audio e il tipo di impianto.',mic:'Scegli il microfono e il suo file di calibrazione.',cas:'Facoltativo: toglie i difetti delle casse, misurandole da vicino.',
 vol:'Premi «Regola il volume»: RoomCurve imposta il volume di ogni cassa.',dis:'Dove ti siedi? Il punto 1 è il tuo posto.',
 mis:'Metti il microfono sul punto bianco, all\'altezza delle orecchie, e premi Misura.',fil:'Scegli la curva e confronta prima e dopo.',
 esp:'Salva la correzione: parte subito.'};
function wzDone(k){const c=C(),n=measured().length;switch(k){case'out':return!!(directDriver()||A.D.eng.out||A.camMode()&&A.D.cam.playback);
 case'imp':return!!A.D.dsp.layout&&!!(directDriver()||A.D.eng.out||A.camMode());case'mic':return!!(c.mics[0]&&c.mics[0].deviceId)||!!(M&&M.src==='REW');
 case'cas':return!!(A.D.spk&&A.D.spk.id)||!!c.seen.cas;case'vol':return Object.keys(c.volRead||{}).length>0||n>0;case'dis':return!!c.seen.dis||n>0;
 case'mis':return!!M&&(n===ARR[c.arr].pts.length||(!!c.fast3&&n>=Math.min(3,ARR[c.arr].pts.length))||(M.src==='REW'&&n>0));case'fil':return!!c.seen.fil;
 case'esp':return c.slots.some(s=>s&&A.D.dsp.presets.some(p=>p.id===s.id))}return false}
// passi della calibrazione: elenco verticale numerato nella colonna a sinistra (vedi app.js, renderShell)
// le schermate del passo in corso (Esperto): stanno in alto, accanto ai quattro passi, e solo se sono più di una
// il passo Salva ha tre schede: salvare, verificare con il microfono, esportare. Così ognuna sta tutta in vista. Senza misure c'è poco da mostrare e resta una pagina sola
let espT=1;
const ESPS=['Salva','Verifica','Esporta e importa'];
window.__espSch=()=>M&&measured().length?espT:0;
window.__espVai=n=>{espT=n;if(location.hash==='#calibrazione'&&C().step==='esp'){render();window.RCSchede.apply();if(window.RCStrada)window.RCStrada.render();scrollTo(0,0);if(n===2)requestAnimationFrame(()=>{try{drawVer()}catch(e){}})}};
function wzSub(cur){const c=C(),n=measured().length,m=MAIN[cur],L=STEPS.filter(x=>MAIN[x[0]]===m);if(cur==='esp'&&n)return ESPS.map((l,i)=>({k:'esp:'+(i+1),l,cur:espT===i+1,d:i===1&&!!verPanel()}));if(L.length<2||cur==='geo')return null;
 const at=STEPS.findIndex(x=>x[0]===cur);
 return L.map(([k,l])=>{const d=subDone(k)&&STEPS.findIndex(x=>x[0]===k)<at;return{k,l,cur:k===cur,d,n:k==='mis'&&k!==cur&&!d&&n?n+'/'+ARR[c.arr].pts.length:k==='cas'&&!(A.D.spk&&A.D.spk.id)?'facoltativo':'',warn:k==='mic'&&!(c.mics&&c.mics[0]&&c.mics[0].pts)&&!(M&&M.src==='REW')}})}
window.RCWz={goTo:k=>goTo(k),go:k=>{if(busy){A.toast('Aspetta la fine della misura');return}C().seen[C().step]=true;goTo(k)},refresh:()=>{if(location.hash==='#calibrazione')render()}};
// intestazione uguale in Semplice ed Esperto: numero del passo, nome, cosa fare e «Torna». I passi cliccabili sono solo a sinistra (una sola navigazione)
// 3.16.21: «Torna» e «Vai» stanno solo in fondo, sempre in vista (wzNav): qui c'era un secondo «Torna»
const rewIn=()=>!!(M&&M.src==='REW'&&measured().length);
function wzBar(){const c=C(),W=c.step==='mis'&&rewIn()?['Le tue misure di REW','Sono già dentro: controlla cosa c\'è, poi vai avanti.']:wz()&&WZQ[c.step];return`<div class="wzhead"><div><h1>${esc(W?W[0]:(STEPS.find(s=>s[0]===c.step)||['',''])[1])}</h1><p>${esc(W?W[1]:WZT[c.step]||'')}</p></div></div>`}
const nMin=()=>M&&M.src==='REW'?1:Math.min(3,ARR[C().arr].pts.length);
// la calibrazione che si sta guardando è già salvata così com'è? (stesse misure e stesse scelte)
function calKey(){const c=C();return JSON.stringify([M&&M.date,Object.entries(c.groups||{}).map(([k,g])=>[k,g.base,g.base==='custom'||g.base==='room'?g.pts:0,...(g.zone&&!rangeAll(c)?[g.zone]:[])]),c.same,c.perCh,c.intensity||'normal',c.limit,c.maxBoost,!!c.bigBoost,c.maxCut,c.mode,c.bm,c.bmx,c.art,c.subs,c.excl,c.linkLR,!!c.softFixBig,!!c.lrSame,c.subOffset,c.bassTrim,c.subNudge,c.subFlip,...(c.zs?[1]:[]),...(c.loB?['lo'+c.loB]:[]),...(c.ampPct!=null||c.phasePct!=null||c.res?['q',c.ampPct??100,c.phasePct??100,+c.res||0]:[])])}
function savedNow(){const c=C();if(!M||!measured().length)return false;const p=(c.slots||[]).map(s=>s&&A.D.dsp.presets.find(q=>q.id===s.id)).filter(p=>p&&p.calib&&!(Date.parse(p.calib.date)<Date.parse(M.date||0)));return p.length>0&&(!c.savedKey||c.savedKey===calKey())}
// dove si salva: la calibrazione riaperta, se no il primo posto libero, se no quella attiva
function saveTo(){const c=C(),ok=i=>c.slots[i]&&A.D.dsp.presets.some(p=>p.id===c.slots[i].id);if(c.saveTo!=null&&c.saveTo>=0&&c.saveTo<4)return c.saveTo;
 const own=c.slots.findIndex((s,i)=>ok(i)&&s.id===c.sourceSlotId&&M&&!(Date.parse(s.date)<Date.parse(M.date||0)));if(own>=0)return own;
 const free=[0,1,2,3].find(i=>!ok(i));if(free!=null)return free;const cur=c.slots.findIndex(s=>s&&s.id===A.D.dsp.cur);return cur<0?0:cur}
const isEx=()=>!!(A.D&&A.D.ui==='expert');
// primo passo non ancora fatto (serve quando si torna sulla strada da un'altra pagina)
function resume(){const c=C(),n=measured().length;if(c.step==='geo')return'geo';if(!wzDone('imp'))return'out';if(n<nMin())return wzDone('mic')?['vol','dis','mis'].includes(c.step)?c.step:wzDone('vol')?'mis':'vol':['out','imp','mic','cas','via'].includes(c.step)?c.step:'mic';return savedNow()?'esp':['fil','esp','mis'].includes(c.step)?c.step:'fil'}
function stepOf(p){const c=C(),n=measured().length;if(MAIN[c.step]===p&&location.hash==='#calibrazione')return c.step;return p===1?'out':p===2?(c.hasMic===false?'geo':n?'mis':wzDone('vol')?'dis':wzDone('cas')?'vol':'cas'):p===3?'fil':'esp'}
// Esperto: le schede audio hanno la loro pagina completa (Input di prima); Semplice: una domanda alla volta
function goTo(k){const c=C();stopLevel();msg='';zMsg='';nMsg='';selPt=null;if(c.step==='geo'&&k!=='geo')c.hasMic=true;c.step=k;espT=1;A.save();if(!['mic','vol','mis','chk'].includes(k))closeMics();
 const h=k==='out'&&!wz()?'motore':'calibrazione';if(location.hash.slice(1)!==h)location.hash=h;else if(h==='calibrazione')render();else A.renderStatus()}
// motivi per cui Collega non è finito: manca la scheda o non è quella giusta
const NOCARD=['cable','out0','outgone','outvirt','same','in0','ingone','ch'];
// una schermata del passo ha la spunta solo se quella cosa è stata fatta: saltare le casse da vicino non è averle corrette, e l'impianto di serie non è una scelta
const subDone=k=>{const c=C(),n=measured().length;if(k==='cas')return!!(A.D.spk&&A.D.spk.id);if(k==='imp')return wzDone(k)&&(!!c.seen.imp||n>0||A.savedSlots().length>0);if(k==='out')return wzDone(k)&&(!!(A.E&&A.E.running)||!NOCARD.includes(A.autoCheck().k));return wzDone(k)};
const REDO={t:'Rifai con le stesse scelte',at:{c:'rifai'}};
window.__strada=()=>{if(!A||!A.D)return null;const c=ensure(),h=location.hash.replace('#',''),ex=isEx(),on=h==='calibrazione'||h==='motore'||h==='cassa',n=measured().length,pts=ARR[c.arr].pts,tot=pts.length,nm=nMin(),run=!!A.E.running,need=A.viaVirt()&&!run;
 const k=h==='motore'?'out':h==='cassa'?'cas':on?c.step:resume(),m=MAIN[k]||1,cal=A.savedSlots().length>0,sv=savedNow(),end=!on&&cal&&(n<nm||sv);
 const s={step:m,end,where:'',done:[wzDone('imp')&&(wzDone('mic')||c.hasMic===false||cal)&&(run||!NOCARD.includes(A.autoCheck().k)),n>=nm||(cal&&!n),(n>=nm&&(!!c.seen.fil||sv))||(cal&&!n),sv||(cal&&!n)],can:[true,true,n>0,n>0],why:'Prima misura la stanza'};
 const go=(t,x,o)=>({t,at:{c:'vai',s:x},...o}),i=STEPS.findIndex(x=>x[0]===k),bk=STEPS[i-1];
 if(!on){if(end){s.where=A.D.dsp.on||!run?'fatto: la correzione è salvata':'fatto, ma stai ascoltando senza correzione';if(h==='sinottico'){s.back={t:'Rifai o cambia la calibrazione',at:{c:'vaia',p:n?3:1}};if(c.hasMic!==false)s.extra=REDO}return s}
  s.where=whereSay(k,n,tot);s.next={t:'Continua',at:{c:'vai',s:k}};return s}
 if(ex){s.sub=wzSub(k);if(A.D.why)s.help=A.guideTxt(k)}
 if(bk&&k!=='geo')s.back=go('Indietro',bk[0]);if(k==='geo')s.back=go('Indietro','mic');
 const nx=STEPS[i+1];
 if(busy){s.where=autoVol?'le casse suonano una alla volta, aspetta':'sto misurando, resta in silenzio';s.next={t:autoVol?'Regolo il volume…':'Misuro…',at:{c:'nulla'},off:1,act:1};s.back=null;return s}
 const start={t:'Avvia l\'audio',at:{c:'wstart'},act:1},aud=A.autoCheck();
 const audBad=()=>{const x=window.RCAutoStart.text(aud,window.RC_LANG||'it');s.bad=1;s.where='l\'audio è fermo'+(x?'. '+x.t:'');s.next=aud.k==='ok'?start:k==='out'?null:{t:'Vai a Collega',at:{c:'vai',s:'out'},act:1}};
 switch(k){
 case'out':{const x=run||aud.k==='ok'||aud.k==='wait'?null:window.RCAutoStart.text(aud,window.RC_LANG||'it');
  if(!x){s.where=aud.k==='wait'&&!run?'cerco le schede audio':(A.D.eng.outName||A.D.cam.playback)?(A.D.eng.outName||A.D.cam.playback):'schede a posto';s.next=go('Avanti','imp');if(aud.k==='wait'&&!run&&!ex)s.next.off=1}
  else{s.bad=1;s.where=x.t;s.next=aud.k==='cable'&&A.PLAT==='win32'?{t:'Installa VB-CABLE',at:{a:'vbcable'},act:1}:aud.k==='guess'?{t:'È giusta: avanti',at:{c:'outok'}}:aud.k==='ch'?{t:'Apri le impostazioni audio',at:{a:'cpl'},act:1}:go('Avanti','imp',{off:1});if(ex||aud.k==='ch')s.skip=go('Vai avanti lo stesso','imp')}break}
 case'imp':s.where='scegli quante casse hai';s.next=c.hasMic===false?go('Avanti: disegna la stanza','geo'):go('Avanti','mic');break;
 case'mic':{const m0=c.mics[0]||{};if(M&&M.src==='REW'&&n){s.where='hai caricato le misure di REW: il microfono qui non serve';s.next=go('Avanti','mis');break}if(!wzDone('mic')){s.bad=1;s.where='collega il microfono di misura e sceglilo';s.next={t:'Cerca il microfono',at:{c:'wref'},act:1};s.skip={t:'Non ho il microfono',at:{c:'hasmic',v:'0'}}}
  else if(!m0.pts&&!(M&&M.src==='REW')){s.where='carica il file di calibrazione del microfono';s.next={t:'Carica il file',at:{c:'calfile',i:0},act:1};s.skip=go('Non ce l\'ho, vai avanti','cas')}else{s.where='microfono pronto';s.next=go('Avanti','cas')}break}
 case'cas':{const fatta=!!(A.D.spk&&A.D.spk.id),sp=h==='cassa'&&window.RCSpkUi?window.RCSpkUi.stato():'';s.where=fatta?(A.spkSet()?'correzione delle casse applicata':'correzione delle casse salvata, ma spenta'):'facoltativo: si può saltare';
  if(h==='cassa'){s.back=go('Indietro','cas');s.next=go(fatta?'Avanti':'Salta e vai avanti','vol');
   // misurate ma non applicate: il pulsante grande le applica. Prima diceva «Salta» e il lavoro fatto andava perso senza dirlo
   if(sp==='pronta'){const q=window.RCSpkUi.prossima();s.where='misure fatte, ma non ancora applicate';s.next=q!=null?{t:TR('Misura la cassa')+' '+window.RCSpkUi.nome(q),at:{a:'spk-misura'}}:{t:'Applica e vai avanti',at:{a:'spk-applica'}};s.skip=go('Vai avanti senza applicare','vol')}}else{s.next=go(fatta?'Avanti':'Salta','vol');if(!fatta)s.extra={t:'Falla',at:{a:'spk-page'}}}break}
 case'via':{const x=run||aud.k==='ok'||aud.k==='wait'?null:window.RCAutoStart.text(aud,window.RC_LANG||'it');s.where=x?x.t:'controlla e vai avanti';s.back=go('Indietro','imp');
  if(x){s.bad=1;s.next=aud.k==='cable'&&A.PLAT==='win32'?{t:'Installa VB-CABLE',at:{a:'vbcable'},act:1}:aud.k==='guess'?{t:'È giusta: avanti',at:{c:'outok'}}:go('Scegli la scheda','out',{act:1})}
  else if(!wzDone('mic')){s.next=go('Scegli il microfono','mic',{act:1});s.skip={t:'Non ho il microfono',at:{c:'hasmic',v:'0'}}}else s.next=go('Va bene così: avanti','vol');break}
 case'vol':if(need){audBad();if(n||Object.keys(c.volRead||{}).length)s.skip=go('Salta','dis')}else if(!wzDone('vol')){s.where='metti il microfono al tuo posto e regola il volume';s.next={t:'Regola il volume',at:{c:'autovol'},act:1};s.skip=go('Salta','dis')}else{s.where=/^(Il microfono|Alza)/.test(msg)?msg.split('. ')[0].slice(0,140):'volume regolato';s.next=go('Avanti','dis');s.extra={t:'Regola di nuovo',at:{c:'autovol'}}}break;
 case'dis':s.where='scegli dove ti siedi';s.next=go('Avanti','mis');break;
 case'mis':{if(CD){s.where=`il punto ${CD.p+1} parte tra ${CD.left} s`;s.next={t:'Parti subito',at:{c:'meas'},act:1};s.extra={t:'Ferma il conto',at:{c:'cdstop'}};break}if(M&&M.src==='REW'&&n){s.where='misure di REW caricate: '+n+' punti';s.next=go('Avanti: ascolta','fil');s.extra={t:'Cancella le misure di REW',at:{c:'clear'}};break}const f3=c.fast3?Math.min(3,tot):tot,all=n>=f3;
  if(need&&!all){audBad();if(n>=nm)s.skip=go('Vai avanti con '+n+' punti','fil');break}
  s.where=whereSay(k,n,tot);const p=curPt();
  if(all){s.next=go('Avanti: ascolta','fil');if(!need)s.extra={t:selPt!=null?'Rimisura il punto '+(selPt+1):'Rimisura il punto 1',at:{c:selPt!=null&&ex?'remeas':'meas'}}}else{const sl=selPt!=null&&M&&M.positions[selPt],nx2=Math.min(tot,p+c.mics.length);s.next={t:sl?'Rimisura il punto '+(selPt+1):c.mics.length>1?'Misura i punti '+(p+1)+'–'+nx2:'Misura il punto '+(p+1),at:{c:sl&&ex?'remeas':'meas'},act:1};if(n>=nm)s.skip=c.express?{t:'Vai avanti con '+n+' punti',at:{c:'finish'}}:go('Vai avanti con '+n+' punti','fil')}break}
 case'fil':if(!n){s.bad=1;s.where='prima misura almeno un punto';s.next=go('Vai a misurare','mis')}else{s.where='ascolta prima e dopo; se ti piace, salva';s.next=go('Avanti: salva','esp')}break;
 case'esp':if(!n){s.bad=1;s.where='prima misura almeno un punto';s.next=go('Vai a misurare','mis')}else if(sv){s.where='salvata e attiva';s.extra=REDO;s.next={t:'Fatto: vai a Volume',at:{c:'fine'}};s.end=run;if(!run){s.bad=1;s.end=false;s.where='salvata, ma l\'audio è fermo';s.next=start}else s.where='fatto: la correzione è salvata e attiva'}
  else{const j=saveTo(),o=c.slots[j],full=o&&A.D.dsp.presets.some(p=>p.id===o.id);s.where=full?'salva: prende il posto di «'+A.calNm(slotName(j))+'»':'salva la correzione nel banco '+(j+1)+', che è libero';s.next={t:'Salva',at:{c:'toslot',i:j},act:1}}break;
 case'geo':s.step=2;s.where='senza microfono: disegna la stanza e salva';s.next={t:'Salva',at:{c:'geosave'},act:1};break}
 // la prima volta le altre schermate si aprono da «Cambia» e tornano al riepilogo
 if(c.prima&&!busy&&['out','imp','mic','dis','cas'].includes(k)&&h!=='cassa'){const v=x=>x&&x.at&&x.at.c==='vai'?{...x,at:{...x.at,s:'via'}}:x;s.next=k==='imp'&&!c.seen.imp?null:v(s.next);s.skip=v(s.skip);if(s.next&&s.next.at.s==='via')s.next.t='Va bene: avanti';if(s.skip&&s.skip.t==='Vai avanti lo stesso')s.skip=null;s.back=k==='imp'&&!c.seen.imp?null:go('Indietro','via');s.solo=k==='imp'&&!c.seen.imp}
 return s};
// una frase per il passo Misura e per chi torna sulla strada
function whereSay(k,n,tot){const c=C();if(k==='mis'||k==='dis'&&n){const f3=c.fast3?Math.min(3,tot):tot;return n>=f3?(n>=tot?'tutti i '+tot+' punti sono misurati':n+' punti misurati, bastano'):`misura il punto ${curPt()+1} (fatti ${n} su ${f3})`}
 return{out:'scegli la scheda collegata alle casse',imp:'scegli quante casse hai',mic:'collega il microfono',cas:'facoltativo: si può saltare',via:'controlla e vai avanti',vol:'regola il volume',dis:'scegli dove ti siedi',fil:'ascolta prima e dopo',esp:'salva la correzione',geo:'disegna la stanza'}[k]||''}
const wzNav=()=>'';   // il pulsante grande è uno solo, in fondo alla finestra (strada.js)

// disegni semplici delle sedute (fatti apposta per RoomCurve)
function wzSeatArt(k){const a=ARR[k]||ARR.chair;return window.RCArt.seat3d(a.seat,a.pts,{mini:true,yaw:145,pitch:24})}
const WZDIS={chair:['Poltrona','Una persona, posto fisso'],sofa:['Divano','2–3 persone sul divano'],desk:['Scrivania','Studio o PC, casse vicine'],bed1:['Letto · uno','Una persona sul letto'],bed:['Letto · due','Due persone sul letto'],room:['Sala','Più file di posti, home theater']};

// schede virtuali (VB-CABLE, Voicemeeter…): servono a far passare l'audio dentro RoomCurve, non vanno scelte come uscita verso le casse
const isFakeOut=l=>/CABLE|VB-Audio|Voicemeeter|Virtual Audio|Virtual Cable/i.test(l||'');
// CamillaDSP (Linux e Mac): l'uscita vera si sceglie anche qui, senza dover trovare la pagina Ascolto (issue #10)
function camOut(){const D=A.D,L=A.CAMDEV,pl=(L&&L.playback)||[],v=D.cam.playback||'',has=pl.some(x=>x.id===v);
 return`<div class="wzline"><label>Uscita (scheda audio vera) <select data-v="camout"><option value="">— scegli —</option>${v&&!has?`<option value="${esc(v)}" selected>${esc(v)}</option>`:''}${pl.map(x=>`<option value="${esc(x.id)}"${x.id===v?' selected':''}>${esc(x.name)}</option>`).join('')}</select></label> <button class="sm" data-a="dev-ref">Aggiorna</button> <button class="sm" data-a="go-motore">Altre impostazioni di CamillaDSP</button></div>
  ${!L?'<p class="wzline">Cerco le schede audio…</p>':!pl.length&&!L.msg?'<p class="wzline">Nessuna scheda trovata: collega la scheda e premi Aggiorna.</p>':''}${L&&L.msg?`<p class="wzline bad">${esc(L.msg)}</p>`:''}`}
const signBox=()=>'<div class="rcsign sm"><img src="icon.png" alt="Logo RoomCurve"><div><b>RoomCurve</b><span>Correzione del suono nella tua stanza</span></div></div>';
// disegni degli impianti visti dall'alto: schermo in alto, tu al centro
function layArt(l){const P={'2.0':[[34,26],[126,26]],'2.1':[[34,26],[126,26],[60,20,1]],'5.1':[[34,26],[126,26],[80,18],[56,18,1],[22,84],[138,84]],'7.1':[[34,26],[126,26],[80,18],[56,18,1],[20,66],[140,66],[46,108],[114,108]]}[l];
 return`<svg viewBox="0 0 160 124" class="layart" aria-hidden="true"><rect x="8" y="6" width="144" height="112" rx="8" class="rm"/><rect x="52" y="8" width="56" height="4" rx="2" class="sc"/>${P.map(([x,y,s])=>s?`<rect x="${x-8}" y="${y-6}" width="16" height="16" rx="3" class="sb"/>`:`<rect x="${x-6}" y="${y-8}" width="12" height="18" rx="3" class="sk"/>`).join('')}<circle cx="80" cy="70" r="8" class="tu"/><path d="M66 92q14-20 28 0" class="tu"/></svg>`}
function layCards(){const l=A.D.dsp.layout;return`<div class="wzwrap sqw laypick">${['2.0','2.1','5.1','7.1'].map(k=>`<button class="laycard${C().layAuto&&l===k?' sel':''}" data-c="lay" data-v="${k}">${layArt(k)}<b>${LAYQ[k]}</b><small>${k}</small></button>`).join('')}</div>`}
// riepilogo della prima volta: tutto già proposto, ogni riga con «Cambia»
async function wVia(){layGuess();const c=C(),D=A.D;micPick(await micDevices());const m=c.mics[0]||{},all=(A.E&&A.E.devs)||[],d=all.find(x=>x.id===D.eng.out),chk=A.autoCheck(),bad=!A.E.running&&chk.k!=='ok'&&chk.k!=='wait',nm=directDriver()|| (d?d.name:D.eng.outName);
 const row=(t,v,s,k,no)=>`<div class="sq via${no?' bad':''}"><div class="sqp"><div class="sqt"><small class="sqg">${t}</small><b>${esc(v)}</b>${s?`<span>${s}</span>`:''}</div><button class="sqc" data-c="vai" data-s="${k}">${no?'Scegli':'Cambia'}</button></div></div>`,z=WZDIS[c.arr]||[ARR[c.arr].name,''];
 return`<div class="wzwrap sqw viaw">${bad?(chk.k==='cable'?`<div class="vbbox"><b class="vbt">${esc(window.RCAutoStart.text(chk,window.RC_LANG||'it').t)}</b><p>Serve una scheda audio finta, gratuita, che porta il suono dei programmi dentro RoomCurve. Dopo l'installazione è consigliato riavviare il PC.</p></div>`:window.RCAutoStart.html(chk,window.RC_LANG||'it')):''}
  ${row('Impianto',layQ(),'','imp')}${row('Le casse sono collegate a',nm||(chk.k==='wait'?'Cerco le schede audio…':'Nessuna scheda scelta'),'','out',!nm&&chk.k!=='wait')}
  ${row('Microfono',m.deviceId?m.label||'Microfono':'Nessun microfono scelto',m.deviceId&&!m.pts?'Se hai il file del microfono caricalo da «Cambia»: le misure vengono più precise.':'','mic',!m.deviceId)}${row('Dove ti siedi',z[0],z[1],'dis')}
  ${row('Correzione cassa singola',D.spk&&D.spk.id?(A.spkSet()?'Applicata':'Spenta'):'Non fatta','Facoltativo.','cas')}</div>`}
// passo facoltativo: correzione della cassa da vicino, uguale in Semplice ed Esperto. Chi salta va a Misura e non cambia niente
function wCas(){const D=A.D,s=D.spk,on=A.spkOn(),r=A.SPK.r,ks=r?Object.keys(r).map(k=>A.LBL[k]).join(', '):'';
 if(s&&s.id)return`<div class="wzwrap sqw"><div class="sq"><div class="sqp">${ico('spk')}<div class="sqt"><small class="sqg">${on?'Accesa':'Spenta'}</small><b>Correzione delle casse già fatta</b><span>${ks?`Casse corrette: <b data-no-i18n>${esc(ks)}</b>`:''}</span></div></div>
  <div class="wzrow casr"><button data-a="${s.on?'spk-off':'spk-on'}" class="${s.on?'':'big'}">${s.on?'Spegni':'Accendi'}</button><button data-a="spk-page">Guarda o rifai</button></div></div><p class="wzline">Se la accendi, la spegni o la rifai, la stanza va misurata di nuovo.</p></div>`;
 return`<div class="wzwrap sqw"><div class="sq"><div class="sqp">${ico('spk')}<div class="sqt"><b>Vuoi correggere anche le casse da vicino?</b><span>Facoltativo, si può saltare. Si mette il microfono a 1 metro da ogni cassa, una alla volta, e si tolgono i difetti della cassa prima di quelli della stanza.</span></div></div></div>
  <p class="wzline">Se non sei sicuro, salta: la correzione della stanza funziona bene anche da sola, e puoi tornare qui quando vuoi.</p></div>`}
function wImp(){layGuess();if(C().prima&&!C().seen.imp)return layCards();const D=A.D,lay=A.chList(),hasSub=lay.includes(3),sn=(C().subs||{}).n||1,rm=C().room||{},hr=rm.l||rm.w||rm.h||rm.dist||rm.spk||rm.furn;
 return`<div class="wzwrap sqw">${sqBox('imp',{art:ico('spk'),t:layQ(),s:'Impianto '+D.dsp.layout,more:`<div class="wzcfg"><div><h2>Casse</h2><div class="wzseg wrap">${['2.0','2.1','5.1','7.1'].map(l=>`<button data-c="lay" data-v="${l}" class="${D.dsp.layout===l?'act':''}"><b>${LAYQ[l]}</b> · ${l}</button>`).join('')}</div><p class="note lay71">Fino a 7.1 e 6 subwoofer. Atmos e canali in altezza non sono supportati.</p></div>
  ${hasSub?`<div><h2>Subwoofer</h2><div class="wzseg">${[1,2,3,4,5,6].map(n=>`<button data-c="subn" data-v="${n}" class="${sn===n?'act':''}">${n}</button>`).join('')}</div></div>`:''}</div>${hasSub&&sn>1?'<p class="wzline">Con più subwoofer, le loro uscite si scelgono in Collega, scheda Impianto.</p>':''}`})}
  ${sqBox('room',{t:hr?'Dati della stanza inseriti':'Conosci le misure della stanza?',s:'Facoltativo: servono solo alla curva calcolata per la tua stanza.',btn:hr?'Cambia':'Aggiungi',more:roomFields()})}</div>`}
// dati della stanza per la curva calcolata: tutti facoltativi, vuoto = «Non so»
function roomFields(){const d=C().room||{},num=(k,l,v)=>`<label class="dim">${l} <input type="number" min="0.3" max="60" step="0.1" value="${v||''}" data-v="${k}" placeholder="m" inputmode="decimal"></label>`;
 return`<div class="wzroomf"><h2>La tua stanza <small>· facoltativo</small></h2><p class="wzline">Puoi saltarla. Serve solo per proporti una curva più adatta alla tua stanza. Quello che non sai lascialo vuoto.</p>
  <div class="row">${num('rooml','Lunghezza',d.l)}${num('roomw','Larghezza',d.w)}${num('roomh','Altezza',d.h)}${num('roomdist','Distanza d\'ascolto',d.dist)}</div>
  <div class="row">${ddUp('roomspk','Tipo di casse',SPKN,d.spk)}${ddUp('roomfurn','Arredamento',FURNN,d.furn)}</div></div>`}
// tendina che si apre sempre verso l'alto (le due tendine stanno in fondo alla pagina e si aprivano in direzioni diverse)
function ddUp(k,lab,opts,v){return`<div class="dim ddup"><span>${lab}</span><div class="ddw"><button class="ddb" data-c="ddopen" aria-haspopup="listbox" aria-expanded="false">${esc(opts[v]||'Non so')} <i>▴</i></button>
  <div class="ddl" role="listbox" aria-label="${esc(lab)}">${[['','Non so'],...Object.entries(opts)].map(([o,l])=>`<button role="option" aria-selected="${(v||'')===o}" class="${(v||'')===o?'act':''}" data-c="ddpick" data-k="${k}" data-v="${o}">${esc(l)}</button>`).join('')}</div></div></div>`}

// ingressi che non sono microfoni (scheda virtuale, missaggio stereo): in fondo e segnati
const isFakeMic=l=>window.RCMicCh.pcName(l)||/CABLE|VB-Audio|Voicemeeter|Virtual|Stereomix/i.test(l||'');
// all'inizio: hai il microfono di misura? Sì → procedura completa; No → pianta della stanza (ritardi, livelli stimati, incroci)
function micChoice(){const c=C(),h=c.hasMic;return`<div class="wzmicq"><b>Hai un microfono di misura?</b><div class="wzseg" role="radiogroup" aria-label="Hai un microfono di misura?"><button role="radio" aria-checked="${h!==false}" class="${h!==false?'act':''}" data-c="hasmic" data-v="1">Sì, ce l'ho</button><button role="radio" aria-checked="${h===false}" class="${h===false?'act':''}" data-c="hasmic" data-v="0">No, non ce l'ho</button></div>
 <small>${h===false?'Senza microfono RoomCurve usa la pianta della stanza: ritardi, livelli stimati e incroci, niente equalizzazione.':'Con il microfono di misura la correzione è completa: equalizzazione, ritardi e livelli misurati.'}</small></div>`}
// strada senza microfono: pianta della stanza con casse e posto trascinabili (ritardi, livelli stimati, incroci)
// export: FIR corti con i taps scelti (per processori poco potenti, per esempio miniDSP o Najda)
function expTapsRow(){const c=C(),v=+c.expTaps||0;return`<div class="wzexptaps"><label class="lbl">FIR corti in più nell'export <select data-v="exptaps"><option value="0"${!v?' selected':''}>No, solo i FIR normali</option>${[4096,2048,1024,1023,512].map(n=>`<option value="${n}"${v===n?' selected':''}>${n} taps</option>`).join('')}</select></label>
 <p class="note">Per processori con poca potenza. Meno taps = meno calcolo, ma bassi meno precisi: con 1023 taps a 48 kHz la correzione è precisa sopra circa 150 Hz, sotto diventa più larga. Un file per canale; per i singoli driver di una cassa attiva, misura ogni driver come un canale a sé.</p></div>`}
// modalità server leggera: si usa il microfono del dispositivo con il browser, non quello del mini PC
const micLight=()=>{if(!(window.RCMac&&RCMac.on()))return'';const m=C().mics[0]||{};return RCMac.is(m.deviceId)?`<p class="wzline">Il microfono scelto è collegato a questa macchina: qui comandi e guardi, i suoni e la misura passano da lei.</p>`:m.deviceId?`<p class="wzline bad">Hai scelto il microfono di questo telefono o tablet: per la calibrazione collega il microfono di misura alla macchina e sceglilo qui.</p>`:'<p class="wzline">Collega il microfono di misura a una presa USB della macchina, poi premi «Cerca il microfono».</p>'};
// microfono proposto: se non è ancora scelto e ce n'è uno solo vero, o uno che si riconosce come microfono di misura
const MISMIC=/umik|umm-?6|minidsp|dayton|imm-?6|omnimic|ecm ?8000|behringer|sonarworks|xref|emm-?6|isemcon|measure|misura/i;
function micPick(devs){const c=C(),m=c.mics[0];if(!m||m.deviceId||c.hasMic===false)return;const v=devs.filter(d=>d.deviceId&&d.label&&!isFakeMic(d.label)),mc=v.filter(d=>d.mac),x=(mc.length?mc:v).find(d=>MISMIC.test(d.label))||(mc.length===1?mc[0]:null)||(v.length===1&&/usb/i.test(v[0].label)?v[0]:null);if(x){m.deviceId=x.deviceId;m.label=x.label;A.save()}}
async function wMic(){const devs0=await micDevices();micPick(devs0);const c=C(),m=c.mics[0]||{},devs=[...devs0.filter(d=>!isFakeMic(d.label)),...devs0.filter(d=>isFakeMic(d.label))];
 const card=d=>{const fk=isFakeMic(d.label);return`<button class="wzcard${d.deviceId===m.deviceId?' sel':''}${fk?' fake':''}" data-c="wmic" data-id="${esc(d.deviceId)}" data-l="${esc(d.label||'Microfono')}"><span class="wzmic">${window.RCArt.mic(m.orient)}</span><b>${esc(d.label||'Microfono')}</b>${fk?'<small><span class="bad">non è un microfono vero</span></small>':''}</button>`};
 const on=devs0.some(d=>d.deviceId===m.deviceId),more=`<div class="wzcards">${devs.length?devs.map(card).join(''):'<p class="wzline">Nessun microfono trovato: collegalo e premi Aggiorna.</p>'}</div><div class="wzrow"><button class="sm" data-c="wref">Aggiorna</button></div>${m.deviceId?micChoice():''}`;
 if(!m.deviceId)SQ.mic=true;
 return`<div class="wzwrap sqw">${micLight()}${m.deviceId&&!on?`<div class="vbbox"><b class="vbt">Manca il microfono: ${esc(m.label||'')}</b><p>Collegalo e premi «Riprova», oppure scegline un altro.</p><div class="row"><button data-c="wref">Riprova</button></div></div>`:''}
  ${sqBox('mic',{art:`<span class="wzmic">${window.RCArt.mic(m.orient)}</span>`,tag:m.deviceId&&on?'Trovato da RoomCurve':'',t:m.deviceId?m.label||'Microfono':'Nessun microfono scelto',s:m.deviceId?'<span class="wzmeter" title="Parla o batti le mani: la barra si deve muovere."><span>Parla: la barra si muove</span><span class="mbar big"><i data-mm="0"></i><s></s></span></span>':'',bad:!m.deviceId,more})}
  ${isFakeMic(m.label)?'<p class="wzline bad">Hai scelto un ingresso che non è un microfono vero (scheda virtuale o missaggio stereo): scegli il microfono di misura.</p>':''}
  ${m.deviceId?`<div class="sq${m.pts?'':' bad'}"><div class="sqp"><div class="sqt">${m.pts?'<small class="sqg">File caricato</small>':''}<b>${m.pts?esc(m.file||'File di calibrazione'):'Manca il file di calibrazione'}</b><span>${m.pts?'Rende precise le misure del tuo microfono.':'Si scarica dal sito di chi fa il microfono, con il numero scritto sopra. Senza, la correzione è affidabile solo nei bassi.'}</span></div>${m.pts?'<button class="sqc" data-c="calfile" data-i="0">Cambia</button>':''}</div>
   <div class="sqo"><span>Come metti il microfono</span><div class="wzseg sm2"><button data-c="worient" data-v="90" class="${m.orient!=='0'?'act':''}">90° verso il soffitto</button><button data-c="worient" data-v="0" class="${m.orient==='0'?'act':''}">0° verso le casse</button></div></div></div>`:''}${!measured().length&&A.X.openWavs?'<p class="wzline rewl">Hai già le misure di REW? Il microfono non serve. <button class="sm" data-c="rewgo">Caricale</button></p>':''}</div>`}

function wVol(){const c=C();
 const strip=k=>`<div class="wzch"><b style="color:${COL[k]||COL[3]}">${k>=8?NAMES[k]:A.LBL[k]}</b><small>${k>=8?(({en:'output',de:'Ausgang'})[window.RC_LANG]||'uscita')+' '+(+c.subs.out[k-8]+1):NAMES[k]}</small>
  <div class="vs"><input type="range" class="vert" min="-20" max="12" step="0.5" value="${chDb(k)}" data-v="ch" data-k="${k}" aria-label="Volume di prova ${NAMES[k]}"><div class="mbar vmeter"><i data-vm="${k}"></i><s></s></div></div>
  <output class="tc" data-o="${k}">${chDb(k)>0?'+':''}${chDb(k)} dB</output><button class="sm ${levelTest&&levelTest.ch===k?'act':''}" data-c="play" data-k="${k}" aria-label="Prova ${NAMES[k]}">${levelTest&&levelTest.ch===k?'■':'▶'}</button><span class="tc rd xp" data-r="${k}">${volTxt(c,c.volRead[k])}</span>${subTrim(k)}</div>`;
 return`${audBox()}${exBox()}<div class="wzwrap sqw"><div class="sq"><div class="sqp"><span class="wzmic">${window.RCArt.mic((c.mics[0]||{}).orient)}</span><div class="sqt"><b>Volume del microfono</b><span class="wzmeter" title="Il livello deve restare tra le due linee: azzurro va bene, rosso è troppo alto, giallo è basso."><span class="mbar big"><i data-mm="0"></i><s></s></span><b class="tc" data-ml="0">—</b></span></div>${busy?'<button class="sqc warn" data-c="cancel">Annulla</button>':sqBtn('vol','Regola a mano')}</div>
  <p class="wzline${/^Livelli a posto/.test(msg)?' good':/^(Alza il volume|Il microfono)/.test(msg)?' bad':''}" id="cMsg">${msgH(msg)}</p><p class="noisel" id="noiseL" aria-live="polite"></p>${noiseSay()}${busy?'':vpBox()}</div>
  ${SQ.vol||busy?`<div class="wzvol"><div class="wzchs">${levelChannels().map(strip).join('')}</div>${busy?'':'<div class="wzrow"><button data-c="stop">Ferma il suono di prova</button></div>'}</div>`:''}</div>`}

function wDis(){const c=C(),a=WZDIS[c.arr]||[ARR[c.arr].name,''],tot=ARR[c.arr].pts.length;
 return`<div class="wzwrap sqw"><div class="sqd"><div class="wzprev">${seatSvg()}</div><div class="sqdr">${sqBox('dis',{t:a[0],s:`${a[1]?esc(a[1])+' · ':''}<span>${tot} punti da misurare</span>`,more:`<div class="wzcards dis">${Object.keys(ARR).map(k=>`<button class="wzcard${c.arr===k?' sel':''}" data-c="arr" data-v="${k}">${wzSeatArt(k)}<b>${esc((WZDIS[k]||[ARR[k].name])[0])}</b><small>${ARR[k].pts.length} punti</small></button>`).join('')}</div>`})}
  <div class="sq"><div class="sqp"><div class="sqt"><b>${c.fast3?'Solo 3 punti, veloce':'Tutti i '+tot+' punti'}</b><span>${c.fast3?'La correzione vale soprattutto per il tuo posto.':'La scelta migliore: la correzione vale per tutta la zona intorno alla testa.'}</span></div><button class="sqc" data-c="fast3" data-v="${c.fast3?0:1}">${c.fast3?'Misura tutti i punti':'Ho poco tempo'}</button></div></div>
  <p class="wzline">🎤 Microfono su un'asta, mai in mano.</p>${nearTip()}${M&&M.arr&&M.arr!==arrKey()&&measured().length?'<p class="wzline bad">Le misure fatte sono di un\'altra posizione e verranno cancellate alla prossima misura.</p>':''}</div></div></div>`}
// 3.13.1 (idea di Mauro): vicino a una cassa pochi centimetri contano molto di più che lontano. Promemoria breve, solo pratico.
function nearTip(){return`<p class="wzline wztip">Più il microfono è vicino a una cassa, più pochi centimetri cambiano il livello: spostarlo di 10 cm a 1 m dalla cassa cambia circa 1 dB, a 3 m circa 0,3 dB. Misura dove ascolti davvero e tieni il microfono fermo sul treppiede.</p>`}

// dove va il microfono rispetto al punto 1, in centimetri (i punti sono in metri: x sinistra/destra, y avanti/indietro, z alto/basso)
function ptDist(q){if(!q||q[3])return'';const[x,y,z]=q,cm=v=>Math.round(Math.abs(v)*100),L=window.RC_LANG,a=[];
 if(!x&&!y&&!z)return L==='en'?'the main seat, where your head is':L==='de'?'der Hauptplatz, wo dein Kopf ist':'il tuo posto, dove sta la testa';
 if(L==='en'){if(x)a.push(`${cm(x)} cm ${x<0?'left':'right'}`);if(y)a.push(`${cm(y)} cm ${y<0?'forward':'back'}`);a.push(z?`${cm(z)} cm ${z>0?'higher':'lower'}`:'same height');return a.join(', ')}
 if(L==='de'){if(x)a.push(`${cm(x)} cm nach ${x<0?'links':'rechts'}`);if(y)a.push(`${cm(y)} cm nach ${y<0?'vorne':'hinten'}`);a.push(z?`${cm(z)} cm ${z>0?'höher':'tiefer'}`:'gleiche Höhe');return a.join(', ')}
 if(x)a.push(`${cm(x)} cm a ${x<0?'sinistra':'destra'}`);if(y)a.push(`${cm(y)} cm più ${y<0?'avanti':'indietro'}`);a.push(z?`${cm(z)} cm più ${z>0?'in alto':'in basso'}`:'stessa altezza');return a.join(', ')}
// import e grafico delle misure: stessa riga, sempre in vista, in Semplice e in Esperto
const rewBtns=()=>`<button class="sm" data-c="fromrewmdat" title="Legge le risposte all'impulso dal file di REW (.mdat). Si possono usare anche i WAV esportati da REW o REW aperto con l'API.">Importa file .mdat</button><button class="sm" data-c="fromrewwav" title="In REW: File › Export › Export impulse response as WAV (anche tutte le misure insieme)">Importa WAV</button><button class="sm" data-c="fromrewapi" title="Con REW aperto e l'API attiva (Preferenze › API): legge le misure direttamente, anche centinaia">Da REW aperto</button>`;
function impRow(){return`<div class="wzimp" role="group" aria-label="Importa da REW"><b>Hai già le misure di REW?</b>${rewBtns()}<span class="sp1"></span><button class="allmb" data-c="allmeas">📈 Tutte le misure</button></div>`}
// Esperto: un pulsante solo, che apre i tre modi
function impOne(){return`<span class="wzimp one" role="group" aria-label="Importa da REW"><span class="ddw rewdd"><button class="sm" data-c="ddopen" aria-haspopup="true" aria-expanded="false">Importa da REW <i>▴</i></button><span class="ddl">${rewBtns()}</span></span><button class="allmb" data-c="allmeas">📈 Tutte le misure</button></span>`}
/* 6. quale punto tocca adesso. Se il punto corrente è già misurato e ne mancano altri (misure importate, calibrazione riaperta, programma riavviato)
   si riparte dal primo che manca, non dal punto 1; a punti finiti resta solo la rimisura di controllo del punto 1, che è facoltativa. */
function curPt(){const c=C(),pts=ARR[c.arr].pts;if(busy||!M||(M.arr&&M.arr!==arrKey()))return c.cur;const miss=pts.map((_,i)=>i).filter(i=>!M.positions[i]);
 if(!miss.length)c.cur=0;else if(M.positions[c.cur])c.cur=miss[0];return c.cur}
const allDone=()=>measured().length>=ARR[C().arr].pts.length;
// 3.16.21 (domanda di Mauro: «perché 2 misure su L e 1 su R?»): mentre misura si dice quante volte suona ogni cassa e perché
function busySay(){return`<br><small>${swOn()?"Ogni cassa suona da sola, poi tutte insieme per i tempi. Resta in silenzio.":"È normale: tutte le casse suonano insieme, con un rumore diverso per ognuna. Resta in silenzio."}</small>`}
const timSel=()=>{const T=+C().timer||0;return`<label class="wztimer">Tempo per allontanarti <select data-v="wtimer" aria-label="Attesa prima della misura" title="Secondi di attesa per allontanarti">${[0,2,5,10,15].map(s=>`<option value="${s}"${T===s?' selected':''}>${s?s+' secondi':'subito'}</option>`).join('')}</select></label>`};
const autoSel=()=>`<label class="wztimer">Il punto dopo parte da solo <select data-v="autopt" aria-label="Partenza da sola del punto dopo" title="Dopo ogni punto riuscito hai questo tempo per spostare il microfono">${[0,10,15,20,30].map(s=>`<option value="${s}"${autoS()===s?' selected':''}>${s?'dopo '+s+' secondi':'no'}</option>`).join('')}</select></label>`;
// frase sotto il disegno: cosa fare adesso
function ptSay(sel,txt){const c=C(),pts=ARR[c.arr].pts,n=measured().length,f3=c.fast3&&n>=Math.min(3,pts.length);
 if(busy&&!autoVol){const i=misPt??c.cur;return`<b>Misuro il punto ${i+1}:</b> <span class="nt">${esc(txt(i))}</span>${busySay()}`}
 if(CD)return`<span class="cdn" id="cdN" role="timer">${CD.left}</span><b>${`Metti il microfono al punto ${CD.p+1}:`}</b> <span class="nt">${esc(txt(CD.p))}</span><br><small>La misura parte da sola. Per fermarla premi «Ferma il conto» o Esc.</small>`;
 if(sel==null&&M&&M.src==='REW'&&n)return`<b>✓ Misure di REW caricate: ${nCasse(chOf(M))}</b><br><small>Punti letti: ${n}. Per misurare con il microfono cancella prima quelle di REW.</small>`;
 if(sel!=null)return`<b>Punto ${sel+1}, già misurato:</b> <span class="nt">${esc(txt(sel))}</span><br><small>Puoi rimisurarlo o cancellarlo: gli altri punti restano.</small>`;
 if(allDone())return`<b>✓ Tutti i ${pts.length} punti sono misurati: vai ad Ascolta.</b><br><small>Se vuoi un controllo, rimetti il microfono al tuo posto e rimisura il punto 1. Non è obbligatorio e non si ricomincia da capo.</small>`;
 if(f3)return'✓ Fatti i 3 punti: puoi andare ad Ascolta';
 return`<b>${n?'Ora':'Per iniziare,'} punto ${c.cur+1}:</b> <span class="nt">${esc(txt(c.cur))}</span>`}
// nella misura della stanza e al salvataggio: la correzione della cassa singola entra o no? Solo per chi l'ha fatta
function casDice(){const s=A.D.spk;if(!s||!s.id)return'';const on=A.spkSet(),key=RCSpeakerFir.keyOf({on,id:s.id}),mk=measured().length?RCSpeakerFir.measKey(M):null,q=on&&(mk==null||mk===key);
 const t=!on?'è spenta: non entra in questa calibrazione.':mk==null?'è accesa: entra nella misura che stai per fare.':q?'è compresa in queste misure.':'non è compresa in queste misure: rimisura i punti.';
 return`<p class="wzline casd${q?' ok':on?' bad':''}">${q?'✓ ':on?'✕ ':'○ '}<b>Correzione cassa singola</b> <span>${t}</span></p>`}
function wMis(){const c=C();curPt();const pts=ARR[c.arr].pts,done=measured(),sel=selPt!=null&&M&&M.positions[selPt]?selPt:null,last=sel??[...done].pop(),T=+c.timer||0;
 const rw=rewIn();
 return`${rw?'':audBox()+exBox()}<div class="wzmis${SQ.mis?'':' solo'}"><div class="wzleft">${seatSvg(sel)}
  <div class="ptchips">${pts.map((q,i)=>`<button class="sm${M&&M.positions[i]?' done':''}${i===sel?' act':''}${i===c.cur&&sel==null&&!rw?' cur':''}" data-c="pt" data-i="${i}" title="${esc(window.RCPtName(q))}">${i+1}${M&&M.positions[i]?' ✓':''}</button>`).join('')}</div>
  <p class="wznextpt">${ptSay(sel,i=>ptDist(pts[i]))}</p>
  <div class="prog"><i id="cProg" style="width:${progress*100}%"></i></div><p class="wzline" id="cMsg">${msgH(msg)}</p>
  ${busy?'':casDice()}${busy||SQ.mis?'':ctlMale()}<div class="wzrow wzmisr">${busy?'<button class="warn" data-c="cancel">Annulla la misura</button>':`${rw?'':`${sigSel()}${timSel()}${autoSel()}`}${sel!=null?`<button class="pink" data-c="delpt">Cancella il punto ${sel+1}</button>`:''}${done.length<pts.length&&!rw?'<button data-c="skip">Non arrivo a questo punto: salta</button>':''}${sqBtn('mis','Vedi i dettagli')}`}</div></div>
 ${SQ.mis?`<div class="wzright">${last!=null?`<canvas id="cmGraph" class="mgraph" data-p="${last}"></canvas>${GR.dice("Quello che il microfono ha sentito in questo punto, dai bassi (a sinistra) agli acuti (a destra). Un colore per cassa. È normale che le linee siano mosse.")}<div class="leg">${chans().map(k=>`<span><i class="sw" style="background:${COL[k]}"></i> ${A.LBL[k]}</span>`).join('')}</div>`:'<div class="wzempty">Qui compare la risposta di ogni cassa dopo la prima misura.</div>'}
  <div class="miclive"><span>Microfono</span><div class="mbar"><i data-mm="0"></i></div><b data-ms="0">—</b></div>
  ${zeroBox()}</div>`:''}</div>${busy?'':SQ.mis||SQ.rew?impRow():!done.length?`<p class="wzline rewl">Hai già le misure di REW? <button class="sm" data-c="sq" data-v="rew">Caricale</button></p>`:''}`}

/* ---------- 3.19.0 passo «Ascolta»: prima il risultato, poi il grafico ----------
   Si sente la correzione appena calcolata PRIMA di salvarla (A.setTrial): sta solo in memoria e finisce uscendo da Ascolta e Salva.
   Grafico, canali e tutte le regolazioni stanno dietro «Vedi i dettagli», in Semplice e in Esperto; la scelta resta com'è stata lasciata. */
let TRY={on:false,R:null,was:true,busy:false,t:null};
async function tryPlay(after){if(TRY.busy)return;return window.RCLavoro.run('Sto preparando la correzione da ascoltare',()=>tryGo(after),{muto:1})}
async function tryGo(after){if(TRY.busy)return;if(!R)R=compute();if(!R)return;TRY.busy=true;try{if(!TRY.on)TRY.was=A.D.dsp.on;
  const own=savedNow()&&A.D.dsp.presets.find(p=>p.id===C().sourceSlotId);
  if(own&&A.curPreset()===own&&!(own.slotCurve&&own.slotCurve.key!=='saved')){if(TRY.on)await A.setTrial(null);TRY.on=false;A.D.dsp.on=after;A.save();await A.applyDSP();A.applyVol()}   // già salvata: è la stessa cosa
  else{const p=calBase(null);p.id='prova';p.slotCurve=null;const fir=await calBuild(p,0,null);TRY.on=true;TRY.R=R;A.D.dsp.on=after;await A.setTrial({p,fir})}}finally{TRY.busy=false}render()}
async function tryStop(){clearTimeout(TRY.t);if(!TRY.on)return;TRY.on=false;TRY.R=null;A.D.dsp.on=TRY.was;await A.setTrial(null)}
// cambiata la curva o la forza mentre si ascolta: si risente subito quella nuova
function tryFresh(){if(!TRY.on)return;if(!['fil','esp'].includes(C().step)){tryStop();return}if(R&&R!==TRY.R&&!TRY.busy){clearTimeout(TRY.t);TRY.t=setTimeout(()=>{if(TRY.on&&R&&R!==TRY.R)tryPlay(A.D.dsp.on)},350)}}
window.addEventListener('hashchange',()=>{if(location.hash!=='#calibrazione')tryStop()});
const CVQ=[['music','Musica','Equilibrata, con un po\' di bassi. Va bene quasi sempre.'],['home','Cinema','Bassi pieni e alti morbidi, per i film.'],['harman','Calda','Più bassi e meno alti.'],['flat','Piatta','Come misurata, senza preferenze.']],INQ=[['soft','Delicata','Ritocca solo i picchi più forti.'],['normal','Normale','Consigliata.'],['strong','Decisa','Corregge di più, su tutte le frequenze.']],LIQ=[[300,'Solo i bassi più profondi','fino a 300 Hz'],[500,'Automatica: i bassi, dove la stanza conta di più','fino a 500 Hz'],[1000,'Bassi e voce','fino a 1000 Hz'],[20000,'Tutto il suono','tutta la gamma']];
// da dove parte la correzione dei bassi: di serie lo decide la misura (dove la cassa scende da sola si ferma). Un vuoto largo della stanza però somiglia
// alla fine della cassa: chi sa che le sue casse scendono di più lo dice qui. Serve solo se almeno una cassa principale lavora senza sub sotto gli 80 Hz
const LBQ=[[0,'Automatico','si ferma dove la cassa scende da sola'],[60,'Da 60 Hz','casse medie da scaffale'],[40,'Da 40 Hz','casse da pavimento'],[30,'Da 30 Hz','solo casse grandi']];
const loOk=()=>(C().intensity||'normal')!=='soft'&&chans().some(k=>k<3&&xoFor(k)==='large');
function resWords(S){const f=v=>String(Math.round(v*10)/10).replace('.',window.RC_LANG==='en'?'.':','),L=[];
 if(S.scoreAfter-S.scoreBefore<2)L.push('Le tue casse erano già a posto: cambia poco, ed è giusto così.');
 if(S.bassBefore!=null&&S.bassBefore-S.bassAfter>=0.5)L.push(`Bassi più regolari: picchi e buchi da ${f(S.bassBefore)} a ${f(S.bassAfter)} dB.`);
 if(S.voiceBefore!=null&&S.voiceBefore-S.voiceAfter>=0.3)L.push(`Voci più chiare: scarto da ${f(S.voiceBefore)} a ${f(S.voiceAfter)} dB.`);
 if(S.seatsBefore!=null&&S.seatsBefore-S.seatsAfter>=0.3)L.push(`Bassi più uguali tra i posti: differenza da ${f(S.seatsBefore)} a ${f(S.seatsAfter)} dB.`);
 const mn=Object.keys(R.ch).filter(k=>+k!==3&&+k<8).length;if(!mn)return['Ci sono solo misure dei sub: si correggono solo quelli, le altre casse restano com\'erano.',...L.filter(x=>!/^Le tue casse/.test(x))].slice(0,4);
 if(mn>1)L.push('Tutte le casse arrivano al tuo posto allo stesso volume e nello stesso momento.');return L.slice(0,4)}
// i numeri con accanto cosa vogliono dire e se va bene così
const votoSay=v=>`<p class="gsay">${TR('Voto della stanza, da 0 a 100: più alto è meglio, sopra 80 è già buono.')} ${TR(v>=80?'Il tuo va bene così.':v>=60?'Il tuo è discreto: con più punti misurati può salire.':'Il tuo è ancora basso: spesso aiutano più punti misurati o un\'altra posizione delle casse.')}</p>`;
function numSay(){if(!R)return'';const ks=Object.keys(R.ch).map(Number).filter(k=>k!==3),V=f=>Math.max(0,...ks.map(k=>Math.abs(+f(R.ch[k])||0))),t=V(x=>x.trim),d=V(x=>x.delay),n=(v,q)=>(Math.round(v*10**q)/10**q).toString().replace('.',window.RC_LANG==='en'?'.':','),inv=ks.some(k=>R.ch[k].inv&&!(R.girate||[]).includes(k))||(R.pol||out0(R)).length;
 return`<ul class="numsay"><li><b>${TR('Livello')}</b> ${TR('quanto una cassa viene alzata o abbassata perché suonino tutte uguali.')} ${TR(t<=6?`Qui al massimo ${n(t,1)} dB: va bene così.`:`Qui arriva a ${n(t,1)} dB, è tanto: controlla il volume di quella cassa sull'amplificatore.`)}</li>
  <li><b>${TR('Ritardo')}</b> ${TR('le casse vicine aspettano quelle lontane, così il suono arriva insieme.')} ${TR(d<=15?`Qui al massimo ${n(d,1)} ms, cioè ${n(d*.343,1)} metri di differenza: va bene così.`:`Qui arriva a ${n(d,1)} ms, cioè ${n(d*.343,1)} metri: è tanto, controlla che la stanza sia davvero così grande.`)}</li>
  <li><b>${TR('Fase')}</b> ${TR('dice se le casse spingono l\'aria tutte nello stesso momento.')} ${TR(inv?'Una cassa sembra girata: controlla i fili + e − (vedi l\'avviso).':'Qui vanno tutte insieme: va bene così.')}</li></ul>`}
const out0=r=>((r&&r.pol)||[]).filter(q=>q.sure);
// il voto è sempre di una calibrazione precisa: qui il suo nome, e se è salvata il voto salvato con lei (lo stesso che si legge in Volume)
function votoDi(){const S=CAL.summary(R),i=C().slots.findIndex(s=>s&&s.id===C().sourceSlotId),p=savedNow()&&i>=0&&A.D.dsp.presets.find(x=>x.id===C().sourceSlotId),v=p&&A.slotReport(p)?.summary;
 return p?{b:v?.scoreBefore??'—',a:v?.scoreAfter??'—',n:A.calNm(p.name),summary:v||null}:{b:S.scoreBefore,a:S.scoreAfter,n:'',summary:S}}
// con quali scelte è stato calcolato il voto: due banchi con scelte diverse hanno voti diversi, e qui si vede perché
const inSay=c=>(INQ.find(x=>x[0]===((c&&c.intensity)||'normal'))||INQ[0])[1],znSay=c=>((c&&c.intensity)||'normal')==='strong'||(c&&+c.limit)>=20000?'tutta la gamma':`fino a ${(c&&+c.limit)||500} Hz`;
const votoCon=()=>`<p class="gsay votoc">${TR('Voto calcolato con:')} <b>${TR(inSay(C()))}</b>, ${TR(znSay(C()))}${C().bm.on&&(C().intensity||'normal')!=='soft'?', '+TR(`bassi al subwoofer fino a ${C().bm.xover} Hz`):''}. ${votoMosso()||TR('Se cambi le scelte in Ascolta cambia anche il voto.')}${R&&R.art&&R.art.somma&&R.art.sup.some(x=>x.ch<8)?' '+TR('Nei bassi il voto guarda solo il subwoofer: con i bassi coordinati vale la riga «Casse e subwoofer insieme», in Ascolta › Bassi.'):''}</p>`;
// il voto si rifà solo quando cambia una scelta: qui si dice quale, così un punto in più o in meno non sembra un errore. Con le stesse scelte il voto è sempre lo stesso
let VM=null;
function votoMosso(){const c=C(),k=calKey(),v=votoDi().a,g=(c.groups||{}).fr||{},s={'Curva':g.base==='custom'?JSON.stringify(g.pts):g.base,'Quanto correggere':c.intensity||'normal','Aumento massimo':c.maxBoost,'Zona corretta':+c.limit||500,'Bassi: da dove correggere':+c.loB||0,'Bassi dei diffusori al subwoofer':c.bm.on?c.bm.xover:0,'Tipo di filtro':c.mode},o=VM;
 if(!o||o.d!==(M&&M.date))VM={k,v,s,d:M&&M.date,m:''};
 else if(o.k!==k){const w=Object.keys(s).filter(x=>s[x]!==o.s[x]).map(x=>TR(x));VM={k,v,s,d:o.d,m:v===o.v?'':`${TR(`Il voto è passato da ${o.v} a ${v} perché è cambiata una scelta:`)} ${w.length?w.join(', '):TR('nei dettagli')}.`}}
 return VM.m}window.RCScelte={intensita:inSay,zona:znSay,
 // fin dove corregge questa cassa, con le scelte salvate nel banco (20000 = tutta la gamma)
 fino:(c,k)=>{if(!c)return 20000;const g=c.perCh?(k===3?'sub':'k'+k):groupOf(k);return limitOf({...c,groups:c.groups||{}},g)}};
const votoNm=v=>v.n?`${TR('Calibrazione')} «${esc(v.n)}»`:TR('Calibrazione nuova, non ancora salvata');
function resBox(){const VT=votoDi();const c=C(),S=VT.summary,grp=c.groups[c.same&&selG!=='sub'?'fr':selG]||c.groups.fr,run=A.E.running,on=A.D.dsp.on,live=run&&(TRY.on||savedNow()),ex=isEx();
 const lq=LIQ.find(x=>x[0]===(+c.limit||500));
 const pick=(k,t,o,more)=>`<div class="rch${SQ[k]?' open':''}"><span>${t}</span><b>${esc(o)}</b>${sqBtn(k)}</div>${SQ[k]?`<div class="rcm">${more}</div>`:''}`,opt=(a,v,act,t,d)=>`<button data-c="${a}" data-v="${v}" class="${act?'act':''}"><b>${esc(t)}</b><small>${esc(d)}</small></button>`,
  // una riga con tutti i pulsanti in vista: [valore, nome, frase]; ora = la scelta attuale quando non è fra i pulsanti
  riga=(t,L,on,at,ora)=>{const q=L.find(x=>on(x[0]));return`<div class="mbr"><span class="mbt">${t}</span>${ora&&!q?`<b class="mbn">${esc(ora)}</b>`:''}<div class="mbs" role="group" aria-label="${t}">${L.map(([k,l,d])=>`<button ${at} data-v="${k}" class="${on(k)?'act':''}" aria-pressed="${!!on(k)}"${d?` title="${esc(d)}"`:''}>${esc(l)}</button>`).join('')}</div></div>${A.D.why&&q&&q[2]?GR.dice(esc(q[2])):''}`};
 return`${run||!A.viaVirt()?'':audBox()}<div class="resg"><div class="resl"><div class="resab" role="group" aria-label="Ascolta prima o dopo">
  <button class="resb${live&&!on?' act':''}" data-c="abset" data-v="0" aria-pressed="${live&&!on}"><small>Prima</small><b class="tc">${VT.b}</b><span>▶ Ascolta prima</span></button>
  <button class="resb dopo${live&&on?' act':''}" data-c="abset" data-v="1" aria-pressed="${live&&on}"><small>Dopo</small><b class="tc">${VT.a}</b><span>▶ Ascolta dopo</span></button></div>
  <p class="wzline resn">${TRY.busy?'Preparo la correzione…':live?(on?'Stai ascoltando <b>con</b> la correzione':'Stai ascoltando <b>senza</b> correzione')+(TRY.on?', non ancora salvata.':'.'):'Fai partire la tua musica e premi «Ascolta prima» e «Ascolta dopo».'}</p>${votoMosso()?`<p class="wzline votom" data-no-i18n>${votoMosso()}</p>`:''}
  ${tipoCor()}
  ${riga('Curva',CVQ,k=>grp.base===k,'data-c="rbase"',grp.base==='custom'?'Modificata a mano':(CAL.TARGETS[grp.base]||{name:'—'}).name.split(' (')[0])}
  ${(c.intensity||'normal')==='soft'?'':mbRow()+mbWhy()}
  ${loOk()?riga('Bassi: da dove correggere',LBQ,k=>(+c.loB||0)===k,'data-c="lob"',`da ${+c.loB||0} Hz`):`<div class="rch"><span>Bassi: da dove correggere</span><b>${c.bm.on&&(c.intensity||'normal')!=='soft'?`li suona il subwoofer, fino a ${c.bm.xover} Hz`:'Automatico'}</b>${c.bm.on?'<button class="sm sqc" data-vaif="incroci">Incroci</button>':''}</div>`}
  ${A.D.profSlotOn?`<div class="rch"><span>Profilo d'ascolto</span><b>${({film:'Film',music:'Musica',night:'Notte'})[A.D.profile]||'Film'}</b><button class="sm sqc" data-vaif="sinottico:1" title="Ogni profilo ricorda il suo banco: si cambia nella pagina Volume">Volume</button></div>`:riga("Profilo d'ascolto",[['film','Film','Per film e serie.'],['music','Musica','Per la musica.'],['night','Notte','Per la sera: esplosioni più morbide.']],k=>(A.D.profile||'film')===k,'data-a="prof"')}
  ${riga('Quanto correggere',INQ,k=>(c.intensity||'normal')===k,'data-c="wint"')}
  ${(c.intensity||'normal')==='strong'?'':pick('lq','Zona corretta',lq&&lq[0]===500?'Automatica':lq?lq[1]:`fino a ${c.limit} Hz`,`<div class="rco">${LIQ.map(([k,l,d])=>opt('rlim',k,(+c.limit||500)===k,l,d)).join('')}</div>`)}
  <details class="resw" ontoggle="window.__resw=this.open"${window.__resw?' open':''}><summary>Cosa è migliorato</summary><p class="votn" data-no-i18n>${votoNm(VT)}</p>${S?votoSay(VT.a):''}<ul class="reslist">${S?resWords(S).map(x=>`<li>${x}</li>`).join(''):''}</ul></details>
  ${bigOn()?'<p class="wzline">⚠ Aumento oltre 6 dB: parti a volume basso.</p>':''}${!(c.mics[0]&&c.mics[0].pts)&&!(M&&M.src==='REW')?'<p class="wzline bad">Manca il file di calibrazione del microfono: la correzione è affidabile solo nei bassi. <button class="sm" data-c="vai" data-s="mic">Carica il file</button></p>':''}</div><div class="resr">${baBig()}</div></div>
  <button class="resd" data-c="det" aria-expanded="${!!detOn()}">${detOn()?'▴ Nascondi i dettagli':'▾ Vedi i dettagli'}<small>${ex?'grafico, canali e tutte le regolazioni':'grafico e curva'}</small></button>`}
// curva scelta nella pagina del risultato: vale per tutte le casse, sub compreso (gruppo per gruppo si sceglie nei dettagli)
function setBase(k){const c=C();if(!CAL.TARGETS[k])return;snapT();for(const g of Object.values(c.groups)){g.base=k;g.pts=CAL.targetPts(k)}A.save();R=null;render()}
const detOn=()=>!!((C().det||{})[isEx()?'x':'s']);
function filPage(){const c=C();if(!M||!measured().length)return'<div class="vbbox"><b class="vbt">Mancano le misure</b><p>Per ascoltare la differenza serve almeno un punto misurato. Premi «Vai a misurare» qui sotto.</p></div>';if(!R)R=compute();
 return detOn()?`<div class="resmini"><b class="tc">${votoDi().b} → ${votoDi().a}</b><span><span data-no-i18n class="votn">${votoNm(votoDi())}</span><small>voto della stanza: più alto è meglio, sopra 80 è già buono</small></span><div class="wzab2" role="group" aria-label="Ascolta prima o dopo"><button class="${A.D.dsp.on?'':'act'}" data-c="abset" data-v="0">Ascolta prima</button><button class="${A.D.dsp.on?'act':''}" data-c="abset" data-v="1">Ascolta dopo</button></div>${TRY.on?'<small>Ascolti la correzione nuova, non ancora salvata.</small>':''}<button class="sm" data-c="det">▴ Nascondi i dettagli</button></div>${tipoCor(1)}${isEx()?vFil():wFil()}`:resBox()}
// L e R uniti o separati, ritardi L/R, casse lasciate com'erano: in Esperto
const lrSep=()=>chans().includes(0)&&chans().includes(1)?`<label class="chk wzlr" title="Uniti: sopra i 300 Hz L e R ricevono la stessa correzione (immagine stereo stabile). Separati: ognuna la sua"><input type="checkbox" data-c="lrsep"${C().linkLR===false?' checked':''}> Correggi L e R separatamente</label>`:'';
const keptTxt=()=>R&&R.kept&&R.kept.length?`<p class="wzline">Lasciati come sono: ${R.kept.map(k=>A.LBL[k]).join(', ')}</p>`:'';
// Semplice mostra pochi comandi: se una scelta fatta in Esperto agisce ancora, lo dice
const xpOn=()=>{const c=C(),L=[];if(c.art&&c.art.on)L.push('Bassi coordinati');if(c.linkLR===false)L.push('L e R separati');if(c.lrSame)L.push('Ritardi L/R uguali');if(c.softFixBig&&c.intensity==='soft')L.push('Corrette anche le differenze grandi');return L};
function wFil(){const c=C();if(!M||!measured().length)return'<div class="wzempty">Prima misura almeno un punto.</div>';
 if(!R)R=compute();const gl=liveCG();if(!gl.some(g=>g.id===selG))selG=gl[0].id;
 const grp=c.groups[c.same&&selG!=='sub'?'fr':selG],ks=cgFind(selG).ch.filter(k=>R.ch[k]),S=CAL.summary(R);
 const Q=[['music','Musica'],['home','Cinema'],['harman','Calda'],['flat','Piatta']];
 return`<div class="wzfil"><div class="wzgraph"><canvas id="cfGraph" class="fgraph" aria-label="Misura, obiettivo e risultato"></canvas>${view.time?'<canvas id="cfTime" class="tgraph" aria-label="Risposta nel tempo"></canvas>'+GR.dice("Come parte un colpo secco. Più la linea sale di colpo e torna presto a zero, più il suono è preciso."):''}
  <div class="leg big">${ks.length>1?ks.map(k=>`<span><i class="sw" style="background:${COL[k]}"></i> ${A.LBL[k]}</span>`).join(''):''}${gBefAft(1,ks.length>1)}${view.room&&selG!=='sub'?'<span><i class="sw" style="background:${GC.stanza}"></i> proposta per la stanza</span>':''}${rangeTxt()}<span class="tc" id="cfTip"></span></div>${GR.dice(ks.length>1?"Il suono della tua stanza, dai bassi (a sinistra) agli acuti (a destra). Tratteggiato: prima. Pieno: dopo. Più il pieno sta vicino alla linea Obiettivo, meglio è.":"Il suono della tua stanza, dai bassi (a sinistra) agli acuti (a destra). Grigio: prima. Azzurro: dopo. Più l\'azzurro sta vicino alla linea Obiettivo, meglio è.")}
  ${ks.length&&ks.every(k=>R.ch[k].kept)?rangeHelp():''}
  ${grp.base==='custom'?'<div class="wzrow" style="margin:6px 0 0"><button data-c="treset" title="Torna alla curva calcolata">Togli tutte le modifiche</button></div>':''}</div>
 <div class="wzside"><h3>Curva</h3><div class="wzseg wrap">${Q.map(([k,l])=>`<button data-c="wbase" data-v="${k}" class="${grp.base===k?'act':''}">${l}</button>`).join('')}</div>
  <button class="wzroomb${view.room?' act':''}" data-c="wroom" title="Una curva proposta dalle misure e dai dati della tua stanza">📐 Curva per la tua stanza</button>
  <h3>Canali</h3><div class="wzgrp">${gl.map(g=>`<button class="${g.id===selG?'act':''}" data-c="grp" data-v="${g.id}">${esc(g.name)}</button>`).join('')}</div>
  ${R.softBig&&R.softBig.length?softNote():''}${R.ch[0]&&R.ch[1]&&!c.lrSame&&Math.abs((R.ch[0].delay||0)-(R.ch[1].delay||0))>0.15?lrCheck():timeNote()}${bigOn()?`<p class="wzline">⚠ Aumento fino a 12 dB sbloccato.</p>`:protLine()}
  ${(x=>x.length?`<p class="wzline">Scelte fatte in Esperto, ancora attive:</p><ul class="wzxl">${x.map(t=>`<li>${t}</li>`).join('')}</ul>`:'')(xpOn())}
  ${!(c.mics[0]&&c.mics[0].pts)&&!(M&&M.src==='REW')?'<p class="wzline bad">Manca il file di calibrazione del microfono.</p>':''}${M&&M.src==='REW'?'<p class="wzline">Misure importate da REW (la calibrazione del microfono è già dentro).</p>':''}</div>${view.room&&selG!=='sub'?roomBox():''}</div>`}
// «Delicata»: livelli e ritardi lasciati come sono; elenco delle differenze grandi con la scelta di correggerle
// stato vero dei bassi coordinati di una calibrazione salvata: accesi non vuol dire che lavorano
function bassState(p){const a=p&&(p.calibOrig&&p.calibOrig.bassCoord||p.bassCoord);   // quello con cui è stato salvato: le scelte che si stanno provando non cambiano la scritta del banco
 if(!p||!p.calib||!a||!a.on||p.noSub||!A.chList().includes(3))return'';
 const w=!!p.artch||(p.bassSup||[]).some(x=>x&&x.ch<8),few=p.calib.bassFew!==undefined?!!p.calib.bassFew:(+p.calib.positions||0)<3;
 const t=!w?(few?'Bassi coordinati: in attesa, servono 3 punti misurati':'Bassi coordinati: spenti dal calcolo, con queste misure non migliorano'):!(p.bm&&p.bm.on)?'Bassi coordinati: attivi solo sul canale LFE dei film (incrocio spento)':'Bassi coordinati: attivi';
 return`<small class="slbass${w?'':' bad'}">${t}</small>`}
const artXo=()=>C().art.on&&!C().bm.on?'<p class="note bad">L\'incrocio dei bassi è spento: i bassi coordinati lavorano solo sul canale LFE dei film, sulla musica stereo non cambia niente.</p>':'';
function softNote(){const c=C();if(c.intensity!=='soft'||!R||!R.softBig)return'';const B=R.softBig;
 const tx=x=>x.kind==='level'?`${A.LBL[x.k]} ${x.v>0?'+':''}${String(x.v).replace('.',',')} dB`:x.kind==='delay'?`${A.LBL[x.k]} ${String(x.v).replace('.',',')} ms`:`Sub ${x.inv?'polarità invertita, ':''}${String(Math.round(x.v*10)/10).replace('.',',')} ms`;
 if(!B.length)return'<p class="wzline">Livelli e ritardi restano come sono: le differenze misurate sono piccole (sotto 1 dB e 0,2 ms).</p>';
 return`<p class="wzline${c.softFixBig?'':' bad'}">${c.softFixBig?'Corrette anche le differenze grandi':'Livelli e ritardi restano come sono, ma ci sono differenze grandi'}: ${B.map(tx).join(' · ')}</p><button class="sm" data-c="softbig">${c.softFixBig?'Lasciale come sono':'Correggi anche queste'}</button>`}
/* 3.16.21 (misure di Mauro Ottonello): i ritardi si possono usare solo se il tempo delle misure è sicuro. Restituisce '' oppure il motivo.
   - il riferimento di tempo o le 3 misure di fila dicono che il tempo è saltato;
   - tra un punto e l'altro la differenza di arrivo L/R cambia più di quanto è possibile spostando il microfono di quei centimetri;
   - misure passate dal motore (WASAPI esclusivo, ASIO) prima della 3.16.21, senza un controllo riuscito. */
function timeBad(){if(!M||!M.positions||M.src==='REW')return'';const P=M.positions,p0=P[0];if(!p0)return'';const sure=(p,i)=>p.tref&&p.tref.ok&&(i>0||!p.rep||p.rep.ok);
 if((p0.tref&&!p0.tref.ok)||(p0.rep&&!p0.rep.ok))return'jump';
 const pts=(ARR[(M.arr||'').split('|')[0]]||ARR[C().arr]||{pts:[]}).pts,df=p=>p&&p.ch[0]&&p.ch[1]&&p.ch[0].arr!=null&&p.ch[1].arr!=null?p.ch[1].arr-p.ch[0].arr:null,d0=df(p0);
 // limite: 2 volte lo spostamento diviso la velocità del suono, con metà in più per chi mette il microfono a occhio
 if(d0!=null&&P.some((p,i)=>{if(!i||!p||!pts[i])return false;const d=df(p);return d!=null&&Math.abs(d-d0)>3*Math.hypot(...pts[i].slice(0,3))/343+0.0008}))return'points';
 // vale per ogni punto, non solo il primo: anche gli altri contano nella fase corretta e nell'allineamento del sub
 if(P.some((p,i)=>{if(!p||p.clk||sure(p,i))return false;const e=p.ch[0]||Object.values(p.ch)[0],v=String(e&&e.fp||'').split('|');return v[0]==='v2'&&/^(asio|exclusive)$/.test(v[3])&&v[4]!=='cam'}))return'old';
 return''}
const TIMEBAD={jump:'Ritardi non sicuri: durante le misure il tempo tra microfono e scheda è saltato. Rimisura il punto 1 prima di usare questa correzione.',
 points:'Ritardi non sicuri: tra un punto e l\'altro gli arrivi di sinistra e destra cambiano più di quanto è possibile. Rimisura tutti i punti.',
 old:'Ritardi non sicuri: queste misure sono state fatte in WASAPI esclusivo o ASIO con una versione precedente, che poteva sbagliare i ritardi. Rimisura i punti.'};
// sub con un arrivo dubbio (vedi CAL.lateOnset), nelle misure in memoria: si calcola dalle risposte salvate, che restano uguali. [{p,k,ms}]
let subDbt=null;
function subDoubt(){if(!M)return[];const key=[M.date,M.positions.length,M.positions.map(p=>p&&p.date)].join('|');if(subDbt&&subDbt.M===M&&subDbt.key===key)return subDbt.v;const v=[];
 M.positions.forEach((p,i)=>{if(p)for(const k of Object.keys(p.ch).map(Number))if((k===3||k>=8)&&p.ch[k]&&p.ch[k].ir){const ms=CAL.lateOnset(CAL.irDec(p.ch[k].ir),M.fs||48000,p.ch[k].snr);if(ms)v.push({p:i,k,ms})}});
 subDbt={M,key,v};return v}
const subText=v=>TR(`Arrivo del sub dubbio (${v.map(x=>`${x.k===3?'':NAMES[x.k]+', '}${{en:'point',de:'Punkt'}[window.RC_LANG]||'punto'} ${x.p+1}: ${String(x.ms).replace('.',window.RC_LANG==='en'?'.':',')} ms`).join(' · ')}). Il suono arriva prima piano e poi forte, e il ritardo del sub può essere sbagliato di 7-15 ms. Non ho cambiato niente: rimisura quel punto; se si ripete, controlla l'incrocio con la misura di verifica.`);
const subNote=()=>{const v=subDoubt();return v.length?`<p class="wzline bad">⚠ <span>${esc(subText(v))}</span></p>`:''};
const timeNote=()=>timeNote0()+subNote();
const timeNote0=()=>{const t=timeBad();return t?`<p class="wzline bad timebad">⚠ <span>${TIMEBAD[t]}</span></p>`:''};
// controllo del centro: differenza di ritardo L/R (se il punto 1 non era al centro, i ritardi spostano l'immagine)
function lrCheck(){const c=C();if(!R||!R.ch[0]||!R.ch[1])return timeNote();const d=Math.abs((R.ch[0].delay||0)-(R.ch[1].delay||0)),cm=Math.round(d*34.3),dl=Math.round(((R.ch[0].trim||0)-(R.ch[1].trim||0))*10)/10;
 const bad=d>0.15&&!c.lrSame;
 return`${timeNote()}<p class="wzline${bad?' bad':''}">Centro L/R: ${c.lrSame||d<0.005?'ritardi uguali':`${d.toFixed(2)} ms di differenza (${cm} cm)`} · ${dl?`livelli ${dl>0?'+':''}${String(dl).replace('.',',')} dB (L rispetto a R)`:'livelli uguali'}${bad?' · se il microfono non era al centro, rimettilo al centro e rimisura il punto 1':''}</p>${R.lrp?`<p class="wzline">${R.lrp.ok?'Sinistra e destra sono messe in fase sul suono diretto.':'La fase tra sinistra e destra non è chiara in queste misure: uso il momento in cui arriva il suono. Per una risposta più sicura misura almeno 5 punti.'}</p>`:''}${d>0.15||c.lrSame?`<button class="sm" data-c="lrsame">${c.lrSame?'Usa i ritardi misurati':'Ritardi L/R uguali'}</button>`:''}`}

// passo FIR: una riga per scelta, la consigliata (fase minima) già scelta; vale quando salvi in «Salva e attiva»
// ritardi scritti in pagina: dipendono dalla frequenza a cui sono calcolati i filtri (quella delle misure; se non ce ne sono,
// quella di uscita). Il motore ricampiona i FIR alla frequenza di uscita mantenendo gli stessi millisecondi.
function firMs(){const fs=(M&&M.fs)||(A.E&&A.E.st&&A.E.st.output&&A.E.st.output.rate)||48000,c=C();
 return{fs,mix:Math.round(c.pre/fs*1000),lin:Math.round(LINTAPS(fs)/2/fs*1000)}}
// tipo di correzione: sempre in vista al passo Ascolta, prima di Salva (Mauro Ottonello non la trovava: stava solo nei dettagli).
// tutte = con i dettagli aperti: gli stessi pulsanti su una riga, più la fase lineare, e la frase della scelta attuale
function tipoCor(tutte){const c=C(),ms=firMs(),off=c.mode==='mix'&&R&&R.mixOff;
 const L=[['peq','Equalizzatore','','Pochi filtri semplici, fino a 12 per cassa. Leggero, va bene anche su un PC lento. Nessun ritardo in più.'],
  ['fir','FIR fase minima','consigliata','Corregge con più precisione. Va bene per film, musica e giochi. Nessun ritardo in più.'],
  ['mix','FIR fase mista','da provare a orecchio',off?(R.preOff?'In questa stanza correggere anche i tempi dei bassi non aiuta: suona come la fase minima, senza ritardo in più.':`In questa stanza correggere anche i tempi dei bassi non aiuta: suona come la fase minima, ma circa ${ms.mix} ms dopo. Meglio la fase minima.`):`Prova a correggere anche i tempi dei bassi. Se le voci perdono fuoco, torna alla minima. Ritardo: circa ${ms.mix} ms in più.`],
  ['lin','FIR fase lineare','',`Corregge solo il volume delle frequenze. È la scelta con più ritardo, circa ${ms.lin} ms: solo se sposti l'audio nel lettore video.`]].filter(x=>x[0]!=='lin'||tutte||c.mode==='lin'),
  b=([k,t,g,d])=>{const on=c.mode===k;return`<button class="tcb${on?' act':''}" role="radio" aria-checked="${on}" data-c="wmode" data-v="${k}"><b>${t}</b>${g?` <em>${g}</em>`:''}${tutte?'':`<small>${d}</small>`}</button>`};
 return`<div class="tipo${tutte?' mini':''}" id="tipoCor"><span class="mbt" id="tipoT">Tipo di correzione</span><div class="tipl" role="radiogroup" aria-labelledby="tipoT">${L.map(b).join('')}</div>${tutte?`<p class="wzline">${(L.find(x=>x[0]===c.mode)||L[1])[3]}</p>`:''}</div>`}
function wEsp(){const c=C();if(!M||!measured().length)return'<div class="vbbox"><b class="vbt">Mancano le misure</b><p>Per salvare serve almeno un punto misurato. Premi «Vai a misurare» qui sotto.</p></div>';
 if(!R)R=compute();const S=CAL.summary(R),j=saveTo(),sv=savedNow(),ok=i=>c.slots[i]&&A.D.dsp.presets.some(p=>p.id===c.slots[i].id),cvn=(CAL.TARGETS[c.groups.fr.base]||{name:'Personalizzata'}).name.split(' (')[0];
 const card=i=>{const o=ok(i),cur=o&&A.D.dsp.cur===c.slots[i].id;return`<div class="wzslot${j===i?' sel':''}"><b>Banco ${i+1}</b><span>${o?esc(A.calNm(slotName(i))):'libero'}</span>${cur?'<small class="ok">● in uso</small>':''}
   <div class="wzrow">${j===i?'<small>si salva qui</small>':`<button class="sm" data-c="posto" data-i="${i}">Salva qui</button>`}${o&&!cur?`<button class="sm" data-c="useslot" data-i="${i}">Usa questa</button>`:''}${o?`<button class="sm" data-c="reopen" data-i="${i}" title="Riapre misure e scelte di questa calibrazione: cambi quello che vuoi senza misurare di nuovo">Riapri e modifica</button>`:''}</div></div>`};
 const name=ok(j)?A.calNm(slotName(j)):(c.slotNames||{})[j]||cvn;
 return`<div class="wzwrap sqw">${timeNote()}${sv?`<div class="sq ok"><div class="sqp">${ico('ok')}<div class="sqt"><b>Salvata${A.E.running&&A.D.dsp.on?' e attiva':''}</b><span>${esc(A.calNm(A.curPreset().name))} · voto della stanza ${votoDi().b} → ${votoDi().a}</span></div></div></div>`:''}
  ${sqBox('esp',{art:ico('save'),tag:sv?'':ok(j)?'Prende il posto di quella di prima (ne resta una copia)':'Banco '+(j+1)+', libero',raw:1,t:`<label class="sqn">Nome <textarea class="slotnm" data-i="${j}" rows="1" maxlength="60" placeholder="${esc(cvn)}" aria-label="Nome della calibrazione">${esc(name)}</textarea></label>`,s:'Puoi tenerne fino a 4 e passare dall\'una all\'altra.',btn:'Cambia banco',more:`<div class="wzslots">${[0,1,2,3].map(card).join('')}</div>`})}
  ${subNuovo()}${casDice()}${ctlMale()}${baBig()}
  ${sqBox('exp',{t:'Ti serve in un altro programma?',s:'Equalizer APO, CamillaDSP, miniDSP, Roon, REW, Audyssey.',btn:'Esporta',more:`${expTapsRow()}${A.spkOn()?'<p class="bad">La correzione della cassa non è in questi file: si salva a parte dalla sua pagina.</p>':''}<div class="row wzexp"><button data-c="expfilt" title="FIR in WAV, EqualizerAPO, PEQ in txt e csv, miniDSP, CamillaDSP, pacchetto Roon, curva obiettivo">Esporta filtri…</button><button data-c="expady" title="Per amplificatori Denon e Marantz con l'app MultEQ Editor (in prova)">Curva per Audyssey (.ady)…</button><button data-c="rewba" title="PRIMA e DOPO la correzione in file .txt e .wav da aprire in REW">Esporta per REW (prima e dopo)</button></div>`})}
  ${sqBox('tab',{t:'Livelli e ritardi calcolati',s:'Quanto cambia ogni cassa.',btn:'Vedi',more:`<table class="wztab"><thead><tr><th>Cassa</th><th>Livello</th><th>Ritardo</th></tr></thead><tbody>${Object.entries(R.ch).map(([k,r])=>`<tr><td><b style="color:${COL[k]}">${A.LBL[k]}</b> ${NAMES[k]}</td><td class="tc">${r.trim>0?'+':''}${String(r.trim).replace('.',',')} dB</td><td class="tc">${String(r.delay).replace('.',',')} ms</td></tr>`).join('')}</tbody></table>${coppieHtml()}`})}</div>`}

/* ---------- 3.13: Curve e filtri ed Esporta (Avanzate) senza scorrere: i pannelli laterali si aprono uno alla volta ---------- */
const ACC={fil:null,esp:null};
const ACCO={};
// Esperto: la pagina scorre, quindi questi riquadri partono tutti aperti; chi ne chiude uno lo ritrova chiuso
function ownPanels(step,L){const key=p=>step+':'+p.querySelector(':scope > h3').textContent.trim(),set=(p,o)=>{p.classList.toggle('closed',!o);p.querySelector(':scope > h3').setAttribute('aria-expanded',o)};
 for(const p of L){p.classList.add('acc');set(p,ACCO[key(p)]!==false);const h=p.querySelector(':scope > h3');h.setAttribute('role','button');h.tabIndex=0;h.onclick=()=>{const o=p.classList.contains('closed');ACCO[key(p)]=o;set(p,o)};h.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();h.onclick()}}}}
function accPanels(step){const box=step==='fil'?document.querySelector('#calView .side2'):document.querySelector('#calView .ovg2');if(!box)return;
 const all0=[...document.querySelectorAll(step==='fil'?'#calView .side2 > .panel':'#calView > .panel, #calView .ovg2 > .panel')].filter(p=>p.querySelector(':scope > h3'));
 // Esperto: i pannelli di «Livelli, ritardi e consigli» e di «Salva e attiva» si aprono ognuno per conto suo; all'inizio sono aperti quelli che stanno nello schermo
 const own=document.body.classList.contains('simple')?[]:all0.filter(p=>step==='esp'||p.classList.contains('t-room')),all=all0.filter(p=>!own.includes(p));
 if(own.length)ownPanels(step,own);
 // il grafico ha la sua altezza (cornice.css): qui si ridisegna soltanto
 const filH=()=>{if(step==='fil')requestAnimationFrame(()=>{try{drawFil()}catch(e){}})};
 if(all.length<2||step==='esp'&&own.length){filH();return}const key=p=>p.querySelector(':scope > h3').textContent.trim();
 // Semplice: aperto il primo pannello; Esperto (tanti pannelli): tutti chiusi finché non se ne apre uno, così la pagina sta in uno schermo
 const simp=document.body.classList.contains('simple'),mk=step+(simp?'S':'E');
 if(ACC[mk]===undefined)ACC[mk]=simp||step==='esp'?key(all.find(p=>!(simp&&p.classList.contains('adv')))||all[0]):'';
 if(ACC[mk]&&!all.some(p=>key(p)===ACC[mk]))ACC[mk]='';ACC[step]=ACC[mk];
 for(const p of all){p.classList.add('acc');const h=p.querySelector(':scope > h3');h.setAttribute('role','button');h.tabIndex=0;h.setAttribute('aria-expanded',key(p)===ACC[step]);
  p.classList.toggle('closed',key(p)!==ACC[step]);
  h.onclick=()=>{ACC[step]=ACC[mk]=key(p)===ACC[step]?'':key(p);for(const q of all){const o=key(q)===ACC[step];q.classList.toggle('closed',!o);q.querySelector(':scope > h3').setAttribute('aria-expanded',o)}if(step==='fil')requestAnimationFrame(()=>{try{drawFil()}catch(e){}})};
  h.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();h.onclick()}}}
 // Curva in Esperto: i pannelli a destra sono schede, una alla volta, così tutto sta nello schermo e il grafico tiene il suo posto
 const tabs=all.filter(p=>p.dataset.t);
 if(step==='fil'&&!simp&&tabs.length>1){
  if(!tabs.some(p=>key(p)===ACC[step])){ACC[step]=ACC[mk]=key(tabs.find(p=>p.classList.contains('cvp'))||tabs[0])}
  const bar=document.createElement('div');bar.className='acctabs';bar.setAttribute('role','tablist');box.classList.add('tabbed');
  const paint=()=>{for(const p of tabs)p.classList.toggle('closed',key(p)!==ACC[step]);bar.innerHTML=tabs.map((p,i)=>`<button role="tab" data-i="${i}" aria-selected="${key(p)===ACC[step]}" class="${key(p)===ACC[step]?'act':''}">${p.dataset.t}</button>`).join('');box.classList.toggle('nowhy',!(window.RCSchede&&window.RCSchede.why()))};
  bar.onclick=e=>{const b=e.target.closest('button');if(!b)return;ACC[step]=ACC[mk]=key(tabs[+b.dataset.i]);paint();filH()};
  paint();box.prepend(bar)}
 filH()}

/* ---------- 3.12: tutte le misure, come in REW: curve singole sovrapposte (punti × canali) e medie prima/dopo ---------- */
const MZ={mode:'one',sm:12,lo:false,ch:null,pt:null};
const MZCOL=COL;
const mzName=k=>k===3?(extraSubs().length||M&&M.positions.some(p=>p&&Object.keys(p.ch).some(x=>+x>=8))?'Sub 1 (SW1)':'Sub'):k>=8?`Sub ${k-6} (SW${k-6})`:A.LBL[k];
function mzChs(){const s=new Set();for(const p of (M&&M.positions)||[])if(p)for(const k of Object.keys(p.ch))s.add(+k);return[...s].sort((a,b)=>(a===3?2.5:a)-(b===3?2.5:b))}
// media in potenza di più curve in dB
function mzAvg(list){if(!list.length)return null;return GRID.map((_,i)=>10*Math.log10(list.reduce((x,m)=>x+Math.pow(10,m[i]/10),0)/list.length))}
// somma dei sub così come sono (senza ritardi e livelli di RoomCurve), punto per punto, poi media
function mzSubSum(ks){const L=[];for(const p of M.positions){if(!p)continue;const es=ks.map(k=>p.ch[k]).filter(e=>e&&e.re&&e.im);if(es.length<2)continue;
  const off=es.map(e=>{const d=[];GRID.forEach((f,j)=>{if(f>=25&&f<=200)d.push(e.mag[j]-10*Math.log10(e.re[j]*e.re[j]+e.im[j]*e.im[j]+1e-24))});d.sort((x,y)=>x-y);return d.length?d[d.length>>1]:0});
  L.push(GRID.map((_,j)=>{let re=0,im=0;es.forEach((e,q)=>{const g=Math.pow(10,off[q]/20);re+=e.re[j]*g;im+=e.im[j]*g});return 10*Math.log10(re*re+im*im+1e-24)}))}
 return mzAvg(L)}
function mzOpen(){if(!M||!measured().length){A.toast('Prima misura o importa almeno un punto');return}
 const chs=mzChs(),ms=measured();MZ.ch=(MZ.ch||[]).filter(k=>chs.includes(k));if(!MZ.ch.length)MZ.ch=chs.slice();MZ.pt=(MZ.pt||[]).filter(i=>ms.includes(i));if(!MZ.pt.length)MZ.pt=ms.slice();
 let b=$('#mzBox');if(!b){b=document.createElement('div');b.id='mzBox';b.className='rewdlg mzdlg';document.body.appendChild(b)}b.hidden=false;mzPaint()}
function mzPaint(){const b=$('#mzBox');if(!b||b.hidden)return;const chs=mzChs(),pts=measured(),subs=chs.filter(k=>k===3||k>=8),pn=i=>{const q=ARR[arrBase(C().arr)].pts[i];return`${i+1}`};
 const seg=(v,l)=>`<button class="${MZ.mode===v?'act':''}" data-mz="mode" data-v="${v}">${l}</button>`;
 b.innerHTML=`<div class="rewbox mzbox"><div class="mzhead"><h3>Tutte le misure</h3><button class="sm" data-mz="close">Chiudi</button></div>
  <div class="mzbar"><div class="mzseg">${seg('one','Singole (come REW)')}${seg('avg','Medie: prima, dopo, obiettivo')}${subs.length?seg('sub','Subwoofer'):''}</div>
   <label>Lisciatura <select data-mz="sm">${[[3,'1/3 ott'],[6,'1/6 ott'],[12,'1/12 ott'],[24,'1/24 ott'],[48,'1/48 ott']].map(([v,l])=>`<option value="${v}"${MZ.sm===v?' selected':''}>${l}</option>`).join('')}</select></label>
   <label class="chk"><input type="checkbox" data-mz="lo"${MZ.lo||MZ.mode==='sub'?' checked':''}${MZ.mode==='sub'?' disabled':''}> Zoom sui bassi (15–300 Hz)</label></div>
  <div class="mzpick"><span class="mzl">Canali</span>${chs.map(k=>`<label class="mzc" style="--c:${MZCOL[k]}"><input type="checkbox" data-mz="ch" data-v="${k}"${MZ.ch.includes(k)?' checked':''}><i></i>${esc(mzName(k))}</label>`).join('')}<button class="sm" data-mz="chall">Tutti</button><button class="sm" data-mz="chnone">Nessuno</button></div>
  ${MZ.mode==='one'?`<div class="mzpick"><span class="mzl">Punti</span>${pts.map(i=>`<label class="mzc"><input type="checkbox" data-mz="pt" data-v="${i}"${MZ.pt.includes(i)?' checked':''}>${pn(i)}</label>`).join('')}<button class="sm" data-mz="ptall">Tutti</button><button class="sm" data-mz="ptnone">Nessuno</button></div>`:''}
  ${MZ.mode==="sub"&&subs.length>1?`<details><summary>Σ · dB / ° · Simula i sub</summary><div id="subBench"></div></details>`:""}<canvas id="mzCv" height="420"></canvas>${GR.dice("Le misure fatte in stanza, dai bassi (a sinistra) agli acuti (a destra). Un colore per cassa.")}<div class="mzleg" id="mzLeg"></div><p class="note" id="mzTip">Passa sul grafico per leggere i valori.</p></div>`;
 const bench=$('#subBench');if(bench)RCSubBench.mount(bench,M.positions,GRID,subs,MZCOL,true,mzName);
 requestAnimationFrame(mzDraw)}
function mzSeries(){const out=[],sm=MZ.sm,S=m=>CAL.smooth(m,sm);
 if(MZ.mode==='one'){for(const k of MZ.ch)for(const i of MZ.pt){const e=M.positions[i]&&M.positions[i].ch[k];if(e)out.push({c:MZCOL[k],w:1.3,a:MZ.pt.length>1?0.75:1,d:S(e.mag),l:`${mzName(k)} · punto ${i+1}`})}}
 else if(MZ.mode==='avg'){R=R||compute();for(const k of MZ.ch){const r=R&&R.ch[k];if(!r)continue;out.push({c:MZCOL[k],w:1.8,a:0.8,dash:GR.TR,d:S(r.meas),l:`${mzName(k)} · prima`},{c:MZCOL[k],w:2.4,a:1,d:S(r.pred),l:`${mzName(k)} · dopo`},{c:MZCOL[k],w:1.4,a:0.9,dash:[6,5],d:r.target,l:`${mzName(k)} · obiettivo`})}}
 else{R=R||compute();const ks=mzChs().filter(k=>(k===3||k>=8)&&MZ.ch.includes(k));
  for(const k of ks){const L=M.positions.filter(p=>p&&p.ch[k]).map(p=>p.ch[k].mag);const av=mzAvg(L);if(av)out.push({c:MZCOL[k],w:1.3,a:0.8,d:S(av),l:`${mzName(k)} · media dei punti`})}
  const raw=ks.length>1?mzSubSum(ks):null;if(raw)out.push({c:GC.stanza,w:1.8,a:0.9,dash:[2,3],d:S(raw),l:'Sub insieme, come sono (senza RoomCurve)'});
  const r=R&&R.ch[3];if(r){out.push({c:GC.prima,w:1.8,a:1,dash:GR.TR,d:S(r.meas),l:ks.length>1?'Sub insieme · prima (allineati, senza EQ)':'Sub · prima'},{c:GC.dopo,w:3.2,a:1,d:S(r.pred),l:ks.length>1?'Sub insieme · dopo':'Sub · dopo'},{c:GC.obiettivo,w:2,a:1,dash:[7,5],d:r.target,l:'Obiettivo'})}}
 return out}
function mzDraw(){const cv=$('#mzCv');if(!cv)return;const dpr=window.devicePixelRatio||1,W=cv.clientWidth||900,H=420;cv.width=W*dpr;cv.height=H*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const lo=MZ.lo||MZ.mode==='sub',f0=lo?15:20,f1=lo?300:20000,ser=mzSeries(),dk=document.documentElement.classList.contains('dark');
 const ix=GRID.map((f,i)=>f>=f0&&f<=f1?i:-1).filter(i=>i>=0);let mx=-1e9,mn=1e9;for(const s of ser)for(const i of ix){const v=s.d[i];if(isFinite(v)){if(v>mx)mx=v;if(v<mn)mn=v}}
 if(!ser.length){g.fillStyle=dk?'#aaa':'#666';g.font='14px system-ui';g.fillText('Scegli almeno un canale e un punto',60,H/2);$('#mzLeg').innerHTML='';return}
 const top=Math.ceil((mx+3)/5)*5,bot=Math.max(top-60,Math.floor((mn-3)/5)*5),X=f=>GL+Math.log(f/f0)/Math.log(f1/f0)*(W-GW),Y=v=>12+(top-v)/(top-bot)*(H-40);
 g.strokeStyle=dk?'rgba(255,255,255,.12)':'rgba(0,0,0,.09)';g.fillStyle=dk?'#aaa':'#667';g.font=GR.font(W);g.lineWidth=1;
 for(let v=bot;v<=top;v+=5){g.beginPath();g.moveTo(GL,Y(v));g.lineTo(W-GR2,Y(v));g.stroke();g.textAlign='right';if((v-bot)%10===0)g.fillText(v+' dB',GL-7,Y(v)+5)}
 for(const f of [15,20,30,40,50,60,80,100,150,200,300,500,1000,2000,5000,10000,20000])if(f>=f0&&f<=f1){g.beginPath();g.moveTo(X(f),12);g.lineTo(X(f),H-28);g.stroke();g.textAlign='center';g.fillText(GR.hz(f),X(f),H-11)}
 g.save();g.beginPath();g.rect(GL,12,W-GW,H-40);g.clip();
 for(const s of ser){g.save();g.globalAlpha=s.a;g.strokeStyle=s.c;g.lineWidth=s.w;if(s.dash)g.setLineDash(s.dash);g.beginPath();let st=false;for(const i of ix){const v=s.d[i];if(!isFinite(v))continue;const x=X(GRID[i]),y=Y(v);st?g.lineTo(x,y):(g.moveTo(x,y),st=true)}g.stroke();g.restore()}
 g.restore();
 const uniq=[];if(MZ.mode==='one'){for(const k of MZ.ch)uniq.push({c:MZCOL[k],l:mzName(k)+(MZ.pt.length>1?` · ${MZ.pt.length} punti`:'')})}else uniq.push(...ser.map(s=>({c:s.c,l:s.l,dash:!!s.dash})));
 $('#mzLeg').innerHTML=uniq.map(u=>`<span><i style="background:${u.c}"${u.dash?' class="tr"':''}></i>${esc(u.l)}</span>`).join('');
 cv.onmousemove=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,f=f0*Math.pow(f1/f0,Math.max(0,Math.min(1,(x-GL)/(W-GW)))),i=GRID.reduce((b,gf,j)=>Math.abs(Math.log(gf/f))<Math.abs(Math.log(GRID[b]/f))?j:b,0);
  const t=$('#mzTip');if(t)t.textContent=`${f>=1000?(f/1000).toFixed(2)+' kHz':Math.round(f)+' Hz'}: `+ser.slice(0,8).map(s=>`${s.l} ${isFinite(s.d[i])?s.d[i].toFixed(1):'—'} dB`).join(' · ')+(ser.length>8?' …':'')}}
document.addEventListener('click',e=>{const t=e.target.closest('#mzBox [data-mz]');if(!t)return;const v=t.dataset.mz,chs=mzChs(),pts=measured();
 if(v==='close'){$('#mzBox').hidden=true;return}if(v==='mode'){MZ.mode=t.dataset.v;if(MZ.mode==='sub'){const sb=chs.filter(k=>k===3||k>=8);MZ.ch=[...new Set([...MZ.ch,...sb])]}}
 else if(v==='chall')MZ.ch=chs.slice();else if(v==='chnone')MZ.ch=[];else if(v==='ptall')MZ.pt=pts.slice();else if(v==='ptnone')MZ.pt=[];else return;mzPaint()});
document.addEventListener('change',e=>{const t=e.target.closest('#mzBox [data-mz]');if(!t)return;const v=t.dataset.mz,n=+t.dataset.v;
 if(v==='ch')MZ.ch=t.checked?[...new Set([...MZ.ch,n])]:MZ.ch.filter(x=>x!==n);else if(v==='pt')MZ.pt=t.checked?[...new Set([...MZ.pt,n])]:MZ.pt.filter(x=>x!==n);else if(v==='sm')MZ.sm=+t.value;else if(v==='lo')MZ.lo=t.checked;mzPaint()});
window.addEventListener('resize',()=>{const b=$('#mzBox');if(b&&!b.hidden)mzDraw()});

document.addEventListener('keydown',e=>{if(e.key==='Escape'&&seatBig)seatSize(false)});

/* La correzione si calcola quando serve (Ascolta e Salva). Con molti punti ci vogliono secondi: prima si vede «Sto calcolando», poi il risultato.
   Se l'ultimo calcolo è stato veloce non si aspetta e non si mostra niente, così mentre si ritocca una curva tutto resta immediato. */
let calcMs=1e9,calcDate='',calcP=null;
function calcola(){if(R||busy||!M||!measured().length)return null;const now=()=>performance.now(),nuova=calcDate!==M.date;
 const via=()=>{const t0=now();if(!R)R=compute();calcMs=now()-t0;calcDate=M&&M.date||'';if(msg==='Ricalcolo…')msg=''};if(!nuova&&calcMs<150){via();return null}
 const LV=window.RCLavoro;return calcP=calcP||LV.run('Sto calcolando la correzione',async()=>{await LV.passo(nCasse(chOf(M))+' · Punti: '+measured().length+' · può durare qualche secondo');via();if(!R)return;const S=CAL.summary(R),x=[`Voto della stanza: ${S.scoreBefore} → ${S.scoreAfter} (calcolato)`];
  LV.fatto(nuova?{t:'Fatto: correzione calcolata',x:[nCasse(chOf(M))+' · Punti: '+measured().length,...x],then:C().step==='esp'?'':'Ascolta prima e dopo: se ti piace, salva.',ms:9000}:{t:'Fatto: correzione ricalcolata',x,ms:3500,noreg:1})},{muto:1}).finally(()=>{calcP=null})}
/* se una schermata non riesce a disegnarsi non resta mai vuota: si dice cosa fare e si può sempre tornare indietro */
async function render(){try{await disegna()}catch(e){guasto(e)}window.RCStato&&window.RCStato.disegna()}
function guasto(e){A.ev('err','schermata non aperta: '+(e&&e.stack||e));RCDiario.errore('schermata '+C().step,e,{cod:'RC-SCH-01'});const v=$('#calView');if(!v)return;R=null;
 v.innerHTML=`<div class="wzshell"><div class="wz"><div class="wzbody"><div class="panel guasto"><h3>Questa schermata non si è aperta</h3><p class="note">Codice <b data-no-i18n>RC-SCH-01</b></p><p>Di solito è colpa di un file di misure o di un'impostazione. La correzione che stai ascoltando e i banchi salvati non cambiano.</p>
  <div class="row"><button class="big" data-c="fileriprova">Riprova</button>${A.D.precM?'<button data-c="fileann">Rimetti le misure di prima</button>':''}<button data-c="filevia">Togli queste misure e riparti</button><button data-a="debug-copia">Copia errore</button><button data-a="debug-pack">Salva pacchetto debug</button></div></div></div></div></div>`}
async function disegna(){
 if(location.hash!=='#calibrazione'||!A.D){document.body.classList.remove('wzon');return}await loadM();const c=ensure();
 if(c.step==='out'&&!wz()){document.body.classList.remove('wzon');location.hash='#motore';return}
 if(['fil','esp'].includes(c.step)){const w=calcola();if(w){await w;if(location.hash!=='#calibrazione')return}}
 let body='';const W=wz()&&c.step!=='geo';
 document.body.classList.toggle('wzon',W);
 if(W){const st=c.step;body=st==='out'?wOut():st==='imp'?wImp():st==='mic'?await wMic():st==='via'?await wVia():st==='cas'?wCas():st==='vol'?wVol():st==='dis'?wDis():st==='mis'?wMis():st==='fil'?filPage():wEsp();
  $('#calView').innerHTML=`<div class="wzshell"><div class="wz">${wzBar()}<div class="wzbody wz-${st}">${body}</div>${wzNav()}</div></div>`}
 else if(c.step==='geo')body=window.RCGeo?window.RCGeo.html():'';else if(c.step==='imp')body=await vImp();else if(c.step==='mic')body=await vMic();else if(c.step==='cas')body=wCas();else if(c.step==='vol')body=vVol();else if(c.step==='dis')body=vDis();else if(c.step==='mis')body=vMis();else if(c.step==='fil')body=filPage();else body=vEsp();
 if(!W)$('#calView').innerHTML=c.step==='geo'?body:((A.D&&A.D.ui==='expert')?'':'<button class="sm wzback2" data-c="wizard">← Procedura guidata</button>')+wzBar()+(c.step==='fil'||c.step==='esp'?timeNote():'')+body+wzNav();
 if(c.step==='mis'&&!busy&&M?.layout===A.D.dsp.layout){
  window.RCHealth?.($('#misMore .misc')||$(W?'#calView .wzbody':'#calView'),M,[...chans(),...extraSubs()],MIN_SNR,(name,data)=>A.X.saveText(name,data));
 }
 if(c.step==='geo'&&window.RCGeo)window.RCGeo.bind(geoRe);
 if(!W&&c.step==='fil'&&detOn())accPanels(c.step);
 if((W&&c.step==='mic'&&c.mics[0]&&c.mics[0].deviceId||['vol','chk','mis'].includes(c.step))&&!busy)openMics().catch(()=>{});
 if(c.step==="mis")requestAnimationFrame(drawMeas);
 if(c.step==="mis"||c.step==="dis")bindSeat();
 if(c.step==="fil"){requestAnimationFrame(()=>{drawFil();drawAll();drawDecay();drawBass();bindGraph();if(view.time)drawTime();try{drawBA();bindBA()}catch(e){}})}
 if(c.step==='esp')requestAnimationFrame(()=>{try{drawBA();bindBA();drawVer()}catch(e){}});
 {const t=$('#testPanel');if(t)t.hidden=c.step!=='vol'}
 tryFresh();clearInterval(meterT);if(['mic','vol','chk','mis'].includes(c.step))meterT=setInterval(paintMeters,200);A.renderStatus()}
const slotName=i=>{const s=C().slots[i],p=s&&A.D.dsp.presets.find(q=>q.id===s.id);return p?p.name:(s&&s.name)||''};

// quanti subwoofer e su quali uscite della scheda (il sub 1 è il canale LFE)
// risultato di più sub / bassi coordinati: prima e dopo, e che cosa fa ogni sorgente
// voto e bassi delle stesse misure senza le casse d'appoggio: si calcola una volta per risultato, e non cambia niente
const senzaAiuti=new WeakMap();function senzaArt(){if(!R||!R.art||!R.art.sup.some(s=>s.ch<8))return null;if(R.art.somma)return{q:R.art.somma};if(senzaAiuti.has(R))return senzaAiuti.get(R);
 const c=C(),art=c.art,R0=R,k0=mimoKey,r0=mimoRes;let v=null;try{const a=CAL.summary(R0);c.art={...art,on:false};const b=CAL.summary(compute());if(a&&b)v={con:a.scoreAfter,senza:b.scoreAfter,bc:a.bassAfter,bs:b.bassAfter}}catch(e){}finally{c.art=art;mimoKey=k0;mimoRes=r0}
 senzaAiuti.set(R0,v);return v}
function artConf(){const v=senzaArt();if(!v)return'';const f=x=>x==null?'—':x.toFixed(1).replace('.',',');
 // calcolo nuovo: si confronta la somma vera di casse e sub. Il voto su 100 guarda solo il canale del sub e qui ingannava
 if(v.q){const a=v.q.senza,b=v.q.con,d=b.s-a.s,peg=d>=.4,meg=d<=-.4;return`<p class="note keep${peg?' bad':''}"><b>Casse e subwoofer insieme:</b> <span>irregolarità dei bassi</span> ${f(a.forma)} → ${f(b.forma)} dB · <span>differenza tra i posti</span> ${f(a.posti)} → ${f(b.posti)} dB <span>(da normali a coordinati, meno è meglio)</span>. <span>${peg?'Qui i bassi coordinati peggiorano: meglio spegnerli.':meg?'Qui i bassi coordinati aiutano.':'Qui cambia poco: scegli ad ascolto.'}</span></p>`}
 const d=v.con-v.senza,peg=d<=-2,meg=d>=2;
 return`<p class="note keep${peg?' bad':''}"><b>Con le stesse misure:</b> <span>normali</span> ${v.senza} · <span>coordinati</span> ${v.con} <span>su 100</span>${v.bs!=null&&v.bc!=null?` · <span>picchi e buchi dei bassi</span> ${f(v.bs)} → ${f(v.bc)} dB`:''}. <span>${peg?'Qui i bassi coordinati peggiorano: meglio spegnerli.':meg?'Qui i bassi coordinati aiutano.':'Qui cambia poco: scegli ad ascolto.'}</span></p>`}
function artBox(){if(R&&R.artFew&&C().art.on)return`<p class="note bad">Bassi coordinati in attesa: servono almeno 3 punti misurati con tutte le casse e il sub (ora ${measured().length}). Con meno punti il calcolo si adatterebbe a un solo posto.</p>`;
 if(!R||!R.art)return'';const r=R.art,b=r.before,a=r.after;const nm=k=>k>=8?NAMES[k]:A.LBL[k];
 if(!r.sup.length)return`<p class="note">Con queste misure le altre casse non migliorano i bassi: restano spente come aiuto (differenza tra i posti ${b.sdSeats.toFixed(1)} dB).</p>`;
 // Semplice: una riga. Esperto (.xp): irregolarità, rimbombo (EDT), bassi coordinati, livelli, ritardi e polarità di ogni cassa
 return`${subNuovo()}${artConf()}<p class="note keep"${r.somma?' hidden':''}><b>Differenza dei bassi tra i posti:</b> ${b.sdSeats.toFixed(1)} → ${a.sdSeats.toFixed(1)} dB (meno è meglio).</p>${r.decay?`<p class="note keep"><b>Rimbombo dei bassi:</b> ${Math.round(b.edt)} → ${Math.round(a.edt)} ms (meno è meglio).</p>`:''}<p class="note keep">I bassi coordinati lavorano solo sotto l'incrocio: medi e alti restano gli stessi. Se i bassi suonano più forti, medi e alti possono sembrare più bassi: confronta i due banchi allo stesso volume.</p>${a.sdSeats>b.sdSeats+.2&&r.decay&&a.edt<b.edt?'<p class="note keep">Qui accorciano il rimbombo, ma non rendono i posti più uguali: tienili solo se all\'ascolto li preferisci.</p>':''}
  <details class="xp artdet"><summary>Dettagli tecnici</summary>
  <p class="note">Irregolarità ${b.sdFreq.toFixed(1)} → ${a.sdFreq.toFixed(1)} dB${r.decay?` · rimbombo (EDT) ${Math.round(b.edt)} → ${Math.round(a.edt)} ms`:''}.</p>
  ${r.mimo?`<p class="note"><b>Filtri dei bassi coordinati</b> (rispetto a solo livello e ritardo): differenza tra i posti ${r.mimo.before.sdSeats.toFixed(1)} → ${r.mimo.after.sdSeats.toFixed(1)} dB · irregolarità ${r.mimo.before.sdFreq.toFixed(1)} → ${r.mimo.after.sdFreq.toFixed(1)} dB · rimbombo ${Math.round(r.mimo.before.edt)} → ${Math.round(r.mimo.after.edt)} ms.</p>`:''}
  <p class="note">${r.sup.map(x=>`${nm(x.ch)}: ${x.gainDb>0?'+':''}${x.gainDb} dB, ${x.delayMs} ms${x.inv?', polarità invertita':''}${x.hp?`, passa-alto ${x.hp} Hz`:''}`).join(' · ')}${r.own?` · <span>Sub 1: +${r.own} ms</span>`:''}</p>
  <p class="note">Le casse d'appoggio non vengono mai alzate (solo abbassate), hanno un passa-alto di protezione e ricevono solo i bassi sotto l'incrocio.</p></details>
  <canvas id="bassGraph" class="rtgraph" style="width:100%;height:240px" aria-label="Bassi su tutti i punti prima e dopo"></canvas><div class="leg big">${gBefAft()}${M&&M.vbass?GR.voce(GC.misurato,'Misurato con il microfono'):''}</div>${GR.dice("I bassi in ogni posto misurato. Più le linee piene stanno vicine tra loro, più i bassi sono uguali per tutti.")}
  <div class="row xp" style="align-items:center;margin:6px 0 0"><button data-c="vbass"${busy?' disabled':''}>Verifica i bassi</button><label class="chk" style="margin:0;white-space:nowrap">al punto <select data-v="vbpt">${(M?M.positions:[]).map((p,i)=>p?`<option value="${i}"${i===vbPt?' selected':''}>${i+1}${M.vbass&&M.vbass[i]?' ✓':''}</option>`:'').join('')}</select></label>${M&&M.vbass&&Object.keys(M.vbass).length?'<button class="sm" data-c="vbassx">Cancella le verifiche</button>':''}</div>
  <p class="note xp">Dopo aver salvato in un banco: metti il microfono su un punto e premi Verifica. Il rumore di misura passa dalla correzione e la linea più scura (bianca nel tema scuro) mostra i bassi veri in quel punto, da confrontare con la previsione.</p>`}
// uscite occupate: se la correzione gira (WASAPI o ASIO) si usa la mappa vera dell'uscita data dal motore, non l'ordine della scheda virtuale
function outBaseNow(){const st=A.E&&A.E.running&&A.E.st;return!(A.camMode&&A.camMode())&&st&&Array.isArray(st.outputBase)&&st.outputBase.length?st.outputBase:null}
function subsPanel(mx){const c=C(),s=c.subs,base=outBaseNow(),nOut=base?base.length:Math.max(8,mx||8,16),ord=base||window.CinemaCamilla.orderOf('wav',Math.min(8,mx||8)),lay=A.chList();
 const used=j=>{const k=ord[j];return k!=null&&k>=0&&lay.includes(k)};
 const free=Array.from({length:nOut},(_,j)=>j).filter(j=>!used(j));
 const rows=Array.from({length:Math.max(0,(s.n||1)-1)},(_,j)=>{const v=(s.out||[])[j];return`<div class="row" style="margin:4px 0"><b style="min-width:60px">Sub ${j+2}</b><select data-v="subout" data-j="${j}"><option value="">— uscita —</option>${Array.from({length:nOut},(_,d)=>`<option value="${d}"${v===d?' selected':''}${used(d)?' disabled':''}>Uscita ${d+1}${used(d)?' (usata da '+A.LBL[ord[d]]+')':''}</option>`).join('')}</select></div>`}).join('');
 return`<div class="panel" data-s="1"><h3>Subwoofer</h3><label class="lbl">Quanti subwoofer</label><div class="row" style="margin:0">${[1,2,3,4,5,6].map(n=>`<button data-c="subn" data-v="${n}" class="${(s.n||1)===n?'act':''}">${n}</button>`).join('')}</div>
  ${rows}
  <p class="note">Il sub 1 è quello collegato al canale LFE. Gli altri vanno collegati a uscite libere della scheda audio, ognuno alla sua: per esempio con un impianto 5.1 su una scheda a 8 canali sono libere le uscite 5 e 6; per 4 o 6 sub serve una scheda con più uscite (con ASIO si usano tutte, fino a 16). La misura li prova uno alla volta e la calibrazione calcola per ognuno livello, ritardo e polarità, perché insieme diano bassi uguali in tutti i posti.</p>
  ${base?`<p class="note">Uscite lette dalla correzione in corso: ${A.E.st.output.mode==='asio'?'ASIO':'WASAPI'}, ${base.length} canali.</p>`:''}
  ${free.length<(s.n||1)-1?'<p class="note bad">Non ci sono abbastanza uscite libere per tutti i sub.</p>':''}</div>`}
// ridisegno veloce della pianta durante il trascinamento (solo il contenuto della pagina geometria)
function geoRe(fast){if(C().step!=='geo')return;if(fast){const v=$('#calView');if(!v)return;const y=window.scrollY;v.innerHTML=window.RCGeo.html();window.RCGeo.bind(geoRe);window.scrollTo(0,y);return}render()}
function wayCards(){return`<div class="ways"><div class="way cur"><b>Con il microfono</b><span>consigliata · misura vera della stanza: corregge suono, tempi e livelli</span></div>
 <button class="way" data-c="step" data-s="geo"><b>Senza microfono</b><span>dalla pianta della stanza: ritardi, livelli stimati, incroci, risonanze · niente EQ</span></button></div>`}
async function vImp(){const c=C(),D=A.D;A.audio();const AC=A.AC,all=A.chList();
 // con il motore acceso (esclusivo o ASIO) le misure passano dalla scheda virtuale e il DSP le manda in passante alla scheda vera:
 // contano i canali della scheda virtuale, non quelli dell'audio del browser
 const virt=!!(A.viaVirt&&A.viaVirt()),vd=virt?((A.E&&A.E.devs)||[]).find(d=>d.id===D.eng.in||d.name===D.eng.inName):null;
 const mx=virt?(vd?vd.ch:0):(AC?AC.destination.maxChannelCount:0),rate=virt?(vd&&vd.rate):(AC&&AC.sampleRate);
 return`${wayCards()}<div class="ovg2"><div class="panel" data-s="1"><h3>Impianto</h3><p class="gsay">Controlla solo quante casse hai: il resto è già a posto.</p>
  <label class="lbl">Tipo di impianto</label><div class="row" style="margin:0">${['2.0','2.1','5.1','7.1'].map(l=>`<button data-c="lay" data-v="${l}" class="${D.dsp.layout===l?'act':''}"${l==='7.1'?' title="7.1 senza canali in altezza: Atmos non è supportato"':''}>${l}</button>`).join('')}</div><p class="note lay71" title="Atmos e canali in altezza (es. 7.1.4) non sono supportati">Fino a 7.1 + 6 sub (SW1–SW6). Atmos e canali in altezza non sono supportati.</p>
  <label class="lbl">Diffusori da misurare</label><div class="chks">${all.map(k=>`<label class="chk" style="margin:0"><input type="checkbox" data-ex="${k}"${c.excl.includes(k)?'':' checked'}> ${NAMES[k]}</label>`).join('')}</div>
  <details class="synmore tecn"><summary>Dati tecnici</summary><dl class="kv"><dt>Uscita delle misure</dt><dd>${virt?esc((vd&&vd.name)||D.eng.inName||'scheda virtuale')+' → DSP in passante → '+esc(D.eng.outName||''):esc(D.eng.outName||'— scegli l\'uscita in Correzione')}</dd><dt>Canali</dt><dd class="${mx&&mx<all.length?'bad':''}">${mx||'—'}</dd><dt>Frequenza</dt><dd>${rate?rate+' Hz':'—'}</dd></dl></details>
  ${mx&&mx<all.length?(virt?`<p class="note bad">La scheda virtuale è impostata a ${mx} canali: mettila in ${D.dsp.layout} dalle impostazioni audio di Windows (Guida).</p>`:`<p class="note bad">L'uscita ha solo ${mx} canali: imposta la scheda audio in ${D.dsp.layout} dalle impostazioni audio di Windows (Guida).</p>`):''}
  <p class="note">${virt?'Le misure passano dalla scheda virtuale e il DSP le manda alla scheda vera senza correzione.':`Le misure escono direttamente sulla scheda vera (${esc(D.eng.outName||'scheda audio')}) senza correzione.`} L'amplificatore deve stare a un volume fisso, quello che userai sempre.</p></div>${all.includes(3)?subsPanel(mx):''}
 <div class="panel" data-s="2">${roomFields()}</div><details class="panel mism" data-s="3"><summary>Come funziona</summary><ol class="howto">
  <li><b>Microfono</b>: scegli il microfono di misura e carica il suo file di calibrazione, a 90° o a 0° come lo metti (puoi usarne anche più di uno insieme).</li>
  <li><b>Livelli</b>: ogni canale deve arrivare al microfono a un livello buono, né troppo basso né saturato.</li>
  <li><b>Posizione</b>: scegli dove ti siedi (poltrona, divano, letto): il programma ti dice dove mettere il microfono.</li>
  <li><b>Misura</b>: misura tutti i punti. Più punti = correzione valida per una zona più grande.</li>
  <li><b>Curva</b>: la curva obiettivo (curva X di riferimento) si trascina con il mouse; sotto il grafico c'è scritto fin dove si corregge.</li>
  <li><b>Salva</b>: salva fino a 4 versioni nei banchi e passa dall'una all'altra al volo.</li></ol>
  <p class="note">Una misura completa con 9 punti e 6 canali dura circa ${Math.max(1,Math.round(9*(ptSecs()+15)/60))} minuti con un solo microfono, compreso il tempo per spostarlo.</p></details></div><div class="panel" id="piStanza" hidden></div><div class="panel" data-stato="casse"></div>`}

async function vMic(){const c=C(),devs=await micDevices();if(window.RCMac&&RCMac.on())micPick(devs);
 const rows=c.mics.map((m,i)=>`<div class="microw"><div class="micid">${window.RCArt.mic(m.orient)}<b>Microfono ${i+1}</b></div>
  <select data-mic="${i}" data-k="deviceId"><option value="">— scegli —</option>${devs.map(d=>`<option value="${esc(d.deviceId)}"${d.deviceId===m.deviceId?' selected':''}>${esc(d.label||'Microfono')}</option>`).join('')}</select>
  <select data-mic="${i}" data-k="orient"><option value="90"${m.orient!=='0'?' selected':''}>90° · rivolto verso il soffitto (consigliato)</option><option value="0"${m.orient==='0'?' selected':''}>0° · rivolto verso lo schermo</option></select>
  <div class="row" style="margin:0"><button data-c="calfile" data-i="${i}">${m.pts?'Cambia file di calibrazione':'Carica file di calibrazione'}</button>${c.mics.length>1?`<button class="sm warn" data-c="micdel" data-i="${i}">Rimuovi</button>`:''}</div>
  <span class="note" style="margin:0">${m.pts?`${esc(m.file||'')} · ${m.serial?'n. '+esc(m.serial)+' · ':''}${m.pts.length} punti${m.sens!=null?' · sensibilità '+m.sens+' dB':''}${m.file&&/90/.test(m.file)!==(m.orient!=='0')?' · <span class="bad">il file non sembra quello per questo orientamento</span>':''}`:'<span class="bad">Nessun file: le misure non saranno corrette per il microfono</span>'}</span>
  <div class="mbar big"><i data-mm="${i}"></i><s></s></div><span class="tc" data-ml="${i}">—</span></div>`).join('');
 return`<div class="panel"><h3>Microfoni di misura</h3>${micLight()}${c.mics.some(m=>window.RCMicCh.pcName(m.label))?'<p class="note bad">Hai scelto un ingresso che non è un microfono vero (scheda virtuale o missaggio stereo): scegli il microfono di misura.</p>':''}${rows}
  <div class="row"><button data-c="micadd">Aggiungi un altro microfono</button><button data-c="miclisten" class="${mics.length?'act':''}">${mics.length?'Ferma l\'ascolto':'Ascolta i microfoni'}</button><button class="sm" data-c="wref">Aggiorna</button></div>
  <p class="note">Il file di calibrazione può essere a 90° (microfono verticale, punta verso il soffitto) o a 0° (microfono puntato verso lo schermo): carica quello giusto per come metti il microfono e scegli lo stesso angolo nel menu. Per le misure in più punti si usa il 90°. In Windows: volume di registrazione del microfono al 100%, nessun "miglioramento" audio.</p>
  <p class="note">Con più microfoni (anche di marche diverse, ognuno con il suo file) si misurano più punti insieme: il microfono 1 va sul punto indicato, il 2 sul successivo e così via.</p></div><div class="panel" data-stato="coll"></div>`}

function vVol(){const c=C();const strip=(k)=>`<div class="strip"><div class="spkw">${window.RCArt.speaker(k>=8?3:k)}</div><b style="color:${COL[k]||COL[3]}">${k>=8?NAMES[k]:A.LBL[k]}</b><small>${k>=8?(({en:'output',de:'Ausgang'})[window.RC_LANG]||'uscita')+' '+(+c.subs.out[k-8]+1):NAMES[k]}</small>
  <div class="vs"><input type="range" class="vert" min="-20" max="12" step="0.5" value="${chDb(k)}" data-v="ch" data-k="${k}" aria-label="Volume di prova ${NAMES[k]}"><div class="mbar vmeter"><i data-vm="${k}"></i><s></s></div></div>
  <output class="tc" data-o="${k}">${chDb(k)>0?'+':''}${chDb(k)} dB</output><button class="sm ${levelTest&&levelTest.ch===k?'act':''}" data-c="play" data-k="${k}" aria-label="Prova ${NAMES[k]}">${levelTest&&levelTest.ch===k?'■':'▶'}</button><span class="tc rd" data-r="${k}">${volTxt(c,c.volRead[k])}</span>${subTrim(k)}</div>`;
 return`${audBox()}${exBox()}<div class="panel"><h3>Livelli delle casse</h3><p class="gsay">Premi «Regola il volume» in basso: ogni cassa suona da sola e RoomCurve trova il volume giusto. Guarda le barre: <b class="livok">azzurra</b> va bene, <b style="color:var(--cue)">gialla</b> è troppo piano, <b style="color:var(--red)">rossa</b> è troppo forte.</p><div class="mixer">
  <div class="strip mst"><div class="spkw"><svg viewBox="0 0 60 70" class="spk"><path d="M12 26h12l16-14v46L24 44H12z" class="cab"/><path d="M46 24q8 11 0 22" class="dr" fill="none"/></svg></div><b>Generale</b><small>segnale di prova</small>
   <div class="vs"><input type="range" class="vert" min="-52" max="-3" step="1" value="${c.level}" data-v="level" aria-label="Livello generale" title="Quanto forte escono i suoni di prova"></div><output class="tc" id="cvL" title="0 dB è il massimo: più il numero è lontano da 0, più si sente piano">${c.level} dB</output></div>
  <div class="strip mst"><div class="spkw">${window.RCArt.mic(c.mics[0]&&c.mics[0].orient)}</div><b>Microfono</b><small>${esc((c.mics[0]&&c.mics[0].label)||'—')}</small>
   <div class="vs"><div class="mbar vmeter big"><i data-mmv="0"></i><s></s></div></div><output class="tc" data-ml="0">—</output></div>
  <div class="sep"></div>${levelChannels().map(strip).join('')}</div>
  <div class="row">${busy?'<button class="warn" data-c="cancel">Annulla</button>':vpBox()}<button data-c="stop">Ferma</button></div>
  <p class="note${grave()}" id="cMsg">${msgH(msg)}</p>
  <p class="noisel" id="noiseL" aria-live="polite"></p>${noiseSay()}<p class="note">Premi ▶ su ogni cassa: il microfono deve leggere tra <b>−45 e −18 dB</b> (0 è il massimo): la barra diventa <b class="livok">azzurra</b> tra le due linee. <b style="color:var(--red)">Rossa</b> = troppo alto, abbassa; gialla = basso, alza il cursore Generale o l'amplificatore.</p></div>`}

function vDis(){const c=C();
 return`<div class="disg"><div class="panel"><h3>Dove ti siedi</h3>
  <div class="arrs">${Object.entries(ARR).map(([k,a])=>`<button data-c="arr" data-v="${k}" class="${c.arr===k?'act':''}">${esc(a.name)} <small>${a.pts.length} punti</small></button>`).join('')}</div>
  <p class="note">Il punto 1 è il posto principale e pesa di più nel calcolo (peso <b id="cwN">${c.firstWeight}</b>). Gli altri punti coprono la zona intorno alla testa: più ampia è la disposizione, più la correzione vale per tutti i posti, ma è meno precisa su quello principale.</p>
  <div class="adv"><label class="lbl">Quanto conta il tuo posto</label><p class="gsay">«Equilibrato» va bene quasi sempre. «Un posto solo»: la correzione è fatta per te. «Area ampia»: vale per tutti i posti allo stesso modo.</p><div class="row" style="margin:0"><input type="range" min="1" max="4" step="0.5" value="${c.firstWeight}" data-v="w"><output class="tc" id="cwO">${c.firstWeight}</output></div>
   <div class="row" style="margin:6px 0 0"><button class="sm${c.firstWeight>=4?' act':''}" data-c="fwp" data-v="4">Un posto solo</button><button class="sm${c.firstWeight===2?' act':''}" data-c="fwp" data-v="2">Equilibrato</button><button class="sm${c.firstWeight<=1?' act':''}" data-c="fwp" data-v="1">Area ampia</button></div>
  <p class="note">1 = tutti i punti contano uguale (bene per due persone) · 2 = consigliato · 4 = quasi solo il posto principale.</p></div>
  <label class="lbl">Quanti punti</label><div class="row" style="margin:0"><button class="sm${c.fast3?'':' act'}" data-c="fast3" data-v="0">Tutti i punti</button><button class="sm${c.fast3?' act':''}" data-c="fast3" data-v="1">Solo 3 punti, veloce</button></div>
  ${M&&M.arr&&M.arr!==arrKey()&&measured().length?'<p class="note bad">Attenzione: le misure fatte sono per un\'altra disposizione e verranno cancellate alla prossima misura.</p>':''}</div>
 <div class="panel"><h3>Punti di misura</h3>${seatSvg()}<p class="note">Passa sopra un punto per il suo nome. I punti dietro sono disegnati più in alto e più piccoli. Il microfono va su un'asta, all'altezza delle orecchie di chi è seduto, mai in mano.</p>${nearTip()}</div></div>`}

// quanto le casse coprono il rumore della stanza: una frase sola, i numeri solo dove non basta
function snrSay(q){const L=chans().filter(k=>q.ch[k]&&isFinite(q.ch[k].snr)).map(k=>[A.LBL[k],Math.round(q.ch[k].snr)]);if(!L.length)return'';const bad=L.filter(x=>x[1]<25),f=X=>X.map(x=>x[0]+' ('+x[1]+' dB)').join(', '),so=L.filter(x=>x[1]>=25&&x[1]<35);
 return bad.length?`<p class="snr bad"><b>${TR('Suono troppo debole:')}</b> ${f(bad)}. ${TR('Alza il volume o fai silenzio e rimisura il punto.')}</p>`:so.length?`<p class="snr">${TR('Suono un po\' debole, ma basta:')} ${f(so)}.</p>`:`<p class="snr ok">✓ ${TR('Il microfono ha sentito bene tutte le casse.')}</p>`}
let misMore=false;document.addEventListener('toggle',e=>{if(e.target&&e.target.id==='misMore'){misMore=e.target.open;if(misMore)drawMeas()}},true);
function vMis(){const c=C();curPt();const pts=ARR[c.arr].pts,done=measured(),nm=c.mics.length;
 const sel=selPt!=null&&M&&M.positions[selPt]?selPt:null,last=sel??[...done].pop();
 // un controllo che ha trovato qualcosa resta in vista; quelli a posto stanno nei dettagli
 const ctl=[last!=null&&!busy?timeBox(last):'',chkBox(),zeroBox()],gravi=d=>ctl.filter(h=>h&&(/class="(?:[^"]* )?(?:bad|chkl|err|y)[" ]/.test(h)?0:1)===d).join('');
 return`${rewIn()?'':audBox()+exBox()}<div class="misg uno"><div class="panel seatp"><h3>Misura · ${esc(ARR[c.arr].name)} <span class="tc">${done.length}/${pts.length} punti</span></h3><div class="pig"><div>${seatSvg(sel)}
  <div class="ptchips" role="group" aria-label="Punti di misura">${pts.map((q,i)=>`<button class="sm${M&&M.positions[i]?' done':''}${i===sel?' act':''}${i===c.cur&&sel==null?' cur':''}" data-c="pt" data-i="${i}" title="${esc(window.RCPtName(q)+' · '+ptText(i))}">${i+1}${M&&M.positions[i]?' ✓':''}</button>`).join('')}</div>
  <p class="next">${nm>1&&sel==null&&!allDone()?Array.from({length:Math.min(nm,pts.length-c.cur)},(_,j)=>`<small>Microfono ${j+1} → punto ${c.cur+j+1} · ${esc(window.RCPtName(pts[c.cur+j]))}</small>${esc(ptText(c.cur+j))}`).join('<br>'):ptSay(sel,i=>window.RCPtName(pts[i])+' · '+ptText(i))}</p>
  <div class="prog" style="margin-top:10px"${busy||progress?'':' hidden'}><i id="cProg" style="width:${progress*100}%"></i></div><p class="note${grave()}" id="cMsg">${msgH(msg)}</p>${last!=null?snrSay(M.positions[last]):''}${busy?'':casDice()}${gravi(0)}${sel!=null&&!busy?`<div class="row"><button class="pink" data-c="delpt">Cancella il punto (${sel+1})</button></div>`:''}</div><div class="pim" id="piMis"></div></div></div></div>
 ${busy?'<div class="mbtns"><button class="warn" data-c="cancel">Annulla la misura</button></div>':''}<details class="panel mism" id="misMore"${misMore?' open':''}><summary>Vedi i dettagli<small>segnale di misura, tempi, grafico, importa e cancella</small></summary><div class="misd"><div class="graphp"><h3>${last!=null?`Risposta al punto ${last+1} · ${esc(window.RCPtName(pts[last]))}`:'Risposta misurata'}</h3>
  ${last!=null?`<canvas id="cmGraph" class="mgraph" data-p="${last}"></canvas>${GR.dice("Quello che il microfono ha sentito in questo punto, dai bassi (a sinistra) agli acuti (a destra). Un colore per cassa. È normale che le linee siano mosse.")}<div class="leg">${chans().map(k=>`<span><i class="sw" style="background:${COL[k]}"></i> ${A.LBL[k]}</span>`).join('')}</div>`:'<p class="empty">Qui comparirà la risposta di ogni cassa dopo la prima misura.</p>'}
  <div class="miclive"><span>Microfono</span><div class="mbar"><i data-mm="0"></i></div><b data-ms="0">—</b></div>
  ${gravi(1)}</div>
  <div class="misc"><label class="chk"><input type="checkbox" data-v="express"${c.express?' checked':''}> <span><b>Veloce: finisco e salvo da solo</b><small>dopo l'ultimo punto calcolo incroci e bassi e salvo nel banco 1</small></span></label>${rewIn()?'':sigSel()+timSel()+autoSel()}
  <p class="note">Ogni punto dura circa ${ptSecs()} s: ${swOn()?'ogni cassa suona da sola, poi tutte insieme per i tempi':'tutte le casse suonano insieme'}. Silenzio in stanza. Tocca un punto (sul disegno o nei numeri sotto) per vederlo, rimisurarlo o cancellarlo.</p>
  ${busy?'':`<div class="mismr">${done.length<pts.length?`<button class="sm" data-c="skip" title="Per i punti che non si possono raggiungere (per esempio dentro il muro)">Salta questo punto</button>`:''}<button class="allmb" data-c="allmeas">📈 Tutte le misure</button><button class="sm" data-c="import" title="File di misure esportato da RoomCurve (.json)">Importa misure di RoomCurve</button>${annBtn()}${impOne().replace(/<button class="allmb"[\s\S]*?<\/button>/,'')}${done.length?'<button class="sm" data-c="clear">Cancella tutto</button>':''}</div>`}</div></div></details>`}
function drawMeas(){const cv=$('#cmGraph');if(!cv||!M)return;const p=M.positions[+cv.dataset.p];if(!p)return;
 const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const L=chans().filter(k=>p.ch[k]).map(k=>[k,CAL.smooth(p.ch[k].mag,6)]);let hi=-1e9;L.forEach(([k,m])=>m.forEach((v,i)=>{if(GRID[i]>25&&GRID[i]<16000)hi=Math.max(hi,v)}));
 const ymax=Math.ceil((hi+5)/10)*10,ymin=ymax-60,gy=d=>10+(ymax-d)/(ymax-ymin)*(h-34);
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.font=GR.font(w);
 for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){const x=gx(f,w);g.beginPath();g.moveTo(x,10);g.lineTo(x,h-24);g.stroke();g.textAlign='center';g.fillText(f>=1000?f/1000+'k':f,x,h-8)}
 for(let d=ymin;d<=ymax;d+=10){const y=gy(d);g.beginPath();g.moveTo(GL,y);g.lineTo(w-GR2,y);g.stroke();g.textAlign='right';g.fillText(d+' dB',GL-7,y+4)}
 g.save();g.beginPath();g.rect(GL,10,w-GW,h-34);g.clip();
 for(const [k,m] of L){g.strokeStyle=COL[k];g.lineWidth=2.2;g.beginPath();m.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke()};g.restore()}

// nome breve della curva e, a parte, quello che c'è tra parentesi: nel menu stretto il nome lungo usciva tagliato e veniva ripetuto sotto
let cvOpen=true,cvMine=false;
const cvShort=n=>{const t=window.RC_tr?window.RC_tr(n):n,m=/^(.*?)\s*\((.*)\)\s*$/.exec(t);return m?[m[1],m[2]]:[t,'']};
/* quanto si corregge: la stessa scelta di «Correggi fino a» in Semplice, così nei due modi succede la stessa cosa.
   Con «Decisa», o con curve diverse per gruppo, il limite vale per il gruppo scelto (com'era prima). */
function rangeNow(){const l=limitOf(C(),selG);return l>=20000?0:l}
function rangeBtns(){if(selG==='sub')return'';const v=rangeNow(),B=[[300,'Solo bassi, fino a 300 Hz'],[500,'Solo bassi, fino a 500 Hz'],[0,'Tutta la gamma']];
 if(!B.some(b=>b[0]===v))B.splice(2,0,[v,`Fino a ${fHz(v)}`]);
 return`<label class="lbl">Dove correggere</label><div class="rngb" role="group" aria-label="Dove correggere">${B.map(([k,t])=>`<button data-c="chi" data-v="${k}" aria-pressed="${k===v}" class="${k===v?'act':''}">${t}</button>`).join('')}</div>`}
function vFil(){const c=C();if(!M||!measured().length)return'<div class="panel"><p class="empty">Prima fai almeno una misura.</p></div>';
 if(!R)R=compute();const gl=liveCG();if(!gl.some(g=>g.id===selG))selG=gl[0].id;
 const grp=c.groups[c.same&&selG!=='sub'?'fr':selG],ks=cgFind(selG).ch.filter(k=>R.ch[k]);
 const cp=A.curPreset();
 const S=CAL.summary(R),tb=[['curve','1 · Curva e incroci'],['room','2 · Livelli, ritardi e consigli'],['check','3 · Prima e dopo']];
 return`<div class="ftabs ftab-${filTab}"><div class="tabbar" role="tablist">${tb.map(([k,l])=>`<button role="tab" aria-selected="${filTab===k}" class="${filTab===k?'act':''}" data-c="ftab" data-v="${k}">${l}</button>`).join('')}</div>
 <div class="filg"><div class="panel graphp"><h3>Curva obiettivo · ${esc(cgFind(selG).name)}<span class="tc" id="cfTip"></span></h3>
  <canvas id="cfGraph" class="fgraph" aria-label="Risposta misurata, obiettivo e risultato"></canvas>
  ${view.time?'<canvas id="cfTime" class="tgraph" aria-label="Risposta al gradino"></canvas>'+GR.dice("Come parte un colpo secco. Più la linea sale di colpo e torna presto a zero, più il suono è preciso."):''}
  <div class="leg big">${ks.length>1?ks.map(k=>`<span><i class="sw" style="background:${COL[k]}"></i> ${NAMES[k]}</span>`).join(''):''}${gBefAft(1,ks.length>1)}${view.room&&selG!=='sub'?'<span><i class="sw" style="background:${GC.stanza}"></i> proposta per la stanza</span>':''}${rangeTxt()}</div>${GR.dice(ks.length>1?"Il suono della tua stanza, dai bassi (a sinistra) agli acuti (a destra). Tratteggiato: prima. Pieno: dopo. Più il pieno sta vicino alla linea Obiettivo, meglio è.":"Il suono della tua stanza, dai bassi (a sinistra) agli acuti (a destra). Grigio: prima. Azzurro: dopo. Più l\'azzurro sta vicino alla linea Obiettivo, meglio è.")}
  ${rangeHelp()}<div class="cvbar"><button class="sm" data-c="undo"${(undo[gKey()]||[]).length?'':' disabled'} title="Torna indietro di una modifica">↶ Annulla l'ultima modifica</button><button class="sm" data-c="redo"${(redo[gKey()]||[]).length?'':' disabled'} title="Rimette la modifica appena annullata">↷ Rimetti la modifica</button><button class="sm" data-c="treset" title="Torna ai punti di partenza della curva scelta">Togli tutte le modifiche</button><span class="note">Trascina i punti della linea Obiettivo per modificare la curva · doppio clic per aggiungere o togliere un punto.${msg?` <b>${esc(msg)}</b>`:''}</span></div></div>
 <div class="side2">
  <div class="panel adv" data-t="Canali"><h3>Gruppi di canali</h3>${gl.map(g=>`<button class="grpb ${g.id===selG?'cur':''}" data-c="grp" data-v="${g.id}">${esc(g.name)}<small>${g.ch.filter(k=>R.ch[k]).map(k=>A.LBL[k]).join(' ')}</small></button>`).join('')}
   <label class="chk"><input type="checkbox" data-v="same"${c.same?' checked':''}> Stessa curva per tutti i diffusori (non il sub)</label>
   ${lrSep()}
   <label class="chk"><input type="checkbox" data-v="perch"${c.perCh?' checked':''}> Una curva per ogni cassa (L e R separati)</label>
   <p class="note">Ogni cassa viene sempre misurata da sola e ha i suoi filtri nel DSP: sinistra e destra hanno già correzioni diverse. Il gruppo (es. L + R) decide solo la <b>curva obiettivo</b> da raggiungere. Con la casella qui sopra puoi dare una curva diversa anche a ogni cassa.</p></div>
  <div class="panel cvp" data-t="Curva"><h3>Curva di riferimento</h3><select data-v="base" class="nofull">${Object.entries(CAL.TARGETS).map(([k,t])=>`<option value="${k}"${grp.base===k?' selected':''}>${esc(cvShort(t.name)[0])}</option>`).join('')}${grp.base==='custom'?'<option value="custom" selected>Modificata a mano</option>':''}${(A.D.myCurves||[]).length?`<optgroup label="Le tue curve">${A.D.myCurves.map((m,i)=>`<option value="my:${i}">★ ${esc(m.name)}</option>`).join('')}</optgroup>`:''}</select>${CAL.TARGETS[grp.base]&&cvShort(CAL.TARGETS[grp.base].name)[1]?`<p class="note cvd">${esc(cvShort(CAL.TARGETS[grp.base].name)[1])}</p>`:''}
   <button class="wzroomb${view.room?' act':''}" data-c="wroom" title="Una curva proposta dalle misure e dai dati della tua stanza">📐 Curva per la tua stanza</button>
   ${rangeBtns()}
   <details class="cvtools"${cvOpen?' open':''}><summary>Forma della curva</summary>
   <div class="shapeb"><label>Rinforzo bassi<span>dB sotto 100 Hz</span><input type="number" min="0" max="10" step="0.5" value="${c.shape?c.shape.b:3}" id="shB"></label><label>Inclinazione alti<span>dB per ottava, da 1 kHz</span><input type="number" min="-3" max="1" step="0.25" value="${c.shape?c.shape.t:-0.5}" id="shT"></label><button class="sm" data-c="shape" title="Sostituisce la curva con una fatta da questi due valori">Crea la curva con questi valori</button></div>
   <div class="row cvr">${selG!=='sub'?'<button class="sm" data-c="tfit" title="Abbassa l\'obiettivo dove la cassa non arriva nei bassi">Adatta i bassi al diffusore</button>':''}<button class="sm" data-c="tgall" title="Copia questa curva su frontali, centrale, surround e subwoofer">Copia su tutti i gruppi</button></div></details>
   <details class="cvtools mine"${cvMine?' open':''}><summary>Le tue curve: salva, importa, esporta</summary>
   <div class="row cvr mycv"><input id="cvName" placeholder="nome della curva" maxlength="30"><button class="sm" data-c="cvsave">Salva la curva</button><button class="sm" data-c="cvimp">Importa</button><button class="sm" data-c="cvexp">Esporta</button></div>
   ${(A.D.myCurves||[]).length?`<div class="mycl">${A.D.myCurves.map((m,i)=>`<span>★ ${esc(m.name)} <button class="sm x" data-c="cvdel" data-i="${i}" aria-label="Elimina ${esc(m.name)}">×</button></span>`).join('')}</div>`:''}</details>
   <div class="why">
   <p class="note">La linea spessa segue la curva solo nella zona corretta, scritta sotto il grafico, e può alzare al massimo di ${c.maxBoost} dB: fuori, o dove la cassa non arriva, resta uguale alla misura. Con i bassi al sub, sotto l\'incrocio lavora la curva del gruppo Subwoofer.</p>
   <p class="note"><b>Sopra gli 8 kHz la correzione è dolce</b>: lassù basta spostare il microfono di pochi centimetri per cambiare picchi e buchi, quindi segue solo l\'andamento generale (media su 1/3–1/2 ottava, il punto 1 pesa di più, conta il suono diretto della cassa e non le riflessioni), alza al massimo 3 dB e abbassa al massimo 6 dB. Così non insegue riflessioni di pochi millimetri e non affatica i tweeter.</p>${/^x/.test(grp.base)?'<p class="note">Curva X (SMPTE ST 202): piatta fino a 2 kHz, poi circa −3 dB per ottava. È il riferimento delle sale cinema oltre 125 m³, non un metodo per casa: in una stanza rende gli alti spenti. Prova «Musica», «Automatica» o «📐 Curva per la tua stanza».</p>':grp.base==='auto'?'<p class="note">Automatica: bassi come «Musica», alti che seguono la discesa naturale delle tue casse (media dei punti misurati).</p>':''}</div></div>
  <div class="panel bmp" data-t="Bassi"><h3>Gestione dei bassi</h3><label class="chk" style="margin-top:0"><input type="checkbox" data-v="bm"${c.bm.on?' checked':''}> Bassi dei diffusori al subwoofer</label>
   ${incSalva()}<label class="lbl">Incrocio generale (Hz)</label><select data-v="xo">${[40,50,60,70,80,90,100,110,120,150].map(f=>`<option${f===c.bm.xover?' selected':''}>${f}</option>`).join('')}</select>
   ${c.bm.on?`<div class="adv">${RCXover.panelFor(c,R,true)}${R&&R.xoScores?RCXover.panel(RCXover.inspect(R.xoScores,c.bmx||{},R.xoFloors),true):''}${RCXover.canUndo(c)?`<button class="sm" data-c="xoUndo">Ripristina incroci</button>`:''}<label class="lbl">Incrocio di ogni gruppo</label><div class="xog">${liveGroups().filter(g=>g.id!=='sub').map(g=>{const v=(c.bmx||{})[g.id];const rc=R&&R.xoRec?R.xoRec[g.id]:null;return`<span>${esc(g.name)}${rc?`<small class="tc xrec"> · consigliato ${rc} Hz</small>`:''}</span><select data-bmx="${g.id}" aria-label="Incrocio ${esc(g.name)}"><option value="g"${v==null?' selected':''}>Generale (${c.bm.xover})</option>${[40,50,60,70,80,90,100,110,120,150].map(f=>`<option value="${f}"${v===f?' selected':''}>${f} Hz</option>`).join('')}<option value="large"${v==='large'?' selected':''}>Grande, nessun taglio</option></select>`}).join('')}</div>${R&&R.xoRec&&Object.keys(R.xoRec).length?`<div class="row"><button class="sm" data-c="xorec">Usa gli incroci consigliati</button><button class="sm" data-c="bmreset">Ripristina i valori calcolati</button></div>`:''}<p class="note">Casse piccole (es. surround) con incrocio più alto, casse grandi più basso o "Grande". Il consigliato è calcolato dalle tue misure: dove la cassa scende di 6 dB sotto i medi, più un margine.</p></div>`:''}
   <div class="f2c"><div><label class="lbl">Livello LFE (dB)</label><input type="number" min="0" max="15" step="0.5" value="${c.subOffset}" data-v="subo"></div>
   <div><label class="lbl">Bassi reindirizzati (dB)</label><input type="number" min="-10" max="10" step="0.5" value="${c.bassTrim}" data-v="basst"></div></div>
   <p class="note">LFE +10 = standard dei film: il canale LFE è registrato 10 dB più basso degli altri. Bassi reindirizzati 0 = al livello delle casse; alzali se vuoi più bassi.${R&&R.ch[3]?` Il «Livello» del sub che vedi in Livelli e nel DSP (${(R.ch[3].trim>0?'+':'')+R.ch[3].trim.toFixed(1)} dB) è già calcolato per arrivare a questo valore.`:''}</p>
   ${R.sub?`<div class="adv"><label class="lbl">Ritocco del sub all'incrocio</label><div class="f2c"><div><label class="lbl" style="margin-top:0">Ritardo in più (ms)</label><input type="number" min="-10" max="10" step="0.25" value="${+c.subNudge||0}" data-v="subn"></div><div><label class="chk" style="margin-top:22px"><input type="checkbox" data-v="subf"${c.subFlip?' checked':''}> Inverti la fase del sub</label></div></div>
   <p class="note">Calcolato: ${(R.sub.auto||R.sub).delayMs.toFixed(2)} ms${(R.sub.auto||R.sub).invert?', fase invertita':''}. Ora: ${R.sub.delayMs.toFixed(2)} ms${R.sub.invert?', fase invertita':''}, rispetto al sinistro${R.ch[3]&&R.ch[0]?`: nel DSP il sub ha ${(R.ch[0].delay||0).toFixed(2)} + ${R.sub.delayMs.toFixed(2)} = ${(R.ch[3].delay||0).toFixed(2)} ms`:''}. Il grafico dei bassi e il voto si aggiornano subito: se il buco all'incrocio peggiora, torna a 0.</p></div>`:''}
   <label class="chk"><input type="checkbox" data-v="art"${c.art.on?' checked':''}> Bassi coordinati: altre casse aiutano il sub</label>
   ${c.art.on||extraSubs().length?`<label class="chk xp"><input type="checkbox" data-v="mimo"${c.art.mimo!==false?' checked':''}> Filtri dei bassi coordinati (un FIR per ogni cassa di supporto, calcolato su tutti i punti)</label>`:''}
   ${c.bm.on?artChBox():''}
   ${c.art.on?`<div class="f2c"><div><label class="lbl">Casse che aiutano il sub</label><select data-v="artset"><option value="front"${c.art.set==='front'?' selected':''}>Frontali L e R</option><option value="all"${c.art.set==='all'?' selected':''}>Tutte le casse</option></select></div><div><label class="lbl">Protezione (passa-alto)</label><select data-v="arthp">${[30,40,50,60].map(v=>`<option value="${v}"${(+c.art.hp||40)===v?' selected':''}>${v} Hz</option>`).join('')}</select></div></div>`:''}
   <p class="note">Il segnale del sub esce anche da altre casse, con livello, ritardo e polarità calcolati sulle misure di tutti i punti: le onde stazionarie della stanza si compensano, i bassi diventano più uguali tra i posti e il rimbombo dura meno. Serve misurare più punti, meglio se distanti (divano, letto, sala).</p>${artXo()}${artBox()}${R.sub?`<p class="note">Controllo dei bassi su ${measured().length} punti: sub ${R.sub.delayMs>=0?'ritardato':'anticipato'} di ${Math.abs(R.sub.delayMs).toFixed(1)} ms${R.sub.invert?', fase invertita':''}. All'incrocio la somma guadagna ${Math.max(0,R.sub.gainDb).toFixed(1)} dB e la differenza tra i posti passa da ${R.sub.spreadBefore.toFixed(1)} a ${R.sub.spreadDb.toFixed(1)} dB.</p>`:''}</div>
  <div class="panel adv" data-t="Correzione"><h3>Correzione</h3><label class="lbl">Intensità della correzione</label><select data-v="intens">${[['soft','Delicata: rispetta di più il suono delle casse'],['normal','Normale'],['strong','Decisa: corregge di più']].map(([v,n])=>`<option value="${v}"${(c.intensity||'normal')===v?' selected':''}>${n}</option>`).join('')}</select>
   <p class="note">Sotto i 300 Hz (rimbombi della stanza) la correzione è sempre piena; l'intensità cambia quanto si interviene sopra i 500 Hz.</p>
   ${mbRow()}${mbWhy()}<div class="f2c"><div><label class="lbl">Aumento max (dB)</label><input type="number" min="0" max="${CAL.SAFE_MAX}" step="0.5" value="${c.maxBoost}" data-v="mb"></div><div><label class="lbl">Taglio max (dB)</label><input type="number" min="3" max="20" step="1" value="${c.maxCut}" data-v="mc"></div></div>${bigBox()}
   <div class="f2c"><div><label class="lbl">Quantità di ampiezza (%)</label><input type="number" min="0" max="100" step="5" value="${c.ampPct??100}" data-v="amppct"></div><div><label class="lbl">Quantità di fase (%)</label><input type="number" min="0" max="100" step="5" value="${c.phasePct??100}" data-v="phpct"></div></div>
   <div class="f2c"><div><label class="lbl">Correggi da (Hz, 0 = automatico)</label><input type="number" min="0" max="200" step="5" value="${+c.loB||0}" data-v="minhz"></div><div><label class="lbl">Punti di correzione</label><select data-v="res">${[[0,'Automatici'],[3,'30'],[6,'60'],[12,'120'],[24,'240'],[48,'480']].map(([v,n])=>`<option value="${v}"${(+c.res||0)===v?' selected':''}>${n}</option>`).join('')}</select></div></div>
   <p class="note">La quantità di fase vale per la «fase mista». Con più punti la correzione segue più da vicino la misura, anche sopra i 500 Hz: più lineare nel punto misurato, meno negli altri posti.</p>
   ${c.mode==='mix'?`<div class="f2c"><div><label class="lbl">Fase corretta fino a (Hz)</label><input type="number" min="80" max="1000" step="10" value="${c.fMix}" data-v="fmix"></div><div><label class="lbl">Ritardo aggiunto</label><select data-v="pre">${[512,1024,2048].map(n=>`<option value="${n}"${c.pre===n?' selected':''}>${Math.round(n/R.fs*1000)} ms</option>`).join('')}</select></div></div>
   <p class="note">La fase mista aggiunge ${Math.round(c.pre/R.fs*1000)} ms di ritardo: in VLC sposta l'audio di −${(c.pre/R.fs).toFixed(3)} s in più.</p>`:''}</div>
  <div class="panel adv" data-t="Vista"><h3>Vista</h3><div class="chks">${[['meas','Misura (media)'],['spread','Dispersione tra i punti'],['target','Obiettivo'],['pred','Dopo la correzione'],['snap','Istantanea'],['time','Risposta al gradino']].map(([k,l])=>`<label class="chk" style="margin:0"><input type="checkbox" data-view="${k}"${k==='snap'&&!snap?' disabled':view[k]?' checked':''}> ${l}</label>`).join('')}</div>
   <div class="row"><button class="sm" data-c="snap">Scatta istantanea</button><button class="sm" data-c="allmeas">📈 Tutte le misure</button></div></div>
  <div class="panel t-room"><h3>Risultato</h3>${(R.warn||[]).map(w=>`<p class="note bad">⚠ ${esc(w)}</p>`).join('')}<table><thead><tr><th>Canale</th><th class="n">Livello</th><th class="n">Ritardo</th><th class="n">Diff. distanza</th></tr></thead><tbody>${Object.entries(R.ch).map(([k,r])=>`<tr><td>${A.LBL[k]}</td><td class="n tc">${r.trim>0?'+':''}${r.trim}</td><td class="n tc">${r.delay} ms</td><td class="n tc">${r.dist!=null?(r.dist>0?'+':'')+r.dist+' cm':'—'}</td></tr>`).join('')}</tbody></table><p class="note">Diff. distanza: di quanto ogni cassa è più vicina (−) a te rispetto alla più lontana, misurato al punto 1. I ritardi la compensano.</p>${numSay()}${softNote()}${lrCheck()}${keptTxt()}</div>
</div>${view.room&&selG!=='sub'?roomBox():''}</div><div class="t-room">${roomPanel()}</div><div class="t-check"><div class="row chkrow" style="margin:0 0 10px">${chkTabs()}<span class="sp1"></span><button data-c="saveimg">Salva immagine del risultato</button><button data-c="copyimg" title="Copia il grafico prima/dopo negli appunti, con la firma RoomCurve">Copia grafico</button></div><div class="chkg uno g${chkG}">${baPanel()}${allPanel()}${decayPanel()}</div></div></div>${navBtnsInline()}`}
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
 return`<div class="sumbox"><div class="score" style="border-color:${col}">${s.scoreAfter}<small>su 100</small></div><h4>${meta&&meta.nome?`<span class="votn" data-no-i18n>${meta.nome}</span>`:''}Voto della stanza: da ${s.scoreBefore} a ${s.scoreAfter} su 100${meta&&meta.date?` <small class="note">· ${esc(new Date(meta.date).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}</small>`:''}${votoSay(s.scoreAfter).replace(/^<p class="gsay">/,'<small class="voto1">').replace('</p>','</small>')}</h4><ul>${L.map(x=>`<li>${x}</li>`).join('')}</ul>
  <div class="sumver">${meta&&meta.measured&&!meta.measured.sim?`<span>Voto misurato con il microfono: ${meta.measured.before!=null?`senza correzione <b>${meta.measured.before}</b>, con la correzione `:''}<b>${meta.measured.score}</b> su 100 <small class="note">· ${esc(new Date(meta.measured.date).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}</small><small class="note vm1">È misurato solo al punto 1. Il voto qui sopra è la media di tutti i punti: i due numeri non si confrontano tra loro.</small></span>`:'<span class="note">Il voto qui sopra è calcolato. Dopo il salvataggio verificalo con il microfono.</span>'}<button class="sm" data-${live?'c':'a'}="${live?'verify':'quick-verify'}">Verifica con il microfono</button></div></div>`}
window.__sumHtml=sumHtml;
const gKey=()=>C().same&&selG!=='sub'?'fr':selG;
/* ---------- 3.16.16 prima e dopo, una cassa alla volta (richiesta di Mauro Ottonello): quanto corregge e dove ----------
   Si vede anche in modalità semplice. Prima = media dei punti senza correzione (la stessa del grafico di Curva), dopo = prima + correzione
   (calcolata), sotto la correzione da sola in dB. Livello e ritardo sono a parte, scritti sotto. Solo disegno: non cambia nessun calcolo. */
let ba={k:null,f:null};
// i tre grafici uno per volta, a tutta larghezza: si passa dall'uno all'altro con i pulsanti; premendo un grafico si ingrandisce (GR.grande)
let chkG=1;const chkTabs=()=>`<div class="chkt" role="tablist" aria-label="Quale grafico">${[[1,'Prima e dopo'],[2,'Tutte le casse'],[3,'Quanto durano i bassi']].map(([i,t])=>`<button role="tab" data-c="chkg" data-v="${i}" aria-selected="${chkG===i}" class="${chkG===i?'act':''}">${t}</button>`).join('')}</div>`;
const baF1=v=>(Math.round(v*10)/10).toFixed(1).replace('.',',').replace(/^-0,0$/,'0,0'),baHz=f=>f>=1000?(Math.round(f/100)/10+' kHz').replace('.',','):Math.round(f)+' Hz';
function baData(){if(!R)return null;const ks=Object.keys(R.ch).map(Number).filter(k=>R.ch[k]&&R.ch[k].meas);if(!ks.length)return null;if(ba.k==null||!ks.includes(ba.k))ba.k=ks[0];
 const r=R.ch[ba.k],cr=r.corr||r.meas.map(()=>0),rg=r.range||[FMIN,FMAX];const of=-CAL.bandMean(r.target||r.meas,500,2000),up=a=>a&&a.map(v=>v+of);   // 0 dB = l'obiettivo, non il livello del microfono (che dava numeri come −45)
 return{ks,r,cr,rg,bf:up(r.meas),tg:up(r.target),af:up(r.meas.map((v,i)=>v+cr[i]))}}
// legenda di prima, dopo e obiettivo: uguale in tutti i grafici
const gBefAft=(t,n)=>GR.voce(n?'var(--ink)':GC.prima,'Prima',1)+GR.voce(n?'var(--ink)':GC.dopo,'Dopo')+(t?GR.voce(GC.obiettivo,'Obiettivo',1):'');
// cosa fa una correzione, in una riga: quanto alza, quanto abbassa e dove (qui e nell'equalizzatore del DSP)
function corrSay(cr,lo,hi){let up={v:0,f:0},dn={v:0,f:0};GRID.forEach((f,i)=>{if(f<lo||f>hi)return;if(cr[i]>up.v)up={v:cr[i],f};if(cr[i]<dn.v)dn={v:cr[i],f}});const T=TR;
 return dn.v<=-0.3&&up.v>=0.3?T(`Abbassa fino a ${baF1(dn.v)} dB (a ${baHz(dn.f)}) e alza fino a +${baF1(up.v)} dB (a ${baHz(up.f)}).`):
  dn.v<=-0.3?T(`Abbassa fino a ${baF1(dn.v)} dB (a ${baHz(dn.f)}), non alza.`):up.v>=0.3?T(`Alza fino a +${baF1(up.v)} dB (a ${baHz(up.f)}), non abbassa.`):T('La correzione è quasi piatta: meno di 0,3 dB.')}
window.RCCorrSay=corrSay;
function baPanel(){const d=baData();if(!d)return'';const {ks,r,cr,rg}=d;
 const T=TR,how=r.kept?T("Questa cassa è già vicina all'obiettivo: resta com'è, cambiano solo livello e ritardo."):corrSay(cr,Math.max(FMIN,rg[0]),Math.min(FMAX,rg[1]));
 const lv=T(`Livello ${r.trim>0?'+':''}${baF1(+r.trim||0)} dB · ritardo ${String((+r.delay||0).toFixed(2)).replace('.',',')} ms${r.inv?' · fase invertita':''}.`);
 return`<div class="panel bap"><h3>Prima e dopo · quanto corregge</h3>
  <div class="leg">${ks.map(k=>`<button class="sm avk${k===ba.k?' act':''}" data-c="bak" data-k="${k}"><i class="sw" style="background:${COL[k]}"></i> ${A.LBL[k]}</button>`).join('')}</div>
  <div class="leg big">${gBefAft(1)}</div><canvas id="cfBA" class="bagraph" aria-label="Prima e dopo la correzione"></canvas>
  <canvas id="cfBAc" class="bagraph2" aria-label="Quanto corregge a ogni frequenza"></canvas>${GR.dice("Sopra: il suono prima e dopo, dai bassi (a sinistra) agli acuti (a destra). Sotto: quanto la correzione alza o abbassa.")}
  <p class="gsay"><b>${how}</b> ${lv}</p>
  <p class="note tc" id="baTip">${T('Passa sul grafico per leggere i valori, premilo per ingrandirlo.')}</p>
  <p class="note">${T("Prima: media delle misure di tutti i punti, senza correzione. Dopo: come viene con la correzione (calcolata). Sotto: quanto la correzione alza (sopra lo 0) o abbassa (sotto lo 0) a ogni frequenza. Le zone grigie ai lati sono fuori dalla correzione. Livello e ritardo sono a parte. Il suono vero lo dice la Misura di verifica.")}</p></div>`}
/* 3.21.0 (Mauro Ottonello: «non vedo quanto ha misurato e come ha corretto»): in Ascolta e in Salva, senza aprire i dettagli */
function baBig(){const d=baData();if(!d)return'';const {ks,r,cr,rg}=d,T=TR,n=measured().length,k=ba.k,sub=k===3||k>=8,c=C(),lim=sub?rg[1]:Math.min(rg[1],limitOf(c,cgOf(k))),nm=A.LBL[k];
 const how=r.kept?T("Questa cassa è già vicina all'obiettivo: resta com'è, cambiano solo livello e ritardo."):corrSay(cr,Math.max(FMIN,rg[0]),Math.min(FMAX,rg[1]));
 const zona=T(`Corregge da ${baHz(rg[0])} a ${baHz(lim)}, con le misure di ${n} ${n===1?'punto':'punti'}.`)+(!sub&&lim<15000?' '+T(`Oltre ${baHz(lim)} non corregge: lì la linea Obiettivo sbiadita è solo un confronto.`):''),giu=!sub&&rg[0]>60?T(`Sotto ${baHz(rg[0])} questa cassa scende da sola: lì non si spinge, per non rovinarla.`)+(loOk()&&!c.loB?' '+T('Se sai che arriva più in basso, dillo in «Bassi: da dove correggere».'):''):'';
 return`<section class="babig" aria-label="${T('Prima e dopo: quanto ha corretto')}"><header><h3>${T('Prima e dopo: quanto ha corretto')}</h3>${ks.length>1?`<div class="leg">${ks.map(q=>`<button class="sm avk${q===k?' act':''}" data-c="bak" data-k="${q}" aria-pressed="${q===k}"><i class="sw" style="background:${COL[q]}"></i> ${A.LBL[q]}</button>`).join('')}</div>`:''}</header>
  <p class="bahow"><b>${NAMES[k]||nm}: ${how}</b> ${zona} ${giu}</p><div class="leg big">${gBefAft(1)}</div>
  <canvas id="cfBA" class="bagraph" aria-label="${T('Prima e dopo la correzione')}"></canvas><canvas id="cfBAc" class="bagraph2" aria-label="${T('Quanto corregge a ogni frequenza')}"></canvas>
  <p class="note"><span id="baTip">${T('Sopra il suono prima e dopo, sotto quanto alza e abbassa. Tocca il grafico per leggere i valori.')}</span> <button class="sm" data-c="todsp">${T('Vedi i filtri uno per uno nel DSP')}</button></p></section>`}
// fin dove si corregge davvero: oltre, l'Obiettivo si spegne (come nel cruscotto)
const baFine=d=>ba.k===3||ba.k>=8?d.rg[1]:Math.min(d.rg[1],limitOf(C(),cgOf(ba.k)));
function drawBA(){const d=baData(),cv=$('#cfBA'),cv2=$('#cfBAc');if(!d||!cv||!cv2||!cv.clientWidth)return;const {cr,rg,af,bf,tg}=d,dpr=window.devicePixelRatio||1;
 const prep=c=>{const w=c.clientWidth,h=c.clientHeight;c.width=w*dpr;c.height=h*dpr;const g=c.getContext('2d');g.scale(dpr,dpr);return{g,w,h}};
 const iv=GRID.map((f,i)=>f>=FMIN&&f<=FMAX?i:-1).filter(i=>i>=0),x0=Math.max(FMIN,rg[0]),x1=Math.min(FMAX,baFine(d));
 const frame=(g,w,h,ymin,ymax,step,unit,T0,B0)=>{const gy=v=>T0+(ymax-Math.max(ymin,Math.min(ymax,v)))/(ymax-ymin)*(h-T0-B0);
  g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.font=GR.font(w);
  for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){const X=gx(f,w);g.beginPath();g.moveTo(X,T0);g.lineTo(X,h-B0);g.stroke();if(B0>14){g.textAlign='center';g.fillText(f>=1000?f/1000+'k':String(f),X,h-6)}}
  const og=GR.ogni((h-T0-B0)/((ymax-ymin)/step),w);for(let v=ymin,n=0;v<=ymax+1e-9;v+=step,n++){const Y=gy(v);g.beginPath();g.moveTo(GL,Y);g.lineTo(w-GR2,Y);g.stroke();g.textAlign='right';if(unit?Math.round(v/step)%og===0:n%og===0)g.fillText((unit&&v>0?'+':'')+v+(unit?'':' dB'),GL-7,Y+4)}
  // fuori dalla correzione: grigio
  g.fillStyle='rgba(128,130,132,.13)';if(x0>FMIN)g.fillRect(GL,T0,gx(x0,w)-GL,h-T0-B0);if(x1<FMAX)g.fillRect(gx(x1,w),T0,w-GR2-gx(x1,w),h-T0-B0);
  return gy};
 const path=(g,w,gy,a,col,wd,dash)=>{g.strokeStyle=col;g.lineWidth=wd;g.setLineDash(dash||[]);g.beginPath();iv.forEach((i,j)=>{const X=gx(GRID[i],w),Y=gy(a[i]);j?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke();g.setLineDash([])};
 const cur=(g,w,h,T0,B0)=>{if(ba.f==null)return;const X=gx(ba.f,w);g.strokeStyle='#8e98a5';g.lineWidth=1.4;g.setLineDash([4,3]);g.beginPath();g.moveTo(X,T0);g.lineTo(X,h-B0);g.stroke();g.setLineDash([])};
 {const {g,w,h}=prep(cv);let hi=-1e9;for(const i of iv)hi=Math.max(hi,bf[i],af[i],tg?tg[i]:-1e9);if(hi<-1e8)hi=0;const ymax=Math.ceil((hi+3)/5)*5,ymin=ymax-40;
  const gy=frame(g,w,h,ymin,ymax,5,false,10,24);g.save();g.beginPath();g.rect(GL,10,w-GW,h-34);g.clip();
  if(tg){const xs=baFine(d);g.save();g.beginPath();g.rect(GL,0,gx(xs,w)-GL,h);g.clip();path(g,w,gy,tg,GC.obiettivo,1.6,[7,5]);g.restore();if(xs<FMAX){g.save();g.globalAlpha=.32;g.beginPath();g.rect(gx(xs,w),0,w-gx(xs,w),h);g.clip();path(g,w,gy,tg,GC.obiettivo,1.6,[7,5]);g.restore()}}path(g,w,gy,bf,GC.prima,1.6,GR.TR);path(g,w,gy,af,GC.dopo,2.3);cur(g,w,h,10,24);g.restore();
  }
 {const {g,w,h}=prep(cv2);let m=0;for(const i of iv)if(GRID[i]>=x0&&GRID[i]<=x1)m=Math.max(m,Math.abs(cr[i]));const st=m+1>12?6:3,lim=Math.max(6,Math.ceil((m+1)/st)*st);   // scala simmetrica con lo 0 sempre segnato
  const gy=frame(g,w,h,-lim,lim,st,true,8,20);g.save();g.beginPath();g.rect(GL,8,w-GW,h-28);g.clip();
  const z=gy(0);for(const [sg,col] of [[1,'rgba(134,195,209,.26)'],[-1,'rgba(184,144,108,.30)']]){g.fillStyle=col;g.beginPath();g.moveTo(gx(GRID[iv[0]],w),z);for(const i of iv)g.lineTo(gx(GRID[i],w),gy(sg>0?Math.max(0,cr[i]):Math.min(0,cr[i])));g.lineTo(gx(GRID[iv[iv.length-1]],w),z);g.closePath();g.fill()}
  g.strokeStyle='#c8ccd2';g.lineWidth=1.2;g.beginPath();g.moveTo(GL,z);g.lineTo(w-GR2,z);g.stroke();path(g,w,gy,cr,GC.filtro,2.6);cur(g,w,h,8,20);g.restore();
  const T=TR;g.textAlign='right';g.font=GR.font(w,1);g.fillStyle=GC.dopo;g.fillText(T('alza'),w-GR2-8,24);g.fillStyle=GC.filtro;g.fillText(T('abbassa'),w-GR2-8,h-28);g.textAlign='left'}}
function bindBA(){for(const id of ['#cfBA','#cfBAc']){const cv=$(id);if(!cv||cv._ba)continue;cv._ba=1;
 const pick=e=>{const d=baData();if(!d)return;const b=cv.getBoundingClientRect(),w=b.width,X=e.clientX-b.left;if(X<GL||X>w-GR2)return;
  const f=FMIN*Math.pow(FMAX/FMIN,(X-GL)/(w-GW));let i=0,best=1e9;GRID.forEach((g,j)=>{const q=Math.abs(Math.log(g/f));if(q<best){best=q;i=j}});ba.f=GRID[i];
  const tip=$('#baTip');if(tip)tip.textContent=TR(`${baHz(GRID[i])}: prima ${baF1(d.bf[i])} dB · dopo ${baF1(d.af[i])} dB · correzione ${d.cr[i]>0?'+':''}${baF1(d.cr[i])} dB`);drawBA()};
 cv.addEventListener('pointerdown',pick);cv.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType==='mouse')pick(e)})}}
/* ---------- tutte le casse insieme (come "All SPL" di REW) ---------- */
const av={sm:6,what:'both',pt:'avg',norm:false,hide:[]};
function allPanel(){if(!R)return'';const c=C(),ks=Object.keys(R.ch).map(Number),pts=measured();
 const o=(v,l,cur)=>`<option value="${v}"${String(cur)===String(v)?' selected':''}>${l}</option>`;
 return`<div class="panel allp adv"><h3>Tutte le casse · risposta in frequenza</h3>
  <div class="row avrow"><label class="lbl">Mostra</label><select data-av="what">${o('meas','Misura (prima della correzione)',av.what)}${o('pred','Dopo la correzione',av.what)}${o('both','Prima e dopo',av.what)}${M&&M.verify?o('ver','Verifica: calcolata e misurata',av.what):''}</select>
   <label class="lbl">Punto</label><select data-av="pt">${o('avg','Media di tutti i punti',av.pt)}${pts.map(i=>o(i,'Punto '+(i+1)+' · '+window.RCPtName(ARR[C().arr].pts[i]),av.pt)).join('')}</select>
   <label class="lbl">Smussatura</label><select data-av="sm">${[[1,'1/1 ottava'],[3,'1/3 ottava'],[6,'1/6 ottava'],[12,'1/12 ottava'],[24,'1/24 ottava'],[48,'1/48 ottava']].map(([v,l])=>o(v,l,av.sm)).join('')}</select>
   <label class="chk" style="margin:0"><input type="checkbox" data-av="norm"${av.norm?' checked':''}> Allinea i livelli (confronta solo la forma)</label></div>
  <canvas id="cfAll" class="agraph" aria-label="Risposte in frequenza di tutte le casse"></canvas>${GR.dice("Tutte le casse insieme, un colore per cassa. Più le linee sono vicine, più le casse suonano uguali.")}
  <div class="leg">${ks.map(k=>`<button class="sm avk${av.hide.includes(k)?'':' act'}" data-c="avk" data-k="${k}"><i class="sw" style="background:${COL[k]}"></i> ${A.LBL[k]}</button>`).join('')}<span class="legsay">${av.what==='ver'?'Tratteggio: calcolata. Linea piena: misurata.':av.what==='both'?'Tratteggio: prima. Linea piena: dopo la correzione.':av.what==='meas'?'Linee: prima della correzione.':'Linee: dopo la correzione.'}</span></div>
  <p class="note">Tocca il nome di una cassa per nasconderla o mostrarla. "Dopo la correzione" è la risposta prevista dal calcolo sulla media dei punti, per questo è così liscia: la fascia colorata mostra quanto cambia da un posto all'altro. Il suono vero lo dice la Misura di verifica. Il sub è disegnato più alto di ${+c.subOffset||0} dB: è il «Livello LFE».</p>
  <div class="row" style="align-items:center"><button data-c="verify"${busy?' disabled':''}>Misura di verifica</button><span class="legsay">Controlla il risultato vero: salva, metti il microfono al punto 1 e premi.${M&&M.verify?` Ultima verifica: ${new Date(M.verify.date).toLocaleString()}.`:''}</span></div>${verTimesHtml()}
  ${av.what==='ver'&&M&&M.verify?`<p class="note" id="avDev">${verDev()}</p>`:''}</div>`}
// tabella dei valori misurati dalla verifica: arrivo rispetto alla prima cassa, prima e dopo, e livello rispetto alla media
function verTimesHtml(){const t=verTimes();if(!t)return'';const f=(v,d)=>{const r=+v.toFixed(d);return(r>0?'+':'')+(r||0).toFixed(d).replace('.',',')};
 return`<table class="ztab"><thead><tr><th>Cassa (misurato)</th><th class="n">Arrivo senza correzione</th><th class="n">Arrivo con la correzione</th><th class="n">Livello con la correzione</th></tr></thead><tbody>${t.rows.map(r=>`<tr><td>${A.LBL[r.k]}</td><td class="n tc">${r.a0==null?'—':f(r.a0,2)+' ms'}</td><td class="n tc">${f(r.a,2)} ms</td><td class="n tc">${f(r.l,1)} dB</td></tr>`).join('')}</tbody></table>`}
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
 const B=norm(bef),Af=norm(aft),L=GL,Rr=GR2,T=12,Bm=28,ymin=-24,ymax=12,x=f=>L+(Math.log10(f/20)/1)*(w-L-Rr),y=d=>T+(ymax-Math.max(ymin,Math.min(ymax,d)))/(ymax-ymin)*(h-T-Bm);
 g.fillStyle='#0b0d10';g.fillRect(0,0,w,h);g.font=GR.font(w);g.fillStyle='#8e98a5';g.strokeStyle='#20262d';
 for(let d=ymin;d<=ymax;d+=6){g.beginPath();g.moveTo(L,y(d));g.lineTo(w-Rr,y(d));g.stroke();g.textAlign='right';g.fillText((d>0?'+':'')+d,L-6,y(d)+4)}
 g.textAlign='center';for(const f of [20,30,40,50,60,80,100,150,200]){g.beginPath();g.moveTo(x(f),T);g.lineTo(x(f),h-Bm);g.stroke();g.fillText(String(f),x(f),h-8)}
 const line=(a,col,wd)=>{g.strokeStyle=col;g.lineWidth=wd;g.beginPath();idx.forEach((i,j)=>{const X=x(GRID[i]),Y=y(a[i]);j?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke()};
 B.forEach(a=>{g.globalAlpha=.75;g.setLineDash(GR.TR);line(a,GC.prima,1.6);g.setLineDash([]);g.globalAlpha=1});Af.forEach(a=>line(a,GC.dopo,2.4));
 // bassi misurati attraverso la correzione (verifica), allineati come la previsione
 const V=M.vbass?Object.values(M.vbass).map(v=>CAL.smooth(v.mag,12)):[];if(V.length)norm(V).forEach(a=>line(a,GC.misurato,2.6));
}
// decadimento dei bassi nel tempo: le righe che restano alte sono risonanze della stanza
let dec={k:null,pt:0};
function decayPanel(){const chs=Object.keys(R.ch).map(Number).filter(k=>M.positions.some(p=>p&&p.ch[k]&&p.ch[k].ir));if(!chs.length)return'';if(dec.k==null||!chs.includes(dec.k))dec.k=chs.includes(3)?3:chs[0];
 const pts=M.positions.map((p,i)=>p&&p.ch[dec.k]&&p.ch[dec.k].ir?i:-1).filter(i=>i>=0);if(!pts.includes(dec.pt))dec.pt=pts[0];
 const gm=A.D.geo&&A.D.geo.room,modes=gm?CAL.roomModes(gm.L,gm.W,gm.H,300):[];
 return`<div class="panel"><h3>Decadimento dei bassi</h3><div class="row decsel" style="margin:0 0 8px"><select data-dec="k" aria-label="Cassa">${chs.map(k=>`<option value="${k}"${k===dec.k?' selected':''}>${A.LBL[k]}</option>`).join('')}</select><select data-dec="pt" aria-label="Punto">${pts.map(i=>`<option value="${i}"${i===dec.pt?' selected':''}>Punto ${i+1}</option>`).join('')}</select></div>
  <canvas id="cfDec" class="dgraph" aria-label="Decadimento dei bassi"></canvas>${GR.dice("Quanto durano i bassi dopo che il suono è finito. Dove le righe restano alte, la stanza rimbomba.")}<p class="note tc" id="decLeg" style="margin:2px 0 0"></p>
  <p class="note">Ogni riga è lo spettro 30 ms dopo la precedente (dalla più chiara alla più scura). Dove le righe restano alte a lungo c'è una risonanza della stanza: l'EQ, i bassi coordinati o un pannello la accorciano. Se tutto cala insieme è il normale riverbero.${modes.length?' Le tacche sono le risonanze calcolate dalle misure della stanza.':''}</p></div>`}
function drawDecay(){const cv=$('#cfDec');if(!cv||dec.k==null)return;const p=M.positions[dec.pt],m=p&&p.ch[dec.k];if(!m||!m.ir)return;
 const w=cv.width=cv.clientWidth*devicePixelRatio,H=cv.clientHeight||260,h=cv.height=H*devicePixelRatio,g=cv.getContext('2d');g.scale(devicePixelRatio,devicePixelRatio);const W=w/devicePixelRatio;if(!W)return;
 let wf;try{wf=CAL.waterfall(CAL.irDec(m.ir),M.fs,{fmax:300,slices:10})}catch(e){return}
 const x=f=>GL+Math.log10(f/15)/Math.log10(300/15)*(W-GW),y=d=>12+(-Math.max(-45,Math.min(5,d))+5)/50*(H-36);
 g.font=GR.font(W);g.fillStyle='#8b95a1';g.strokeStyle='#2b313b';
 for(const f of [20,30,40,50,60,80,100,150,200,300]){g.beginPath();g.moveTo(x(f),12);g.lineTo(x(f),H-24);g.stroke();g.textAlign='center';if(f!==60||W>700)g.fillText(f,x(f),H-7)}
 for(let d=0;d>=-40;d-=10){g.beginPath();g.moveTo(GL,y(d));g.lineTo(W-GR2,y(d));g.stroke();g.textAlign='right';g.fillText(d+' dB',GL-7,y(d)+5)}
 const gm=A.D.geo&&A.D.geo.room;if(gm){g.fillStyle='#d9a441';for(const md of CAL.roomModes(gm.L,gm.W,gm.H,300))g.fillRect(x(md.f)-1,12,2,8)}
 wf.slices.forEach((sl,j)=>{const a=1-j/wf.slices.length*0.85;g.strokeStyle=`rgba(${Math.round(76+150*(1-a))},${Math.round(155*a+60)},${Math.round(232*a+40)},${a})`;g.lineWidth=j?1.3:2;g.beginPath();sl.db.forEach((d,i)=>{const X=x(wf.f[i]),Y=y(d);i?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke()});
 const lg=$('#decLeg');if(lg)lg.textContent=`da 0 ms (più chiara) a ${wf.slices.at(-1).t|0} ms (più scura)`}
function drawAll(){const cv=$('#cfAll');if(!cv||!R)return;
 const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const ks=Object.keys(R.ch).map(Number).filter(k=>!av.hide.includes(k)),pt=av.pt==='avg'?null:M.positions[+av.pt];
 const raw=k=>pt&&pt.ch[k]?pt.ch[k].mag:R.ch[k].src.avg;
 const lines=[],bands=[];for(const k of ks){const r=R.ch[k],m=CAL.smooth(raw(k),av.sm);
  const ref=v=>av.norm?(k===3?CAL.bandMean(v,40,100):CAL.bandMean(v,500,2000)):0;
  if(av.what!=='pred'&&av.what!=='ver'){const o=ref(m);lines.push({k,v:m.map(x=>x-o),wd:av.what==='both'?1.6:2.2,a:av.what==='both'?.8:1,ds:av.what==='both'})}
  if(av.what==='ver'){const vc=M.verify&&M.verify.ch[k],p0=M.positions[0];if(r.corr&&p0&&p0.ch[k]){const p=CAL.smooth(p0.ch[k].mag,av.sm).map((x,i)=>x+r.corr[i]+(r.trim||0)),o=ref(p);lines.push({k,v:p.map(x=>x-o),wd:1.6,a:.8,ds:1})}
   if(vc){const q=CAL.smooth(vc.mag,av.sm),o=ref(q);lines.push({k,v:q.map(x=>x-o),wd:2,a:1})}continue}
  if(av.what!=='meas'&&r.corr){const p=m.map((x,i)=>x+r.corr[i]+(r.trim||0)),o=ref(p);lines.push({k,v:p.map(x=>x-o),wd:2,a:1});
   // fascia: ogni punto misurato con la stessa correzione (la linea è la media; i posti veri stanno dentro la fascia)
   if(!pt){const P=M.positions.filter(q=>q&&q.ch[k]).map(q=>CAL.smooth(q.ch[k].mag,av.sm).map((x,i)=>x+r.corr[i]+(r.trim||0)-o));
    if(P.length>1)bands.push({k,lo:GRID.map((_,i)=>Math.min(...P.map(a=>a[i]))),hi:GRID.map((_,i)=>Math.max(...P.map(a=>a[i])))})}}}
 let hi=-1e9;lines.forEach(l=>l.v.forEach((v,i)=>{if(GRID[i]>25&&GRID[i]<16000)hi=Math.max(hi,v)}));if(hi<-1e8)hi=0;
 const ymax=Math.ceil((hi+5)/10)*10,ymin=ymax-60,gy=d=>10+(ymax-Math.max(ymin-5,d))/(ymax-ymin)*(h-34);
 g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.font=GR.font(w);
 for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){const x=gx(f,w);g.beginPath();g.moveTo(x,10);g.lineTo(x,h-24);g.stroke();g.textAlign='center';g.fillText(f>=1000?f/1000+'k':f,x,h-8)}
 for(let d=ymin;d<=ymax;d+=10){const y=gy(d);g.beginPath();g.moveTo(GL,y);g.lineTo(w-GR2,y);g.stroke();g.textAlign='right';g.fillText(d+' dB',GL-7,y+4)}
 g.save();g.beginPath();g.rect(GL,10,w-GW,h-34);g.clip();
 for(const b of bands){g.globalAlpha=.11;g.fillStyle=COL[b.k];g.beginPath();b.hi.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});for(let i=b.lo.length-1;i>=0;i--)g.lineTo(gx(GRID[i],w),gy(b.lo[i]));g.closePath();g.fill()}
 for(const l of lines){g.globalAlpha=l.a;g.strokeStyle=COL[l.k];g.lineWidth=l.wd;g.setLineDash(l.ds?GR.TR:[]);g.beginPath();l.v.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke()}
 g.restore();g.globalAlpha=1}
function snapT(){const c=C(),k=gKey(),g=c.groups[k];(undo[k]=undo[k]||[]).push(JSON.stringify({pts:g.pts,base:g.base,lo:c.groups[selG].lo,hi:c.groups[selG].hi,zone:c.groups[selG].zone,lim:c.limit}));if(undo[k].length>50)undo[k].shift();redo[k]=[]}
function restoreT(st){const c=C(),o=JSON.parse(st),g=c.groups[gKey()];g.pts=o.pts;g.base=o.base;c.groups[selG].lo=o.lo;c.groups[selG].hi=o.hi;if(o.zone)c.groups[selG].zone=o.zone;else delete c.groups[selG].zone;if(o.lim)c.limit=o.lim}
function curT(){const c=C(),g=c.groups[gKey()];return JSON.stringify({pts:g.pts,base:g.base,lo:c.groups[selG].lo,hi:c.groups[selG].hi,zone:c.groups[selG].zone,lim:c.limit})}

/* rapporto PDF del banco in uso: qui si raccolgono i numeri che ci sono già (banco, misure salvate con il banco, verifica), il foglio lo scrive rapporto.js */
async function rapportoDati(){const D=A.D,p=A.curPreset(),K=A.slotReport(p)||{},lg=window.RC_LANG||'it',T=(it,en,de)=>({en,de})[lg]||it,S=window.RCStato,Q=window.RCCruscotto,num=(v,d)=>{const s=(+v||0).toFixed(d);return lg==='en'?s:s.replace('.',',')},pn=(v,d)=>(+v>0.04?'+':'')+num(v,d),
 quando=x=>{const t=new Date(x);return isNaN(t)?'—':t.toLocaleString({en:'en-GB',de:'de-DE'}[lg]||'it-IT',{dateStyle:'medium',timeStyle:'short'})},hz=f=>f>=1000?num(f/1000,f%1000?1:0)+' kHz':Math.round(f)+' Hz',c=C(),cc=p.calChoice||c,st=A.E.running&&A.E.st;
 let ver='';try{ver=(await A.X.appInfo()).version}catch(e){}let sal=null;try{sal=JSON.parse(await A.X.loadBlob('cal-'+p.id+'.json')||'null')}catch(e){}
 const mio=!!(M&&K.meas&&K.meas===M.date),SM=sal&&sal.M||(mio?M:null),V=mio&&M.verify&&M.verify.pid===p.id&&M.verify.cal===K.date&&A.slotVerificationMatches(p,M.verify)?M.verify:null,ks=A.chList().filter(k=>!(cc.excl||[]).includes(k)||k<2),bm=!!(p.bm&&p.bm.on)&&!p.noSub,slot=A.savedSlots().find(x=>x.p.id===p.id);
 const own=p.artch?0:+p.subOwn||0,aiuti=p.artch?[]:(p.bassSup||[]).filter(x=>x.ch<8).map(x=>`${A.LBL[x.ch]} (${pn(x.gainDb,1)} dB, ${num(x.delayMs,1)} ms)`);   // i bassi coordinati ritardano anche il sub: il ritardo scritto è quello vero
 const casse=[],grafici=[];let b0={v:0};for(const k of ks){const x=p.ch[k];if(!x)continue;const v=await Q.filtri(p,k);let u={v:0},d={v:0};v.forEach((y,i)=>{const f=GRID[i];if(f<20||f>20000)return;if(y>u.v)u={v:y,f};if(y<d.v)d={v:y,f};if(f<=200&&y>b0.v)b0={v:y,f,k}});const xo=k===3?(bm?p.bm.xover:null):!bm||x.xo==='large'?null:typeof x.xo==='number'?x.xo:p.bm.xover,o=S.uscita(k);
  casse.push([A.LBL[k],S.NOMI[k],o==null?'—':T('Uscita ','Output ','Ausgang ')+o,pn(x.gain,1)+' dB',num(x.delay+(k===3?own:0),2)+' ms',xo?hz(xo):T('nessuno','none','keiner'),u.v>.05?`${pn(u.v,1)} dB · ${hz(u.f)}`:'0 dB',d.v<-.05?`${num(d.v,1)} dB · ${hz(d.f)}`:'0 dB']);
  const g=await Q.dati(p,k);if(g&&g.i){let vv=null;if(V&&V.ch[k]){const m=CAL.smooth(V.ch[k].mag,12),z=k===3?[40,100]:[300,2000],o=CAL.bandMean(m,...z)-CAL.bandMean(g.o,...z);vv=m.map(y=>y-o)}grafici.push({nome:A.LBL[k]+' · '+S.NOMI[k],G:GRID,i:g.i,o:g.o,t:g.t,v:vv,lim:cc.limit&&k!==3?cc.limit:20000,dice:''})}}
 (p.subs&&p.subs.list||[]).forEach((x,i)=>{if(x&&i>0)casse.push(['SW'+(i+1),S.NOMI[3]+' '+(i+1),S.uscita(7+i)==null?'—':T('Uscita ','Output ','Ausgang ')+S.uscita(7+i),pn(x.gain,1)+' dB',num(x.delay,2)+' ms',bm?hz(p.bm.xover):'—','—','—'])});
 const s=K.summary,mz=K.measured,righe=s?[T(`Precisione rispetto alla curva: da ±${num(s.accBefore,1)} a ±${num(s.accAfter,1)} dB`,`Accuracy against the curve: from ±${num(s.accBefore,1)} to ±${num(s.accAfter,1)} dB`,`Genauigkeit zur Kurve: von ±${num(s.accBefore,1)} auf ±${num(s.accAfter,1)} dB`),...(s.bassBefore!=null&&s.bassAfter!=null?[T(`Picchi e buchi dei bassi: da ${num(s.bassBefore,1)} a ${num(s.bassAfter,1)} dB`,`Bass peaks and dips: from ${num(s.bassBefore,1)} to ${num(s.bassAfter,1)} dB`,`Spitzen und Löcher im Bass: von ${num(s.bassBefore,1)} auf ${num(s.bassAfter,1)} dB`)]:[])]:[];
 const punti=SM?SM.positions.filter(Boolean).length:K.positions||0,mic=(c.mics||[])[0]||{},mb=cc.maxBoost!=null?cc.maxBoost:c.maxBoost,extra=p.artch?T('Bassi per canale con le altre casse','Bass per channel with the other speakers','Bass pro Kanal mit den anderen Lautsprechern'):(p.bassSup||[]).length?T('Coordinati con le casse grandi','Coordinated with the large speakers','Mit den großen Lautsprechern abgestimmt'):T('No','No','Nein');
 let av=[];if(Array.isArray(K.warn))av=[...new Set(K.warn.map(x=>TR(String(x))))];else if(mio){R=R||compute();if(R)av=[...new Set((R.warn||[]).map(x=>TR(String(x))))]}if(V&&V.g&&V.g.esito!=='bene')av.unshift(RCVerifica.frase(V.g,A.LBL));if(V&&RCVerifica.finto(V.mic))av.unshift(T('La verifica è una prova simulata: il suono arrivava da un cavo virtuale, non da un microfono.','The verification is a simulated test: the sound came from a virtual cable, not from a microphone.','Die Prüfung ist ein simulierter Test: Der Ton kam aus einem virtuellen Kabel, nicht von einem Mikrofon.'));if(!D.dsp.on)av.unshift(T('In questo momento la correzione è spenta.','The correction is off at this moment.','Die Korrektur ist gerade aus.'));
 const t=V&&verTimes(),mostra=(a,b)=>[a,b==null||b===''?'—':String(b)];
 return{lang:lg,versione:ver,data:quando(new Date()),banco:(slot?T('Banco ','Bank ','Platz ')+(slot.i+1)+' · ':'')+A.calNm(p.name),voto:s||mz?{b:s?.scoreBefore,a:s?.scoreAfter,righe,mis:mz&&mz.score!=null?{b:mz.before,a:mz.score,data:quando(mz.date),sim:!!mz.sim}:null}:null,
  impianto:[mostra(T('Casse','Speakers','Lautsprecher'),D.dsp.layout),mostra(T('Subwoofer','Subwoofers','Subwoofer'),p.noSub||D.dsp.layout==='2.0'?0:(p.subs&&p.subs.n)||1),mostra(T('Ingresso','Input','Eingang'),A.camMode()?'CamillaDSP':D.eng.inName),mostra(T('Uscita','Output','Ausgang'),A.camMode()?D.cam.playback:D.eng.outName),mostra(T('Collegamento','Connection','Verbindung'),A.camMode()?'CamillaDSP':S.MODO(st&&st.output?st.output.mode:D.eng.mode)),mostra(T('Frequenza','Sample rate','Abtastrate'),S.khz(K.fs)),mostra(T('Volume massimo','Maximum volume','Maximale Lautstärke'),pn(D.volMax,0)+' dB'),mostra(T('Ritardo audio','Audio delay','Tonverzögerung'),(+D.lip||0)+' ms')],
  misura:[mostra(T('Data della misura','Measured on','Gemessen am'),K.meas?quando(K.meas):'—'),mostra(T('Calibrazione salvata','Calibration saved','Kalibrierung gespeichert'),quando(K.date)),mostra(T('Punti misurati','Measured points','Gemessene Punkte'),punti),mostra(T('Posto di ascolto','Listening place','Hörplatz'),TR(ARR[K.arr]?ARR[K.arr].name:'—')),mostra(T('Microfono','Microphone','Mikrofon'),mic.label||(SM&&SM.src)||'—'),mostra(T('File del microfono','Microphone file','Mikrofondatei'),mic.pts?T('caricato','loaded','geladen'):T('no','no','nein')),mostra(T('Correzione','Correction','Korrektur'),S.FIL[K.mode]||K.mode),mostra(T('Curva','Curve','Kurve'),TR(CAL.TARGETS&&CAL.TARGETS[K.target]&&CAL.TARGETS[K.target].name||({music:'Musica',home:'Cinema',harman:'Calda',flat:'Piatta'})[K.target]||K.target))],
  casse,aiuti,ownMs:own?num(own,1):'',girate:Object.keys(p.ch).map(Number).filter(k=>p.ch[k]&&p.ch[k].inv&&k!==3).map(k=>A.LBL[k]).join(', '),puntiVoto:punti,bassi:[mostra(T('Bassi delle casse al subwoofer','Speaker bass to the subwoofer','Bass der Lautsprecher zum Subwoofer'),bm?T('sotto ','below ','unter ')+hz(p.bm.xover):T('no','no','nein')),mostra(T('Corregge fino a','Corrects up to','Korrigiert bis'),hz(cc.limit||20000)),mostra(T('Aumento massimo scelto','Chosen maximum boost','Gewählte maximale Anhebung'),mb!=null?num(mb,mb%1?1:0)+' dB':'—'),mostra(T('Aumento più grande nei bassi','Largest boost in the bass','Größte Anhebung im Bass'),b0.v>.05?`${pn(b0.v,1)} dB · ${hz(b0.f)} · ${A.LBL[b0.k]}`:'0 dB'),mostra(T('Livello degli effetti (LFE)','Effects level (LFE)','Effektpegel (LFE)'),p.bm&&p.bm.lfeTrim!=null?pn(p.bm.lfeTrim,0)+' dB':'—'),mostra(T('Altre casse che aiutano','Other speakers that help','Andere Lautsprecher helfen'),extra)],
  grafici,verifica:V&&V.g?{frase:RCVerifica.frase(V.g,A.LBL),righe:Object.keys(V.g.ch).map(k=>[A.LBL[k],V.g.ch[k].st==='ok'||V.g.ch[k].st==='piccola'?T('a posto','fine','in Ordnung')+(V.g.ch[k].scarto!=null?` · ±${num(V.g.ch[k].scarto,1)} dB`:''):T('da controllare','to check','zu prüfen')])}:null,
  avvisi:av,senzaAvvisi:mio||Array.isArray(K.warn)?T('Nessun avviso.','No warnings.','Keine Hinweise.'):T('Gli avvisi della misura si leggono quando sono aperte le misure di questo banco.','The measurement warnings can be read when the measurements of this bank are open.','Die Hinweise zur Messung sind lesbar, wenn die Messungen dieses Platzes geöffnet sind.')}}
window.__rapporto=rapportoDati;
// pianta tecnica (pianta.js): stanza, casse, punti, dove si misura adesso e tempi di arrivo al punto 1. Solo lettura
window.__pianta=()=>{const c=C(),r=c.room||{},g=A.D.geo,gv=g&&g.room&&g.room.L>0&&!(g.room.L===5&&g.room.W===4&&g.room.H===2.7),p0=M&&M.positions&&M.positions[0],tb=timeBad(),a=ARR[c.arr]||ARR.chair,arr={};if(p0&&!tb)for(const k of Object.keys(p0.ch))if(p0.ch[k].arr!=null)arr[k]=p0.ch[k].arr*1000;
 const P=A.D.pianta||(gv&&g.seat&&g.spk?{io:g.seat,spk:g.spk}:null),done=measured(),sel=selPt!=null&&M&&M.positions[selPt]?selPt:null;
 return{casse:A.chList().filter(k=>k<8),sub:A.D.dsp.layout==='2.0'?0:c.subs&&c.subs.n||1,stanza:r.l>1&&r.w>1?{l:r.l,w:r.w}:gv?{l:g.room.L,w:g.room.W}:null,dist:+r.dist||0,arrivi:Object.keys(arr).length?arr:null,incerti:!!tb,posti:P,seat:a.seat,pts:a.pts,fatti:done,ora:done.length>=a.pts.length?null:c.cur,scelto:sel}};
// scheda Incroci (Equalizzazione): le modifiche si salvano da qui, nel banco in uso
const incSalva=()=>{const i=C().slots.findIndex(s=>s&&s.id===A.D.dsp.cur);return`<div class="incs">${i>=0?`<button data-c="toslot" data-i="${i}">Salva nel banco ${i+1}</button>`:'<button data-c="vaia" data-p="4">Scegli il banco e salva</button>'}<small>Quello che cambi qui vale dopo averlo salvato.</small></div>`};
// tutto quello che si esporta e si importa, in un posto solo (prima stava anche in DSP, Opzioni e nel menu File): nome a sinistra, comandi a destra
const esr=(n,d,b)=>`<div class="espr"><span><b>${n}</b><small>${d}</small></span><div class="espb">${b}</div></div>`;
const espoPan=piu=>`<div class="panel espo" data-s="3"><h3>Esporta e importa</h3>
  ${esr('Copia completa di RoomCurve','In un file solo: banchi, misure, curve, ingressi, uscite, scene, opzioni e registro. Prima di ripristinare controlla tutto il file.',`<button data-a="copia-exp">Salva la copia…</button><button data-a="copia-imp">Ripristina…</button>${A.D.copiaPrima?'<button data-a="copia-prima">Torna a prima del ripristino</button>':''}`)}
  ${A.curPreset()&&A.curPreset().calib?esr('Rapporto della calibrazione','Un PDF del banco in uso: impianto, misure, voto, grafici, livelli, ritardi, incroci, bassi e avvisi.','<button data-c="rapporto">Salva il rapporto PDF…</button>'):''}
  ${esr('Il banco in uso','Un file con i suoi filtri. Si importano anche filtri PEQ in un file .txt.','<button data-d="p-exp">Esporta il banco</button><button data-d="p-imp">Importa…</button>')}
  ${esr('Tutti i banchi e le curve','Un file .roomcurve per passare a un altro PC. La scheda audio e il microfono non si copiano.','<button data-a="pr-exp">Esporta tutto…</button><button data-a="pr-imp">Importa…</button>')}
  ${esr('Solo le impostazioni del programma','Volumi, tasti rapidi, aspetto e tutto il resto, senza le misure. Si riaprono con «Ripristina…».','<button data-a="cfg-exp">Esporta</button>')}${piu||''}</div>`;
function vEsp(){const c=C();if(!M||!measured().length){const n=A.savedSlots().length;return`<div class="ovg2"><div class="panel" data-s="1">${n?`<h3>Le calibrazioni che hai già salvato</h3><p>Sono al sicuro nei banchi e funzionano. Per salvarne una nuova serve prima una misura.</p><div class="row"><a class="abtn" href="#sinottico">Vai ai banchi</a><a class="abtn" href="#dsp">Vedi i filtri nel DSP</a></div>`:'<p class="empty">Prima fai le misure.</p>'}</div>${espoPan()}</div>`}
 R=R||compute();
 const cp=A.curPreset(),T=window.RC_tr||((s)=>s);
 const vt=votoDi(),mz=(vt.n&&cp.id===c.sourceSlotId)?A.slotReport(cp)?.measured:null;
 const inCorso=busy||/^(Errore nella verifica|Verifica|Voto misurato)/.test(msg)?`<div class="panel verm"><p class="${/^Errore/.test(msg)?'bad':''}" id="cMsg">${msgH(msg)}</p><div class="prog"${busy?'':' hidden'}><i id="cProg" style="width:${progress*100}%"></i></div></div>`:'',vp=verPanel();
 return`<div class="ovg2 sav"><div class="esw" data-s="1">${vt.summary?sumHtml(vt.summary,{...(mz?{measured:mz}:{}),nome:votoNm(vt)},true):'<p class="note">'+({en:'Select the listening target in Volume to calculate its score.',de:'Wähle die Zielkurve unter Lautstärke, um ihre Bewertung zu berechnen.'}[window.RC_LANG]||'Scegli la curva di ascolto in Volume per calcolare il voto.')+'</p>'}${votoCon()}${subNuovo()}${casDice()}${ctlMale()||((R.coppie||[]).length?`<details class="cpd"${c.cpOpen?' open':''}><summary data-c="cpopen">Le casse a due a due, prima e dopo</summary>${coppieHtml()}</details>`:'')}</div>
 <div class="esw" data-s="2">${inCorso}${vp||(busy?'':verVuoto())}</div><div class="panel" data-s="1"><h3>Salva i filtri in un banco</h3>
  <p class="note" style="margin-top:0">Puoi tenere fino a 4 calibrazioni diverse (per esempio «Musica», «Cinema in casa», fase mista) e passare dall'una all'altra al volo per confrontarle.</p>
  ${[0,1,2,3].map(i=>{const s=c.slots[i],ok=s&&A.D.dsp.presets.some(p=>p.id===s.id),cur=ok&&A.D.dsp.cur===s.id;return`<div class="slotrow${cur?' cur':''}"><b>Banco ${i+1}${cur?' · attivo':ok?' · salvato':' · vuoto'}</b><span>${ok?`<input class="slotnm" data-c="slotnm" data-i="${i}" value="${esc(A.bankNm(slotName(i)))}" aria-label="Nome del banco ${i+1}" title="Scrivi un nome (es. Divano film) e premi Invio">`+'<small>'+new Date(s.date).toLocaleString('it-IT')+'</small>'+bassState(A.D.dsp.presets.find(p=>p.id===s.id)):'<small>libero: qui puoi salvare un\'altra calibrazione</small>'}</span><button class="pri" data-c="toslot" data-i="${i}">Salva qui</button>${ok&&!cur?`<button data-c="useslot" data-i="${i}">Attiva</button>`:''}</div>`}).join('')}
  </div>${bkPanel()}${histPanel()}
 ${espoPan(`${esr('Il progetto','Misure, curve e impostazioni: lo riapri e rifai i filtri senza rimisurare.','<button data-c="psave">Salva progetto</button><button data-c="pload">Apri progetto</button>')}
  ${esr('Prima e dopo, per REW',M.verify&&M.verify.date?'Una cartella con file .txt e .wav, anche con il dopo misurato.':'Una cartella con file .txt e .wav. Il dopo è calcolato: per averlo misurato fai la «Misura di verifica».','<button data-c="rewba">Esporta per REW</button>')}
  ${esr('Le misure dei punti','Per REW aperto, come media in un .txt, o in un file di RoomCurve.','<button data-c="torew" title="Con REW aperto e l\'API attiva (Preferenze › API): manda a REW tutte le misure dei punti">Invia a REW</button><button data-c="rew" title="Media dei punti della cassa scelta in Misura, in un file .txt">Per REW</button><button data-c="export" title="Tutte le misure in un file di RoomCurve, da riaprire con «Importa misure»">Esporta misure</button>')}
  ${esr('Filtri per altri programmi','JRiver, Roon, Equalizer APO, CamillaDSP, miniDSP, Audyssey, SigmaStudio.','<button data-c="expfilt">Esporta filtri…</button><button data-c="expady" title="Per amplificatori Denon e Marantz con l\'app MultEQ Editor (in prova)">Audyssey…</button><button data-c="expsigma" title="'+esc(T(c.mode==='peq'?'Esporta i coefficienti biquad 5.23 per SigmaStudio / ADAU170x alla frequenza di campionamento della calibrazione.':'Modo FIR/misto: SigmaStudio esporta solo un’approssimazione PEQ; i filtri FIR originali non sono inclusi.'))+'">SigmaStudio…</button>')}
  ${A.spkOn()?'<p class="bad">La correzione della cassa non è in questi file: si salva a parte dalla sua pagina.</p>':''}`)}</div>`}

/* ---------- storico dei voti e versioni precedenti ---------- */
function histPanel(){const H=(A.D.history||[]).slice(-20);if(!H.length)return'';const W=520,Hh=150,x=i=>30+i*(W-50)/Math.max(1,H.length-1),y=v=>Hh-22-(v/100)*(Hh-40);
 const ln=k=>{const P=H.map((h,i)=>h.kind===k?[x(i),y(h.score)]:null).filter(Boolean);return P.length>1?`<polyline points="${P.map(p=>p.join(',')).join(' ')}" class="l-${k}"/>`:''};
 const df=d=>new Date(d).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT'),{day:'2-digit',month:'2-digit'});
 return`<div class="panel" id="storico" data-s="2"><h3>Storico dei voti</h3><svg viewBox="0 0 ${W} ${Hh}" class="hist" role="img" aria-label="Voti nel tempo">${[0,50,100].map(v=>`<line x1="28" x2="${W-14}" y1="${y(v)}" y2="${y(v)}"/><text x="22" y="${y(v)+4}" class="ax">${v}</text>`).join('')}${ln('cal')}${ln('ver')}
  ${H.map((h,i)=>`<circle cx="${x(i)}" cy="${y(h.score)}" r="5" class="d-${h.kind}"><title>${esc(df(h.date))} · ${h.score}</title></circle>`).join('')}${H.map((h,i)=>i%Math.ceil(H.length/6)===0?`<text x="${x(i)}" y="${Hh-6}" class="ax" text-anchor="middle">${esc(df(h.date))}</text>`:'').join('')}</svg>
  <div class="leg"><span><i class="sw" style="background:var(--ok)"></i> calcolato al salvataggio</span><span><i class="sw" style="background:var(--ink)"></i> misurato con il microfono</span></div>
  <p class="note">Rifai la verifica ogni tanto, o dopo aver spostato qualcosa: se il voto misurato scende molto, conviene ricalibrare.</p></div>`}
function bkPanel(){const B=A.D.backups||[];if(!B.length)return'';
 return`<details class="panel mism" data-s="1"><summary>Versioni precedenti dei banchi</summary><p class="note" style="margin-top:0">Ogni volta che sovrascrivi un banco, RoomCurve tiene una copia della versione di prima (le ultime 10).</p>
  ${B.map((b,i)=>`<div class="slotrow"><b>Banco ${(b.slot||0)+1}</b><span>${esc(A.bankNm(b.name))}<small>${esc(new Date(b.date).toLocaleString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}${b.score!=null?' · voto '+b.score:''}</small></span><button data-c="bkrest" data-i="${i}">Ripristina</button></div>`).join('')}</details>`}

/* ---------- volume di riferimento come al cinema: rumore rosa a −20 dBFS su ogni canale = 85 dB SPL (manopola 7.0) ---------- */
let REF={busy:false,msg:'',note:'',meter:null};
// la lettura con il fonometro (sensUser) comprende già il volume del microfono: vale più del Sens Factor del file, giusto solo al 100%
const refSens=()=>{const m=C().mics[0]||{};return m.sensUser!=null?{v:+m.sensUser,meter:true}:m.sens!=null?{v:+m.sens,meter:false}:null};
async function refMeasure(){const A0=A,ks=chans().filter(k=>k!==3),out={};const m=mics[0];
 for(const k of ks){REF.msg='Misuro '+NAMES[k]+'…';paintRef();await A0.test(k);await sleep(1800);let p=0;for(let j=0;j<10;j++){p+=Math.pow(10,micLevel(m).rms/10);await sleep(200)}out[k]=10*Math.log10(p/10)}
 A0.stopTest();return out}
async function refCal(){if(REF.busy||busy)return;if(!A.E.running){A.toast('Prima avvia la correzione');return}if(!A.D.dsp.on){A.toast('Accendi la correzione (Dopo)');return}
 if(REF.meter&&REF.meter.vol0!=null)await refMeterEnd();   // prova con il fonometro lasciata a metà: prima si rimette il volume di prima, se no resterebbe a 0 dB
 const D=A.D,vol0=D.vol;REF.busy=true;REF.msg='';REF.note='';REF.meter=null;busy=true;
 try{await openMics();D.vol=0;A.E.plain=true;await A.applyDSP();A.applyVol();await sleep(300);
  const base=D.vol,rms=await refMeasure(),sens=refSens();   // base: 0 dB, o meno se nelle Opzioni il volume massimo è più basso
  if(!sens){REF.meter={rms,base};REF.msg='Il file del microfono non ha la sensibilità: serve un fonometro per un solo canale.';return}
  refDone(rms,sens.v,base,sens.meter);REF.meter={rms,base}}
 catch(e){REF.msg=errMsg(e)}
 finally{D.vol=vol0;A.E.plain=false;await A.applyDSP();A.applyVol();busy=false;REF.busy=false;paintRef(true)}}
function refDone(rms,sens,base,meter){const D=A.D,r=CAL.refLevel(rms,sens,base,meter),{vol,spl,avg,spread:sp}=r;REF.meter=null;
 if(r.state==='mic'){REF.msg='Il microfono legge un livello troppo basso per essere vero: taratura non salvata. Non alzare l\'amplificatore: controlla che il volume di registrazione del microfono sia al 100% e rifai la taratura, oppure usa un fonometro qui sotto.';REF.note='';return}
 D.ref={vol,spl,date:new Date().toISOString(),avg};A.save();
 REF.msg=(r.state==='amp'?'Anche con il volume al massimo l\'impianto non arriva a 85 dB: alza il volume dell\'amplificatore e rifai la taratura. ':'Taratura fatta: 7.0 = '+(vol>0?'+':'')+vol.toFixed(1)+' dB. ')+(sp>2?'I canali differiscono di '+sp.toFixed(1)+' dB: rifai la calibrazione e poi la taratura.':'');
 REF.note=meter?'Usata l\'ultima lettura del fonometro: vale se il volume di registrazione del microfono non è cambiato.':'Livelli letti dal file del microfono: valgono solo con il volume di registrazione del microfono al 100%. Se hai un fonometro puoi controllarli qui sotto.';A.renderStatus()}
// con il fonometro (obbligatorio se il file non ha la sensibilità, sempre possibile come controllo): legge il centrale (o il sinistro) e da lì si ricava la sensibilità del microfono
async function refMeterPlay(){const k=chans().includes(2)?2:0;REF.meter.k=k;REF.meter.vol0=A.D.vol;A.D.vol=0;A.E.plain=true;await A.applyDSP();A.applyVol();await A.test(k);REF.msg='Suona '+NAMES[k]+': leggi il fonometro (pesatura C, lento) e scrivi il valore.';paintRef(true)}
// rimette il volume e la correzione com'erano prima della prova con il fonometro
async function refMeterEnd(){A.stopTest();if(REF.meter&&REF.meter.vol0!=null)A.D.vol=REF.meter.vol0;A.E.plain=false;await A.applyDSP();A.applyVol()}
async function refMeterOk(){const v=parseFloat(($('#refSpl')||{}).value);if(!(v>40&&v<130)){A.toast('Scrivi i dB letti sul fonometro');return}
 await openMics();let p=0;for(let j=0;j<10;j++){p+=Math.pow(10,micLevel(mics[0]).rms/10);await sleep(150)}const rmsNow=10*Math.log10(p/10);
 const sens=rmsNow-v+94,{rms,base}=REF.meter;C().mics[0].sensUser=Math.round(sens*100)/100;await refMeterEnd();refDone(rms,sens,base,true);paintRef(true)}
function refHtml(){const D=A.D,r=D.ref,f=v=>(v>0?'+':'')+v.toFixed(1);
 return`<p class="note" style="margin-top:0">Nei cinema il riferimento è 85 dB per canale con rumore rosa a −20 dBFS: è il <b>7.0</b> della manopola dei processori Dolby. Con la taratura il volume di RoomCurve si legge anche così, e sai quando senti un film al livello in cui è stato mixato.</p>
  ${r?`<p>Tarato il ${esc(new Date(r.date).toLocaleDateString(({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')))}: <b>7.0 = ${f(r.vol)} dB</b>. Livelli misurati al riferimento: ${Object.entries(r.spl).map(([k,v])=>`${A.LBL[k]} ${(v+r.vol).toFixed(1)}`).join(' · ')} dB.</p>
  <div class="row"><button data-r="go">Vai al 7.0</button><button data-r="cal"${REF.busy?' disabled':''}>Rifai la taratura</button></div>
  <label class="chk"><input type="checkbox" id="sFader"${D.showFader!==false?' checked':''}> Mostra il volume come manopola cinema</label>
  <p class="note">In casa molti preferiscono tra 5.5 e 6.0 (da 5 a 3,3 dB sotto il riferimento): il cinema è grande, la stanza no.</p>`
  :`<div class="row"><button class="big" data-r="cal"${REF.busy?' disabled':''}>Taratura con il microfono</button></div><p class="note">Serve: correzione avviata, microfono di misura al posto principale (lo stesso della calibrazione, con il suo file), volume del PC e volume di registrazione del microfono al 100%. Ogni cassa suona per qualche secondo.</p>`}
  ${REF.meter?`<div class="row" style="align-items:center">${REF.meter.k==null?'<button data-r="mplay">Suona il centrale per il fonometro</button>':`<input id="refSpl" type="number" min="40" max="130" step="0.1" placeholder="dB" style="width:7em"><button class="act" data-r="mok">Conferma</button><button data-r="mno">Annulla</button>`}</div>`:''}
  <p class="note" id="refMsg">${esc(REF.msg)}</p>${REF.note?`<p class="note">${esc(REF.note)}</p>`:''}`}
function paintRef(full){const b=$('#refBox');if(!b)return;if(full||!b.__h){const h=refHtml();if(b.__h!==h){b.__h=h;b.innerHTML=h}}else{const m=$('#refMsg');if(m)m.textContent=REF.msg}}
window.__refBox=()=>paintRef(true);
// cambiando pagina durante la prova con il fonometro il rumore si ferma e torna il volume di prima
window.addEventListener('hashchange',()=>{if(REF.meter&&REF.meter.vol0!=null)refMeterEnd().then(()=>{REF.meter=null;REF.msg='';paintRef(true)})});
document.addEventListener('click',async e=>{const t=e.target.closest('[data-r]');if(!t||!t.closest('#refBox'))return;const a=t.dataset.r;
 if(a==='cal')refCal();else if(a==='go'){A.D.vol=A.D.ref.vol;A.applyVol();A.save()}else if(a==='mplay')refMeterPlay();else if(a==='mok')refMeterOk();else if(a==='mno')refMeterEnd().then(()=>{REF.meter=null;REF.msg='';paintRef(true)});paintRef(true)});
document.addEventListener('change',e=>{if(e.target.id==='sFader'){A.D.showFader=e.target.checked;A.save();A.renderStatus()}});
window.__calVerify=()=>{window.__calGo('esp');setTimeout(()=>verify(),400)};

/* ---------- aggiornamenti leggeri ---------- */
// colore del livello del microfono: verde nella zona giusta (−45…−18 dBFS), rosso sopra (troppo alto o picchi), giallo sotto
const lvCls=l=>l.peak>-2||l.rms>-18?'r':l.rms>=-45?'g':l.rms<-60?'':'y';
const lvTxt=l=>{const T=window.RC_tr||(x=>x);return l.rms<-150?T('nessun segnale'):l.rms.toFixed(1)+' dB\n'+T(l.peak>-2||l.rms>-18?'troppo alto':l.rms<-45?'basso':'ok')};
function paintNoise(l){const e=$('#noiseL');if(!e)return;if(levelTest||autoVol){e.textContent='';return}const T=window.RC_tr||(x=>x);
 const v=l.rms,cls=v<-150?'':v>-50?'bad':v>-60?'warn':'ok';e.className='noisel '+cls;
 e.textContent=v<-150?'':T('Rumore di fondo (senza suono)')+': '+v.toFixed(1)+' dB · '+T(v>-50?'alto: spegni ventilatori e condizionatori, chiudi le finestre':v>-60?'un po\' alto: i bassi possono sporcarsi':'ok')}
// Prova dei livelli, solo in Esperto: guadagno del segnale di prova e picco digitale sull'uscita della scheda.
// La somma dei guadagni non è un picco e nessuno dei due è un volume misurato in stanza. L'uscita si scrive solo se il motore la conosce davvero.
function levelDiagnostic(k,db,vol,mute,map,peaks,lang){
 const L=({en:['Test signal','volume','total','muted','output','digital peak','no signal'],de:['Testsignal','Lautstärke','gesamt','stumm','Ausgang','digitaler Spitzenwert','kein Signal']})[lang]||['Segnale di prova','volume','in tutto','muto','uscita','picco digitale','nessun segnale'];
 const n=x=>x.toFixed(1).replace('-','−').replace('.',lang==='en'?'.':',');
 const gain=L[0]+' '+n(db)+' dB · '+L[1]+' '+n(vol)+' dB · '+L[2]+' '+(mute?L[3]:n(db+vol)+' dB');
 const i=map?.indexOf(k)??-1, peak=peaks?.[i];
 if(i<0||!Number.isFinite(peak))return gain;
 return gain+' · '+L[4]+' '+(i+1)+', '+L[5]+' '+(peak>0?n(20*Math.log10(peak))+' dBFS':'— ('+L[6]+')');
}
function paintLevelDiagnostic(){
 const msg=$('#cMsg');if(!msg)return;
 let el=$('#levelDiagnostic');
 const live=isEx()&&levelTest&&A.E.running&&A.E.measuring&&A.viaVirt()&&!A.camMode();
 if(!live){if(el)el.hidden=true;return}
 if(!el){
  el=document.createElement('div');el.id='levelDiagnostic';el.className='note xp';
  msg.after(el);
 }
 el.hidden=false;
 const {vol,mute}=A.engineVolume(),k=levelTest.ch;
 el.textContent=levelDiagnostic(k,outDb(k)-provaSu(),vol,mute,A.E.st?.outputMap,A.E.m?.portPeaks,window.RC_LANG);
}
function paintMeters(){
 if(C().step==='vol')paintLevelDiagnostic();
 for(const m of mics){const l=micLevel(m),p=clamp((l.rms+70)/70,0,1);if(m.i===0&&C().step==='vol')paintNoise(l);document.querySelectorAll(`[data-mm="${m.i}"]`).forEach(b=>{b.style.width=(p*100)+'%';b.className=lvCls(l)});document.querySelectorAll(`[data-ml="${m.i}"]`).forEach(e=>{e.textContent=lvTxt(l);e.classList.toggle('bad',lvCls(l)==='r')});
  document.querySelectorAll(`[data-mmv="${m.i}"]`).forEach(b=>{b.style.height=(p*100)+'%';b.className=lvCls(l)});if(levelTest&&m.i===0){const v=$(`[data-vm="${levelTest.ch}"]`);if(v){v.style.height=(p*100)+'%';v.className=lvCls(l)}}
  if(levelTest&&m.i===0&&!autoVol){const r=$(`[data-r="${levelTest.ch}"]`);if(r){r.textContent=lvTxt(l);r.classList.toggle('bad',lvCls(l)==='r')}}
  // durante le misure: livello in parole (troppo forte, buono, troppo basso); da fermo il rumore della stanza
  document.querySelectorAll(`[data-ms="${m.i}"]`).forEach(e=>{let c='',t;
   if(l.rms<-150)t='nessun segnale';else if(busy){if(l.peak>-3){c='r';t='Troppo forte!'}else if(l.rms>-55){c='g';t='Livello buono'}else{c='y';t='Troppo basso'}}
   else if(l.rms>-45){c='y';t='Stanza rumorosa ('+l.rms.toFixed(0)+' dB)'}else t='Silenzio: pronto ('+l.rms.toFixed(0)+' dB)';
   e.className=c;e.textContent=t})}}
function paintVol(){if(C().step!=='vol')return;document.querySelectorAll('[data-c="play"]').forEach(b=>{const on=levelTest&&levelTest.ch===+b.dataset.k;b.classList.toggle('act',!!on);b.textContent=on?'■':'▶'});const m=$('#cMsg');if(m)m.textContent=msg}
function paintMeas(){const m=$('#cMsg');if(m)m.textContent=msg;const p=$('#cProg');if(p)p.style.width=(progress*100)+'%'}
function paintFil(){const t=$('#cfTip');if(t&&msg)t.textContent=msg;const m=$('.verm #cMsg');if(m&&msg)m.textContent=TR(msg)}

/* ---------- eventi ---------- */
document.addEventListener('click',window.RCLavoro.su('c',async e=>{const t=e.target.closest('[data-c]');if(!t||!t.closest('#calView,#strada,#avanti')&&!['bigon','fileann'].includes(t.dataset.c))return;const a=t.dataset.c,c=C(),cd0=CD;if(cd0&&a!=='nulla')cdStop(a==='cdstop');   // qualsiasi pulsante ferma il conto alla rovescia; «Parti subito» misura
 switch(a){
  case'reopen':{if(busy)return;const sl=c.slots[+t.dataset.i],p=sl&&A.D.dsp.presets.find(q=>q.id===sl.id);if(!p)return;
   let d=null;try{const txt=await A.X.loadBlob('cal-'+p.id+'.json');d=txt?JSON.parse(txt):null}catch(e){d=null}
   if(!d||!d.M){A.toast('Questa calibrazione è stata salvata con una versione vecchia: le sue misure non sono state conservate. Le prossime che salvi si potranno riaprire.');return}
   M=d.M;await saveM();const keep={slots:c.slots,slotNames:c.slotNames,mics:c.mics,seen:c.seen,classic:c.classic};for(const k of Object.keys(c))delete c[k];Object.assign(c,keep,d.c||{});c.sourceSlotId=p.id;p.bassCoord=A.bassCoordOf({bassCoord:c.art});A.syncCalChoice();if(M.layout)A.D.dsp.layout=M.layout;mimoKey='';mimoRes=null;R=null;selG=liveCG()[0]?liveCG()[0].id:selG;c.step='fil';ensure();c.savedKey=calKey();A.save();
   A.toast(`Riaperta: ${A.calNm(p.name)}. Cambia quello che vuoi e salvala di nuovo.`);break}
  case'rifai':{if(busy)return;const cur=c.slots.find(s=>s&&s.id===A.D.dsp.cur),p=cur&&A.D.dsp.presets.find(q=>q.id===cur.id);
   if(M&&measured().length&&!savedNow()&&!confirmed(t))return;   // misure non ancora salvate: si chiede prima di lasciarle
   // le scelte della calibrazione in uso (curva, forza, posizione, livelli di prova); se è di una versione vecchia, quelle attuali
   let d=null;if(p)try{const x=await A.X.loadBlob('cal-'+p.id+'.json');d=x?JSON.parse(x):null}catch(e){d=null}
   if(d&&d.c&&d.M){const keep={slots:c.slots,slotNames:c.slotNames,mics:c.mics,seen:c.seen,classic:c.classic,autoPt:c.autoPt,timer:c.timer};for(const k of Object.keys(c))delete c[k];Object.assign(c,keep,d.c);c.sourceSlotId=p.id;p.bassCoord=A.bassCoordOf({bassCoord:c.art});A.syncCalChoice();if(d.M.layout)A.D.dsp.layout=d.M.layout}
   M=null;R=null;mimoKey='';mimoRes=null;await saveM();ensure();c.cur=0;c.hasMic=true;delete c.savedKey;A.save();A.toast('Stesse scelte di prima: metti il microfono al punto 1. La calibrazione salvata resta al suo posto.');goTo('mis');return}
  case'lrsep':c.linkLR=!t.checked;A.save();R=null;break;
  case'nullt':nullTest();return;case'seqopen':c.seqOpen=!c.seqOpen;A.save();return;case'nullx':delete c.nullT;nMsg='';R=null;A.save();break;case'sqcen':if(c.seqSkip)delete c.seqSkip.center;c.seqCen=new Date().toISOString();A.save();break;case'sqcenx':delete c.seqCen;A.save();break;case'sqskip':c.seqSkip=Object.assign({},c.seqSkip,{[t.dataset.k]:true});if(t.dataset.k==='zero')zMsg='';if(t.dataset.k==='null')nMsg='';A.save();break;case'squnskip':if(c.seqSkip)delete c.seqSkip[t.dataset.k];zMsg=t.dataset.k==='zero'?'':zMsg;nMsg=t.dataset.k==='null'?'':nMsg;A.save();break;case'cpopen':c.cpOpen=!c.cpOpen;A.save();return;
  case'subnuovo':M.sb=2;R=null;mimoKey='';mimoRes=null;await saveM();break;
  case'polfix':{const k=+t.dataset.k,f=polSet(),p=M.positions.find(Boolean);let ks=f.includes(k)?f.filter(x=>x!==k):[...f,k];c.polFix=ks.length?{d:p.date||M.date||'',ks}:null;R=null;
   // sinistra e destra al contrario: si gira quella che va contro centro e surround
   if(k<2&&ks.includes(k)){const conta=()=>{R=compute();return(R.front||[]).filter(q=>q.inv).length},a=conta();if(a){c.polFix={d:c.polFix.d,ks:ks.map(x=>x===k?1-k:x)};if(conta()>=a)c.polFix={d:c.polFix.d,ks}}R=null}
   A.save();break}
  case'phskip':{const o=c.phSkip||{};c.phSkip=Object.keys(o).some(k=>o[k])?{}:{B:true,C:true};R=null;A.save();break}
  case'zerox':delete c.zero;zMsg='';R=null;A.save();break;
  case'zopen':c.zeroOpen=!e.target.closest('details').open;A.save();return;
  case'allmeas':mzOpen();return;
  case'nulla':return;
  case'sq':SQ[t.dataset.v]=!SQ[t.dataset.v];break;
  case'vaia':{if(busy){A.toast('Aspetta la fine della misura');return}goTo(stepOf(+t.dataset.p));return}
  case'vai':{if(busy){A.toast('Aspetta la fine della misura');return}c.seen[c.step]=true;if(c.step==='via'&&t.dataset.s==='vol'){c.prima=false;c.seen.cas=c.seen.dis=true}goTo(t.dataset.s);return}
  case'outok':delete A.D.eng.outGuess;A.save();(A.startCorr||A.startEngine)();goTo(c.prima?'via':'imp');return;
  case'fine':A.save();location.hash='sinottico';return;
  case'step':if(busy){A.toast('Aspetta la fine della misura');return}stopLevel();msg='';zMsg='';nMsg='';selPt=null;c.seen[c.step]=true;if(c.step==='geo'&&t.dataset.s!=='geo')c.hasMic=true;c.step=t.dataset.s;A.save();if(!['mic','vol','mis','chk'].includes(c.step))closeMics();break;
  case'finish':if(c.express){expressFinish();return}stopLevel();msg='';c.seen[c.step]=true;c.step='fil';A.save();break;
  case'lay':A.D.dsp.layout=t.dataset.v;A.save();A.applyDSP();R=null;A.tryAuto();if(c.prima&&!c.seen.imp){c.seen.imp=true;c.layAuto=1;goTo('via');return}break;
  case'artPreset':cleanSupport(c,t.dataset.v);A.save();render();document.querySelector('[data-c="artPreset"][data-v="'+t.dataset.v+'"]')?.focus();return
  case'subn':{const s=C().subs;s.n=+t.dataset.v;s.out=(s.out||[]).slice(0,s.n-1);A.save();R=null;break}
  case'calfile':{const i=+t.dataset.i,r=await scegliFile(['txt','cal','frd']);if(!r)return;const p=CAL.parseCal(r.text);if(p.pts.length<10){A.toast('File di calibrazione non riconosciuto');return}
   const m=c.mics[i];Object.assign(m,{pts:p.pts,sens:p.sens,serial:p.serial,file:r.name});delete m.sensUser;if(/90/.test(r.name))m.orient='90';A.save();R=null;A.toast('File caricato'+(p.serial?' (n. '+p.serial+')':''));break}
  case'micadd':c.mics.push({deviceId:'',label:'',orient:'90'});closeMics();A.save();break;
  case'micdel':c.mics.splice(+t.dataset.i,1);closeMics();A.save();break;
  case'miclisten':if(mics.length)closeMics();else{try{await openMics()}catch(err){msg=errMsg(err);A.toast(A.explain(err).t)}}break;
  case'play':return playPreview(+t.dataset.k);
  case'stop':cancel=true;if(busy)stopLevel();else pausePreview();return;
  case'autovol':autoVolume();return;case'vmgo':vmGo();return;case'vmok':vmOk();return;case'vmno':vmNo();return;
  case'cancel':cancel=true;return;
  case'arr':if(M&&measured().length&&M.arr&&arrBase(M.arr)!==t.dataset.v&&!confirmed(t))return;c.arr=t.dataset.v;c.cur=0;A.save();break;
  case'v3':V3.mode=t.dataset.m;if(t.dataset.y!=null){V3.yaw=+t.dataset.y;V3.pitch=+t.dataset.p}break;
  case'pt':{if(busy||dragMoved)return;const i=+t.dataset.i;if(c.step==='dis'){c.step='mis';c.cur=i;selPt=null}else if(M&&M.positions[i]){selPt=selPt===i?null:i}else{c.cur=i;selPt=null}A.save();break}
  case'remeas':if(selPt!=null){c.cur=selPt;measure(selPt);return}break;
  case'tcopy':{const x=timeText(M).join('\n');try{await navigator.clipboard.writeText(x);A.toast('Dati copiati: incollali in un messaggio')}catch(e){A.toast('Non riesco a copiare: usa il pacchetto di aiuto (Impostazioni)')}return}
  case'delpt':if(selPt==null||!M)return;if(!confirmed(t))return;M.positions[selPt]=null;await saveM();R=null;c.cur=selPt;msg=`Punto ${selPt+1} cancellato: misuralo di nuovo.`;selPt=null;break;
  case'wint':c.intensity=t.dataset.v;A.save();R=null;msg='Ricalcolo…';render();return;
  case'softbig':c.softFixBig=!c.softFixBig;A.save();R=null;render();return;
  case'lrsame':c.lrSame=!c.lrSame;A.save();R=null;msg='Ricalcolo…';render();return;
  case'cdstop':return;
  case'meas':{const T=+c.timer||0,p=selPt!=null&&M&&M.positions[selPt]&&wz()?selPt:c.cur;if(T&&!busy&&!cd0&&!(await cdRun(T,p)))return;measure(p);return}
  case'wout':{const d=((A.E&&A.E.devs)||[]).find(x=>x.id===t.dataset.id);A.D.eng.out=t.dataset.id;A.D.eng.outName=d?d.name:'';delete A.D.eng.outGuess;A.save();if(A.renderDevs)A.renderDevs();if(A.E&&A.E.running&&A.startEngine)A.startEngine();else A.tryAuto();break}
  case'wmic':{const m=c.mics[0];closeMics();if(m.deviceId!==t.dataset.id)delete m.sensUser;m.deviceId=t.dataset.id;m.label=t.dataset.l||'';A.save();break}
  case'worient':c.mics[0].orient=t.dataset.v;A.save();break;
  case'wbase':{const s=$('#wzBase');if(s){s.value=t.dataset.v;s.dispatchEvent(new Event('change',{bubbles:true}))}return}
  case'wtime':view.time=!view.time;break;
  case'wroom':view.room=!view.room;if(view.room&&selG==='sub')selG=liveCG()[0].id;break;
  case'rdata':view.room=false;if(isEx()){A.D.tabs={...(A.D.tabs||{}),'calibrazione:imp':2}}window.__calGo('imp');return;
  case'ruse':{snapT();const ids=c.same?['fr']:liveCG().filter(g=>g.id!=='sub').map(g=>g.id);let P=null;
   for(const id of ids){const g=c.groups[id];if(!g)continue;P=roomProp(g);g.base='custom';g.pts=P.pts.map(p=>({...p}))}
   c.roomUsed={date:new Date().toISOString(),conf:P&&P.conf,comp:c.roomComp??100};view.room=false;A.save();R=null;msg='Ricalcolo…';
   A.toast('Curva per la stanza usata come base: puoi trascinare i punti');break}
  case'wref':break;
  case'wgo':location.hash=t.dataset.v;return;
  case'ddopen':{const w=t.closest('.ddw'),o=!w.classList.contains('open');document.querySelectorAll('.ddw.open').forEach(x=>x.classList.remove('open'));w.classList.toggle('open',o);t.setAttribute('aria-expanded',o);return}
  case'ddpick':{c.room=c.room||{};const v=t.dataset.v;if(t.dataset.k==='roomspk')c.room.spk=CAL.SPK[v]?v:null;else c.room.furn=CAL.FURN[v]?v:null;A.save();break}
  case'abset':{const on=t.dataset.v==='1';if(!A.E.running){A.toast('Prima avvia l\'audio');return}if(c.step==='fil'||c.step==='esp'){tryPlay(on);render();return}if(A.D.dsp.on!==on){A.D.dsp.on=on;A.save();await A.applyDSP()}break}
  case'det':c.det={...(c.det||{}),[isEx()?'x':'s']:!detOn()};A.save();break;
  case'posto':c.saveTo=+t.dataset.i;A.save();break;
  case'lob':c.loB=+t.dataset.v||null;if(!c.loB)delete c.loB;A.save();R=null;break;
  case'rlim':c.limit=+t.dataset.v;c.zs=1;A.save();R=null;break;
  case'rbase':setBase(t.dataset.v);return;
  case'exno':c.excl=[];R=null;A.save();break;
  case'rewgo':SQ.rew=true;goTo('mis');return;
  case'hasmic':c.hasMic=t.dataset.v==='1';if(!c.hasMic)c.step='geo';A.save();break;
  case'fast3':c.fast3=t.dataset.v==='1';A.save();break;
  case'wmode':c.mode=t.dataset.v;R=null;c.seen.fir=true;A.save();break;
  case'firtog':A.D.dsp.firOff=!A.D.dsp.firOff;A.save();await A.applyDSP();A.toast(A.D.dsp.firOff?'FIR spento: ascolti solo livelli e ritardi':'FIR acceso');break;
  case'wstart':try{(A.startCorr||A.startEngine)()}catch(e){}break;
  case'classic':c.classic=true;if(c.step==='fir')c.step='fil';A.save();break;
  case'wizard':c.classic=false;A.save();break;
  case'verify':espT=2;verify();render();window.RCSchede.apply();scrollTo(0,0);return;
  case'verk':vK=+t.dataset.k;render();return;
  case'verprova':window.RCWz.go('vol');setTimeout(()=>{const d=$('#testPanel');if(d){d.open=true;d.scrollIntoView({block:'nearest'})}},400);return;
  case'verback':{const q=verPrima();if(!q||!confirmed(t))return;if(q.i!=null)await restoreBackup(q.i);else{A.setPreset(q.id,'verifica',true);render()}return}
  case'bigask':if(A.D.bigOk){c.mbPrev=Math.min(MB0,c.maxBoost);c.bigBoost=true;A.syncCalChoice();A.save();R=null;break}bigAsk();return;
  case'bigon':document.getElementById('modal').hidden=true;A.D.bigOk=1;c.mbPrev=Math.min(MB0,c.maxBoost);c.bigBoost=true;if(bigV)c.maxBoost=bigV;A.syncCalChoice();A.save();R=null;msg=bigV?'Aumento massimo cambiato: salva la calibrazione nel banco.':'Aumento fino a 12 dB sbloccato: scegli il valore in «Aumento max», poi salva nel banco.';bigV=null;break;
  case'mbq':if(!setMb(+t.dataset.v,true))return;A.syncCalChoice();A.save();R=null;break;
  case'bigoff':delete c.bigBoost;c.maxBoost=Math.min(9,c.mbPrev??MB0);delete c.mbPrev;A.syncCalChoice();A.save();R=null;msg='Aumento massimo riportato ai limiti normali: risalva la calibrazione nel banco.';break;
  case'todsp':A.goDsp();break;
  case'bmreset':{c.subOffset=10;c.bassTrim=0;c.maxBoost=MB0;delete c.bigBoost;c.maxCut=12;c.bmx={};if(R&&R.xoRec){const vals=Object.values(R.xoRec);const gen=Math.max(...vals);c.bm.xover=[40,50,60,70,80,90,100,110,120,150].includes(gen)?gen:80;for(const [g,v] of Object.entries(R.xoRec))c.bmx[g]=v===c.bm.xover?null:v}A.save();R=null;msg='Incroci, livelli dei bassi e limiti riportati ai valori calcolati';break}
  case'xoUndo':if(!RCXover.undo(c))return;A.syncCalChoice();A.save();R=null;msg='Incroci ripristinati.';break;
  case'xoCancel':{
   const box=t.closest('[data-xo]');
   RCXover.stop(box);box.querySelector('select').disabled=false;
   box.querySelector('[data-c="xoRun"]').disabled=false;t.hidden=true;
   box.querySelector('output').textContent='';return}
  case'xoRun':{
   if(!R||!M||busy||!c.bm.on||c.art?.mode==='perch')return;
   const measurement=M,result=R,preset=A.curPreset(),stamp=JSON.stringify(c);
   const layout=A.D.dsp.layout;
   if(M.layout!==layout||A.spkOn?.()){A.toast('Il confronto vale per la misura di questo impianto, con la correzione della cassa spenta.');return}
   const valid=()=>!busy&&A.D.dsp.layout===layout&&!A.spkOn?.()&&C()===c&&M===measurement&&R===result&&A.curPreset()===preset&&
    location.hash==='#calibrazione'&&JSON.stringify(c)===stamp;
   RCXover.run(t.closest('[data-xo]'),{c,M,R,p:calBase(),valid,applied:()=>{
    A.syncCalChoice();A.save();R=null;msg='Incroci applicati: salva la calibrazione in un banco.';
    render();
   }},true);return}
  case'xorec':{if(!R||!R.xoRec)return;c.bmx=c.bmx||{};const vals=Object.values(R.xoRec);const gen=Math.max(...vals);c.bm.xover=[40,50,60,70,80,90,100,110,120,150].includes(gen)?gen:80;for(const [g,v] of Object.entries(R.xoRec))c.bmx[g]=v===c.bm.xover?null:v;A.save();R=null;msg='Incroci consigliati applicati: risalva la calibrazione nel banco.';break}
  case'bak':{ba.k=+t.dataset.k;ba.f=null;render();return}
  case'avk':{const k=+t.dataset.k;av.hide=av.hide.includes(k)?av.hide.filter(x=>x!==k):[...av.hide,k];t.classList.toggle('act',!av.hide.includes(k));drawAll();return}
  case'skip':{const pts=ARR[c.arr].pts,n=pts.length;for(let j=1;j<n;j++){const i=(c.cur+j)%n;if(!M||!M.positions[i]){c.cur=i;break}}selPt=null;msg=`Punto saltato: ora il punto ${c.cur+1}.`;A.save();break}
  case'clear':if(!confirmed(t))return;M=null;R=null;await saveM();c.cur=0;msg='Misure cancellate';break;
  case'export':{const r=await A.X.saveText('misure-roomcurve.json',JSON.stringify(M));if(r)A.toast('Misure esportate');return}
  case'rew':{R=R||compute();const k=+Object.keys(R.ch)[0],sel=cgFind(selG).ch.find(x=>R.ch[x])??k,r=R.ch[sel];const txt='* RoomCurve - '+NAMES[sel]+' (media di '+measured().length+' punti)\n'+GRID.map((f,i)=>f.toFixed(2)+' '+r.meas[i].toFixed(2)).join('\n');const x=await A.X.saveText('roomcurve-'+A.LBL[sel]+'.txt',txt);if(x)A.toast('Esportato per REW');return}
  case'expady':{const m=document.getElementById('modal');document.getElementById('mbox').innerHTML=`<h3>Curva per Audyssey (in prova)</h3><ul class="adyl"><li><b>1.</b> Fai prima una copia di sicurezza del tuo file .ady.</li><li><b>2.</b> Scegli il file .ady del MultEQ Editor.</li><li><b>3.</b> RoomCurve salva una copia nuova, <i>nome-RoomCurve.ady</i>, con dentro solo la curva obiettivo.</li><li>Livelli, distanze, crossover e filtri di Audyssey non cambiano.</li><li>In prova: non è ancora stata provata su un Denon o Marantz vero. Se qualcosa non va, ricarica la tua copia.</li></ul><div class="row" style="justify-content:flex-end;margin-bottom:0"><button data-a="news-ok">Annulla</button><button class="big" data-a="ady-go">Ho la copia, scegli il file .ady…</button></div>`;m.hidden=false;return}
  case'expfilt':{R=R||compute();if(!R){A.toast('Fai prima almeno una misura');return}if(!A.X.saveBundle){A.toast('Disponibile solo nel programma installato');return}
   const tn=(CAL.TARGETS[c.groups.fr.base]||{name:'Curva personalizzata'}).name;const x0=xoFor(0);
   const peqAlt=k=>{const r=R.ch[k];return r.src?CAL.autoPEQ(r.src.av||r.src.avg,r.src.opts).filters||[]:(r.peq||[])};
   const xoverOf=k=>{const x=xoFor(k===3?0:k);return typeof x==='number'?x:null};
   A.toast('Preparo i filtri…');try{const d=await window.RCRew.exportFilters(expR(),{mode:c.mode,target:tn,peqAlt,xover:c.bm.on&&typeof x0==='number'?x0:null,xoverOf,taps:+c.expTaps||0});if(d)A.toast('Filtri esportati in '+d)}catch(err){A.toast('Errore: '+err.message)}return}
  case'expsigma':{R=R||compute();if(!R){A.toast('Fai prima almeno una misura');return}if(!A.X.saveBundle){A.toast('Disponibile solo nel programma installato');return}
   const tn=(CAL.TARGETS[c.groups.fr.base]||{name:'Curva personalizzata'}).name;const x0=xoFor(0);
   const peqAlt=k=>{const r=R.ch[k];return r.src?CAL.autoPEQ(r.src.av||r.src.avg,r.src.opts).filters||[]:(r.peq||[])};
   const xoverOf=k=>{const x=xoFor(k===3?0:k);return typeof x==='number'?x:null};
   A.toast('Preparo i filtri…');try{const d=await window.RCRew.exportSigmaStudio(expR(),{mode:c.mode,target:tn,peqAlt,xover:c.bm.on&&typeof x0==='number'?x0:null,xoverOf});if(d)A.toast((window.RC_tr||((s)=>s))('Filtri SigmaStudio esportati in')+' '+d)}catch(err){A.toast('Errore: '+err.message)}return}
  case'rewba':{if(!M||!measured().length){A.toast('Fai prima almeno una misura');return}if(!A.X.saveBundle){A.toast('Disponibile solo nel programma installato');return}
   R=R||compute();const tr=window.RC_tr||(x=>x);let r=null;
   try{r=await window.RCRew.exportBeforeAfter(M,R,{lang:window.RC_LANG||'it',lbl:A.LBL,slot:(A.curPreset()||{}).name||'',title:tr('Scegli dove salvare le misure per REW')})}catch(err){A.toast('Errore: '+err.message);return}
   if(!r)return;A.toast(r.nVer?(r.nIr<r.nVer?'Esportato per REW: prima e dopo calcolato e misurato (il misurato solo in .txt: rifai la Misura di verifica per avere anche i .wav)':'Esportato per REW: prima e dopo calcolato e misurato, più le misure dei punti'):'Esportato per REW: prima e dopo calcolato e le misure dei punti. Per il dopo misurato fai la Misura di verifica (Ascolta › dettagli › Prima e dopo) ed esporta di nuovo.');return}
  case'torew':{if(!M||!measured().length)return;if(!A.X.rewReq){A.toast('Disponibile solo nel programma installato');return}A.toast('Invio le misure a REW…');const r=await window.RCRew.sendToRew(M);A.toast(r.ok?r.n+' misure inviate a REW (con il file del microfono caricato in REW, se c\'è).':(r.msg||'Errore'));return}
  case'fromrewapi':case'fromrewwav':case'fromrewmdat':{if(busy)return;if(!A.X.openWavs){A.toast('Disponibile solo nel programma installato');return}
   const LV=window.RCLavoro;let items=[],info='',timing=false,nSkip=0;try{if(a==='fromrewapi'){items=await window.RCRew.fromRewApi()}
    else if(a==='fromrewmdat'){if(!A.X.openMdat){A.toast('Aggiorna RoomCurve per leggere i file .mdat');return}const m=await window.RCRew.fromMdat();if(!m)return;items=m.items;timing=m.timing;nSkip=m.skipped.length;
     info=`${m.file}: ${m.items.length} misure con risposta all'impulso${m.skipped.length?`, ${m.skipped.length} senza (saltate)`:''}.`}
    else items=await window.RCRew.fromWavFiles()}catch(err){LV.errore(err);return}
   const nBad=items.bad||[];if(!items.length&&nBad.length){LV.errore(new Error('nel file .wav non ci sono risposte all\'impulso'));return}
   if(!items.length)return;
   // servono più punti di quelli della disposizione scelta? passa alla «Sala · più file» (17 punti)
   const need=Math.max(...items.map(it=>window.RCRew.guessPt(it.name)))+1;if(need>ARR[arrBase(c.arr)].pts.length&&need<=ARR.room.pts.length){c.arr='room';A.save()}
   const pts=ARR[arrBase(c.arr)].pts;
   LV.aspetta(true);const r=await window.RCRew.importDialog(items,{points:pts.length,pointName:i=>window.RCPtName(pts[i]),chans:chans(),timing,info});LV.aspetta(false);if(!r||!r.items.length)return;r.opts.saltate=nSkip;r.opts.bad=nBad;
   // sub in più (Sub 2…7): servono nel numero dei sub e un'uscita; se manca la propone libera (da controllare in Impianto)
   const xs=[...new Set(r.items.map(x=>x.ch).filter(k=>k>=8))];if(xs.length){const sb=c.subs=c.subs||{n:1,out:[]};sb.out=sb.out||[];sb.n=Math.max(sb.n||1,Math.max(...xs)-6);
    const lay=A.chList(),used=new Set(sb.out.filter(v=>v!=null));let free=lay.length;for(const k of xs)if(sb.out[k-8]==null){while(used.has(free))free++;sb.out[k-8]=free;used.add(free)}A.save()}
   await importIrs(r.items,r.opts);if(!r.items.some(x=>x.ch!==3&&x.ch<8))selG='sub';SQ.rew=false;c.step='mis';A.save();if(xs.length)msg+=` Sub in più: ${xs.length+(r.items.some(x=>x.ch===3)?1:0)} sub in tutto; controlla al passo Collega su quali uscite sono collegati.`;break}
  case'fileriprova':break;
  case'fileann':await rimettiPrima();break;
  case'filevia':await toglieMisure();A.toast('Misure tolte: puoi misurare di nuovo');break;
  case'import':{const f=await scegliFile(['json'],'misure');if(!f)return;const r=await RCCarica.leggi(f,'misure');if(r.annullato){A.toast('Annullato: non è cambiato niente.');return}
   // vanno bene sia le misure esportate (misure-roomcurve.json) sia un progetto (progetto-roomcurve.json, misure dentro)
   const usa=async()=>{if(await usaFile(r.m,c=>{if(r.m.arr&&ARR[arrBase(r.m.arr)])c.arr=arrBase(r.m.arr);c.cur=0})){const o=letto(0);o.miss.push(...scartiTxt(r.scarti));window.RCLavoro.fatto({...o,btn:annBtn(),ms:A.D.precM?20000:0})}render()};
   if(r.err){RCCarica.rifiuta(r,r.m&&usa);break}await usa();return}
  case'grp':selG=t.dataset.v;break;
  case'ftab':filTab=t.dataset.v;break;
  case'goesp':window.__calGo('esp');return;
  case'undo':{const k=gKey();if(!(undo[k]||[]).length)return;(redo[k]=redo[k]||[]).push(curT());restoreT(undo[k].pop());A.save();R=null;break}
  case'redo':{const k=gKey();if(!(redo[k]||[]).length)return;(undo[k]=undo[k]||[]).push(curT());restoreT(redo[k].pop());A.save();R=null;break}
  case'treset':{snapT();const g=c.groups[gKey()];if(g.base==='custom')g.base='music';g.pts=CAL.targetPts(g.base);c.groups[selG].lo=null;c.groups[selG].hi=null;delete c.groups[selG].zone;A.save();R=null;break}
  case'tfit':{R=R||compute();const ks=cgFind(selG).ch.filter(k=>R.ch[k]);if(!ks.length)return;
   const sm=CAL.smooth(GRID.map((_,i)=>ks.reduce((a,k)=>a+R.ch[k].meas[i],0)/ks.length),3),ref=CAL.bandMean(sm,300,2000);let f3=20;for(let i=GRID.findIndex(f=>f>=200);i>0;i--)if(sm[i]<ref-6){f3=GRID[i];break}
   if(f3<=25){A.toast('Il diffusore arriva già in fondo ai bassi: curva invariata');break}snapT();
   const g=c.groups[gKey()],keep=g.pts.filter(p=>p.f>f3*1.6),k16=CAL.target(null,g.pts,f3*1.6);g.pts=[{f:20,db:Math.round(-12*Math.log2(f3/20)*10)/10},{f:Math.round(f3),db:Math.round((k16-6)*10)/10},{f:Math.round(f3*1.6),db:Math.round(k16*10)/10},...keep];g.base='custom';
   A.save();R=null;A.toast(`Curva adattata: il diffusore scende sotto ${Math.round(f3)} Hz`);break}

  case'tgall':{snapT();const src=c.groups[c.same&&selG!=='sub'?'fr':selG];for(const id of Object.keys(c.groups))if(id!==selG)c.groups[id]={...c.groups[id],base:src.base,pts:src.pts.map(p=>({...p}))};A.save();R=null;break}
  case'rapporto':{const d=await rapportoDati(),ok=await A.X.saveText('roomcurve-rapporto-'+new Date().toISOString().slice(0,10)+'.pdf',RCRapporto.componi(d));if(ok)A.toast('Rapporto PDF salvato');else A.toast('Annullato: non è cambiato niente.');break}
  case'geosave':{const n=+(($('[data-g="slot"]')||{}).value||0);window.RCGeo.save(n);break}
  case'chkg':chkG=+t.dataset.v;render();return;
  case'saveimg':case'copyimg':{const box=document.querySelector('.chkg');if(box){box.classList.add('tutti');drawAll();drawDecay()}setTimeout(()=>{if(box){box.classList.remove('tutti');drawAll();drawDecay()}},0);   // per l'immagine servono disegnati anche i grafici che non si vedono
   const S=CAL.summary(R),cv1=$('#cfAll'),cv2=$('#cfDec'),W=1600,pad=40;
   const cvs=[cv1,cv2].filter(c=>c&&c.width&&c.height),hs=cvs.map(c=>Math.round(c.height*(W-pad*2)/c.width));const H=210+hs.reduce((a,b)=>a+b+30,0);
   const o=document.createElement('canvas');o.width=W;o.height=H;const g=o.getContext('2d');g.fillStyle='#15181d';g.fillRect(0,0,W,H);
   g.fillStyle='#f3f4f6';g.font='600 34px system-ui';g.fillText('RoomCurve · risultato della calibrazione',pad,62);
   g.font='20px system-ui';g.fillStyle='#98a2ae';g.fillText(new Date().toLocaleString({en:'en-GB',de:'de-DE'}[window.RC_LANG]||'it-IT')+' · '+A.D.dsp.layout+' · '+measured().length+' punti · '+(MODES[c.mode]||c.mode).split(' (')[0]+' · curva '+(CAL.TARGETS[c.groups.fr.base]||{name:'a mano'}).name.split(' (')[0],pad,98);
   g.font='600 30px system-ui';g.fillStyle='#3ccf91';const cp=A.curPreset(),mr=A.slotReport(cp)?.measured,mm=savedNow()&&cp.id===c.sourceSlotId&&(cp.slotCurve?.key||'saved')==='saved'&&mr&&!mr.sim?mr:null;g.fillText('Voto della stanza: '+S.scoreBefore+' → '+S.scoreAfter+' su 100 (calcolato)'+(mm?' · '+mm.score+' misurato':''),pad,142);
   let y=170;cvs.forEach((c,i)=>{g.drawImage(c,pad,y,W-pad*2,hs[i]);y+=hs[i]+30});
   // firma in basso a destra: chi vede il grafico su un forum sa da dove viene
   g.font='600 20px system-ui';g.fillStyle='rgba(243,244,246,.55)';g.textAlign='right';g.fillText('RoomCurve · free room correction · github.com/orlandinialle12/RoomCurve',W-pad,H-18);g.textAlign='left';
   if(t.dataset.c==='copyimg'){let ok=false;try{const blob=await new Promise(r=>o.toBlob(r,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);ok=true}catch(e){}
    if(!ok&&A.X.copyImage)ok=await A.X.copyImage(o.toDataURL('image/png')).catch(()=>false);
    A.toast(ok?'Grafico copiato: incollalo su Facebook, Discord o in un forum (Ctrl+V)':'Non riesco a copiare: usa «Salva immagine del risultato»');return}
   const r=await (A.X.saveImage?A.X.saveImage('RoomCurve-risultato.png',o.toDataURL('image/png')):Promise.resolve(false));
   if(r)A.toast('Immagine salvata');else if(!A.X.saveImage)A.toast('Disponibile solo nel programma installato');return}
  case'chi':{const v=+t.dataset.v;if(v===rangeNow()&&!c.groups[selG].lo)return;snapT();c.zs=1;const g=c.same&&selG!=='sub'?Object.keys(c.groups).filter(x=>x!=='sub'):[selG];
   for(const id of g){c.groups[id].lo=null;c.groups[id].hi=null}
   if(rangeAll(c)){for(const id of g)delete c.groups[id].zone;c.limit=v||20000}else for(const id of g)c.groups[id].zone=v||20000;
   A.save();R=null;msg=v?'Correzione solo fino a '+v+' Hz: sopra resta il suono delle casse':'Correzione su tutta la gamma';break}
  case'shape':{snapT();const b=clamp(+($('#shB')||{}).value||0,0,10),tl=clamp(+($('#shT')||{}).value||0,-3,1);c.shape={b,t:tl};const g=c.groups[gKey()];
   g.pts=[[20,b],[50,b],[100,b/2],[200,b/8],[500,0],[1000,0],[2000,tl],[4000,tl*2],[8000,tl*3],[16000,tl*4],[20000,tl*4.32]].map(([f,db])=>({f,db:Math.round(db*10)/10}));g.base='custom';A.save();R=null;msg='Curva creata: bassi +'+b+' dB, alti '+tl+' dB/ottava';break}
  case'fwp':c.firstWeight=+t.dataset.v;A.save();R=null;break;
  case'snap':if(R){snap={g:selG,ch:{}};for(const k of cgFind(selG).ch)if(R.ch[k])snap.ch[k]=R.ch[k].pred.slice();view.snap=true;A.toast('Istantanea salvata: ora cambia la curva e confronta')}break;
  case'toslot':{const old=c.slots[+t.dataset.i],full=old&&A.D.dsp.presets.some(p=>p.id===old.id);if(full&&old.id!==(c.sourceSlotId||A.D.dsp.cur)&&!confirmed(t)){window.RCLavoro.zitto();return}await exportSlot(+t.dataset.i);return}
  case'bkrest':await restoreBackup(+t.dataset.i);return;
  case'vbass':await verifyBass();return;
  case'cvsave':{const nm=($('#cvName')&&$('#cvName').value||'').trim();if(!nm){A.toast('Scrivi un nome per la curva');return}const G=c.groups[gKey()];const L=A.D.myCurves,i=L.findIndex(x=>x.name===nm),o={name:nm,pts:G.pts.map(p=>({f:p.f,db:p.db}))};if(i>=0)L[i]=o;else L.push(o);A.save();A.toast('Curva "'+nm+'" salvata');break}
  case'cvdel':{if(!confirmed(t))return;A.D.myCurves.splice(+t.dataset.i,1);A.save();break}
  case'cvexp':{const G=c.groups[gKey()],nm=($('#cvName')&&$('#cvName').value||'').trim()||'curva';const r=await A.X.saveText('curva-'+nm.replace(/[^\w\- ]+/g,'')+'.txt','* RoomCurve: curva obiettivo "'+nm+'" (frequenza Hz, livello dB)\n'+G.pts.map(p=>p.f+' '+p.db).join('\n'));if(r)A.toast('Curva esportata');return}
  case'cvimp':{const r=await scegliFile(['txt','csv']);if(!r)return;let P=r.text.split(/\r?\n/).map(l=>l.trim().split(/[\s,;]+/).map(Number)).filter(a=>a.length>=2&&a[0]>=10&&a[0]<=24000&&isFinite(a[1])).map(a=>({f:Math.round(a[0]),db:Math.round(a[1]*10)/10}));
   if(P.length<2){A.toast('Nel file non ci sono punti frequenza / dB');return}P.sort((a,b)=>a.f-b.f);if(P.length>24){const st=(P.length-1)/23;P=Array.from({length:24},(_,i)=>P[Math.round(i*st)])}
   const nm=(r.name||'curva').replace(/\.[^.]+$/,'').replace(/^curva-/,'').slice(0,30);A.D.myCurves.push({name:nm,pts:P});snapT();const G=c.groups[gKey()];G.base='custom';G.pts=P.map(p=>({...p}));A.save();R=null;A.toast('Curva "'+nm+'" importata e applicata');break}
  case'vbassx':if(M){delete M.vbass;await saveM();render()}return;
  case'useslot':useSlot(+t.dataset.i);return;
  case'psave':{const r=await A.X.saveText('progetto-roomcurve.json',JSON.stringify({type:'roomcurve-project',v:2,calib:{...c,mics:c.mics.map(m=>({...m,deviceId:''}))},misure:M}));if(r)A.toast('Progetto salvato');return}
  case'pload':{const f=await scegliFile(['json'],'progetto');if(!f)return;const r=await RCCarica.leggi(f,'progetto');if(r.annullato){A.toast('Annullato: non è cambiato niente.');return}
   // microfono, banchi salvati e guida restano quelli di questo PC: prima, aprendo il progetto di un altro, i propri banchi sparivano dall'elenco
   const usa=async()=>{let big=false,mbp=0;const o={calib:r.calib||{}};
    if(await usaFile(r.m||null,c=>{mettiC(RCMisure.calib(copiaC(),o.calib));if(!A.D.dsp.presets.some(p=>p.id===c.sourceSlotId)){delete c.sourceSlotId;delete c.savedKey}
     /* i 12 dB si confermano sempre a mano, anche se il progetto li aveva */big=!!(o.calib&&o.calib.bigBoost);mbp=c.maxBoost;delete c.bigBoost;delete c.mbPrev;if(big)c.maxBoost=Math.min(MB0,mbp)})){
     const l=r.m?letto(0):{x:[],miss:['Nel progetto non ci sono misure: ci sono solo le impostazioni.']};window.RCLavoro.fatto({t:'Fatto: progetto aperto',x:l.x,miss:l.miss.concat(r.m?scartiTxt(r.scarti):[]),then:l.then||'',btn:annBtn(),ms:A.D.precM?20000:0});if(big)setTimeout(()=>bigAsk(mbp),300)}render()};
   if(r.err){RCCarica.rifiuta(r,(r.m||r.parti)&&usa);break}await usa();return}
  default:return}
 render()}));
function confirmed(t){if(t.dataset.ok==='1')return true;t.dataset.ok='1';const o=t.textContent;t.textContent='Sicuro? Tocca di nuovo';t.classList.add('warn');setTimeout(()=>{if(t.isConnected){t.dataset.ok='';t.textContent=o;t.classList.remove('warn')}},3500);return false}
// «Aumento max» scritto a mano: prima si ricalcolava solo uscendo dalla casella o con Invio, e sembrava che il numero non facesse niente (segnalato da Alessandro Orlandini)
let mbT=null;
document.addEventListener('input',e=>{const t=e.target;if(!t.closest('#calView'))return;const c=C(),v=t.dataset.v;
 if(v==='mb'&&t.type==='number'){clearTimeout(mbT);const n=t.value;mbT=setTimeout(()=>{if(n===''||!t.isConnected||t.value!==n||+n===+C().maxBoost)return;t.dispatchEvent(new Event('change',{bubbles:true}));const e2=document.querySelector('#calView input[data-v="mb"]');if(e2&&document.getElementById('modal').hidden)e2.focus()},700);return}
 if(t.hasAttribute('data-xo-limit')){const box=t.closest('[data-xo]');box.querySelector('[data-results]').replaceChildren();box.querySelector('output').textContent='';return}
 if(v==='rcomp'){c.roomComp=+t.value;const o=$('#rcompO');if(o)o.textContent=c.roomComp+'%';A.save();drawFil();return}
 if(v==='level'){c.level=testLevel(t.value);t.value=c.level;$('#cvL').textContent=c.level+' dB';provaCambia();A.save()}
 else if(v==='ch'){const k=+t.dataset.k;
  if(k===3&&c.subAuto==null)c.subAuto=+c.chGain[3]||0;
  c.chGain[k]=+t.value;const o=$(`[data-o="${k}"]`);if(o)o.textContent=(c.chGain[k]>0?'+':'')+c.chGain[k]+' dB';provaCambia();A.save()}
 else if(v==='w'){c.firstWeight=+t.value;$('#cwO').textContent=c.firstWeight;$('#cwN').textContent=c.firstWeight;R=null;A.save()}});
document.addEventListener('change',e=>{const t=e.target;if(t.classList&&t.classList.contains('slotnm')){const i=+t.dataset.i,s=C().slots[i],p=s&&A.D.dsp.presets.find(q=>q.id===s.id),nm=t.value.replace(/\s+/g,' ').trim().slice(0,60);if(p&&nm){p.name=nm;s.name=nm;A.save();A.renderStatus();A.toast('Calibrazione rinominata: '+nm)}else if(!p){const c=C();c.slotNames=c.slotNames||{};c.slotNames[i]=nm;A.save()}return}});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.dec&&t.closest('#calView')){dec[t.dataset.dec]=+t.value;render();return}});
document.addEventListener('change',e=>{const t=e.target;if(!t.closest||!t.closest('#calView')||!window.RCGeo||C().step!=='geo')return;if(window.RCGeo.onInput(t)){A.save();render()}});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-gu]');if(!b||!b.closest('#calView')||!window.RCGeo)return;window.RCGeo.setUnit(b.dataset.gu);render()});
document.addEventListener('change',e=>{const t=e.target;if(!t.closest('#calView'))return;const c=C(),v=t.dataset.v;
 if(v==='subTrim'){
  const k=+t.dataset.k,p=A.curPreset(),out=c.subs.out[k-8];
  if(!subTrim(k))return;
  if(t.value===''||!Number.isFinite(+t.value)){t.value=DSP.subTrimDb(p,k,out);return}
  t.value=clamp(+t.value,-20,0);p.subTrim??={};p.subTrim[k]={out,db:+t.value};
  A.save();if(!levelTest&&!busy)A.applyDSP();return
 }
 if(t.dataset.mic!=null){const m=c.mics[+t.dataset.mic];if(t.dataset.k==='deviceId'&&m.deviceId!==t.value)delete m.sensUser;m[t.dataset.k]=t.value;if(t.dataset.k==='deviceId')m.label=t.options[t.selectedIndex].text;closeMics();A.save();render();return}
 if(t.dataset.support!=null){
  const key=t.dataset.support;
  if(t.disabled||!/^\d+-\d+$/.test(key))return;
  c.art.exclude={...c.art.exclude};
  if(t.checked)delete c.art.exclude[key];else c.art.exclude[key]=true;
  cleanSupport(c);A.save();render();
  document.querySelector('[data-support="'+key+'"]')?.focus();return
 }
 if(t.dataset.side!=null){c.art.sides=c.art.sides||{};c.art.sides[t.dataset.side]=t.value;cleanSupport(c);A.save();render();return}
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
  case'exptaps':c.expTaps=+t.value||0;A.save();return;
  case'vq':{const s0=vqOf(c)[3]!=null,d=goalOf({...c,vq:t.value})-goalOf(c);c.vq=t.value;if(s0||vqOf(c)[3]!=null){FT=null;stopLevel();c.volRead={};msg='';A.save();render();A.toast('Volume delle prove cambiato: premi «Regola il volume»');return}if(d&&Object.keys(c.volRead||{}).length){c.level=testLevel(Math.max(-52,Math.min(-6,c.level+d)));for(const k in c.volRead)if(c.volRead[k]!=null)c.volRead[k]=Math.round((c.volRead[k]+d)*10)/10}A.save();render();A.toast('Volume delle prove cambiato: vale dalla prossima misura');return}
  case'wtimer':c.timer=+t.value;A.save();return;case'segnale':c.segnale=t.value==='sweep'?'sweep':null;A.save();render();return;case'autopt':c.autoPt=+t.value;A.save();return;
  case'express':c.express=t.checked;A.save();return;
  case'mimo':c.art.mimo=t.checked;A.syncBassCoord();mimoKey='';R=null;break;
  case'bm':c.bm.on=t.checked;break;case'xo':c.bm.xover=+t.value;break;
  case'camout':if(A.camPick)A.camPick(t.value);render();return;case'zch':c.zeroCh=+t.value;A.save();return;case'zcm':c.zeroCm=clamp(+t.value||0,0,20);A.save();return;
  case'subo':c.subOffset=clamp(+t.value,0,15);break;case'basst':c.bassTrim=clamp(+t.value,-10,10);break;case'subn':c.subNudge=clamp(+t.value||0,-10,10);R=null;break;case'subf':c.subFlip=t.checked;R=null;break;
  case'art':c.art.on=t.checked;A.syncBassCoord();break;case'artmode':c.art.mode=t.value;A.syncBassCoord();c.artMsg=null;c.artStats=null;break;case'artst':c.art.stereo=t.checked;cleanSupport(c);break;
  case'vbpt':vbPt=+t.value;return;
  case'rooml':case'roomw':case'roomh':{c.room=c.room||{};const x=parseFloat(String(t.value).replace(',','.'));c.room[v.slice(4)]=x>1&&x<40?x:null;A.save();render();return}
  case'roomdist':{c.room=c.room||{};const x=parseFloat(String(t.value).replace(',','.'));c.room.dist=x>0.3&&x<60?x:null;A.save();render();return}
  case'roomspk':c.room=c.room||{};c.room.spk=CAL.SPK[t.value]?t.value:null;A.save();render();return;
  case'roomfurn':c.room=c.room||{};c.room.furn=CAL.FURN[t.value]?t.value:null;A.save();render();return;
  case'subout':{const s=c.subs;s.out=s.out||[];s.out[+t.dataset.j]=t.value===''?null:+t.value;break}case'artset':c.art.set=t.value;cleanSupport(c);break;case'arthp':c.art.hp=+t.value;A.syncBassCoord();break;
  case'intens':c.intensity=t.value;break;case'wlim':c.limit=+t.value;c.zs=1;break;case'mb':if(!setMb(+t.value)){t.value=c.maxBoost;return}break;case'mc':c.maxCut=clamp(+t.value,3,20);break;case'amppct':c.ampPct=clamp(+t.value,0,100);if(c.ampPct===100)delete c.ampPct;break;case'phpct':c.phasePct=clamp(+t.value,0,100);if(c.phasePct===100)delete c.phasePct;break;case'minhz':c.loB=clamp(+t.value,0,200)||null;if(!c.loB)delete c.loB;break;case'res':c.res=+t.value||null;if(!c.res)delete c.res;break;
  case'fmix':c.fMix=clamp(+t.value,80,1000);break;case'pre':c.pre=+t.value;break;
  default:return}
 A.syncCalChoice();A.save();R=null;msg='Ricalcolo…';render()});
window.__calState=()=>{if(!A.D)return{};const c=ensure(),tot=ARR[c.arr].pts.length,n=measured().length;
 return{imp:!!c.seen.imp,mic:!!(c.mics[0]&&c.mics[0].deviceId&&c.seen.mic),vol:Object.values(c.volRead||{}).some(v=>v!=null),chk:!!(c.check&&c.check.ok&&c.check.phase===2&&c.check.lay===A.D.dsp.layout),
  mis:n>0&&(n>=tot||!!c.seen.mis),some:n>0,fil:c.slots.some(s=>s&&A.D.dsp.presets.some(p=>p.id===s.id))}};
window.__calAutoCheck=()=>{const r=autoCheck();A.save();render();return r};
// scheda Incroci (Equalizzazione) e «Vai lì» dell'Aiuto: aprono i dettagli del passo Ascolta sul riquadro giusto
window.__misurati=()=>!!(M&&measured().length);
// quanti punti ha ogni canale: per le tabelle di stato (stato.js)
window.__perCanale=()=>{const n={};for(const p of (M&&M.positions)||[])if(p)for(const k of Object.keys(p.ch||{}))n[k]=(n[k]||0)+1;return{all:[...A.chList(),...extraSubs()].filter((k,i,L)=>L.indexOf(k)===i),n,tot:(ARR[C().arr]||{pts:[]}).pts.length}};
window.__apriScelta=()=>{const c=ensure();(c.det=c.det||{})[isEx()?'x':'s']=0;A.save();window.RCWz.go('fil');render()};
window.__apriDet=t=>{const c=ensure();(c.det=c.det||{})[isEx()?'x':'s']=1;filTab='curve';ACC.filE=ACC.filS=ACC.fil=t;A.save();if(location.hash!=='#calibrazione')location.hash='#calibrazione';window.__calGo('fil');render()};
window.__calGo=st=>{if(busy){A.toast('Aspetta la fine della misura');return}const c=ensure();if(c.step!==st){stopLevel();msg='';selPt=null;c.seen[c.step]=true;c.step=st;A.save()}
 if(location.hash!=='#calibrazione')location.hash='calibrazione';else render()};
window.__calAdy=async()=>{document.getElementById('modal').hidden=true;const r=R||(window.__calR&&window.__calR());if(!r){A.toast('Prima fai la calibrazione');return}const f=await A.X.openText(['ady']);if(!f)return;
   let o;try{o=window.RCRew.adyApply(f.text,r)}catch(err){A.toast(err.message==='none'?'Nel file non ci sono canali che corrispondono ai tuoi':'Non è un file .ady valido');return}
   const ok=await A.X.saveText(f.name.replace(/\.ady$/i,'')+'-RoomCurve.ady',o.text);if(ok)A.toast('Curva scritta per '+o.channels.join(', '));};
window.__calM=()=>M;window.__calRes=()=>R||(M&&measured().length?(R=compute()):null);window.__calSetM=async m=>{M=m;R=null;await saveM();render()};
window.__calR=fresh=>{if(fresh)R=null;if(!R&&M&&A.D){ensure();R=compute()}return R};
// le misure aperte sono quelle da cui viene questa calibrazione? (quelle salvate da questa versione in poi lo dicono; per le altre valgono le date)
window.__calMia=p=>{if(!M||!measured().length||!p||!p.calib)return true;if(p.calib.meas!==undefined)return p.calib.meas===(M.date||'');return C().sourceSlotId===p.id||!(Date.parse(p.calib.date)<Date.parse(M.date||0))};
window.__calData=k=>{if(!M||!measured().length||!A.D)return null;ensure();if(!R)R=compute();return R&&R.ch[k]?{meas:R.ch[k].meas,target:R.ch[k].target}:null};
const prevRouted=window.__routed;window.__routed=v=>{if(v==='calibrazione')render();else{stopLevel();if(!busy)closeMics();clearInterval(meterT)}prevRouted&&prevRouted(v)};
window.addEventListener('resize',()=>{if(!A||!A.D)return;if(location.hash==='#calibrazione'&&C().step==='esp')try{drawBA();drawVer()}catch(e){}if(location.hash==='#calibrazione'&&C().step==='mis')drawMeas();if(location.hash==='#calibrazione'&&C().step==='fil'){drawFil();drawAll();drawBass();if(view.time)drawTime();try{drawBA()}catch(e){}try{drawDecay()}catch(e){}}});
loadM().then(()=>{if(location.hash==='#calibrazione')render();else if(A.D)A.renderStatus()});
window.addEventListener('hashchange',()=>{if(location.hash!=='#calibrazione')document.body.classList.remove('wzon')});
// tendine verso l'alto: un clic fuori le chiude
document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('.ddw')&&!e.target.closest('.rewdd .ddl'))return;document.querySelectorAll('.ddw.open').forEach(x=>x.classList.remove('open'))});

// nome del banco: Invio conferma (niente a capo nel nome)
document.addEventListener('keydown',e=>{const t=e.target;if(e.key==='Enter'&&t.classList&&t.classList.contains('slotnm')&&t.tagName==='TEXTAREA'){e.preventDefault();t.blur()}});

})(globalThis);
