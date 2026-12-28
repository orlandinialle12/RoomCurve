/* RoomCurve - tema chiaro / scuro. Di serie: scuro con l'immagine di sfondo (dalla 3.16.21); chi aveva già scelto un tema tiene il suo.
   Nel tema chiaro i grafici disegnati su canvas usano gli stessi colori del tema scuro: qui si convertono
   gli sfondi, le griglie e i testi scuri nei corrispondenti chiari, senza toccare i colori delle curve. */
(function () {
  let t = 'dark';
  try { t = localStorage.getItem('rc-theme') || 'dark'; } catch (e) {}
  if (t !== 'light') t = 'dark';
  const root = document.documentElement;
  root.classList.toggle('light', t === 'light');
  root.style.colorScheme = t;
  window.RC_THEME = t;
  window.RC_setTheme = v => { try { localStorage.setItem('rc-theme', v); } catch (e) {} location.reload(); };
  // immagine di sfondo (disegno nostro, sfondo-scuro.svg e sfondo-chiaro.svg): scelta a parte, spenta di serie
  let bg = false;
  try { bg = localStorage.getItem('rc-bg') === '1'; } catch (e) {}
  const setBg = v => { bg = !!v; window.RC_BG = bg; root.classList.toggle('withbg', bg); };
  setBg(bg);
  // un colore per argomento: spento di serie, tutte le pagine hanno lo stesso colore. Chi lo vuole lo accende in Opzioni
  let col = false; try { col = localStorage.getItem('rc-colori') === '1'; } catch (e) {}
  const setCol = v => { col = !!v; window.RC_COLORI = col; root.classList.toggle('colori', col); }; setCol(col);
  window.RC_setColori = v => { try { localStorage.setItem('rc-colori', v ? '1' : '0'); } catch (e) {} setCol(v); };
  window.RC_setBg = v => { try { localStorage.setItem('rc-bg', v ? '1' : '0'); } catch (e) {} setBg(v); };
  // tema scuro: sfondi e griglie dei grafici nel grigio neutro delle pagine; nero, con la griglia sottile e le linee poco accese
  const DARK = { '#0f1216': '#0e0e0f', '#0b0d10': '#0e0e0f', '#121418': '#141415', '#15181d': '#1b1b1c', '#20262d': '#232425', '#262c34': '#2c2d2e', '#2b313b': '#333435', '#2e353f': '#3a3b3c',
    '#8e98a5': '#aeb2b5', '#98a2ae': '#aeb2b5', '#9aa3ad': '#aeb2b5', '#a0a8b2': '#aeb2b5', '#8b95a1': '#aeb2b5',
    // tinte accese di prima, spente come le linee dei grafici (grafici.js)
    '#3fcf8e': '#82b5c2', '#ffcf5c': '#cbbb86', '#ff9f4a': '#b8906c', '#7cc4ff': '#8ba3ba', '#a9b8c8': '#8d9195', '#4c9be8': '#7f9db3', '#e86a6a': '#b18c8c', '#d9a441': '#c7b27c', '#ff5a5a': '#c96a6a' };
  const MAP = {
    // sfondi dei grafici
    '#0f1216': '#ffffff', '#0b0d10': '#ffffff', '#121418': '#f6f8fa', '#15181d': '#f2f4f7', '#20262d': '#e9edf1', '#1d2228': '#c9d1da',
    // griglie
    '#262c34': '#e6eaef', '#2b313b': '#dde2e8', '#2e353f': '#dde2e8', '#4a525d': '#b9c2cc', '#3a414b': '#c9d1da',
    // testi e assi
    '#8e98a5': '#5f6b7a', '#98a2ae': '#5f6b7a', '#9aa3ad': '#5f6b7a', '#a0a8b2': '#5f6b7a', '#8b95a1': '#5f6b7a',
    '#cfd6de': '#1f2933', '#ddd': '#1f2933', '#dddddd': '#1f2933', '#f3f4f6': '#1f2933', '#e8ecf1': '#1f2933', '#c8ccd2': '#3d4754',
    // curve chiare che sul bianco non si vedrebbero
    '#ffcf5c': '#d18f00', '#fff': '#1f2933', '#ffffff': '#1f2933',
    'rgba(243,244,246,.55)': 'rgba(31,41,51,.5)', 'rgba(232,236,241,.55)': 'rgba(31,41,51,.5)',
    'rgba(255,255,255,.08)': 'rgba(0,0,0,.07)', 'rgba(255,255,255,.25)': 'rgba(0,0,0,.2)', 'rgba(160,168,178,.55)': 'rgba(80,90,105,.5)',
    'rgba(140,160,175,.7)': 'rgba(90,105,120,.6)', 'rgba(170,185,195,.9)': 'rgba(90,105,120,.8)', 'rgba(255,207,92,.07)': 'rgba(209,143,0,.08)'
  };
  const USE = t === 'light' ? MAP : DARK;
  const norm = v => (typeof v === 'string' ? v.replace(/\s+/g, '').toLowerCase() : v);
  const conv = v => { const k = norm(v); return (typeof k === 'string' && USE[k]) || v; };
  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) {
    if (!C) continue;
    for (const p of ['fillStyle', 'strokeStyle', 'shadowColor']) {
      const d = Object.getOwnPropertyDescriptor(C.prototype, p);
      if (!d || !d.set) continue;
      Object.defineProperty(C.prototype, p, { configurable: true, enumerable: d.enumerable, get: d.get, set(v) { d.set.call(this, conv(v)); } });
    }
  }
})();
