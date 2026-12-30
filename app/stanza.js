/* RoomCurve - regolazioni d'ascolto di StanzaEQ (di Mauro Ottonello): livelli con e senza correzione, dinamica dei bassi,
   spazialità, voce, centratura della voce, fase e allineamento tra sinistra e destra. Gli effetti stanno in engine/Stanza.cs. */
(function (root, make) { const m = make(root.CinemaCal || (typeof require === 'function' ? require('./calmath.js') : null)); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCStanza = m; })(typeof window !== 'undefined' ? window : globalThis, function (CAL) {
  'use strict';
  // chiave, nome, minimo, massimo, passo, valore di partenza, solo motore di Windows
  const CTRL = [
    ['trimOn', 'Livello con correzione', -18, 6, 0.1, 0, false],
    ['trimOff', 'Livello senza correzione', -18, 6, 0.1, 0, false],
    ['bass', 'Dinamica dei bassi', 0, 100, 1, 0, true],
    ['width', 'Spazialità (100% = originale)', 0, 200, 1, 100, true],
    ['voice', 'Intelligibilità della voce', 0, 100, 1, 0, true],
    ['center', 'Centratura voce', -1, 1, 0.01, 0, false],
    ['phase', 'Sfasamento destra − sinistra', -180, 180, 1, 0, true],
    ['align', 'Allineamento tempi', -10, 10, 0.02, 0, false]
  ];
  // una riga per levetta: cosa succede muovendola e qual è il valore normale
  const DICE = {
    trimOn: 'Quanto suona forte con la correzione accesa. Normale: 0 dB.',
    trimOff: 'Quanto suona forte con la correzione spenta. Normale: 0 dB.',
    bass: 'Verso destra i colpi di basso sono più decisi. Normale: 0 %.',
    width: 'A sinistra il suono si stringe, a destra si allarga. Normale: 100 %.',
    voice: 'Verso destra le parole risaltano di più. Normale: 0 %.',
    center: 'Sposta di poco la voce dal lato della levetta. Normale: 0 ms.',
    phase: 'Provala solo se la voce suona vuota o lontana. Normale: 0°. Vale anche senza correzione e sposta il centro: se misuri le casse, rimettila a 0°.',
    align: 'Se una cassa è più vicina: sposta tutto il suono. Normale: 0 ms.'
  };
  const norm = s => Object.fromEntries(CTRL.map(([k, , lo, hi, , d]) => { const v = s && s[k] != null ? +s[k] : d; return [k, isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d]; }));
  const num = (v, n) => (v > 0 ? '+' : '') + v.toFixed(n).replace('.', ',');
  const text = (k, v) => k === 'trimOn' || k === 'trimOff' ? num(v, 1) + ' dB' : k === 'phase' ? num(v, 0) + '°' : k === 'center' ? num(v, 2) + ' ms'
    : k === 'align' ? num(v, 2) + ' ms (' + num(v * 34.3, 1) + ' cm)' : Math.round(v) + ' %';

  // due passa-tutto a fase lineare + metà angolo ciascuno, da 200 Hz in su, sfumato a zero sotto i 40 Hz
  let cache = null;
  function phaseFirs(fs, deg) {
    const key = fs + '|' + deg; if (cache && cache.key === key) return cache;
    const N = 16384, T = 2048, build = rad => {
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let k = 0; k <= N / 2; k++) {
        const f = k * fs / N; let w = f <= 40 ? 0 : f >= 200 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * Math.log(f / 40) / Math.log(5));
        if (f > 0.45 * fs) w *= Math.max(0, (0.5 * fs - f) / (0.05 * fs));
        const p = rad * w - 2 * Math.PI * k * (T / 2) / N; re[k] = Math.cos(p); im[k] = k === 0 || k === N / 2 ? 0 : Math.sin(p);
        if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
      }
      CAL.fft(re, im, true);
      return Float32Array.from({ length: T }, (_, i) => { const e = Math.min(i, T - i); return re[i] * (e >= T / 8 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * e / (T / 8))); });
    };
    return cache = { key, l: build(-deg * Math.PI / 360), r: build(deg * Math.PI / 360), latency: T / 2 };
  }

  // il livello in più da sommare al volume. Senza correzione non c'è limitatore: non si va mai oltre il volume pieno
  function trim(st, on, vol, max) { const s = norm(st), t = on ? s.trimOn : s.trimOff; return t > 0 ? Math.max(0, Math.min(t, (on ? max : Math.min(0, max)) - vol)) : t; }

  /* cfg: configurazione già pronta per il motore. o: { fs, windows, b64 }. Non tocca la configurazione se si misura. Centratura e tempi sono ritardi
     (valgono ovunque), gli effetti solo nel motore di Windows, con la correzione accesa e spenta. Fino alla 3.23.1 il volume scendeva subito di quanto
     l'effetto poteva alzare al massimo: la voce saliva di 7 dB e tutto scendeva di 7, quindi la levetta sembrava non fare niente (Mauro Ottonello).
     Ora l'effetto si sente intero e il motore abbassa solo se il suono sta per superare il massimo (Tetto in engine/Stanza.cs) */
  function apply(cfg, st, o) {
    if (!cfg || cfg.Measuring || (cfg.Bypass && !o.windows)) return cfg;
    const s = norm(st), ms = s.center + s.align;   // positivo: il suono va a destra, cioè si ritarda la sinistra
    if (ms && !cfg.Bypass) { const k = ms > 0 ? 0 : 1; cfg.Ch[k].DelayMs = (+cfg.Ch[k].DelayMs || 0) + Math.abs(ms); }
    if (!o.windows || !(s.bass || s.voice || s.phase || s.width !== 100 || (cfg.Bypass && ms))) return cfg;
    cfg.Fx = { Bass: s.bass / 100, Width: s.width / 100, Voice: s.voice / 100, ...(cfg.Bypass && ms ? { [ms > 0 ? 'DelayL' : 'DelayR']: Math.abs(ms) } : {}) };
    if (s.phase) { const p = phaseFirs(o.fs || 48000, s.phase); Object.assign(cfg.Fx, { PhaseL: o.b64(p.l), PhaseR: o.b64(p.r), PhaseLatency: p.latency }); }
    return cfg;
  }
  return { CTRL, DICE, norm, text, phaseFirs, trim, apply };
});
