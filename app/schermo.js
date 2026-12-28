/* RoomCurve - grandezza di tutta la grafica. Tocca solo quello che si vede: nessun calcolo audio passa di qui.
   Testi, comandi e grafici hanno sempre la loro grandezza piena: se una pagina è lunga si scorre in giù, mentre menu, fascia in alto e pulsanti in basso restano fermi.
   Su schermi più grandi del Full HD (2K, 4K, televisori) tutto si ingrandisce insieme alla finestra; su finestre strette si riduce poco e solo quanto serve.
   In Opzioni > Interfaccia si può tornare alla grandezza normale di Windows. Nel browser (telefono o server) decide il browser. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else m.start(root); })(typeof window !== 'undefined' ? window : globalThis, function () {
  const DW = 1912, DH = 1000, LW = 1240, LH = 740, MIN = .82, MAX = 4;   // DW × DH: misura per cui sono disegnate le pagine; LW × LH: sotto questa finestra si riduce un po'
  // w, h: finestra in punti prima dell'ingrandimento; dpr: ingrandimento di Windows (1 = 100%, 1,5 = 150%)
  function factor(w, h, dpr) {
    if (!(w > 0 && h > 0)) return 1;
    const lo = Math.min(1, MIN / (dpr > 0 ? dpr : 1)), big = Math.min(w / DW, h / DH), f = big > 1 ? big : Math.min(1, w / LW, h / LH);
    return Math.floor(Math.max(lo, Math.min(MAX, f)) * 200) / 200;
  }
  function start(win) {
    const X = win.cabina || {}, doc = win.document, K = 'rc-fit';
    let mode = 'auto'; try { mode = win.localStorage.getItem(K) === 'std' ? 'std' : 'auto'; } catch (e) {}
    let last = 0, mine = true;
    const can = typeof X.zoomSet === 'function';
    function zoom() {
      if (!can || !mine) return;
      const z = X.zoomGet();
      if (last && Math.abs(z - last) > .004) { mine = false; return; }   // ingrandimento scelto a mano (Ctrl + e Ctrl −): si rispetta
      const f = mode === 'std' ? 1 : factor(win.innerWidth * z, win.innerHeight * z, win.devicePixelRatio / z);
      if (Math.abs(f - z) > .004) { last = f; X.zoomSet(f); } else last = z;
    }
    win.RC_FIT = () => mode;
    win.RC_setFit = v => { mode = v === 'std' ? 'std' : 'auto'; mine = true; last = 0; try { win.localStorage.setItem(K, mode); } catch (e) {} zoom(); soon(); };
    // un grafico cambiato di grandezza (scheda aperta, riquadro ingrandito) si ridisegna; un menu troppo stretto mostra sotto il testo intero
    let t = 0;
    function fill() { if (typeof win.RC_selFull === 'function') win.RC_selFull(true); const ev = new Event('resize'); ev.rc = true; win.dispatchEvent(ev); }
    function soon() { win.clearTimeout(t); t = win.setTimeout(fill, 60); }
    win.RC_fill = fill;
    zoom();
    win.addEventListener('resize', e => { if (e.rc) return; zoom(); soon(); });
    // ogni pagina nuova si apre dall'inizio
    let qui = null; const dove = () => { const h = win.location.hash.slice(1), D = (win.__app || {}).D || {}; return h + (h === 'calibrazione' ? ':' + (D.calib || {}).step : ''); };
    win.RC_cima = () => { const q = dove(); if (q !== qui) { if (qui !== null) win.scrollTo(0, 0); qui = q; } };
    win.addEventListener('hashchange', () => { win.setTimeout(win.RC_cima, 0); soon(); });
    doc.addEventListener('DOMContentLoaded', () => {
      const cal = doc.getElementById('calView');
      if (cal && win.MutationObserver) new win.MutationObserver(() => { win.RC_cima(); }).observe(cal, { childList: true });
      doc.addEventListener('toggle', soon, true); win.setTimeout(fill, 300);
    });
  }
  return { factor, start };
});
