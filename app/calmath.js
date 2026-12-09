/* RoomCurve - matematica della calibrazione sala (misure con sweep, analisi, curve, EQ automatica, FIR, allineamento sub) */
(function (root) {
  const DSP = (typeof module !== 'undefined' && module.exports) ? require('./dsp.js') : root.CinemaDSP;

  /* ---------- FFT radix-2 in place ---------- */
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < h; k++) {
          const a = i + k, b = a + h, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  const pow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };

  /* ---------- griglia logaritmica 20 Hz - 20 kHz a 1/48 di ottava ---------- */
  const GRID = []; for (let f = 20; f <= 20001; f *= Math.pow(2, 1 / 48)) GRID.push(f);
  const LOG2 = Math.log2;

  /* ---------- sweep esponenziale ---------- */
  function makeSweep(fs, T, f1 = 18, f2 = 21000) {
    const n = Math.round(fs * T), x = new Float32Array(n), L = T / Math.log(f2 / f1);
    for (let i = 0; i < n; i++) { const t = i / fs; x[i] = Math.sin(2 * Math.PI * f1 * L * (Math.exp(t / L) - 1)); }
    const fi = Math.round(fs * 0.02), fo = Math.round(fs * 0.05);
    for (let i = 0; i < fi; i++) x[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fi);
    for (let i = 0; i < fo; i++) x[n - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fo);
    return x;
  }

  /* ---------- deconvoluzione: registrazione / sweep -> risposta all'impulso ---------- */
  function deconvolve(rec, sweep, fs, f1 = 18, f2 = 21000) {
    const N = pow2(rec.length + sweep.length);
    const rr = new Float64Array(N), ri = new Float64Array(N), sr = new Float64Array(N), si = new Float64Array(N);
    rr.set(rec); sr.set(sweep);
    fft(rr, ri); fft(sr, si);
    let maxP = 0; for (let k = 0; k <= N / 2; k++) { const p = sr[k] * sr[k] + si[k] * si[k]; if (p > maxP) maxP = p; }
    for (let k = 0; k < N; k++) {
      const fk = (k <= N / 2 ? k : N - k) * fs / N;
      const p = sr[k] * sr[k] + si[k] * si[k];
      const eps = maxP * (fk < f1 || fk > f2 ? 1e-2 : 1e-6);
      const a = rr[k], b = ri[k], c = sr[k], d = si[k];
      rr[k] = (a * c + b * d) / (p + eps); ri[k] = (b * c - a * d) / (p + eps);
    }
    fft(rr, ri, true);
    return Float32Array.from(rr.subarray(0, Math.min(N, rec.length)));
  }

  /* ---------- analisi della risposta all'impulso ---------- */
  function peakIndex(ir, from = 0, to = ir.length) {
    let m = 0, k = from; for (let i = from; i < to; i++) { const v = Math.abs(ir[i]); if (v > m) { m = v; k = i; } } return { k, m };
  }
  function onset(ir, fs) {
    const { k, m } = peakIndex(ir);
    const lim = Math.max(0, k - Math.round(fs * 0.01));
    let o = k; for (let i = k; i >= lim; i--) if (Math.abs(ir[i]) > m * 0.2) o = i;
    return { onset: o, peak: k, amp: m };
  }
  // risposta complessa sulla griglia, con finestra che parte da 'start' (comune a tutti i canali di una posizione)
  function response(ir, fs, start, winMs = 300) {
    const L = Math.min(ir.length - start, Math.round(fs * winMs / 1000));
    const N = pow2(Math.max(L, fs / 2));
    const re = new Float64Array(N), im = new Float64Array(N);
    const fadeIn = Math.round(fs * 0.001), fadeOut = Math.round(L * 0.25);
    for (let i = 0; i < L; i++) {
      let w = 1;
      if (i < fadeIn) w = 0.5 - 0.5 * Math.cos(Math.PI * i / fadeIn);
      if (i > L - fadeOut) w = 0.5 + 0.5 * Math.cos(Math.PI * (i - (L - fadeOut)) / fadeOut);
      re[i] = (ir[start + i] || 0) * w;
    }
    fft(re, im);
    const mag = [], cr = [], ci = [];
    for (const f of GRID) {
      const x = f * N / fs, i0 = Math.floor(x), t = x - i0;
      const a = re[i0] * (1 - t) + re[i0 + 1] * t, b = im[i0] * (1 - t) + im[i0 + 1] * t;
      cr.push(a); ci.push(b); mag.push(10 * Math.log10(a * a + b * b + 1e-24));
    }
    return { mag, re: cr, im: ci };
  }
  // smussamento a frazioni di ottava (in potenza)
  function smooth(mag, frac) {
    const w = Math.max(1, Math.round(48 / frac / 2)), out = [];
    for (let i = 0; i < mag.length; i++) {
      let s = 0, n = 0;
      for (let j = Math.max(0, i - w); j <= Math.min(mag.length - 1, i + w); j++) { s += Math.pow(10, mag[j] / 10); n++; }
      out.push(10 * Math.log10(s / n));
    }
    return out;
  }
  /* ---------- gamma alta (sopra 4-8 kHz) ----------
     Sopra gli 8 kHz la lunghezza d'onda è sotto i 4 cm: spostando il microfono di pochi centimetri picchi e buchi cambiano del tutto.
     Per questo in alto: smussamento più largo (da 1/6 fino a 1/2 ottava), punto principale che pesa di più, correzione dolce. */
  const HF = { s0: 4000, s1: 8000, s2: 12000, w0: 5000, w1: 10000, mainBoost: 4, boostF: 6000, boostMax: 3, cutF: 8000, cutMax: 6, qF: 5000, qMax: 2 };
  const ramp = (f, a, b) => f <= a ? 0 : f >= b ? 1 : LOG2(f / a) / LOG2(b / a);
  // frazione d'ottava dello smussamento a ogni frequenza: 'base' fino a 4 kHz, 1/3 a 8 kHz, 1/2 da 12 kHz in su (mai più stretta di 'base')
  function smoothFrac(f, base) {
    if (f <= HF.s0) return base;
    const fr = f < HF.s1 ? base + (3 - base) * ramp(f, HF.s0, HF.s1) : 3 + (2 - 3) * ramp(f, HF.s1, HF.s2);
    return Math.min(base, fr);
  }
  function smoothHF(mag, base = 6) {
    const out = [];
    for (let i = 0; i < mag.length; i++) {
      const w = Math.max(1, Math.round(48 / smoothFrac(GRID[i], base) / 2));
      let s = 0, n = 0;
      for (let j = Math.max(0, i - w); j <= Math.min(mag.length - 1, i + w); j++) { s += Math.pow(10, mag[j] / 10); n++; }
      out.push(10 * Math.log10(s / n));
    }
    return out;
  }
  // quanto pesa in più il punto principale: 1× fino a 5 kHz, sale fino a 4× a 10 kHz
  const mainBoostAt = f => 1 + (HF.mainBoost - 1) * ramp(f, HF.w0, HF.w1);
  // media in potenza di più punti con pesi; 'main' = indice (nella lista) del punto principale, che in alto pesa di più
  function averageW(list, w, main = 0) {
    if (!list.length) return [];
    return GRID.map((f, i) => { let s = 0, t = 0; const mb = mainBoostAt(f); list.forEach((m, k) => { const q = (w[k] ?? 1) * (k === main ? mb : 1); s += q * Math.pow(10, m[i] / 10); t += q; }); return 10 * Math.log10(s / t); });
  }
  /* finestra che si accorcia salendo in frequenza (FDW): 300 ms fino a 200 Hz (si vedono i modi della stanza), poi sempre meno
     fino a 8 cicli da 3 kHz in su (minimo 2 ms): in alto conta il suono diretto della cassa, non le riflessioni tardive.
     Restituisce la differenza da sommare alla risposta a finestra lunga: l'equilibrio generale (media su un'ottava) resta quello
     della risposta in stanza, così le curve obiettivo valgono ancora; cambiano solo i dettagli (picchi e buchi). */
  const FDW_T = [300, 160, 80, 40, 20, 10, 5, 3, 2];
  function fdwTime(f) { if (f <= 200) return 300; const cyc = f >= 3000 ? 8 : Math.exp(Math.log(60) + (Math.log(8) - Math.log(60)) * LOG2(f / 200) / LOG2(3000 / 200)); return Math.max(2, Math.min(300, cyc / f * 1000)); }
  function fdwDelta(ir, fs) {
    const { k } = peakIndex(ir), st = Math.max(0, k - Math.round(fs * 0.001)), fin = Math.round(fs * 0.0005);
    const N = pow2(Math.max(Math.round(fs * 0.3), fs / 2));
    const mags = FDW_T.map(T => {
      const L = Math.min(ir.length - st, Math.round(fs * T / 1000)), fo = Math.max(1, Math.round(L * 0.5));
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < L; i++) { let w = 1; if (i < fin) w = 0.5 - 0.5 * Math.cos(Math.PI * i / fin); if (i > L - fo) w *= 0.5 + 0.5 * Math.cos(Math.PI * (i - (L - fo)) / fo); re[i] = ir[st + i] * w; }
      fft(re, im);
      return GRID.map(f => { const x = f * N / fs, i0 = Math.floor(x), t = x - i0; const a = re[i0] * (1 - t) + re[i0 + 1] * t, b = im[i0] * (1 - t) + im[i0 + 1] * t; return 10 * Math.log10(a * a + b * b + 1e-24); });
    });
    const fd = GRID.map((f, i) => {
      const T = fdwTime(f); let j = 0; while (j < FDW_T.length - 1 && FDW_T[j + 1] >= T) j++;
      if (j >= FDW_T.length - 1 || FDW_T[j] === T) return mags[j][i];
      const t = Math.log(FDW_T[j] / T) / Math.log(FDW_T[j] / FDW_T[j + 1]); return mags[j][i] * (1 - t) + mags[j + 1][i] * t;
    });
    const lg = mags[0], fdS = smooth(fd, 1), lgS = smooth(lg, 1);
    return GRID.map((f, i) => f <= 200 ? 0 : (fd[i] - fdS[i]) - (lg[i] - lgS[i]));
  }

  // limiti della correzione a ogni frequenza: in alto al massimo +3 dB e -6 dB
  const boostCap = (f, mb) => f >= HF.boostF ? Math.min(mb, HF.boostMax) : mb;
  const cutCap = (f, mc) => f >= HF.cutF ? Math.min(mc, HF.cutMax) : mc;

  // media di più posizioni (potenza), la prima posizione pesa di più
  function average(list, firstWeight = 2) {
    if (!list.length) return [];
    return GRID.map((_, i) => { let s = 0, w = 0; list.forEach((m, k) => { const q = k === 0 ? firstWeight : 1; s += q * Math.pow(10, m[i] / 10); w += q; }); return 10 * Math.log10(s / w); });
  }
  const bandMean = (mag, f1, f2) => { let s = 0, n = 0; GRID.forEach((f, i) => { if (f >= f1 && f <= f2) { s += mag[i]; n++; } }); return n ? s / n : 0; };

  /* ---------- file di calibrazione del microfono (UMIK-1, REW) ---------- */
  function parseCal(text) {
    const pts = []; let sens = null, serial = '';
    for (const line of String(text).split(/\r?\n/)) {
      const s = /Sens\s*Factor\s*=\s*([-\d.]+)/i.exec(line); if (s) sens = parseFloat(s[1]);
      const n = /SERNO:\s*(\S+)/i.exec(line); if (n) serial = n[1].replace(/[",]/g, '');
      const m = /^\s*([\d.]+(?:e[-+]?\d+)?)[\s,;]+([-\d.]+(?:e[-+]?\d+)?)/i.exec(line);
      if (m && !/[a-df-z]/i.test(line.replace(/e[-+]?\d/gi, ''))) { const f = parseFloat(m[1]), d = parseFloat(m[2]); if (f > 0 && isFinite(d)) pts.push([f, d]); }
    }
    pts.sort((a, b) => a[0] - b[0]);
    return { pts, sens, serial };
  }
  function interpLog(pts, f) {
    if (!pts || !pts.length) return 0;
    if (f <= pts[0][0]) return pts[0][1];
    if (f >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
    let lo = 0, hi = pts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= f) lo = m; else hi = m; }
    const t = (LOG2(f) - LOG2(pts[lo][0])) / (LOG2(pts[hi][0]) - LOG2(pts[lo][0]));
    return pts[lo][1] + t * (pts[hi][1] - pts[lo][1]);
  }

  /* ---------- curve obiettivo (definite da punti, modificabili trascinandoli) ---------- */
  // Curva X SMPTE ST 202 / ISO 2969: piatta fino a 2 kHz, poi -3 dB/ottava (-7 dB a 10 kHz, -9 dB a 16 kHz)
  const TARGETS = {
    // "automatica": i punti li calcola Calibra dalle misure (vedi autoTarget in calui.js); qui solo un valore di partenza
    auto: { name: 'Automatica (segue gli alti delle tue casse)', pts: [[20, 3], [60, 3], [120, 1.8], [250, 0.5], [500, 0], [5000, 0], [10000, -1], [20000, -2]] },
    music: { name: 'Musica (bassi +3 dB, alti quasi piatti)', pts: [[20, 3], [60, 3], [120, 1.8], [250, 0.5], [500, 0], [5000, 0], [10000, -1], [20000, -2]] },
    // curve "da casa" delle ricerche sull'ascolto in ambiente: bassi più pieni e alti in leggera discesa
    harman: { name: 'Da ascolto in casa (bassi +6 dB, alti in discesa)', pts: [[20, 6], [40, 5.8], [70, 4.8], [120, 2.8], [200, 1.2], [400, 0.4], [1000, 0], [3000, -1], [10000, -3], [20000, -5]] },
    tilt: { name: 'In discesa costante (-1 dB per ottava)', pts: [[20, 5], [100, 2.7], [1000, 0], [10000, -3.3], [20000, -4.3]] },
    flat: { name: 'Piatta', pts: [[20, 0], [200, 0], [2000, 0], [20000, 0]] },
    // curve da cinema (per chi le vuole provare): in casa di solito suonano spente sugli alti
    x: { name: 'Curva X SMPTE ST 202 (riferimento delle sale cinema)', pts: [[20, 0], [200, 0], [2000, 0], [10000, -7], [16000, -9], [20000, -10]] },
    xs: { name: 'Curva X per sale piccole (ST 202, -1,5 dB/ott.)', pts: [[20, 0], [200, 0], [2000, 0], [10000, -3.5], [20000, -5]] },
    xh: { name: 'Curva X con bassi da casa (+5 dB)', pts: [[20, 5], [60, 4], [150, 1], [300, 0], [2000, 0], [10000, -7], [16000, -9], [20000, -10]] },
    // come la X per sale piccole sopra i 300 Hz, con un rialzo dei bassi raccolto sotto i 100 Hz (niente "rimbombo" tra 150 e 300 Hz)
    home: { name: 'Home theater (bassi pieni, alti come la sala piccola)', pts: [[20, 4], [50, 4], [80, 3], [120, 1.5], [200, 0.3], [300, 0], [2000, 0], [10000, -3], [20000, -4.5]] },
  };
  const targetPts = id => (TARGETS[id] || TARGETS.music).pts.map(([f, db]) => ({ f, db }));
  // id = nome della curva, custom = punti [{f,db}] (se presenti hanno la precedenza)
  function target(id, custom, f) {
    const pts = custom && custom.length ? custom.map(p => [p.f, p.db]) : (TARGETS[id] || TARGETS.music).pts;
    return interpLog(pts.slice().sort((a, b) => a[0] - b[0]), f);
  }

  /* ---------- EQ parametrica automatica ---------- */
  function autoPEQ(meas, opts) {
    const fs = opts.fs || 48000, maxF = opts.maxFilters || 10, maxBoost = opts.maxBoost ?? 3, maxCut = opts.maxCut ?? 12;
    const sm = opts.isSub ? smooth(meas, 6) : smoothHF(meas, 6);
    const tgt = GRID.map(f => target(opts.target, opts.custom, f));
    const ref = opts.isSub ? [40, 100] : [300, 2000];
    const off = bandMean(sm, ref[0], ref[1]) - bandMean(tgt, ref[0], ref[1]);
    const T = tgt.map(v => v + off);
    // limiti naturali del diffusore: niente correzione dove il diffusore non arriva
    let lo = opts.fmin || 20, hi = opts.fmax || 20000;
    if (opts.fixedRange) { /* tende impostate a mano: nessun rilevamento automatico */ }
    else if (!opts.isSub) {
      for (let i = GRID.findIndex(f => f >= 150); i > 48; i--) { let d = 0, u = 0; for (let j = i - 48; j <= i; j++) d += sm[j] - T[j]; for (let j = i - 16; j <= i; j++) u += sm[j] - T[j]; if (d / 49 < -6 && u / 17 < -6) { lo = Math.max(lo, GRID[i] * 1.12); break; } } // e anche il terzo d'ottava più alto della finestra deve essere sotto: dei picchi della stanza sopra la caduta (es. 80–110 Hz) vanno corretti // caduta naturale: un'ottava intera sotto l'obiettivo, non un buco della stanza
      // caduta naturale del tweeter: un terzo d'ottava intero sotto l'obiettivo di 8 dB (un buco stretto della stanza o della media non ferma la correzione)
      for (let i = GRID.findIndex(f => f >= 4000); i < GRID.length - 16; i++) { let d = 0; for (let j = i; j < i + 16; j++) d += sm[j] - T[j]; if (d / 16 < -8) { hi = Math.min(hi, GRID[i] / 1.12); break; } }
    } else if (opts.isSub) { hi = Math.min(hi, opts.subMax || 160); for (let i = GRID.findIndex(f => f >= 50); i > 24; i--) { let d = 0; for (let j = i - 24; j <= i; j++) d += sm[j] - T[j]; if (d / 25 < -8) { lo = Math.max(lo, GRID[i] * 1.12); break; } } }
    const inR = GRID.map(f => f >= lo && f <= hi);
    const filters = [];
    const err = () => { const h = DSP.peqResponse(filters, GRID, fs); return sm.map((v, i) => v + h[i] - T[i]); };
    const cost = () => { const e = err(); let s = 0; e.forEach((v, i) => { if (inR[i]) s += (v > 0 ? v : v * 0.6) ** 2; }); return s; };
    for (let it = 0; it < maxF; it++) {
      const e = err();
      let bi = -1, bv = 0;
      e.forEach((v, i) => { if (!inR[i]) return; const w = v > 0 ? v : v * 0.6; if (Math.abs(w) > Math.abs(bv)) { bv = w; bi = i; } });
      if (bi < 0 || Math.abs(e[bi]) < (opts.tol || 1)) break;
      const sgn = Math.sign(e[bi]), half = Math.abs(e[bi]) / 2;
      let a = bi, b = bi; while (a > 0 && sgn * e[a] > half) a--; while (b < GRID.length - 1 && sgn * e[b] > half) b++;
      const bw = Math.max(1 / 24, (b - a) / 48);
      if (sgn < 0 && bw < 1 / 3) { inR[bi] = false; continue; } // buchi stretti: non si riempiono
      const r = Math.pow(2, bw);
      // tagli anche stretti (risonanze della stanza), aumenti solo larghi (Q fino a 3): un buco stretto è una cancellazione e non si riempie
      const fb = GRID[bi], qTop = Math.min(fb < 300 ? 12 : fb >= HF.qF ? HF.qMax : 6, sgn > 0 ? 99 : 3); // in alto solo campane larghe
      const f = { on: true, type: 'peaking', f: Math.round(fb * 10) / 10, g: Math.max(-cutCap(fb, maxCut), Math.min(boostCap(fb, maxBoost), -e[bi])), q: Math.max(0.5, Math.min(qTop, Math.sqrt(r) / (r - 1))) };
      filters.push(f);
      // affinamento: piccoli passi su guadagno, frequenza e Q
      for (let pass = 0; pass < 3; pass++) for (const x of filters) for (const [k, steps] of [['g', [0.5, -0.5]], ['f', [1.03, 0.97]], ['q', [1.15, 0.87]]]) {
        let best = cost();
        for (const s of steps) {
          const old = x[k]; x[k] = k === 'g' ? Math.max(-cutCap(x.f, maxCut), Math.min(boostCap(x.f, maxBoost), old + s)) : old * s;
          if (k === 'q') x[k] = Math.max(0.4, Math.min(x.f >= HF.qF ? HF.qMax : x.g > 0 ? 3 : 15, x[k]));
          if (k === 'f' && x.f > 19000) x.f = 19000;
          if (k === 'f') x.g = Math.max(-cutCap(x.f, maxCut), Math.min(boostCap(x.f, maxBoost), x.g));
          const c = cost(); if (c < best - 1e-6) best = c; else x[k] = old;
        }
      }
    }
    filters.forEach(x => { x.f = Math.round(x.f * 10) / 10; x.g = Math.round(x.g * 10) / 10; x.q = Math.round(x.q * 100) / 100; });
    const pred = DSP.peqResponse(filters, GRID, fs).map((v, i) => sm[i] + v);
    return { filters, target: T, smoothed: sm, predicted: pred, range: [lo, hi], offset: off };
  }

  /* ---------- FIR a fase minima per la correzione ---------- */
  function designFIR(meas, opts) {
    const fs = opts.fs || 48000, taps = opts.taps || 8192, maxBoost = opts.maxBoost ?? 3, maxCut = opts.maxCut ?? 15;
    const peq = autoPEQ(meas, { ...opts, maxFilters: 0 });
    const lo = peq.range[0], hi = peq.range[1];
    const sm = opts.isSub ? smooth(meas, 3) : smoothHF(meas, 6);
    // per gli aumenti conta la risposta lisciata a 1/2 ottava (media di potenza): un buco stretto (cancellazione, riflessione
    // sulla parete dietro o sul pavimento) lì quasi sparisce, quindi non si riempie; i tagli seguono invece i picchi veri
    const wide = smooth(meas, 2), wideB = smooth(meas, 1);   // nei bassi (sotto i 500 Hz) un'ottava intera: lì le cancellazioni sono più larghe
    // correzione desiderata sulla griglia, sfumata ai bordi dell'intervallo (in alto: al massimo +3 / -6 dB)
    const C = GRID.map((f, i) => {
      let want = peq.target[i] - sm[i];
      if (want > 0) want = Math.min(want, Math.max(0, peq.target[i] - (f < 500 ? wideB : wide)[i]));
      let c = Math.max(-cutCap(f, maxCut), Math.min(boostCap(f, maxBoost), want));
      // i tagli (picchi della stanza) valgono pieni già dal limite basso e sfumano sotto; gli aumenti partono piano sopra il limite
      const fadeLo = Math.min(1, Math.max(0, LOG2(f / (c < 0 ? lo / 1.26 : lo)) * 3)), fadeHi = Math.min(1, Math.max(0, LOG2(hi / f) * 3));
      return c * Math.min(fadeLo, fadeHi);
    });
    const N = 4 * pow2(taps);
    const lr = new Float64Array(N), li = new Float64Array(N);
    for (let k = 0; k <= N / 2; k++) {
      const f = Math.max(GRID[0], Math.min(GRID[GRID.length - 1], k * fs / N));
      const db = interpLog(GRID.map((g, i) => [g, C[i]]), f);
      lr[k] = db / 20 * Math.LN10; if (k > 0 && k < N / 2) lr[N - k] = lr[k];
    }
    fft(lr, li, true); // cepstro reale
    for (let n = 1; n < N / 2; n++) { lr[n] *= 2; li[n] *= 2; }
    for (let n = N / 2 + 1; n < N; n++) { lr[n] = 0; li[n] = 0; }
    fft(lr, li);
    for (let k = 0; k < N; k++) { const m = Math.exp(lr[k]); const re = m * Math.cos(li[k]), im = m * Math.sin(li[k]); lr[k] = re; li[k] = im; }
    fft(lr, li, true);
    const h = new Float32Array(taps), fo = Math.round(taps * 0.2);
    for (let n = 0; n < taps; n++) { let w = 1; if (n > taps - fo) w = 0.5 + 0.5 * Math.cos(Math.PI * (n - (taps - fo)) / fo); h[n] = lr[n] * w; }
    const pred = sm.map((v, i) => v + C[i]);
    return { fir: h, correction: C, target: peq.target, smoothed: sm, predicted: pred, range: [lo, hi] };
  }

  /* ---------- allineamento subwoofer / principali al crossover ---------- */
  function lr4H(type, fc, f, fs) {
    const c = DSP.biquadCoefs(type, fc, DSP.BW_DB, 0, fs);
    const [a, b] = DSP.biquadH(c, f, fs);
    return [a * a - b * b, 2 * a * b];
  }
  function alignSub(main, sub, opts) {
    const fs = opts.fs || 48000, xo = opts.xover || 80, bm = !!opts.bm;
    const idx = GRID.map((f, i) => i).filter(i => GRID[i] >= xo / 2 && GRID[i] <= xo * 2);
    let best = { d: 0, inv: false, e: -1 };
    const ev = (d, inv) => {
      let s = 0;
      for (const i of idx) {
        const f = GRID[i];
        let [mr, mi] = [main.re[i], main.im[i]], [sr, si] = [sub.re[i], sub.im[i]];
        if (bm) { const [hr, hi] = lr4H('highpass', xo, f, fs), [lr, li] = lr4H('lowpass', xo, f, fs); [mr, mi] = [mr * hr - mi * hi, mr * hi + mi * hr]; [sr, si] = [sr * lr - si * li, sr * li + si * lr]; }
        const ph = -2 * Math.PI * f * d / 1000, cr = Math.cos(ph), ci = Math.sin(ph), g = inv ? -1 : 1;
        const tr = g * (sr * cr - si * ci), ti = g * (sr * ci + si * cr);
        s += (mr + tr) ** 2 + (mi + ti) ** 2;
      }
      return s / idx.length;
    };
    for (let d = -10; d <= 10.001; d += 0.1) for (const inv of [false, true]) { const e = ev(d, inv); if (e > best.e) best = { d: Math.round(d * 10) / 10, inv, e }; }
    const zero = ev(0, false);
    return { delayMs: best.d, invert: best.inv, gainDb: 10 * Math.log10(best.e / Math.max(zero, 1e-30)) };
  }


  /* ---------- allineamento del sub su tutti i punti (come un "controllo dei bassi"):
     cerca ritardo e polarità del sub che rendono la somma con i diffusori principali più forte e più uniforme
     intorno all'incrocio, mediando su tutte le posizioni misurate e su più canali principali. ---------- */
  function alignSubMulti(list, opts) {
    // list: [{main:{re,im}, sub:{re,im}, w, shiftMs}] (shiftMs = ritardo DSP del canale principale rispetto al sub di base)
    const fs = opts.fs || 48000, xo = opts.xover || 80, bm = !!opts.bm;
    const idx = GRID.map((f, i) => i).filter(i => GRID[i] >= xo / 2 && GRID[i] <= xo * 2);
    const H = idx.map(i => { const f = GRID[i]; return bm ? [lr4H('highpass', xo, f, fs), lr4H('lowpass', xo, f, fs)] : [[1, 0], [1, 0]]; });
    const score = (d, inv) => {
      let sum = 0, sum2 = 0, n = 0, wt = 0;
      for (const it of list) {
        const w = it.w || 1;
        for (let j = 0; j < idx.length; j++) {
          const i = idx[j], f = GRID[i], [[hr, hi], [lr, li]] = H[j];
          let mr = it.main.re[i], mi = it.main.im[i], sr = it.sub.re[i], si = it.sub.im[i];
          const pm = -2 * Math.PI * f * (it.shiftMs || 0) / 1000, cm = Math.cos(pm), sm = Math.sin(pm);
          [mr, mi] = [mr * cm - mi * sm, mr * sm + mi * cm];
          [mr, mi] = [mr * hr - mi * hi, mr * hi + mi * hr]; [sr, si] = [sr * lr - si * li, sr * li + si * lr];
          const ps = -2 * Math.PI * f * d / 1000, cs = Math.cos(ps), ss = Math.sin(ps), g = inv ? -1 : 1;
          const tr = g * (sr * cs - si * ss), ti = g * (sr * ss + si * cs);
          const db = 10 * Math.log10((mr + tr) ** 2 + (mi + ti) ** 2 + 1e-30);
          sum += w * db; sum2 += w * db * db; wt += w; n++;
        }
      }
      const mean = sum / wt, sd = Math.sqrt(Math.max(0, sum2 / wt - mean * mean));
      return { s: mean - 0.6 * sd, mean, sd };
    };
    let best = { d: 0, inv: false, s: -1e9 };
    for (let d = -12; d <= 12.001; d += 0.1) for (const inv of [false, true]) { const r = score(d, inv); if (r.s > best.s) best = { d: Math.round(d * 10) / 10, inv, ...r }; }
    const zero = score(0, false);
    return { delayMs: best.d, invert: best.inv, gainDb: best.mean - zero.mean, spreadDb: best.sd, spreadBefore: zero.sd };
  }

  /* ---------- bassi attivi e più subwoofer (idea simile a Dirac ART e ai programmi multi-sub) ----------
     L'uscita del sub principale (già corretta) esce anche da altre sorgenti: sub in più e, se scelto, altre casse
     (con un passa-alto di protezione). Per ognuna si cercano livello, ritardo e polarità che rendono i bassi
     uguali tra i posti, senza buchi, e con un rimbombo più corto (decadimento misurato sulle risposte all'impulso).
     pos:   [{w, sub:{re,im,ir,arr}, it:{k:{re,im,ir,arr}}}]  (stesso punto, stesso riferimento di tempo)
     opts:  {fs, xover, items:[{k, hp (0 = nessun passa-alto), gmax}], decay: true} */
  function bassSupport(pos, opts) {
    const fs = opts.fs || 48000, xo = opts.xover || 80;
    const items = (opts.items || (opts.chans || []).map(k => ({ k, hp: opts.hp || 40, gmax: 0 }))).filter(x => pos.every(p => (p.it || p.sup)[x.k]));
    const fmin = opts.fmin || 25, fmax = opts.fmax || Math.min(160, xo * 1.5);
    const idx = GRID.map((f, i) => i).filter(i => GRID[i] >= fmin && GRID[i] <= fmax && i % 2 === 0);
    const F = idx.map(i => GRID[i]);
    const LP = F.map(f => lr4H('lowpass', xo, f, fs));
    const HPof = hp => { const c = DSP.biquadCoefs('highpass', hp, DSP.BW_DB, 0, fs); return F.map(f => DSP.biquadH(c, f, fs)); };
    const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
    const P = pos.map(p => { const it = p.it || p.sup; return { w: p.w || 1, s: idx.map((i, j) => mul([p.sub.re[i], p.sub.im[i]], LP[j])),
      k: Object.fromEntries(items.map(x => { const H = x.hp ? HPof(x.hp) : null; return [x.k, idx.map((i, j) => { let v = mul([it[x.k].re[i], it[x.k].im[i]], LP[j]); return H ? mul(v, H[j]) : v; })]; })) }; });
    const W = P.reduce((t, p) => t + p.w, 0);
    // parte nel tempo: risposte all'impulso dei bassi (filtrate e sottocampionate), messe sulla stessa scala dei tempi
    const DEC = 32, fsd = fs / DEC, Ld = Math.round(0.5 * fsd);
    const run = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], o = c[0] * v + z1; z1 = c[1] * v - c[4] * o + z2; z2 = c[2] * v - c[5] * o; y[i] = o; } return y; };
    const lpC = DSP.biquadCoefs('lowpass', Math.min(xo, 120), DSP.BW_DB, 0, fs);
    const prep = (m, hp) => { if (!m || !m.ir) return null; let h = irDec(m.ir); h = run(lpC, run(lpC, Float64Array.from(h))); if (hp) h = run(DSP.biquadCoefs('highpass', hp, DSP.BW_DB, 0, fs), h);   // come nel motore: un passa-alto del 2° ordine
      const d = new Float64Array(Math.ceil(h.length / DEC)); for (let i = 0; i < d.length; i++) d[i] = h[i * DEC] || 0; return { d, t0: (m.arr || 0) - 0.02 }; };
    const T = opts.decay === false ? null : pos.map(p => { const it = p.it || p.sup, s = prep(p.sub, 0); if (!s) return null; const ks = {}; for (const x of items) { const v = prep(it[x.k], x.hp); if (!v) return null; ks[x.k] = v; } return { s, ks }; });
    const useT = T && T.every(Boolean);
    const place = (y, v, base, dMs, g) => { const off = (v.t0 - base + dMs / 1000) * fsd; for (let i = 0; i < v.d.length; i++) { const x = i + off, i0 = Math.floor(x); if (i0 < 0 || i0 + 1 >= y.length) continue; const t = x - i0; y[i0] += g * v.d[i] * (1 - t); y[i0 + 1] += g * v.d[i] * t; } };
    // EDT (tempo di decadimento iniziale) dei bassi: dalla curva di Schroeder, da 0 a -10 dB, per 6
    function edt(y) { const e = y.map(v => v * v); let pk = 0; for (let i = 1; i < e.length; i++) if (e[i] > e[pk]) pk = i; let tot = 0; for (let i = pk; i < e.length; i++) tot += e[i];
      let acc = tot; for (let i = pk; i < e.length; i++) { acc -= e[i]; if (acc < tot * 0.1) return (i - pk) / fsd * 6000; } return (e.length - pk) / fsd * 6000; }
    function decay(set) { if (!useT) return 0; let s = 0, w = 0; T.forEach((t, j) => { const base = Math.min(t.s.t0, ...Object.values(t.ks).map(v => v.t0)) - 0.03, y = new Float64Array(Ld);
      place(y, t.s, base, set.own || 0, 1); for (const k in set) { if (k === 'own') continue; const o = set[k]; if (o) place(y, t.ks[k], base, o.d, o.g); } s += P[j].w * edt(y); w += P[j].w; }); return s / w; }
    function score(set) {
      let tot = 0, sdSum = 0; const curve = [];
      for (let j = 0; j < F.length; j++) {
        let s1 = 0, s2 = 0;
        for (const p of P) {
          let [r, m] = p.s[j];
          if (set.own) { const ph = -2 * Math.PI * F[j] * set.own / 1000, c = Math.cos(ph), d = Math.sin(ph); [r, m] = [r * c - m * d, r * d + m * c]; }
          for (const k in set) { const o = set[k]; if (!o || k === 'own') continue; const ph = -2 * Math.PI * F[j] * o.d / 1000, c = Math.cos(ph) * o.g, d = Math.sin(ph) * o.g; const [a, b] = p.k[k][j]; r += a * c - b * d; m += a * d + b * c; }
          const db = 10 * Math.log10(r * r + m * m + 1e-30); s1 += p.w * db; s2 += p.w * db * db;
        }
        const mean = s1 / W, sd = Math.sqrt(Math.max(0, s2 / W - mean * mean)); curve.push(mean); tot += mean; sdSum += sd;
      }
      const mc = tot / F.length, sdSeats = sdSum / F.length, sdFreq = Math.sqrt(curve.reduce((t, v) => t + (v - mc) ** 2, 0) / F.length);
      const ed = decay(set);
      // il livello lo sistema poi l'EQ: contano bassi uguali tra i posti, senza buchi, e un rimbombo corto
      return { s: -(1.2 * sdSeats + 0.8 * sdFreq + (useT ? 0.015 * ed : 0)), level: mc, sdSeats, sdFreq, edt: ed };
    }
    const base = score({});
    // i sub in più partono accesi (stesso livello, nessun ritardo): poi si cercano i valori migliori
    let start = Object.fromEntries(items.filter(x => x.k >= 8).map(x => [x.k, { g: 1, d: 0 }]));
    // con sub in più e casse di supporto insieme: prima si sistemano solo i sub, poi si aggiungono le casse partendo da lì
    if (!opts._inner && items.some(x => x.k >= 8) && items.some(x => x.k < 8)) {
      const r = bassSupport(pos, { ...opts, items: items.filter(x => x.k >= 8), _inner: true });
      start = Object.fromEntries(r.raw.map(([k, o]) => [k, o]));
    }
    const ref = { set: start, ...score(start) };   // solo i sub (o solo il sub 1): il confronto per le casse di supporto
    let best = ref;
    for (let round = 0; round < 2; round++) for (const x of items) {
      const k = x.k, gmax = x.gmax ?? 0, gains = [-18, -15, -12, -10, -8, -6, -4, -2, 0, 2, 4, 6].filter(g => g <= gmax).map(db => Math.pow(10, db / 20));
      let bk = best;
      for (const g0 of gains) for (const inv of [1, -1]) for (let d = -20; d <= 30.001; d += 1) {
        const set = { ...best.set, [k]: { g: g0 * inv, d } }, r = score(set);
        if (r.s > bk.s + 1e-9) bk = { set, ...r };
      }
      if (bk.set[k]) { const o = bk.set[k]; for (let d = o.d - 1; d <= o.d + 1.001; d += 0.2) { const set = { ...bk.set, [k]: { g: o.g, d } }, r = score(set); if (r.s > bk.s) bk = { set, ...r }; } }
      best = bk;
    }
    const isSub = k => k >= 8;
    // i sub in più si tengono sempre (ci sono e vanno usati); le casse di supporto solo se migliorano davvero
    const r0 = items.some(x => x.k < 8) ? ref : null;
    const useful = !r0 || (best.s - r0.s > 0.6 && (best.sdSeats < r0.sdSeats - 0.4 || best.sdFreq < r0.sdFreq - 0.8 || (useT && best.edt < r0.edt - 40)));
    // le casse di supporto si tengono solo se migliorano davvero; altrimenti resta il risultato dei soli sub
    const chosen = useful ? best.set : ref.set;
    const keep = Object.entries(chosen).filter(([k, o]) => o);
    // ritardi negativi: si ritarda il sub principale (dopo la presa del segnale), così tutti partono da >= 0
    const own = Math.max(0, -Math.min(0, ...keep.map(([, o]) => o.d)));
    const sup = keep.map(([k, o]) => ({ ch: +k, gainDb: Math.round(20 * Math.log10(Math.abs(o.g)) * 10) / 10, inv: o.g < 0, delayMs: Math.round((o.d + own) * 10) / 10, hp: (items.find(x => x.k === +k) || {}).hp || 0 }));
    const fin = score({ own, ...Object.fromEntries(keep.map(([k, o]) => [k, { g: o.g, d: o.d + own }])) });
    return { sup, own: Math.round(own * 10) / 10, before: base, after: keep.length ? fin : base, F, decay: useT, raw: Object.entries(chosen).filter(([, o]) => o) };
  }
  /* ---------- ricerca dell'incrocio: per un gruppo di casse prova le frequenze e misura quanto sono uniformi i bassi
     (cassa con passa-alto + sub con passa-basso, sommati in ogni punto) tra i posti e lungo le frequenze ----------
     list: [{main:{re,im}, sub:{re,im}, w, mainMs, subMs}]  inv: polarità del sub */
  function xoScore(list, xo, fs, inv) {
    const idx = GRID.map((f, i) => i).filter(i => GRID[i] >= 25 && GRID[i] <= 250 && i % 2 === 0);
    const H = idx.map(i => [lr4H('highpass', xo, GRID[i], fs), lr4H('lowpass', xo, GRID[i], fs)]);
    let sdSum = 0; const curve = [];
    idx.forEach((i, j) => {
      const f = GRID[i], [[hr, hi], [lr, li]] = H[j]; let s1 = 0, s2 = 0, W = 0;
      for (const it of list) {
        const w = it.w || 1, pm = -2 * Math.PI * f * (it.mainMs || 0) / 1000, ps = -2 * Math.PI * f * (it.subMs || 0) / 1000, g = inv ? -1 : 1;
        let mr = it.main.re[i], mi = it.main.im[i]; [mr, mi] = [mr * hr - mi * hi, mr * hi + mi * hr]; [mr, mi] = [mr * Math.cos(pm) - mi * Math.sin(pm), mr * Math.sin(pm) + mi * Math.cos(pm)];
        let sr = it.sub.re[i], si = it.sub.im[i]; [sr, si] = [sr * lr - si * li, sr * li + si * lr]; [sr, si] = [g * (sr * Math.cos(ps) - si * Math.sin(ps)), g * (sr * Math.sin(ps) + si * Math.cos(ps))];
        const db = 10 * Math.log10((mr + sr) ** 2 + (mi + si) ** 2 + 1e-30); s1 += w * db; s2 += w * db * db; W += w;
      }
      const m = s1 / W; curve.push(m); sdSum += Math.sqrt(Math.max(0, s2 / W - m * m));
    });
    const sdSeats = sdSum / idx.length, mc = curve.reduce((a, b) => a + b, 0) / curve.length;
    // i buchi pesano più dei picchi: l'EQ può abbassare un picco, non riempire un buco
    const sdFreq = Math.sqrt(curve.reduce((t, v) => t + (v < mc ? 1.6 : 1) * (v - mc) ** 2, 0) / curve.length);
    return { s: sdSeats + 0.7 * sdFreq, sdSeats, sdFreq };
  }

  /* ---------- polarità delle casse: nella banda 100-400 Hz (il woofer) la prima oscillazione forte ha lo stesso segno
     in tutte le casse collegate bene; una cassa che in quasi tutti i punti ha il segno opposto alle altre è probabilmente
     collegata al contrario (+ e - invertiti) ---------- */
  function polaritySign(irB64, fs) {
    const ir = irDec(irB64), o = onset(ir, fs).onset;
    const run = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], q = c[0] * v + z1; z1 = c[1] * v - c[4] * q + z2; z2 = c[2] * v - c[5] * q; y[i] = q; } return y; };
    const h = DSP.biquadCoefs('highpass', 100, DSP.BW_DB, 0, fs), l = DSP.biquadCoefs('lowpass', 400, DSP.BW_DB, 0, fs);
    const n = Math.min(ir.length, o + Math.round(fs * 0.03)); let y = Float64Array.from(ir.subarray(0, n)); y = run(l, run(l, run(h, run(h, y))));
    const b = Math.min(y.length, o + Math.round(fs * 0.008)); let mx = 0; for (let j = o; j < b; j++) mx = Math.max(mx, Math.abs(y[j]));
    for (let j = o; j < b; j++) if (Math.abs(y[j]) > 0.5 * mx) return Math.sign(y[j]);
    return 0;
  }
  function polarityCheck(positions, chans, fs) {
    const ks = chans.filter(k => k !== 3), votes = {};
    for (const p of positions) {
      if (!p) continue; const sg = {};
      for (const k of ks) if (p.ch[k] && p.ch[k].ir) sg[k] = polaritySign(p.ch[k].ir, fs);
      const vals = Object.values(sg).filter(Boolean); if (vals.length < 3) continue;
      const maj = Math.sign(vals.reduce((a, b) => a + b, 0)); if (!maj) continue;
      for (const k in sg) { votes[k] = votes[k] || { opp: 0, n: 0 }; if (sg[k]) { votes[k].n++; if (sg[k] !== maj) votes[k].opp++; } }
    }
    return Object.entries(votes).filter(([, v]) => v.n >= 2 && v.opp / v.n >= 0.7).map(([k, v]) => ({ k: +k, opp: v.opp, n: v.n }));
  }

  /* ---------- bassi MIMO (punto 6): parte dalla soluzione "livello + ritardo + polarità" delle casse di supporto e la
     trasforma in un filtro FIR per ogni cassa di supporto, calcolato insieme su tutti i punti (minimi quadrati, frequenza
     per frequenza): l'obiettivo in ogni punto è la stessa risposta liscia, con lo stesso tempo di arrivo e senza la coda
     delle risonanze della stanza. Un termine di regolarizzazione tiene i filtri vicini alla soluzione di partenza e un limite
     ne frena il guadagno. Si tiene solo se migliora davvero (posti più uguali, curva più liscia, rimbombo più corto). ----------
     pos: [{w, sub:{re,im,arr,ir}, it:{k:{re,im,arr,ir}}}]   art: risultato di bassSupport   opts: {fs, xover, taps} */
  function mimoRefine(pos, art, opts) {
    const fs = opts.fs || 48000, xo = opts.xover || 80, N = opts.taps || 16384, own = art.own || 0;
    const sups = art.sup || []; if (!sups.length || !pos.length) return null;
    if (!pos.every(p => p.sub.ir && sups.every(s => p.it[s.ch] && p.it[s.ch].ir))) return null;
    const K = sups.length, fTop = Math.min(200, xo * 1.6);
    const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c], ex = (f, ms) => { const ph = -2 * Math.PI * f * ms / 1000; return [Math.cos(ph), Math.sin(ph)]; };
    const g0 = sups.map(s => Math.pow(10, s.gainDb / 20) * (s.inv ? -1 : 1));
    const X0 = (k, f) => { const e = ex(f, sups[k].delayMs); return [g0[k] * e[0], g0[k] * e[1]]; };
    // 1) risposte all'impulso dei bassi di ogni sorgente in ogni punto (sottocampionate, tutte sulla stessa scala dei tempi del punto)
    const DEC = 32, fsd = fs / DEC, Ld = Math.round(0.6 * fsd), NF = pow2(Ld * 2);
    const run = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], o = c[0] * v + z1; z1 = c[1] * v - c[4] * o + z2; z2 = c[2] * v - c[5] * o; y[i] = o; } return y; };
    const lp = DSP.biquadCoefs('lowpass', Math.min(xo, 120), DSP.BW_DB, 0, fs);
    const dec = h => { const d = new Float64Array(Math.ceil(h.length / DEC)); for (let i = 0; i < d.length; i++) d[i] = h[i * DEC] || 0; return d; };
    const prep = (m, hp) => { let h = run(lp, run(lp, Float64Array.from(irDec(m.ir)))); if (hp) h = run(DSP.biquadCoefs('highpass', hp, DSP.BW_DB, 0, fs), h); return dec(h); };
    const place = (d, t0, base, dMs) => { const y = new Float64Array(NF), off = (t0 - base + dMs / 1000) * fsd; for (let i = 0; i < d.length; i++) { const x = i + off, i0 = Math.floor(x); if (i0 < 0 || i0 + 1 >= Ld) continue; const t = x - i0; y[i0] += d[i] * (1 - t); y[i0 + 1] += d[i] * t; } return y; };
    const spec = y => { const re = Float64Array.from(y), im = new Float64Array(NF); fft(re, im); return [re, im]; };
    const bins = []; for (let n = 1; n < NF / 2; n++) { const f = n * fsd / NF; if (f > fTop) break; if (f >= 15) bins.push(n); }
    const W = pos.map(p => p.w || 1), Wt = W.reduce((a, b) => a + b, 0);
    const D = pos.map(p => {
      const base = Math.min(p.sub.arr || 0, ...sups.map(s => p.it[s.ch].arr || 0)) - 0.03;
      const S = spec(place(prep(p.sub, 0), (p.sub.arr || 0) - 0.02, base, own));
      const H = sups.map(s => spec(place(prep(p.it[s.ch], s.hp), (p.it[s.ch].arr || 0) - 0.02, base, 0)));
      return { S, H };
    });
    const fOf = n => n * fsd / NF;
    // 3) ottimizzazione diretta: ogni cassa di supporto ha un filtro = soluzione di partenza x (1 + somma di "campane" complesse
    //    a 1/3 d'ottava tra 20 Hz e il bordo della banda). Si cercano i coefficienti che migliorano davvero il punteggio
    //    (posti più uguali, curva più liscia, rimbombo più corto), un passo alla volta: il risultato non può essere peggiore.
    const gLim = g0.map(g => Math.max(Math.abs(g), 1) * 2);
    const cents = []; for (let f = 22; f <= fTop * 1.05; f *= Math.pow(2, 1 / 3)) cents.push(f);
    const nMax = Math.min(NF / 2, Math.ceil(fTop * 1.6 * NF / fsd));
    const Bv = cents.map(fc => { const a = new Float64Array(nMax + 1); for (let n = 1; n <= nMax; n++) { const z = Math.log2(fOf(n) / fc) / (1 / 3); a[n] = Math.exp(-0.5 * z * z * 2.2); } return a; });
    const C = Array.from({ length: K }, () => cents.map(() => [0, 0]));
    const Ycache = Array.from({ length: K }, () => new Float64Array((nMax + 1) * 2));
    const updY = k => { const Y = Ycache[k]; for (let n = 0; n <= nMax; n++) { let r = 1, m = 0; for (let b = 0; b < cents.length; b++) { const w = Bv[b][n]; if (w < 1e-4) continue; r += C[k][b][0] * w; m += C[k][b][1] * w; } Y[2 * n] = g0[k] * r; Y[2 * n + 1] = g0[k] * m; } };
    for (let k = 0; k < K; k++) updY(k);
    const Yn = (k, n) => n <= nMax ? [Ycache[k][2 * n], Ycache[k][2 * n + 1]] : [g0[k], 0];
    const XnOf = (k, n) => mul(Yn(k, n), ex(fOf(n), sups[k].delayMs));
    const okGain = k => { for (let n = 0; n <= nMax; n++) if (Math.hypot(Ycache[k][2 * n], Ycache[k][2 * n + 1]) > gLim[k]) return false; return true; };
    const Yat = (k, f) => { const x = f * NF / fsd; if (x >= nMax) return [g0[k], 0]; const a = Math.floor(x), t = x - a, A = Yn(k, a), B = Yn(k, a + 1); return [A[0] * (1 - t) + B[0] * t, A[1] * (1 - t) + B[1] * t]; };
    // 5) confronto prima/dopo sullo stesso modello: posti, irregolarità (25-160 Hz) e rimbombo
    const statOf = Xf => {
      const sb = bins.filter(n => fOf(n) >= 25 && fOf(n) <= Math.min(160, xo * 1.5)); let sd = 0; const cur = [];
      const ys = pos.map(() => null);
      for (const n of sb) { let s1 = 0, s2 = 0; pos.forEach((p, s) => { let v = [D[s].S[0][n], D[s].S[1][n]]; for (let k = 0; k < K; k++) { const u = mul([D[s].H[k][0][n], D[s].H[k][1][n]], Xf(k, n)); v = [v[0] + u[0], v[1] + u[1]]; } const db = 10 * Math.log10(v[0] ** 2 + v[1] ** 2 + 1e-30); s1 += W[s] * db; s2 += W[s] * db * db; }); const m = s1 / Wt; cur.push(m); sd += Math.sqrt(Math.max(0, s2 / Wt - m * m)); }
      // curva media smussata a 1/6 d'ottava prima di misurarne l'irregolarità (come si sente)
      const sm = cur.map((v, j) => { const f = fOf(sb[j]); let t = 0, c = 0; sb.forEach((n, q) => { const g = fOf(n); if (g >= f / 1.06 && g <= f * 1.06) { t += cur[q]; c++; } }); return t / c; });
      const mc = sm.reduce((a, b) => a + b, 0) / sm.length;
      return { sdSeats: sd / sb.length, sdFreq: Math.sqrt(sm.reduce((t, v) => t + (v - mc) ** 2, 0) / sm.length) };
    };
    const edtFrom = Xf => { let tot = 0; pos.forEach((p, s) => { const re = new Float64Array(NF), im = new Float64Array(NF);
      for (let n = 0; n <= NF / 2; n++) { let v = [D[s].S[0][n], D[s].S[1][n]]; for (let k = 0; k < K; k++) { const u = mul([D[s].H[k][0][n], D[s].H[k][1][n]], Xf(k, n)); v = [v[0] + u[0], v[1] + u[1]]; } re[n] = v[0]; im[n] = v[1]; if (n > 0 && n < NF / 2) { re[NF - n] = v[0]; im[NF - n] = -v[1]; } }
      fft(re, im, true); tot += W[s] * edtIR(re.subarray(0, Ld), fsd); }); return tot / Wt; };
    const evalX = Xf => { const r = statOf(Xf); r.edt = edtFrom(Xf); r.s = 1.2 * r.sdSeats + 0.8 * r.sdFreq + 0.015 * r.edt; return r; };
    const b = evalX((k, n) => X0(k, fOf(n)));
    let best = b;
    const steps = opts.steps || [0.3, 0.12];
    for (const st of steps) for (let k = 0; k < K; k++) for (let q = 0; q < cents.length; q++) for (const comp of [0, 1]) {
      let improved = true, guard = 0;
      while (improved && guard++ < 4) {
        improved = false;
        for (const sg of [1, -1]) {
          C[k][q][comp] += sg * st; updY(k);
          const r = okGain(k) ? evalX(XnOf) : null;
          if (r && r.s < best.s - 1e-3) { best = r; improved = true; break; }
          C[k][q][comp] -= sg * st; updY(k);
        }
      }
    }
    const a = best;
    // 4) FIR di ogni cassa di supporto alla frequenza vera
    const fir = {}, Hk = [];
    for (let k = 0; k < K; k++) {
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let n = 0; n <= N / 2; n++) { const f = n * fs / N, v = mul(Yat(k, f), ex(f, sups[k].delayMs)); re[n] = v[0]; im[n] = v[1]; if (n > 0 && n < N / 2) { re[N - n] = v[0]; im[N - n] = -v[1]; } }
      im[0] = 0; im[N / 2] = 0; fft(re, im, true);
      const h = new Float32Array(N), fo = Math.round(N * 0.25);
      for (let n = 0; n < N; n++) { let w = 1; if (n > N - fo) w = 0.5 + 0.5 * Math.cos(Math.PI * (n - (N - fo)) / fo); h[n] = re[n] * w; }
      fir[sups[k].ch] = h; Hk.push(h);
    }
    // 6) risposta complessa su tutta la griglia (per l'EQ del sub): partenza + effetto dei filtri MIMO dove cambiano
    const hpH = sups.map(s => s.hp ? DSP.biquadCoefs('highpass', s.hp, DSP.BW_DB, 0, fs) : null);
    const comb = pos.map(p => { const c0 = withSupport(p.sub, sups.map(s => ({ ...s, h: p.it[s.ch] })), fs, own), re = c0.re.slice(), im = c0.im.slice();
      for (let i = 0; i < GRID.length; i++) { const f = GRID[i]; if (f > fTop) break;
        for (let k = 0; k < K; k++) { const h = p.it[sups[k].ch]; let u = [h.re[i], h.im[i]]; if (hpH[k]) u = mul(u, DSP.biquadH(hpH[k], f, fs)); const x0 = X0(k, f), x1 = mul(Yat(k, f), ex(f, sups[k].delayMs)); u = mul(u, [x1[0] - x0[0], x1[1] - x0[1]]); re[i] += u[0]; im[i] += u[1]; } }
      return { re, im, mag: re.map((r, i) => 10 * Math.log10(r * r + im[i] * im[i] + 1e-24)) }; });
    return { fir, comb, before: b, after: a, better: a.s < b.s - 0.3, own };
  }
  function csolve(Ar, Ai, br, bi) {
    const n = br.length, R = Ar.map(r => r.slice()), I = Ai.map(r => r.slice()), xr = br.slice(), xi = bi.slice();
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.hypot(R[r][c], I[r][c]) > Math.hypot(R[p][c], I[p][c])) p = r;
      [R[c], R[p]] = [R[p], R[c]]; [I[c], I[p]] = [I[p], I[c]]; [xr[c], xr[p]] = [xr[p], xr[c]]; [xi[c], xi[p]] = [xi[p], xi[c]];
      const dr = R[c][c], di = I[c][c], dd = dr * dr + di * di || 1e-30;
      for (let r = c + 1; r < n; r++) {
        const fr = (R[r][c] * dr + I[r][c] * di) / dd, fi = (I[r][c] * dr - R[r][c] * di) / dd;
        for (let q = c; q < n; q++) { const ar = R[c][q], ai = I[c][q]; R[r][q] -= fr * ar - fi * ai; I[r][q] -= fr * ai + fi * ar; }
        const ar = xr[c], ai = xi[c]; xr[r] -= fr * ar - fi * ai; xi[r] -= fr * ai + fi * ar;
      }
    }
    const out = new Array(n);
    for (let c = n - 1; c >= 0; c--) {
      let sr = xr[c], si = xi[c];
      for (let q = c + 1; q < n; q++) { const [yr, yi] = out[q]; sr -= R[c][q] * yr - I[c][q] * yi; si -= R[c][q] * yi + I[c][q] * yr; }
      const dr = R[c][c], di = I[c][c], dd = dr * dr + di * di || 1e-30;
      out[c] = [(sr * dr + si * di) / dd, (si * dr - sr * di) / dd];
    }
    return out;
  }
  // risposte all'impulso dei bassi in ogni punto (sottocampionate): sub (passa-basso, ritardo proprio) + casse di supporto
  // (livello/ritardo oppure FIR). Servono per il rimbombo (EDT) e per l'obiettivo dei filtri MIMO.
  function bassIRs(pos, sups, own, fs, xo, firs) {
    if (!pos.every(p => p.sub.ir && sups.every(s => p.it[s.ch] && p.it[s.ch].ir))) return null;
    const DEC = 32, fsd = fs / DEC, Ld = Math.round(0.6 * fsd);
    const run = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], o = c[0] * v + z1; z1 = c[1] * v - c[4] * o + z2; z2 = c[2] * v - c[5] * o; y[i] = o; } return y; };
    const lp = DSP.biquadCoefs('lowpass', Math.min(xo, 120), DSP.BW_DB, 0, fs), aa = DSP.biquadCoefs('lowpass', 300, DSP.BW_DB, 0, fs);
    const dec = h => { const d = new Float64Array(Math.ceil(h.length / DEC)); for (let i = 0; i < d.length; i++) d[i] = h[i * DEC] || 0; return d; };
    const firD = firs ? firs.map(h => dec(run(aa, run(aa, Float64Array.from(h)))).map(v => v * DEC)) : null;
    return pos.map(p => {
      const y = new Float64Array(Ld), base = Math.min(p.sub.arr || 0, ...sups.map(s => p.it[s.ch].arr || 0)) - 0.03;
      const add = (d, t0, dMs, g) => { const off = (t0 - base + dMs / 1000) * fsd; for (let i = 0; i < d.length; i++) { const x = i + off, i0 = Math.floor(x); if (i0 < 0 || i0 + 1 >= Ld) continue; const t = x - i0; y[i0] += g * d[i] * (1 - t); y[i0 + 1] += g * d[i] * t; } };
      const prep = (m, hp) => { let h = run(lp, run(lp, Float64Array.from(irDec(m.ir)))); if (hp) h = run(DSP.biquadCoefs('highpass', hp, DSP.BW_DB, 0, fs), h); return dec(h); };
      add(prep(p.sub, 0), (p.sub.arr || 0) - 0.02, own, 1);
      sups.forEach((s, k) => {
        const d = prep(p.it[s.ch], s.hp);
        if (!firD) add(d, (p.it[s.ch].arr || 0) - 0.02, s.delayMs, Math.pow(10, s.gainDb / 20) * (s.inv ? -1 : 1));
        else { const c = new Float64Array(Math.min(Ld, d.length + firD[k].length)); for (let i = 0; i < d.length; i++) { if (!d[i]) continue; for (let j = 0; j < firD[k].length && i + j < c.length; j++) c[i + j] += d[i] * firD[k][j]; } add(c, (p.it[s.ch].arr || 0) - 0.02, 0, 1); }
      });
      return { y, fsd, w: p.w || 1 };
    });
  }
  function edtIR(y, fsd) {
    const e = y.map(v => v * v); let pk = 0; for (let i = 1; i < e.length; i++) if (e[i] > e[pk]) pk = i; let all = 0; for (let i = pk; i < e.length; i++) all += e[i];
    let acc = all; for (let i = pk; i < e.length; i++) { acc -= e[i]; if (acc < all * 0.1) return (i - pk) / fsd * 6000; } return (e.length - pk) / fsd * 6000;
  }
  function edtOf(pos, sups, own, fs, xo, firs) {
    const L = bassIRs(pos, sups, own, fs, xo, firs); if (!L) return null;
    let tot = 0, wt = 0; for (const r of L) { tot += r.w * edtIR(r.y, r.fsd); wt += r.w; } return tot / wt;
  }
  // risposta complessa del sub con il supporto, per un punto (per calcolare poi l'EQ del sub sull'insieme)
  function withSupport(sub, sups, fs, own) {
    let re = sub.re.slice(), im = sub.im.slice();
    if (own) { re = re.map((r, i) => { const ph = -2 * Math.PI * GRID[i] * own / 1000; return r * Math.cos(ph) - im[i] * Math.sin(ph); }); im = sub.im.map((m, i) => { const ph = -2 * Math.PI * GRID[i] * own / 1000; return sub.re[i] * Math.sin(ph) + m * Math.cos(ph); }); }
    for (const s of sups) {
      const h = s.h, hpC = s.hp ? DSP.biquadCoefs('highpass', s.hp, DSP.BW_DB, 0, fs) : null, g = Math.pow(10, s.gainDb / 20) * (s.inv ? -1 : 1);
      for (let i = 0; i < GRID.length; i++) { const f = GRID[i]; const [c, d] = hpC ? DSP.biquadH(hpC, f, fs) : [1, 0]; ph = -2 * Math.PI * f * s.delayMs / 1000, pc = Math.cos(ph) * g, ps = Math.sin(ph) * g;
        let r = h.re[i] * c - h.im[i] * d, m = h.re[i] * d + h.im[i] * c; [r, m] = [r * pc - m * ps, r * ps + m * pc]; re[i] += r; im[i] += m; }
    }
    return { re, im, mag: re.map((r, i) => 10 * Math.log10(r * r + im[i] * im[i] + 1e-24)) };
  }

  /* ---------- dispersione tra le posizioni (min/max) ---------- */
  function spread(list, frac = 6) {
    const sm = list.map(m => smooth(m, frac));
    return { lo: GRID.map((_, i) => Math.min(...sm.map(m => m[i]))), hi: GRID.map((_, i) => Math.max(...sm.map(m => m[i]))) };
  }
  /* ---------- risposte all'impulso salvate in base64 (Float32) ---------- */
  function irEnc(a) { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return (typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(s, 'binary').toString('base64')); }
  function irDec(s) { const b = typeof atob !== 'undefined' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); }
  /* ---------- convoluzione veloce ---------- */
  function convolve(a, b, outLen) {
    const n = outLen || (a.length + b.length - 1), N = pow2(a.length + b.length);
    const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
    ar.set(a); br.set(b); fft(ar, ai); fft(br, bi);
    for (let k = 0; k < N; k++) { const r = ar[k] * br[k] - ai[k] * bi[k], i = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; ai[k] = i; }
    fft(ar, ai, true); return Float32Array.from(ar.subarray(0, n));
  }
  // risposta al gradino normalizzata (per il grafico nel tempo)
  function stepResp(ir, fs, ms = 60, preMs = 5) {
    const { onset: o } = onset(ir, fs); const a = Math.max(0, o - Math.round(fs * preMs / 1000)), b = Math.min(ir.length, a + Math.round(fs * ms / 1000));
    const st = []; let s = 0; for (let i = a; i < b; i++) { s += ir[i]; st.push(s); }
    const m = Math.max(1e-12, ...st.map(Math.abs)); const imp = []; let mi = 1e-12; for (let i = a; i < b; i++) mi = Math.max(mi, Math.abs(ir[i])); for (let i = a; i < b; i++) imp.push(ir[i] / mi);
    return { step: st.map(v => v / m), imp, t0: (a - o) / fs * 1000, dt: 1000 / fs };
  }

  /* ---------- correzione a fase mista (magnitudine e fase): magnitudine + fase in eccesso alle basse frequenze ----------
     irs: risposte all'impulso dello stesso canale nelle varie posizioni, w: pesi.
     Restituisce un FIR = (FIR a fase minima della magnitudine) * (passa-tutto che raddrizza la fase in eccesso sotto fMix),
     con un ritardo fisso 'pre' uguale per tutti i canali. */
  function designMixed(meas, irs, w, opts) {
    const fs = opts.fs || 48000, taps = opts.taps || 16384, pre = opts.pre || 1024, fMix = opts.fMix || 350, maxGd = (opts.maxGdMs || 15) / 1000;
    const mp = designFIR(meas, { ...opts, taps: Math.min(8192, taps / 2) });
    const N = 4 * pow2(taps);
    // media complessa delle posizioni, ciascuna allineata al proprio arrivo
    const avR = new Float64Array(N), avI = new Float64Array(N); let wt = 0;
    irs.forEach((ir, j) => {
      if (!ir) return; const { onset: o } = onset(ir, fs); const a = Math.max(0, o - Math.round(fs * 0.001));
      const L = Math.min(ir.length - a, Math.round(fs * 0.5)), re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < L; i++) { const fo = i > L * 0.7 ? 0.5 + 0.5 * Math.cos(Math.PI * (i - L * 0.7) / (L * 0.3)) : 1; re[i] = ir[a + i] * fo; }
      fft(re, im); const q = w[j] || 1; for (let k = 0; k < N; k++) { avR[k] += q * re[k]; avI[k] += q * im[k]; } wt += q;
    });
    if (!wt) return { ...mp, mixed: false, pre: 0 };
    // fase minima della media (cepstro)
    const cr = new Float64Array(N), ci = new Float64Array(N);
    for (let k = 0; k < N; k++) cr[k] = Math.log(Math.sqrt(avR[k] * avR[k] + avI[k] * avI[k]) / wt + 1e-12);
    fft(cr, ci, true); for (let n = 1; n < N / 2; n++) { cr[n] *= 2; ci[n] *= 2; } for (let n = N / 2 + 1; n < N; n++) { cr[n] = 0; ci[n] = 0; } fft(cr, ci);
    // fase in eccesso srotolata, ritardo di gruppo lisciato e limitato
    const K = Math.floor(N / 2), dw = 2 * Math.PI * fs / N; const ex = new Float64Array(K + 1); let prev = 0, acc = 0;
    for (let k = 0; k <= K; k++) { let p = Math.atan2(avI[k], avR[k]) - ci[k]; let d = p - prev; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); acc += d; prev = p; ex[k] = acc; }
    const gd = new Float64Array(K + 1); for (let k = 1; k <= K; k++) gd[k] = -(ex[k] - ex[k - 1]) / dw;
    const gs = new Float64Array(K + 1);
    for (let k = 1; k <= K; k++) { const f = k * fs / N; const h = Math.max(1, Math.round(k * (Math.pow(2, 1 / 6) - 1))); let s = 0, c = 0; for (let j = Math.max(1, k - h); j <= Math.min(K, k + h); j++) { s += gd[j]; c++; } gs[k] = s / c; }
    const ref = (() => { let s = 0, c = 0; for (let k = 1; k <= K; k++) { const f = k * fs / N; if (f >= fMix && f < fMix * 1.5) { s += gs[k]; c++; } } return c ? s / c : 0; })();
    const ph = new Float64Array(K + 1); let phi = 0;
    for (let k = 1; k <= K; k++) {
      const f = k * fs / N; let fade = f < 15 ? 0 : f < 20 ? (f - 15) / 5 : f <= fMix ? 1 : f < fMix * 1.5 ? 0.5 + 0.5 * Math.cos(Math.PI * (f - fMix) / (fMix * 0.5)) : 0;
      const g = Math.max(-maxGd, Math.min(maxGd, gs[k] - ref)) * fade; phi += g * dw; ph[k] = phi; // correzione = opposto del ritardo in eccesso
    }
    // passa-tutto con ritardo 'pre'
    const ar = new Float64Array(N), ai = new Float64Array(N);
    for (let k = 0; k <= K; k++) { const p = ph[k] - k * dw * pre / fs; ar[k] = Math.cos(p); ai[k] = Math.sin(p); if (k > 0 && k < K) { ar[N - k] = ar[k]; ai[N - k] = -ai[k]; } }
    fft(ar, ai, true);
    const apL = Math.min(taps, N), ap = new Float32Array(apL), fo = Math.round(apL * 0.15);
    for (let n = 0; n < apL; n++) { let wv = 1; if (n > apL - fo) wv = 0.5 + 0.5 * Math.cos(Math.PI * (n - (apL - fo)) / fo); ap[n] = ar[n] * wv; }
    const fir = convolve(mp.fir, ap, taps);
    const fo2 = Math.round(taps * 0.05); for (let n = taps - fo2; n < taps; n++) fir[n] *= 0.5 + 0.5 * Math.cos(Math.PI * (n - (taps - fo2)) / fo2);
    return { ...mp, fir, mixed: true, pre };
  }
  // FIR a fase minima con un ritardo fisso (per allineare i canali senza correzione di fase al ritardo della fase mista)
  function delayFir(h, pre, taps) { const o = new Float32Array(taps); for (let i = 0; i < h.length && i + pre < taps; i++) o[i + pre] = h[i]; return o; }


  /* ---------- controllo dei collegamenti ---------- */
  // p0: microfono al posto principale, p1: lo stesso microfono spostato di circa 40 cm verso sinistra (guardando lo schermo)
  // ogni canale: { arr (s), mag (dB sulla GRID), snr (dB) }.
  // La polarità delle casse non si controlla: misurata in una stanza vera non è affidabile (provato su misure reali)
  // risultato: elenco di controlli { k, sev: 'ok' | 'warn' | 'bad', code, v } e l'esito delle coppie sinistra/destra
  function checkConn(p0, p1, chs) {
    const out = [], has = k => p0 && p0[k];
    const lvl = {}; for (const k of chs) if (has(k)) lvl[k] = bandMean(smooth(p0[k].mag, 3), 500, 2000);
    const mains = chs.filter(k => k !== 3 && has(k) && p0[k].snr >= 12);
    const med = mains.length ? mains.map(k => lvl[k]).sort((a, b) => a - b)[Math.floor(mains.length / 2)] : 0;
    // segnale: assente o debole
    for (const k of chs) {
      if (!has(k)) continue; const s = p0[k].snr;
      if (s < 12) out.push({ k, sev: 'bad', code: 'silent', v: s });
      else if (s < 25) out.push({ k, sev: 'warn', code: 'weak', v: s });
    }
    // volume molto diverso dalle altre casse
    if (mains.length >= 2) for (const k of mains) { const d = lvl[k] - med; if (Math.abs(d) > 10) out.push({ k, sev: 'warn', code: d > 0 ? 'loud' : 'quiet', v: Math.round(Math.abs(d)) }); }
    // sub e centrale scambiati: sul canale del sub suona una cassa con gli alti, oppure sul centrale non ci sono alti
    const hiLo = k => { const m = smooth(p0[k].mag, 3); return bandMean(m, 1000, 4000) - bandMean(m, 40, 90); };
    if (has(3) && p0[3].snr >= 12 && hiLo(3) > -12) out.push({ k: 3, sev: 'bad', code: 'fullrange-on-lfe', v: Math.round(hiLo(3)) });
    if (has(2) && p0[2].snr >= 12 && hiLo(2) < -25) out.push({ k: 2, sev: 'bad', code: 'sub-on-center', v: Math.round(hiLo(2)) });
    // sinistra e destra: spostando il microfono verso sinistra la cassa sinistra arriva prima (rispetto alla destra)
    const pairs = [];
    if (p1) for (const [l, r] of [[0, 1], [4, 5], [6, 7]]) {
      if (!chs.includes(l) || !chs.includes(r) || !has(l) || !has(r) || !p1[l] || !p1[r]) continue;
      if (p0[l].snr < 12 || p0[r].snr < 12) continue;
      const d = ((p1[l].arr - p1[r].arr) - (p0[l].arr - p0[r].arr)) * 1000;   // ms: negativo = giusto
      pairs.push({ l, r, d: Math.round(d * 100) / 100, res: d < -0.1 ? 'ok' : d > 0.1 ? 'swapped' : 'unclear' });
    }
    const sw = pairs.filter(p => p.res === 'swapped'), okp = pairs.filter(p => p.res === 'ok');
    let mirrored = false;
    if (sw.length && !okp.length && sw.length >= 2) { mirrored = true; out.push({ k: null, sev: 'warn', code: 'mirrored' }); }
    else for (const p of sw) out.push({ k: p.l, k2: p.r, sev: 'bad', code: pairs.length === 1 ? 'swapped-or-mirrored' : 'swapped', v: p.d });
    for (const p of pairs) if (p.res === 'unclear') out.push({ k: p.l, k2: p.r, sev: 'warn', code: 'unclear', v: p.d });
    const order = { bad: 0, warn: 1, ok: 2 }; out.sort((a, b) => order[a.sev] - order[b.sev]);
    return { items: out, pairs, mirrored, ok: !out.some(x => x.sev === 'bad') };
  }

  /* ---------- risultato della calibrazione in parole semplici ----------
     R: risultato di compute() (ch: meas, target, pred, range, trim, delay), art: bassi su tutti i punti */
  function summary(R) {
    if (!R || !R.ch) return null;
    const ks = Object.keys(R.ch).map(Number), mains = ks.filter(k => k !== 3);
    const idx = (a, b) => GRID.map((f, i) => f >= a && f <= b ? i : -1).filter(i => i >= 0);
    // scostamento dall'obiettivo (dB, scarto quadratico medio, livello tolto), nella zona che la correzione può toccare
    const dev = (x, t, a, b) => { const I = idx(a, b); if (!I.length) return null; const d = I.map(i => x[i] - t[i]), m = d.reduce((s, v) => s + v, 0) / d.length; return Math.sqrt(d.reduce((s, v) => s + (v - m) * (v - m), 0) / d.length); };
    const pp = (x, t, a, b) => { const d = idx(a, b).map(i => x[i] - t[i]).sort((p, q) => p - q); if (d.length < 4) return null; return d[Math.floor(d.length * 0.95)] - d[Math.floor(d.length * 0.05)]; };
    const mean = a => { const v = a.filter(x => x != null && isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const rng = r => [Math.max(30, r.range ? r.range[0] : 30), Math.min(16000, r.range ? r.range[1] : 16000)];
    const accB = mean(mains.map(k => { const r = R.ch[k], [a, b] = rng(r); return r.target && dev(r.meas, r.target, a, b); }));
    const accA = mean(mains.map(k => { const r = R.ch[k], [a, b] = rng(r); return r.target && r.pred && dev(r.pred, r.target, a, b); }));
    // bassi: picchi e buchi tra 25 e 150 Hz (il sub se c'è, se no la media delle casse frontali)
    const bk = ks.includes(3) ? [3] : mains.filter(k => k <= 1);
    const bassB = mean(bk.map(k => { const r = R.ch[k]; return r.target && pp(r.meas, r.target, Math.max(25, rng(r)[0]), 150); }));
    const bassA = mean(bk.map(k => { const r = R.ch[k]; return r.target && r.pred && pp(r.pred, r.target, Math.max(25, rng(r)[0]), 150); }));
    // voce: centrale (o frontali) tra 300 Hz e 4 kHz
    const vk = ks.includes(2) ? [2] : mains.filter(k => k <= 1);
    const voB = mean(vk.map(k => { const r = R.ch[k]; return r.target && dev(r.meas, r.target, 300, 4000); }));
    const voA = mean(vk.map(k => { const r = R.ch[k]; return r.target && r.pred && dev(r.pred, r.target, 300, 4000); }));
    // soglie severe: 100 solo con scarto medio ≤ 0,5 dB e bassi entro ±1,5 dB (3 dB picco-picco), cosa che una stanza vera non fa;
    // il «dopo» è calcolato sulla media dei punti, quindi resta sotto il 97 (il voto vero lo dà la Misura di verifica)
    const sAcc = d => d == null ? null : Math.max(0, Math.min(100, 100 - 15 * (d - 0.5)));
    const sBass = d => d == null ? null : Math.max(0, Math.min(100, 100 - 3.5 * (d - 3)));
    const score = (a, b, cap) => { const x = sAcc(a), y = sBass(b); const v = Math.round(x == null ? y : y == null ? x : 0.6 * x + 0.4 * y); return cap ? Math.min(cap, v) : v; };
    const art = R.art && R.art.sup && R.art.sup.length ? R.art : null;
    const trims = mains.map(k => R.ch[k].trim), delays = ks.map(k => R.ch[k].delay || 0);
    const r1 = v => v == null ? null : Math.round(v * 10) / 10;
    return {
      n: ks.length, accBefore: r1(accB), accAfter: r1(accA), bassBefore: r1(bassB), bassAfter: r1(bassA), voiceBefore: r1(voB), voiceAfter: r1(voA),
      seatsBefore: art ? r1(art.before.sdSeats) : null, seatsAfter: art ? r1(art.after.sdSeats) : null,
      edtBefore: art && R.art.decay ? Math.round(art.before.edt) : null, edtAfter: art && R.art.decay ? Math.round(art.after.edt) : null,
      levelSpread: trims.length ? r1(Math.max(...trims) - Math.min(...trims)) : 0, maxDelay: r1(Math.max(0, ...delays)),
      scoreBefore: score(accB, bassB), scoreAfter: score(accA, bassA, 97)
    };
  }

  /* ---------- posizione delle casse dal controllo dei collegamenti ----------
     microfono al posto (p0) e spostato di "shift" metri verso sinistra (p1): per ogni cassa
     la differenza dei tempi d'arrivo, presa rispetto al centrale (o alla media di L e R), dà il seno dell'angolo.
     Risultato: angolo (gradi, 0 = davanti, positivo a destra; ambiguo davanti/dietro) e distanza relativa (m) */
  function speakerAngles(p0, p1, chs, shift = 0.4) {
    if (!p0 || !p1) return null;
    const ok = k => p0[k] && p1[k] && p0[k].snr >= 20 && p1[k].snr >= 20;
    const d = k => (p1[k].arr - p0[k].arr) * 343;        // metri in più verso la cassa (più l'offset di misura, uguale per tutte)
    let ref = null, refSin = 0;
    if (chs.includes(2) && ok(2)) ref = d(2);
    else if (ok(0) && ok(1)) ref = (d(0) + d(1)) / 2;   // L e R simmetriche: la media sta davanti
    if (ref == null) return null;
    const main = chs.filter(k => k !== 3 && ok(k)), far = Math.max(...main.map(k => p0[k].arr));
    const out = {};
    for (const k of main) {
      const sn = Math.max(-1, Math.min(1, (d(k) - ref) / shift + refSin));   // spostarsi a sinistra allontana le casse di destra
      out[k] = { sin: Math.round(sn * 100) / 100, deg: Math.round(Math.asin(sn) * 180 / Math.PI), closer: Math.round((far - p0[k].arr) * 343 * 100) / 100 };
    }
    return out;
  }
  // controlla gli angoli con quelli consigliati (ITU-R BS.775 e Dolby): frontali 22–30°, surround 90–110°, posteriori 135–150°
  function placementAdvice(ang, lay) {
    if (!ang) return [];
    const out = [], A = k => ang[k] && Math.abs(ang[k].deg), side = k => ang[k] && ang[k].sin;
    // la misura è approssimata (spostamento a mano, casse vicine): si avvisa solo quando si è chiaramente fuori
    for (const k of [0, 1]) if (ang[k]) { const a = A(k); out.push({ k, sev: a < 15 || a > 38 ? 'warn' : 'ok', code: 'front', v: a }); }
    if (ang[0] && ang[1]) { const dd = Math.abs(A(0) - A(1)); if (dd > 8) out.push({ k: 0, k2: 1, sev: 'warn', code: 'asym', v: dd }); }
    if ((ang[0] && ang[0].sin > 0.05) || (ang[1] && ang[1].sin < -0.05)) out.push({ k: 0, sev: 'warn', code: 'lr-side' });
    // surround: il seno vicino a 1 vuol dire di lato (tra circa 65° e 115°); più piccolo = troppo avanti o troppo dietro
    for (const k of [4, 5]) if (ang[k]) { const s = Math.abs(side(k)); out.push({ k, sev: s < 0.7 ? 'warn' : 'ok', code: lay === '7.1' ? 'side71' : 'side', v: Math.round(Math.asin(Math.min(1, s)) * 180 / Math.PI) }); }
    for (const k of [6, 7]) if (ang[k]) { const s = Math.abs(side(k)); out.push({ k, sev: s > 0.85 ? 'warn' : 'ok', code: 'rear', v: Math.round(Math.asin(Math.min(1, s)) * 180 / Math.PI) }); }
    // distanze: una cassa molto più vicina delle altre (i ritardi la compensano, ma il suono resta sbilanciato)
    const ks = Object.keys(ang).map(Number).filter(k => k !== 3);
    for (const k of ks) if (ang[k].closer > 1.5) out.push({ k, sev: 'warn', code: 'near', v: ang[k].closer });
    return out;
  }

  /* ---------- consigli per la stanza: onde stazionarie, buchi che la correzione non riempie, rimbombo, simmetria ----------
     R: risultato della calibrazione (ch: meas, target, pred), dims: { l, w, h } in metri (facoltative) */
  function roomAdvice(R, dims) {
    if (!R || !R.ch) return [];
    const out = [], ks = Object.keys(R.ch).map(Number);
    const bk = ks.includes(3) ? 3 : ks.includes(0) ? 0 : ks[0], r = R.ch[bk];
    if (!r || !r.target) return out;
    const idx = GRID.map((f, i) => f >= 20 && f <= 200 ? i : -1).filter(i => i >= 0);
    const ref = idx.map(i => r.meas[i] - r.target[i]).sort((a, b) => a - b)[Math.floor(idx.length / 2)];
    const dv = idx.map(i => r.meas[i] - r.target[i] - ref);
    const peaks = [], dips = [];
    for (let j = 3; j < idx.length - 3; j++) {
      const v = dv[j], win = dv.slice(j - 3, j + 4);
      if (v > 5 && v === Math.max(...win)) peaks.push({ f: GRID[idx[j]], db: v });
      if (v < -6 && v === Math.min(...win)) { const after = r.pred ? r.pred[idx[j]] - r.target[idx[j]] - ref : v; dips.push({ f: GRID[idx[j]], db: v, after }); }
    }
    const modes = [];
    if (dims) for (const [key, L] of [['l', dims.l], ['w', dims.w], ['h', dims.h]]) if (L > 1) for (let n = 1; n <= 4; n++) modes.push({ key, n, f: n * 343 / (2 * L), L });
    const name = f => { const m = modes.filter(x => Math.abs(x.f - f) / f < 0.06).sort((a, b) => Math.abs(a.f - f) - Math.abs(b.f - f))[0]; return m ? { key: m.key, n: m.n, L: m.L } : null; };
    peaks.sort((a, b) => b.db - a.db).slice(0, 3).forEach(p => out.push({ sev: p.db > 9 ? 'warn' : 'info', code: 'peak', f: Math.round(p.f), db: Math.round(p.db), dist: Math.round(343 / (2 * p.f) * 10) / 10, mode: name(p.f) }));
    dips.filter(d => d.after < -4).sort((a, b) => a.after - b.after).slice(0, 2).forEach(d => out.push({ sev: 'warn', code: 'dip', f: Math.round(d.f), db: Math.round(-d.db), mode: name(d.f) }));
    const art = R.art;
    if (art && art.before) {
      if (art.before.sdSeats > 3.5) out.push({ sev: art.sup && art.sup.length ? 'info' : 'warn', code: 'seats', v: Math.round(art.before.sdSeats * 10) / 10, fixed: !!(art.sup && art.sup.length) });
      if (R.art.decay && art.before.edt > 300) out.push({ sev: 'warn', code: 'boom', v: Math.round(art.before.edt), after: art.sup && art.sup.length ? Math.round(art.after.edt) : null });
    }
    // simmetria: L e R molto diverse sopra i 2 kHz (riflessioni diverse, casse girate diversamente)
    if (R.ch[0] && R.ch[1]) { const hi = k => bandMean(R.ch[k].meas, 2000, 10000) - bandMean(R.ch[k].meas, 300, 1000); const d = hi(0) - hi(1); if (Math.abs(d) > 3) out.push({ sev: 'info', code: 'lr-treble', v: Math.round(Math.abs(d)), louder: d > 0 ? 0 : 1 }); }
    if (!out.length) out.push({ sev: 'ok', code: 'fine' });
    return out;
  }

  /* ---------- manopola del volume come sui processori cinema (Dolby CP650/CP750) ----------
     7.0 = livello di riferimento; da 4 a 10 ogni 0.1 vale 1/3 di dB, sotto il 4 ogni 0.1 vale 2 dB */
  function faderOf(dbRel) { const f = dbRel >= -10 ? 7 + dbRel / (10 / 3) : 4 + (dbRel + 10) / 20; return Math.max(0, Math.min(10, Math.round(f * 10) / 10)); }
  function dbOfFader(f) { return f >= 4 ? (f - 7) * (10 / 3) : -10 + (f - 4) * 20; }
  // livello in dB SPL dal livello del microfono (dBFS RMS, seno a fondo scala = −3 dB) e dal "Sens Factor" del file di calibrazione
  function splOf(rmsDbfs, sens) { return rmsDbfs - sens + 94; }

  // decadimento dei bassi (come una "cascata"): spettro di finestre che partono sempre più tardi nella risposta all'impulso
  function waterfall(ir, fs, o) {
    o = o || {}; const fmax = o.fmax || 300, n = o.slices || 10, step = o.step || 0.03, win = o.win || 0.3;
    let pk = 0; for (let i = 1; i < ir.length; i++) if (Math.abs(ir[i]) > Math.abs(ir[pk])) pk = i;
    const st0 = Math.max(0, pk - Math.round(0.002 * fs)), L = Math.round(win * fs), N = pow2(L * 2), df = fs / N, kmax = Math.min(N / 2, Math.ceil(fmax / df) + 1), k0 = Math.max(1, Math.floor(15 / df));
    const f = []; for (let k = k0; k < kmax; k++) f.push(k * df);
    const slices = []; let ref = -Infinity;
    for (let j = 0; j < n; j++) {
      const a = st0 + Math.round(j * step * fs), re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < L && a + i < ir.length; i++) { const w = i < L * 0.6 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (i - L * 0.6) / (L * 0.4)); re[i] = ir[a + i] * w; }
      fft(re, im, false); const db = []; for (let k = k0; k < kmax; k++) db.push(10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-20));
      // media su 1/6 d'ottava (in potenza): righe leggibili invece di mille punte
      const sm = db.map((_, i) => { const fc = f[i], lo = fc / Math.pow(2, 1 / 12), hi = fc * Math.pow(2, 1 / 12); let a = 0, c = 0; for (let q = i; q >= 0 && f[q] >= lo; q--) { a += Math.pow(10, db[q] / 10); c++; } for (let q = i + 1; q < f.length && f[q] <= hi; q++) { a += Math.pow(10, db[q] / 10); c++; } return 10 * Math.log10(a / c); });
      if (j === 0) ref = Math.max(...sm); slices.push({ t: j * step * 1000, db: sm.map(v => v - ref) });
    }
    return { f, slices };
  }
  // risonanze assiali teoriche di una stanza rettangolare (f = c / 2L · n)
  function roomModes(L, W, H, fmax) { const c = 343, out = []; [['lunghezza', L], ['larghezza', W], ['altezza', H]].forEach(([nm, d]) => { if (!(d > 0)) return; for (let n = 1; n < 6; n++) { const fr = c / (2 * d) * n; if (fr <= (fmax || 200)) out.push({ f: Math.round(fr * 10) / 10, dim: nm, n }); } }); return out.sort((a, b) => a.f - b.f); }
  /* ---------- bassi per canale (come Dirac ART) ----------
     Per ogni canale j (frontali, surround, LFE) si cercano i filtri G[j][s] con cui le casse s (sub, sub in più e, se scelte,
     le altre casse) riproducono i bassi di j. Per ogni frequenza sotto ~2,5x l'incrocio: minimi quadrati su tutti i punti
     misurati, verso una risposta obiettivo uguale in ogni posto (stesso livello e stesso tempo d'arrivo del canale), con una
     regolarizzazione che tiene i filtri vicini alla soluzione di oggi (bassi al sub) e un limite di guadagno per ogni cassa.
     Si provano più regolarizzazioni, si misura il risultato vero (filtri accorciati) e lo si tiene solo se è migliore:
     posti più uguali, curva più vicina all'obiettivo, rimbombo più corto. Lavora a fs/32 (1500 Hz a 48 kHz).
     in: pos [{w, ch:{k:misura}}], o: {fs, sources, outs, allowed(j,s), xoOf(j), lfeLpf, chain(k,f)->[re,im], sub0(s,f)->[re,im]
         (percorso di oggi dai bassi alla cassa s), hpProt, isSub(s), T, dlyMs}
     out: {dec, dly, latMs, taps:{j:{s:[..]}}, stats:{j:{before,after,used}}} */
  function artPerChannel(pos, o) {
    const fs = o.fs || 48000, dec = DSP.ART_DEC(fs), fsd = fs / dec, NF = o.NF || 2048, T = o.T || 640;
    const dly = Math.round((o.dlyMs || 40) / 1000 * fsd), latS = DSP.artAa(dec).length - 1 + dly * dec, D0 = dly / fsd;
    const W = pos.map(p => p.w || 1), Wt = W.reduce((a, b) => a + b, 0);
    const nTop = Math.ceil(260 * NF / fsd), fOf = n => n * fsd / NF;
    const cx = { mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], ex: t => (f => [Math.cos(-2 * Math.PI * f * t), Math.sin(-2 * Math.PI * f * t)]) };
    const run = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], q = c[0] * v + z1; z1 = c[1] * v - c[4] * q + z2; z2 = c[2] * v - c[5] * q; y[i] = q; } return y; };
    const aa = DSP.biquadCoefs('lowpass', 400, DSP.BW_DB, 0, fs);
    // 1) risposta di ogni cassa in ogni punto, sulla scala dei tempi del punto (l'IR parte 20 ms prima dell'arrivo)
    const ks = [...new Set([...o.sources, ...o.outs])];
    const H = pos.map(p => { const r = {}; for (const k of ks) { const m = p.ch[k]; if (!m || !m.ir) continue;
      let h = run(aa, run(aa, Float64Array.from(irDec(m.ir)))); const Ld = Math.min(Math.floor(h.length / dec), Math.round(0.8 * fsd));
      const re = new Float64Array(NF), im = new Float64Array(NF); for (let i = 0; i < Ld; i++) re[i] = h[i * dec] * dec; fft(re, im);
      const t0 = (m.arr || 0) - 0.02, R = new Float64Array(nTop + 1), I = new Float64Array(nTop + 1);
      for (let n = 0; n <= nTop; n++) { const f = fOf(n), a1 = DSP.biquadH(aa, f, fs), a2 = cx.mul(a1, a1), den = a2[0] * a2[0] + a2[1] * a2[1] + 1e-30, e = cx.ex(t0)(f);
        const v = cx.mul([re[n], im[n]], e), q = cx.mul(v, [a2[0] / den, -a2[1] / den]); R[n] = q[0]; I[n] = q[1]; }
      r[k] = { R, I, arr: m.arr || 0 }; } return r; });
    if (!H.every(r => o.sources.every(k => r[k]) && o.outs.every(k => r[k]))) return null;
    const Hp = (p, k, n) => [H[p][k].R[n], H[p][k].I[n]];
    const lr4 = (t, f, fc) => { const c = DSP.biquadCoefs(t, fc, DSP.BW_DB, 0, fs), a = DSP.biquadH(c, f, fs); return cx.mul(a, a); };
    const smoothDb = (arr, oct) => arr.map((_, n) => { if (n < 1) return arr[1]; const f = fOf(n); let t = 0, c = 0; for (let m = 1; m <= nTop; m++) { const g = fOf(m); if (g >= f / Math.pow(2, oct / 2) && g <= f * Math.pow(2, oct / 2)) { t += arr[m]; c++; } } return c ? t / c : arr[n]; });
    const solveC = (A, b) => { const n = b.length, M = A.map((r, i) => [...r, b[i]]);   // eliminazione di Gauss complessa
      for (let c = 0; c < n; c++) { let pv = c, pm = 0; for (let r = c; r < n; r++) { const m = Math.hypot(...M[r][c]); if (m > pm) { pm = m; pv = r; } } if (pm < 1e-30) return null; [M[c], M[pv]] = [M[pv], M[c]];
        const d = M[c][c], dd = d[0] * d[0] + d[1] * d[1], inv = [d[0] / dd, -d[1] / dd];
        for (let r = 0; r < n; r++) { if (r === c) continue; const fct = cx.mul(M[r][c], inv); if (!fct[0] && !fct[1]) continue; for (let k = c; k <= n; k++) { const t = cx.mul(fct, M[c][k]); M[r][k] = [M[r][k][0] - t[0], M[r][k][1] - t[1]]; } } }
      return M.map((r, i) => cx.mul(r[n], (d => { const dd = d[0] * d[0] + d[1] * d[1]; return [d[0] / dd, -d[1] / dd]; })(M[i][i]))); };
    const toTaps = G => { const re = new Float64Array(NF), im = new Float64Array(NF); for (let n = 0; n <= NF / 2; n++) { const g = G(n); re[n] = g[0]; im[n] = g[1]; if (n > 0 && n < NF / 2) { re[NF - n] = g[0]; im[NF - n] = -g[1]; } }
      fft(re, im, true); const t = new Float64Array(T), fade = Math.round(T * 0.15); for (let i = 0; i < T; i++) t[i] = re[i] * (i >= T - fade ? 0.5 + 0.5 * Math.cos(Math.PI * (i - (T - fade)) / fade) : 1); return t; };
    const spec = t => { const re = new Float64Array(NF), im = new Float64Array(NF); re.set(t); fft(re, im); return n => [re[n], im[n]]; };
    const out = { dec, dly, latMs: latS / fs * 1000, T, taps: {}, stats: {} };
    for (const j of o.sources) {
      const lfe = j === 3, xo = lfe ? (o.lfeLpf || 120) : o.xoOf(j), fTop = Math.min(250, (lfe ? 1.6 : 2.5) * xo), fLo = 15;
      const outs = o.outs.filter(s => o.allowed(j, s)); if (!outs.length) continue;
      // percorso alto del canale (resta sulla sua cassa) e percorso di oggi dei bassi, nello stesso tempo del modello (+D0)
      const P = (p, n) => { if (lfe) return [0, 0]; const f = fOf(n); return cx.mul(cx.mul(cx.mul(Hp(p, j, n), o.chain(j, f)), lr4('highpass', f, xo)), cx.ex(D0)(f)); };
      const G0 = (s, n) => cx.mul(o.sub0(j, s, fOf(n)), cx.ex(D0)(fOf(n)));
      const lpSrc = n => lfe ? lr4('lowpass', fOf(n), xo) : lr4('lowpass', fOf(n), xo);
      const tot = (Gs, p, n) => { let v = P(p, n); const lp = lpSrc(n); for (const s of outs) { const u = cx.mul(cx.mul(Hp(p, s, n), Gs(s, n)), lp); v = [v[0] + u[0], v[1] + u[1]]; } return v; };
      // obiettivo: il livello medio di oggi smussato a 1/2 ottava (tiene la curva calibrata, toglie i modi), uguale e allineato in tutti i posti
      const avgDb = new Float64Array(nTop + 1); for (let n = 1; n <= nTop; n++) { let e = 0; pos.forEach((_, p) => { const v = tot(G0, p, n); e += W[p] * (v[0] * v[0] + v[1] * v[1]); }); avgDb[n] = 10 * Math.log10(e / Wt + 1e-30); }
      const Mdb = smoothDb(avgDb, 0.5);
      const tgt = (p, n) => { const f = fOf(n), mag = Math.pow(10, Mdb[n] / 20), ph = lfe ? (z => { const m = Math.hypot(z[0], z[1]) || 1; return [z[0] / m, z[1] / m]; })(lr4('lowpass', f, xo)) : (a => [a[0], a[1]])((x => [x[0] + lr4('highpass', f, xo)[0], x[1] + lr4('highpass', f, xo)[1]])(lr4('lowpass', f, xo)));
        const tau = H[p][j].arr + (o.delayOf ? o.delayOf(j) / 1000 : 0) + D0; return cx.mul([mag * ph[0], mag * ph[1]], cx.ex(tau)(f)); };
      const lim = s => o.isSub(s) ? 4 * Math.max(...Array.from({ length: nTop }, (_, n) => Math.hypot(...o.sub0(j, s, fOf(n + 1))))) : (o.mainLim ? o.mainLim(s) : 1.41);
      const hpC = DSP.biquadCoefs('highpass', o.hpProt || 40, DSP.BW_DB, 0, fs), prot = (s, f) => o.isSub(s) ? [1, 0] : DSP.biquadH(hpC, f, fs);   // le casse non sub non scendono sotto ~40 Hz
      const metr = Gs => { const b0 = Math.ceil(20 * NF / fsd), b1 = Math.floor(Math.min(200, lfe ? 120 : 2 * xo) * NF / fsd), seatDb = pos.map(() => new Float64Array(nTop + 1));
        for (let n = 1; n <= nTop; n++) pos.forEach((_, p) => { const v = tot(Gs, p, n); seatDb[p][n] = 10 * Math.log10(v[0] * v[0] + v[1] * v[1] + 1e-30); });
        const sm = seatDb.map(a => smoothDb(a, 1 / 6)); let sd = 0, dv = 0, c = 0, bias = 0;
        for (let n = b0; n <= b1; n++) { let m = 0; pos.forEach((_, p) => m += W[p] * sm[p][n]); m /= Wt; let v = 0; pos.forEach((_, p) => v += W[p] * (sm[p][n] - m) ** 2); sd += Math.sqrt(v / Wt);
          let e = 0; pos.forEach((_, p) => e += W[p] * Math.pow(10, sm[p][n] / 10)); dv += (10 * Math.log10(e / Wt) - Mdb[n]) ** 2; bias += 10 * Math.log10(e / Wt) - Mdb[n]; c++; }
        let edt = 0; pos.forEach((_, p) => { const re = new Float64Array(NF), im = new Float64Array(NF); for (let n = 1; n <= nTop; n++) { const v = tot(Gs, p, n); re[n] = v[0]; im[n] = v[1]; re[NF - n] = v[0]; im[NF - n] = -v[1]; } fft(re, im, true); edt += W[p] * edtIR(re.subarray(0, Math.round(0.8 * fsd)), fsd); });
        const r = { sdSeats: sd / c, dev: Math.sqrt(dv / c), bias: bias / c, edt: edt / Wt }; r.score = 1.2 * r.sdSeats + 0.8 * r.dev + 0.015 * r.edt; return r; };
      const fromTaps = tp => { const S = {}; for (const s of outs) S[s] = spec(tp[s]); return (s, n) => S[s](n); };
      const tap0 = {}; for (const s of outs) tap0[s] = toTaps(n => G0(s, n));
      const before = metr(fromTaps(tap0));
      let best = null;
      for (const lam of o.lambdas || [0.3]) {
       let anchor = G0, tp = null, Gsol = null;
       // passi: soluzione per frequenza -> filtro realizzabile (causale e corto) -> nuova soluzione vicina a quel filtro
       for (let pass = 0; pass < (o.passes || 5); pass++) {
        Gsol = {}; for (const s of outs) Gsol[s] = [];
        for (let n = 0; n <= nTop; n++) {
          const f = fOf(n); let wb = 0;
          if (f > fLo && f < fTop) { const lo = Math.log2(f / fLo), hi = Math.log2(fTop / f); wb = Math.min(1, lo / 0.4, hi / 0.5); wb = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, wb)); }
          const g0 = outs.map(s => G0(s, n)), ga = outs.map(s => anchor(s, n));
          if (wb <= 0) { outs.forEach((s, i) => Gsol[s][n] = g0[i]); continue; }
          const lp = lpSrc(n), pr = outs.map(s => prot(s, f));
          const A = pos.map((_, p) => outs.map((s, i) => cx.mul(cx.mul(Hp(p, s, n), lp), pr[i])));
          let u = [1, 0];   // fase comune libera: si cerca il livello giusto, uguale e allineato in tutti i posti
          const tOf = () => pos.map((_, p) => { const d = cx.mul(tgt(p, n), u), q = P(p, n); return [d[0] - q[0], d[1] - q[1]]; });
          let t = tOf();
          const no = outs.length; let e = 0; A.forEach((r, p) => r.forEach(a => e += W[p] * (a[0] * a[0] + a[1] * a[1]))); e /= no * Wt;
          const x0 = outs.map((s, i) => { const q = pr[i], d = q[0] * q[0] + q[1] * q[1] + 1e-30; return cx.mul(ga[i], [q[0] / d, -q[1] / d]); });
          let l = lam, x = null;
          for (let ph = 0; ph < 4; ph++) {
          for (let it = 0; it < 10; it++) {
            const N = Array.from({ length: no }, (_, a) => Array.from({ length: no }, (_, b) => { let r = [0, 0]; A.forEach((row, p) => { const u = cx.mul([row[a][0], -row[a][1]], row[b]); r = [r[0] + W[p] * u[0], r[1] + W[p] * u[1]]; }); if (a === b) r[0] += l * e; return r; }));
            const rhs = Array.from({ length: no }, (_, a) => { let r = [l * e * x0[a][0], l * e * x0[a][1]]; A.forEach((row, p) => { const u = cx.mul([row[a][0], -row[a][1]], t[p]); r = [r[0] + W[p] * u[0], r[1] + W[p] * u[1]]; }); return r; });
            x = solveC(N, rhs); if (!x) break;
            if (outs.every((s, i) => Math.hypot(...cx.mul(x[i], pr[i])) <= lim(s))) break; l *= 2;
          }
          if (!x) break;
          let c = [0, 0]; pos.forEach((_, p) => { let y = P(p, n); A[p].forEach((a, i) => { const v = cx.mul(a, x[i]); y = [y[0] + v[0], y[1] + v[1]]; }); const d = tgt(p, n), v = cx.mul(y, [d[0], -d[1]]); c = [c[0] + W[p] * v[0], c[1] + W[p] * v[1]]; });
          const cm = Math.hypot(c[0], c[1]); if (!cm) break; u = [c[0] / cm, c[1] / cm]; t = tOf();
          }
          if (x) {   // i minimi quadrati, dove non arrivano, abbassano il livello: si riporta l'energia media sull'obiettivo
            let et = 0; pos.forEach((_, p) => { const d = tgt(p, n); et += W[p] * (d[0] * d[0] + d[1] * d[1]); });
            const en = a => { let e = 0; pos.forEach((_, p) => { let y = P(p, n); A[p].forEach((q, i) => { const v = cx.mul(q, x[i]); y = [y[0] + a * v[0], y[1] + a * v[1]]; }); e += W[p] * (y[0] * y[0] + y[1] * y[1]); }); return e; };
            let a = 1, bestE = Math.abs(Math.log(en(1) / et)); for (let k = 1; k <= 20; k++) { const b = 1 + k * 0.05; if (!outs.every((s, i) => Math.hypot(...cx.mul(x[i], pr[i])) * b <= lim(s))) break; const v = Math.abs(Math.log(en(b) / et)); if (v < bestE) { bestE = v; a = b; } }
            x = x.map(v => [v[0] * a, v[1] * a]);
          }
          outs.forEach((s, i) => { const g = x ? cx.mul(x[i], pr[i]) : g0[i]; Gsol[s][n] = [g0[i][0] + wb * (g[0] - g0[i][0]), g0[i][1] + wb * (g[1] - g0[i][1])]; });
        }
        tp = {}; for (const s of outs) tp[s] = toTaps(n => n <= nTop ? Gsol[s][n] : G0(s, n));
        anchor = fromTaps(tp);
       }
        const m = metr(fromTaps(tp)); if (o.debug) console.log("j", j, "lam", lam, JSON.stringify(m), "senza taglio", JSON.stringify(metr((s, n) => n <= nTop ? Gsol[s][n] : G0(s, n)))); if (!best || m.score < best.m.score) best = { m, tp, lam };
      }
      if (best && best.m.bias < -0.2) {   // livello medio un po' basso: si alza tutta la parte dei bassi (al massimo +2 dB)
        const k = Math.pow(10, Math.min(2, -best.m.bias) / 20), tp = {}; for (const s of outs) tp[s] = best.tp[s].map(v => v * k);
        const m = metr(fromTaps(tp)); if (m.score < best.m.score) best = { m, tp, lam: best.lam };
      }
      const used = best && best.m.score < before.score * 0.95;
      out.taps[j] = used ? best.tp : tap0; out.stats[j] = { before, after: used ? best.m : before, used, lam: best && best.lam };
    }
    return out;
  }

  const api = { artPerChannel, smoothHF, averageW, mainBoostAt, HF, fdwDelta, fdwTime, waterfall, roomModes, irDec, bassIRs, edtIR, xoScore, polarityCheck, polaritySign, mimoRefine, speakerAngles, placementAdvice, roomAdvice, faderOf, dbOfFader, splOf, checkConn, summary, bassSupport, withSupport, fft, pow2, GRID, makeSweep, deconvolve, onset, peakIndex, response, smooth, average, bandMean, parseCal, interpLog, TARGETS, targetPts, target, autoPEQ, designFIR, alignSub, alignSubMulti, spread, irEnc, irDec, convolve, stepResp, designMixed, delayFir };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CinemaCal = api;
})(typeof window !== 'undefined' ? window : globalThis);
