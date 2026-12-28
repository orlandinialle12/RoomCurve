/* RoomCurve - apertura di un file senza fermare la finestra: controllo e prova di calcolo in un lavoro a parte, avanzamento e «Annulla».
   Torna sempre un risultato: {annullato}, {err:{cod,t,dove}} oppure i dati pronti. Finché non è tutto valido non cambia niente.
   RoomCurve - opens files without freezing the window: progress, cancel, clear errors. */
(function (root) {
  'use strict';
  const LV = () => root.RCLavoro, DI = () => root.RCDiario, FASI = { leggo: 'Leggo il file…', controllo: 'Controllo il file…', provo: 'Provo il calcolo…' }, TEMPO = 120000;
  let ora = null, parti = null;
  // un compito nel lavoro separato. Se il lavoro separato non parte si fa qui, come prima
  function compito(msg, qui) {
    return new Promise(ok => {
      let w = null, t = 0; const fine = r => { clearTimeout(t); if (w) w.terminate(); w = null; ora = null; ok(r); };
      try { w = new Worker('carica-worker.js'); } catch (e) { w = null; }
      if (!w) { try { ok(qui()); } catch (e) { ok({ rotto: String(e && e.message || e) }); } return; }
      ora = () => fine({ annullato: true }); t = setTimeout(() => fine({ rotto: 'troppo lento' }), TEMPO);
      w.onmessage = ({ data }) => { if (data.fase) { LV().passo(FASI[data.fase], data.i || 0, data.n || 0); return; } fine(data.fatto || data); };
      w.onerror = e => { if (e.preventDefault) e.preventDefault(); if (/import|load|fetch|script/i.test(e.message || '')) { let r; try { r = qui(); } catch (x) { r = { rotto: String(x && x.message || x) }; } fine(r); } else fine({ rotto: e.message || '?' }); };
      w.postMessage(msg);
    });
  }
  const annulla = () => { if (ora) ora(); };
  const rotto = (r, cod) => r.rotto ? { err: RCMisure.errore(cod, []), msg: r.rotto } : r;
  async function leggi(f, tipo) {
    const info = { tipo, grande: !!f.grande, n: root.CinemaCal.GRID.length }; LV().fermabile(annulla);
    try { return rotto(await compito({ fai: 'leggi', testo: f.text, info }, () => { RCMisure.conIr(root.CinemaCal.irDec); return RCMisure.esamina(f.text, info); }), 'RC-FILE-08'); } finally { LV().fermabile(null); }
  }
  async function calcola(m, c) { LV().fermabile(annulla); try { return rotto(await compito({ fai: 'calcola', m, c }, () => ({ ok: true })), 'RC-FILE-09'); } finally { LV().fermabile(null); } }
  // file non aperto: che cosa non va, dove, il codice e i pulsanti
  function rifiuta(r, usa) {
    const e = r.err, D = (e.dove || []).slice(0, 4); parti = r.parti && usa ? usa : null; DI() && DI().errore('Sto aprendo un file', new Error(e.t + (r.msg ? ': ' + r.msg : '')), { cod: e.cod, dove: (e.dove || []).slice(0, 20) });
    LV().fatto({ bad: 1, t: 'File non aperto: non è cambiato niente', x: [], miss: [e.t].concat(D.length ? ['Parte che non va: ' + D.join(' · ') + ((e.dove || []).length > 4 ? '…' : '')] : [], ['Codice ' + e.cod]),
      btn: (parti ? '<button class="sm" data-lv="parti">Usa solo le parti buone</button>' : '') + '<button class="sm" data-lv="copia">Copia errore</button><button class="sm" data-lv="pacco">Salva pacchetto debug</button>' });
  }
  async function usaParti() { const f = parti; parti = null; if (f) await LV().run('Sto aprendo il file', f); }
  root.RCCarica = { leggi, calcola, rifiuta, usaParti, annulla, get attivo() { return !!ora; } };
})(window);
