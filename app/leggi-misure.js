/* RoomCurve - controllo dei file di misure e dei progetti prima di usarli.
   Un file rovinato o incompleto non deve mai bloccare il programma: qui si scartano solo i pezzi che non si possono leggere e si dice quali.
   Un file buono torna indietro identico, senza cambiare un numero.
   RoomCurve - checks measurement and project files before using them: only the parts that cannot be read are dropped, and named. A good file comes back untouched. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCMisure = m; })(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const ogg = o => !!o && typeof o === 'object' && !Array.isArray(o);
  // n = 0: controllo largo, per le misure già salvate su questo PC (si scarta solo ciò che farebbe fermare il programma, senza toccare altro)
  const numeri = (a, n) => Array.isArray(a) && (n ? a.length === n && a.every(v => typeof v === 'number' && Number.isFinite(v)) : a.length > 0);
  const canale = k => /^\d+$/.test(k) && +k < 16;
  // una cassa in un punto: serve la curva completa; tempi e risposta all'impulso si usano solo se sono buoni
  function cassa(x, n) {
    if (!ogg(x) || !numeri(x.mag, n)) return null;
    const via = []; if (x.arr != null && !Number.isFinite(x.arr)) via.push('arr'); if (x.ir != null && typeof x.ir !== 'string') via.push('ir');
    if ((x.re != null || x.im != null) && !(numeri(x.re, n) && numeri(x.im, n))) via.push('re', 'im');
    if (!via.length) return x; const y = { ...x }; for (const k of via) delete y[k]; return y;
  }
  /* m: misure (o progetto con le misure dentro); n: quanti valori ha ogni curva.
     Torna {m, scarti:[{p:punto, k:canale o null}]} oppure null se non c'è niente da usare. */
  function pulisci(j, n) {
    const m = ogg(j) && j.positions ? j : ogg(j) && ogg(j.misure) ? j.misure : null; if (!m || !m.positions || typeof m.positions !== 'object') return null;
    let P = m.positions, nuovo = false; const scarti = [];
    if (!Array.isArray(P)) { const a = []; for (const k of Object.keys(P)) if (/^\d+$/.test(k) && +k < 64) a[+k] = P[k]; P = Array.from(a, x => x == null ? null : x); nuovo = true; }
    const Q = P.map((p, i) => {
      if (p == null) return p; if (!ogg(p) || !ogg(p.ch)) { scarti.push({ p: i, k: null }); return null; }
      let cam = false; const ch = {}; for (const k of Object.keys(p.ch)) { const x = canale(k) ? cassa(p.ch[k], n) : null; if (x) { ch[k] = x; if (x !== p.ch[k]) cam = true; } else { scarti.push({ p: i, k: canale(k) ? +k : null }); cam = true; } }
      if (!Object.keys(ch).length) { if (!cam) scarti.push({ p: i, k: null }); return null; } return cam ? { ...p, ch } : p;
    });
    if (!Q.some(Boolean)) return null;
    if (Q.some((p, i) => p !== P[i])) nuovo = true;
    const fsOk = !n || Number.isFinite(m.fs) && m.fs >= 8000 && m.fs <= 384000, extra = ['verify', 'vbass'].filter(k => m[k] != null && !ogg(m[k]));
    if (m.verify != null && ogg(m.verify) && (!ogg(m.verify.ch) || Object.values(m.verify.ch).some(x => !cassa(x, n)))) extra.push('verify');
    if (ogg(m.vbass) && Object.values(m.vbass).some(x => !ogg(x) || !numeri(x.mag, n))) extra.push('vbass');
    if (!nuovo && fsOk && !extra.length) return { m, scarti };
    const o = { ...m, positions: Q }; if (!fsOk) o.fs = 48000; for (const k of extra) delete o[k]; return { m: o, scarti };
  }
  /* ---------- controllo completo prima di aprire un file ----------
     Ogni cosa che non va ha un codice e il punto preciso del file. Torna {err:{cod,t,dove}, m, scarti, parti}: con err non si cambia niente.
     parti = true quando il resto del file è buono e si può scegliere di usare solo quello. */
  const COD = { tipo: 'RC-FILE-01', nuovo: 'RC-FILE-02', canali: 'RC-FILE-03', freq: 'RC-FILE-04', numeri: 'RC-FILE-05', grande: 'RC-FILE-06', manca: 'RC-FILE-07', tronco: 'RC-FILE-08', calcolo: 'RC-FILE-09' };
  const TESTI = { 'RC-FILE-01': 'Il file non è di RoomCurve, o non è del tipo giusto per questo pulsante', 'RC-FILE-02': 'Il file è fatto con una versione più nuova: aggiorna RoomCurve', 'RC-FILE-03': 'Il file ha canali che non esistono', 'RC-FILE-04': 'Il file ha frequenze sbagliate', 'RC-FILE-05': 'Il file ha numeri impossibili', 'RC-FILE-06': 'Il file è troppo grande', 'RC-FILE-07': 'Nel file mancano delle parti', 'RC-FILE-08': 'Il file è tronco o rovinato: fattelo mandare di nuovo', 'RC-FILE-09': 'Il calcolo con questo file non riesce' };
  const MAX_TESTO = 150 * 1024 * 1024, NOMI = { 0: 'L', 1: 'R', 2: 'C', 3: 'Sub', 4: 'Ls', 5: 'Rs', 6: 'Lr', 7: 'Rr' }, nome = k => NOMI[k] || (canale(k) ? 'Sub ' + (+k - 6) : 'canale ' + String(k).slice(0, 12));
  const errore = (cod, dove) => ({ cod, t: TESTI[cod], dove: dove || [] });
  // testo → oggetto, dicendo se è tronco, se non è un file nostro o se ha numeri che non esistono
  function apri(testo, info) {
    if (info && info.grande || typeof testo === 'string' && testo.length > MAX_TESTO) return { err: errore(COD.grande) };
    const t = String(testo || '').replace(/^\uFEFF/, '').trim(); if (!t) return { err: errore(COD.manca, ['il file è vuoto']) };
    try { const j = JSON.parse(t); return ogg(j) ? { j } : { err: errore(COD.tipo) }; } catch (e) {
      if (t[0] !== '{') return { err: errore(COD.tipo) }; if (/[:,[]\s*-?(NaN|Infinity)\b/.test(t)) return { err: errore(COD.numeri) }; return { err: errore(COD.tronco) }; }
  }
  // quanti valori sbagliati ha una lista di numeri
  const male = (a, lim) => { let n = 0; for (const v of a) if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > lim) n++; return n; };
  function esaminaMisure(j, n, passo) {
    const m = ogg(j) && j.positions ? j : ogg(j) && ogg(j.misure) ? j.misure : null; if (!m) return { err: errore(COD.tipo) };
    if (Number.isFinite(m.v) && m.v > 2) return { err: errore(COD.nuovo) };
    if (typeof m.positions !== 'object') return { err: errore(COD.manca, ['punti misurati']) };
    const P = Array.isArray(m.positions) ? m.positions : Object.values(m.positions), dove = []; let cod = '', buoni = 0; const no = (c, d) => { if (!cod) cod = c; dove.push(d); };
    if (P.length > 64) no(COD.grande, P.length + ' punti'); if (m.fs != null && !(Number.isFinite(m.fs) && m.fs >= 8000 && m.fs <= 384000)) no(COD.freq, 'frequenza della scheda');
    P.slice(0, 64).forEach((p, i) => { if (passo) passo(i, P.length); if (p == null) return; const d = 'punto ' + (i + 1); if (!ogg(p) || !ogg(p.ch)) return no(COD.manca, d); const ks = Object.keys(p.ch); if (!ks.length) return;
      for (const k of ks) { const x = p.ch[k], q = d + ', ' + nome(k); if (!canale(k)) { no(COD.canali, q); continue; } if (!ogg(x) || !Array.isArray(x.mag)) { no(COD.manca, q); continue; }
        if (x.mag.length !== n) { no(COD.freq, q); continue; } if (male(x.mag, 400)) { no(COD.numeri, q); continue; }
        if ((x.re != null || x.im != null) && !(Array.isArray(x.re) && Array.isArray(x.im) && x.re.length === n && x.im.length === n && !male(x.re, 1e6) && !male(x.im, 1e6))) { no(COD.numeri, q); continue; }
        if (x.arr != null && !(Number.isFinite(x.arr) && Math.abs(x.arr) < 60)) { no(COD.numeri, q + ' (tempo)'); continue; }
        if (x.ir != null) { const e = provaIr(x.ir); if (e) { no(e, q + ' (risposta nel tempo)'); continue; } } buoni++; } });
    if (!buoni && !cod) return { err: errore(COD.manca, ['punti misurati']) };
    const r = pulisci(m, n); if (cod) { if (r) togliIr(r.m); return { err: errore(cod, dove), m: r && r.m, scarti: r ? r.scarti : [], parti: !!r }; }
    return { m: r.m, scarti: [] };
  }
  // risposta nel tempo: testo base64 di numeri a 32 bit (o con «q:» davanti per il formato compatto): si guarda se è intera e senza numeri impossibili
  let leggiIr = null; const conIr = f => { leggiIr = f; };
  function provaIr(s) { if (typeof s !== 'string') return COD.manca; if (s.length > 4e6) return COD.grande; if (!leggiIr) return ''; let a; try { a = leggiIr(s); } catch (e) { return COD.tronco; } if (!a || !a.length) return s.length ? COD.tronco : ''; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]) || Math.abs(a[i]) > 1e6) return COD.numeri; return ''; }
  function togliIr(m) { for (const p of m.positions || []) if (p) for (const k of Object.keys(p.ch)) if (p.ch[k].ir != null && provaIr(p.ch[k].ir)) { const y = { ...p.ch[k] }; delete y.ir; p.ch = { ...p.ch, [k]: y }; } }
  // filtri salvati dentro un preset: numeri possibili, FIR interi
  function esaminaFiltri(L, firs, passo) {
    const dove = []; let cod = ''; const no = (c, d) => { if (!cod) cod = c; if (!dove.includes(d)) dove.push(d); }, num = (v, a, b) => v == null || typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
    L.forEach((p, i) => { if (passo) passo(i, L.length); const d = 'filtro ' + (i + 1); if (!ogg(p) || typeof p.id !== 'string' || !p.id) return no(COD.manca, d); if (p.ch != null && !Array.isArray(p.ch)) return no(COD.manca, d);
      (p.ch || []).slice(0, 32).forEach((c, k) => { if (c == null || typeof c !== 'object') return; const q = d + ', ' + nome(k); if (!num(c.gain, -200, 60) || !num(c.trim, -200, 60)) no(COD.numeri, q + ' (livello)'); if (!num(c.delay, -5, 5000)) no(COD.numeri, q + ' (ritardo)');
        for (const f of Array.isArray(c.peq) ? c.peq : []) if (!ogg(f) || !num(f.f, .1, 200000) || !num(f.q, 1e-3, 1000) || !num(f.g, -200, 100)) { no(ogg(f) && !num(f.f, .1, 200000) ? COD.freq : COD.numeri, q + ' (filtri)'); break; } });
      const F = firs && firs[p.id]; if (F != null) { if (!Array.isArray(F)) return no(COD.manca, d + ' (FIR)'); F.forEach((s, k) => { if (s == null) return; const e = provaIr(s); if (e) no(e, d + ', ' + nome(k) + ' (FIR)'); }); } });
    return cod ? errore(cod, dove) : null;
  }
  // tipo: 'misure' | 'progetto' | 'preset' | 'config'
  function esamina(testo, info, passo) {
    const tipo = info.tipo, a = apri(testo, info); if (a.err) return a; const j = a.j, n = info.n;
    if (tipo === 'misure') { const r = esaminaMisure(j, n, passo); return { ...r }; }
    if (tipo === 'progetto') { if (!/^roomcurve-project$/.test(j.type)) return { err: errore(COD.tipo) }; if (Number.isFinite(j.v) && j.v > 2) return { err: errore(COD.nuovo) }; if (j.calib != null && !ogg(j.calib)) return { err: errore(COD.manca, ['impostazioni']) };
      if (j.misure == null) return { m: null, calib: j.calib || {}, scarti: [] }; return { ...esaminaMisure(j, n, passo), calib: j.calib || {} }; }
    if (tipo === 'preset') { if (j.type !== 'roomcurve-preset') return { err: errore(COD.tipo) }; if (Number.isFinite(j.v) && j.v > 1) return { err: errore(COD.nuovo) }; if (!ogg(j.dsp) || !Array.isArray(j.dsp.presets) || !j.dsp.presets.length) return { err: errore(COD.manca, ['filtri']) };
      const e = esaminaFiltri(j.dsp.presets, j.firs, passo); if (e) return { err: e }; if (j.misure != null) { const r = esaminaMisure(j.misure, n, passo); if (r.err) return { err: r.err, j: { ...j, misure: undefined }, parti: true }; } return { j }; }
    if (tipo === 'config') { if (!ogg(j.dsp) || j.type) return { err: errore(COD.tipo) }; if (j.dsp.presets != null && !Array.isArray(j.dsp.presets)) return { err: errore(COD.manca, ['filtri']) }; const e = esaminaFiltri(j.dsp.presets || [], null, passo); return e ? { err: e } : { j }; }
    return { err: errore(COD.tipo) };
  }
  /* impostazioni di un progetto: quelle di chi lo apre restano sue (microfono, banchi salvati, guida), e i valori che non si capiscono si tolgono:
     il programma rimette quelli di serie. Your own microphone, banks and guide stay yours. */
  const MIE = ['mics', 'mic', 'slots', 'slotNames', 'seen', 'classic', 'timer', 'autoPt', 'level', 'volRead', 'saveTo'];
  const TIPI = { groups: ogg, bm: ogg, art: ogg, subs: ogg, chGain: ogg, bmx: ogg, slots: Array.isArray, excl: Array.isArray, maxBoost: Number.isFinite, maxCut: Number.isFinite, limit: Number.isFinite, subOffset: Number.isFinite, bassTrim: Number.isFinite, firstWeight: Number.isFinite, fMix: Number.isFinite, pre: Number.isFinite, cur: Number.isFinite, fmin: Number.isFinite, fmax: Number.isFinite, arr: x => typeof x === 'string', mode: x => typeof x === 'string', step: x => typeof x === 'string' };
  const punti = p => Array.isArray(p) && p.length > 1 && p.every(q => ogg(q) && Number.isFinite(q.f) && q.f > 0 && Number.isFinite(q.db));
  function calib(mia, sua) {
    const o = {}; if (ogg(sua)) for (const k of Object.keys(sua)) { if (MIE.includes(k)) continue; const v = sua[k], t = TIPI[k]; if (t && v != null && !t(v)) continue; o[k] = v; }
    if (o.groups) { const g = {}; for (const [k, x] of Object.entries(o.groups)) if (ogg(x)) { const y = { ...x }; if (y.pts != null && !punti(y.pts)) delete y.pts; if (y.base != null && typeof y.base !== 'string') delete y.base; for (const q of ['lo', 'hi']) if (y[q] != null && !Number.isFinite(y[q])) y[q] = null; g[k] = y; } o.groups = g; }
    if (o.subs) o.subs = { ...o.subs, n: Number.isFinite(o.subs.n) ? Math.max(1, Math.min(8, Math.round(o.subs.n))) : 1, out: Array.isArray(o.subs.out) ? o.subs.out : [] };
    for (const k of MIE) if (mia && mia[k] !== undefined) o[k] = mia[k]; return o;
  }
  return { pulisci, calib, MIE, esamina, apri, conIr, COD, TESTI, errore };
});
