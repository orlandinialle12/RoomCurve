/* RoomCurve - pagina «Correzione della cassa»: misura ogni cassa da vicino (o carica le misure di REW), trova il primo rimbalzo, mostra il
   risultato calcolato e salva il filtro. La misura (sweep e microfono) è in calui.js, RCNear. Il calcolo è in speakerfir.js; accensione, volume e avviso di rimisurare la stanza sono in app.js. */
{
const A=window.__app,SF=window.RCSpeakerFir,CAL=window.CinemaCal,GRID=SF.GRID,$=s=>document.querySelector(s),esc=A.esc,T=s=>(window.RC_tr||(x=>x))(s);
const NAMES=['Sinistra','Destra','Centrale','Sub','Surround sin.','Surround des.','Posteriore sin.','Posteriore des.'];
const S={items:[],sel:{},cut:{},res:{},dist:1,hs:1,ht:null,hm:1,ceil:null,off:{},boost:SF.C.MAX_BOOST,mic:null,tab:null,show:{meas:true,corr:true,pred:true,ver:true},now:null,skip:{},ver:{},busy:false,msg:'',bad:false,prog:0,loaded:false};
const NEAR=()=>window.RCNear;
const chans=()=>A.chList().filter(k=>k!==3),dec=(v,n)=>v.toFixed(n).replace('.',window.RC_LANG==='en'?'.':',');   // il sub resta fuori: da vicino e sotto i 500 Hz questa misura non dice niente di lui
const own=k=>{const it=S.items[S.sel[k]];return it&&it.own!=null?it:null};
// le misure fatte qui ricordano le distanze di quella cassa: cambiarle per la cassa dopo non sposta quelle già fatte
// il soffitto è uno per tutta la stanza: cambiarlo vale per tutte le casse. Finché non si scrive qui vale quello della stanza in Calibrazione, o della pianta
const ceil=()=>S.ceil??(+((A.D.calib||{}).room||{}).h||+((A.D.geo||{}).room||{}).H||SF.C.CEIL);
const geo=k=>{const q=k!=null&&own(k)||S;try{const b=SF.firstBounce({dist:q.dist,hs:q.hs,ht:q.ht,hm:q.hm,ceil:ceil()});return{t:b.t*1000,from:b.from}}catch(e){return{err:e.message}}};
const cutOf=k=>S.cut[k]??(geo(k).t?Math.round(geo(k).t*100)/100:0),exact=k=>S.cut[k]!=null?S.cut[k]:geo(k).t||0;
const used=()=>chans().filter(k=>S.items[S.sel[k]]);
const nameCh=n=>{const s=n.toLowerCase();if(/sinistr|\bsx\b/.test(s)&&!/surr|post/.test(s))return 0;if(/destr|\bdx\b/.test(s)&&!/surr|post/.test(s))return 1;return window.RCRew.guessCh(n)};

function calc(k){const it=S.items[S.sel[k]];if(!it){delete S.res[k];return}try{S.res[k]=SF.design(it.ir,it.fs,{delay:exact(k)/1000,maxBoost:S.boost,cal:S.mic&&S.mic.pts})}catch(e){S.res[k]={err:e.message}}}
const calcAll=()=>chans().forEach(calc);
// casse che hanno già il filtro salvato: salvandone un'altra restano. off = quelle a cui toglierlo, saltate adesso o messe su «Non corretta»
// (non si salva sul disco: una cassa saltata un altro giorno non deve perdere il filtro avuto dopo)
const saved=k=>!!(A.SPK.r||{})[k]&&!S.items[S.sel[k]],kept=k=>saved(k)&&!S.off[k],losing=()=>chans().some(k=>saved(k)&&S.off[k]);
const good=()=>{const u=used();return!S.busy&&u.every(k=>S.res[k]&&!S.res[k].err)&&(u.length>0||losing()&&chans().some(kept))};
// senza misure caricate si mostrano le curve del filtro salvato
const shown=()=>used().length?S.res:A.SPK.r||{},tabs=()=>chans().filter(k=>shown()[k]);

function addItems(list){if(!list||!list.length)return;const ch=chans();
 for(const it of list){S.items.push(it);const i=S.items.length-1,g=nameCh(it.name);let k=ch.includes(g)&&!S.items[S.sel[g]]?g:null;if(k==null&&(g==null||g<0))k=ch.find(c=>!S.items[S.sel[c]])??null;if(k!=null){S.sel[k]=i;delete S.skip[k];delete S.off[k]}}
 if(S.tab==null||!used().includes(S.tab))S.tab=used()[0]??null;calcAll();render()}

/* ---------- misura guidata, una cassa alla volta ---------- */
const todo=()=>chans().filter(k=>!S.items[S.sel[k]]&&!S.skip[k]);
const cur=()=>{const c=chans();if(S.now==null||!c.includes(S.now))S.now=todo()[0]??c[0]??null;return S.now};
const nextAfter=k=>{const c=chans(),t=todo();return c.slice(c.indexOf(k)+1).find(x=>t.includes(x))??t[0]??null};
// le misure restano sul disco (solo i primi 170 ms di ogni cassa): si possono finire un altro giorno
async function keep(){const L=chans().filter(own).map(k=>{const it=own(k);return{k,fs:it.fs,ir:CAL.irEnc(it.ir),snr:it.snr,date:it.date,dist:it.dist,hs:it.hs,ht:it.ht??null,hm:it.hm,cut:S.cut[k]??null}});
 try{await A.X.saveBlob('cassa-misure.json',JSON.stringify({v:1,skip:S.skip,ceil:S.ceil,items:L}))}catch(e){A.ev('err','correzione della cassa: '+e.message)}}
async function loadKept(){if(S.loaded)return;S.loaded=true;try{const o=JSON.parse(await A.X.loadBlob('cassa-misure.json')||'null');if(!o||!Array.isArray(o.items))return;S.skip=o.skip||{};if(typeof o.ceil==='number')S.ceil=o.ceil;
  for(const x of o.items){if(S.items[S.sel[x.k]])continue;const ir=CAL.irDec(x.ir);if(!(x.fs>0)||!ir.length)continue;S.items.push({name:NAMES[x.k]+' · misurata qui',own:x.k,ir,fs:x.fs,snr:x.snr,date:x.date,dist:x.dist,hs:x.hs,ht:x.ht??null,hm:x.hm});S.sel[x.k]=S.items.length-1;if(x.cut!=null)S.cut[x.k]=x.cut}
  if(o.items.length){autoMic();S.tab=used()[0]??null;calcAll();render()}}catch(e){}}
// file del microfono: si usa da solo quello già caricato in Calibrazione
function autoMic(){if(S.mic)return;const m=((A.D.calib||{}).mics||[])[0];if(m&&m.pts&&m.pts.length)S.mic={name:m.file||m.calName||m.label||'Calibrazione',pts:m.pts}}
function paintProg(){for(const p of document.querySelectorAll('#spkProg,#spkProg2'))p.style.width=Math.round(S.prog*100)+'%';const m=$('#spkMsg');if(m){m.textContent=S.msg;m.className='note'+(S.bad?' bad':'')}}
async function measureNear(check){const k=check?S.tab:cur();if(k==null||S.busy||!NEAR())return;if(!check&&geo().err){A.toast(geo().err);return}
 S.busy=true;S.bad=false;S.fail=null;S.prog=0;S.msg='Preparo il microfono…';render();let r=null;
 try{r=await NEAR().measure(k,{filter:!!check,say:(w,p)=>{S.prog=w==='vol'?p*0.2:0.2+p*0.8;S.msg=(w==='vol'?'Cerco il volume giusto':check?'Controllo con il filtro acceso':'Misuro')+': '+NAMES[k]+'…';paintProg()}})}
 catch(e){const x=A.explain(e);S.busy=false;S.bad=true;S.prog=0;S.fail=k;S.failChk=!!check;S.msg=x.t+(x.f?' '+x.f:'');A.ev('err','correzione della cassa: '+e.message);render();return}
 S.busy=false;S.prog=0;
 if(!r){S.msg='Misura annullata: le altre casse restano come sono.';render();return}
 if(r.fail){S.bad=true;S.fail=k;S.failChk=!!check;S.msg=r.fail==='motore'?'L\'audio di RoomCurve è fermo e la misura non è partita: avvialo dalla pagina Collega, poi riprova.':r.fail==='occupato'?'È già in corso un\'altra misura: aspetta che finisca, poi riprova.':r.fail==='gap'?'Il computer ha perso un pezzo di audio durante la misura: chiudi i programmi che lo tengono occupato e riprova. Questa misura non è stata salvata.':r.fail==='clip'?'Il microfono satura: abbassa il volume di ingresso del microfono o l\'amplificatore, poi riprova.':'Il microfono non sente '+NAMES[k]+': controlla che la cassa suoni, che il microfono scelto sia quello giusto e che sia davanti alla cassa, poi riprova.';render();return}
 if(check){try{S.ver[k]=SF.design(r.ir,r.fs,{delay:exact(k)/1000,maxBoost:S.boost,cal:S.mic&&S.mic.pts}).meas;S.msg='✓ Controllo fatto: la linea più scura (bianca sul nero) è la cassa misurata adesso con il filtro acceso.'}catch(e){S.bad=true;S.msg=e.message}render();return}
 autoMic();const it={name:NAMES[k]+' · misurata qui',own:k,ir:r.ir,fs:r.fs,snr:r.snr,date:new Date().toISOString(),dist:S.dist,hs:S.hs,ht:S.ht,hm:S.hm},j=S.items.findIndex(x=>x.own===k);
 if(j>=0){S.items[j]=it;S.sel[k]=j}else{S.items.push(it);S.sel[k]=S.items.length-1}
 delete S.cut[k];delete S.ver[k];delete S.skip[k];delete S.off[k];S.tab=k;calcAll();await keep();const nx=nextAfter(k),weak=r.snr<25;S.bad=weak;if(nx!=null)S.now=nx;
 S.msg=(weak?`${NAMES[k]} misurata, ma il segnale è debole (${r.snr} dB): meglio rifarla con meno rumore.`:`✓ ${NAMES[k]} misurata (segnale ${r.snr} dB).`)+(nx!=null?` Ora sposta il microfono davanti a: ${NAMES[nx]}.`:' Hai finito: guarda il risultato e premi «Applica».');
 A.ev('info','Correzione della cassa: '+S.msg);render()}
function skipNow(){const k=cur();if(k==null)return;S.fail=null;S.skip[k]=S.off[k]=true;const nx=nextAfter(k);S.msg=`${NAMES[k]} saltata: resta senza questo filtro.`;S.bad=false;if(nx!=null)S.now=nx;keep();render()}
function stepHtml(){const c=chans(),k=cur(),m=((A.D.calib||{}).mics||[])[0]||{},t=todo();if(k==null)return'';
 const chip=x=>{const d=!!S.items[S.sel[x]],sk=S.skip[x]&&!d&&!kept(x);return`<button data-s="goto" data-k="${x}" class="sm${x===k?' act':''}${d?' done':''}${sk?' skip':''}"${S.busy?' disabled':''}>${NAMES[x]}${d?' ✓':sk?' · saltata':kept(x)?' · filtro già salvato':''}</button>`};
 const has=!!S.items[S.sel[k]],d=own(k);
 return`<div class="ptchips spkch" role="group" aria-label="Casse da misurare">${c.map(chip).join('')}</div>
 <div class="spknow"><b>${t.length?`Cassa ${c.indexOf(k)+1} di ${c.length}: ${NAMES[k]}`:`✓ Casse finite. Scelta: ${NAMES[k]}`}</b>
  <p>Metti il microfono davanti a questa cassa, a <b>${dec(S.dist,2)} m</b>, su un'asta e lontano da muri e mobili, ${m.orient==='0'?'puntato verso la cassa (file del microfono a 0°).':'con la punta verso il soffitto (file del microfono a 90°).'}</p>
  ${k>=4?'<p class="note">Se è molto in alto o non riesci a metterti davanti a circa 1 metro, saltala: suona come prima.</p>':''}
  ${has&&!S.busy?`<p class="note">Già misurata${d?` · segnale ${d.snr} dB`:' (importata)'}: se la rifai, la misura nuova prende il posto di quella vecchia.</p>`:''}
  ${kept(k)&&!S.busy?'<p class="note">Questa cassa ha già un filtro salvato: resta com\'è. Per toglierlo, saltala e salva.</p>':''}</div>
 <div class="row">${S.busy?'<button class="warn big" data-s="ncancel">Annulla la misura</button>':`<button class="big" data-s="nmeas">${has?'Rimisura':'Misura'} questa cassa</button>${has?'':`<button data-s="nskip"${S.skip[k]?' disabled':''}>Salta questa cassa</button>`}${chans().some(own)?'<button class="sm" data-s="nclear">Cancella le misure fatte qui</button>':''}`}</div>
 <div class="prog"><i id="spkProg" style="width:${Math.round(S.prog*100)}%"></i></div><p class="note${S.bad?' bad':''}" id="spkMsg" aria-live="polite">${esc(S.msg||'Sentirai un suono breve per scegliere il volume, poi uno lungo per la misura. Fai silenzio in stanza.')}</p>`}
async function fillMics(){const e=$('#spkMicSel');if(!e||!NEAR())return;const m=NEAR().mic(),L=await NEAR().devices();if(!$('#spkMicSel'))return;
 e.innerHTML=`<option value="">— scegli —</option>${m.deviceId&&!L.some(d=>d.deviceId===m.deviceId)?`<option value="${esc(m.deviceId)}" selected data-no-i18n>${esc(m.label||T('Microfono'))}</option>`:''}${L.map(d=>`<option value="${esc(d.deviceId)}"${d.deviceId===m.deviceId?' selected':''} data-no-i18n>${esc(d.label||T('Microfono'))}</option>`).join('')}`}

/* ---------- pagina ---------- */
// quanto la cassa si allontana dal piatto nella zona corretta (scarto medio in dB): prima, dopo (calcolato) e, se controllata, misurato con il filtro
const scarto=(a,r)=>{const L=[];GRID.forEach((f,i)=>{if(f>=r.range[0]&&f<=r.range[1])L.push(a[i])});const m=L.reduce((x,y)=>x+y,0)/L.length;return Math.sqrt(L.reduce((x,y)=>x+(y-m)*(y-m),0)/L.length)};
const conti=k=>{const r=shown()[k];if(!r||r.err||!r.meas||!r.pred)return null;const p=scarto(r.meas,r),d=scarto(r.pred,r),v=S.ver[k]?scarto(S.ver[k],r):null;return{p,d,v,poco:!(d<p*.85&&p-d>=.3),peggio:v!=null&&v>p+.1}};
// c'è qualcosa di misurato qui che non è ancora il filtro in uso
const nuovo=()=>used().some(k=>{const r=S.res[k],q=(A.SPK.r||{})[k];return r&&!r.err&&!(q&&q.fir&&r.fir&&q.fir.length===r.fir.length&&r.fir.every((v,i)=>Math.abs(v-q.fir[i])<1e-6))})||losing();
// la misura della stanza (in memoria o nella calibrazione in uso) è stata fatta con il filtro di adesso?
const compresa=()=>{const key=SF.keyOf({on:A.spkSet(),id:A.D.spk&&A.D.spk.id});if(!key)return false;const M=window.__calM&&window.__calM(),p=A.curPreset();return!!(M&&(M.positions||[]).some(Boolean)&&SF.measKey(M)===key||p&&p.calib&&p.calib.date&&(p.spk||'')===key)};
// un solo stato alla volta: è la prima cosa che si legge nella pagina, e la usa anche il pulsante grande in basso
function stato(){if(S.busy)return'misura';if(S.bad&&S.fail!=null)return'fallita';if(nuovo()&&(good()||used().length))return good()?'pronta':'errore';const s=A.D.spk;if(!s||!s.id)return'niente';if(!A.spkSet())return'spenta';return compresa()?'compresa':'applicata'}
// coppie con una cassa corretta e l'altra no
const meta=()=>[[0,1],[4,5],[6,7]].filter(([a,c])=>{const f=k=>!!S.items[S.sel[k]]&&!(S.res[k]&&S.res[k].err)||kept(k);return chans().includes(a)&&chans().includes(c)&&f(a)!==f(c)});
function tabHtml(){const L=chans().map(k=>[k,conti(k)]).filter(x=>x[1]);if(!L.length)return'';const v=L.some(x=>x[1].v!=null),n=x=>dec(x,1)+' dB';
 return`<table class="wztab spktab"><thead><tr><th>Cassa</th><th>Prima</th><th>Dopo (calcolato)</th>${v?'<th>Dopo (misurato)</th>':''}</tr></thead><tbody>${L.map(([k,c])=>`<tr><td><b>${NAMES[k]}</b></td><td class="tc">${n(c.p)}</td><td class="tc"><b class="${c.poco?'':'ok'}">${n(c.d)}</b></td>${v?`<td class="tc">${c.v==null?'—':`<b class="${c.peggio?'bad':'ok'}">${n(c.v)}</b>`}</td>`:''}</tr>`).join('')}</tbody></table>
 <p class="note keep">Quanto il suono della cassa si allontana dal piatto: più il numero è basso, meglio è.</p>${L.some(x=>x[1].peggio)?`<p class="bad">${T('Misurata con il filtro va peggio di prima')}: <b data-no-i18n>${L.filter(x=>x[1].peggio).map(x=>esc(T(NAMES[x[0]]))).join(', ')}</b>. Rimetti il microfono nello stesso punto e ricontrolla; se resta così, premi «Spegni».</p>`:''}${L.some(x=>x[1].poco)?`<p class="note keep">${T('Già a posto, il filtro cambia poco')}: <b data-no-i18n>${L.filter(x=>x[1].poco).map(x=>esc(T(NAMES[x[0]]))).join(', ')}</b>. Puoi anche non applicarla.</p>`:''}`}
function stateHtml(){const D=A.D,s=D.spk,r=A.SPK.r,st=stato(),nomi=L=>`<b data-no-i18n>${L.map(k=>esc(T(NAMES[k]))).join(', ')||'—'}</b>`,sk=r?Object.keys(r).map(Number):[],u=used().filter(k=>S.res[k]&&!S.res[k].err),t=todo(),b=(at,x,c)=>`<button ${at} class="${c||''}">${x}</button>`;
 const mis=k=>b('data-s="nmeas"',`${T('Misura la cassa')} <span data-no-i18n>${esc(T(NAMES[k]))}</span>`,'big'),box=(cls,h,p,btn,sotto)=>`<div class="spkbox ${cls}" data-st="${st}" role="status"><b class="spkt">${h}</b><p>${p}</p>${sotto||''}${btn?`<div class="row">${btn}</div>`:''}</div>`,giu=A.spkOn()?`<p class="note">Il volume di tutte le casse scende di ${dec(A.spkHR(),1)} dB: è lo spazio che serve al filtro per non saturare. Il filtro resta attivo anche con «Audio senza correzione»: per sentire la differenza usa «Spegni».</p>`:'',exp=r?b('data-s="exp"','Salva i filtri come WAV','sm'):'',acc=s&&s.id&&nuovo()?` <span>${A.spkSet()?'Intanto resta in uso quella di prima.':''}</span>`:'';
 if(st==='misura')return box('run','● Sto misurando',`<span>Cassa</span>: ${nomi([cur()])}. <span>Resta in silenzio e non muovere il microfono.</span>`,b('data-s="ncancel"','Annulla la misura','warn'),`<div class="prog"><i id="spkProg2" style="width:${Math.round(S.prog*100)}%"></i></div>`);
 if(st==='fallita')return box('no','✕ Misura non riuscita',`<span>Cassa</span>: ${nomi([S.fail])}. <span>${esc(S.msg)}</span>`,b(`data-s="retry"`,'Riprova','big'));
 if(st==='errore')return box('no','✕ Con queste misure il filtro non si può calcolare',`<span>Casse</span>: ${nomi(used().filter(k=>!S.res[k]||S.res[k].err))}. <span>Guarda il motivo nel riquadro 3, poi rimisura la cassa.</span>`);
 if(st==='pronta')return box('wait',!u.length?'Modifica non ancora applicata':t.length?'Misura fatta, ne manca ancora':'✓ Misure finite, ma non ancora applicate',`${u.length?`<span>Misurate</span>: ${nomi(u)}. `:''}${t.length?`<span>Da misurare o saltare</span>: ${nomi(t)}. `:''}<span>Finché non premi «Applica» il suono non cambia e la misura della stanza non ne tiene conto.</span>${acc}${t.length?` <span>Ora sposta il microfono davanti alla prossima cassa.</span>`:''}${meta().length?` <b class="bad">Sinistra e destra vanno fatte tutte e due: con una sola il centro si sposta.</b>`:''}`,(t.length?mis(cur()):'')+b('data-s="save"'+(good()?'':' disabled'),'Applica',t.length?'':'big')+(chans().some(own)?b('data-s="nclear"','Non applicare: cancella le misure'):''))+tabHtml();
 if(st==='niente')return box('','Non fatta','<span>È facoltativa: senza, RoomCurve suona come sempre.</span> <span>Per farla metti il microfono a circa 1 metro dalla cassa, controlla le distanze qui sotto e premi il pulsante.</span>',cur()!=null?mis(cur()):'');
 if(st==='spenta')return box('','○ Salvata, ma spenta',`<span>Casse</span>: ${nomi(sk)}. <span>Non agisce e non entra nella misura della stanza.</span>`,b('data-a="spk-on"','Accendi','big')+exp)+tabHtml();
 if(st==='applicata')return box('wait','✓ Applicata. Manca l\'ultimo passo: misura la stanza',`<span>Casse</span>: ${nomi(sk)}. <span>La misura della stanza che stai usando è di prima e non la comprende: rifalla adesso.</span>`,b('data-a="spk-meas"','Misura la stanza','big')+b('data-a="spk-off"','Spegni')+exp)+tabHtml()+giu;
 return box('on','✓ Applicata e compresa nella misura della stanza',`<span>Casse</span>: ${nomi(sk)}. <span>La correzione della stanza è stata calcolata con questo filtro acceso: è tutto a posto.</span>`,b('data-a="spk-off"','Spegni')+exp)+tabHtml()+giu}
const num=(id,l,v,a,b,st,u)=>`<label class="lbl spkn">${l}<span><input type="number" id="${id}" value="${v}" min="${a}" max="${b}" step="${st}"> ${u}</span></label>`;
function geoHtml(){const g=geo();return g.err?`<span class="bad">${esc(g.err)}</span>`:`${g.from==='soffitto'?'Il primo rimbalzo, quello del soffitto, arriva':'Il primo rimbalzo, quello del pavimento, arriva'} <b>${dec(g.t,2)} ms</b> dopo il suono diretto. La misura vale da <b>${Math.round(SF.C.VALID/g.t*1000)} Hz</b> in su: sotto, il filtro non tocca niente.`}
function resHtml(){const L=tabs();if(!L.length)return'<p class="note">Qui compaiono le curve dopo aver caricato almeno una misura.</p>';
 if(!L.includes(S.tab))S.tab=L[0];const k=S.tab,r=shown()[k],live=used().length>0,b=(id,t)=>`<label class="chk spkleg"><input type="checkbox" data-show="${id}"${S.show[id]?' checked':''}><i class="l-${id}"></i>${t}</label>`;
 return`<div class="chips">${L.map(i=>`<button data-s="tab" data-k="${i}" class="${i===k?'cur':''}">${NAMES[i]}</button>`).join('')}</div>
 ${r.err?`<p class="bad spkerr">${esc(r.err)}</p>`:`<div class="row spklegs">${b('meas','Cassa misurata')}${b('corr','Filtro calcolato')}${b('pred','Risultato calcolato')}${S.ver[k]?b('ver','Misurato con il filtro'):''}</div><canvas id="spkGraph" class="spkcv"></canvas>${GR.dice('Il suono di questa cassa da vicino. Grigio: com\'è adesso. Azzurro: come diventa. Più l\'azzurro è piatto, meglio è. Le zone grigie ai lati non si toccano.')}
 <p class="note" id="spkTip">Zona grigia: non corretta. Passa sul grafico per leggere i valori.</p>
 <p class="note">Zona corretta: <b>${Math.round(r.range[0])} Hz – ${Math.round(r.range[1])} Hz</b>, aumento massimo <b>${dec(r.peakDb,1)} dB</b>. ${r.cal?'Il file del microfono è applicato.':'Senza il file del microfono.'}</p>`}
 ${A.spkOn()&&(A.SPK.r||{})[k]&&own(k)?`<div class="row"><button data-s="ncheck"${S.busy?' disabled':''}>Controlla: rimisura con il filtro acceso</button></div><p class="note">Rimetti il microfono dov'era per questa cassa. È l'unico modo per vedere il risultato misurato e non solo calcolato.</p>`:''}
 ${live?`<h4 class="sub">Dove tagliare la misura</h4><canvas id="spkTime" class="spkcv spkt"></canvas>${GR.dice('Il suono nel tempo. Prima arriva la cassa, poi il primo rimbalzo dalla stanza: la riga verticale deve stare tra i due.')}
 <div class="row spkcut">${num('spkCut','Taglio',cutOf(k),0.1,20,0.01,'ms')}<button data-s="cutreset"${S.cut[k]==null?' disabled':''}>Torna alle distanze</button></div>
 <p class="note">Trascina la riga appena prima del primo rimbalzo che si vede. Nel dubbio, tagliare prima: si corregge meno ma non si corregge la stanza.</p>`:''}`}
function html(){const ch=chans(),m0=((A.D.calib||{}).mics||[])[0],hasCal=m0&&m0.pts&&m0.pts.length;
 return`<div class="panel spkhead"><h3>Correzione della cassa <span class="badge">sperimentale</span></h3>
 <p>Corregge il suono della cassa da sola, prima della stanza. È un filtro a parte e facoltativo: parte spento e la correzione della stanza resta com'è.</p>
 <div id="spkState">${stateHtml()}</div></div>
<div class="ovg2 spkg"><div class="spk1">
 <div class="panel" data-s="1"><h3>1 · Microfono e distanze</h3>
  <div class="row spkmic"><label class="lbl">Microfono<select id="spkMicSel"></select></label><button data-s="mic">Apri il file del microfono</button>${hasCal?'<button data-s="miccal">Usa quello di Calibrazione</button>':''}${S.mic?'<button data-s="micoff">Togli</button>':''}</div>
  ${S.mic?`<p class="note">File del microfono: <b data-no-i18n>${esc(S.mic.name)}</b>. Se i WAV sono stati esportati con la calibrazione già dentro, toglilo: verrebbe applicata due volte.</p>`:'<p class="bad" id="spkMicWarn">Senza il file del microfono il filtro corregge anche gli errori del microfono, soprattutto sugli alti.</p>'}
  <div class="row spknums">${num('spkDist','Cassa – microfono',S.dist,0.2,5,0.01,'m')}${num('spkHs','Altezza altoparlante più basso',S.hs,0.1,3,0.01,'m')}${num('spkHt','Altezza altoparlante più alto',S.ht??S.hs,0.1,5,0.01,'m')}${num('spkHm','Altezza microfono',S.hm,0.1,3,0.01,'m')}${num('spkCeil','Altezza soffitto',ceil(),0,10,0.01,'m')}</div>
  <p class="note">Conta l'altoparlante più basso fra quelli che suonano sopra i 500 Hz: in una cassa a due vie il woofer, in una a tre vie il medio. Il suo rimbalzo arriva prima di quello del tweeter. Se una cassa sta a un'altezza diversa, cambia i numeri prima di misurarla.</p>
  <p class="note">Per il rimbalzo del soffitto conta invece l'altoparlante più alto, di solito il tweeter: nelle casse appese scrivi la sua altezza.</p>
  <p class="note" id="spkGeo">${geoHtml()}</p></div>
 <div class="panel" data-s="2"><h3>Hai già le misure di REW?</h3><p class="note" style="margin-top:0">Facoltativo: una misura per cassa, da circa 1 metro. Va bene un file di REW o un WAV con la risposta all'impulso.</p>
  <div class="row"><button data-s="mdat"${S.busy?' disabled':''}>Apri file di REW (.mdat)</button><button data-s="wav"${S.busy?' disabled':''}>Apri WAV</button></div>
  ${S.items.some(x=>x.own==null)?`<div class="spkrows">${ch.map(k=>`<label class="lbl">${NAMES[k]}<select id="spkSel-${k}" data-sel="${k}">${(A.SPK.r||{})[k]?`<option value="keep"${kept(k)?' selected':''}>Filtro già salvato</option>`:''}<option value=""${saved(k)&&!kept(k)?' selected':''}>Non corretta</option>${S.items.map((it,i)=>it.own!=null&&it.own!==k?'':`<option value="${i}"${S.sel[k]===i?' selected':''} data-no-i18n>${esc(it.own!=null?T(it.name):it.name)}</option>`).join('')}</select></label>`).join('')}</div>`:''}</div>
</div><div class="spk2">
 <div class="panel" id="spkStep" data-s="2"><h3>2 · Misura, una cassa alla volta</h3><div id="spkStepIn">${stepHtml()}</div></div>
 <div class="panel" data-s="3"><h3>4 · Applica</h3><div class="row spknums">${num('spkBoost','Aumento massimo',S.boost,0,6,0.5,'dB')}</div>
  <div class="row"><button class="big" data-s="save"${good()?'':' disabled'}>Applica</button></div>
  <p class="note">Dopo averla accesa, la stanza va misurata di nuovo: la correzione della stanza si calcola sulla cassa già corretta. Se poi la cambi, RoomCurve ti avvisa.</p></div>
</div><div class="spk3">
 <div class="panel" id="spkRes" data-s="3"><h3>3 · Risultato calcolato</h3><div id="spkResIn">${resHtml()}</div></div>
</div></div>`}
let draws=0,first=true;
function render(){const v=$('#spkView');if(!v||!A.D||location.hash!=='#cassa')return;if(first){first=false;Object.assign(S,A.D.spk&&A.D.spk.geo)}loadKept();v.innerHTML=html();fillMics();draw();window.RCStrada&&window.RCStrada.render()}
// il riquadro in alto ha dei pulsanti: non si ridisegna mentre se ne sta premendo uno (scritto un numero e premuto subito «Applica», il clic si perdeva)
let premuto=false,dopo=false;function paintStato(){const e=$('#spkState');if(!e)return;if(premuto){dopo=true;return}const h=stateHtml();if(e.__h!==h){e.__h=h;e.innerHTML=h}}
addEventListener('pointerdown',()=>{premuto=true},true);for(const t of ['pointerup','pointercancel','blur'])addEventListener(t,e=>{if(t==='blur'&&e.target!==window)return;setTimeout(()=>{premuto=false;if(dopo){dopo=false;paintStato()}},0)},true);
const redo=()=>{calcAll();refresh()};
// aggiorna solo i risultati: i campi dove si sta scrivendo restano fermi
function refresh(){const g=$('#spkGeo');if(!g)return;g.innerHTML=geoHtml();$('#spkResIn').innerHTML=resHtml();$('#spkStepIn').innerHTML=stepHtml();paintStato();for(const b of document.querySelectorAll('#spkView [data-s="save"]'))b.disabled=!good();draw();window.RCStrada&&window.RCStrada.render()}

/* ---------- grafici (stesso aspetto di quelli di Calibrazione) ---------- */
const GR=window.RCGraf,COL={meas:GR.C.prima,corr:GR.C.filtro,pred:GR.C.dopo,ver:GR.C.misurato},L0=GR.L,R0=GR.R,gx=(f,w)=>L0+Math.log(f/20)/Math.log(1000)*(w-L0-R0),fx=(x,w)=>20*Math.pow(1000,(x-L0)/(w-L0-R0));
function ctx(cv){const d=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*d;cv.height=h*d;const g=cv.getContext('2d');g.scale(d,d);g.fillStyle='#0f1216';g.fillRect(0,0,w,h);g.font=GR.font(w);return{g,w,h}}
function draw(){const n=++draws;requestAnimationFrame(()=>{if(n!==draws)return;drawFreq();drawTime()})}
function drawFreq(){const cv=$('#spkGraph');if(!cv)return;const r=shown()[S.tab],{g,w,h}=ctx(cv),all=[...r.pred,...r.meas].filter((v,i)=>GRID[i%GRID.length]>=r.range[0]),hi=Math.ceil((Math.max(3,...all)+2)/5)*5,lo=Math.max(hi-50,Math.floor((Math.min(-10,...all)-2)/5)*5),gy=v=>12+(hi-v)/(hi-lo)*(h-40);
 g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.lineWidth=1;g.textAlign='center';for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){const x=gx(f,w);g.beginPath();g.moveTo(x,12);g.lineTo(x,h-28);g.stroke();g.fillText(f>=1000?f/1000+'k':f,Math.min(x,w-12),h-12)}
 g.textAlign='right';for(let d=lo;d<=hi;d+=5){const y=gy(d);g.beginPath();g.moveTo(L0,y);g.lineTo(w-R0,y);g.stroke();g.fillText(d+' dB',L0-7,y+5)}
 g.save();g.beginPath();g.rect(L0,12,w-L0-R0,h-40);g.clip();g.fillStyle='rgba(120,130,145,.22)';const x1=gx(r.range[0],w),x2=gx(r.range[1],w);g.fillRect(L0,12,x1-L0,h-40);g.fillRect(x2,12,w-R0-x2,h-40);
 const line=(a,c,wd,ds)=>{g.strokeStyle=c;g.lineWidth=wd;g.setLineDash(ds);g.beginPath();a.forEach((v,i)=>{const x=gx(GRID[i],w),y=gy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();g.setLineDash([])};
 if(S.show.meas)line(r.meas,COL.meas,2,GR.TR);if(S.show.corr)line(r.corr,COL.corr,2.4,[]);if(S.show.pred)line(r.pred,COL.pred,3.4,[]);if(S.show.ver&&S.ver[S.tab])line(S.ver[S.tab],COL.ver,2.2,[]);g.restore();
 cv.onpointermove=e=>{const x=e.clientX-cv.getBoundingClientRect().left,f=Math.min(20000,Math.max(20,fx(x,w)));let i=GRID.findIndex(q=>q>=f);if(i<0)i=GRID.length-1;const p=v=>(v>0?'+':'')+dec(v,1)+' dB',q=GRID[i];
  $('#spkTip').textContent=`${q>=1000?dec(q/1000,2)+' kHz':Math.round(q)+' Hz'} · cassa ${p(r.meas[i])} · filtro ${p(r.corr[i])} · risultato ${p(r.pred[i])}`}}
const TMIN=-1;let tb={ms:10,w:0},drag=false;const tx=t=>L0+(t-TMIN)/(tb.ms-TMIN)*(tb.w-L0-R0);
function drawTime(){const cv=$('#spkTime');if(!cv)return;const k=S.tab,it=S.items[S.sel[k]],{g,w,h}=ctx(cv),c=exact(k);tb.w=w;if(!drag)tb.ms=Math.max(10,Math.ceil(Math.max(geo(k).t||0,c)*2));   // mentre si trascina la scala resta ferma
 const lo=-60,gy=v=>12+v/lo*(h-40);g.strokeStyle='#262c34';g.fillStyle='#8e98a5';g.textAlign='center';const st=tb.ms>20?5:tb.ms>10?2:1;
 for(let t=0;t<=tb.ms;t+=st){const x=tx(t);g.beginPath();g.moveTo(x,12);g.lineTo(x,h-28);g.stroke();g.fillText(t+' ms',Math.min(x,w-16),h-12)}g.textAlign='right';for(let d=0;d>=lo;d-=20){g.beginPath();g.moveTo(L0,gy(d));g.lineTo(w-R0,gy(d));g.stroke();g.fillText(d+' dB',L0-7,gy(d)+5)}
 g.save();g.beginPath();g.rect(L0,12,w-L0-R0,h-40);g.clip();g.fillStyle='rgba(120,130,145,.22)';g.fillRect(tx(c),12,w,h-40);g.strokeStyle=COL.meas;g.lineWidth=1.5;g.beginPath();SF.envelope(it.ir,it.fs,tb.ms,-TMIN).forEach((p,i)=>{const x=tx(p.t),y=gy(Math.max(lo,p.db));i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();
 g.strokeStyle=COL.corr;g.lineWidth=2.5;g.beginPath();g.moveTo(tx(c),12);g.lineTo(tx(c),h-28);g.stroke();g.restore();
 const pos=e=>e.clientX-cv.getBoundingClientRect().left;cv.style.touchAction='none';
 cv.onpointerdown=e=>{if(Math.abs(pos(e)-tx(exact(k)))>14)return;cv.setPointerCapture(e.pointerId);drag=true};
 cv.onpointermove=e=>{const near=Math.abs(pos(e)-tx(exact(k)))<=14;cv.style.cursor=drag||near?'ew-resize':'default';if(!drag)return;const m=TMIN+(pos(e)-L0)/(tb.w-L0-R0)*(tb.ms-TMIN);S.cut[k]=Math.round(Math.min(tb.ms,Math.max(0.1,m))*100)/100;const i=$('#spkCut');if(i)i.value=S.cut[k];drawTime()};
 cv.onpointerup=cv.onpointercancel=()=>{if(!drag)return;drag=false;calc(k);if(own(k))keep();refresh()}}
window.addEventListener('resize',()=>{if(location.hash==='#cassa')draw()});

/* ---------- comandi ---------- */
async function act(a,b){
 switch(a){
  case'wav':{const L=await window.RCRew.fromWavFiles();if(!L.length){if(L.bad)window.RCLavoro.errore(new Error('nel file .wav non ci sono risposte all\'impulso'));return}addItems(L);window.RCLavoro.fatto({t:'Fatto: misure lette',x:['Misure: '+L.length],miss:L.bad?['File che non si leggono: '+L.bad.join(', ')]:[],then:'Controlla che ogni misura sia sulla cassa giusta.'});return}
  case'mdat':{if(!A.X.openMdat){A.toast('Aggiorna RoomCurve per leggere i file .mdat');return}const r=await window.RCRew.fromMdat();if(r){addItems(r.items);window.RCLavoro.fatto({t:'Fatto: misure lette',x:['Misure: '+r.items.length],miss:r.skipped.length?['Misure saltate perché senza risposta all\'impulso: '+r.skipped.length]:[],then:'Controlla che ogni misura sia sulla cassa giusta.'})}return}
  case'mic':{const f=await A.X.openText(['txt','cal','frd']);if(!f)return;const c=CAL.parseCal(f.text);if(c.pts.length<10){A.toast('File di calibrazione non riconosciuto');return}S.mic={name:f.name,pts:c.pts};calcAll();render();return}
  case'miccal':{const m=A.D.calib.mics[0];S.mic={name:m.calName||m.label||'Calibrazione',pts:m.pts};calcAll();render();return}
  case'micoff':S.mic=null;calcAll();render();return;
  case'tab':S.tab=+b.dataset.k;refresh();return;
  case'cutreset':delete S.cut[S.tab];calc(S.tab);if(own(S.tab))keep();refresh();return;
  case'nmeas':await measureNear(false);return;
  case'retry':if(!S.failChk)S.now=S.fail;else S.tab=S.fail;await measureNear(S.failChk);return;
  case'ncheck':await measureNear(true);return;
  case'ncancel':NEAR().cancel();return;
  case'nskip':skipNow();return;
  case'goto':{const k=+b.dataset.k,un=S.skip[k];S.now=k;if(un){delete S.skip[k];delete S.off[k]}S.msg='';S.bad=false;S.fail=null;if(shown()[k])S.tab=k;un?render():refresh();return}
  case'nclear':{if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent=T('Sicuro? Premi di nuovo');return}for(const k of chans())if(own(k)){delete S.items[S.sel[k]].ir;S.items[S.sel[k]].gone=true;delete S.sel[k];delete S.cut[k];delete S.res[k];delete S.ver[k]}
   {const map={},L=[];S.items.forEach((x,i)=>{if(!x.gone){map[i]=L.length;L.push(x)}});S.items=L;for(const k in S.sel)S.sel[k]=map[S.sel[k]]}S.skip={};S.off={};S.now=null;S.msg='Misure cancellate. Il filtro già salvato resta com\'è.';S.bad=false;S.fail=null;S.tab=null;await keep();render();return}
  case'save':{if(!good())return;const r={};for(const k of used())r[k]=S.res[k];await A.saveSpk(SF.merge(A.SPK.r,r,S.off),{dist:S.dist,hs:S.hs,ht:S.ht,hm:S.hm,ceil:S.ceil,boost:S.boost});window.RCLavoro.fatto({t:'Fatto: correzione della cassa applicata',x:['Casse: '+used().map(k=>A.LBL[k]).join(', ')],then:'Rifai adesso la misura della stanza: va fatta con questa correzione accesa.'});render();return}
  case'exp':{const r=A.SPK.r;if(!r)return;const b64=ab=>{const u=new Uint8Array(ab);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)},f=Object.entries(r).map(([k,x])=>({name:`cassa_${A.LBL[k]}_${x.fs}.wav`,b64:b64(window.RCRew.wavEncode([x.fir],x.fs))}));
   f.push({name:'LEGGIMI.txt',text:T('Filtri della correzione della cassa: FIR a fase minima, WAV mono a 32 bit, uno per cassa.')+'\n'+T('Vanno messi alla fine della catena, dopo la correzione della stanza. Alzano al massimo di')+' '+Object.entries(r).map(([k,x])=>A.LBL[k]+' '+x.peakDb.toFixed(1)+' dB').join(', ')});
   const d=await A.X.saveBundle({folder:({en:'RoomCurve speaker correction ',de:'RoomCurve Lautsprecherkorrektur '}[window.RC_LANG]||'RoomCurve correzione cassa ')+new Date().toISOString().slice(0,10),files:f});if(d)A.toast('Filtri esportati in '+d);return}}}
document.addEventListener('click',window.RCLavoro.su('s',async e=>{const b=e.target.closest('#spkView [data-s]');if(!b)return;try{await act(b.dataset.s,b)}catch(err){A.ev('err','correzione della cassa: '+err.message);if(window.RCLavoro.attivo)window.RCLavoro.errore(err);else A.toast(err.message)}}));
document.addEventListener('change',e=>{const t=e.target;if(!t.closest||!t.closest('#spkView'))return;const v=parseFloat(t.value);
 if(t.dataset.show){S.show[t.dataset.show]=t.checked;draw();return}
 if(t.dataset.sel!=null){const k=+t.dataset.sel;if(t.value===''||t.value==='keep'){delete S.sel[k];if(t.value==='')S.off[k]=true;else delete S.off[k]}else{S.sel[k]=+t.value;delete S.off[k];delete S.skip[k]}delete S.cut[k];calc(k);if(used().includes(k))S.tab=k;render();return}
 if(t.id==='spkMicSel'){if(t.value)NEAR().setMic(t.value,t.options[t.selectedIndex].text);render();return}
 const n=isFinite(v)?v:0;
 if(t.id==='spkDist')S.dist=n;else if(t.id==='spkHs'){S.hs=n;const h=$('#spkHt');if(S.ht==null&&h)h.value=n}else if(t.id==='spkHt')S.ht=n;else if(t.id==='spkHm')S.hm=n;else if(t.id==='spkCeil'){S.ceil=n;if(chans().some(own))keep()}else if(t.id==='spkBoost')S.boost=n;else if(t.id==='spkCut'){S.cut[S.tab]=n;calc(S.tab);if(own(S.tab))keep();refresh();return}else return;
 redo()});
window.__spkChanged=()=>{if(location.hash==='#cassa')paintStato()};
// cambiando pagina la misura in corso si ferma e il microfono si libera
const prev=window.__routed;window.__routed=v=>{prev&&prev(v);if(v==='cassa')render();else if(NEAR()&&S.busy)NEAR().cancel()};
window.RCSpkUi={render,stato,compresa,prossima:()=>todo().length?cur():null,nome:k=>T(NAMES[k]),applica:()=>act('save'),misura:()=>measureNear(false),cutX:()=>tx(exact(S.tab)),cut:exact,state:S};
if(location.hash==='#cassa')render();
}
