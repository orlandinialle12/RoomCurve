/* RoomCurve - interfaccia del DSP: preset, canali, ritardi, EQ con grafico, gestione bassi, modalità casa */
{
const A=window.__app,DSP=window.CinemaDSP,CAL=window.CinemaCal;
// testo del margine automatico: di quanto è abbassato il volume perché EQ e livelli non facciano saturare l'uscita
function hrText(p){if(p.limiter&&p.limiter.auto===false)return 'Spento: con EQ e livelli che alzano, un segnale al massimo può saturare.';const h=A.HR||0;return h>0?`Volume abbassato di ${String(h).replace('.',',')} dB: è quanto la correzione alza al massimo sulle casse principali (al massimo 6 dB). Sub e toni del profilo non abbassano il resto: i rari picchi li ferma il limitatore.`:'Nessun abbassamento: EQ e livelli non alzano sopra 0 dB.'}
const {$,esc,uid,clamp}=A;
const GRID=CAL.GRID;
const TYPES=[['peaking','Picco'],['lowshelf','Shelf bassi'],['highshelf','Shelf alti'],['highpass','Passa-alto'],['lowpass','Passa-basso'],['notch','Notch']];
const NAMES=['Sinistro (L)','Destro (R)','Centrale (C)','Subwoofer (LFE)','Surround sinistro (Ls)','Surround destro (Rs)','Posteriore sinistro (Lr)','Posteriore destro (Rr)'];
let sel=0,delPreset='';
const P=()=>A.curPreset();
const N=()=>8;const CLs=()=>A.chList();
const commit=()=>{A.save();A.applyDSP()};

/* ---------- grafico in frequenza (condiviso con la calibrazione) ---------- */
function drawGraph(cv,series,o={}){
 const W=cv.clientWidth||600,H=cv.clientHeight||260,dpr=window.devicePixelRatio||1;cv.width=W*dpr;cv.height=H*dpr;
 const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
 const L=44,R=10,T=10,B=24,ymin=o.ymin??-24,ymax=o.ymax??12;
 const x=f=>L+(Math.log10(f)-Math.log10(20))/(Math.log10(20000)-Math.log10(20))*(W-L-R);
 const y=d=>T+(ymax-clamp(d,ymin,ymax))/(ymax-ymin)*(H-T-B);
 const css=getComputedStyle(document.body);
 g.font='12px "IBM Plex Sans",system-ui';g.fillStyle=css.getPropertyValue('--mu');g.strokeStyle='rgba(255,255,255,.08)';g.lineWidth=1;
 for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){g.beginPath();g.moveTo(x(f),T);g.lineTo(x(f),H-B);g.stroke();g.fillText(f>=1000?f/1000+'k':f,x(f)-8,H-6)}
 const step=(ymax-ymin)>40?10:6;for(let d=Math.ceil(ymin/step)*step;d<=ymax;d+=step){g.beginPath();g.moveTo(L,y(d));g.lineTo(W-R,y(d));g.stroke();g.fillText((d>0?'+':'')+d,6,y(d)+4)}
 g.strokeStyle='rgba(255,255,255,.25)';g.beginPath();g.moveTo(L,y(0));g.lineTo(W-R,y(0));g.stroke();
 if(o.range){g.fillStyle='rgba(76,155,232,.07)';g.fillRect(x(o.range[0]),T,x(o.range[1])-x(o.range[0]),H-T-B)}
 for(const s of series){if(!s||!s.data)continue;g.strokeStyle=s.color;g.lineWidth=s.width||2;g.setLineDash(s.dash||[]);g.beginPath();
  s.data.forEach((v,i)=>{const X=x(GRID[i]),Y=y(v);i?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke()}
 g.setLineDash([]);
 if(o.legend){let lx=L+8;g.font='12px "IBM Plex Sans",system-ui';for(const s of series){if(!s||!s.data||!s.name)continue;g.fillStyle=s.color;g.fillRect(lx,T+6,14,3);g.fillStyle=css.getPropertyValue('--ink');g.fillText(s.name,lx+18,T+11);lx+=g.measureText(s.name).width+40}}
}
window.__graph=drawGraph;

/* ---------- vista ---------- */
// sub in più e bassi attivi del preset: li calcola la calibrazione, qui si vedono e si possono ritoccare
const SUBN=['Sub 2','Sub 3','Sub 4','Sub 5','Sub 6'];
function subsPanel(p){const subs=(p.subs&&p.subs.n>1?p.subs.list||[]:[]),sup=p.bassSup||[];if(!subs.length&&!sup.length)return'';
 const row=(lab,o,kind,i)=>`<tr><td><b>${lab}</b>${o.out!=null?` <small>uscita ${o.out+1}</small>`:''}${o.hp?` <small>passa-alto ${o.hp} Hz</small>`:''}</td>
  <td><input type="number" step="0.5" min="-30" max="12" value="${o.gainDb}" data-sx="${kind}" data-i="${i}" data-f="gainDb" aria-label="Livello"></td>
  <td><input type="number" step="0.1" min="0" max="100" value="${o.delayMs}" data-sx="${kind}" data-i="${i}" data-f="delayMs" aria-label="Ritardo"></td>
  <td><input type="checkbox"${o.inv?' checked':''} data-sx="${kind}" data-i="${i}" data-f="inv" aria-label="Polarità invertita"></td></tr>`;
 return`<div class="panel"><h3>Sub in più e bassi attivi</h3><table class="peqt"><thead><tr><th>Uscita</th><th>Livello dB</th><th>Ritardo ms</th><th>Invertita</th></tr></thead><tbody>
  ${subs.map((o,i)=>row(SUBN[i],o,'sub',i)).join('')}${sup.map((o,i)=>row(A.LBL[o.ch]+' (supporto)',o,'sup',i)).join('')}</tbody></table>
  <div class="f3"><div><label class="lbl" for="subOwn">Ritardo proprio del sub 1 (ms)</label><input id="subOwn" type="number" step="0.1" min="0" max="50" value="${+p.subOwn||0}"></div></div>
  <p class="note">Valori calcolati dalla calibrazione (Calibra › Curve e filtri). Tutti partono dall'uscita del sub 1 già corretta. Puoi ritoccarli a mano; se rifai la calibrazione vengono ricalcolati.</p>${sup.length?'<div class="row"><button class="sm" data-d="sup-off">Spegni i bassi attivi</button></div>':''}</div>`}
function render(){
 const D=A.D,p=P(),n=N();if(!D)return;
 const fir=p.useFir;
 $('#dspView').innerHTML=`<div class="panel"><h3>Regolazioni a mano · ${esc(p.name)}</h3>
 <div class="row" style="margin-top:0"><select id="dsPreset" aria-label="Preset" style="flex:1 1 220px">${D.dsp.presets.map(q=>`<option value="${esc(q.id)}"${q.id===p.id?' selected':''}>${esc(q.name)}${q.useFir?' (FIR)':''}</option>`).join('')}</select>
 <input id="dsName" value="${esc(p.name)}" aria-label="Nome del preset" style="flex:1 1 180px">
 <button data-d="p-new">Nuovo</button><button data-d="p-dup">Duplica</button><button data-d="p-del" class="${delPreset===p.id?'warn':''}">${delPreset===p.id?'Conferma':'Elimina'}</button><button data-d="p-exp">Esporta</button>${p.calibOrig?'<button data-d="p-reset" title="Riporta livelli, ritardi, incroci ed EQ ai valori della calibrazione">Ripristina la calibrazione</button>':''}<button data-d="p-imp">Importa</button></div>
 <div class="row"><button hidden class="big ${D.dsp.on?'':'on'}" data-d="toggle">${D.dsp.on?'DSP attivo · premi per ascoltare senza':'DSP spento · premi per riattivare'}</button>
 <label hidden class="lbl" for="dsLayout" style="margin:0 0 0 8px">Impianto</label><select hidden id="dsLayout">${['2.0','2.1','5.1','7.1'].map(l=>`<option value="${l}"${D.dsp.layout===l?' selected':''}>${l}</option>`).join('')}</select>
 ${p.calib?`<span class="badge ok">Correzione della calibrazione: ${({mix:'FIR a fase mista',fir:'FIR a fase minima',peq:'EQ parametrica',lin:'FIR a fase lineare (solo ampiezza)'})[p.calib.mode]||(fir?'FIR':'EQ parametrica')}</span><span class="note">Per cambiare tipo di correzione usa la modalità Esperto in Calibrazione (in Semplice è FIR a fase mista).</span>`:fir?'<span class="badge ok">correzione FIR attiva</span>':''}</div></div>

 <div class="panel" style="margin-top:14px"><h3>Canali</h3>
 <div class="scroll"><table class="dsct"><thead><tr><th>Canale</th><th>Livello dB</th><th title="Con la calibrazione (in grigio): quanti metri la cassa è più vicina di quella più lontana">Distanza m<small class="thsub">− = più vicina</small></th><th>Ritardo ms</th><th>Incrocio</th><th>Fase</th><th>Muto</th><th>Solo</th><th>EQ</th><th></th></tr></thead><tbody>
 ${CLs().map(k=>[p.ch[k],k]).map(([c,k])=>`<tr class="${k===sel?'sel':''}"><td><b>${A.LBL[k]}</b> <span class="note" style="margin:0">${NAMES[k].replace(/ \(.*\)/,'')}</span>${k===3&&p.bm.on?`<small class="lfehint">livello con i +${p.bm.lfeTrim??10} dB LFE</small>`:''}</td>
 <td><input type="number" step="0.5" min="-30" max="12" value="${c.gain}" data-ch="${k}" data-f="gain" aria-label="Livello ${A.LBL[k]}"></td>
 <td><input type="number" step="0.01" min="0" max="20" value="${c.dist??''}" placeholder="${c.dist==null&&+c.delay>0&&k!==3?'−'+(c.delay*0.343).toFixed(2):'—'}" title="${c.dist==null&&+c.delay>0&&k!==3?'Dalla calibrazione: '+(c.delay*0.343).toFixed(2)+' m più vicina della cassa più lontana (ritardo × 343 m/s). Scrivi la distanza vera per calcolare i ritardi da qui.':'Distanza dal punto d\'ascolto'}" data-ch="${k}" data-f="dist" aria-label="Distanza ${A.LBL[k]}"></td>
 <td><input type="number" step="0.1" min="0" max="190" value="${(+c.delay||0).toFixed(2)}" data-ch="${k}" data-f="delay" aria-label="Ritardo ${A.LBL[k]}"></td>
 <td>${k===3?'<span class="note" style="margin:0">—</span>':`<select data-ch="${k}" data-f="xo" aria-label="Incrocio ${A.LBL[k]}"${p.bm.on?'':' disabled title="Per attivarlo andare in gestione dei bassi"'}><option value="g"${c.xo==null?' selected':''}>Frequenza di incrocio ${p.bm.xover} Hz</option>${[40,50,60,70,80,90,100,110,120,150].map(f=>`<option value="${f}"${c.xo===f?' selected':''}>${f} Hz</option>`).join('')}<option value="large"${c.xo==='large'?' selected':''}>Grande, nessun taglio</option></select>`}</td>
 <td><input type="checkbox" ${c.inv?'checked':''} data-ch="${k}" data-f="inv" aria-label="Inverti fase ${A.LBL[k]}"></td>
 <td><input type="checkbox" ${c.mute?'checked':''} data-ch="${k}" data-f="mute" aria-label="Muto ${A.LBL[k]}"></td>
 <td><input type="checkbox" ${c.solo?'checked':''} data-ch="${k}" data-f="solo" aria-label="Solo ${A.LBL[k]}"></td>
 <td><button class="sm ${k===sel?'act':''}" data-d="sel" data-k="${k}">${c.peq.length?c.peq.length+' filtri':'Modifica'}${c.geq&&c.geq.b.length?' + EQ rosa':''}</button></td>
 <td><button class="sm" data-d="noise" data-k="${k}">Prova</button></td></tr>`).join('')}</tbody></table></div>
 <p class="note">Distanza: se la scrivi (m dal punto d'ascolto) i ritardi si calcolano da soli. In grigio, con la calibrazione: la differenza rispetto alla cassa più lontana (−1,42 = 1,42 m più vicina), come in Risultato › Livelli, ritardi e consigli. Il livello del sub include i dB del «Livello LFE».</p></div>

 <div class="panel" style="margin-top:14px"><h3>Equalizzatore · ${esc(NAMES[sel])}</h3>
 <p class="note" style="margin-top:0">Tratteggiata chiara: curva misurata. Verde spessa: dopo la correzione. Blu punteggiata: correzione applicata. Gialla tratteggiata: obiettivo.</p><div class="fig" style="min-height:260px"><canvas id="dsGraph"></canvas></div>
 <div id="dsPeq"></div>
 <div class="row"><button data-d="f-add">Aggiungi filtro</button><button data-d="f-rew" title="File PEQ .txt di REW, Topping o AutoEq (Preamp e filtri PK, LSC, HSC, HP, LP)">Importa filtri PEQ (.txt)…</button><button data-d="f-copy">Copia su tutti i canali principali</button><button data-d="f-clear">Azzera EQ di questo canale</button></div></div>

 <div class="ovg2" style="margin-top:14px">
 <div class="panel"><h3>Gestione dei bassi</h3>
 ${A.chList().includes(3)?`<label class="chk" for="hasSub" style="margin-top:0"><input type="checkbox" id="hasSub"${p.noSub?'':' checked'}>Ho un subwoofer</label>`:''}
 ${p.noSub&&A.chList().includes(3)?'<p class="note good">Senza subwoofer i bassi del canale LFE vanno a tutte le casse (frontali, centrale e surround) e tutte suonano a gamma intera.</p>':''}
 <label class="chk" for="bmOn"${A.chList().includes(3)?'':' style="margin-top:0"'}><input type="checkbox" id="bmOn"${p.bm.on&&!p.noSub?' checked':''}${p.noSub?' disabled':''}>Taglia i bassi dei canali principali e mandali al subwoofer</label>
 <p class="note">Senza spunta, tutte le casse restano a gamma intera e il sub riceve solo il canale LFE.</p>
 <div class="f2c"><div><label class="lbl" for="bmX">Incrocio (Hz)</label><input id="bmX" type="number" min="40" max="200" step="5" value="${p.bm.xover}"></div>
 <div><label class="lbl" for="bmG">Bassi reindirizzati (dB)</label><input id="bmG" type="number" min="-10" max="10" step="0.5" value="${Math.round(((+p.bm.subGain||0)+(p.bm.lfeTrim??10))*10)/10}"></div></div>
 <p class="note">0 = i bassi tolti alle casse suonano dal sub allo stesso livello. Filtri Linkwitz-Riley 24 dB/ott; incrocio diverso per ogni cassa nella tabella Canali (o «Grande» per nessun taglio).</p>
 <div class="f2c"><div><label class="lbl" for="bmT">Livello LFE (dB)</label><input id="bmT" type="number" min="0" max="15" step="0.5" value="${p.bm.lfeTrim??10}"></div>
 <div><label class="lbl" for="bmL">Filtro LFE (Hz)</label><input id="bmL" type="number" min="60" max="200" step="5" value="${p.bm.lfeLpf}"></div></div>
 <p class="note">+10 = standard dei film (il canale LFE è registrato 10 dB più basso). Vale solo per il canale LFE, non per i bassi reindirizzati.</p></div>
${subsPanel(p)}
 <div class="panel"><h3>Ascolto in casa</h3>
 <p class="note" style="margin-top:0">La modalità notte ora è il profilo <b>Notte</b> nella barra in alto.</p>
 <div class="f3"><div><label class="lbl" for="hmD">Dialoghi più chiari (dB sul centrale)</label><input id="hmD" type="number" min="0" max="9" step="0.5" value="${p.dialog||0}"></div>
 <div><label class="lbl" for="hmU">Stereo su ${A.D.dsp.layout}</label><select id="hmU"><option value="off"${p.upmix==='off'?' selected':''}>Spento</option><option value="auto"${p.upmix==='auto'?' selected':''}>Automatico per lo stereo</option><option value="on"${p.upmix==='on'?' selected':''}>Sempre</option></select></div>
 <div><label class="lbl" for="lmC">Limitatore (dBFS)</label><input id="lmC" type="number" min="-12" max="0" step="0.5" value="${p.limiter.ceil}"></div></div>
 <label class="chk" for="lmOn"><input type="checkbox" id="lmOn"${p.limiter.on?' checked':''}>Limitatore sull'uscita (spento di serie)</label>
 <p class="note full">Il limitatore serve solo a fermare i picchi rari che supererebbero lo 0 dB. Di serie è spento perché, se interviene spesso, schiaccia la musica e toglie dinamica. Dalla saturazione protegge già il margine automatico qui sotto (abbassa il volume quanto alzano EQ e livelli). Accendilo solo se senti distorsione sui picchi.</p>
 <label class="chk" for="lmA"><input type="checkbox" id="lmA"${p.limiter.auto!==false?' checked':''}>Margine automatico contro la saturazione</label>
 <p class="note" id="hrNote">${hrText(p)}</p></div></div>`;
 renderPeq();requestAnimationFrame(graph);
}
function renderPeq(){const c=P().ch[sel];
 $('#dsPeq').innerHTML=(c.peq.length?`<table class="peqt"><thead><tr><th>On</th><th>Tipo</th><th>Frequenza Hz</th><th>Guadagno dB</th><th>Q</th><th></th></tr></thead><tbody>${c.peq.map((f,i)=>`<tr>
 <td><input type="checkbox" ${f.on!==false?'checked':''} data-q="${i}" data-f="on" aria-label="Attivo"></td>
 <td><select data-q="${i}" data-f="type" aria-label="Tipo">${TYPES.map(([v,l])=>`<option value="${v}"${v===f.type?' selected':''}>${l}</option>`).join('')}</select></td>
 <td><input type="number" min="10" max="22000" step="1" value="${f.f}" data-q="${i}" data-f="f" aria-label="Frequenza"></td>
 <td><input type="number" min="-24" max="12" step="0.1" value="${f.g}" data-q="${i}" data-f="g" aria-label="Guadagno"${['highpass','lowpass','notch'].includes(f.type)?' disabled':''}></td>
 <td><input type="number" min="0.1" max="20" step="0.05" value="${['highpass','lowpass'].includes(f.type)?(Math.pow(10,f.q/20)).toFixed(3):f.q}" data-q="${i}" data-f="q" aria-label="Q"${['lowshelf','highshelf'].includes(f.type)?' disabled':''}></td>
 <td><button class="sm" data-d="f-del" data-i="${i}" aria-label="Elimina">×</button></td></tr>`).join('')}</tbody></table>`:'<p class="note">Nessun filtro su questo canale.</p>')+(c.geq&&c.geq.b.length?`<p class="note">In più: EQ a terzi d'ottava dal rumore rosa, ${c.geq.b.length} bande da ${c.geq.b[0][0]} a ${c.geq.b[c.geq.b.length-1][0]} Hz (si modifica in RTA › Calibrazione con rumore rosa). <button class="sm" data-d="geq-del">Togli da questo canale</button></p>`:'')}
function graph(){const cv=$('#dsGraph');if(!cv)return;const c=P().ch[sel],fs=(A.AC&&A.AC.sampleRate)||48000;
 const eq=DSP.peqResponse(DSP.allPeq(c),GRID,fs);const m=window.__calData&&window.__calData(sel);
 const series=[];if(m&&m.meas)series.push({name:'Curva misurata (prima)',data:m.meas,color:'rgba(232,236,241,.75)',width:1.6,dash:[5,4]});
 if(m&&m.target)series.push({name:'Obiettivo',data:m.target,color:'#d9a441',width:1.5,dash:[6,4]});
 if(m&&m.meas)series.push({name:'Dopo la correzione',data:m.meas.map((v,i)=>v+eq[i]),color:'#3fcf8e',width:3});
 series.push({name:'Correzione applicata',data:eq,color:'#4c9be8',width:2.2,dash:[2,3]});
 const all=series.flatMap(s=>s.data);const mx=Math.max(12,Math.ceil(Math.max(...all)/6)*6),mn=Math.min(-24,Math.floor(Math.min(...all)/6)*6);
 drawGraph(cv,series,{ymin:Math.max(mn,-48),ymax:Math.min(mx,24),legend:true})}
function setDistances(){const p=P(),L=CLs();const ds=L.map(k=>p.ch[k].dist);if(ds.some(d=>d==null||d===''||isNaN(d)))return;
 const mx=Math.max(...ds.map(Number));L.map(k=>p.ch[k]).forEach(c=>{c.delay=Math.round((mx-c.dist)/343*1e5)/100})}

document.addEventListener('click',async e=>{const t=e.target.closest('[data-d]');if(!t||!t.closest('#dspView'))return;const D=A.D,p=P(),a=t.dataset.d;
 if(a!=='p-del')delPreset='';
 if(a==='toggle'){D.dsp.on=!D.dsp.on;commit();A.ev('info','DSP '+(D.dsp.on?'attivo':'spento (confronto)'))}
 else if(a==='p-reset'){const o=p.calibOrig;if(!o)return;const k=JSON.parse(JSON.stringify(o));p.ch=k.ch;p.bm=k.bm;p.subs=k.subs;p.bassSup=k.bassSup;p.noSub=k.noSub;p.useFir=k.useFir;Object.assign(p,DSP.normPreset(p));commit();render();A.toast('Valori della calibrazione ripristinati')}
 else if(a==='p-new'){const q=DSP.normPreset({name:'Nuovo preset'});D.dsp.presets.push(q);D.dsp.cur=q.id;commit()}
 else if(a==='p-dup'){const q=DSP.normPreset(JSON.parse(JSON.stringify(p)));q.id=uid();q.name=p.name+' (copia)';if(p.useFir){const f=await A.loadFir(p.id);if(f)await A.saveFir(q.id,f)}D.dsp.presets.push(q);D.dsp.cur=q.id;commit()}
 else if(a==='p-del'){if(D.dsp.presets.length<2){A.toast('Serve almeno un preset');return}if(delPreset!==p.id){delPreset=p.id;render();return}D.dsp.presets=D.dsp.presets.filter(q=>q.id!==p.id);D.dsp.cur=D.dsp.presets[0].id;delPreset='';commit()}
 else if(a==='p-exp'){const r=await A.X.saveText((p.name||'preset')+'.roomcurve.json',JSON.stringify(p,null,1));if(r)A.toast('Preset esportato')}
 else if(a==='p-imp'){const r=await A.X.openText(['json','txt']);if(!r)return;
  // un file di filtri PEQ (.txt di REW, Topping, AutoEq) scelto qui: lo legge come filtri invece di dire «non valido»
  if(!/^\s*[{[]/.test(String(r.text).replace(/^\uFEFF/,''))){const P=DSP.parsePEQ(r.text);
   if(!P.filters.length){A.toast('File non riconosciuto: qui vanno i preset di RoomCurve (.json) o i filtri PEQ in .txt (REW: Filters › Save filter settings as text)');return}
   peqImportBox(P,r.name||'',(k,usePre)=>{p.ch[k].peq=P.filters.slice(0,20);if(usePre&&P.preamp!=null)p.ch[k].gain=Math.max(-30,Math.min(12,P.preamp));commit();
    A.toast(`${P.filters.length} filtri importati su ${A.LBL[k]}${P.skipped.length?' · non importati (tipo non supportato): '+P.skipped.map(x=>x.type).join(', '):''}`)});return}
  try{const q=DSP.normPreset(JSON.parse(r.text));q.id=uid();q.useFir=false;D.dsp.presets.push(q);D.dsp.cur=q.id;commit();A.toast('Preset importato')}catch(err){A.toast('File non riconosciuto: qui vanno i preset di RoomCurve (.json) o i filtri PEQ in .txt (REW: Filters › Save filter settings as text)')}}
 else if(a==='fir-off'){p.useFir=false;commit()}
 else if(a==='sel'){sel=+t.dataset.k}
 else if(a==='noise'){const k=+t.dataset.k;document.querySelector(`[data-a="tch"][data-i="${k}"]`)?.click();return}
 else if(a==='f-add'){p.ch[sel].peq.push({on:true,type:'peaking',f:1000,g:0,q:1.4});commit()}
 else if(a==='f-del'){p.ch[sel].peq.splice(+t.dataset.i,1);commit()}
 else if(a==='f-clear'){p.ch[sel].peq=[];commit()}
 else if(a==='geq-del'){p.ch[sel].geq=null;commit()}
 else if(a==='sup-off'){p.bassSup=[];commit()}
 else if(a==='f-copy'){const src=JSON.stringify(p.ch[sel].peq);p.ch.forEach((c,k)=>{if(k!==3&&k!==sel)c.peq=JSON.parse(src)});commit();A.toast('EQ copiata su tutti i canali principali')}
 else if(a==='f-rew'){const r=await A.X.openText(['txt']);if(!r)return;const P=DSP.parsePEQ(r.text);
  if(!P.filters.length){A.toast(P.skipped.length?'Nessun filtro supportato nel file: tipi non supportati '+[...new Set(P.skipped.map(x=>x.type))].join(', '):'Nessun filtro trovato nel file');return}
  peqImportBox(P,r.name||'',(k,usePre)=>{p.ch[k].peq=P.filters.slice(0,20);if(usePre&&P.preamp!=null)p.ch[k].gain=Math.max(-30,Math.min(12,P.preamp));commit();
   A.toast(`${P.filters.length} filtri importati su ${A.LBL[k]}${usePre&&P.preamp!=null?`, livello ${String(P.preamp).replace('.',',')} dB dal Preamp`:''}${P.skipped.length?' · non importati (tipo non supportato): '+P.skipped.map(x=>x.type).join(', '):''}`)})}
 else return;
 render()});
document.addEventListener('change',e=>{const t=e.target;if(!t.closest('#dspView'))return;const D=A.D,p=P(),v=t.value;
 if(t.id==='dsPreset'){A.setPreset(v,'scelta manuale');sel=Math.min(sel,N()-1)}
 else if(t.id==='dsName'){p.name=v.trim()||p.name;commit()}
 else if(t.id==='dsLayout'){D.dsp.layout=v;if(!CLs().includes(sel))sel=0;commit();A.renderTest();A.renderStatus()}
 else if(t.dataset.ch!=null){const c=p.ch[+t.dataset.ch],f=t.dataset.f;
  if(f==='gain')c.gain=clamp(+v||0,-30,12);else if(f==='delay'){c.delay=clamp(+v||0,0,190);delete c.dist}else if(f==='dist'){c.dist=v===''?null:clamp(+v,0,20);setDistances()}else if(f==='xo'){c.xo=v==='g'?null:v==='large'?'large':+v}else c[f]=t.checked;commit()}
 else if(t.dataset.q!=null){const fl=p.ch[sel].peq[+t.dataset.q],f=t.dataset.f;
  if(f==='on')fl.on=t.checked;else if(f==='type'){const wasDb=['highpass','lowpass'].includes(fl.type);fl.type=v;const isDb=['highpass','lowpass'].includes(v);if(isDb&&!wasDb)fl.q=DSP.BW_DB;if(!isDb&&wasDb)fl.q=0.707}
  else if(f==='q')fl.q=['highpass','lowpass'].includes(fl.type)?20*Math.log10(clamp(+v||0.707,0.1,20)):clamp(+v||1,0.1,20);else fl[f]=+v;commit()}
 else if(t.id==='bmOn'){p.bm.on=t.checked;commit()}else if(t.id==='hasSub'){p.noSub=!t.checked;if(p.noSub)p.bm.on=false;commit();render()}else if(t.id==='bmX'){p.bm.xover=clamp(+v||80,40,200);commit()}else if(t.id==='bmG'){p.bm.subGain=clamp(+v,-10,10)-(p.bm.lfeTrim??10);commit()}else if(t.id==='bmT'){const o=p.bm.lfeTrim??10,n=clamp(+v,0,15),d=n-o;p.bm.lfeTrim=n;if(p.ch[3])p.ch[3].gain=Math.round(((+p.ch[3].gain||0)+d)*10)/10;p.bm.subGain=(+p.bm.subGain||0)-d;commit();render()}else if(t.id==='bmL'){p.bm.lfeLpf=clamp(+v||120,60,200);commit()}
 else if(t.id==='hmN'){p.night=t.checked;commit()}else if(t.id==='hmD'){p.dialog=clamp(+v||0,0,9);commit()}else if(t.id==='hmU'){p.upmix=v;commit()}
 else if(t.id==='lmOn'){p.limiter.on=t.checked;commit()}else if(t.id==='lmA'){p.limiter.auto=t.checked;commit();setTimeout(()=>{const n=document.getElementById('hrNote');if(n)n.textContent=hrText(p)},400)}else if(t.id==='lmC'){p.limiter.ceil=clamp(+v,-12,0);commit()}
 else if(t.dataset.sx){const L=t.dataset.sx==='sub'?p.subs.list:p.bassSup,o=L[+t.dataset.i],f=t.dataset.f;if(!o)return;o[f]=f==='inv'?t.checked:f==='gainDb'?clamp(+v||0,-30,12):clamp(+v||0,0,100);commit()}
 else if(t.id==='subOwn'){p.subOwn=clamp(+v||0,0,50);commit()}
 else return;
 render()});
window.__renderDsp=()=>{if(location.hash==='#dsp')render()};
window.__dspGraph=()=>graph();
const prevRouted=window.__routed;window.__routed=v=>{if(v==='dsp')render();prevRouted&&prevRouted(v)};
window.addEventListener('resize',()=>{if(location.hash==='#dsp')graph()});
}

// import PEQ: scelta del canale (si può ripetere canale per canale); misure e calibrazione non si toccano
function peqImportBox(P,name,done){let b=document.getElementById('peqImp');if(!b){b=document.createElement('div');b.id='peqImp';b.className='modal';document.body.appendChild(b)}b.hidden=false;
 const p=A.curPreset(),sel0=CLs()[0];
 b.innerHTML=`<div class="mbox" role="dialog" aria-label="Importa filtri PEQ"><h3>Importa filtri PEQ</h3>
  <p class="note" style="margin:0 0 8px">${A.esc(name)}: ${P.filters.length} filtri${P.filters.some(f=>f.on===false)?` (${P.filters.filter(f=>f.on===false).length} spenti, importati spenti)`:''}${P.preamp!=null?` · Preamp ${String(P.preamp).replace('.',',')} dB`:''}</p>
  ${P.skipped.length?`<p class="note bad">Non importati, tipo non supportato: ${P.skipped.map(x=>A.esc(x.line)).join('<br>')}</p>`:''}
  <label class="lbl">Su quale canale?</label><select id="peqCh">${CLs().map(k=>`<option value="${k}"${k===sel?" selected":""}>${A.LBL[k]} · ${A.esc(NAMES[k])}</option>`).join('')}</select>
  ${P.preamp!=null?'<label class="chk"><input type="checkbox" id="peqPre" checked> Usa il Preamp come livello del canale</label>':''}
  <p class="note">I filtri di quel canale vengono sostituiti da questi; le misure e la calibrazione restano. Per gli altri canali importa il loro file, uno alla volta.</p>
  <div class="row"><button class="pri" id="peqOk">Importa</button><button id="peqNo">Annulla</button></div></div>`;
 b.querySelector('#peqNo').onclick=()=>{b.hidden=true};
 b.querySelector('#peqOk').onclick=()=>{const k=+b.querySelector('#peqCh').value,pre=b.querySelector('#peqPre');b.hidden=true;done(k,!!(pre&&pre.checked))}}
