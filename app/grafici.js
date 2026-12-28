/* RoomCurve - aspetto comune di tutti i grafici: stessi colori per la stessa cosa in tutto il programma, numeri leggibili da lontano, margini uguali.
   Prima = grigio tratteggiato · Dopo = petrolio chiaro · Obiettivo = sabbia · Filtro = terra · Misurato con il microfono = nero o bianco.
   Ogni cassa ha il suo colore, uguale in ogni pagina. Qui ci sono solo colori e misure del disegno: nessun calcolo audio passa di qui.
   RoomCurve - shared look of every graph: same colour for the same thing everywhere, large axis numbers, equal margins. */
(function (root) {
  'use strict';
  const light = root.RC_THEME === 'light';
  // L, R, C, LFE, Ls, Rs, Lrs, Rrs e i sub in più: tinte spente, abbastanza diverse da riconoscersi quando le linee stanno insieme; più scure sul bianco
  const CH = light ? ['#2f6390', '#99474a', '#80662a', '#5f5794', '#2f716a', '#8a4a74', '#56733c', '#94602f', '#725538', '#2f6f85', '#7a3c69', '#565d64', '#666a2c']
    : ['#7f9db3', '#b18c8c', '#c7b27c', '#a29ac6', '#7fb0a8', '#bf96b0', '#9cb58a', '#c79f78', '#b39a80', '#86b6c6', '#b58aac', '#a9adb1', '#b5b782'];
  const C = light ? { prima: '#7b8086', dopo: '#0c7390', obiettivo: '#8a6a1c', filtro: '#8c5a34', misurato: '#111417', stanza: '#5a6f86', sfondo: '#ffffff' }
    : { prima: '#8d9195', dopo: '#82b5c2', obiettivo: '#cbbb86', filtro: '#b8906c', misurato: '#eceeef', stanza: '#8ba3ba', sfondo: '#0f1216' };
  const G = {
    CH, C, L: 62, R: 16, TR: [6, 4],
    // grandezza dei numeri sugli assi: cresce con il grafico, mai sotto i 13 punti
    px: w => w < 460 ? 13 : w < 900 ? 14.5 : 16,
    font: (w, b) => `${b ? '700 ' : '500 '}${G.px(w)}px "IBM Plex Sans",system-ui,sans-serif`,
    // tra due numeri vicini serve spazio: se non basta se ne scrive uno ogni due
    ogni: (passo, w) => passo >= G.px(w) + 3 ? 1 : passo * 2 >= G.px(w) + 3 ? 2 : 4,
    F: [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000],
    hz: f => f >= 1000 ? f / 1000 + 'k' : String(f),
    // riga in parole semplici sotto il grafico
    dice: t => `<p class="gsay">${t}</p>`,
    // voce della legenda con lo stesso segno della linea: piena o tratteggiata
    voce: (c, t, tr) => `<span class="gv"><i class="gl${tr ? ' tr' : ''}" style="border-color:${c}"></i>${t}</span>`
  };
  // grafico grande: lo stesso riquadro, a tutto schermo. Si chiude con Esc, con il pulsante o premendo fuori
  G.grande = c => {
    const p = c && c.closest('.panel'), d = root.document; if (!p || d.querySelector('.panel.grande')) return; const giu = d.createElement('div'); giu.className = 'grande-sotto'; const x = d.createElement('button'); x.className = 'grande-x'; x.textContent = 'Chiudi'; x.setAttribute('aria-label', 'Chiudi il grafico grande');
    const ridisegna = () => { const e = new Event('resize'); e.rc = true; root.dispatchEvent(e); };
    const via = () => { d.removeEventListener('keydown', esc, true); giu.remove(); x.remove(); p.classList.remove('grande'); mo.disconnect(); ridisegna(); if (root.RC_fill) root.RC_fill(); }, esc = e => { if (e.key === 'Escape') { e.stopPropagation(); via(); } };
    const mo = new MutationObserver(() => { if (!p.isConnected) via(); }); mo.observe(d.body, { childList: true, subtree: true });
    p.querySelectorAll('[data-cresce]').forEach(q => { q.style.removeProperty(q.dataset.cresce); delete q.dataset.cresce; }); p.classList.add('grande'); p.appendChild(x); d.body.appendChild(giu); giu.onclick = via; x.onclick = via; d.addEventListener('keydown', esc, true); ridisegna(); x.focus();
  };
  if (root.document) root.document.addEventListener('click', e => { const c = e.target.closest && e.target.closest('.chkg canvas,#dsGraph'); if (c) G.grande(c); });
  root.RCGraf = G;
})(typeof window !== 'undefined' ? window : globalThis);
