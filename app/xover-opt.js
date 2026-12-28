// One LR4 frequency across bass-managed groups. Only consider frequencies
// at or above every measured floor. calui prefilters scores at the rounded
// recommendation, which is capped at 150 Hz and later replaced by the best
// score. Keep the original, uncapped floors separate for the shared search.
const RCXover = (() => {
  const frequencies=[60,70,80,90,100,110,120,150];
  function inspect(scores,overrides={},floors={}) {
    const groups=Object.keys(scores).filter(g=>overrides[g]!=='large');
    const rows=[], skipped=[];
    for (const hz of frequencies) {
      const low=groups.filter(g=>g in floors && (!Number.isFinite(floors[g]) || hz<floors[g]));
      const missing=groups.filter(g=>!low.includes(g) && !Number.isFinite(scores[g]?.[hz]?.s));
      if (low.length || missing.length) { skipped.push({hz,low,missing}); continue; }
      if (!groups.length) break;
      const values=groups.map(g=>scores[g][hz].s);
      const mean=values.reduce((a,b)=>a+b,0)/values.length;
      const worst=Math.max(...values);
      rows.push({hz,mean,worst,cost:(mean+worst)/2,groups});
    }
    rows.sort((a,b)=>a.cost-b.cost || a.hz-b.hz);
    return {rows,skipped,groups,floors};
  }
  const rank=(...args)=>inspect(...args).rows;

  const groupNames={fr:'L/R',c:'C',sur:'Ls/Rs',rear:'Lb/Rb'};
  // The initial response only prunes the search. It never determines the winner.
  function plans(c,result,cap){
    const scores=result.xoScores, floors=result.xoFloors||{};
    const groups=Object.keys(groupNames).filter(g=>scores[g]&&c.bmx?.[g]!=='large');
    if(!groups.length||!frequencies.includes(cap)||!c.bm.on||c.art?.mode==='perch')return [];
    const current=Object.fromEntries(groups.map(g=>[g,c.bmx?.[g]??c.bm.xover]));
    const list=[{groups,hz:c.bm.xover,values:current,baseline:true}];
    const eligible=(g,h)=>h<=cap&&Number.isFinite(floors[g])&&h>=floors[g]&&Number.isFinite(scores[g]?.[h]?.s);
    const add=values=>{
      if(!groups.every(g=>eligible(g,values[g])))return;
      // The global crossover also sets the support solver bandwidth.
      const hz=Math.max(...Object.values(values));
      if(!list.some(p=>p.hz===hz&&groups.every(g=>p.values[g]===values[g])))list.push({groups,hz,values});
    };
    for(const h of frequencies)add(Object.fromEntries(groups.map(g=>[g,h])));
    const seed={};
    for(const g of groups){
      const valid=frequencies.filter(h=>eligible(g,h));
      if(!valid.length)return list;
      seed[g]=valid.sort((a,b)=>scores[g][a].s-scores[g][b].s)[0];
    }
    add(seed);
    for(const g of groups)add({...current,[g]:seed[g]});
    return list;
  }

  function assign(c,p){
    if(p.baseline)return;
    c.bm.xover=p.hz;
    c.bmx={...c.bmx};
    for(const g of p.groups)c.bmx[g]=p.values[g]===p.hz?null:p.values[g];
  }
  // Extra speaker volume (dB) a suggestion may cost. Beyond it RoomCurve says the price next to Apply and
  // leaves the choice to the user. +1 until the listening tests justify more. Above LOCAL Hz the sub can be located.
  const RESERVE_LIMIT=1, LOCAL=80;
  function decision(rows){
    const [base,...rest]=rows;
    if(!base?.plan.baseline||!rest.length||rows.some(r=>!Number.isFinite(r.cost)))return null;
    const best=rest.sort((a,b)=>a.cost-b.cost)[0];
    // Conservative heuristic, not a statistical confidence interval.
    if(base.cost-best.cost<Math.max(.15,.03*base.cost)||best.worst>base.worst+.15||
       best.reserve>base.reserve+RESERVE_LIMIT)return null;
    return best;
  }

  // Explanation only; never used by the scheduler or the automatic decision.
  // Headroom may be overridden by explicit confirmation, but only if the
  // same candidate passes the original score and worst-group guards.
  function comparison(rows,subCount){
    const [base,...rest]=rows;
    if(!base?.plan.baseline||!rest.length||rows.some(r=>![r.cost,r.worst,r.reserve].every(Number.isFinite)))return null;
    const candidate=rest.sort((a,b)=>a.cost-b.cost)[0],gain=base.cost-candidate.cost;
    const enough=gain>=Math.max(.15,.03*base.cost),worstBlocked=candidate.worst>base.worst+.15;
    const loss=candidate.reserve-base.reserve,headroomBlocked=gain>0&&candidate.reserve>base.reserve+RESERVE_LIMIT;
    return {candidate,gain,loss,headroomBlocked,worstBlocked,enough,
      manual:headroomBlocked&&enough&&!worstBlocked,small:subCount===2&&gain>0&&gain<.4};
  }

  function groupDetails(base,candidate){
    const avg=(row,g,key)=>{
      const a=(row.metrics||[]).filter(m=>m.group===g).map(m=>m[key]);
      return a.length&&a.every(Number.isFinite)?a.reduce((s,x)=>s+x,0)/a.length:null;
    };
    return base.plan.groups.filter(g=>candidate.plan.groups.includes(g)).map(g=>{
      const current=avg(base,g,'shape'),next=avg(candidate,g,'shape');
      const currentScore=avg(base,g,'cost'),nextScore=avg(candidate,g,'cost');
      return {group:g,current,next,delta:current!==null&&next!==null?next-current:null,currentScore,nextScore,
        scoreDelta:currentScore!==null&&nextScore!==null?nextScore-currentScore:null};
    });
  }
  function loadDetails(base,candidate){
    const a=new Map((base.subLoad||[]).map(x=>[x.channel,x.power])),b=new Map((candidate.subLoad||[]).map(x=>[x.channel,x.power]));
    return [...new Set([...a.keys(),...b.keys()])].sort((x,y)=>x-y).map(channel=>{
      const x=a.get(channel),y=b.get(channel);
      return {channel,delta:Number.isFinite(x)&&x>0&&Number.isFinite(y)&&y>0?10*(Math.log10(y)-Math.log10(x)):null};
    });
  }
  const names={fr:['Front L/R','Frontali L/R'],c:['Center','Centrale'],sur:['Surround L/R','Surround L/R'],rear:['Rear surround','Surround posteriori']};
  function details(base,candidate,text){
    const comma=x=>typeof window!=='undefined'&&window.RC_LANG!=='en'?x.replace('.',','):x;
    const number=(v,n=2)=>Number.isFinite(v)?comma(v.toFixed(n)):text('Unavailable','Non disponibile');
    const signed=(v,n=2)=>{
      if(!Number.isFinite(v))return text('Unavailable','Non disponibile');
      const z=Math.abs(v)<.5*10**-n?0:v;
      return comma((z>0?'+':'')+z.toFixed(n));
    };
    const groups=groupDetails(base,candidate),loads=loadDetails(base,candidate);
    const direction=v=>!Number.isFinite(v)?'':v<-.005?text('Better','Migliora'):v>.005?text('Worse','Peggiora'):text('Unchanged','Invariato');
    const v=candidate.plan.groups.map(g=>candidate.plan.values[g]),hz=v.every(x=>x===v[0])?v[0]:v.join(' / ');
    return `<details class="tdet" data-xo-details><summary>${text('Details: speakers and work of the subs','Dettagli: casse e lavoro dei sub')} · ${hz} Hz</summary>
      <p class="note keep">${text('How far each group stays from the target curve: less is better.','Quanto ogni gruppo resta lontano dalla curva: meno è meglio.')}</p>
      <p class="note keep">${text('Now → suggestion (difference)','Adesso → proposta (differenza)')}</p>
      <div class="xo-groups">${groups.map(g=>`<div class="xo-group" data-xo-group="${g.group}"><strong>${text(...names[g.group])}</strong>
        <div class="xo-metric"><span>${text('Distance from the curve (dB)','Distanza dalla curva (dB)')}</span><span>${number(g.current)} → ${number(g.next)}<br>${signed(g.delta)} ${direction(g.delta)}</span></div>
        <div class="xo-metric"><span>${text('Group score','Punteggio del gruppo')}</span><span>${number(g.currentScore,3)} → ${number(g.nextScore,3)} (${signed(g.scoreDelta,3)})</span></div></div>`).join('')}</div>
      <p class="note keep">${text('How much harder each sub works, at the same volume. It is an estimate on the signal, separate from the volume the speakers lose: it does not measure the real limits of the sub and leaves out the bass channel of films.','Quanto lavora in più ogni sub, a parità di volume. È una stima sul segnale, separata dal volume che perdono le casse: non misura i limiti veri del sub e non conta il canale dei bassi dei film.')}</p>
      <div style="overflow:auto"><table class="peqt" data-xo-load><thead><tr><th>${text('Subwoofer','Subwoofer')}</th><th>${text('Difference (dB)','Differenza (dB)')}</th></tr></thead><tbody>${loads.map(x=>`<tr><th>Sub ${x.channel===3?1:x.channel-6}</th><td>${signed(x.delta)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }

  // Evaluate current first, then sample the shared range (middle and ends).
  // Refine near the lowest actual cost, including mixed group settings.
  // This changes scheduling only. A complete run still tests every plan.
  function nextPlan(plans,pending,rows){
    if(!rows.length)return 0;
    const shared=plans.map((p,i)=>i).filter(i=>i&&plans[i].groups.every(g=>plans[i].values[g]===plans[i].hz))
      .sort((i,j)=>plans[i].hz-plans[j].hz);
    for(const i of [shared[Math.floor(shared.length/2)],shared[0],shared.at(-1)]){
      if(pending.includes(i))return i;
    }
    const best=rows.reduce((a,b)=>b.cost<a.cost?b:a).plan;
    const distance=p=>p.groups.reduce((sum,g)=>sum+Math.abs(p.values[g]-best.values[g]),0);
    return pending.reduce((a,b)=>distance(plans[b])<distance(plans[a])?b:a);
  }

  const sessions=new WeakMap();
  function stop(box){
    const job=sessions.get(box);
    if(!job)return;
    clearInterval(job.timer);
    clearTimeout(job.deadline);
    job.worker.terminate();
    sessions.delete(box);
  }

  function run(box,context,it){
    const text=(en,italian)=>it?italian:en;
    const select=box.querySelector('select'),start=box.querySelector('[data-c="xoRun"]');
    const cancel=box.querySelector('[data-c="xoCancel"]'),output=box.querySelector('output');
    const result=box.querySelector('[data-results]');
    stop(box);
    const {c,M,R,p,valid}=context,cap=+select.value;
    const candidates=plans(c,R,cap);
    result.replaceChildren();
    const finish=message=>{
      stop(box);
      select.disabled=start.disabled=false;
      cancel.hidden=true;
      output.textContent=message;
    };
    if(candidates.length<2)return finish(text('No alternative within the limits.','Non c\'è un altro incrocio adatto a queste casse.'));
    select.disabled=start.disabled=true;
    cancel.hidden=false;
    const completed=new Map();
    const fail=()=>finish(text('Cannot compare. Check phase, active channels and measurement data.','Confronto non riuscito: serve una misura completa di tutte le casse e del subwoofer.'));
    const progress=()=>{output.textContent=text('Recalculating ','Prova ')+completed.size+' / '+candidates.length};
    progress();
    try{
      const worker=new Worker('xover-worker.js');
      const active=()=>sessions.get(box)?.worker===worker;
      const timer=setInterval(()=>{
        if(!box.isConnected||!valid())finish(text('Settings changed. Run again.','Hai cambiato un\'impostazione: premi di nuovo Confronta.'));
      },500);
      // The UI owns the deadline so even a long synchronous solve can be stopped.
      const deadline=setTimeout(()=>complete(true),90000);
      sessions.set(box,{worker,timer,deadline});
      worker.onerror=()=>{if(active())fail()};
      worker.onmessage=({data})=>{
        if(!active())return;
        if(!valid()||!box.isConnected||data.error)return fail();
        if(data.row){
          if(!candidates[data.index]||completed.has(data.index))return fail();
          completed.set(data.index,data.row);progress();return;
        }
        if(!data.done||completed.size!==candidates.length)return fail();
        complete(false);
      };
      function complete(timedOut){
        if(!active())return;
        if(!valid()||!box.isConnected)return fail();
        // Original order preserves tie breaks even when the worker changes order.
        const rows=candidates.map((_,i)=>completed.get(i)).filter(Boolean);
        if(rows.length<2||!rows[0].plan.baseline)
          return finish(text('Time limit reached before a comparison was ready. No changes.',
            'Tempo scaduto prima del confronto. Nessuna modifica.'));
        const best=decision(rows),info=comparison(rows,c.subs?.n||1),base=rows[0],candidate=info?.candidate;
        const blocked=info?.headroomBlocked,manual=info?.manual;
        const lang=typeof window!=='undefined'&&window.RC_LANG,num=(v,n=1)=>v.toFixed(n).replace('.',it&&lang!=='en'?',':'.');
        const hz=r=>{const v=r.plan.groups.map(g=>r.plan.values[g]);return v.every(x=>x===v[0])?''+v[0]:v.join(' / ')};
        const lossMessage=blocked?text(`${hz(candidate)} Hz has a better score, but another ${num(info.loss)} dB of volume is lost.`,
          `${hz(candidate)} Hz ha un punteggio migliore, ma si perdono altri ${num(info.loss)} dB di volume.`):'';
        finish(best?text('Preview only. Lower scores are better.','Ho trovato un incrocio migliore. Non cambia niente finché non premi Applica.'):
          blocked?lossMessage:text('Keep current settings. No clear improvement.','Tieni gli incroci che hai: nessun altro è migliore in modo chiaro.'));
        if(blocked&&!manual){const note=document.createElement('p');note.textContent=text('It cannot be applied: the gain is too small or one group of speakers gets too much worse.','Non si può applicare: il miglioramento è troppo piccolo o un gruppo di casse peggiora troppo.');output.append(note);}
        if(info?.small){const note=document.createElement('p');note.className='note keep';note.textContent=text('Small difference: you may not hear it.','Differenza piccola: all\'ascolto potresti non sentirla.');output.append(note);}
        // consigliato, ma costa più di 1 dB: si dice a parole, non solo nella tabella
        if(best&&info.loss>1){const note=document.createElement('p');note.className='keep';note.textContent=text(`Another ${num(info.loss)} dB of volume is lost. Compare the two at the same loudness.`,`Si perdono altri ${num(info.loss)} dB di volume. Per confrontarli, ascoltali alla stessa intensità.`);output.append(note);}
        if((best||manual)&&Math.max(...candidate.plan.groups.map(g=>candidate.plan.values[g]))>LOCAL){const note=document.createElement('p');note.className='note keep';note.textContent=text(`${hz(candidate)} Hz is above 80 Hz: you may hear where the subwoofer is.`,`${hz(candidate)} Hz è sopra 80 Hz: potresti sentire da dove arriva il subwoofer.`);output.append(note);}
        if(best||manual){const up=loadDetails(base,candidate).filter(x=>x.delta>=.05),one=(candidate.subLoad||[]).length<2;
          for(const x of up){const note=document.createElement('p');note.className='note keep';note.textContent=one?text(`The subwoofer works harder: about +${num(x.delta)} dB.`,`Il subwoofer lavora di più: circa +${num(x.delta)} dB.`):
            text(`Sub ${x.channel===3?1:x.channel-6} works harder: about +${num(x.delta)} dB.`,`Il sub ${x.channel===3?1:x.channel-6} lavora di più: circa +${num(x.delta)} dB.`);output.append(note);}}
        if(timedOut){
          const note=document.createElement('p');
          note.textContent=text('90 s limit. Only completed comparisons are shown.',
            'Limite di 90 s. Sono mostrati solo i confronti completati.');
          output.append(note,rows.length+' / '+candidates.length);
        }
        const order=rows[0].plan.groups.map(g=>groupNames[g]).join(' / ');
        const sorted=[rows[0],...rows.slice(1).sort((a,b)=>a.cost-b.cost)];
        const table=list=>'<div style="overflow:auto"><table><thead><tr><th>'+order+' (Hz)</th><th>'+
          text('Cost','Punteggio (più basso = meglio)')+'</th><th>'+text('Reserve','Volume che si perde')+' (dB)</th><th>'+text('Sub delay','Ritardo del sub')+' (ms)</th></tr></thead><tbody>'+
          list.map(r=>'<tr><td>'+(r.plan.baseline?text('Current ','Adesso '):r===best?'★ ':'')+hz(r)+
            '</td><td>'+num(r.cost,2)+'</td><td>'+num(r.reserve)+'</td><td>'+num(r.delay,2)+(r.inverted?' '+text('inverted','invertito'):'')+'</td></tr>').join('')+
          '</tbody></table></div>';
        const other=candidate?sorted.filter(r=>r!==base&&r!==candidate):[];
        result.innerHTML=table(candidate?[base,candidate]:sorted)+(other.length?'<details class="tdet"><summary>'+text('Other completed candidates','Altri incroci confrontati')+' ('+other.length+')</summary>'+table(other)+'</details>':'')+(candidate?details(base,candidate,text):'');
        const target=best||(manual?candidate:null);
        if(!target)return;
        const b=document.createElement('button');
        b.type='button';b.className='sm';
        b.textContent=manual?text(`Apply ${hz(target)} Hz anyway…`,`Applica comunque ${hz(target)} Hz…`):text('Apply ','Applica ')+hz(target)+' Hz';
        const stillValid=()=>valid()&&+select.value===cap&&result.contains(b)&&box.isConnected;
        const stale=()=>{
            output.textContent=text('Settings changed. Run again.','Hai cambiato un\'impostazione: premi di nuovo Confronta.');
            b.disabled=true;
        };
        b.onclick=()=>{
          if(!stillValid())return stale();
          if(manual){
            const message=lossMessage+' '+text('Apply anyway? You can always go back to the previous crossovers.','Vuoi applicarlo lo stesso? Puoi sempre tornare agli incroci di prima.');
            if(typeof globalThis.confirm!=='function'||!globalThis.confirm(message))return;
            if(!stillValid())return stale();
          }
          if(apply(c,[target.plan]))context.applied();
        };
        result.append(b);
      }
      worker.postMessage({M,c,p,plans:candidates});
    }catch{fail()}
  }
  function panelFor(c,R,it,banks=0){
    if(!R?.xoScores||c.art?.mode==='perch'||!R.ch[3])return '';
    const text=(en,italian)=>it?italian:en;
    return `<details data-xo><summary>${text('Compare crossovers','Trova l\'incrocio migliore tra casse e subwoofer')}</summary>
      <p class="note">${text('Rebuilds the current calibration for shared and shortlisted group settings. May take several minutes. No playback or automatic changes.',
      'L\'incrocio è il punto dove le casse passano i bassi al subwoofer: di solito 80 Hz. Qui RoomCurve rifà il calcolo con altri valori e li confronta. Servono da uno a molti minuti, di più con più subwoofer; non suona niente e non cambia niente da solo.')}</p>
      <p class="note">${text('Estimates response, seat spread, dips, cancellation and reserve. High crossovers may reveal subwoofer location. Distortion and output limits are not measured.',
      'È una stima dalle tue misure: conta quanto i bassi sono lisci e uguali tra i posti. Con valori alti si può sentire da dove arriva il subwoofer.')}</p>
      <div class="row"><label>${text('Maximum','Non oltre')} (Hz)
      <select data-xo-limit>${frequencies.map(h=>'<option'+(h===120?' selected':'')+'>'+h+'</option>').join('')}</select></label>
      <button type="button" class="sm" data-c="xoRun">${text('Compare','Confronta')}</button>
      <button type="button" class="sm" data-c="xoCancel" hidden>${text('Cancel','Annulla')}</button></div>
      <output aria-live="polite"></output><div data-results></div>
      <p class="note keep">${text('To compare by ear, save the two crossovers in two banks and listen to them at the same loudness: otherwise the louder one seems better.','Per confrontarli all\'ascolto salva i due incroci in due banchi e sentili alla stessa intensità: altrimenti quello più forte sembra migliore.')}</p>
      ${banks>1?`<button type="button" class="sm" data-c="xoAB">${text('Compare two banks at the same loudness','Confronta due banchi alla stessa intensità')}</button>`:''}</details>`;
  }

  let saved;
  function canUndo(c) {
    return !!saved && c.bm?.on && c.bm===saved.bm && c.bmx===saved.applied &&
      c.bm.xover===saved.hz && JSON.stringify(c.bmx)===saved.key;
  }
  function undo(c) {
    if (!canUndo(c)) return false;
    c.bm.xover=saved.xover;
    c.bmx=saved.groups;
    saved=null;
    return true;
  }

  function apply(c,rows) {
    const best=rows[0];
    if (!best || !c.bm?.on || best.groups.some(g=>c.bmx?.[g]==='large')) return false;
    const xover=c.bm.xover, groups=c.bmx && {...c.bmx};
    if(best.baseline)return false;
    assign(c,best.values?best:{...best,values:Object.fromEntries(best.groups.map(g=>[g,best.hz]))});
    saved={bm:c.bm,xover,groups,hz:best.hz,applied:c.bmx,key:JSON.stringify(c.bmx)};
    return true;
  }

  function graph(rows,it) {
    const x=f=>46+6*(f-60), max=Math.max(1,...rows.map(r=>r.worst)), y=v=>142-126*v/max;
    const best=rows[0], sorted=rows.slice().sort((a,b)=>a.hz-b.hz);
    const series=[['mean',it?'Media':'Avg','#4196dd'],['worst','Max','#d88a30'],['cost','½ ('+(it?'Media':'Avg')+' + Max)','currentColor']];
    return `<svg width="100%" viewBox="0 0 620 194" fill="currentColor" font-size="13">
      ${[0,.5,1].map(v=>`<text y="${y(v*max)+4}">${(v*max).toFixed(1)}</text><path d="M46 ${y(v*max)}h540" stroke="currentColor" opacity=".2"/>`).join('')}
      ${frequencies.map(f=>`<text x="${x(f)}" y="161" text-anchor="middle">${f}</text>`).join('')}
      ${series.map(([key,label,color],i)=>`<text x="${46+i*180}" y="185" fill="${color}">${label}</text>
        <path stroke="${color}" stroke-width="2" fill="none" d="${sorted.map((r,j)=>
          (j && frequencies[frequencies.indexOf(r.hz)-1]===sorted[j-1].hz?'L':'M')+x(r.hz)+' '+y(r[key])).join('')}"/>
        ${sorted.map(r=>`<circle cx="${x(r.hz)}" cy="${y(r[key])}" r="3" fill="${color}"/>`).join('')}`).join('')}
      <circle cx="${x(best.hz)}" cy="${y(best.cost)}" r="7" stroke="currentColor" stroke-width="2" fill="none"/></svg>`;
  }

  function panel({rows,skipped,groups,floors},it) {
    if (!groups.length) return '';
    const name=g=>g.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const list=groups.filter(g=>g in floors).map(g=>name(g)+' ≥ '+(Number.isFinite(floors[g])?floors[g]+' Hz':'?'));
    const notes=skipped.map(({hz,low,missing})=>hz+' Hz · '+[
      low.length && (it?'sotto il limite ':'below floor ')+low.map(name).join(', '),
      missing.length && (it?'punteggio assente ':'no score ')+missing.map(name).join(', ')
    ].filter(Boolean).join(' · '));
    const info='<p class="note" style="overflow-wrap:anywhere">'+[list.join(' · '),...notes].join('<br>')+'</p>';
    if (!rows.length) return '<details><summary>'+(it?'Un incrocio uguale per tutti: nessuno va bene':'No shared crossover')+'</summary>'+info+'</details>';
    return `<details><summary>${it?'Prima stima, senza rifare il calcolo':'Initial estimates before recalculation'}</summary>
      <p class="note">${it?
      'Più basso è il punteggio, più i bassi sono uguali e lisci. È una stima veloce: per scegliere usa il confronto qui sopra.':
      'Average and worst group score, lower is better. Uses the current alignment only.'}</p>
      ${graph(rows,it)}${info}
      <table class="peqt"><thead><tr><th>Hz</th><th>${it?'Media':'Avg'}</th><th>Max</th><th>½ (${it?'Media':'Avg'} + Max)</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><th>${r.hz}</th><td>${r.mean.toFixed(2)}</td><td>${r.worst.toFixed(2)}</td><td>${r.cost.toFixed(2)}</td></tr>`).join('')}</tbody></table></details>`;
  }
  return {nextPlan,plans,assign,decision,comparison,groupDetails,loadDetails,panelFor,run,stop,rank,inspect,apply,canUndo,undo,panel};
})();
if (typeof module!=='undefined') module.exports=RCXover;
