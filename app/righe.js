/* RoomCurve - l'unico metodo di misura (dalla 3.21.0): rumore rosa a righe alterne, tutte le casse suonano insieme, ognuna sulle sue righe di frequenza.
   L'idea (rumore rosa periodico, righe di frequenza alterne tra sinistra e destra, correzione della differenza tra i due orologi confrontando
   due periodi) è di Mauro Ottonello, dal suo programma StanzaEQ 2.3, usata con il suo consenso. Qui è riscritta e allargata fino a 8 casse:
   con periodi più lunghi basta una serie sola, senza scambiare le righe, e la risposta di ogni cassa resta intera (almeno 340 ms).
   Interleaved pink noise measurement. Original idea: Mauro Ottonello, StanzaEQ 2.3, used with his permission. */
(function (root, make) { const m = make(root.CinemaCal || (typeof require === 'function' ? require('./calmath.js') : null)); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCRighe = m; })(typeof window !== 'undefined' ? window : globalThis, function (CAL) {
  'use strict';
  const fft = CAL.fft, F1 = 18, F2 = 21000, RMS = 0.25, SETTLE = 1, USE = 2;   // un periodo di assestamento, due che si usano
  // il periodo dura lo stesso tempo a ogni frequenza della scheda: fisso in campioni, a 192 kHz durava un quarto e nei bassi le righe erano troppo rade (fino a 5 dB di errore)
  const volte = fs => Math.max(1, Math.pow(2, Math.round(Math.log2((fs || 48000) / 48000))));
  /* Il sub distorce più delle altre casse. Con righe k mod n, la seconda armonica del sub cadeva sulle righe di un'altra cassa (in 5.1 sulla sinistra) e tra 100 e 200 Hz
     quella cassa si leggeva sbagliata anche di qualche dB. Con un sub i gruppi di righe sono pari, il sub sta a metà e il gruppo 0 resta muto: somme e differenze di righe del
     sub cadono o sul gruppo muto o sul suo, a qualsiasi ordine, mai su un'altra cassa. sub: posto del sub tra le casse, -1 = nessuno (righe di prima) */
  const gruppi = (n, sub = -1) => { if (!(sub >= 0) || n < 2) return { m: n, posti: Array.from({ length: n }, (_, i) => i) }; const m = n + 1 + (n + 1) % 2, liberi = Array.from({ length: m }, (_, i) => i).filter(i => i && i !== m / 2); return { m, posti: Array.from({ length: n }, (_, c) => c === sub ? m / 2 : liberi.shift()) }; };
  const period = (n, fs) => (n <= 2 ? 65536 : n <= 6 ? 131072 : 262144) * volte(fs);
  // segnale di ogni cassa: righe k con k mod n = posto della cassa, ampiezza rosa, picchi abbassati
  function make(fs, n, P0, sub) {
    const { m, posti } = gruppi(n, sub), P = P0 || period(m, fs);
    const lo = Math.max(2, Math.ceil(F1 * P / fs)), hi = Math.min(P / 2 - 1, Math.floor(Math.min(F2, fs * 0.46) * P / fs)); let seed = 1234;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, sig = [], sr = [], si = [];
    for (let c = 0; c < n; c++) {
      const re = new Float64Array(P), im = new Float64Array(P), ph = new Float64Array(P / 2); for (let k = lo; k <= hi; k++) if (k % m === posti[c]) ph[k] = 2 * Math.PI * rnd();
      const spec = g => { re.fill(0); im.fill(0); for (let k = lo; k <= hi; k++) if (k % m === posti[c]) { const a = g / Math.sqrt(k), x = a * Math.cos(ph[k]), y = a * Math.sin(ph[k]); re[k] = x; im[k] = y; re[P - k] = x; im[P - k] = -y; } };
      let rms = 1; for (let it = 0; it < 5; it++) {
        spec(1); fft(re, im, true); let s = 0; for (const v of re) s += v * v; rms = Math.sqrt(s / P); if (it === 4) break;
        const L = 2.5 * rms; for (let i = 0; i < P; i++) { re[i] = Math.max(-L, Math.min(L, re[i])); im[i] = 0; } fft(re, im); for (let k = lo; k <= hi; k++) if (k % m === posti[c]) ph[k] = Math.atan2(im[k], re[k]);
      }
      const g = RMS / rms, x = Float32Array.from(re, v => v * g); spec(g); sig.push(x); sr.push(re.slice(0, P / 2 + 1)); si.push(im.slice(0, P / 2 + 1));
    }
    return { fs, n, m, posti, P, lo, hi, sig, sr, si, secs: (SETTLE + USE) * P / fs };
  }
  // da suonare: i periodi uno dopo l'altro, con inizio e fine morbidi. Un pezzo in più in coda copre il ritardo delle schede
  function render(S, c, tail = 0.5) {
    const n = (SETTLE + USE) * S.P + Math.round(tail * S.fs), y = new Float32Array(n), x = S.sig[c]; for (let i = 0; i < n; i++) y[i] = x[i % S.P];
    const r = Math.round(S.fs * 0.05); for (let i = 0; i < r; i++) { const w = i / r; y[i] *= w; y[n - 1 - i] *= w; } return y;
  }
  const H = 24;   // interpolatore a sinc: pos in campioni, anche con la virgola
  function resample(x, start, step, n) {
    const y = new Float64Array(n), PH = 256; if (!resample.t) { const t = resample.t = new Float64Array((PH + 1) * 2 * H); for (let p = 0; p <= PH; p++) for (let j = 0; j < 2 * H; j++) { const d = p / PH + H - 1 - j, s = Math.abs(d) < 1e-12 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d), w = 0.42 + 0.5 * Math.cos(Math.PI * d / H) + 0.08 * Math.cos(2 * Math.PI * d / H); t[p * 2 * H + j] = s * w; } }
    const t = resample.t; for (let i = 0; i < n; i++) { const q = start + i * step, i0 = Math.floor(q), f = (q - i0) * PH, p = Math.min(PH - 1, f | 0), u = f - p, a = p * 2 * H, b = a + 2 * H; let s = 0; for (let j = 0; j < 2 * H; j++) { const k = i0 - H + 1 + j; if (k >= 0 && k < x.length) s += x[k] * (t[a + j] * (1 - u) + t[b + j] * u); } y[i] = s; }
    return y;
  }
  const spec = (x, a, P) => { const re = Float64Array.from({ length: P }, (_, i) => x[a + i] || 0), im = new Float64Array(P); fft(re, im); return { re, im }; };
  // di quanti campioni il secondo periodo è in ritardo sul primo: 0 se i due orologi sono uguali
  function lag(A, B, S) {
    const { P, lo, hi } = S, pr = new Float64Array(P), pi = new Float64Array(P); for (let k = lo; k <= hi; k++) { const r = B.re[k] * A.re[k] + B.im[k] * A.im[k], m = B.im[k] * A.re[k] - B.re[k] * A.im[k]; pr[k] = r; pi[k] = m; pr[P - k] = r; pi[P - k] = -m; }
    const cr = Float64Array.from(pr), ci = Float64Array.from(pi); fft(cr, ci, true); let d = 0; for (let q = -400; q <= 400; q++) if (cr[(q + P) % P] > cr[(d + P) % P]) d = q;
    for (let it = 0; it < 3; it++) { let nu = 0, de = 0; for (let k = lo; k <= hi; k++) { const a = 2 * Math.PI * k * d / P, c = Math.cos(a), s = Math.sin(a), w = Math.hypot(pr[k], pi[k]), e = Math.atan2(pr[k] * s + pi[k] * c, pr[k] * c - pi[k] * s); if (Math.abs(e) > 1.5) continue; nu += w * k * e; de += w * k * k; } if (!(de > 0)) break; d -= nu / de * P / (2 * Math.PI); }
    return d;
  }
  // rapporto segnale/rumore nella sola banda del sub (sotto SUB_HZ)
  const SUB_HZ = 200;
  function snrLow(R, N2, s0, len, fs, P) {
    const top = Math.ceil(SUB_HZ * P / fs), low = T => { const re = new Float64Array(P), im = new Float64Array(P); fft(T[0], T[1]); for (let q = 0; q <= top; q++) for (const i of [q, (P - q) % P]) { re[i] = T[0][i]; im[i] = T[1][i]; } fft(re, im, true); return re; };
    const s = low(R), n = low(N2); let pk = 0, e = 0; for (let i = 0; i < len; i++) { pk = Math.max(pk, Math.abs(s[(s0 + i) % P])); e += n[(s0 + i) % P] ** 2; }
    return 20 * Math.log10(pk / Math.sqrt(e / len + 1e-30));
  }
  /* rec: registrazione; sf: campione in cui è partito il suono. Per ogni cassa: risposta all'impulso (ir), da quanti campioni dopo la partenza
     comincia (off), rapporto segnale/rumore. In più: differenza tra gli orologi (ppm) e se la misura è stabile */
  function analyze(rec, sf, S) {
    const { fs, n, P, lo, hi } = S, m = S.m || n, need = sf + (SETTLE + USE) * P; if (need > rec.length + P * 0.02) return { bad: 'corta' };
    // quanto ci mette il suono ad arrivare: il primo pezzo, prima c'è silenzio, si confronta con quello mandato
    const W = Math.min(32768 * volte(fs), P / 2), Q = 131072 * volte(fs), a = new Float64Array(Q), b = new Float64Array(Q), c = new Float64Array(Q), d = new Float64Array(Q); for (let i = 0; i < Q / 2; i++) a[i] = rec[sf + i] || 0; for (let k = 0; k < n; k++) for (let i = 0; i < W; i++) c[i] += S.sig[k][i];
    fft(a, b); fft(c, d); for (let i = 0; i < Q; i++) { const w = i < Q / 2 ? i : Q - i, g = w * fs / Q < 100 ? 0 : w; const r = (a[i] * c[i] + b[i] * d[i]) * g, m = (b[i] * c[i] - a[i] * d[i]) * g; a[i] = r; b[i] = m; } fft(a, b, true);
    // il segnale di ogni cassa si somiglia ogni P/m campioni: l'arrivo vero è il primo, quindi si cerca solo lì
    let top = 0, L0 = 0; for (let i = 0; i < Math.min(Q / 2 - W, Math.floor(P / m)); i++) { const v = Math.hypot(a[i], 0); if (v > top) { top = v; L0 = i; } }
    // orologi diversi: si riporta la registrazione alla velocità giusta
    let step = 1, y = null, last = 0; for (let it = 0; it < 4; it++) { y = resample(rec, sf + SETTLE * P * step, step, USE * P); last = lag(spec(y, 0, P), spec(y, P, P), S); if (Math.abs(last) < 0.001) break; step *= 1 + last / P; if (Math.abs(step - 1) > 0.002) return { bad: 'orologio', ppm: Math.round((step - 1) * 1e6) }; }
    const A = spec(y, 0, P), B = spec(y, P, P), len = Math.floor(P / m), s0 = Math.max(0, L0 - Math.round(fs * 0.1)), out = [];
    let sg = 0, no = 0;
    for (let k = 0; k < n; k++) {
      const R = [new Float64Array(P), new Float64Array(P)], N2 = [new Float64Array(P), new Float64Array(P)];
      for (let q = lo; q <= hi; q++) { if (q % m !== (S.posti ? S.posti[k] : k)) continue; const xr = S.sr[k][q], xi = S.si[k][q], p = xr * xr + xi * xi, f = q * fs / P, w = m * Math.min(1, Math.max(0, Math.log2(f / F1) * 6), Math.max(0, Math.log2(hi * fs / P / f) * 24));
        for (const [T, r, m] of [[R, (A.re[q] + B.re[q]) / 2, (A.im[q] + B.im[q]) / 2], [N2, (A.re[q] - B.re[q]) / 2, (A.im[q] - B.im[q]) / 2]]) { const hr = (r * xr + m * xi) / p * w, hi2 = (m * xr - r * xi) / p * w; T[0][q] = hr; T[1][q] = hi2; T[0][P - q] = hr; T[1][P - q] = -hi2; } }
      fft(R[0], R[1], true); fft(N2[0], N2[1], true); const ir = new Float32Array(len); let pk = 0, e = 0; for (let i = 0; i < len; i++) { ir[i] = R[0][(s0 + i) % P]; pk = Math.max(pk, Math.abs(ir[i])); e += N2[0][(s0 + i) % P] ** 2; }
      const fo = Math.round(len * 0.08); for (let i = 0; i < fo; i++) ir[len - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fo);
      // il sub suona solo in basso: a banda intera il suo rapporto segnale/rumore misura quanto è stretta la banda, non quanto è forte
      out.push({ ir, off: s0, snr: 20 * Math.log10(pk / Math.sqrt(e / len + 1e-30)), snrLo: snrLow(R, N2, s0, len, fs, P) }); sg += pk; no += Math.sqrt(e / len);
    }
    return { ch: out, ppm: Math.round((step - 1) * 1e7) / 10, left: last };
  }
  /* Campioni persi o ripetuti durante la misura. Con due orologi diversi il secondo periodo è spostato della stessa quantità dall'inizio alla fine; con un
     salto lo spostamento cambia a metà strada. analyze vede solo la media: la prende per una differenza di orologi e «corregge» tutta la registrazione, oppure
     non vede niente se il salto è verso la fine. In tutti e due i casi la curva è sbagliata di diversi dB. Qui si guarda lo spostamento un pezzo alla volta.
     Risultato: di quanti campioni cambia (0 = tempo regolare). I pezzi in cui i due periodi non si somigliano (rumore, salto proprio lì) non contano.
     Si cerca entro mezzo P/n: se si sente una cassa sola (l'altra muta) il suo segnale si ripete ogni P/n, e la ripetizione sembrerebbe un salto enorme.
     Un salto proprio tra i due periodi li sposta di netto e da solo sembrerebbe una differenza di orologi: per questo si guarda anche l'ultimo quarto dell'assestamento */
  const PEZZI = 16, SIMILI = 0.5, SALTO = 2;   // SALTO, in campioni a 48 kHz: sopra, il punto si rifà (con 4 campioni persi la curva sbaglia già fino a 7 dB, con 1 circa 1 dB)
  function salto(rec, sf, S) {
    const { P } = S, n = P / PEZZI, a0 = sf + SETTLE * P, lim = Math.floor(P / (2 * (S.m || S.n))), A = spec(rec, a0, P), e = new Float64Array(2 * P + 1); for (let i = 0; i < 2 * P; i++) { const v = rec[a0 + i % P] || 0; e[i + 1] = e[i] + v * v; }
    let mi = Infinity, ma = -Infinity;
    for (let w = -PEZZI / 4; w < PEZZI; w++) {   // sotto 0: fine dell'assestamento, un periodo prima di A invece che uno dopo
      const b0 = w < 0 ? a0 + w * n : a0 + P + w * n, m = ((w * n) % P + P) % P;
      const re = new Float64Array(P), im = new Float64Array(P); let eb = 0; for (let i = 0; i < n; i++) { const v = rec[b0 + i] || 0; re[m + i] = v; eb += v * v; }
      fft(re, im); for (let k = 0; k < P; k++) { const x = A.re[k] * re[k] + A.im[k] * im[k], y = A.im[k] * re[k] - A.re[k] * im[k]; re[k] = x; im[k] = y; } fft(re, im, true);
      let q = 0; for (let i = 1; i < P; i++) if ((i < lim || i > P - lim) && re[i] > re[q]) q = i; const o = (m + q) % P, c = re[q] / Math.sqrt(eb * (e[o + n] - e[o]) + 1e-60); if (!(c > SIMILI)) continue;
      const d = (q > P / 2 ? q - P : q) * (w < 0 ? -1 : 1); mi = Math.min(mi, d); ma = Math.max(ma, d);
    }
    return ma > mi ? ma - mi : 0;
  }
  // per misurare una risposta: come analyze, ma una registrazione con un salto si rifiuta. times usa analyze: lì un salto sposta tutte le casse insieme e non dà fastidio
  function measure(rec, sf, S, r = analyze(rec, sf, S)) {
    const no = (x, q) => { if (!x.ch) return x; const n = salto(q, sf, S); return n > SALTO * volte(S.fs) ? { bad: 'salto', n, ppm: x.ppm } : x; }, a = no(r, rec); if (a.ch) return a;
    const p = ripara(rec, null, sf, S); if (!p) return a; const b = no(analyze(p.data, sf, S), p.data); return b.ch ? { ...b, riparati: p.tolti } : a;
  }
  /* Microfono e scheda virtuale hanno due orologi. Quando quello del microfono è un filo più lento, Chromium ogni tanto non ha ancora il pezzo dopo e mette al suo
     posto 10 ms di zeri: non perde niente, il suono riprende da dove era (provato con un microfono finto più lento, 29-12-2026). Un microfono vero, mentre suona il
     rumore, non dà mai zeri esatti: quei pezzi si tolgono e la registrazione torna intera. Chi chiama tiene il risultato solo se poi il controllo dei tempi è pulito,
     quindi un pezzo perso davvero resta rifiutato. null = niente da togliere */
  const VUOTO = 64;
  function ripara(rec, all, sf, S) {
    const a = Math.max(0, Math.round(sf + 0.05 * S.fs)), b = Math.min(rec.length, Math.round(sf + (SETTLE + USE) * S.P)), ch = all && all.length ? all : [rec], buchi = []; let tolti = 0;
    for (let i = a; i < b; i++) { let j = i; while (j < b && ch.every(c => c[j] === 0)) j++; if (j - i >= VUOTO) { buchi.push([i, j]); tolti += j - i; } if (j > i) i = j; }
    if (!buchi.length || tolti > 0.2 * (b - a)) return null;
    const via = x => { const y = new Float32Array(x.length); let o = 0, d = 0; for (const [p, q] of buchi) { y.set(x.subarray(d, p), o); o += p - d; d = q; } y.set(x.subarray(d), o); return y; };   // la lunghezza resta: in fondo rimangono zeri
    return { data: via(rec), all: all ? all.map(via) : null, tolti, buchi: buchi.length };
  }
  // come ripara, ma solo se dopo il tempo è davvero regolare
  function riparaSicuro(rec, all, sf, S) { const p = ripara(rec, all, sf, S); return p && salto(rec, sf, S) > SALTO * volte(S.fs) && salto(p.data, sf, S) <= SALTO * volte(S.fs) ? p : null; }
  /* ---------- controllo dei tempi per lo sweep ----------
     Con lo sweep le casse suonano una dopo l'altra: se in quei secondi microfono e scheda non tengono lo stesso passo (o il suono salta di qualche
     campione) la differenza d'arrivo tra le casse è sbagliata, e quella di prima si correggeva solo se lo scivolamento era regolare. Qui tutte le casse
     suonano insieme per pochi secondi: uno scivolamento o un salto sposta tutte allo stesso modo e la differenza resta quella vera.
     La curva e i livelli restano quelli dello sweep: da qui si prende solo di quanto spostare ogni cassa rispetto alla prima. Se le due risposte non si
     somigliano (tempo saltato dentro uno sweep, registrazione rovinata) il risultato non è sicuro e il punto si rimisura. */
  const TP = (n, fs) => (n <= 6 ? 65536 : 131072) * volte(fs);
  // di quanti secondi la stessa cassa arriva dopo in A rispetto a B ({ir, off}); c: quanto si somigliano le due risposte (1 = uguali)
  function shift(A, B, fs, sub) {
    const [f1, f2, pre, len] = sub ? [30, 120, 0.02, 0.2] : [500, 5000, 0.002, 0.004], N = CAL.pow2(Math.ceil((pre + len) * fs) * 4), p = Math.round(pre * fs), n = p + Math.round(len * fs), oA = CAL.onset(A.ir, fs).onset; let oB = CAL.onset(B.ir, fs).onset, d = 0, c = 0;
    const spec = (h, o) => { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < n; i++) { const w = i < p / 2 ? 0.5 - 0.5 * Math.cos(2 * Math.PI * i / p) : i > p + (n - p) / 2 ? 0.5 + 0.5 * Math.cos(2 * Math.PI * (i - p - (n - p) / 2) / (n - p)) : 1; re[i] = (h[o - p + i] || 0) * w; } fft(re, im); return [re, im]; }, [ar, ai] = spec(A.ir, oA), k1 = Math.ceil(f1 * N / fs), k2 = Math.floor(f2 * N / fs);
    for (let it = 0; it < 3; it++) {
      const [br, bi] = spec(B.ir, oB), cr = new Float64Array(N), ci = new Float64Array(N); let ea = 0, eb = 0;
      for (let k = k1; k <= k2; k++) { cr[k] = ar[k] * br[k] + ai[k] * bi[k]; ci[k] = ai[k] * br[k] - ar[k] * bi[k]; ea += ar[k] ** 2 + ai[k] ** 2; eb += br[k] ** 2 + bi[k] ** 2; }
      const v = x => { let s = 0; for (let k = k1; k <= k2; k++) { const a = 2 * Math.PI * k * x / N; s += cr[k] * Math.cos(a) - ci[k] * Math.sin(a); } return s; }, tr = Float64Array.from(cr), ti = Float64Array.from(ci); fft(tr, ti, true);
      let q = 0; for (let i = -n; i <= n; i++) if (tr[(i + N) % N] > tr[(q + N) % N]) q = i; let top = v(q); for (let h = 0.5; h > 0.002; h /= 2) for (const x of [q - h, q + h]) { const w = v(x); if (w > top) { top = w; q = x; } }
      d = q; c = top / Math.sqrt(ea * eb + 1e-60); const r = Math.round(d); if (!r) break; oB -= r;   // stessa finestra per tutte e due, poi si ricontrolla
    }
    return { t: (oA + A.off - oB - B.off + d) / fs, c };
  }
  /* rec, sf: registrazione e campione in cui è partito il rumore; S: segnale; sw: per ogni cassa, nello stesso ordine, {ir, off, sub} dallo sweep.
     Risultato: ok e, per ogni cassa, i secondi da togliere alla fase della sua risposta (d) e al suo arrivo (a); la prima è 0. Se non è sicuro ok = false e non si usa niente */
  function times(rec, sf, S, sw) {
    const fs = S.fs, a0 = Math.min(...sw.map(x => CAL.onset(x.ir, fs).onset + x.off)), st = Math.max(0, Math.round(a0 - 0.02 * fs));   // il ritardo delle schede è già noto dallo sweep: il rumore è corto e da solo non basterebbe a riconoscerlo
    const r = analyze(rec, sf + st, S); if (r.bad) return { ok: false, why: r.bad };
    const q = sw.map((x, i) => shift(x, { ir: r.ch[i].ir, off: r.ch[i].off }, fs, x.sub)), c = Math.min(...q.map(x => x.c));
    if (!(c >= 0.8) || !q.every(x => isFinite(x.t))) return { ok: false, why: 'diverse', c };
    // arrivi: quelli di quando suonano insieme, letti come nel rumore rosa (per il sub, senza alti, vale lo spostamento della risposta)
    const on = (x, y) => (CAL.onset(x.ir, fs).onset + x.off - CAL.onset(y.ir, fs).onset - y.off) / fs, a = sw.map((x, i) => x.sub ? q[i].t : on(x, r.ch[i]));
    return { ok: true, d: q.map(x => x.t - q[0].t), a: a.map((x, i) => sw[i].sub ? x - q[0].t : x - a[0]), c, ppm: r.ppm };
  }
  return { make, render, analyze, salto, measure, ripara, riparaSicuro, shift, times, timeSig: (fs, n) => make(fs, n, TP(n, fs)), timeSecs: (fs, n) => (SETTLE + USE) * TP(n, fs) / fs, secs: (n, sub) => (SETTLE + USE) * period(gruppi(n, sub).m), gruppi, period, volte, SETTLE, USE };
});
