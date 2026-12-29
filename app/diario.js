/* RoomCurve - registro degli errori e ripartenza dopo un blocco (parte nella finestra).
   Sempre acceso e leggero: tiene gli ultimi passaggi in memoria e scrive su disco solo quando qualcosa va storto.
   Ogni errore ha un codice (RC-…): basta dire quello per capirsi. Niente audio, niente nomi di file, niente testi scritti dall'utente.
   RoomCurve - always-on, light error diary with codes, and recovery after a freeze or a crash. */
(function (root, make) { const m = make(root); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCDiario = m; })(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const X = () => root.cabina || {}, A = () => root.__app || {}, doc = root.document, MAX = 40;
  const passi = []; let info = null, doing = '', file = null, ultimo = null, errori = 0;
  const vista = () => { const D = A().D, h = String(root.location && root.location.hash || '').replace('#', '') || 'avvio'; return h === 'calibrazione' && D && D.calib ? h + ':' + (D.calib.step || '') : h; };
  const ora = () => new Date().toISOString().slice(11, 19);
  const manda = (n, o) => { try { const f = X()[n]; const r = f && f(o); if (r && r.catch) r.catch(() => {}); return r; } catch (e) { return null; } };
  function passo(t) { const s = ora() + ' ' + String(t).slice(0, 90); if (passi.length && passi[passi.length - 1].slice(9) === s.slice(9)) return; passi.push(s); if (passi.length > MAX) passi.shift(); }
  // schede scelte e collegamento: i nomi delle schede audio servono per capire, non dicono chi sei
  function audio() { const D = A().D, E = A().E || {}; if (!D) return null; const e = D.eng || {}, st = E.st || {}; return { motore: e.kind || '', collegamento: e.mode || '', ingresso: e.inName || '', uscita: e.outName || '', asio: e.asio || '', impianto: D.dsp && D.dsp.layout || '', acceso: !!E.running, frequenza: st.rate || st.sampleRate || (st.output && st.output.rate) || null, microfono: D.calib && D.calib.mics && D.calib.mics[0] && D.calib.mics[0].label || '' }; }
  /* ---------- codici ---------- */
  const COD = [
    [/calcol|ricalcol/i, 'RC-CAL-01'], [/aggiorn/i, 'RC-AGG-01'], [/esport|copiando|mandando le misure|sto salvando (le misure|il progetto|l'immagine)/i, 'RC-ESP-01'], [/salvando|ripristin/i, 'RC-SAL-01'],
    [/misur|registr/i, 'RC-MIS-01'], [/leggendo|aprendo|riaprendo/i, 'RC-FILE-10'], [/motore|audio|scheda/i, 'RC-AUD-01'], [/schermata/i, 'RC-SCH-01']];
  const AUD = [[/occupat|in uso|exclusive|esclusiv|already/i, 'RC-AUD-02'], [/non trovat|scollegat|not found|manca/i, 'RC-AUD-03'], [/canali|channels|formato|format|frequenza/i, 'RC-AUD-04'], [/camilla/i, 'RC-AUD-05']];
  const MIS = [[/microfono|autorizz|permess|notallowed/i, 'RC-MIS-02'], [/interrott|campion|salto|frame|transport|tempo della scheda/i, 'RC-MIS-03'], [/silenzio|non sente|debole|rumor/i, 'RC-MIS-04'], [/forte|satur|clip/i, 'RC-MIS-05']];
  function codice(cosa, msg, dato) { if (dato) return dato; const c = (COD.find(x => x[0].test(cosa || '')) || [0, ''])[1] || (COD.find(x => x[0].test(msg || '')) || [0, 'RC-GEN-01'])[1]; const t = c.startsWith('RC-AUD') ? AUD : c.startsWith('RC-MIS') ? MIS : null; const s = t && t.find(x => x[0].test(msg || '')); return s ? s[1] : c; }
  // un errore: codice, contesto e ultimi passaggi. Lo stesso errore ripetuto non riempie il registro
  let ripe = '', nRipe = 0;
  function errore(cosa, err, dato) {
    const msg = String(err && err.message || err || ''), cod = codice(cosa, msg, dato && dato.cod), riga = String(err && err.stack || '').split('\n').slice(0, 5).join(' | ').replace(/(file|http):\/\/[^\s)]*\/app\//g, '');
    const o = { k: 'errore', cod, cosa: String(cosa || '').slice(0, 120), msg: msg.slice(0, 300), vista: vista(), azione: passi[passi.length - 1] || '', passi: passi.slice(-20), audio: audio(), ...(file ? { file } : {}), ...(dato && dato.dove ? { dove: dato.dove } : {}), ...(riga ? { riga } : {}) };
    ultimo = { t: new Date().toISOString(), v: info && info.version, os: info && (info.os || info.platform), ...o }; errori++;
    const id = cod + msg; if (id === ripe && ++nRipe > 3) return ultimo; if (id !== ripe) { ripe = id; nRipe = 1; }
    manda('diario', o); return ultimo;
  }
  function inizio(cosa) { doing = String(cosa || ''); passo(doing); manda('inCorso', { cosa: doing, vista: vista(), passi: passi.slice(-20), audio: audio(), ...(file ? { file } : {}) }); }
  function fine() { if (!doing) return; doing = ''; manda('inCorso', null); }
  function suFile(f) { file = f ? { tipo: String(f.tipo || ''), est: String(f.est || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10), byte: +f.byte || 0 } : null; if (file) { passo('file ' + file.tipo + ' .' + file.est + ' ' + Math.round(file.byte / 1024) + ' KB'); if (doing) inizio(doing); } }
  /* ---------- testo da copiare e pacchetto ---------- */
  function testo(e) { e = e || ultimo; if (!e) return ''; const a = e.audio || {}; return ['RoomCurve ' + (e.v || (info && info.version) || '') + ' · ' + (e.os || (info && (info.os || info.platform)) || ''), 'Codice: ' + (e.cod || ''), 'Quando: ' + (e.t || ''), 'Stava facendo: ' + (e.cosa || '—'), ...(e.msg ? ['Errore: ' + e.msg] : []), ...(e.dove && e.dove.length ? ['Parte del file: ' + e.dove.join('; ')] : []), 'Schermata: ' + (e.vista || ''), ...(e.file ? ['File: ' + e.file.tipo + ' .' + e.file.est + ', ' + Math.round(e.file.byte / 1024) + ' KB'] : []), 'Audio: ' + [a.collegamento, a.ingresso && 'da ' + a.ingresso, a.uscita && 'a ' + a.uscita, a.impianto, a.acceso ? 'acceso' : 'fermo'].filter(Boolean).join(' · '), 'Ultimi passaggi:', ...(e.passi || []).slice(-12).map(x => '  ' + x)].join('\n'); }
  async function copia(e) { const t = testo(e); if (!t) return false; let ok = false; try { if (X().clipboardWriteText) { await X().clipboardWriteText(t); ok = true; } } catch (x) {} if (!ok) try { await root.navigator.clipboard.writeText(t); ok = true; } catch (x) {} if (A().toast) A().toast(ok ? 'Errore copiato: incollalo nel messaggio' : 'Non riesco a copiare: usa «Salva pacchetto debug»'); return ok; }
  // impostazioni tecniche: numeri e scelte, senza nomi dei banchi e delle curve e senza codici dei dispositivi
  const senza = (o, n) => { n = n || 0; if (o == null || typeof o !== 'object') return typeof o === 'string' ? o.slice(0, 80) : o; if (n > 7) return null; if (Array.isArray(o)) return o.length > 400 ? '[' + o.length + ' valori]' : o.map(x => senza(x, n + 1)); const r = {}; for (const k of Object.keys(o)) { if (/^(name|nome|label|slotNames|deviceId|mic|comment|note|myCurves|history|backups|key|token|path|remote|groupId)$/i.test(k)) continue; r[k] = senza(o[k], n + 1); } return r; };
  const formaMisure = m => { if (!m || !Array.isArray(m.positions)) return null; return { v: m.v, fs: m.fs, layout: m.layout, arr: m.arr, punti: m.positions.map(p => p && p.ch ? Object.fromEntries(Object.entries(p.ch).map(([k, x]) => [k, x ? { n: Array.isArray(x.mag) ? x.mag.length : null, nonNumeri: Array.isArray(x.mag) ? x.mag.filter(v => !Number.isFinite(v)).length : null, segnale: x.snr, ir: x.ir ? String(x.ir).length : 0 } : null])) : p ? 'rovinato' : null) }; };
  async function pacchetto(blocco) {
    let righe = [], app = info; try { app = await X().appInfo(); } catch (e) {} try { righe = (await X().diarioLeggi(80)) || []; } catch (e) {}
    const D = A().D || {}, E = A().E || {}, M = root.__calM && root.__calM();
    // le misure più recenti, con la causa: la prima cosa da guardare se il rumore strappa o un punto non si salva
    const L = root.RCDiaMis ? root.RCDiaMis.tutte().slice(-20).reverse() : [], scart = L.find(x => x.esito === 'scartato');
    return { type: 'roomcurve-debug', v: 1, date: new Date().toISOString(), app: { version: app && app.version, os: app && (app.os || app.platform), arch: app && app.arch, headless: !!(app && app.headless), lingua: root.RC_LANG || '' }, causaUltimoPuntoScartato: scart ? { quando: scart.quando, cosa: scart.cosa, motivo: scart.motivo || '', causa: scart.causa, strappoVero: scart.strappoVero } : null, registroMisure: L, ultimoErrore: blocco || ultimo, passi: passi.slice(), audio: audio(), motore: { acceso: !!E.running, stato: senza(E.st), errore: E.err || '', schede: (E.devs || []).map(d => ({ nome: d.name, canali: d.ch, frequenza: d.rate })), asio: E.asio || [] }, impostazioni: { eng: { kind: D.eng && D.eng.kind, mode: D.eng && D.eng.mode, bits: D.eng && D.eng.bits }, dsp: D.dsp ? { layout: D.dsp.layout, on: D.dsp.on, banchi: (D.dsp.presets || []).length, inUso: senza((D.dsp.presets || []).find(p => p.id === D.dsp.cur)) } : null, calib: senza(D.calib) }, misure: formaMisure(M), registro: righe };
  }
  async function salva(blocco) { try { const p = await pacchetto(blocco), ok = await X().saveText('roomcurve-debug-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(p, null, 1)); if (ok && A().toast) A().toast('Pacchetto debug salvato: mandalo a chi ti aiuta'); return ok; } catch (e) { if (A().toast) A().toast('Errore: ' + (e && e.message || e)); return false; } }
  /* ---------- ripartenza ---------- */
  let attesa = null, pronto = Promise.resolve();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function avvia() {
    if (!X().ultimoBlocco) { try { Promise.resolve(X().appInfo && X().appInfo()).then(i => { info = i; }).catch(() => {}); } catch (e) {} return pronto; }
    pronto = (async () => { try { info = await X().appInfo(); } catch (e) {} let b = null; try { b = X().ultimoBlocco ? await X().ultimoBlocco() : null; } catch (e) {} if (b && (b.cosa || b.cod)) { attesa = b; if (!ultimo) ultimo = b; } })();
    return pronto;
  }
  // la finestra dopo un blocco: finché non si sceglie, il file e le misure di prima non si riaprono
  function mostra() {
    if (!attesa || !doc) return false; const m = doc.querySelector('#modal'), b = doc.querySelector('#mbox'); if (!m || !b) return false;
    const tr = root.RC_tr || (x => x), c0 = attesa.cosa ? attesa.cosa.replace(/…$/, '') : '', c = root.RC_LANG && root.RC_LANG !== 'it' ? tr(c0 + '…').replace(/…$/, '') : c0.replace(/^Sto\s+/, '');
    b.innerHTML = `<h3>L'ultima volta RoomCurve si è bloccato</h3><p>${c ? `<span>Stava facendo questo:</span> <b>${esc(c)}</b>.` : '<span>Si è chiuso all\'improvviso.</span>'} <span>I banchi salvati ci sono ancora.</span></p>${attesa.file ? `<p class="note">File: ${esc(tr(attesa.file.tipo))} .${esc(attesa.file.est)}, ${Math.round((attesa.file.byte || 0) / 1024)} KB</p>` : ''}<p class="note">Codice <b data-no-i18n>${esc(attesa.cod || 'RC-BLO-03')}</b></p>
     <div class="rcblo"><button class="big" data-rd="senza">Riapri senza caricare il file</button><button data-rd="copia">Copia errore</button><button data-rd="pacco">Salva pacchetto debug</button><button data-rd="aiuto">Apri Aiuto</button><button class="sm" data-rd="riprova">Riprova con lo stesso file</button></div>`;
    m.classList.remove('welcome'); m.classList.add('fermo'); m.hidden = false; const p = b.querySelector('[data-rd="senza"]'); if (p) p.focus(); return true;
  }
  const chiudi = () => { const m = doc.querySelector('#modal'); if (m) { m.hidden = true; m.classList.remove('fermo'); } };
  async function scegli(k) {
    const b = attesa; if (k === 'copia') return copia(b); if (k === 'pacco') return salva(b);
    attesa = null; chiudi(); if (k === 'senza' || k === 'aiuto') { if (root.__calSenza) await root.__calSenza(); } else if (root.__calRefresh) root.__calRefresh();
    if (k === 'aiuto' && root.RCAiuto && root.RCAiuto.apri) root.RCAiuto.apri((root.RC_tr || (x => x))('RoomCurve si è bloccato'));
  }
  /* ---------- ascolto degli errori non previsti e degli ultimi passaggi ---------- */
  if (root.addEventListener && doc) {
    root.addEventListener('error', e => { if (e && (e.error || e.message)) errore('schermata ' + vista(), e.error || e.message, { cod: 'RC-GEN-01' }); });
    root.addEventListener('unhandledrejection', e => errore('schermata ' + vista(), e && e.reason, { cod: 'RC-GEN-02' }));
    root.addEventListener('hashchange', () => passo('pagina ' + vista()));
    root.addEventListener('pagehide', fine);   // chiusa o ricaricata apposta: non è un blocco
    doc.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-c],[data-a],[data-d],[data-s],[data-rd],[data-vai]'); if (!b) return; const d = b.dataset; passo('premuto ' + (d.c || d.a || d.d || d.s || d.rd || d.vai || '') + (d.c === 'step' && d.s ? ' ' + d.s : '')); if (d.rd) scegli(d.rd); }, true);
  }
  return { passo, errore, inizio, fine, suFile, testo, copia, pacchetto, salva, avvia, mostra, scegli, codice, get pronto() { return pronto; }, get attesa() { return attesa; }, get ultimo() { return ultimo; }, get quanti() { return errori; }, get passi() { return passi.slice(); } };
});
