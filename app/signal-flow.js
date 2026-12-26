// Logical peaks before port clipping. No playback or configuration commands.
(function () {
  'use strict';
  const labels = ['L','R','C','LFE','Ls','Rs','Lb','Rb','Sub 2','Sub 3','Sub 4','Sub 5','Sub 6'];
  function routes(map, peaks) {
    return map.map((k, i) => {
      const valid = Number.isInteger(k) && k >= 0 && k < labels.length;
      const x = valid ? peaks?.[k] : null;
      return { port:i+1, name:valid ? labels[k] : '—', duplicate:valid && map.indexOf(k)!==i,
        db:Number.isFinite(x) && x >= 0 ? 20*Math.log10(x) : null };
    });
  }
  if (typeof module === 'object' && module.exports) { module.exports = routes; return }
  const panel = document.getElementById('signalFlow'), box = panel.querySelector('section');
  const T = (en,it,de) => ({it,de})[window.RC_LANG] || en;
  let hold=[], previous='', timer, last, age=0;
  function render() {
    if (!panel.open || !panel.getClientRects().length) return;
    const a=window.__app, e=a?.E, st=e?.st, m=e?.m;
    if (!e?.running || !Array.isArray(st?.outputMap) || a.camMode()) {
      previous=''; hold=[]; box.textContent=T('Waiting for a native output map','In attesa della mappa del motore nativo','Warte auf native Ausgangsbelegung'); return;
    }
    if (m!==last) { last=m; age=Date.now() }
    const fresh=Date.now()-age<1600, map=st.outputMap, out=st.output;
    const key=JSON.stringify([out.name,out.rate,map,a.D.dsp.cur]);
    if (previous!==key) { previous=key; hold=[] }
    const rows=routes(map,fresh ? m?.flowPeaks || m?.outp : null);
    const esc=a.esc, fmt=x=>x==null?'—':x===-Infinity?'−∞':x.toFixed(1);
    const pct=x=>x==null?0:Math.max(0,Math.min(100,(x+60)*100/60));
    const state=a.D.mute?'MUTE':e.measuring?'TEST':a.D.dsp.on?'DSP':'BYPASS';
    const stage=(title,value)=>'<div><small>'+title+'</small><strong>'+esc(value)+'</strong></div>';
    box.innerHTML='<div class="sfPath">'+stage(T('Source','Sorgente','Quelle'),st.input.name)+
      stage(state+' · Master',a.D.vol+' dB')+stage(String(out.mode||'PCM').toUpperCase()+' · '+out.rate/1000+' kHz',out.name)+'</div>'+
      '<div class="sfLine sfHead"><span>OUT</span><span>CH</span><span><i>−60</i><i>−48</i><i>−36</i><i>−24</i><i>−12</i><i>0</i></span><span>dBFS</span><span>Hold</span></div>'+
      rows.map(({port,name,duplicate,db},i)=>{
        if(db!==null)hold[i]=Math.max(hold[i]??-Infinity,db);
        return '<div class="sfLine"><span>'+String(port).padStart(2,'0')+'</span><b>'+name+(duplicate?' ⚠':'')+'</b>'+
          '<div class="sfTrack"><i style="width:'+pct(db)+'%"></i><em style="left:'+pct(hold[i])+'%"></em></div><span>'+fmt(db)+'</span><span class="'+(hold[i]>=0?'sfHot':'')+'">'+fmt(hold[i])+'</span></div>';
      }).join('')+'<div class="sfInfo"><span>'+T('Latency','Latenza','Latenz')+' '+(fresh?m?.latencyMs??'—':'—')+' ms</span><span>Drift '+(fresh?m?.drift??'—':'—')+' ppm</span><span>Underruns '+(fresh?m?.under??'—':'—')+'</span></div>'+
      '<small>'+T('Mapped DSP peaks before output clipping. No acoustic measurement.','Picchi DSP prima del clipping, non pressione sonora.','DSP-Spitzen vor Begrenzung, kein Schalldruck.')+
      (rows.some(r=>r.duplicate)?T(' ⚠ Repeated route',' ⚠ Canale ripetuto',' ⚠ Doppelbelegung'):'')+'</small>';
  }
  panel.querySelector('button').onclick=()=>{hold=[];render()};
  panel.ontoggle=()=>{
    clearInterval(timer);
    if(panel.open){
      panel.querySelector('button').textContent=T('Reset hold','Azzera picchi','Spitzen zurücksetzen');
      render();timer=setInterval(render,200);
    } else { previous='';hold=[] }
  };
})();
