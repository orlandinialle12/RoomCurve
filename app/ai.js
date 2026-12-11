/* RoomCurve local assistant: guide, measurement analysis, diagnostics and reviewed preset edits. */
{
const A=window.__app,CORE=window.RoomCurveAICore,$=s=>document.querySelector(s);
if(A&&CORE){
 let models=[],messages=[],pending=null,busy=false,model='';
 const recommendedModel='qwen3:4b';
 const quick={
  guide:'Spiegami la schermata aperta e indicami il prossimo passo utile.',
  analyze:'Analizza le misure disponibili: confronta la risposta misurata con quella obiettivo e segnala solo problemi sostenuti dai dati.',
  diagnose:'Aiutami a diagnosticare lo stato audio attuale. Se i dati non bastano, dimmi cosa verificare.'
 };
 function context(mode){
  const D=A.D,E=A.E,p=A.curPreset(),view=location.hash.replace('#','')||'motore';
  const section=document.querySelector('#v-'+view),heading=section&&section.querySelector('h2,h3');
  const data={screen:{id:view,title:heading?(heading.textContent||'').trim():view},language:window.RC_LANG||'it',
   engine:{platform:A.PLAT,kind:D.eng.kind,running:!!E.running,ready:!!E.ready,error:String(E.err||'').slice(0,1000),input:D.eng.inName||'',output:D.eng.outName||''},
   correction:{enabled:!!D.dsp.on,layout:D.dsp.layout,profile:D.profile,volumeDb:D.vol,measuring:!!E.measuring},
   preset:{name:p.name,channels:A.chList().map(k=>({channel:k,label:A.LBL[k],gain:+p.ch[k].gain||0,delayMs:+p.ch[k].delay||0,
    eq:(p.ch[k].peq||[]).filter(f=>f.on!==false).slice(0,12).map(f=>({type:f.type,frequencyHz:f.f,gainDb:f.g,q:f.q}))}))}};
  if(mode==='analyze'){
   const grid=window.CinemaCal&&window.CinemaCal.GRID||[];
   data.measurements={available:false,channels:[]};
   if(grid.length&&window.__calData){
    const channels=[];
    for(const k of A.chList()){
     const r=window.__calData(k);if(!r||!Array.isArray(r.meas)||!Array.isArray(r.target))continue;
     const step=Math.max(1,Math.ceil(grid.length/24)),response=[];
     for(let i=0;i<grid.length;i+=step)if(Number.isFinite(r.meas[i])&&Number.isFinite(r.target[i]))response.push({hz:+grid[i].toFixed(1),measuredDb:+r.meas[i].toFixed(1),targetDb:+r.target[i].toFixed(1)});
     channels.push({channel:k,label:A.LBL[k],response});
    }
    data.measurements={available:channels.length>0,channels};
   }
  }
  return data;
 }
 function addMessage(role,text){
  messages.push({role,content:text});
  if(messages.length>12)messages.splice(0,messages.length-12);
  paintMessages();
 }
 function paintMessages(){
  const box=$('#aiMessages');if(!box)return;box.replaceChildren();
  messages.forEach((item,index)=>{
   const row=document.createElement('div');row.className='ai-message '+item.role;
   const who=document.createElement('b');who.textContent=item.role==='user'?'Tu':'Assistente';
   const text=document.createElement('p');text.dataset.noI18n='true';text.textContent=item.content;row.append(who,text);
   if(item.role==='assistant'){
    const copy=document.createElement('button');copy.className='sm ai-copy';copy.dataset.ai='copy';copy.dataset.messageIndex=String(index);
    copy.textContent=(window.RC_tr||((s)=>s))('Copia risposta');row.append(copy);
   }
   box.append(row);
  });
  box.scrollTop=box.scrollHeight;
 }
 function showStatus(text,good){
  const el=$('#aiStatus');if(!el)return;el.textContent=(window.RC_tr||((s)=>s))(text);el.classList.toggle('good',!!good);el.classList.toggle('bad',!good);
 }
 async function refreshModels(){
  const status=$('#aiStatus');if(status)showStatus('Controllo Ollama sul computer…',false);
  const result=await A.X.aiModels();
  if(!result||!result.ok){models=[];model='';fillModels();showStatus(result&&result.error||'Ollama non è raggiungibile. Installalo e avvialo.',false);return}
  models=Array.isArray(result.models)?result.models:[];
  if(!models.includes(model))model=models.includes(recommendedModel)?recommendedModel:models[0]||'';
  fillModels();
  showStatus(models.length?'Connesso a Ollama sul computer. Le richieste restano locali.':'Ollama è attivo ma non ha modelli installati.',!!models.length);
 }
 function fillModels(){
  const sel=$('#aiModel');if(!sel)return;sel.replaceChildren();
  for(const name of models){const option=document.createElement('option');option.value=name;option.textContent=name;sel.append(option)}
  sel.value=model;sel.disabled=!models.length;
  const send=$('#aiSend');if(send)send.disabled=!models.length||busy;
 }
 function renderProposal(){
  const box=$('#aiProposal');if(!box)return;box.replaceChildren();
  if(!pending)return;
  const card=document.createElement('div');card.className='ai-proposal';
  const title=document.createElement('b');title.textContent='Modifiche proposte — controllale prima di applicarle';card.append(title);
  const list=document.createElement('ul');
  for(const a of pending.actions){
   const li=document.createElement('li'),label=A.LBL[a.channel];
   if(a.type==='gain')li.textContent=`${label}: livello ${a.old.toFixed(1)} → ${a.value.toFixed(1)} dB`;
   else if(a.type==='delay')li.textContent=`${label}: ritardo ${a.old.toFixed(2)} → ${a.value.toFixed(2)} ms`;
   else li.textContent=`${label}: aggiungi ${a.filter.type} a ${a.filter.f} Hz, ${a.filter.g>0?'+':''}${a.filter.g} dB, Q ${a.filter.q}`;
   list.append(li);
  }
  card.append(list);
  const button=document.createElement('button');button.className='big';button.dataset.ai='apply';button.textContent='Applica al preset attivo';card.append(button);
  box.append(card);
 }
 function render(){
  const root=$('#aiView');if(!root)return;
  root.innerHTML=`<div class="ai-layout">
   <div class="panel ai-main"><h3>Assistente IA locale</h3>
    <p class="note">RoomCurve usa Ollama come motore IA locale. Installa e avvia Ollama, poi scegli un modello chat: domande, misure e conversazione restano sul PC e RoomCurve non salva la chat. Un modello più capace può ridurre gli errori ma non garantisce risposte sempre corrette. Le modifiche al preset vengono proposte e applicate solo dopo la tua conferma.</p>
    <div class="row ai-model"><label for="aiModel">Modello installato</label><select id="aiModel"></select><button class="sm" data-ai="refresh">Aggiorna modelli</button><button class="sm" data-ai="install">Installa Ollama</button></div>
    <p class="note" id="aiStatus" aria-live="polite">Controllo Ollama sul computer…</p>
    <div class="row ai-quick"><button data-ai="quick" data-mode="guide">Spiegami questa schermata</button><button data-ai="quick" data-mode="analyze">Analizza le misure</button><button data-ai="quick" data-mode="diagnose">Diagnosi audio</button></div>
    <div class="ai-messages" id="aiMessages" aria-live="polite"></div><div id="aiProposal"></div>
    <label class="lbl" for="aiPrompt">La tua domanda</label><textarea id="aiPrompt" maxlength="4000" placeholder="Scrivi una domanda sull’audio, sulle misure o su RoomCurve…"></textarea>
    <div class="row ai-input-actions"><button class="sm" data-ai="paste">${(window.RC_tr||((s)=>s))('Incolla dagli appunti')}</button><button id="aiSend" class="big" data-ai="send" disabled>Invia</button></div>
   </div>
   <div class="panel"><h3>Come attivarlo</h3><ol>
    <li>Installa Ollama con il pulsante qui sopra e avvialo.</li>
    <li>Apri la libreria Ollama e installa un modello chat adatto alla memoria del PC.</li>
    <li>Torna qui, premi «Aggiorna modelli» e seleziona il modello.</li>
    </ol><p class="note">${(window.RC_tr||((s)=>s))('Consigliato: qwen3:4b (download circa 2,5 GB; consigliati 8 GB di RAM). Su PC potenti: qwen3:8b. In PowerShell: ollama pull qwen3:4b. Dopo l’installazione, premi «Aggiorna modelli». Puoi scegliere liberamente tra tutti i modelli installati.')}</p>
    <button class="sm" data-ai="library">Apri la libreria dei modelli</button>
   <p class="note">I modelli più grandi in genere seguono meglio la guida, ma richiedono più memoria e tempo. Le risposte possono comunque essere imprecise: verifica i consigli e le modifiche proposte.</p></div>
  </div>`;
  fillModels();paintMessages();renderProposal();
  refreshModels();
 }
 async function send(text,mode){
  if(busy)return;
  const sel=$('#aiModel'),input=$('#aiPrompt'),question=(text==null?input&&input.value:text||'').trim();
  if(!question){showStatus('Scrivi una domanda o scegli una delle azioni rapide.',false);return}
  model=sel&&sel.value||model;
  if(!model){showStatus('Installa Ollama e almeno un modello, poi aggiorna l’elenco.',false);return}
  if(input&&text==null)input.value='';
  pending=null;renderProposal();addMessage('user',question);
  busy=true;fillModels();showStatus('L’assistente sta elaborando sul computer…',false);
  try{
   const result=await A.X.aiChat({model,message:question,context:context(mode||'guide'),history:messages.slice(0,-1).slice(-4),language:window.RC_LANG||'it'});
   if(!result||!result.ok){addMessage('assistant',result&&result.error||'Risposta non disponibile.');showStatus(result&&result.error||'Errore durante la richiesta.',false);return}
   addMessage('assistant',result.answer);
   if(result.actions&&result.actions.length){
    const actions=CORE.normalizeActions(result.actions,A.curPreset(),A.chList());
    pending={presetId:A.curPreset().id,actions,snapshot:actions.map(a=>({channel:a.channel,type:a.type,gain:A.curPreset().ch[a.channel].gain,delay:A.curPreset().ch[a.channel].delay,peqLength:(A.curPreset().ch[a.channel].peq||[]).length}))};
    renderProposal();
   }
   showStatus(result.structured===false?'Risposta in testo libero: non è stata generata una proposta automatica.':'Risposta generata dal modello locale selezionato.',result.structured!==false);
  }catch(err){const msg=err&&err.message||'Errore inatteso';addMessage('assistant',msg);showStatus(msg,false)}
  finally{busy=false;fillModels()}
 }
 async function applyProposal(){
  if(!pending||busy)return;
  if(A.E.measuring){showStatus('Ferma la misura prima di applicare le modifiche.',false);return}
  const p=A.curPreset();
  if(p.id!==pending.presetId){showStatus('Il preset attivo è cambiato: genera di nuovo la proposta.',false);pending=null;renderProposal();return}
  for(const s of pending.snapshot){const c=p.ch[s.channel];if((Number(c.gain)||0)!==(Number(s.gain)||0)||(Number(c.delay)||0)!==(Number(s.delay)||0)||(c.peq||[]).length!==s.peqLength){
    showStatus('Il preset è cambiato dopo la proposta: genera una nuova risposta prima di applicarla.',false);pending=null;renderProposal();return}}
  try{
   CORE.applyActions(p,pending.actions);A.save();await A.applyDSP();A.renderStatus();pending=null;renderProposal();
   addMessage('assistant','Modifiche applicate al preset attivo. Puoi annullarle dalla pagina DSP o ripristinare la calibrazione.');
   showStatus('Modifiche applicate. Verifica il risultato con il volume basso e il confronto Prima/Dopo.',true);
  }catch(err){showStatus(err&&err.message||'Non è stato possibile applicare le modifiche.',false)}
 }
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-ai]');if(!b||!b.closest('#aiView'))return;
  const action=b.dataset.ai;
  if(action==='copy'){
   const item=messages[Number(b.dataset.messageIndex)];
   if(!item||item.role!=='assistant')return;
   try{if(!await A.X.clipboardWriteText(item.content))throw new Error('');showStatus('Risposta copiata negli appunti.',true)}
   catch(err){showStatus('Impossibile copiare la risposta.',false)}
   return;
  }
  if(action==='paste'){
   const field=$('#aiPrompt');if(!field)return;
   try{
    const start=field.selectionStart,end=field.selectionEnd;
    const text=await A.X.clipboardReadText();
    if(!text){showStatus('Gli appunti sono vuoti.',false);return}
    const available=field.maxLength-(field.value.length-(end-start));
    if(available<=0){showStatus('La domanda non può superare 4000 caratteri.',false);return}
    const pasted=text.slice(0,available);field.setRangeText(pasted,start,end,'end');field.focus();
    showStatus(pasted.length<text.length?'Il testo incollato è stato limitato a 4000 caratteri.':'Testo incollato dagli appunti.',true);
   }catch(err){showStatus('Impossibile leggere gli appunti.',false)}
   return;
  }
  if(action==='refresh'){await refreshModels();return}
  if(action==='install'){A.X.openUrl('https://ollama.com/download');return}
  if(action==='library'){A.X.openUrl('https://ollama.com/library');return}
  if(action==='send'){await send(null,'guide');return}
  if(action==='quick'){await send(quick[b.dataset.mode]||quick.guide,b.dataset.mode);return}
  if(action==='apply'){await applyProposal()}
 });
 document.addEventListener('change',e=>{if(e.target&&e.target.id==='aiModel')model=e.target.value});
 document.addEventListener('keydown',e=>{if(e.target&&e.target.id==='aiPrompt'&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();send(null,'guide')}});
 const previous=window.__routed;window.__routed=v=>{if(v==='assistente')render();previous&&previous(v)};
 window.__ai={context,refreshModels,get pending(){return pending},get messages(){return messages}};
}
}
