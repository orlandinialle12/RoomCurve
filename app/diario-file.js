'use strict';
/* RoomCurve - registro degli errori su disco e «cosa stavo facendo» (solo Node: programma e server leggero).
   - registro/diario-AAAA-MM-GG.jsonl: una riga per errore, con gli ultimi passaggi. Leggero: al massimo 1 MB al giorno, 14 giorni.
   - in-corso.json: c'è solo mentre il programma lavora. Se alla riapertura c'è ancora, vuol dire che si è chiuso male e si sa facendo che cosa.
   Niente dati privati: percorsi con il nome dell'utente, indirizzi e codici si tolgono prima di scrivere.
   RoomCurve - error diary on disk and "what I was doing" marker. No private data. */
const fs = require('fs'), path = require('path');
const MAX = 1024 * 1024, GIORNI = 14;
// toglie nome dell'utente dai percorsi, e-mail, codici e indirizzi di rete
function pulito(s) {
  return String(s == null ? '' : s)
    .replace(/([A-Za-z]:[\\/]+Users[\\/]+|\/home\/|\/Users\/)[^\\/\s:"']+/gi, '$1…')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '…@…')
    .replace(/([?&](?:k|key|token|code)=)[^&\s"']+/gi, '$1…')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, m => /^(127\.0\.0\.1|0\.0\.0\.0)$/.test(m) ? m : '…');
}
function pulisci(o, n) {
  n = n || 0; if (n > 6) return null;
  if (typeof o === 'string') return pulito(o).slice(0, 1500);
  if (typeof o === 'number') return Number.isFinite(o) ? o : String(o);
  if (o == null || typeof o === 'boolean') return o;
  if (Array.isArray(o)) return o.slice(0, 60).map(x => pulisci(x, n + 1));
  if (typeof o === 'object') { const r = {}; for (const k of Object.keys(o).slice(0, 60)) r[k] = pulisci(o[k], n + 1); return r; }
  return null;
}
module.exports = function (opt) {
  const cart = () => path.join(opt.dir(), 'registro'), segno = () => path.join(opt.dir(), 'in-corso.json');
  const base = () => ({ t: new Date().toISOString(), v: opt.version, os: opt.os() });
  let prima = null, letto = false;
  function scrivi(o) {
    try {
      const d = cart(), f = path.join(d, 'diario-' + new Date().toISOString().slice(0, 10) + '.jsonl'); fs.mkdirSync(d, { recursive: true });
      let n = 0; try { n = fs.statSync(f).size; } catch (e) {} if (n > MAX) return false;
      if (!n) for (const x of fs.readdirSync(d)) { const m = /^diario-(\d{4}-\d\d-\d\d)\.jsonl$/.exec(x); if (m && Date.now() - Date.parse(m[1]) > GIORNI * 864e5) try { fs.unlinkSync(path.join(d, x)); } catch (e) {} }
      fs.appendFileSync(f, JSON.stringify({ ...base(), ...pulisci(o) }) + '\n'); return true;
    } catch (e) { return false; }
  }
  function inCorso(o) { try { if (!o) fs.rmSync(segno(), { force: true }); else { fs.mkdirSync(opt.dir(), { recursive: true }); fs.writeFileSync(segno(), JSON.stringify({ ...base(), ...pulisci(o) })); } return true; } catch (e) { return false; } }
  // com'è finita l'ultima volta: si legge una volta sola, poi il segno si toglie
  function avvio() { if (letto) return prima; letto = true; try { prima = JSON.parse(fs.readFileSync(segno(), 'utf8')); } catch (e) { prima = null; } if (prima && typeof prima === 'object') scrivi({ k: 'blocco', cod: prima.cod || 'RC-BLO-03', cosa: prima.cosa, vista: prima.vista, passi: prima.passi }); else prima = null; inCorso(null); return prima; }
  function blocco(cod, stato) { prima = { ...base(), ...pulisci(stato || {}), cod }; letto = true; scrivi({ k: 'blocco', ...pulisci(stato || {}), cod }); }
  function ultimo() { const p = avvio(); prima = null; return p; }
  function righe(n) { try { const d = cart(), L = []; for (const f of fs.readdirSync(d).filter(x => /^diario-.*\.jsonl$/.test(x)).sort().slice(-5)) for (const r of fs.readFileSync(path.join(d, f), 'utf8').split('\n')) if (r) try { L.push(JSON.parse(r)); } catch (e) {} return L.slice(-(n || 80)); } catch (e) { return []; } }
  return { scrivi, inCorso, avvio, blocco, ultimo, righe, pulito };
};
module.exports.pulito = pulito; module.exports.pulisci = pulisci;
