/* RoomCurve - mai silenzio dopo un'azione. Ogni volta che il programma lavora (legge misure, calcola, salva, esporta) un riquadro, sempre
   nello stesso posto sopra il pulsante grande, dice «Sto…» e a che punto è; poi «Fatto: …», cosa manca e dove andare. Tutto resta anche nel registro.
   Qui ci sono solo testi: nessun calcolo e nessun dato per l'audio passa da qui.
   RoomCurve - never silent after an action: what it is doing, what it has done, what is missing, where to go next, and a log of everything. */
(function (root, make) { const m = make(root); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCLavoro = m; })(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  // azioni che lavorano: attributo -> nome -> cosa si legge mentre lavora
  const W = {
    c: { fromrewmdat: 'Sto leggendo le misure di REW', fromrewwav: 'Sto leggendo le misure di REW', fromrewapi: 'Sto leggendo le misure da REW', import: 'Sto leggendo le misure', calfile: 'Sto leggendo il file del microfono',
      toslot: 'Sto salvando la correzione', geosave: 'Sto salvando la correzione', reopen: 'Sto riaprendo la calibrazione', bkrest: 'Sto ripristinando la versione di prima', export: 'Sto esportando le misure', rew: 'Sto esportando per REW', rewba: 'Sto esportando per REW',
      torew: 'Sto mandando le misure a REW', expfilt: 'Sto esportando i filtri', expsigma: 'Sto esportando i filtri', psave: 'Sto salvando il progetto', pload: 'Sto aprendo il progetto', saveimg: 'Sto salvando l\'immagine', copyimg: 'Sto copiando l\'immagine', cvexp: 'Sto esportando la curva', cvimp: 'Sto leggendo la curva' },
    a: { 'cfg-exp': 'Sto esportando la configurazione', 'cfg-imp': 'Sto leggendo la configurazione', 'pr-exp-go': 'Sto esportando il preset', 'pr-imp': 'Sto leggendo il preset', 'cam-yml': 'Sto esportando la configurazione', 'help-pack': 'Sto preparando il pacchetto per l\'aiuto', 'ady-go': 'Sto scrivendo la curva nel file di Audyssey' },
    d: { 'p-exp': 'Sto esportando il preset', 'p-imp': 'Sto leggendo il file', 'f-rew': 'Sto leggendo i filtri' },
    s: { wav: 'Sto leggendo le misure di REW', mdat: 'Sto leggendo le misure di REW', mic: 'Sto leggendo il file del microfono', save: 'Sto salvando la correzione della cassa', exp: 'Sto esportando i filtri' }
  };
  const NO = 'Annullato: non è cambiato niente.', KEY = 'rc-registro', MAX = 200, OK_MS = 6000;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isPro = m => /…\s*$/.test(m);   // «Preparo i filtri…»: è un avanzamento, non un risultato
  let job = null, hideT = 0, tickT = 0, since = 0;
  const doc = root.document, $ = q => doc && doc.querySelector(q);
  /* ---------- registro ---------- */
  let mem = [];
  const load = () => { try { mem = JSON.parse(root.localStorage.getItem(KEY) || '[]'); } catch (e) {} if (!Array.isArray(mem)) mem = []; return mem; };
  function nota(t, x) { load(); mem.unshift({ d: Date.now(), t: String(t).slice(0, 300), ...(x && x.length ? { x: x.map(String).slice(0, 6) } : {}) }); mem.length = Math.min(mem.length, MAX); try { root.localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} try { root.cabina.log('[fatto] ' + t + (x && x.length ? ' | ' + x.join(' | ') : '')); } catch (e) {} }
  function registro() {
    const L = load(), m = $('#modal'), b = $('#mbox'); if (!m || !b) return; const lc = { en: 'en-GB', de: 'de-DE' }[root.RC_LANG] || 'it-IT', day = d => new Date(d).toLocaleDateString(lc, { day: 'numeric', month: 'long' }); let g = '';
    b.innerHTML = `<h3>Cosa ha fatto RoomCurve</h3><div class="regl">${L.length ? L.map(r => { const k = day(r.d), h = k !== g ? `<h4 data-no-i18n>${k}</h4>` : ''; g = k; return `${h}<div class="regr"><time data-no-i18n>${new Date(r.d).toLocaleTimeString(lc, { hour: '2-digit', minute: '2-digit' })}</time><div><span>${esc(r.t)}</span>${(r.x || []).map(x => `<small>${esc(x)}</small>`).join('')}</div></div>`; }).join('') : '<p class="note">Ancora niente: qui compare ogni misura, calcolo, salvataggio ed esportazione.</p>'}</div><div class="row" style="justify-content:flex-end;margin-bottom:0"><button class="big" data-a="news-ok">Chiudi</button></div>`;
    m.classList.remove('welcome'); m.hidden = false;
  }
  /* ---------- riquadro ---------- */
  function box() { let e = $('#lavoro'); if (!e && doc && doc.body) { e = doc.createElement('div'); e.id = 'lavoro'; e.hidden = true; e.setAttribute('role', 'status'); e.setAttribute('aria-live', 'polite'); doc.body.appendChild(e); } return e; }
  function draw(s) {
    const e = box(); if (!e) return; if (!s) { e.hidden = true; e.__h = ''; return; }
    const h = s.k === 'on'
      ? `<i class="lvs" aria-hidden="true"></i><div class="lvt"><b>${esc(s.t + "…")}</b>${s.p ? `<span>${esc(s.p)}</span>` : ''}${s.n ? `<div class="prog"><i style="width:${Math.round(100 * s.i / s.n)}%"></i></div>` : ''}</div>${s.stop ? '<button class="sm lvstop" data-lv="stop">Annulla</button>' : ''}`
      : `<i class="lvi ${s.k}" aria-hidden="true">${s.k === 'ok' ? '✓' : s.k === 'no' ? '–' : '!'}</i><div class="lvt"><b>${esc(s.t)}</b>${(s.x || []).map(x => `<span>${esc(x)}</span>`).join('')}${s.miss && s.miss.length ? s.miss.map(x => `<span class="bad">${esc(x)}</span>`).join('') : ''}${s.then ? `<span class="lvn">${esc(s.then)}</span>` : ''}${s.btn || ''}</div><div class="lvb"><button class="sm" data-lv="x" aria-label="Chiudi">✕</button><button class="lvr" data-lv="reg">Cosa è stato fatto</button></div>`;
    if (e.__h !== h) { e.__h = h; e.innerHTML = h; } e.className = s.k; e.hidden = false;
  }
  // lascia disegnare la finestra prima di un calcolo lungo (anche con il programma ridotto a icona, dove requestAnimationFrame non arriva)
  const paint = () => new Promise(r => { let ok = false; const go = () => { if (!ok) { ok = true; r(); } }; if (root.requestAnimationFrame) root.requestAnimationFrame(() => root.requestAnimationFrame(go)); root.setTimeout(go, 120); });
  // passo dentro un lavoro: testo e, se si sa, quanti su quanti. Ridisegna al massimo ogni 80 ms per non rallentare
  async function passo(p, i, n) { if (!job) return; job.p = p || ''; job.i = i || 0; job.n = n || 0; const now = Date.now(); if (n && now - (job.last || 0) < 80 && i < n) return; job.last = now; if (!job.wait) { draw({ k: 'on', ...job }); await paint(); } }
  const fatto = r => { if (job) job.res = r; };          // risultato completo {t, x:[righe], miss:[cosa manca], then:'cosa fare adesso'}
  // risultato da mostrare anche fuori da un lavoro (calibrazione rapida, cambio di curva)
  const esito = r => { if (job) job.res = r; else { if (!r.noreg) nota(r.t, (r.x || []).concat(r.miss || [])); mostra({ k: 'ok', ...r }, r.ms || 0); } };
  // qualcosa è andato storto dentro un lavoro: mai «Fatto» dopo un errore
  const errore = e => { if (job) job.err = e || new Error('?'); else if (root.__app) root.__app.toast('Errore: ' + (e && e.message || e)); };
  // lavoro che si può fermare: compare «Annulla» nel riquadro
  const fermabile = f => { if (!job) return; job.stop = f || null; if (!job.wait) draw({ k: 'on', ...job }); };
  const zitto = () => { if (job) job.quiet = true; };     // non è successo niente da dire (per esempio: chiede conferma)
  const aspetta = v => { if (job) { job.wait = v; v ? draw(null) : draw({ k: 'on', ...job }); } };   // c'è una finestra dove deve scegliere l'utente
  // il messaggio in basso (toast) che arriva mentre si lavora diventa il risultato: così ogni azione ne ha uno
  function prendi(m) { if (!job) return false; m = String(m || ''); if (isPro(m)) { job.p = m; if (!job.wait) draw({ k: 'on', ...job }); } else (job.msg = job.msg || []).push(m); return true; }
  function mostra(s, ms) { root.clearTimeout(hideT); since = Date.now(); draw(s); if (!ms && s && s.k === 'ok') ms = OK_MS;   // «Fatto» se ne va da solo: resta in «Cosa è stato fatto». Gli errori aspettano che li chiudi
    const via = () => { const e = $('#lavoro'); if (job) return; if (e && e.matches && e.matches(':hover')) { hideT = root.setTimeout(via, 1500); return; } draw(null); }; if (ms) hideT = root.setTimeout(via, ms); }
  async function run(t, fn, o) {
    if (job) return fn();   // un lavoro dentro l'altro: vale il riquadro di fuori
    o = o || {}; root.clearTimeout(hideT); const me = job = { t, t0: Date.now() }; draw({ k: 'on', t }); let err = null, out; const DI = root.RCDiario; if (DI) DI.inizio(t);
    try { await paint(); out = await fn(); } catch (e) { err = e; }
    const sec = (Date.now() - me.t0) / 1000; job = null; if (DI) DI.fine(); err = err || me.err || null; const H = root.RCAiuti;
    if (err) { const m0 = String(err && err.message || err), m = H && H.of(m0) ? m0 : 'Errore: ' + m0; try { root.cabina.log('[err] ' + t + ': ' + (err && err.stack || err)); } catch (e) {} nota('Non riuscito: ' + t.replace(/^Sto /, ''), [m]); const h = H && H.of(m), er = DI && DI.errore(t, err); mostra({ k: 'err', t: 'Non riuscito', x: [m].concat(h && h.f ? [h.f] : [], er ? ['Codice ' + er.cod] : []), btn: (H ? H.btn(h) : '') + (er ? '<button class="sm" data-lv="copia">Copia errore</button>' : '') }); return; }
    if (me.quiet && !me.res) { draw(null); return out; }
    const r = me.res; if (r) { if (!r.noreg) nota(r.t, (r.x || []).concat(r.miss || [])); mostra({ k: r.miss && r.miss.length && r.bad ? 'err' : 'ok', ...r }, r.ms || o.ms || 0); return out; }
    const m = (me.msg || []).pop(); if (!m) { if (o.muto) { draw(null); return out; } mostra({ k: 'no', t: NO }, 4000); return out; }
    const h = H && H.of(m); if (h) { nota('Non riuscito: ' + t.replace(/^Sto /, ''), [m]); mostra({ k: 'err', t: m, x: h.f ? [h.f] : [], btn: H.btn(h) }); } else { nota(m); mostra({ k: 'ok', t: 'Fatto', x: [m] }); }
    return out;
  }
  // avvolge il gestore dei clic di una pagina: le azioni della tabella passano dal riquadro, le altre restano come sono
  const su = (k, h) => e => { const b = e.target.closest && e.target.closest(({ s: '#spkView ', d: '#dspView ' }[k] || '') + `[data-${k}]`), t = b && W[k][b.dataset[k]]; if (!t) return h(e); if (job) return; return run(t, () => h(e)); };
  if (doc) {
    // il riquadro «Fatto» non deve restare sopra i pulsanti: si chiude toccandolo, o appena si fa altro (dopo un secondo e mezzo). Gli errori restano finché non li chiudi
    const libera = () => { const e = $('#lavoro'); if (e && !e.hidden && !job && (e.className === 'ok' || e.className === 'no')) draw(null); };
    doc.addEventListener('pointerdown', e => { if (Date.now() - since > 1500 && !(e.target.closest && e.target.closest('#lavoro'))) libera(); }, true);
    doc.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-lv]'); if (b) { const k = b.dataset.lv; if (k === 'x') draw(null); else if (k === 'stop') { if (job && job.stop) job.stop(); } else if (k === 'parti') root.RCCarica && root.RCCarica.usaParti(); else if (k === 'copia') root.RCDiario && root.RCDiario.copia(); else if (k === 'pacco') root.RCDiario && root.RCDiario.salva(); else registro(); return; } if (e.target.closest && e.target.closest('#lavoro') && !e.target.closest('button,a')) { libera(); return; }
      if (e.target.closest && e.target.closest('#lavoro [data-aiu],#strada button,#avanti button,#shNav a') && !job) draw(null); }, true);
    root.addEventListener('hashchange', () => { if (!job) draw(null); });
  }
  return { W, run, passo, fatto, esito, errore, zitto, aspetta, fermabile, prendi, nota, registro, paint, su, mostra, get attivo() { return !!job; }, get voci() { return load(); } };
});
