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

  /* potenza di una banda da uno spettro in dB: le righe FFT ai bordi contano solo per la parte dentro la banda
     (la riga i copre da (i - 0,5) a (i + 0,5) volte bw) */
  function bandPower(db, bw, lo, hi) {
    let p = 0;
    for (let i = Math.max(1, Math.floor(lo / bw)); i <= Math.min(db.length - 1, Math.ceil(hi / bw)); i++)
      p += Math.pow(10, db[i] / 10) * Math.max(0, Math.min(hi, (i + 0.5) * bw) - Math.max(lo, (i - 0.5) * bw)) / bw;
    return p;
  }

  /* ---------- coerenza tra il rumore di prova e il microfono (Analizzatore) ----------
     Il suono arriva al microfono in ritardo (schede, motore, aria): prima si trova il ritardo e si confrontano gli stessi istanti, poi si
     misura la coerenza frequenza per frequenza e solo alla fine si fa la media nella banda. Senza queste due cose una cassa perfetta
     sembrava guasta: con 10 ms di ritardo la coerenza scendeva a 28% a 250 Hz e a 0% sopra i 2 kHz.
     ref e mic: gli ultimi campioni dei due segnali, lunghi uguali e finiti nello stesso istante. Ritardo massimo = metà della lunghezza. */
  const COH_AVG = 0.18;   // peso di ogni nuova lettura, dopo le prime 8 (media di circa 10 letture)
  function cohNew() { return { n: 0, q: 1 }; }
  function cohAdd(S, ref, mic, fs) {
    const NR = ref.length, N = NR / 2, H = N / 2, Rr = Float64Array.from(ref), Ri = new Float64Array(NR), Mr = new Float64Array(NR), Mi = new Float64Array(NR);
    for (let i = 0; i < N; i++) Mr[i] = mic[NR - N + i];
    fft(Rr, Ri); fft(Mr, Mi);
    // ritardo: correlazione con tutte le frequenze allo stesso peso (così il picco è stretto), solo dove il segnale di prova c'è davvero
    let top = 0; for (let k = 1; k < NR / 2; k++) top = Math.max(top, Rr[k] * Rr[k] + Ri[k] * Ri[k]);
    const cr = new Float64Array(NR), ci = new Float64Array(NR);
    for (let k = 1; k < NR / 2; k++) {
      if (Rr[k] * Rr[k] + Ri[k] * Ri[k] < top * 1e-7) continue;
      const a = Rr[k] * Mr[k] + Ri[k] * Mi[k], b = Ri[k] * Mr[k] - Rr[k] * Mi[k], m = Math.hypot(a, b) || 1;
      cr[k] = cr[NR - k] = a / m; ci[k] = b / m; ci[NR - k] = -b / m;
    }
    fft(cr, ci, true);
    let l = 0; for (let i = 0; i <= NR - N; i++) if (Math.abs(cr[i]) > Math.abs(cr[l])) l = i;   // valore assoluto: vale anche con la cassa invertita
    // la parte di campione che resta si toglie come rotazione di fase
    let fr = 0; if (l > 0 && l < NR - N) { const y0 = Math.abs(cr[l - 1]), y1 = Math.abs(cr[l]), y2 = Math.abs(cr[l + 1]), d = y0 - 2 * y1 + y2; if (d < 0) fr = Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / d)); }
    const xr = new Float64Array(N), xi = new Float64Array(N), yr = new Float64Array(N), yi = new Float64Array(N);
    for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); xr[i] = ref[l + i] * w; yr[i] = mic[NR - N + i] * w; }
    fft(xr, xi); fft(yr, yi);
    if (!S.xx) for (const k of ['xx', 'yy', 'cr', 'ci']) S[k] = new Float64Array(H);
    const a = S.n < 8 ? 1 / (S.n + 1) : COH_AVG; S.n++; S.q = (1 - a) * (1 - a) * S.q + a * a; S.delay = (NR - N - l - fr) / fs;
    for (let k = 1; k < H; k++) {
      const p = 2 * Math.PI * k * fr / N, c = Math.cos(p), s = Math.sin(p), ur = xr[k] * c - xi[k] * s, ui = xr[k] * s + xi[k] * c;
      S.xx[k] += (ur * ur + ui * ui - S.xx[k]) * a; S.yy[k] += (yr[k] * yr[k] + yi[k] * yi[k] - S.yy[k]) * a;
      S.cr[k] += (ur * yr[k] + ui * yi[k] - S.cr[k]) * a; S.ci[k] += (ur * yi[k] - ui * yr[k] - S.ci[k]) * a;
    }
  }
  // coerenza (0-1) in terzi d'ottava. Con poche letture anche due rumori estranei sembrano un po' legati (1 su n): quella parte si toglie
  function cohBands(S, bands, fs) {
    if (!S.xx || S.q >= 1) return bands.map(() => null);
    const H = S.xx.length, bw = fs / (2 * H);
    return bands.map(fc => {
      let s = 0, t = 0;
      for (let k = Math.max(1, Math.floor(fc / Math.pow(2, 1 / 6) / bw)); k <= Math.min(H - 1, Math.ceil(fc * Math.pow(2, 1 / 6) / bw)); k++) { const p = S.xx[k] * S.yy[k]; if (p > 0) { s += (S.cr[k] * S.cr[k] + S.ci[k] * S.ci[k]) / p; t++; } }
      return t ? Math.max(0, Math.min(1, (s / t - S.q) / (1 - S.q))) : null;
    });
  }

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

  /* ---------- rumore rosa periodico (alternativa allo sweep) ----------
     spettro rosa esatto (-3 dB/ottava, 18 Hz - 21 kHz) con fasi casuali: niente buchi casuali nello spettro, quindi la
     divisione per il segnale (deconvolve) resta stabile. Il fattore di cresta si riduce tagliando i picchi e rimettendo
     lo spettro giusto (qualche giro), così il volume medio non è troppo più basso di quello dello sweep. */
  /* ---------- tempo di riverbero per ottava (RT60) ----------
     Metodo pubblico della norma ISO 3382-2: filtro d'ottava, integrale all'indietro di Schroeder (M. R. Schroeder, «New method
     of measuring reverberation time», JASA 1965), rumore di fondo trattato come nel metodo di Lundeby (A. Lundeby et al.,
     Acustica 81, 1995): si trova dove la discesa incontra il rumore, si tronca lì e si aggiunge la coda che manca.
     T20 = pendenza fra -5 e -25 dB, T30 = fra -5 e -35 dB, EDT = fra 0 e -10 dB.
     Impostazione come in pyrato (MIT, github.com/pyfar/pyrato) e pyroomacoustics (MIT); codice scritto qui. */
  const RT_BANDS = [125, 250, 500, 1000, 2000, 4000, 8000];
  function bqCoef(type, f, fs, q) {
    const w = 2 * Math.PI * f / fs, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
    const b = type === 'hp' ? [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2] : [(1 - cw) / 2, 1 - cw, (1 - cw) / 2], a0 = 1 + al;
    return [b[0] / a0, b[1] / a0, b[2] / a0, (-2 * cw) / a0, (1 - al) / a0];
  }
  function bqRun(c, y) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < y.length; i++) { const x = y[i], v = c[0] * x + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2; x2 = x1; x1 = x; y2 = y1; y1 = v; y[i] = v; } }
  // passa-banda d'ottava di Butterworth applicato avanti e indietro (fase zero: la discesa non viene spostata nel tempo)
  // rev = filtraggio a tempo invertito (Jacobsen e Rindel, 1987): stessa banda, ma la coda del filtro finisce prima del picco
  // invece che dentro la discesa, così anche i riverberi molto corti (stanze trattate) si misurano bene
  function octaveBand(x, fs, fc, rev) {
    const y = Float64Array.from(x), hp = bqCoef('hp', fc / Math.SQRT2, fs, Math.SQRT1_2), lp = bqCoef('lp', Math.min(fc * Math.SQRT2, fs * 0.45), fs, Math.SQRT1_2);
    if (rev) { y.reverse(); for (const c of [hp, lp, hp, lp]) { bqRun(c, y); bqRun(c, y); } y.reverse(); return y; }
    for (const c of [hp, lp, hp, lp]) { bqRun(c, y); y.reverse(); bqRun(c, y); y.reverse(); }
    return y;
  }
  function linFit(xs, ys) {
    const n = xs.length; if (n < 3) return null; let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; syy += ys[i] * ys[i]; }
    const d = n * sxx - sx * sx; if (!d) return null; const m = (n * sxy - sx * sy) / d, q = (sy - m * sx) / n;
    const r = (n * sxy - sx * sy) / Math.sqrt(Math.max(1e-30, d * (n * syy - sy * sy)));
    return { m, q, r };
  }
  // tempi di decadimento di una risposta già filtrata in banda. Restituisce sempre un oggetto (mai eccezioni): ok=false se la misura non basta
  function decayTimes(h, fs) {
    const out = { t20: null, t30: null, edt: null, dyn: 0, T: null, ok: false };
    if (!h || h.length < fs * 0.05) return out;
    let pk = 0, pm = 0; for (let i = 0; i < h.length; i++) { const v = h[i] * h[i]; if (v > pm) { pm = v; pk = i; } }
    if (!(pm > 0)) return out;
    const blk = Math.max(1, Math.round(fs * 0.01)), env = [];
    for (let i = pk; i + blk <= h.length; i += blk) { let s = 0; for (let j = i; j < i + blk; j++) s += h[j] * h[j]; env.push(s / blk); }
    const n = env.length; if (n < 8) return out;
    const db = env.map(v => 10 * Math.log10(v + 1e-30));
    const tailMean = a => { let s = 0, c = 0; for (let i = Math.max(0, Math.floor(a)); i < n; i++) { s += env[i]; c++; } return c ? s / c : env[n - 1]; };
    let noise = tailMean(n * 0.9), slope = null, icp = db[0], tc = n;
    for (let it = 0; it < 5; it++) {
      const nd = 10 * Math.log10(noise + 1e-30); let j = 0; while (j < n && db[j] > nd + 10) j++;
      if (j < 3) break;
      const xs = [], ys = []; for (let i = 0; i < j; i++) { xs.push(i); ys.push(db[i]); }
      const f = linFit(xs, ys); if (!f || f.m >= 0) break;
      slope = f.m; icp = f.q; tc = Math.min(n, Math.max(1, (nd - icp) / slope));
      const st = Math.min(n - Math.max(1, Math.round(n * 0.1)), Math.round(tc + (-10 / slope)));
      noise = tailMean(st);
    }
    out.dyn = Math.round(db[0] - 10 * Math.log10(noise + 1e-30));
    if (slope == null) return out;
    // integrale all'indietro fino a dove la discesa incontra il rumore, più la coda esponenziale che manca (correzione di Lundeby)
    const end = Math.min(h.length, pk + Math.round(tc * blk)), k = -slope / blk * Math.LN10 / 10;   // decadimento dell'energia per campione
    const cTail = noise / Math.max(1e-12, k);
    const edc = new Float64Array(end - pk + 1); let acc = cTail;
    for (let i = end - 1; i >= pk; i--) { acc += h[i] * h[i]; edc[i - pk] = acc; }
    const e0 = edc[0]; if (!(e0 > 0)) return out;
    const step = Math.max(1, Math.round(fs / 2000)), tdb = [], tt = [];
    for (let i = 0; i < edc.length - 1; i += step) { tdb.push(10 * Math.log10(edc[i] / e0)); tt.push(i / fs); }
    const fit = (a, b) => { const xs = [], ys = []; let reached = false; for (let i = 0; i < tdb.length; i++) { if (tdb[i] <= a && tdb[i] >= b) { xs.push(tt[i]); ys.push(tdb[i]); } if (tdb[i] < b) reached = true; }
      if (!reached) return null; const f = linFit(xs, ys); if (!f || f.m >= 0) return null; return { T: -60 / f.m, xi: 1000 * (1 - f.r * f.r) }; };
    const r20 = fit(-5, -25), r30 = fit(-5, -35), re = fit(-0.01, -10);
    // ξ < 10 ‰ è la discesa dritta della norma; fino a 60 ‰ (discesa un po' curva: stanze molto sorde, bande vicine diverse)
    // il valore si usa lo stesso perché qui serve solo a stimare il suono riflesso, ed è segnato come «curvo»
    // (solo se T20 e T30 concordano entro il 35%: una discesa a due pendenze, per esempio suono diretto forte e coda lunga, si scarta)
    const agree = r20 && r30 && Math.abs(r30.T / r20.T - 1) < 0.35;
    const good = (r, need) => r && r.T > 0.04 && r.T < 6 && (r.xi < 10 || (r.xi < 60 && agree)) && out.dyn >= need;
    if (r20) { out.t20 = Math.round(r20.T * 1000) / 1000; out.xi20 = Math.round(r20.xi * 10) / 10; } if (r30) { out.t30 = Math.round(r30.T * 1000) / 1000; out.xi30 = Math.round(r30.xi * 10) / 10; } if (re) out.edt = Math.round(re.T * 1000) / 1000;
    const use = good(r30, 45) ? r30 : good(r20, 35) ? r20 : null;
    out.T = use ? Math.round(use.T * 1000) / 1000 : null; out.ok = out.T != null; out.curved = !!use && use.xi >= 5;
    return out;
  }
  // RT60 per ottava di una risposta all'impulso (che parte poco prima dell'arrivo del suono)
  function rt60(ir, fs) {
    return RT_BANDS.map(fc => { if (fc * Math.SQRT2 >= fs * 0.45) return { f: fc, T: null, ok: false, dyn: 0 }; const d = decayTimes(octaveBand(ir, fs, fc, true), fs, fc); return { f: fc, T: d.T, ok: d.ok, dyn: d.dyn, t20: d.t20, t30: d.t30, edt: d.edt }; });
  }
  // forma compatta da salvare con la misura: tempo (s) per banda, 0 = non affidabile
  const rtPack = r => r.map(b => b.ok ? Math.round(b.T * 1000) / 1000 : 0);

  /* ---------- curva obiettivo calcolata per la stanza ----------
     In una stanza all'orecchio arrivano il suono diretto della cassa e quello riflesso. Con la formula pubblica della distanza
     critica rc = 0,057·√(Q·V/T) (Sabine) il riflesso rispetto al diretto vale (r/rc)². Due correzioni pubbliche la rendono giusta
     anche nelle stanze sorde:
       · teoria rivista di Barron (M. Barron, L.-J. Lee, J. Acoust. Soc. Am. 84, 1988): il riflesso parte quando arriva il suono
         diretto, quindi si moltiplica per e^(−0,04·r/T);
       · formula di Eyring (C. F. Eyring, «Reverberation time in "dead" rooms», J. Acoust. Soc. Am. 1, 1930) e costante della
         stanza R = S·α/(1−α) (Hopkins e Stryker, 1948): con tanto assorbimento il riflesso è più basso di quanto dice Sabine.
     Il suono stazionario misurato (rumore rosa, sweep lungo) di una cassa con suono diretto piatto è 10·log10(1 + riflesso).
     Sugli alti le casse sono più direttive (Q sale) e la stanza assorbe di più (T scende): il riflesso pesa meno e la curva misurata
     scende piano; in una stanza molto trattata il riflesso è poco a tutte le frequenze e la curva resta quasi piatta.
     Sotto la frequenza di Schroeder (2000·√(T/V)) la stanza è dominata dai modi, e fino a circa 4 volte quella frequenza (zona di
     transizione) il campo riflesso non è ancora uniforme: lì le formule non valgono e restano i bassi e i medi della curva scelta. */
  // direttività tipica (DI in dB) per tipo di cassa, alle frequenze di DI_F: valori indicativi, non misure di una cassa precisa
  const DI_F = [125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const SPK = {
    dome: { di: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 7, 8] },        // scaffale o colonna a 2-3 vie con tweeter a cupola
    wave: { di: [0.5, 2, 4, 6, 7.5, 8.5, 9, 10] },             // con guida d'onda o tromba
    mon: { di: [0.5, 2, 3.5, 5, 6, 7, 8, 9] },                 // monitor da studio o coassiale
    dip: { di: [3, 4.5, 4.8, 4.8, 5, 5.5, 6, 7] },             // dipolo o pannello
    omni: { di: [0.3, 0.5, 0.8, 1, 1.5, 2, 3, 4] },            // omnidirezionale
    wall: { di: [3, 3.5, 4, 4.5, 5.5, 6.5, 7.5, 8.5] },        // a parete o da incasso: la parete raddoppia l'emissione verso la stanza (+3 dB)
    bar: { di: [1, 2, 3, 4.5, 5.5, 6.5, 7.5, 8.5] },            // soundbar: altoparlanti piccoli in fila, più direttiva in orizzontale
    screen: { di: [1, 2.5, 5, 7, 8.5, 9.5, 10, 10.5] },         // casse cinema dietro lo schermo: trombe a direttività costante
  };
  // tempo di riverbero tipico per arredamento, alle frequenze di RT_BANDS (riserva quando la misura non basta)
  const FURN = {
    bare: [0.9, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5],
    furn: [0.6, 0.5, 0.45, 0.42, 0.4, 0.38, 0.33],
    treat: [0.4, 0.32, 0.28, 0.25, 0.23, 0.22, 0.2],
    lib: [0.5, 0.42, 0.37, 0.34, 0.32, 0.3, 0.27],            // molto arredata, con librerie piene (assorbono e diffondono)
    open: [0.7, 0.6, 0.52, 0.48, 0.45, 0.42, 0.36],           // aperta su un altro ambiente: l'apertura lascia uscire il suono, ma l'altro ambiente lo rimanda
  };
  const ROOM_DEF = { V: 50, r: 2.8 };   // soggiorno tipico (circa 5 × 4 × 2,5 m), ascolto a 2,8 m
  const logInterp = (fx, ys, f) => interpLog(fx.map((x, i) => [x, ys[i]]), f);
  // in: { V, r, spk, furn, rt: [T per banda o 0] } (tutto facoltativo; src dice da dove viene ogni dato), base: punti [{f,db}] della curva scelta, comp 0..1
  // out: sempre una curva (mai eccezioni): punti, forma, frequenza di Schroeder, ingredienti e affidabilità
  function roomTarget(inp, base, comp) {
    inp = inp || {}; comp = comp == null ? 1 : Math.min(1, Math.max(0, comp));
    const src = inp.src || {};
    const V = inp.V > 5 && inp.V < 20000 ? inp.V : ROOM_DEF.V, r = inp.r > 0.3 && inp.r < 60 ? inp.r : ROOM_DEF.r;
    const S = inp.S > 2 * Math.pow(V, 2 / 3) && inp.S < 40 * Math.pow(V, 2 / 3) ? inp.S : 6.4 * Math.pow(V, 2 / 3);   // superficie: dalle misure o stimata dal volume
    const spk = SPK[inp.spk] ? inp.spk : 'dome', furn = FURN[inp.furn] ? inp.furn : 'furn';
    // tempo di riverbero: bande misurate dove affidabili, le altre dai vicini misurati o dall'arredamento
    const meas = (inp.rt || []).map(v => v > 0.04 && v < 6 ? v : 0), nOk = meas.slice(1).filter(Boolean).length;
    const T = RT_BANDS.map((f, i) => {
      if (meas[i]) return meas[i];
      const ok = RT_BANDS.map((g, j) => [g, meas[j]]).filter(x => x[1]);
      if (ok.length >= 2) return Math.max(0.04, interpLog(ok, f));
      if (ok.length === 1) return Math.max(0.04, ok[0][1] * FURN[furn][i] / FURN[furn][RT_BANDS.indexOf(ok[0][0])]);
      return FURN[furn][i];
    });
    const Tf = f => Math.max(0.04, logInterp(RT_BANDS, T, f));
    const Tmid = (Tf(500) + Tf(1000)) / 2;
    const fsch = Math.min(400, Math.max(80, 2000 * Math.sqrt(Tmid / V))), ftr = Math.min(1000, 4 * fsch);
    const di = SPK[spk].di, Q = f => Math.pow(10, logInterp(DI_F, di, f) / 10);
    // riflesso rispetto al diretto (energia): Sabine × Barron × Eyring
    const refl = f => { const t = Tf(f), A = 0.161 * V / t, a = Math.min(0.95, 1 - Math.exp(-A / S)), R = S * a / (1 - a);
      return Math.pow(r, 2) * 16 * Math.PI / (Q(f) * R) * Math.exp(-0.04 * r / t); };
    const L = f => 10 * Math.log10(1 + refl(f));
    const bpts = (base && base.length > 1 ? base : targetPts('music')).map(p => [p.f, p.db]).filter(p => isFinite(p[0]) && isFinite(p[1])).sort((a, b) => a[0] - b[0]);
    const bp = bpts.length > 1 ? bpts : targetPts('music').map(p => [p.f, p.db]);
    const B = f => interpLog(bp, f), L0 = L(ftr), b0 = B(ftr);
    // forma sopra la zona di transizione, dentro limiti sensati (tra +0,5 e −1,5 dB/ottava, al massimo −9 dB): parte da 0
    const shape = f => { if (f <= ftr) return 0; const oc = LOG2(f / ftr); return Math.max(-1.5 * oc, -9, Math.min(0.5 * oc, L(f) - L0)); };
    const at = f => f <= ftr ? B(f) : b0 + comp * shape(f);
    const fx = [...bp.map(p => p[0]).filter(f => f < ftr * 0.98), ftr, ftr * 1.41, ftr * 2, 1000, 2000, 4000, 8000, 12000, 16000, 20000]
      .filter((f, i, a) => f >= 20 && f <= 20000 && a.findIndex(g => Math.abs(LOG2(g / f)) < 0.2) === i).sort((a, b) => a - b);
    const pts = fx.map(f => ({ f: Math.round(f), db: Math.round(at(f) * 10) / 10 }));
    // affidabilità: quanti ingredienti sono misurati o inseriti invece che tipici
    let score = (nOk >= 4 ? 2 : nOk >= 2 ? 1 : 0) + (src.V === 'user' || src.V === 'plan' ? 1 : 0) + (src.r === 'user' || src.r === 'plan' ? 1 : 0) + (src.spk === 'user' ? 1 : 0);
    const conf = score >= 4 ? 'high' : score >= 2 ? 'mid' : 'low';
    const rr = f => Math.round(10 * Math.log10(refl(f)) * 10) / 10;   // riflesso rispetto al diretto (dB)
    const r1 = v => Math.round(v * 10) / 10, sh = f => comp * shape(f);
    return { pts, fsch: Math.round(fsch), ftr: Math.round(ftr), V: r1(V), r: Math.round(r * 100) / 100, spk, furn, T: T.map(v => Math.round(v * 1000) / 1000), Tmid: Math.round(Tmid * 1000) / 1000,
      rtMeasured: meas.map(Boolean), nOk, rev500: rr(500), rev4k: rr(4000), drop10k: r1(sh(10000)), drop1k10k: r1(sh(10000) - sh(1000)), full10k: r1(shape(10000)),
      room: Tmid <= 0.25 ? 'dead' : Tmid >= 0.6 ? 'live' : 'normal', score, conf, src, comp };
  }


  // quanto sale il livello registrato mentre suona il segnale di prova rispetto al silenzio prima (dB):
  // con il microfono scollegato o sbagliato resta intorno a 0, e la «risposta» calcolata sarebbe solo rumore
  /* ---------- rumore di fondo per fasce (passo Volume) ----------
     Un numero solo non basta: un ronzio a 63 Hz sporca i bassi anche quando il totale sembra basso. */
  const NOISE_F = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000];
  // la misura deve stare almeno 12 dB sopra il rumore della stessa ottava: simulato con 1, 2 e 6 casse, la curva a 1/3 d'ottava sbaglia al massimo 0,6 dB (a 9 dB fino a 1,5)
  const NOISE_MIN = 12;
  // livello del rumore in ogni ottava, dBFS (come anLevel). Mediana di tanti pezzi da circa 1/3 di secondo: un colpo solo non conta. null se la registrazione è corta o muta
  function noiseBands(x, fs) {
    const N = 2 ** Math.round(Math.log2(fs * 0.34)), st = N / 2, E = NOISE_F.map(() => []); if (!x || x.length < 3 * N) return null;
    const w = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));   // la finestra toglie potenza: media di w² = 3/8
    for (let a = 0; a + N <= x.length; a += st) {
      const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[a + i] * w[i]; fft(re, im);
      NOISE_F.forEach((f, j) => { let s = 0; for (let k = Math.ceil(f / Math.SQRT2 * N / fs); k < f * Math.SQRT2 * N / fs; k++) s += re[k] * re[k] + im[k] * im[k]; E[j].push(2 * s / N / N / 0.375); });
    }
    const v = E.map(e => { e.sort((p, q) => p - q); return e[e.length >> 1]; }); return v.every(p => p > 0) ? v.map(p => 10 * Math.log10(p)) : null;
  }
  // livello che ogni ottava della misura avrà al microfono, dal livello letto nella prova del volume. La prova è più forte della misura (0,5 contro 0,25: −6 dB) ma passa
  // da un filtro (casse +5, subwoofer +5,8 dB), e la misura si divide su 10,2 ottave (−10,1). Vale con una stanza neutra: dove la cassa non arriva, il margine vero è minore
  const isSub = k => k === 3 || k >= 8, noiseSig = (k, read) => read - (isSub(k) ? 10.2 : 11);
  // confronto fra rumore e misura. read = {cassa: dBFS letti}. Conta la cassa più piano; sotto i 45 Hz si guarda solo il subwoofer, e le casse da 90 Hz in su se c'è
  function noiseCheck(bands, read) {
    const ks = Object.keys(read || {}).map(Number).filter(k => Number.isFinite(read[k])); if (!bands || !ks.length) return null;
    const sub = ks.some(isSub), low = []; let miss = 0, min = Infinity;
    NOISE_F.forEach((f, j) => { for (const k of ks) { if (isSub(k) ? f > 90 : f < (sub ? 90 : 45)) continue; const m = noiseSig(k, read[k]) - bands[j]; min = Math.min(min, m); if (m < NOISE_MIN) { if (!low.includes(f)) low.push(f); miss = Math.max(miss, NOISE_MIN - m); } } });
    return Number.isFinite(min) ? { low, miss: Math.ceil(miss), min: Math.floor(min) } : null;
  }
  function levelRise(data, a, b, q0, q1) {
    const rms = (x, y) => { let s = 0, n = 0; for (let i = Math.max(0, x); i < Math.min(data.length, y); i++) { s += data[i] * data[i]; n++; } return n ? Math.sqrt(s / n) : 0; };
    const sig = rms(a, b), q = rms(q0, q1);
    if (!(sig > 0)) return 0; if (!(q > 0)) return sig > 1e-6 ? 99 : 0;
    return 20 * Math.log10(sig / q);
  }
  function makePink(fs, T, f1 = 18, f2 = 21000) {
    const P = 65536, re = new Float64Array(P), im = new Float64Array(P), mag = new Float64Array(P);
    let seed = 12345; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 1; k < P / 2; k++) { const f = k * fs / P; mag[k] = f < f1 || f > f2 ? 0 : 1 / Math.sqrt(f); }
    const ph = new Float64Array(P / 2); for (let k = 1; k < P / 2; k++) ph[k] = 2 * Math.PI * rnd();
    let x = new Float64Array(P);
    for (let it = 0; it < 10; it++) {
      re.fill(0); im.fill(0);
      for (let k = 1; k < P / 2; k++) { re[k] = mag[k] * Math.cos(ph[k]); im[k] = mag[k] * Math.sin(ph[k]); re[P - k] = re[k]; im[P - k] = -im[k]; }
      fft(re, im, true); x = Float64Array.from(re);
      let rms = 0; for (const v of x) rms += v * v; rms = Math.sqrt(rms / P);
      const lim = rms * 2.6; for (let i = 0; i < P; i++) x[i] = Math.max(-lim, Math.min(lim, x[i]));
      const xr = Float64Array.from(x), xi = new Float64Array(P); fft(xr, xi);
      for (let k = 1; k < P / 2; k++) ph[k] = Math.atan2(xi[k], xr[k]);
    }
    let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
    const n = Math.round(fs * T), y = new Float32Array(n);
    for (let i = 0; i < n; i++) y[i] = x[i % P] / pk * 0.95;
    const fi = Math.round(fs * 0.05); for (let i = 0; i < fi; i++) { const w = 0.5 - 0.5 * Math.cos(Math.PI * i / fi); y[i] *= w; y[n - 1 - i] *= w; }
    return y;
  }

  /* ---------- deconvoluzione: registrazione / sweep -> risposta all'impulso ---------- */
  // il sub suona solo in basso: il suo segnale/rumore si misura sotto 200 Hz, se no il fruscio di tutta la banda lo fa sembrare debole.
  // L'arrivo si cerca nel primo secondo e mezzo: più in là c'è solo rumore. Il rumore si legge 1,1–1,4 s dopo l'arrivo:
  // prima, in una stanza che rimbomba a lungo, c'è ancora la coda del sub
  function snrBassi(ir, fs) {
    const N = pow2(ir.length), re = new Float64Array(N), im = new Float64Array(N); re.set(ir); fft(re, im);
    for (let k = 0; k < N; k++) if ((k <= N / 2 ? k : N - k) * fs / N > 200) { re[k] = 0; im[k] = 0; }
    fft(re, im, true); let p = 0; for (let i = 1; i < Math.min(N, fs * 1.5); i++) if (Math.abs(re[i]) > Math.abs(re[p])) p = i;
    let e = 0, n = 0; for (let i = p + Math.round(fs * 1.1); i < p + Math.round(fs * 1.4); i++) { e += re[i % N] ** 2; n++; }
    return 20 * Math.log10(Math.abs(re[p]) / Math.sqrt(e / n + 1e-30));
  }
  // da dove parte la curva di una cassa, 2 ms prima dell'arrivo. Per il sub l'arrivo letto col rumore può essere in ritardo di molti ms
  // e tagliare l'inizio: si parte con le casse, o prima se il sub arriva prima (al massimo 20 ms). Nella verifica il pezzo salvato
  // parte da qui, mentre «arr» resta l'arrivo letto
  function inizioCurva(onsets, k, fs) {
    const casse = Object.keys(onsets).filter(c => +c !== 3 && +c < 8).map(c => onsets[c]);
    let da = onsets[k];
    if ((k === 3 || k >= 8) && casse.length) { const m = Math.min(...casse); da = Math.min(m, Math.max(onsets[k], m - Math.round(fs * 0.02))); }
    return Math.max(0, da - Math.round(fs * 0.002));
  }
  function deconvolve(rec, sweep, fs, f1 = 18, f2 = 21000) {
    const N = pow2(rec.length + sweep.length);
    const rr = new Float64Array(N), ri = new Float64Array(N), sr = new Float64Array(N), si = new Float64Array(N);
    rr.set(rec); sr.set(sweep);
    fft(rr, ri); fft(sr, si);
    let maxP = 0; for (let k = 0; k <= N / 2; k++) { const p = sr[k] * sr[k] + si[k] * si[k]; if (p > maxP) maxP = p; }
    for (let k = 0; k < N; k++) {
      const fk = (k <= N / 2 ? k : N - k) * fs / N;
      const p = sr[k] * sr[k] + si[k] * si[k];
      // sweep e rumore rosa calano di 3 dB per ottava: la protezione cala con loro, se no in alto pesava 1000 volte di più che nei bassi
      // e il rumore rosa, che ha buchi casuali nello spettro, leggeva fino a 0,7 dB in meno sopra i 5 kHz
      const eps = maxP * (fk < f1 || fk > f2 ? 1e-2 : 1e-6 * f1 / fk);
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
  /* Sub: a volte arriva prima piano e poi forte. onset() guarda al massimo 10 ms prima del punto più forte: se quello forte arriva più tardi, il primo arrivo
     resta fuori e il ritardo può sbagliare di 7-15 ms (segnalazione 31, cheekit56). Qui si cerca lo stesso 20% più indietro, ben sopra il rumore, e si dice solo di
     quanti ms prima c'è già suono (0 = nessun dubbio). È un avviso: arrivi, ritardi e filtri non lo usano */
  function lateOnset(ir, fs, snr) {
    // solo sotto i 300 Hz, filtrando avanti e indietro (nessun ritardo aggiunto): il fruscio degli acuti, che un sub non fa, sembrava un arrivo
    const l = DSP.biquadCoefs('lowpass', 300, DSP.BW_DB, 0, fs); ir = Float32Array.from(passa(l, passa(l, ir).reverse()).reverse());
    const { k, m } = peakIndex(ir); if (!(m > 0)) return 0;
    const used = onset(ir, fs).onset, th = m * Math.max(0.2, 4 * Math.pow(10, -(snr ?? 60) / 20));
    let o = used; for (let i = used; i >= Math.max(0, k - Math.round(fs * 0.05)); i--) if (Math.abs(ir[i]) > th) o = i;
    const ms = (used - o) / fs * 1000; return ms >= 5 ? Math.round(ms * 10) / 10 : 0;
  }
  // com'era fino alla 3.19.0: FFT da mezzo secondo e linea retta tra una riga e l'altra
  function gridOld(x, fs) {
    const N = pow2(Math.max(Math.round(fs * 0.3), fs / 2)), re = new Float64Array(N), im = new Float64Array(N); re.set(x); fft(re, im); const cr = [], ci = [];
    for (const f of GRID) { const q = f * N / fs, i0 = Math.floor(q), t = q - i0; cr.push(re[i0] * (1 - t) + re[i0 + 1] * t); ci.push(im[i0] * (1 - t) + im[i0 + 1] * t); }
    return { re: cr, im: ci };
  }
  /* trasformata esatta a ogni frequenza della griglia (Goertzel con ingresso reale).
     Prima si faceva una FFT e tra una riga e l'altra (1,5 Hz) si tirava una linea retta: la coda dei bassi, che arriva tardi, si
     leggeva più bassa del vero. Su misure reali: 1-2 dB in meno a 29 Hz anche dopo la lisciatura a 1/6 d'ottava, fino a 9 dB nei buchi. */
  function gridSpectrum(x, fs) {
    const cr = [], ci = [], L = x.length;
    for (const f of GRID) {
      const w = 2 * Math.PI * f / fs, c = Math.cos(w), k = 2 * c; let s1 = 0, s2 = 0;
      for (let i = 0; i < L; i++) { const s0 = x[i] + k * s1 - s2; s2 = s1; s1 = s0; }
      const a = s1 - s2 * c, b = s2 * Math.sin(w), p = w * (L - 1), cp = Math.cos(p), sp = Math.sin(p);
      cr.push(a * cp + b * sp); ci.push(b * cp - a * sp);
    }
    return { re: cr, im: ci };
  }
  // risposta complessa sulla griglia, con finestra che parte da 'start' (comune a tutti i canali di una posizione)
  function response(ir, fs, start, winMs = 300) {
    const L = Math.max(0, Math.min(ir.length - start, Math.round(fs * winMs / 1000)));
    const x = new Float64Array(L);
    const fadeIn = Math.round(fs * 0.001), fadeOut = Math.round(L * 0.25);
    for (let i = 0; i < L; i++) {
      let w = 1;
      if (i < fadeIn) w = 0.5 - 0.5 * Math.cos(Math.PI * i / fadeIn);
      if (i > L - fadeOut) w = 0.5 + 0.5 * Math.cos(Math.PI * (i - (L - fadeOut)) / fadeOut);
      x[i] = (ir[start + i] || 0) * w;
    }
    const { re, im } = gridSpectrum(x, fs);
    return { mag: re.map((a, i) => 10 * Math.log10(a * a + im[i] * im[i] + 1e-24)), re, im };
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
  /* ---------- più punti: correggere ciò che resta uguale ----------
     La media di energia dei punti segue anche picchi e buchi che ci sono solo in qualche punto (cambiano di 20-30 cm).
     Per ogni frequenza si guarda quanto le curve dei punti si scostano tra loro (deviazione standard in dB, dopo aver
     pareggiato il livello di ogni punto tra 500 Hz e 2 kHz): uno scarto dall'obiettivo grande rispetto a σ è comune a tutti i punti
     e si corregge quasi tutto; uno scarto piccolo rispetto a σ cambia da punto a punto e si corregge poco. Con meno di 3 punti
     non cambia nulla. */
  function consistentAvg(list, w, main = 0) {
    const avg = averageW(list, w, main), one = GRID.map(() => 1);
    if (list.length < 3) return { avg, sigma: GRID.map(() => 0), weight: one };
    const sm = list.map(m => { const x = smooth(m, 6), ref = bandMean(x, 500, 2000); return x.map(v => v - ref); });
    const sigma = GRID.map((_, i) => { const v = sm.map(m => m[i]), mu = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - mu) * (b - mu), 0) / (v.length - 1)); });
    const sg = smooth(sigma, 3), weight = sg.map(x => 1 / (1 + (x / 3) * (x / 3)));
    return { avg, sigma: sg, weight };
  }
  // la media che va al calcolo dei filtri: dove i punti non sono d'accordo si avvicina all'obiettivo (target già allineato in livello),
  // quindi lì si corregge meno; dove sono uguali resta la media e si corregge tutto
  // peso = scarto² / (scarto² + σ²): un picco di 8 dB presente in tutti i punti con σ 3 dB resta all'88%, uno scarto di 2 dB
  // con σ 6 dB (diverso in ogni punto) scende al 10%
  function towardTarget(avg, target, sigma) { return avg.map((v, i) => { const d = v - target[i], s = sigma ? sigma[i] : 0; return target[i] + d * (d * d / (d * d + s * s + 1e-9)); }); }

  /* finestra che si accorcia salendo in frequenza (FDW): 300 ms fino a 200 Hz (si vedono i modi della stanza), poi sempre meno
     fino a 8 cicli da 3 kHz in su (minimo 2 ms): in alto conta il suono diretto della cassa, non le riflessioni tardive.
     Restituisce la differenza da sommare alla risposta a finestra lunga: l'equilibrio generale (media su un'ottava) resta quello
     della risposta in stanza, così le curve obiettivo valgono ancora; cambiano solo i dettagli (picchi e buchi). */
  const FDW_T = [300, 160, 80, 40, 20, 10, 5, 3, 2];
  function fdwTime(f) { if (f <= 200) return 300; const cyc = f >= 3000 ? 8 : Math.exp(Math.log(60) + (Math.log(8) - Math.log(60)) * LOG2(f / 200) / LOG2(3000 / 200)); return Math.max(2, Math.min(300, cyc / f * 1000)); }
  function fdwDelta(ir, fs, old) {   // old: misure fatte fino alla 3.19.0, lette come allora (le calibrazioni già fatte restano identiche)
    // la finestra parte dal PRIMO arrivo, non dal punto più forte: se una riflessione (tavolo, parete) è più forte del suono diretto, il diretto restava fuori, le due
    // letture non si somigliavano più e accanto ai buchi nascevano picchi falsi di 6-9 dB. Con il diretto più forte non cambia niente
    const { onset: o, peak: k } = onset(ir, fs), fin = Math.round(fs * 0.0005), st = Math.max(0, Math.min(k - Math.round(fs * 0.001), old ? k : o - fin));
    const mags = FDW_T.map(T => {
      const L = Math.min(ir.length - st, Math.round(fs * T / 1000)), fo = Math.max(1, Math.round(L * 0.5));
      const x = new Float64Array(L);
      for (let i = 0; i < L; i++) { let w = 1; if (i < fin) w = 0.5 - 0.5 * Math.cos(Math.PI * i / fin); if (i > L - fo) w *= 0.5 + 0.5 * Math.cos(Math.PI * (i - (L - fo)) / fo); x[i] = ir[st + i] * w; }
      const { re, im } = old ? gridOld(x, fs) : gridSpectrum(x, fs);
      return re.map((a, i) => 10 * Math.log10(a * a + im[i] * im[i] + 1e-24));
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
  /* «Aumento fino a 12 dB» (solo Esperto, scelto e confermato a mano: opts.safe). Tetto dell'aumento a ogni frequenza, in dB, scelto da noi:
     sotto i 60-100 Hz per la corsa dell'altoparlante (a parità di volume serve 4 volte più corsa ogni ottava più in basso), sopra 1 kHz per i tweeter.
     Vale per la somma di tutto quello che alza: opts.extra è quanto alza già la «Correzione della cassa» (dB sulla griglia). Senza opts.safe non cambia niente. */
  const SAFE_MAX = 12, SAFE = [[20, 3], [50, 3], [60, 6], [80, 9], [100, 12], [1000, 12], [HF.boostF, HF.boostMax], [20000, HF.boostMax]];
  const safeCap = f => interpLog(SAFE, f);
  /* Con l'aumento sbloccato a mano e una misura della 3.22.2 o dopo (opts.vicino): tetto più alto fra 30 e 100 Hz, per chi ascolta da vicino con casse che hanno riserva.
     A parità di volume a 50 Hz sono 5 dB in più, cioè 1,8 volte la corsa dell'altoparlante: per questo solo dopo l'avviso */
  const ALTO = [[20, 3], [30, 3], [40, 6], [50, 8], [60, 10], [80, 12], [1000, 12], [HF.boostF, HF.boostMax], [20000, HF.boostMax]], tettoAlto = f => interpLog(ALTO, f);
  const tettoDi = (f, opts) => opts.sblocco && opts.vicino ? tettoAlto(f) : safeCap(f);
  /* Fin dove scende una cassa, dalla media dei punti lisciata a 1/3 d'ottava. Si scende da 150 Hz: dove resta sotto la curva di più di 8 dB può essere la fine della cassa
     oppure un vuoto della stanza. È un vuoto se più in basso (fino a 30 Hz) il suono torna, per almeno 1/6 d'ottava, a meno di 7 dB dalla curva: allora la cassa ci arriva
     e si guarda dopo il ritorno */
  function autoLo(meas, custom) {
    const s = smooth(meas, 3), t = GRID.map(f => target(null, custom, f)), off = bandMean(s, 300, 2000) - bandMean(t, 300, 2000), d = s.map((v, i) => v - t[i] - off), i30 = GRID.findIndex(f => f >= 30);
    let i = GRID.findIndex(f => f >= 150);
    for (;;) { while (i > 0 && d[i] > -8) i--; if (i <= 0) return GRID[0]; let r = -1, n = 0; for (let j = i; j >= i30; j--) { n = d[j] > -7 ? n + 1 : 0; if (n >= 8) { r = j; break; } } if (r < 0) return Math.round(GRID[i] * 10) / 10; i = r; }
  }
  // in un buco stretto e profondo (almeno 3-5 dB sotto la misura lisciata a un'ottava: è una cancellazione) il tetto torna ai 2 dB di serie, per un terzo
  // d'ottava da ogni parte e poi per tutta la risalita, fin dove la misura smette di salire: prima i fianchi di un buco di 25 dB salivano ancora di quasi 5 dB.
  // Lì alzare consuma solo potenza e corsa
  // Misure nuove (opts.intero), casse principali: un buco è «stretto» anche per la sua larghezza, non solo per la profondità. Larghezza = quanto è largo dove manca
  // metà di quello che manca nel punto più basso: fino a 1/3 d'ottava (20 punti: la lisciatura a 1/6 lo allarga un poco) valgono i 2 dB, da 2/3 d'ottava in su il
  // tetto è quello della frequenza. Un calo largo si può alzare, una cancellazione stretta no (Toole, Sound Reproduction). I due numeri sono scelti da noi
  const NARROW = [3, 5], LARGO = [20, 32];
  // La misura come resta dopo i tagli permessi: quello che sta sopra la curva scende fin lì. Serve solo alle due medie su un'ottava che frenano gli aumenti: con la
  // misura grezza un rimbombo a 40 Hz alzava la media fino a 80 Hz e il calo accanto non si riempiva, anche se il rimbombo veniva tagliato (Mauro, segnalazione 63).
  // Nei bassi vale intera, da 300 a 500 Hz sfuma; per il sub e per le misure di prima della 3.21 non cambia niente
  const nuovoBassi = opts => !!opts.intero && !opts.isSub;
  const versoAlti = f => Math.min(1, Math.max(0, LOG2(f / 300) / LOG2(500 / 300)));   // 0 fino a 300 Hz, 1 da 500 Hz
  const dopoTagli = (meas, sm, T, maxCut, opts) => !nuovoBassi(opts) ? meas : meas.map((v, i) => v - (1 - versoAlti(GRID[i])) * Math.max(0, Math.min(cutCap(GRID[i], maxCut), sm[i] - T[i])));
  // la media su un'ottava di quello che resta, che torna quella di sempre da 500 Hz in su (senza gradini)
  const mediaResta = (meas, resta) => { const w = smooth(meas, 1); if (resta === meas) return w; const r = smooth(resta, 1); return w.map((v, i) => { const k = versoAlti(GRID[i]); return r[i] * (1 - k) + v * k; }); };
  // quanto è stretto il calo attorno a ogni punto (1 = stretto, 0 = largo), guardando il punto più basso entro mezza ottava
  function stretto(s6, T) {
    const n = GRID.length, manca = j => T[j] - s6[j], S = GRID.map((_, i) => { let m = i; for (let j = Math.max(0, i - 24); j <= Math.min(n - 1, i + 24); j++) if (manca(j) > manca(m)) m = j;
    let a = m, b = m; while (a > 0 && manca(a - 1) >= manca(m) / 2) a--; while (b < n - 1 && manca(b + 1) >= manca(m) / 2) b++;
    return Math.min(1, Math.max(0, (LARGO[1] - (b - a)) / (LARGO[1] - LARGO[0]))); });
    return S;
  }
  // da stretto (1) a largo (0) si passa in mezza ottava, senza gradini, e dentro il tratto stretto il valore non scende mai
  const dolce = S => { const n = S.length, M = S.map((_, i) => { let v = 0; for (let j = Math.max(0, i - 12); j <= Math.min(n - 1, i + 12); j++) v = Math.max(v, S[j]); return v; });
    return M.map((_, i) => { let t = 0, w = 0; for (let j = -12; j <= 12; j++) { const q = 13 - Math.abs(j); t += q * M[Math.max(0, Math.min(n - 1, i + j))]; w += q; } return t / w; }); };
  // la media su un'ottava che frena gli aumenti. Con l'aumento sbloccato a mano (opts.sblocco) nei bassi frena solo i cali stretti: in quelli larghi decide il tetto
  const freno = (meas, resta, sm, T, opts) => { const r = mediaResta(meas, resta); if (opts.sblocco !== true || !nuovoBassi(opts)) return r;
    const S = dolce(stretto(smooth(meas, 6), T)); return r.map((v, i) => GRID[i] >= 500 || !(T[i] > sm[i]) ? v : v * S[i] + sm[i] * (1 - S[i])); };
  // resta = misura dopo i tagli, T = curva da raggiungere (null: conta solo la profondità, come prima)
  function capOf(opts, mb, meas, resta = meas, T = null) {
    if (!opts.safe) return f => boostCap(f, mb);
    const s6 = smooth(meas, 6), s1 = smooth(resta, 1), n = GRID.length, at = f => Math.max(0, Math.min(n - 1, Math.round(48 * LOG2(f / GRID[0]))));
    const deep = GRID.map((_, i) => Math.min(1, Math.max(0, (s1[i] - s6[i] - NARROW[0]) / (NARROW[1] - NARROW[0])))), hole = deep.slice();
    for (let i = 0; i < n; i++) if (deep[i] > 0 && !(s6[i - 1] < s6[i]) && !(s6[i + 1] < s6[i])) for (const d of [-1, 1]) {   // dal fondo di ogni buco verso i due lati
      let top = s6[i]; for (let j = i; j >= 0 && j < n; j += d) { top = Math.max(top, s6[j]); if (Math.abs(j - i) > 16 && s6[j] < top - 0.5) break; hole[j] = Math.max(hole[j], deep[i]); }
    }
    let Q = GRID.map((_, i) => { let q = hole[i]; for (let j = Math.max(0, i - 16); j <= Math.min(n - 1, i + 16); j++) q = Math.max(q, deep[j]); return q; });
    if (T) { const S = stretto(s6, T); Q = dolce(Q.map((q, i) => q * S[i])); }   // con la larghezza, il bordo di un buco non fa più un gradino di 2 dB
    const lim = GRID.map((f, i) => {
      const q = Q[i], up = opts.extra ? Math.max(0, opts.extra[i] || 0) : 0, c = Math.max(0, Math.min(mb, tettoDi(f, opts) - up));
      return (1 - q) * c + q * Math.min(c, 2);
    });
    // discesa dolce verso i punti dove il tetto è più basso, mai sopra il tetto
    const soft = lim.map((v, i) => { let t = 0, w = 0; for (let j = -12; j <= 12; j++) { const q = 13 - Math.abs(j); t += q * lim[Math.max(0, Math.min(n - 1, i + j))]; w += q; } return Math.min(v, t / w); });
    return f => soft[at(f)];
  }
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
  const TARGETS = {
    // "automatica": i punti li calcola Calibra dalle misure (vedi autoTarget in calui.js); qui solo un valore di partenza
    auto: { name: 'Automatica (segue gli alti delle tue casse)', pts: [[20, 3], [60, 3], [120, 1.8], [250, 0.5], [500, 0], [1000, 0], [2000, -0.5], [5000, -1.5], [10000, -2.5], [20000, -4]] },
    // di serie: alti in leggera discesa come nelle ricerche di Toole sull'ascolto in stanza (una curva piatta fino a 20 kHz in stanza suona aspra)
    music: { name: 'Musica (bassi +3 dB, alti in leggera discesa)', pts: [[20, 3], [60, 3], [120, 1.8], [250, 0.5], [500, 0], [1000, 0], [2000, -0.5], [5000, -1.5], [10000, -2.5], [20000, -4]] },
    // curve "da casa" delle ricerche sull'ascolto in ambiente: bassi più pieni e alti in leggera discesa
    harman: { name: 'Da ascolto in casa (bassi +6 dB, alti in discesa)', pts: [[20, 6], [40, 5.8], [70, 4.8], [120, 2.8], [200, 1.2], [400, 0.4], [1000, 0], [3000, -1], [10000, -3], [20000, -5]] },
    tilt: { name: 'In discesa costante (-1 dB per ottava)', pts: [[20, 5], [100, 2.7], [1000, 0], [10000, -3.3], [20000, -4.3]] },
    flat: { name: 'Piatta', pts: [[20, 0], [200, 0], [2000, 0], [20000, 0]] },
    // curve di StanzaEQ
    bk: { name: 'Tipo B&K (alti morbidi)', pts: [[20, 2], [200, 1], [1000, 0], [2000, -1], [5000, -2.5], [10000, -4], [20000, -6]] },
    warm: { name: 'Calda', pts: [[20, 4], [100, 3], [300, 1.5], [1000, 0], [4000, -2], [20000, -6]] },
    bright: { name: 'Brillante', pts: [[20, 1], [200, 0], [1000, 0], [4000, 1.5], [10000, 3], [20000, 3]] },
    loud: { name: 'Loudness (basso volume)', pts: [[20, 9], [60, 7], [150, 3], [500, 0], [2000, 0], [6000, 2], [12000, 4], [20000, 4]] },
    // per il cinema in casa: bassi pieni raccolti sotto i 100 Hz (niente "rimbombo" tra 150 e 300 Hz), alti in leggera discesa
    home: { name: 'Cinema in casa (bassi pieni, alti in leggera discesa)', pts: [[20, 4], [50, 4], [80, 3], [120, 1.5], [200, 0.3], [300, 0], [2000, 0], [10000, -3], [20000, -4.5]] },
    // solo per sale cinema vere: tabella 1 della norma SMPTE ST 202:2010 (sala media; la norma vale per sale oltre 125 m³).
    // In una stanza di casa suona spenta sugli alti: per casa c'è la curva calcolata per la stanza
    x: { name: 'Curva X SMPTE ST 202 (solo sale cinema oltre 125 m³)', pts: [[20, -4], [31.5, -2], [40, -1], [50, 0], [2000, 0], [2500, -1], [3150, -2], [4000, -3], [5000, -4], [6300, -5], [8000, -6], [10000, -7], [12500, -9], [16000, -11], [20000, -13]] },
  };
  const targetPts = id => (TARGETS[id] || TARGETS.music).pts.map(([f, db]) => ({ f, db }));
  // id = nome della curva, custom = punti [{f,db}] (se presenti hanno la precedenza)
  function target(id, custom, f) {
    const pts = custom && custom.length ? custom.map(p => [p.f, p.db]) : (TARGETS[id] || TARGETS.music).pts;
    return interpLog(pts.slice().sort((a, b) => a[0] - b[0]), f);
  }

  /* ---------- curva naturale delle casse (per «Delicata») ----------
     Media in dB su un'ottava, poi si tolgono i pezzi che sporgono sopra e si rifà la media (4 volte): resta l'andamento
     delle casse senza i picchi della stanza. Così un picco vero si taglia quasi tutto (5 dB -> ~4 dB di taglio) mentre
     un impianto già piatto resta com'è (ondulazione di ±1,4 dB -> al massimo 0,6 dB di taglio). */
  function smoothDb(m, frac) { const w = Math.max(1, Math.round(48 / frac / 2)); return m.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(m.length - 1, i + w); j++) { s += m[j]; n++; } return s / n; }); }
  function naturalCurve(m) { let b = smoothDb(m, 1); for (let it = 0; it < 4; it++) b = smoothDb(m.map((v, i) => Math.min(v, b[i])), 1); return b; }

  /* ---------- EQ parametrica automatica ----------
     I limiti (aumento e taglio massimi) valgono per la correzione TOTALE, come nei FIR. Prima valevano per ogni filtro: con
     «Aumento max» a 2 dB, un avvallamento largo di 6 dB prendeva 3 campane sulla stessa frequenza e +5,5 dB in tutto.
     PEQ_FIT (scelte nostre, in dB): over e overCut = quanto si può passare il limite in su (solo arrotondamenti) e in giù (con campane
     che si toccano, a zero tolleranza i picchi grossi si taglierebbero molto meno; tagliare non affatica le casse); rms e peak = quanto può peggiorare
     il risultato, in media e nel punto peggiore, quando si toglie un filtro che non serve */
  const PEQ_FIT = { over: 0.05, overCut: 0.5, rms: 0.1, peak: 0.25 };
  // sotto la zona corretta la coda dei tagli toglierebbe ancora qualche decimo: una o due campane piccole, lì sotto, la riportano a zero
  function codaBassa(filters, F, fs) {
    const val = r => { let m = 0; for (const v of r) m = Math.max(m, v < 0 ? -v : v * 0.5); return m; };
    for (let k = 0; k < 3; k++) {
      const base = DSP.peqResponse(filters, F, fs), m0 = Math.min(...base); if (m0 > -0.05) break;
      let best = null, bv = val(base); const top = F[F.length - 1];
      for (const f of F.filter(x => x >= 8).concat(top * 1.06, top * 1.12)) for (const q of [0.5, 0.7, 1, 1.4, 2, 3, 4.5, 7]) for (const g of [0.5, 0.7, 0.85, 1, 1.15].map(x => Math.round(-m0 * x * 10) / 10)) {
        if (!g) continue; const x = { on: true, type: 'peaking', f: Math.round(f * 10) / 10, g, q }, r = DSP.peqResponse([x], F, fs), v = val(base.map((y, i) => y + r[i])); if (v < bv - 0.01) { bv = v; best = x; } }
      if (!best) break; filters.push(best);
    }
  }
  // con i bassi interi si prova prima a lasciare più spazio alle code (correggono meglio i rimbombi vicini al limite) e si tiene il primo disegno che, sotto, non toglie niente
  function autoPEQ(meas, opts) {
    if (!opts.intero || opts.maxFilters === 0) return peqDi(meas, opts);
    let r = null; for (const coda of [4, 2.5, 1.5, 0.8, 0.4]) { r = peqDi(meas, { ...opts, coda }); if (r.calo >= -0.1) break; } return r;
  }
  function peqDi(meas, opts) {
    const fs = opts.fs || 48000, maxF = opts.maxFilters || 10, maxCut = opts.maxCut ?? 12;
    const sm0 = opts.isSub ? smooth(meas, 6) : smoothHF(meas, opts.res || 6); let sm = sm0;
    // sopra i 300-500 Hz si segue l'andamento largo (1 ottava), non i picchi e i buchi stretti (come nei FIR)
    if (!opts.isSub && !opts.res) { const w2 = smooth(meas, 1); sm = sm.map((v, i) => { const k = Math.min(1, Math.max(0, LOG2(GRID[i] / 300) / LOG2(500 / 300))); return v * (1 - k) + w2[i] * k; }); }
    // «Delicata» (natural): come con i FIR, si segue l'andamento delle casse e si tagliano solo i picchi (niente aumenti)
    const nat = opts.natural && !opts.isSub ? naturalCurve(sm) : null, maxBoost = nat ? 0 : (opts.maxBoost ?? 3);
    const tol = Math.max(opts.tol || 1, opts.deadband || 0);
    const tgt = GRID.map(f => target(opts.target, opts.custom, f));
    const ref = opts.isSub ? [40, 100] : [300, 2000];
    const off = bandMean(sm0, ref[0], ref[1]) - bandMean(tgt, ref[0], ref[1]);
    const T0 = tgt.map(v => v + off), T = nat || T0;
    const resta = dopoTagli(meas, sm, T0, maxCut, opts), cap = capOf(opts, maxBoost, meas, resta, nuovoBassi(opts) ? T0 : null);
    // limiti naturali del diffusore: niente correzione dove il diffusore non arriva
    let lo = opts.fmin || 20, hi = opts.fmax || 20000;
    if (opts.fixedRange) { /* limite scelto a mano: nessun rilevamento automatico */ }
    else if (!opts.isSub) {
      // loSet: l'utente ha detto fin dove scende la cassa; un vuoto largo della stanza (es. 50-80 Hz) non si scambia più per il limite della cassa. Restano i tetti di safeCap
      if (!opts.loSet) for (let i = GRID.findIndex(f => f >= 150); i > 48; i--) { let d = 0, u = 0; for (let j = i - 48; j <= i; j++) d += sm0[j] - T[j]; for (let j = i - 16; j <= i; j++) u += sm0[j] - T[j]; if (d / 49 < -6 && u / 17 < -6) { lo = Math.max(lo, GRID[i] * 1.12); break; } } // e anche il terzo d'ottava più alto della finestra deve essere sotto: dei picchi della stanza sopra la caduta (es. 80–110 Hz) vanno corretti // caduta naturale: un'ottava intera sotto l'obiettivo, non un buco della stanza
      // caduta naturale del tweeter: un terzo d'ottava intero sotto l'obiettivo di 8 dB (un buco stretto della stanza o della media non ferma la correzione)
      for (let i = GRID.findIndex(f => f >= 4000); i < GRID.length - 16; i++) { let d = 0; for (let j = i; j < i + 16; j++) d += sm0[j] - T[j]; if (d / 16 < -8) { hi = Math.min(hi, GRID[i] / 1.12); break; } }
    } else if (opts.isSub) { hi = Math.min(hi, opts.subMax || 160); for (let i = GRID.findIndex(f => f >= 50); i > 24; i--) { let d = 0; for (let j = i - 24; j <= i; j++) d += sm0[j] - T[j]; if (d / 25 < -8) { lo = Math.max(lo, GRID[i] * 1.12); break; } } }
    if (!opts.isSub && opts.limit && opts.limit < 20000) hi = Math.min(hi, opts.limit * 1.2);   // limite della correzione
    const inR = GRID.map(f => f >= lo && f <= hi);
    const filters = [];
    // la correzione da raggiungere, già dentro i limiti: quello che i limiti non permettono non è un errore da inseguire
    // «Aumento fino a 12 dB»: come nei FIR, un aumento non supera quello che manca nella misura lisciata a un'ottava (una cancellazione lì quasi sparisce)
    const wideB = opts.safe ? freno(meas, resta, sm, T0, opts) : null, lack = i => wideB && T[i] > sm[i] ? Math.min(T[i] - sm[i], Math.max(0, T[i] - wideB[i])) : T[i] - sm[i];
    const goal = GRID.map((f, i) => Math.max(-cutCap(f, maxCut), Math.min(cap(f), lack(i)))), done = new Set();
    const err = () => { const h = DSP.peqResponse(filters, GRID, fs); return h.map((v, i) => v - goal[i]); };
    const wsum = e => { let s = 0; e.forEach((v, i) => { if (inR[i]) s += (v > 0 ? v : v * 0.6) ** 2; }); return s; };
    // oltre i limiti la combinazione di filtri non è ammessa, a nessuna frequenza
    // bassi profondi interi (opts.intero): sotto la zona corretta le code delle campane non possono togliere più di opts.coda dB; quel poco lo rimette codaBassa
    const sotto = opts.intero ? [5, 7, 8.5, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, ...GRID].filter(f => f <= inizioTagli(opts)) : null, calo = () => Math.min(...DSP.peqResponse(filters, sotto, fs));
    if (opts.intero) goal.forEach((v, i) => { if (v < 0) goal[i] = v * bassoIn(GRID[i], inizioTagli(opts)); });
    const up = GRID.map(f => cap(f) + PEQ_FIT.over), dn = GRID.map(f => -cutCap(f, maxCut) - PEQ_FIT.overCut);
    const cost = () => { const e = err(); return e.some((v, i) => v + goal[i] > up[i] || v + goal[i] < dn[i]) || (sotto && filters.length && calo() < -opts.coda) ? Infinity : wsum(e); };
    const worst = () => { let m = 0; err().forEach((v, i) => { if (inR[i]) m = Math.max(m, v > 0 ? v : -v * 0.6); }); return m; };
    // affinamento: piccoli passi su guadagno, frequenza e Q
    const refine = () => {
      for (let pass = 0; pass < 3; pass++) for (const x of filters) for (const [k, steps] of [['g', [0.5, -0.5]], ['f', [1.03, 0.97]], ['q', [1.15, 0.87]]]) {
        let best = cost();
        for (const s of steps) {
          const old = x[k], g0 = x.g; x[k] = k === 'g' ? Math.max(-cutCap(x.f, maxCut), Math.min(cap(x.f), old + s)) : old * s;
          if (k === 'q') x[k] = Math.max(0.4, Math.min(x.f >= 500 ? 2 : x.g > 0 ? 3 : 15, x[k]));
          if (k === 'f' && x.f > 19000) x.f = 19000;
          if (k === 'f') x.g = Math.max(-cutCap(x.f, maxCut), Math.min(cap(x.f), x.g));
          const c = cost(); if (c < best - 1e-6) best = c; else { x[k] = old; x.g = k === 'g' ? old : g0; }
        }
      }
    };
    for (let it = 0; it < maxF; it++) {
      const e = err();
      let bi = -1, bv = 0;
      e.forEach((v, i) => { if (!inR[i] || done.has(i) || (maxBoost <= 0 && v < 0)) return; const w = v > 0 ? v : v * 0.6; if (Math.abs(w) > Math.abs(bv)) { bv = w; bi = i; } });
      if (bi < 0 || Math.abs(e[bi]) < tol) break;
      const sgn = Math.sign(e[bi]), half = Math.abs(e[bi]) / 2;
      let a = bi, b = bi; while (a > 0 && sgn * e[a] > half) a--; while (b < GRID.length - 1 && sgn * e[b] > half) b++;
      const bw = Math.max(1 / 24, (b - a) / 48);
      if (sgn < 0 && bw < 1 / 3) { inR[bi] = false; continue; } // buchi stretti: non si riempiono
      const r = Math.pow(2, bw);
      // tagli anche stretti (risonanze della stanza), aumenti solo larghi (Q fino a 3): un buco stretto è una cancellazione e non si riempie
      const fb = GRID[bi], qTop = Math.min(fb < 300 ? 12 : fb >= 500 ? 2 : fb >= HF.qF ? HF.qMax : 6, sgn > 0 ? 99 : 3); // in alto solo campane larghe
      const f = { on: true, type: 'peaking', f: Math.round(fb * 10) / 10, g: Math.max(-cutCap(fb, maxCut), Math.min(cap(fb), -e[bi])), q: Math.max(0.5, Math.min(qTop, Math.sqrt(r) / (r - 1))) };
      const before = cost(); filters.push(f);
      // vicino ad altri filtri c'è meno spazio: si parte da quanto ne resta
      while (Math.abs(f.g) >= 0.25 && cost() === Infinity) f.g += sgn * 0.25;
      if (cost() < Infinity) refine();
      if (!(cost() < before - 1e-6)) { filters.pop(); done.add(bi); }
    }
    // si tolgono i filtri che non servono: gli altri si riaffinano e il risultato deve restare praticamente lo stesso
    if (filters.length > 1) {
      const n = inR.filter(Boolean).length || 1, rms = Math.sqrt(cost() / n) + PEQ_FIT.rms, peak = Math.max(tol, worst()) + PEQ_FIT.peak;
      for (let again = true; again && filters.length > 1;) {
        again = false; const all = filters.map(x => ({ ...x })), set = l => { filters.length = 0; filters.push(...l.map(x => ({ ...x }))); };
        const order = all.map((_, k) => { set(all.filter((x, m) => m !== k)); return [cost(), k]; }).filter(x => x[0] < Infinity).sort((a, b) => a[0] - b[0]);
        for (const [, k] of order.slice(0, 3)) { set(all.filter((x, m) => m !== k)); refine(); if (Math.sqrt(cost() / n) <= rms && worst() <= peak) { again = true; break; } }
        if (!again) set(all);
      }
    }
    // quantità di correzione di ampiezza (StanzaEQ): 1 = tutta
    if (opts.amp != null && opts.amp < 1) filters.forEach(x => { x.g *= Math.max(0, opts.amp); });
    filters.forEach(x => { x.f = Math.round(x.f * 10) / 10; x.g = Math.round(x.g * 10) / 10; x.q = Math.round(x.q * 100) / 100; });
    if (opts.intero && opts.coda) codaBassa(filters, sotto, fs);
    const pred = DSP.peqResponse(filters, GRID, fs).map((v, i) => sm[i] + v);
    return { filters, target: T0, smoothed: sm, predicted: pred, range: [lo, hi], offset: off, ...(opts.intero ? { calo: calo() } : {}) };
  }

  /* I bassi profondi non si tagliano mai (3.21.0, misure nuove: opts.intero). Sotto la zona corretta il suono passa intero: un taglio comincia da zero appena
     sopra il limite basso della zona ed è pieno un sesto d'ottava più su (almeno 5,5 Hz: un filtro di 170 ms non sa fare gradini più ripidi). Prima cominciava sotto il limite */
  // Il limite è quello della zona scelta (fmin), non il punto in cui la cassa cala: lì la cassa suona ancora, e un rimbombo appena sopra restava com'era
  const inizioTagli = opts => Math.max(GRID[0], opts.fmin || 0);
  const bassoIn = (f, lo) => { const a = Math.max(GRID[0], lo) * 1.1, b = Math.max(a * Math.pow(2, 1 / 6), a + 5.5); return Math.min(1, Math.max(0, LOG2(f / a) / LOG2(b / a))); };
  /* Sotto i 20 Hz non c'è misura: il filtro teneva il valore dei 20 Hz fino a 0 Hz, quindi un taglio lì toglieva anche i 10-15 Hz che il sub sa fare.
     Con low0 la correzione torna a zero tra 20 e 16 Hz e sotto il suono passa intero (solo il livello del sub). Misure nuove: quelle di prima restano identiche */
  const lowPts = (pts, low0) => low0 ? [[1, 0], [16, 0], [17.9, pts[0][1] / 2], ...pts] : pts, fLow = low0 => low0 ? 1 : GRID[0];

  /* ---------- FIR a fase minima per la correzione ---------- */
  function designFIR(meas, opts) {
    const fs = opts.fs || 48000, taps = opts.taps || 8192, maxBoost = opts.maxBoost ?? 3, maxCut = opts.maxCut ?? 15;
    const peq = autoPEQ(meas, { ...opts, maxFilters: 0, limit: 20000, natural: false });   // qui serve solo per obiettivo e zona corretta
    const lo = peq.range[0], hi = peq.range[1];
    // opts.vicino (misure nuove): nei bassi i tagli seguono la misura a 1/12 d'ottava invece che a 1/6 (idea dal confronto con StanzaEQ, scritta da capo)
    const V = opts.vicino && !opts.res && !opts.natural ? smooth(meas, 12) : null;
    const sm = opts.isSub ? smooth(meas, opts.res || 3) : smoothHF(meas, opts.res || 6).map((v, i) => { if (!V) return v; const k = Math.min(1, Math.max(0, LOG2(GRID[i] / 150) / LOG2(2))); return V[i] * (1 - k) + v * k; });
    // per gli aumenti conta la risposta lisciata a 1/2 ottava (media di potenza): un buco stretto (cancellazione, riflessione
    // sulla parete dietro o sul pavimento) lì quasi sparisce, quindi non si riempie; i tagli seguono invece i picchi veri
    const wide = smooth(meas, 2), wideB = smooth(meas, 1);   // nei bassi (sotto i 500 Hz) un'ottava intera: lì le cancellazioni sono più larghe
    // e nei bassi si guarda la misura come resta dopo i tagli (vedi dopoTagli)
    const resta = dopoTagli(meas, sm, peq.target, maxCut, opts), wideR = freno(meas, resta, sm.map((v, i) => { const k = opts.res ? 0 : versoAlti(GRID[i]); return v * (1 - k) + wideB[i] * k; }), peq.target, opts), cap = capOf(opts, maxBoost, meas, resta, nuovoBassi(opts) ? peq.target : null);
    // correzione desiderata sulla griglia, sfumata ai bordi dell'intervallo (in alto: al massimo +3 / -6 dB)
    // limite della correzione (di serie 500 Hz): sopra, il suono è soprattutto quello della cassa e del punto del microfono,
    // non della stanza, quindi non si tocca (sfumatura di mezza ottava). Zona morta: gli scarti piccoli restano come sono.
    // «natural»: invece della curva obiettivo segue l'andamento della cassa stessa (misura lisciata a 1 ottava) e taglia solo i picchi.
    const lim = opts.isSub ? 20000 : (opts.limit || 20000), dz = opts.deadband ?? 1, nat = opts.natural && !opts.isSub ? naturalCurve(sm) : null;
    // sopra i 300-500 Hz (dove arriva solo «Decisa») la correzione segue l'andamento largo, non i picchi e i buchi stretti:
    // quelli dipendono dal punto del microfono e dalle riflessioni, e inseguirli suona peggio. tagli e aumenti su 1 ottava
    const hfW = f => Math.min(1, Math.max(0, LOG2(f / 300) / LOG2(500 / 300)));
    const LV = opts.vicino && !opts.natural, s6n = LV ? smooth(meas, 6) : null, r3n = LV ? smooth(resta, 3) : null, diag = [];   // per ogni frequenza dove servirebbe alzare: quanto, e cosa resta dopo ogni regola (per dire all'utente quale lo ferma)
    const C = GRID.map((f, i) => {
      const k = opts.isSub || opts.res ? 0 : hfW(f), ref = sm[i] * (1 - k) + wideB[i] * k;
      let want = (nat ? nat[i] : peq.target[i]) - ref;
      const serve = want; if (nat) want = Math.min(0, want);
      else if (want > 0) want = Math.min(want, Math.max(0, peq.target[i] - (f < 500 ? wideR : k ? wideB : wide)[i]));
      // misure nuove: i tagli seguono 1/12 d'ottava, gli aumenti no. Un calo sottile accanto a uno largo saliva di 10 dB in due punti della griglia:
      // l'aumento non supera quello che manca a 1/6 d'ottava, né quello che manca a 1/3 (dopo i tagli) più 1,5 dB
      if (LV && want > 0 && f < 500) want = Math.min(want, Math.max(0, peq.target[i] - Math.max(s6n[i], r3n[i] - 1.5) + 20 * versoAlti(f)));
      const largo = want; if (lim < 20000) want *= 1 - Math.min(1, Math.max(0, LOG2(f / lim) * 2 + 0.5));
      // zona morta morbida: sotto dz niente, sopra 2·dz correzione piena, in mezzo un raccordo (prima si toglieva dz a tutto:
      // un picco di 6 dB veniva tagliato di 5)
      { const a = Math.abs(want); want = Math.sign(want) * (a <= dz ? 0 : a >= 2 * dz ? a : 2 * (a - dz)); }
      let c = Math.max(-cutCap(f, maxCut), Math.min(cap(f), want));
      // i tagli (picchi della stanza) valgono pieni già dal limite basso e sfumano sotto; gli aumenti partono piano sopra il limite
      const fadeLo = opts.intero && c < 0 ? bassoIn(f, inizioTagli(opts)) : Math.min(1, Math.max(0, LOG2(f / (c < 0 ? lo / 1.26 : lo)) * 3)), fadeHi = Math.min(1, Math.max(0, LOG2(hi / f) * 3));
      const y = c * Math.min(fadeLo, fadeHi) * (opts.amp == null ? 1 : Math.max(0, Math.min(1, opts.amp)));
      if (serve > 0 && f >= lo && f <= Math.min(hi, 500)) diag.push({ f, i, serve, largo, cap: cap(f), c: Math.max(0, c), y: Math.max(0, y) });
      return y;
    });
    const N = 4 * pow2(taps), ptsC = lowPts(GRID.map((g, i) => [g, C[i]]), opts.low0);
    const lr = new Float64Array(N), li = new Float64Array(N);
    for (let k = 0; k <= N / 2; k++) {
      const f = Math.max(fLow(opts.low0), Math.min(GRID[GRID.length - 1], k * fs / N));
      const db = interpLog(ptsC, f);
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
    return { fir: h, correction: C, target: peq.target, smoothed: sm, predicted: pred, range: [lo, hi], inizio: inizioTagli(opts), diag };
  }

  /* Dove manca di più rispetto alla curva, e quale regola ferma l'aumento: 'protezione' (il tetto a quella nota), 'scelta' (l'aumento massimo scelto),
     'stretto' (cancellazione o calo stretto), 'bordo' (primo terzo d'ottava della zona corretta, dove l'aumento parte piano). null: niente da dire */
  function fermo(meas, opts) {
    const mb = opts.maxBoost ?? 3, D = designFIR(meas, { ...opts, taps: 512 }), lo = D.range[0];
    const peggio = l => l.reduce((a, d) => !a || d.serve - d.y > a.serve - a.y ? d : a, null); let bordo = false;
    let d = peggio(D.diag.filter(x => x.f >= lo * 1.26)); if (!d || d.serve - d.y < 1.5) { d = peggio(D.diag); bordo = true; if (!d || d.serve - d.y < 1.5) return null; }
    const tetto = opts.safe ? Math.max(0, tettoDi(d.f, opts) - Math.max(0, (opts.extra && opts.extra[d.i]) || 0)) : boostCap(d.f, mb), pieno = Math.min(mb, tetto), r = { f: d.f, need: d.serve, used: d.y, cap: tetto, lo };
    const perso = [['stretto', d.serve - d.largo + Math.max(0, Math.min(d.largo, pieno) - Math.min(d.largo, d.cap))], ['tetto', Math.max(0, d.largo - pieno)], ['bordo', bordo ? d.c - d.y : 0]].sort((a, b) => b[1] - a[1])[0];
    // quando l'aumento arriva al tetto, a fermarlo è il tetto anche se il calo è in parte stretto
    const w = d.y >= pieno - 0.5 ? 'tetto' : perso[0]; return { ...r, why: w === 'tetto' ? (tetto < mb ? 'protezione' : 'scelta') : w };
  }

  /* ---------- FIR corto a fase minima (export per processori poco potenti, per esempio 1023 taps) ----------
     stessa correzione d'ampiezza della calibrazione, rifatta con il numero di taps scelto. Meno taps = meno risoluzione
     nei bassi: con 1023 taps a 48 kHz la finestra dura 21 ms, quindi sotto circa 100-150 Hz la correzione diventa larga. */
  function shortFir(corrDb, fs, taps, low0) {
    taps = Math.max(64, Math.min(65536, Math.round(taps) || 1024)); const N = 4 * pow2(taps), lr = new Float64Array(N), li = new Float64Array(N), pts = lowPts(GRID.map((g, i) => [g, corrDb[i] || 0]), low0);
    for (let k = 0; k <= N / 2; k++) { const f = Math.max(fLow(low0), Math.min(GRID[GRID.length - 1], k * fs / N)); lr[k] = interpLog(pts, f) / 20 * Math.LN10; if (k > 0 && k < N / 2) lr[N - k] = lr[k]; }
    fft(lr, li, true); for (let n = 1; n < N / 2; n++) { lr[n] *= 2; li[n] *= 2; } for (let n = N / 2 + 1; n < N; n++) { lr[n] = 0; li[n] = 0; } fft(lr, li);
    for (let k = 0; k < N; k++) { const m = Math.exp(lr[k]); const re = m * Math.cos(li[k]), im = m * Math.sin(li[k]); lr[k] = re; li[k] = im; }
    fft(lr, li, true);
    const h = new Float32Array(taps), fo = Math.max(8, Math.round(taps * 0.2));
    for (let n = 0; n < taps; n++) { let w = 1; if (n > taps - fo) w = 0.5 + 0.5 * Math.cos(Math.PI * (n - (taps - fo)) / fo); h[n] = lr[n] * w; }
    return h;
  }

  /* ---------- FIR a fase lineare («solo ampiezza»): stessa correzione d'ampiezza, fase non toccata ----------
     modulo dalla correzione in dB sulla griglia, fase zero, poi spostato a metà lunghezza e finestrato (Blackman):
     ritardo costante = taps/2 campioni, uguale su tutte le frequenze e su tutti i canali */
  function linearFir(corrDb, fs, taps, low0) {
    taps = taps || 8192; const N = pow2(taps), re = new Float64Array(N), im = new Float64Array(N), pts = lowPts(GRID.map((g, i) => [g, corrDb[i] || 0]), low0);
    for (let k = 0; k <= N / 2; k++) {
      const f = Math.max(fLow(low0), Math.min(GRID[GRID.length - 1], k * fs / N)), a = Math.pow(10, interpLog(pts, f) / 20);
      re[k] = a; if (k > 0 && k < N / 2) re[N - k] = a;
    }
    fft(re, im, true);
    const h = new Float32Array(taps), c = taps / 2;
    for (let n = 0; n < taps; n++) {
      const src = ((n - c) % N + N) % N, x = n / (taps - 1);
      const w = 0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x);
      h[n] = re[src] * w;
    }
    return h;
  }

  // bassi profondi interi anche a fase lineare: il filtro dura poco e un taglio a 25 Hz si allargava fino a 10 Hz. Si parte dalla stessa correzione e si
  // ritocca quello che si chiede finché, dal limite della zona in giù, il filtro finito fa davvero 0 dB
  function linearIntero(corrDb, fs, taps, lo) {
    const N = 4 * pow2(taps), K = Math.floor(N / 2), pts = lowPts(GRID.map((g, i) => [g, corrDb[i] || 0]), true), c = taps / 2, giu = Math.max(GRID[0], lo) + 1.5, h = new Float32Array(taps);
    const want = new Float64Array(K + 1); for (let k = 0; k <= K; k++) want[k] = interpLog(pts, Math.max(1, Math.min(GRID[GRID.length - 1], k * fs / N)));
    const add = new Float64Array(K + 1);
    for (let it = 0; it < 25; it++) {
      const re = new Float64Array(N), im = new Float64Array(N); for (let k = 0; k <= K; k++) { re[k] = Math.pow(10, (want[k] + add[k]) / 20); if (k > 0 && k < K) re[N - k] = re[k]; }
      fft(re, im, true);
      for (let n = 0; n < taps; n++) { const x = n / (taps - 1); h[n] = re[((n - c) % N + N) % N] * (0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x)); }
      const a = new Float64Array(N), b = new Float64Array(N); a.set(h); fft(a, b); let m = 0;
      for (let k = 0; k <= K && k * fs / N <= giu; k++) { const e = -20 * Math.log10(Math.hypot(a[k], b[k]) + 1e-9); m = Math.max(m, Math.abs(e)); add[k] = Math.max(-6, Math.min(18, add[k] + e)); }
      if (m < 0.03) break;
    }
    return h;
  }

  // la durata del filtro (circa 171 ms, metà di ritardo) resta quella a ogni frequenza di campionamento: con 8192 coefficienti fissi
  // a 96 kHz durava la metà e nei bassi sbagliava fino a 2,8 dB
  const LIN_REF = { taps: 8192, fs: 48000 }, linTaps = fs => pow2(Math.round(LIN_REF.taps * fs / LIN_REF.fs) * 0.95);
  // filtro a fase lineare da un disegno di designFIR; la curva «dopo» è quella del filtro finito, che nei bassi smussa un po' la correzione
  function linearDesign(d, fs, low0, intero) {
    const fir = intero ? linearIntero(d.correction, fs, linTaps(fs), d.inizio ?? d.range[0]) : linearFir(d.correction, fs, linTaps(fs), low0), correction = DSP.firResponse(fir, GRID, fs);
    return { ...d, fir, correction, predicted: d.smoothed.map((v, i) => v + correction[i]) };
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
    // tutte le prove; poi tra i massimi (per ogni polarità) quasi uguali al migliore (entro 0,5 dB) si preferisce il ritardo
    // più piccolo e la polarità normale: prima vinceva anche 0,1 dB in più, e spesso usciva un «sub invertito» con mezzo
    // periodo di ritardo, che spaventa e può far arrivare i bassi un ciclo dopo
    const tries = { false: [], true: [] };
    for (let d = -12; d <= 12.001; d += 0.1) for (const inv of [false, true]) tries[inv].push({ d: Math.round(d * 10) / 10, inv, ...score(d, inv) });
    const peaks = [];
    for (const inv of [false, true]) { const T = tries[inv]; T.forEach((x, i) => { if ((i === 0 || x.s >= T[i - 1].s) && (i === T.length - 1 || x.s >= T[i + 1].s)) peaks.push(x); }); }
    const top = Math.max(...peaks.map(x => x.s)), near = peaks.filter(x => x.s >= top - 0.5);
    // il ritardo più piccolo vince; la polarità invertita conta come 2 ms in più (si inverte solo se fa risparmiare davvero ritardo)
    near.sort((a, b) => (Math.abs(a.d) + (a.inv ? 2 : 0)) - (Math.abs(b.d) + (b.inv ? 2 : 0)));
    const best = near[0], bestRaw = peaks.find(x => x.s === top);
    const zero = score(0, false);
    return { delayMs: best.d, invert: best.inv, gainDb: best.mean - zero.mean, spreadDb: best.sd, spreadBefore: zero.sd, alt: bestRaw !== best ? { delayMs: bestRaw.d, invert: bestRaw.inv, lossDb: Math.round((top - best.s) * 100) / 100 } : null };
  }

  /* ---------- bassi coordinati e più subwoofer ----------
     L'uscita del sub principale (già corretta) esce anche da altre sorgenti: sub in più e, se scelto, altre casse
     (con un passa-alto di protezione). Per ognuna si cercano livello, ritardo e polarità che rendono i bassi
     uguali tra i posti, senza buchi, e con un rimbombo più corto (decadimento misurato sulle risposte all'impulso).
     pos:   [{w, sub:{re,im,ir,arr}, it:{k:{re,im,ir,arr}}}]  (stesso punto, stesso riferimento di tempo)
     opts:  {fs, xover, items:[{k, hp (0 = nessun passa-alto), gmax}], decay: true} */
  const FORTE = 0.1;   // provato su stanze finte da 0 a 0,5: con 0,1 la curva e i posti restano come con 0 e i sub insieme suonano quasi 2 dB più forte
  function bassSupport(pos, opts) {
    const fs = opts.fs || 48000, xo = opts.xover || 80;
    const items = (opts.items || (opts.chans || []).map(k => ({ k, hp: opts.hp || 40, gmax: 0 }))).filter(x => pos.every(p => (p.it || p.sup)[x.k]));
    const fmin = opts.fmin || 25, fmax = opts.fmax || Math.min(160, xo * 1.5);
    const idx = GRID.map((f, i) => i).filter(i => GRID[i] >= fmin && GRID[i] <= fmax && i % 2 === 0);
    const F = idx.map(i => GRID[i]);
    const LP = F.map(f => lr4H('lowpass', xo, f, fs));
    const HPof = hp => { const c = DSP.biquadCoefs('highpass', hp, DSP.BW_DB, 0, fs); return F.map(f => DSP.biquadH(c, f, fs)); };
    const mul = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
    // 3.24.0 (misure nuove, opts.piatta): la curva dei bassi si giudica senza il taglio dell'incrocio, e conta quanto il sub suona davvero a quella frequenza. Prima il taglio
    // sembrava un calo da riempire: vinceva la somma che toglieva bassi profondi, spesso con un sub girato
    const giu = LP.map(([a, b]) => opts.piatta ? 10 * Math.log10(a * a + b * b + 1e-12) : 0), pes = LP.map(([a, b]) => opts.piatta ? a * a + b * b : 1), pesT = pes.reduce((a, b) => a + b, 0);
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
    // One scratch buffer per solver. No sample is needed after its energy is read.
    const scratch = useT ? new Float64Array(Ld) : null;
    if (useT) for (const t of T) t.base = Math.min(t.s.t0, ...Object.values(t.ks).map(v => v.t0)) - 0.03;
    function edt(e) {
      let pk = 0;
      for (let i = 0; i < e.length; i++) { e[i] *= e[i]; if (e[i] > e[pk]) pk = i; } let tot = 0; for (let i = pk; i < e.length; i++) tot += e[i];
      let acc = tot; for (let i = pk; i < e.length; i++) { acc -= e[i]; if (acc < tot * 0.1) return (i - pk) / fsd * 6000; } return (e.length - pk) / fsd * 6000; }
    function decay(set) { if (!useT) return 0; let s = 0, w = 0; T.forEach((t, j) => { const base = t.base, y = scratch.fill(0);
      place(y, t.s, base, set.own || 0, 1); for (const k in set) { if (k === 'own') continue; const o = set[k]; if (o) place(y, t.ks[k], base, o.d, o.g); } s += P[j].w * edt(y); w += P[j].w; }); return s / w; }
    // Delay rotations repeat across gains, seats and both coordinate sweeps.
    const rotations = new Map();
    function rotation(ms) {
      if (!rotations.has(ms)) rotations.set(ms, F.map(f => {
        const ph = -2 * Math.PI * f * ms / 1000;
        return [Math.cos(ph), Math.sin(ph)];
      }));
      return rotations.get(ms);
    }
    function score(set) {
      const active = Object.keys(set).filter(k => k !== 'own' && set[k])
        .map(k => ({ k, gain: set[k].g, phase: rotation(set[k].d) }));
      let tot = 0, sdSum = 0; const curve = [];
      for (let j = 0; j < F.length; j++) {
        let s1 = 0, s2 = 0;
        for (const p of P) {
          let [r, m] = p.s[j];
          if (set.own) { const ph = -2 * Math.PI * F[j] * set.own / 1000, c = Math.cos(ph), d = Math.sin(ph); [r, m] = [r * c - m * d, r * d + m * c]; }
          for (const o of active) {
            const c = o.phase[j][0] * o.gain, d = o.phase[j][1] * o.gain;
            const [a, b] = p.k[o.k][j];
            r += a * c - b * d; m += a * d + b * c;
          }
          const db = 10 * Math.log10(r * r + m * m + 1e-30); s1 += p.w * db; s2 += p.w * db * db;
        }
        const mean = s1 / W, sd = Math.sqrt(Math.max(0, s2 / W - mean * mean)); curve.push(mean); tot += mean; sdSum += sd;
      }
      const mc = tot / F.length, sdSeats = sdSum / F.length, mp = opts.piatta ? curve.reduce((t, v, j) => t + pes[j] * (v - giu[j]), 0) / pesT : mc, sdFreq = Math.sqrt(curve.reduce((t, v, j) => t + pes[j] * (v - giu[j] - mp) ** 2, 0) / pesT);
      const ed = decay(set);
      // il livello lo sistema poi l'EQ: contano bassi uguali tra i posti, senza buchi, e un rimbombo corto
      // misure nuove: conta un po' anche quanto suonano forte insieme (a parità di sub più alzato), così non si sceglie una somma dove si cancellano
      const forte = opts.piatta ? FORTE * (mp - 20 * Math.log10(Math.max(1, ...Object.keys(set).filter(k => k !== 'own' && set[k]).map(k => Math.abs(set[k].g))))) : 0;
      return { s: forte - (1.2 * sdSeats + 0.8 * sdFreq + (useT ? 0.015 * ed : 0)), level: mc, sdSeats, sdFreq, edt: ed };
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
      // 3.13: per le casse d'appoggio al massimo 5 ms prima del sub: un anticipo maggiore costringerebbe a ritardare il sub principale e
      // sposterebbe il suo allineamento con le casse all'incrocio. I sub in più restano liberi (-20…30 ms).
      for (const g0 of gains) for (const inv of [1, -1]) for (let d = k >= 8 ? -20 : -5; d <= 30.001; d += 1) {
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

  /* ---------- polarità delle casse, a coppie ----------
     Si confrontano casse simili tra loro (sinistra con destra, surround sinistro con destro; il centrale con L e R):
     risposta all'impulso tra 100 e 400 Hz (il woofer), i primi 6 ms dopo l'arrivo, allineate sul proprio arrivo.
     Se in quasi tutti i punti la correlazione è negativa, una delle due è collegata al contrario. Prima si guardava il segno
     della prima oscillazione di ogni cassa da sola: con casse diverse tra loro (centrale e frontali) dava falsi allarmi. */
  function bandSeg(irB64, fs, ms = 6) {
    const ir = irDec(irB64), o = onset(ir, fs).onset;
    const run = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], q = c[0] * v + z1; z1 = c[1] * v - c[4] * q + z2; z2 = c[2] * v - c[5] * q; y[i] = q; } return y; };
    const h = DSP.biquadCoefs('highpass', 100, DSP.BW_DB, 0, fs), l = DSP.biquadCoefs('lowpass', 400, DSP.BW_DB, 0, fs);
    const n = Math.min(ir.length, o + Math.round(fs * 0.03)); const y = run(l, run(l, run(h, run(h, Float64Array.from(ir.subarray(0, n))))));
    return y.subarray(o, Math.min(y.length, o + Math.round(fs * ms / 1000)));
  }
  function segCorr(a, b, maxLag) {
    let best = 0;
    for (let L = -maxLag; L <= maxLag; L++) { let s = 0, ea = 0, eb = 0; for (let i = 0; i < a.length; i++) { const j = i + L; if (j < 0 || j >= b.length) continue; s += a[i] * b[j]; ea += a[i] * a[i]; eb += b[j] * b[j]; } const c = s / Math.sqrt(ea * eb + 1e-30); if (Math.abs(c) > Math.abs(best)) best = c; }
    return best;
  }
  /* ---------- strato B (7.1 rispetto al fronte): C allineato alla media L+R nella zona voce/incrocio (300–3000 Hz),
     surround e posteriori solo verificati (polarità e ritardo residuo) nella banda 200–2000 Hz, con tolleranza per le
     riflessioni. Le finestre partono dall'arrivo di ogni canale: il risultato è il ritardo residuo oltre all'arrivo. */
  function bandSegF(irB64, fs, lo, hi, ms, pre) {
    const ir = irDec(irB64), o = onset(ir, fs).onset;
    const run = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], q = c[0] * v + z1; z1 = c[1] * v - c[4] * q + z2; z2 = c[2] * v - c[5] * q; y[i] = q; } return y; };
    const h = DSP.biquadCoefs('highpass', lo, DSP.BW_DB, 0, fs), l = DSP.biquadCoefs('lowpass', hi, DSP.BW_DB, 0, fs);
    const n = Math.min(ir.length, o + Math.round(fs * 0.03)); const y = run(l, run(h, Float64Array.from(ir.subarray(0, n))));
    const a = Math.max(0, o - Math.round(fs * pre / 1000));
    return y.subarray(a, Math.min(y.length, a + Math.round(fs * ms / 1000)));
  }
  function corrLag(a, b, maxLag) {
    let best = 0, bl = 0;
    for (let L = -maxLag; L <= maxLag; L++) { let s = 0, ea = 0, eb = 0; for (let i = 0; i < a.length; i++) { const j = i + L; if (j < 0 || j >= b.length) continue; s += a[i] * b[j]; ea += a[i] * a[i]; eb += b[j] * b[j]; } const c = s / Math.sqrt(ea * eb + 1e-30); if (Math.abs(c) > Math.abs(best)) { best = c; bl = L; } }
    return { c: best, lag: bl };
  }
  // positions: punti misurati; chans: canali presenti. Ritorna per ogni canale 2, 4–7: {k, n, delta (ms da aggiungere al ritardo),
  // inv (polarità opposta al fronte nella maggioranza dei punti), apply (solo C, entro tolleranza)}
  function frontPhase(positions, chans, fs) {
    const has = k => chans.includes(k), out = [];
    if (!has(0) || !has(1)) return out;
    const med = v => { const s = [...v].sort((x, y) => x - y); return s[s.length >> 1]; };
    for (const k of [2, 4, 5, 6, 7]) {
      if (!has(k)) continue;
      const C = k === 2, lo = C ? 300 : 200, hi = C ? 3000 : 2000, tol = C ? 1 : 2, maxLag = Math.round(fs * tol / 1000), ds = [];
      let n = 0, opp = 0;
      for (const p of positions) {
        if (!p || !p.ch[k] || !p.ch[0] || !p.ch[1] || !p.ch[k].ir || !p.ch[0].ir || !p.ch[1].ir) continue;
        const a = bandSegF(p.ch[k].ir, fs, lo, hi, 5, tol), l = bandSegF(p.ch[0].ir, fs, lo, hi, 5, tol), r = bandSegF(p.ch[1].ir, fs, lo, hi, 5, tol);
        const m = Math.min(l.length, r.length), f = new Float64Array(m); for (let i = 0; i < m; i++) f[i] = 0.5 * (l[i] + r[i]);
        const q = corrLag(a, f, maxLag); if (Math.abs(q.c) < (C ? 0.4 : 0.3)) continue;
        n++; if (q.c < 0) opp++; ds.push(q.lag / fs * 1000);
      }
      if (!n) { out.push({ k, n: 0 }); continue; }
      const delta = med(ds), inv = opp / n >= 0.7, spread = Math.max(...ds.map(v => Math.abs(v - delta)));
      // il centrale si ritocca solo poco (≤ 0,25 ms) e solo se i punti sono d'accordo (scarto ≤ 0,15 ms): spostarlo di più
      // faceva perdere il centro dell'immagine; oltre, resta l'allineamento sugli arrivi
      out.push({ k, n, delta: Math.round(delta * 1000) / 1000, inv, sure: inv && giraSicura(positions, k, [0, 1], fs), spread: Math.round(spread * 1000) / 1000, apply: C && !inv && Math.abs(delta) >= 0.02 && Math.abs(delta) <= 0.25 && spread <= 0.15, far: Math.abs(delta) > tol * 0.9 });
    }
    return out;
  }
  /* ---------- ritardo tra sinistra e destra dalla fase del suono diretto ----------
     onset() dice quando il suono passa una soglia: se le due casse (o le prime riflessioni) hanno una forma diversa sbaglia di decimi di ms.
     Qui si cerca lo spostamento che mette in fase i primi millisecondi delle due risposte tra 500 e 5000 Hz. Una cassa in stanza può dare
     due risposte possibili (un ciclo più in là): decidono gli altri punti misurati, perché spostando il microfono la differenza cambia
     come vuole la geometria. Se il dubbio resta, risponde ok:false e il programma tiene gli arrivi come prima. */
  const LRW = 0.15;   // ms: quanto può sbagliare un punto (il microfono messo a mano, circa 3-5 cm)
  const LRMAX = 0.7, lrPr = d => Math.exp(-0.5 * (d / 0.7) ** 2);   // gli arrivi sbagliano di decimi, non di ms: una risposta lontana vale meno, oltre LRMAX non si usa mai
  function lrCands(eL, eR, fs, f1 = 500, f2 = 5000) {
    const N = 8192, pre = Math.round(fs * 0.002), po = Math.round(fs * 0.004);
    const spec = e => { const h = irDec(e.ir), o = onset(h, fs).onset, x = new Float64Array(N), y = new Float64Array(N); for (let i = -pre; i < po; i++) { const j = o + i; if (j < 0 || j >= h.length) continue; x[i + pre] = h[j] * (i < -pre / 2 ? 0.5 + 0.5 * Math.cos(Math.PI * (i + pre / 2) / (pre / 2)) : i > po / 2 ? 0.5 + 0.5 * Math.cos(Math.PI * (i - po / 2) / (po / 2)) : 1); } fft(x, y); return [x, y]; };
    const [ar, ai] = spec(eL), [br, bi] = spec(eR), df = fs / N, X = []; let E = 0, ea = 0, eb = 0;
    for (let k = Math.ceil(f1 / df); k <= f2 / df; k++) { const re = ar[k] * br[k] + ai[k] * bi[k], im = ai[k] * br[k] - ar[k] * bi[k]; X.push([2 * Math.PI * k * df / 1000, re, im]); E += Math.hypot(re, im); }
    const v = d => { let s = 0; for (const x of X) s += x[1] * Math.cos(x[0] * d) - x[2] * Math.sin(x[0] * d); return s / (E + 1e-30); };
    const st = 0.01, n = 150, z = []; for (let i = -n; i <= n; i++) z.push(v(i * st)); const out = [];
    for (let i = 1; i < z.length - 1; i++) if (z[i] > z[i - 1] && z[i] >= z[i + 1]) { let d = (i - n) * st, c = z[i]; for (let h = st / 2; h > 0.0004; h /= 2) for (const q of [d - h, d + h]) { const w = v(q); if (w > c) { c = w; d = q; } } out.push({ d, c }); }
    return out.sort((x, y) => y.c - x.c);
  }
  // positions: punti misurati; pts: dove stava il microfono (m, dal punto 1). fix = ms da togliere alla differenza degli arrivi (L - R)
  function lrPhase(positions, pts, fs) {
    const has = p => p && p.ch[0] && p.ch[1] && p.ch[0].ir && p.ch[1].ir && p.ch[0].arr != null && p.ch[1].arr != null, i0 = positions.findIndex(p => p), P = [];
    if (i0 < 0 || !has(positions[i0])) return { ok: false, why: 'dati' };
    positions.forEach((p, i) => { if (!has(p)) return; const on = (p.ch[0].arr - p.ch[1].arr) * 1000, c = lrCands(p.ch[0], p.ch[1], fs); if (c.length) P.push({ i, on, c: c.filter(x => x.c >= 0.25 && x.c >= 0.5 * c[0].c).slice(0, 5).map(x => ({ t: on + x.d, d: x.d, c: x.c, w: x.c / c[0].c * lrPr(x.d) })), top: c[0].c, two: c[1] ? c[1].c : 0 }); });
    const A = P.find(q => q.i === i0); if (!A || !A.c.length) return { ok: false, why: 'dati' };
    const res = (x, how, n) => Math.abs(x.d) > LRMAX ? { ok: false, why: 'lontano' } : ({ ok: true, d: Math.round(x.d * 1000) / 1000, c: Math.round(x.c * 100) / 100, how, n });
    // gli altri punti: differenza = t1 + a·destra + b·indietro + e·alto, con il candidato di ogni punto più vicino
    const Q = P.filter(q => pts && pts[q.i] && q.c.length), X = q => pts[q.i], xs = new Set(Q.map(q => X(q)[0])); let fit = null;
    if (Q.length >= 5 && xs.size >= 3) {
      const L = Q.filter(q => X(q)[0] < 0), R = Q.filter(q => X(q)[0] > 0), H = [];
      const solve = m => { let g = null, it; for (it = 0; it < 6; it++) { const S = Array.from({ length: 4 }, () => new Float64Array(5)), rg = [1e-9, 1e-3, 0.02, 0.05]; for (let j = 0; j < 4; j++) S[j][j] += rg[j];
          for (const q of Q) { const x = [1, ...X(q)], pr = x.slice(0, 4).reduce((s, v, j) => s + v * m[j], 0), b = q.c.reduce((u, w) => Math.abs(w.t - pr) < Math.abs(u.t - pr) ? w : u), w = b.w * Math.exp(-0.5 * ((b.t - pr) / LRW) ** 2) + 1e-6; for (let j = 0; j < 4; j++) { for (let k = 0; k < 4; k++) S[j][k] += w * (x[j] || 0) * (x[k] || 0); S[j][4] += w * (x[j] || 0) * b.t; } }
          for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) if (k !== j) { const f = S[k][j] / S[j][j]; for (let l = j; l < 5; l++) S[k][l] -= f * S[j][l]; }
          const nm = S.map((r, j) => r[4] / r[j]); if (g && nm.every((v, j) => Math.abs(v - m[j]) < 1e-4)) break; g = m = nm; }
        let s = 0, n = 0; for (const q of Q) { const pr = m[0] + m[1] * X(q)[0] + m[2] * X(q)[1] + m[3] * (X(q)[2] || 0), b = Math.max(...q.c.map(w => w.w * Math.exp(-0.5 * ((w.t - pr) / LRW) ** 2))); s += b; if (q.c.some(w => Math.abs(w.t - pr) < 2 * LRW)) n++; } return { m, s: s / Q.length, n }; };
      for (const l of L) for (const r of R) for (const u of l.c) for (const w of r.c) { const a = (w.t - u.t) / (X(r)[0] - X(l)[0]); if (Math.abs(a) > 5.9) continue; H.push(solve([u.t - a * X(l)[0], a, 0, 0])); }
      H.sort((x, y) => y.s - x.s); const b = H.find(h => Math.abs(h.m[1]) < 5.9 && Math.abs(h.m[2]) < 3);
      if (b && b.n >= Math.ceil(Q.length * 0.75) && b.s >= 0.5) { const near = t => A.c.reduce((u, w) => Math.abs(w.t - t) < Math.abs(u.t - t) ? w : u), me = near(b.m[0]), alt = H.find(h => near(h.m[0]) !== me); fit = { t: Math.round(b.m[0] * 1000) / 1000, s: b.s, alt: alt ? alt.s : 0, altT: alt ? near(alt.m[0]).t : null, n: b.n, of: Q.length, sure: !alt || alt.s < 0.88 * b.s }; }
    }
    if (fit && fit.sure) { const x = A.c.reduce((u, w) => Math.abs(w.t - fit.t) < Math.abs(u.t - fit.t) ? w : u); return Math.abs(x.t - fit.t) <= 2 * LRW && (x.c >= 0.5 || fit.n === fit.of) ? res(x, 'punti', fit.n) : { ok: false, why: 'punti', fit }; }
    // un punto solo (o pochi): serve una risposta netta, uguale anche negli acuti
    if (A.top >= 0.65 && A.two <= 0.6 * A.top) { const hi = lrCands(positions[i0].ch[0], positions[i0].ch[1], fs, 1000, 8000)[0]; if (hi && Math.abs(hi.d - A.c[0].d) < 0.1) return res(A.c[0], 'netta', 1); }
    return { ok: false, why: 'dubbio', fit };
  }
  /* ---------- come vanno d'accordo le casse, a due a due: prima e dopo il calcolo ----------
     Solo da leggere: non cambia nessun filtro. o = {fs, chans, ch: {k: {delay, trim, inv}}, lv: livello misurato di ogni cassa (dB), front, lrd, art, comb, xo: k → Hz}
     ms: quanto arriva dopo rispetto all'altra (a frontali e centro), dB: quanto suona più forte; somma: quanto si perde attorno all'incrocio fra cassa e sub
     rispetto a due suoni perfettamente a tempo (0 = si sommano in pieno, −3 = come due suoni qualunque) */
  function coppie(positions, o) {
    const { fs, chans, ch, lv, front = [], art, xo } = o, has = k => chans.includes(k) && ch[k], p0 = positions.find(Boolean), out = []; if (!p0) return out;
    const arr = k => p0.ch[k] && p0.ch[k].arr != null ? p0.ch[k].arr * 1000 : null, db = (a, b) => lv[a] != null && lv[b] != null ? [lv[a] - lv[b], lv[a] + ch[a].trim - lv[b] - ch[b].trim] : [null, null], r2 = v => v == null ? null : Math.round(v * 100) / 100;
    const add = (tipo, a, b, ms, dB, inv, tol, chiaro = true) => { const bad = Math.abs(ms[1]) > tol * 2 || Math.abs(dB[1] || 0) > 3, att = Math.abs(ms[1]) > tol || Math.abs(dB[1] || 0) > 1; out.push({ tipo, a, b, ms0: r2(ms[0]), ms1: r2(ms[1]), db0: r2(dB[0]), db1: r2(dB[1]), inv: !!inv, st: inv ? 'bad' : !chiaro ? 'att' : bad ? 'bad' : att ? 'att' : 'ok', chiaro }); };
    if (has(0) && has(1) && arr(0) != null && arr(1) != null) { const t = arr(0) - arr(1) + (o.lrd || 0); add('lr', 0, 1, [t, t + ch[0].delay - ch[1].delay], db(0, 1), (o.pol || []).some(q => q.k === 0 && q.k2 === 1 && q.sure !== false), 0.1); }
    if (has(0) && has(1) && arr(0) != null && arr(1) != null) for (const k of [2, 4, 5, 6, 7]) { if (!has(k) || arr(k) == null) continue;
      const q = front.find(x => x.k === k), d = q && q.n ? q.delta : 0, t = arr(k) - (arr(0) + arr(1)) / 2 - d, f = (ch[0].delay + ch[1].delay) / 2, dB = [0, 1].map(i => { const [a, b] = [db(k, 0)[i], db(k, 1)[i]]; return a == null || b == null ? null : (a + b) / 2; });
      // sinistra e destra opposte tra loro: la loro media si annulla e sulle altre non si può dire niente
      const op = (o.pol || []).some(x => x.k === 0 && x.k2 === 1); add(k === 2 ? 'c' : 'sur', k, 0, [t, t + ch[k].delay - f], dB, !op && q && q.inv && q.sure !== false, k === 2 ? 0.25 : 1, !op && !!(q && q.n) && !(q.inv && q.sure === false)); }
    // sub: somma con ogni cassa attorno al suo incrocio, su tutti i punti
    if (has(3)) for (const k of [0, 1, 2, 4, 5, 6, 7]) { if (!has(k)) continue; const x = xo(k); if (typeof x !== 'number') continue; let s0 = 0, s1 = 0, n = 0;
      const idx = GRID.map((f, i) => f >= x / 1.42 && f <= x * 1.42 ? i : -1).filter(i => i >= 0), H = idx.map(i => [lr4H('highpass', x, GRID[i], fs), lr4H('lowpass', x, GRID[i], fs)]);
      const rot = (z, i, ms, g) => { const w = -2 * Math.PI * GRID[i] * ms / 1000, c = Math.cos(w), d = Math.sin(w); return [g * (z.re[i] * c - z.im[i] * d), g * (z.re[i] * d + z.im[i] * c)]; }, mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], ga = q => Math.pow(10, (q.trim || 0) / 20) * (q.inv ? -1 : 1);
      positions.forEach((p, j) => { if (!p || !p.ch[k] || !p.ch[3]) return; const u = art && art.comb && art.comb[j] || p.ch[3];
        idx.forEach((i, m) => { const v = (z, dm, ds, gs) => { const a = mul(rot(p.ch[k], i, dm, ga(ch[k])), H[m][0]), b = mul(rot(z, i, ds, gs), H[m][1]); return 20 * Math.log10((Math.hypot(a[0] + b[0], a[1] + b[1]) + 1e-12) / (Math.hypot(...a) + Math.hypot(...b) + 1e-12)); };
          s0 += Math.max(-24, v(p.ch[3], 0, 0, Math.abs(ga(ch[3])))); s1 += Math.max(-24, v(u, ch[k].delay, ch[3].delay, ga(ch[3]))); n++; }); });
      if (n) { const v = s1 / n; out.push({ tipo: 'sub', a: 3, b: k, hz: x, s0: Math.round(s0 / n * 10) / 10, s1: Math.round(v * 10) / 10, inv: !!ch[3].inv, st: v < -6 ? 'bad' : v < -3.5 ? 'att' : 'ok' }); } }
    return out;
  }
  /* Una cassa si dice «collegata al contrario» solo se lo dicono insieme il woofer (200–600 Hz) e i medi (600–1800 Hz), contro tutte le casse di riferimento, in almeno
     6 punti su 10 e con 3 punti misurati. Una parete vicina, o casse di modello diverso, girano una banda sola: prima bastava, e su misure vere di una stanza piccola
     l'avviso era falso in 87 casi su 378 (con questa regola in nessuno). Non cambia nessun filtro: decide solo se dirlo */
  const passa = (c, x) => { let z1 = 0, z2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], q = c[0] * v + z1; z1 = c[1] * v - c[4] * q + z2; z2 = c[2] * v - c[5] * q; y[i] = q; } return y; };
  function giraSicura(positions, k, rif, fs) {
    const B = [[200, 600], [600, 1800]];
    const seg = (e, lo, hi) => { const ir = irDec(e.ir), o = onset(ir, fs).onset, a = Math.max(0, o - Math.round(fs * 0.001)), y = passa(DSP.biquadCoefs('lowpass', hi, DSP.BW_DB, 0, fs), passa(DSP.biquadCoefs('highpass', lo, DSP.BW_DB, 0, fs), Float64Array.from(ir.subarray(0, o + Math.round(fs * 0.05))))); return y.subarray(a, a + Math.round(fs * Math.max(4, 1500 / lo) / 1000)); };
    let n = 0, no = 0; for (const p of positions) { if (!p || ![k, ...rif].every(c => p.ch[c] && p.ch[c].ir)) continue; n++;
      if (B.every(([lo, hi]) => { const x = seg(p.ch[k], lo, hi); let s = 0; for (const r of rif) s += segCorr(x, seg(p.ch[r], lo, hi), Math.round(fs * 0.35 / lo)); return s / rif.length <= -0.4; })) no++; }
    return n >= 3 && no / n >= 0.6;
  }
  function polarityCheck(positions, chans, fs) {
    const has = k => chans.includes(k), out = [], lag = Math.round(fs * 0.0005);
    const vote = (k1, k2) => { let n = 0, opp = 0, cm = 0; for (const p of positions) { if (!p || !p.ch[k1] || !p.ch[k2] || !p.ch[k1].ir || !p.ch[k2].ir) continue; const c = segCorr(bandSeg(p.ch[k1].ir, fs), bandSeg(p.ch[k2].ir, fs), lag); if (Math.abs(c) < 0.4) continue; n++; if (c < 0) opp++; cm = Math.max(cm, Math.abs(c)); } return { n, opp, cm }; };
    for (const [l, r] of [[0, 1], [4, 5], [6, 7]]) { if (!has(l) || !has(r)) continue; const v = vote(l, r); /* con un punto solo serve una somiglianza forte (0,7): prima non si avvisava mai */ if ((v.n >= 2 || (v.n === 1 && v.cm >= 0.7)) && v.opp / v.n >= 0.7) out.push({ k: l, k2: r, opp: v.opp, n: v.n }); }
    for (const q of out) q.sure = giraSicura(positions, q.k2, [q.k], fs);
    if (has(2) && has(0) && has(1) && !out.some(x => x.k === 0)) { const a = vote(2, 0), b = vote(2, 1); if (a.n >= 2 && b.n >= 2 && a.opp / a.n >= 0.7 && b.opp / b.n >= 0.7) out.push({ k: 2, opp: Math.min(a.opp, b.opp), n: Math.min(a.n, b.n), sure: giraSicura(positions, 2, [0, 1], fs) }); }
    return out;
  }

  /* ---------- bassi coordinati (punto 6): parte dalla soluzione "livello + ritardo + polarità" delle casse di supporto e la
     trasforma in un filtro FIR per ogni cassa di supporto, calcolato insieme su tutti i punti (minimi quadrati, frequenza
     per frequenza): l'obiettivo in ogni punto è la stessa risposta liscia, con lo stesso tempo di arrivo e senza la coda
     delle risonanze della stanza. Un termine di regolarizzazione tiene i filtri vicini alla soluzione di partenza e un limite
     ne frena il guadagno. Si tiene solo se migliora davvero (posti più uguali, curva più liscia, rimbombo più corto).
     Tutto è calcolato sul filtro realizzabile: quello che dovrebbe uscire prima del tempo zero, o dopo la fine del FIR, non conta. ----------
     pos: [{w, sub:{re,im,arr,ir}, it:{k:{re,im,arr,ir}}}]   art: risultato di bassSupport   opts: {fs, xover, taps} */
  // voto della somma finale (più basso è meglio): posti uguali, curva senza buchi, rimbombo. Sotto i 150 ms un rimbombo più corto non vale un buco
  const votoSomma = (posti, forma, edt) => 1.2 * posti + 1.6 * forma + 0.005 * Math.max(150, edt || 0);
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
    //    Nessuna cassa supera +6 dB rispetto al sub principale (con 0,1 dB di tolleranza), e il limite vale sul filtro finito.
    const gLim = g0.map(() => Math.pow(10, 6 / 20)), gTol = Math.pow(10, 0.1 / 20);
    const cents = []; for (let f = 22; f <= fTop * 1.05; f *= Math.pow(2, 1 / 3)) cents.push(f);
    const nMax = Math.min(NF / 2, Math.ceil(fTop * 1.6 * NF / fsd));
    const Bv = cents.map(fc => { const a = new Float64Array(nMax + 1); for (let n = 1; n <= nMax; n++) { const z = Math.log2(fOf(n) / fc) / (1 / 3); a[n] = Math.exp(-0.5 * z * z * 2.2); } return a; });
    const C = Array.from({ length: K }, () => cents.map(() => [0, 0]));
    // finestra del FIR (N campioni, ultimo quarto in dissolvenza), qui alla frequenza ridotta; il campione zero vale metà (bordo della finestra)
    const nT = Math.floor(N / DEC), fadeAt = 0.75 * N, winAt = i => i >= N ? 0 : i <= fadeAt ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (i - fadeAt) / (N - fadeAt));
    // parte del filtro che si aggiunge alla partenza, per ogni riga di frequenza (guadagno già dentro il limite)
    const extra = (k, n) => { let r = 1, m = 0; for (let b = 0; b < cents.length; b++) { const w = Bv[b][n]; if (w < 1e-4) continue; r += C[k][b][0] * w; m += C[k][b][1] * w; }
      const a = Math.abs(g0[k]) * Math.hypot(r, m), q = a > gLim[k] ? gLim[k] / a : 1; return mul([g0[k] * (r * q - 1), g0[k] * m * q], ex(fOf(n), sups[k].delayMs)); };
    const Xc = [];   // risposta del filtro realizzabile di ogni cassa: partenza + parte aggiunta, dopo la finestra
    const initial = sups.map((_, k) => {
      const re = new Float64Array(NF/2+1), im = new Float64Array(NF/2+1);
      for (let n = 0; n <= NF/2; n++) [re[n], im[n]] = X0(k, fOf(n));
      return [re, im];
    });
    const updY = k => { const re = new Float64Array(NF), im = new Float64Array(NF);
      for (let n = 1; n <= nMax && n < NF / 2; n++) { const v = extra(k, n); re[n] = v[0]; im[n] = v[1]; re[NF - n] = v[0]; im[NF - n] = -v[1]; }
      fft(re, im, true); for (let i = 0; i < NF; i++) { re[i] *= i < nT ? (i ? winAt(i * DEC) : 0.5) : 0; im[i] = 0; } fft(re, im);
      for (let n = 0; n <= NF / 2; n++) { re[n] += initial[k][0][n]; im[n] += initial[k][1][n]; } Xc[k] = [re, im]; };
    for (let k = 0; k < K; k++) updY(k);
    const okGain = k => { for (let n = 1; n <= nMax; n++) if (Math.hypot(Xc[k][0][n], Xc[k][1][n]) > gLim[k] * gTol) return false; return true; };
    // 5) confronto prima/dopo sullo stesso modello: posti, irregolarità (25-160 Hz) e rimbombo
    // The bins and smoothing windows are fixed for the entire fit.
    const sb = bins.filter(n => fOf(n) >= 25 && fOf(n) <= Math.min(160, xo * 1.5));
    const windows = sb.map(n => {
      const f = fOf(n);
      return sb.map((_, i) => i).filter(i => fOf(sb[i]) >= f / 1.06 && fOf(sb[i]) <= f * 1.06);
    });
    const reMix = new Float64Array(NF), imMix = new Float64Array(NF);
    const sums = new Float64Array(sb.length), squares = new Float64Array(sb.length);
    // Mix once per seat for both the frequency statistics and the inverse FFT.
    // Keep the original accumulation order within each bin.
    // come in bassSupport: con opts.piatta la curva si giudica senza il taglio (messo due volte in prep) e pesata per ottave e per quanto il sub suona davvero
    const pesi = opts.piatta ? sb.map(n => { const f = fOf(n), [a, b] = DSP.biquadH(lp, f, fs), g = (a * a + b * b) ** 2; return { db: 10 * Math.log10(g + 1e-12), w: g / f }; }) : null;
    const evalX = filters => {
      sums.fill(0); squares.fill(0);
      let total = 0;
      for (let s = 0; s < D.length; s++) {
        const {S,H} = D[s];
        for (let n = 0; n <= NF / 2; n++) {
          let r = S[0][n], m = S[1][n];
          for (let k = 0; k < K; k++) {
            const a = H[k][0][n], b = H[k][1][n];
            const x = filters[k][0][n], y = filters[k][1][n];
            r += a*x - b*y;
            m += a*y + b*x;
          }
          reMix[n] = r; imMix[n] = m;
          if (n > 0 && n < NF / 2) { reMix[NF-n] = r; imMix[NF-n] = -m; }
        }
        for (let j = 0; j < sb.length; j++) {
          const n = sb[j], db = 10 * Math.log10(reMix[n] ** 2 + imMix[n] ** 2 + 1e-30);
          sums[j] += W[s] * db;
          squares[j] += W[s] * db * db;
        }
        fft(reMix, imMix, true);
        total += W[s] * edtIR(reMix.subarray(0, Ld), fsd);
      }
      let sd = 0; const sds = [];
      const cur = sb.map((_, j) => {
        const m = sums[j] / Wt;
        const d = Math.sqrt(Math.max(0, squares[j] / Wt - m * m)); sds.push(d); sd += d;
        return m;
      });
      const sm = windows.map(indices => indices.reduce((t,i) => t + cur[i], 0) / indices.length);
      const edt = total / Wt, voto = (sdSeats, sdFreq) => ({ sdSeats, sdFreq, edt, s: 1.2 * sdSeats + 0.8 * sdFreq + 0.015 * edt });
      if (pesi) { const T = pesi.reduce((a, x) => a + x.w, 0), m = sm.reduce((t, v, j) => t + pesi[j].w * (v - pesi[j].db), 0) / T; return voto(sds.reduce((t, v, j) => t + pesi[j].w * v, 0) / T, Math.sqrt(sm.reduce((t, v, j) => t + pesi[j].w * (v - pesi[j].db - m) ** 2, 0) / T)); }
      const mc = sm.reduce((a, b) => a + b, 0) / sm.length;
      return voto(sd / sb.length, Math.sqrt(sm.reduce((t, v) => t + (v - mc) ** 2, 0) / sm.length));
    };
    // 3.26.0 (opts.finale, misure nuove): si giudica quello che si sente davvero, cioè cassa (tagliata sotto l'incrocio) + sub + casse d'appoggio in ogni punto, con livelli, EQ e
    // ritardi veri. Prima contava solo la somma dei bassi, con poco peso vicino all'incrocio: lì gli aiuti potevano cancellare la cassa e scavare un buco che nessuno guardava
    const fin = opts.finale ? finale(opts.finale) : null;
    function finale({ ii, casse, catena, scala, tgt }) {
      const nm = casse[0].length, J = ii.length, FF = ii.map(i => GRID[i]), n0 = FF.map(f => f * NF / fsd);
      const Sg = pos.map((p, q) => ii.map((i, j) => mul(mul([p.sub.re[i] * scala[q], p.sub.im[i] * scala[q]], ex(FF[j], own)), catena[j])));
      const Hg = pos.map((p, q) => sups.map(s => { const c = s.hp ? DSP.biquadCoefs('highpass', s.hp, DSP.BW_DB, 0, fs) : null, h = p.it[s.ch]; return ii.map((i, j) => { const v = mul([h.re[i] * scala[q], h.im[i] * scala[q]], catena[j]); return c ? mul(v, DSP.biquadH(c, FF[j], fs)) : v; }); }));
      return (X, edt) => {
        const x = X.map(([re, im]) => n0.map(q => { const a = Math.floor(q), t = q - a; return [re[a] * (1 - t) + re[a + 1] * t, im[a] * (1 - t) + im[a + 1] * t]; })); let sf = 0, ss = 0;
        const s1 = Array.from({ length: nm }, () => new Float64Array(J)), s2 = Array.from({ length: nm }, () => new Float64Array(J));
        for (let q = 0; q < pos.length; q++) for (let j = 0; j < J; j++) { let r = Sg[q][j][0], m = Sg[q][j][1]; for (let k = 0; k < K; k++) { const h = Hg[q][k][j], y = x[k][j]; r += h[0] * y[0] - h[1] * y[1]; m += h[0] * y[1] + h[1] * y[0]; }
          for (let c = 0; c < nm; c++) { const M = casse[q][c][j], a = M[0] + r, b = M[1] + m, d = 10 * Math.log10(a * a + b * b + 1e-30); s1[c][j] += W[q] * d; s2[c][j] += W[q] * d * d; } }
        for (let c = 0; c < nm; c++) { const e = new Float64Array(J); let sd = 0, mc = 0; for (let j = 0; j < J; j++) { const a = s1[c][j] / Wt; e[j] = a - tgt[j]; mc += e[j] / J; sd += Math.sqrt(Math.max(0, s2[c][j] / Wt - a * a)) / J; }
          let t = 0; for (const v of e) t += (v < mc ? 1.6 : 1) * (v - mc) ** 2; sf += Math.sqrt(t / J) / nm; ss += sd / nm; }
        return { sdSeats: ss, sdFreq: sf, edt, s: votoSomma(ss, sf, edt) }; };
    }
    const vale = X => { const r = evalX(X); return fin ? fin(X, r.edt) : r; };
    // con opts.finale si parte dai filtri già trovati e si ritoccano
    if (opts.da) { opts.da.forEach((c, k) => c.forEach((v, q) => { C[k][q] = v.slice(); })); for (let k = 0; k < K; k++) updY(k); }
    const b = opts.finale ? evalX(initial) : vale(initial);
    let best = opts.finale ? vale(Xc) : b;
    const steps = opts.steps || [0.3, 0.12];
    for (const st of steps) for (let k = 0; k < K; k++) for (let q = 0; q < cents.length; q++) for (const comp of [0, 1]) {
      let improved = true, guard = 0;
      while (improved && guard++ < 4) {
        improved = false;
        for (const sg of [1, -1]) {
          const keep = Xc[k]; C[k][q][comp] += sg * st; updY(k);
          const r = okGain(k) ? vale(Xc) : null;
          if (r && r.s < best.s - 1e-3) { best = r; improved = true; break; }
          C[k][q][comp] -= sg * st; Xc[k] = keep;
        }
      }
    }
    // 4) FIR di ogni cassa di supporto alla frequenza vera: ritardo e livello di partenza + parte aggiunta, con la stessa finestra
    const fir = {}, NB = NF * DEC;
    for (let k = 0; k < K; k++) {
      const re = new Float64Array(N), im = new Float64Array(N), er = new Float64Array(NB), ei = new Float64Array(NB);
      for (let n = 0; n <= N / 2; n++) { const v = X0(k, n * fs / N); re[n] = v[0]; im[n] = v[1]; if (n > 0 && n < N / 2) { re[N - n] = v[0]; im[N - n] = -v[1]; } }
      im[0] = 0; im[N / 2] = 0; fft(re, im, true);
      for (let n = 1; n <= nMax && n < NF / 2; n++) { const v = extra(k, n); er[n] = v[0]; ei[n] = v[1]; er[NB - n] = v[0]; ei[NB - n] = -v[1]; }
      fft(er, ei, true);
      const h = new Float32Array(N); for (let i = 0; i < N; i++) h[i] = (re[i] + er[i]) * winAt(i);
      fir[sups[k].ch] = h;
      // risposta del FIR finito: il confronto prima/dopo e la somma per l'EQ del sub usano questa, non quella ideale
      er.fill(0); ei.fill(0); er.set(h); fft(er, ei); Xc[k] = [er.slice(0, NF / 2 + 1), ei.slice(0, NF / 2 + 1)];
    }
    const a = evalX(Xc);
    // 6) risposta complessa su tutta la griglia (per l'EQ del sub): partenza + effetto dei filtri dei bassi coordinati dove cambiano
    const hpH = sups.map(s => s.hp ? DSP.biquadCoefs('highpass', s.hp, DSP.BW_DB, 0, fs) : null), fEnd = fOf(nMax);
    const Xg = sups.map((s, k) => GRID.map(f => { if (f > fEnd) return null; const h = fir[s.ch], w = -2 * Math.PI * f / fs; let r = 0, m = 0; for (let i = 0; i < N; i++) { const p = w * i; r += h[i] * Math.cos(p); m += h[i] * Math.sin(p); } const x0 = X0(k, f); return [r - x0[0], m - x0[1]]; }));
    const comb = pos.map(p => { const c0 = withSupport(p.sub, sups.map(s => ({ ...s, h: p.it[s.ch] })), fs, own), re = c0.re.slice(), im = c0.im.slice();
      for (let i = 0; i < GRID.length; i++) { const f = GRID[i]; if (f > fEnd) break;
        for (let k = 0; k < K; k++) { const h = p.it[sups[k].ch]; let u = [h.re[i], h.im[i]]; if (hpH[k]) u = mul(u, DSP.biquadH(hpH[k], f, fs)); u = mul(u, Xg[k][i]); re[i] += u[0]; im[i] += u[1]; } }
      return { re, im, mag: re.map((r, i) => 10 * Math.log10(r * r + im[i] * im[i] + 1e-24)) }; });
    return { fir, comb, before: b, after: a, better: a.s < b.s - 0.3, own, coef: C };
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
  // (livello/ritardo oppure FIR). Servono per il rimbombo (EDT) e per l'obiettivo dei filtri dei bassi coordinati.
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
      for (let i = 0; i < GRID.length; i++) { const f = GRID[i]; const [c, d] = hpC ? DSP.biquadH(hpC, f, fs) : [1, 0], ph = -2 * Math.PI * f * s.delayMs / 1000, pc = Math.cos(ph) * g, ps = Math.sin(ph) * g;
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
  /* Due protezioni (dal controllo audio): la correzione di fase pesa solo dove i punti misurati vanno d'accordo (coerenza:
     sopra i 150-200 Hz le fasi dei punti sono troppo diverse e la loro media non rappresenta nessun posto) e alla fine si
     misura il pre-ringing (energia prima del suono principale): se supera i -40 dB la correzione di fase si dimezza, e se
     non basta si torna alla fase minima, che non ne ha. */
  const PRE_MAX_DB = -40;
  function preRingDb(h, fs) { let pk = 0; for (let i = 0; i < h.length; i++) if (Math.abs(h[i]) > Math.abs(h[pk])) pk = i; let e = 0, t = 0; const lim = pk - Math.round(fs * 0.001); for (let i = 0; i < h.length; i++) { const v = h[i] * h[i]; t += v; if (i < lim) e += v; } return 10 * Math.log10(e / (t || 1) + 1e-30); }
  /* La correzione di fase deve guadagnarsi il posto: si provano i due filtri (fase minima e fase mista) su ogni misura vera e si guarda, nei bassi,
     quando arriva in media l'energia (ms dopo il suono diretto) e quanta ne arriva prima. Serve un anticipo di almeno 0,5 ms e del 3% in media,
     nessun punto che peggiora di più di 1 ms e 5%, e nessun pre-eco nuovo sopra i -35 dB. Altrimenti resta la fase minima.
     Nasce dall'ascolto di Mauro Ottonello (con la fase mista le voci perdevano fuoco): su tre stanze vere la fase mista non migliorava nessun punto. */
  function phaseGain(irs, w, h0, h1, pre, fs, fMix = 200) {
    const N = 65536, spec = x => { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < Math.min(N, x.length); i++) re[i] = x[i]; fft(re, im); return [re, im]; };
    const H = [spec(h0), spec(h1)], hi = fMix * 1.25; let W = 0, d = 0, t0 = 0, worst = -1e9, eco = -1e9;
    irs.forEach((ir, j) => { if (!ir) return; const o = onset(ir, fs).onset + pre, [a, b] = spec(ir);
      const m = H.map(([p, q]) => { const x = new Float64Array(N), y = new Float64Array(N);
        for (let k = 1; k < N / 2; k++) { const f = k * fs / N, e = Math.max(0, Math.log2(35 / f), Math.log2(f / hi)) * 4; if (e > 6) continue; const g = 2 * Math.exp(-0.5 * e * e); x[k] = g * (a[k] * p[k] - b[k] * q[k]); y[k] = g * (a[k] * q[k] + b[k] * p[k]); }
        fft(x, y, true); let s = 0, c = 0, pr = 0; const z = o - Math.round(fs * 0.006); for (let i = Math.max(0, o - Math.round(fs * 0.021)); i < Math.min(N, o + fs * 0.2); i++) { const v = x[i] * x[i] + y[i] * y[i]; s += v; c += v * (i - o); if (i < z) pr += v; }
        return { ms: c / (s || 1) / fs * 1000, pre: 10 * Math.log10(pr / (s || 1) + 1e-30) }; });
      const q = w[j] || 1, dm = m[1].ms - m[0].ms; W += q; d += q * dm; t0 += q * m[0].ms; worst = Math.max(worst, dm - Math.max(1, 0.05 * Math.abs(m[0].ms))); if (m[1].pre > m[0].pre + 1) eco = Math.max(eco, m[1].pre); });
    d /= W || 1; t0 /= W || 1; return { ok: W > 0 && d <= -Math.max(0.5, 0.03 * Math.abs(t0)) && worst <= 0 && eco <= -35, ms: Math.round(d * 10) / 10, from: Math.round(t0 * 10) / 10, eco: eco > -1e8 ? Math.round(eco * 10) / 10 : null };
  }
  function designMixed(meas, irs, w, opts) {
    const fs = opts.fs || 48000, taps = opts.taps || 16384, pre = opts.pre || 1024, fMix = opts.fMix || 200, maxGd = (opts.maxGdMs || 15) / 1000;
    const mp = designFIR(meas, { ...opts, taps: Math.min(8192, taps / 2) });
    const N = 4 * pow2(taps);
    // media complessa delle posizioni, ciascuna allineata al proprio arrivo
    const avR = new Float64Array(N), avI = new Float64Array(N), amS = new Float64Array(N); let wt = 0;
    irs.forEach((ir, j) => {
      if (!ir) return; const { onset: o } = onset(ir, fs); const a = Math.max(0, o - Math.round(fs * 0.001));
      const L = Math.min(ir.length - a, Math.round(fs * 0.5)), re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < L; i++) { const fo = i > L * 0.7 ? 0.5 + 0.5 * Math.cos(Math.PI * (i - L * 0.7) / (L * 0.3)) : 1; re[i] = ir[a + i] * fo; }
      fft(re, im); const q = w[j] || 1; for (let k = 0; k < N; k++) { avR[k] += q * re[k]; avI[k] += q * im[k]; amS[k] += q * Math.hypot(re[k], im[k]); } wt += q;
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
    // media mobile a 1/6 d'ottava con somme cumulative (stesso risultato della somma diretta, ma in tempo lineare: prima ~15 s per canale)
    const H6 = Math.pow(2, 1 / 6) - 1, cg = new Float64Array(K + 2); for (let j = 1; j <= K; j++) cg[j + 1] = cg[j] + gd[j];
    for (let k = 1; k <= K; k++) { const h = Math.max(1, Math.round(k * H6)), lo = Math.max(1, k - h), hi = Math.min(K, k + h); gs[k] = (cg[hi + 1] - cg[lo]) / (hi - lo + 1); }
    const ref = (() => { let s = 0, c = 0; for (let k = 1; k <= K; k++) { const f = k * fs / N; if (f >= fMix && f < fMix * 1.5) { s += gs[k]; c++; } } return c ? s / c : 0; })();
    // coerenza tra i punti (1 = tutti uguali, 0 = fasi a caso), lisciata a 1/6 d'ottava: sotto 0,4 niente correzione, sopra 0,8 piena
    const coh = new Float64Array(K + 1);
    const rq = new Float64Array(K + 2); for (let j = 1; j <= K; j++) rq[j + 1] = rq[j] + Math.hypot(avR[j], avI[j]) / (amS[j] || 1e-30);
    for (let k = 1; k <= K; k++) { const h = Math.max(1, Math.round(k * H6)), lo = Math.max(1, k - h), hi = Math.min(K, k + h); const s = rq[hi + 1] - rq[lo], c = hi - lo + 1; coh[k] = Math.min(1, Math.max(0, (s / c - 0.4) / 0.4)); }
    const build = strength => {
    const ph = new Float64Array(K + 1); let phi = 0;
    for (let k = 1; k <= K; k++) {
      const f = k * fs / N; let fade = f < 15 ? 0 : f < 20 ? (f - 15) / 5 : f <= fMix ? 1 : f < fMix * 1.5 ? 0.5 + 0.5 * Math.cos(Math.PI * (f - fMix) / (fMix * 0.5)) : 0;
      const g = Math.max(-maxGd, Math.min(maxGd, gs[k] - ref)) * fade * coh[k] * strength; phi += g * dw; ph[k] = phi; // correzione = opposto del ritardo in eccesso
    }
    // passa-tutto con ritardo 'pre'
    const ar = new Float64Array(N), ai = new Float64Array(N);
    for (let k = 0; k <= K; k++) { const p = ph[k] - k * dw * pre / fs; ar[k] = Math.cos(p); ai[k] = Math.sin(p); if (k > 0 && k < K) { ar[N - k] = ar[k]; ai[N - k] = -ai[k]; } }
    fft(ar, ai, true);
    const apL = Math.min(taps, N), ap = new Float32Array(apL), fo = Math.round(apL * 0.15);
    for (let n = 0; n < apL; n++) { let wv = 1; if (n > apL - fo) wv = 0.5 + 0.5 * Math.cos(Math.PI * (n - (apL - fo)) / fo); ap[n] = ar[n] * wv; }
    const fir = convolve(mp.fir, ap, taps);
    const fo2 = Math.round(taps * 0.05); for (let n = taps - fo2; n < taps; n++) fir[n] *= 0.5 + 0.5 * Math.cos(Math.PI * (n - (taps - fo2)) / fo2);
    return fir; };
    // opts.maxStrength: con L e R collegati tutte e due le casse devono avere la stessa correzione di fase (altrimenti il centro si sposta)
    const top = opts.maxStrength == null ? 1 : opts.maxStrength;
    const amt = opts.phaseAmt == null ? 1 : Math.max(0, Math.min(1, opts.phaseAmt));   // quantità di correzione di fase (StanzaEQ)
    const base = delayFir(mp.fir, pre, taps); let why = 'pre', prova = null;
    for (const st of amt > 0 ? [1, 0.5].filter(v => v <= top) : []) { const fir = build(st * amt), pr = preRingDb(fir, fs); if (pr > PRE_MAX_DB) continue;
      const g = phaseGain(irs, w, base, fir, pre, fs, fMix); if (!g.ok) { why = 'uguale'; prova = g; continue; }
      return { ...mp, fir, mixed: true, pre, preDb: Math.round(pr * 10) / 10, phaseStrength: st, phaseGain: g }; }
    // troppo pre-ringing anche a metà, o bassi non più raccolti di prima: fase minima con lo stesso ritardo (allineata agli altri canali)
    return { ...mp, fir: base, mixed: false, pre, preDb: null, phaseStrength: 0, phaseWhy: why, phaseGain: prova };
  }
  // FIR a fase minima con un ritardo fisso (per allineare i canali senza correzione di fase al ritardo della fase mista)
  function delayFir(h, pre, taps) { const o = new Float32Array(taps); for (let i = 0; i < h.length && i + pre < taps; i++) o[i + pre] = h[i]; return o; }


  /* ---------- casse spente o molto deboli (3.22.2) ----------
     Con una cassa spenta, sulle sue righe di frequenza (o durante il suo sweep) il microfono sente lo stesso qualcosa: la distorsione dell'altra cassa e quello che
     passa da un canale all'altro nell'amplificatore. Si ripete uguale a ogni periodo, quindi il rapporto segnale/rumore sembrava buono (fino a 49 dB in prova) e la misura
     si salvava. Il segno sicuro è il livello rispetto alle altre casse. lv: {canale: dB sulla scala delle misure} (casse 300-3000 Hz, sub 35-80 Hz).
     muta: 20 dB o più sotto la compagna (30 sotto la più forte, se non ha compagna; il sub 25). debole: almeno 10 dB sotto la compagna */
  const COPPIA = { 0: 1, 1: 0, 4: 5, 5: 4, 6: 7, 7: 6 };
  function muti(lv) {
    const ks = Object.keys(lv).map(Number).filter(k => isFinite(lv[k])), main = ks.filter(k => k !== 3 && k < 8), top = Math.max(...main.map(k => lv[k])), muta = [], debole = [];
    if (!main.length) return { muta, debole };
    for (const k of ks) { const c = main.includes(k) && main.includes(COPPIA[k]) ? COPPIA[k] : null, d = c != null ? lv[c] - lv[k] : 0, t = top - lv[k];
      if (k === 3 || k >= 8 ? t > 25 : d > 20 || t > 30) muta.push({ k, db: Math.round(Math.max(d, t)) }); else if (d > 10) debole.push({ k, c, db: Math.round(d) }); }
    return { muta, debole };
  }
  const livCassa = (mag, k) => k === 3 || k >= 8 ? bandMean(mag, 35, 80) : bandMean(mag, 300, 3000);

  /* ---------- controllo dei collegamenti ---------- */
  // p0: microfono al posto principale, p1: lo stesso microfono spostato di circa 40 cm verso sinistra (guardando lo schermo)
  // ogni canale: { arr (s), mag (dB sulla GRID), snr (dB) }.
  // La polarità delle casse non si controlla: misurata in una stanza vera non è affidabile (provato su misure reali)
  // risultato: elenco di controlli { k, sev: 'ok' | 'warn' | 'bad', code, v } e l'esito delle coppie sinistra/destra
  // nella fascia a-b c'è suono vero? Energia nei primi 60 ms contro quella tra 250 e 380 ms: almeno 5 dB di differenza (il rumore da solo resta entro 1-2 dB). null = non si può dire (manca la risposta)
  function bandAlive(ir, fs, a, b) {
    if (typeof ir === 'string') ir = irDec(ir); if (!ir || !ir.length) return null;
    const o = onset(ir, fs).onset, w = (t0, t1) => { const i0 = o + Math.round(fs * t0), n = Math.round(fs * (t1 - t0)); if (i0 < 0 || i0 + n > ir.length) return null;
      const N = pow2(n), re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < n; i++) re[i] = ir[i0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / n)); fft(re, im);
      let s = 0; for (let k = Math.ceil(a * N / fs); k <= b * N / fs; k++) s += re[k] * re[k] + im[k] * im[k]; return s / n / (N / n); };
    const e = w(-0.005, 0.06), l = w(0.25, 0.375); if (e == null || l == null) return null; return 10 * Math.log10((e + 1e-30) / (l + 1e-30)) >= 5;
  }
  function checkConn(p0, p1, chs, opts) {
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
    // una cassa della coppia senza bassi né medi, come se ci fosse un taglio di banda (segnalato da Mauro Ottonello): sotto 1 kHz molto più piano della gemella,
    // sopra no. Due casse uguali nella stessa stanza non arrivano mai a 12 dB di differenza su tutta la fascia
    for (const [l, r] of [[0, 1], [4, 5], [6, 7]]) if (mains.includes(l) && mains.includes(r)) {
      const d = (a, b) => bandMean(p0[r].mag, a, b) - bandMean(p0[l].mag, a, b), lo = d(150, 700), hi = d(2000, 8000), v = lo - hi;
      if (Math.abs(v) > 12 && Math.sign(v) === Math.sign(lo) && Math.abs(lo) > 10) out.push({ k: v < 0 ? r : l, k2: v < 0 ? l : r, sev: 'bad', code: 'nolow', v: Math.round(Math.abs(lo)) });
    }
    // tra due casse della stessa stanza non possono passare più di 60 ms (20 metri): è un salto dell'audio e la curva di quella in ritardo esce tagliata
    if (mains.length >= 2) { const t0 = Math.min(...mains.map(k => p0[k].arr)); for (const k of mains) { const d = (p0[k].arr - t0) * 1000; if (d > 60) out.push({ k, sev: 'bad', code: 'late', v: Math.round(d) }); } }
    /* sub e centrale scambiati: sul canale del sub suona una cassa con gli alti e un'altra cassa gli alti non li ha.
       Il sub non fa alti: lì resta il rumore della stanza, che un tempo passava per suono di una cassa. Ora gli alti contano solo se sono suono vero:
       una cassa si sente subito e poi si spegne, il rumore resta uguale per tutta la risposta */
    const hiLo = k => { const m = smooth(p0[k].mag, 3); return bandMean(m, 1000, 4000) - bandMean(m, 40, 90); };
    const real = (k, a, b) => bandAlive(p0[k].ir, opts && opts.fs || 48000, a, b), noHi = k => p0[k].snr < 12 || hiLo(k) < -25 || real(k, 1000, 4000) === false;
    const hi3 = has(3) && p0[3].snr >= 12 && hiLo(3) > -12 && real(3, 1000, 4000) !== false;
    if (hi3) { const all = chs.filter(k => k !== 3 && has(k)), mute = all.includes(2) && noHi(2) ? 2 : all.find(noHi);
      // tutte le altre casse hanno i loro alti: non c'è nessuno con cui il sub possa essere scambiato
      if (mute != null || !all.length) out.push({ k: 3, k2: mute, sev: 'bad', code: 'fullrange-on-lfe', v: Math.round(hiLo(3)) });
      else out.push({ k: 3, sev: 'warn', code: 'highs-on-lfe', v: Math.round(hiLo(3)) }); }
    if (has(2) && p0[2].snr >= 12 && (hiLo(2) < -25 || hi3 && real(2, 1000, 4000) === false)) out.push({ k: 2, sev: 'bad', code: 'sub-on-center', v: Math.round(hiLo(2)) });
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

  /* ---------- quanto cambia il volume percepito con la correzione (per il confronto Prima/Dopo alla pari) ----------
     Rumore rosa (stessa energia per ottava: sulla griglia logaritmica ogni punto pesa uguale) con la pesatura K della misura
     di loudness (ITU-R BS.1770: passa-alto a 38 Hz, +0,7 dB a 1 kHz, quasi +4 dB in alto), su tutta la banda, somma in potenza delle casse
     principali. Prima si faceva la media della correzione solo tra 200 Hz e 4 kHz: con il limite a 500 Hz era quasi sempre 0,
     mentre i tagli veri sono nei bassi, e il «Dopo» sembrava più piano e più povero.
     R.ch[k]: meas (dB), corr (dB, la correzione), trim (dB). Risultato: dB (negativo = con la correzione si sente più piano). */
  function kWeightDb(f) { const hp = (f / 38) ** 4 / (1 + (f / 38) ** 4), g = Math.pow(10, 4 / 20), x = (f / 2700) ** 2; return 10 * Math.log10(hp * (1 + g * g * x) / (1 + x) + 1e-30); }
  function loudDiff(R, ks) {
    let pb = 0, pa = 0;
    for (const k of ks) { const r = R.ch[k]; if (!r || !r.meas) continue;
      GRID.forEach((f, i) => { const w = kWeightDb(f), m = r.meas[i]; pb += Math.pow(10, (m + w) / 10); pa += Math.pow(10, (m + w + (r.corr ? r.corr[i] : 0) + (r.trim || 0)) / 10); }); }
    return pb > 0 ? 10 * Math.log10(pa / pb) : 0;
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
  // Il Sens Factor vale solo con il volume di registrazione del microfono al massimo.
  function splOf(rmsDbfs, sens) { return rmsDbfs - sens + 94; }
  // taratura a 85 dB: rms = livelli letti dal microfono con il volume del programma a base dB; meter = sensibilità ricavata con un fonometro.
  // Se servirebbe più del volume massimo (+12 dB), con il fonometro l'impianto è davvero debole ('amp'); con il solo file è più probabile
  // che il microfono non sia al 100% ('mic'): quel valore non va usato e non si consiglia di alzare l'amplificatore.
  function refLevel(rms, sens, base, meter) {
    const spl = {}; for (const k in rms) spl[k] = Math.round((splOf(rms[k], sens) - base) * 10) / 10;
    const v = Object.values(spl), avg = v.reduce((a, b) => a + b, 0) / v.length, vol = Math.round((85 - avg) * 10) / 10;
    return { spl, avg: Math.round(avg * 10) / 10, vol, spread: Math.max(...v) - Math.min(...v), state: vol <= 12 ? 'ok' : meter ? 'amp' : 'mic' };
  }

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
  /* ---------- bassi per canale ----------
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
      const lfe = j === 3, xo = lfe ? (o.lfeLpf || 120) : o.xoOf(j), fTop = Math.min(250, (lfe ? 1.6 : 2.5) * xo);
      const outs = o.outs.filter(s => o.allowed(j, s)); if (!outs.length) continue;
      // misure nuove (o.intero): sotto la zona dove più casse lavorano insieme il sub passa intero, com'è. Con un sub solo la zona comincia dove cominciano le casse d'aiuto
      const fLo = !o.intero ? 15 : outs.filter(s => o.isSub(s)).length > 1 ? 20 : Math.max(20, o.hpProt || 40);
      // percorso alto del canale (resta sulla sua cassa) e percorso di oggi dei bassi, nello stesso tempo del modello (+D0)
      const memo = fn => { const M = []; return (p, n) => { const R = M[p] || (M[p] = []); return R[n] || (R[n] = fn(p, n)); }; };
      const P = memo((p, n) => { if (lfe) return [0, 0]; const f = fOf(n); return cx.mul(cx.mul(cx.mul(Hp(p, j, n), o.chain(j, f)), lr4('highpass', f, xo)), cx.ex(D0)(f)); });
      const G0 = memo((s, n) => cx.mul(o.sub0(j, s, fOf(n)), cx.ex(D0)(fOf(n))));
      const lpM = memo((_, n) => lr4('lowpass', fOf(n), xo)), lpSrc = n => lpM(0, n);
      const tot = (Gs, p, n) => { let v = P(p, n); const lp = lpSrc(n); for (const s of outs) { const u = cx.mul(cx.mul(Hp(p, s, n), Gs(s, n)), lp); v = [v[0] + u[0], v[1] + u[1]]; } return v; };
      // obiettivo: il livello medio di oggi smussato a 1/2 ottava (tiene la curva calibrata, toglie i modi), uguale e allineato in tutti i posti
      const avgDb = new Float64Array(nTop + 1); for (let n = 1; n <= nTop; n++) { let e = 0; pos.forEach((_, p) => { const v = tot(G0, p, n); e += W[p] * (v[0] * v[0] + v[1] * v[1]); }); avgDb[n] = 10 * Math.log10(e / Wt + 1e-30); }
      const Mdb = smoothDb(avgDb, 0.5);
      const tgt = memo((p, n) => { const f = fOf(n), mag = Math.pow(10, Mdb[n] / 20), ph = lfe ? (z => { const m = Math.hypot(z[0], z[1]) || 1; return [z[0] / m, z[1] / m]; })(lr4('lowpass', f, xo)) : (a => [a[0], a[1]])((x => [x[0] + lr4('highpass', f, xo)[0], x[1] + lr4('highpass', f, xo)[1]])(lr4('lowpass', f, xo)));
        const tau = H[p][j].arr + (o.delayOf ? o.delayOf(j) / 1000 : 0) + D0; return cx.mul([mag * ph[0], mag * ph[1]], cx.ex(tau)(f)); });
      // sicurezza: il sub non sale mai più di 6 dB sopra il suo massimo di partenza, e sotto i 30 Hz (dove il cono lavora di più) al massimo 1 dB
      const limM = {}, limMax = s => limM[s] !== undefined ? limM[s] : (limM[s] = o.isSub(s) ? 2 * Math.max(...Array.from({ length: nTop }, (_, n) => Math.hypot(...G0(s, n + 1)))) : (o.mainLim ? o.mainLim(s) : 1.41));
      const lim = (s, n) => o.isSub(s) && fOf(n) < 30 ? Math.min(limMax(s), 1.12 * Math.hypot(...G0(s, n)) + 1e-9) : limMax(s);
      const hpC = DSP.biquadCoefs('highpass', o.hpProt || 40, DSP.BW_DB, 0, fs), prot = (s, f) => o.isSub(s) ? [1, 0] : DSP.biquadH(hpC, f, fs);   // le casse non sub non scendono sotto ~40 Hz
      const metr = Gs => { const b0 = Math.ceil(20 * NF / fsd), b1 = Math.floor(Math.min(200, lfe ? 120 : 2 * xo) * NF / fsd), seatDb = pos.map(() => new Float64Array(nTop + 1));
        for (let n = 1; n <= nTop; n++) pos.forEach((_, p) => { const v = tot(Gs, p, n); seatDb[p][n] = 10 * Math.log10(v[0] * v[0] + v[1] * v[1] + 1e-30); });
        const sm = seatDb.map(a => smoothDb(a, 1 / 6)); let sd = 0, dv = 0, c = 0, bias = 0;
        for (let n = b0; n <= b1; n++) { let m = 0; pos.forEach((_, p) => m += W[p] * sm[p][n]); m /= Wt; let v = 0; pos.forEach((_, p) => v += W[p] * (sm[p][n] - m) ** 2); sd += Math.sqrt(v / Wt);
          let e = 0; pos.forEach((_, p) => e += W[p] * Math.pow(10, sm[p][n] / 10)); dv += (10 * Math.log10(e / Wt) - Mdb[n]) ** 2; bias += 10 * Math.log10(e / Wt) - Mdb[n]; c++; }
        let edt = 0; pos.forEach((_, p) => { const re = new Float64Array(NF), im = new Float64Array(NF); for (let n = 1; n <= nTop; n++) { const v = tot(Gs, p, n); re[n] = v[0]; im[n] = v[1]; re[NF - n] = v[0]; im[NF - n] = -v[1]; } fft(re, im, true); edt += W[p] * edtIR(re.subarray(0, Math.round(0.8 * fsd)), fsd); });
        const r = { sdSeats: sd / c, dev: Math.sqrt(dv / c), bias: bias / c, edt: edt / Wt }; r.score = 1.2 * r.sdSeats + 0.8 * r.dev + 0.015 * r.edt; return r; };
      const fromTaps = tp => { const S = {}; for (const s of outs) S[s] = spec(tp[s]); return (s, n) => S[s](n); };
      // i limiti valgono sul filtro finito: accorciarlo può farlo salire di qualche dB. Si riporta la risposta sotto il limite e si
      // riaccorcia, finché ci sta (0,1 dB di tolleranza); se non basta si abbassa il filtro intero di quel che manca.
      // Dove la partenza (i bassi coordinati di oggi) è già sopra il limite, il limite è la partenza: nell'LFE le casse d'aiuto ricevono +10 dB
      // come il sub (standard dei film), e tagliarle faceva scartare sempre quel canale.
      const TOL = Math.pow(10, 0.1 / 20), limF = memo((s, n) => Math.max(lim(s, n), Math.hypot(...G0(s, n)))), over = (s, S) => { let m = 0; for (let n = 1; n <= nTop; n++) m = Math.max(m, Math.hypot(...S(n)) / Math.max(limF(s, n), 1e-6)); return m; };
      const within = tp => { const o2 = {}; for (const s of outs) { let t = tp[s], S = spec(t), m = over(s, S);
        for (let it = 0; it < 12 && m > TOL; it++) { const S0 = S; t = toTaps(n => { const v = S0(n), q = n >= 1 && n <= nTop ? Math.min(1, limF(s, n) / (Math.hypot(v[0], v[1]) + 1e-30)) : 1; return [v[0] * q, v[1] * q]; }); S = spec(t); m = over(s, S); }
        o2[s] = m > TOL ? t.map(v => v * TOL / m) : t; } return o2; };
      // dal filtro di partenza a quello nuovo per livello e fase, non sommando i due: con fasi opposte la somma si annullava (un buco di 24 dB a 18 Hz)
      const misto = (a, b, w) => { const ma = Math.hypot(...a), mb = Math.hypot(...b); if (ma < 1e-6 || mb < 1e-6) return [a[0] + w * (b[0] - a[0]), a[1] + w * (b[1] - a[1])];
        const pa = Math.atan2(a[1], a[0]); let d = Math.atan2(b[1], b[0]) - pa; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); const m = Math.pow(ma, 1 - w) * Math.pow(mb, w), p = pa + w * d; return [m * Math.cos(p), m * Math.sin(p)]; };
      const interi = tp => { if (!o.intero) return tp; const o2 = {}; for (const s of outs) { let t = tp[s]; for (let it = 0; it < 12; it++) { const S = spec(t); t = toTaps(n => { const f = fOf(n); return n > nTop || f >= fLo * 1.25 ? S(n) : misto(G0(s, n), S(n), f <= fLo ? 0 : LOG2(f / fLo) / LOG2(1.25)); }); } o2[s] = t; } return o2; };
      const tap0 = {}; for (const s of outs) tap0[s] = toTaps(n => G0(s, n));
      const before = metr(fromTaps(tap0));
      let best = null;
      // punteggio con il freno: né la differenza tra i posti né il rimbombo possono diventare più grandi di quelli di partenza, e il livello medio dei bassi resta quello della calibrazione
      const cost = m => 1.2 * m.sdSeats + 0.8 * m.dev + 0.015 * m.edt + 6 * Math.max(0, m.sdSeats - before.sdSeats) + 0.06 * Math.max(0, m.edt - before.edt) + 3 * Math.max(0, Math.abs(m.bias) - 0.4);
      const refine = tp0 => {
        const nB = Math.min(nTop, Math.ceil(fTop * 1.15 * NF / fsd)), no = outs.length, np = pos.length, b0 = Math.ceil(20 * NF / fsd), b1 = Math.floor(Math.min(200, lfe ? 120 : 2 * xo) * NF / fsd), nD = Math.min(nTop, Math.ceil(b1 * 1.1) + 1);
        const g = outs.map(s => { const S = spec(tp0[s]), a = new Float64Array(2 * nTop + 2); for (let n = 0; n <= nTop; n++) { const v = S(n); a[2 * n] = v[0]; a[2 * n + 1] = v[1]; } return a; }), L = outs.map(s => Float64Array.from({ length: nTop + 1 }, (_, n) => lim(s, n)));
        const K = pos.map((_, p) => outs.map(s => { const a = new Float64Array(2 * nTop + 2); for (let n = 1; n <= nTop; n++) { const v = cx.mul(Hp(p, s, n), lpSrc(n)); a[2 * n] = v[0]; a[2 * n + 1] = v[1]; } return a; }));
        const Y = pos.map((_, p) => { const y = new Float64Array(2 * nTop + 2); for (let n = 1; n <= nTop; n++) { const q = P(p, n); let r = q[0], m = q[1]; for (let i = 0; i < no; i++) { const k = K[p][i], a = g[i]; r += k[2 * n] * a[2 * n] - k[2 * n + 1] * a[2 * n + 1]; m += k[2 * n] * a[2 * n + 1] + k[2 * n + 1] * a[2 * n]; } y[2 * n] = r; y[2 * n + 1] = m; } return y; });
        const lo = [], hi = [], q6 = Math.pow(2, 1 / 12); for (let n = 0; n <= nTop; n++) { lo.push(Math.max(1, Math.ceil(n / q6 - 1e-9))); hi.push(Math.min(nTop, Math.floor(n * q6 + 1e-9))); }
        const cs = new Float64Array(nTop + 2), sm = Y.map(() => new Float64Array(nTop + 1)), re = new Float64Array(NF), im = new Float64Array(NF), nE = Math.round(0.8 * fsd);
        const sc = () => { let sd = 0, dv = 0, c = 0, ed = 0, bs = 0;
          for (let p = 0; p < np; p++) { const y = Y[p]; cs[1] = 0; for (let n = 1; n <= Math.min(nTop, nD); n++) cs[n + 1] = cs[n] + 10 * Math.log10(y[2 * n] * y[2 * n] + y[2 * n + 1] * y[2 * n + 1] + 1e-30); for (let n = b0; n <= b1; n++) { const h = Math.min(hi[n], nD); sm[p][n] = (cs[h + 1] - cs[lo[n]]) / (h - lo[n] + 1); }
            re.fill(0); im.fill(0); for (let n = 1; n <= nTop; n++) { re[n] = y[2 * n]; im[n] = y[2 * n + 1]; re[NF - n] = re[n]; im[NF - n] = -im[n]; } fft(re, im, true); ed += W[p] * edtIR(re.subarray(0, nE), fsd); }
          for (let n = b0; n <= b1; n++) { let m = 0, e = 0, v = 0; for (let p = 0; p < np; p++) { m += W[p] * sm[p][n]; e += W[p] * Math.pow(10, sm[p][n] / 10); } m /= Wt; for (let p = 0; p < np; p++) v += W[p] * (sm[p][n] - m) ** 2; sd += Math.sqrt(v / Wt); { const q = 10 * Math.log10(e / Wt) - Mdb[n]; dv += q * q; bs += q; } c++; }
          return cost({ sdSeats: sd / c, dev: Math.sqrt(dv / c), edt: ed / Wt, bias: bs / c }); };
        const cents = []; for (let f = 22; f < fTop; f *= Math.pow(2, 1 / 3)) cents.push(f);
        const B = cents.map(fc => { let a = nB, b = 1; const w = new Float64Array(nB + 1); for (let n = 1; n <= nB; n++) { const z = Math.log2(fOf(n) / fc) * 3; w[n] = Math.exp(-1.1 * z * z); if (w[n] < 1e-3) w[n] = 0; else { a = Math.min(a, n); b = Math.max(b, n); } } return { w, a, b }; });
        const dg = new Float64Array(2 * nTop + 2);
        const apply = (i, b, sg) => { for (let n = b.a; n <= b.b; n++) { const dr = sg * dg[2 * n], di = sg * dg[2 * n + 1]; g[i][2 * n] += dr; g[i][2 * n + 1] += di; for (let p = 0; p < np; p++) { const k = K[p][i], y = Y[p]; y[2 * n] += k[2 * n] * dr - k[2 * n + 1] * di; y[2 * n + 1] += k[2 * n] * di + k[2 * n + 1] * dr; } } };
        let s0 = sc(), any = false; const s00 = s0;
        for (const step of [0.4, 0.2]) for (let rd = 0; rd < 3; rd++) { let imp = false;
          for (let i = 0; i < no; i++) for (const b of B) { const G = g[i]; let mx = 0; for (let n = b.a; n <= b.b; n++) mx = Math.max(mx, Math.hypot(G[2 * n], G[2 * n + 1]) * b.w[n]); if (mx < 1e-6) continue;
            for (const [cr, ci] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { let ok = true;
              for (let n = b.a; n <= b.b; n++) { const w = b.w[n], r = w * cr, m = w * ci, x = G[2 * n], y = G[2 * n + 1]; dg[2 * n] = r * x - m * y; dg[2 * n + 1] = r * y + m * x; const h = Math.hypot(x + dg[2 * n], y + dg[2 * n + 1]); if (h > L[i][n] && h > Math.hypot(x, y)) { ok = false; break; } }
              if (!ok) continue; apply(i, b, 1); const v = sc(); if (v < s0 - 0.004) { s0 = v; imp = any = true; break; } apply(i, b, -1); } }
          if (!imp) break; }
        if (!any || s0 > s00 - 0.05) return null;
        const o2 = {}; outs.forEach((s, i) => { o2[s] = toTaps(n => n <= nTop ? [g[i][2 * n], g[i][2 * n + 1]] : G0(s, n)); }); return within(o2); };
      // due partenze: i bassi di oggi (con le casse di supporto già calcolate, se ci sono) e il solo sub; l'obiettivo di livello è lo stesso
      const sup0 = outs.some(s => !o.isSub(s) && G0(s, Math.round(60 * NF / fsd)).some(Boolean)), G1 = (s, n) => o.isSub(s) ? G0(s, n) : [0, 0];
      const cand = [];
      for (const [lam, start] of sup0 ? [[0.3, G1]] : [[0.3, G0]]) {
       let anchor = start, tp = null, Gsol = null;
       // passi: soluzione per frequenza -> filtro realizzabile (causale e corto) -> nuova soluzione vicina a quel filtro
       for (let pass = 0; pass < (o.passes || 5); pass++) {
        Gsol = {}; for (const s of outs) Gsol[s] = [];
        for (let n = 0; n <= nTop; n++) {
          const f = fOf(n); let wb = 0;
          if (f > fLo && f < fTop) { const lo = Math.log2(f / fLo), hi = Math.log2(fTop / f); wb = Math.min(1, lo / 0.4, hi / 0.5); wb = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, wb)); }
          const g0 = outs.map(s => start(s, n)), ga = outs.map(s => anchor(s, n));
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
            if (outs.every((s, i) => Math.hypot(...cx.mul(x[i], pr[i])) <= lim(s, n))) break; l *= 2;
          }
          if (!x) break;
          let c = [0, 0]; pos.forEach((_, p) => { let y = P(p, n); A[p].forEach((a, i) => { const v = cx.mul(a, x[i]); y = [y[0] + v[0], y[1] + v[1]]; }); const d = tgt(p, n), v = cx.mul(y, [d[0], -d[1]]); c = [c[0] + W[p] * v[0], c[1] + W[p] * v[1]]; });
          const cm = Math.hypot(c[0], c[1]); if (!cm) break; u = [c[0] / cm, c[1] / cm]; t = tOf();
          }
          if (x) {   // i minimi quadrati, dove non arrivano, abbassano il livello: si riporta l'energia media sull'obiettivo
            let et = 0; pos.forEach((_, p) => { const d = tgt(p, n); et += W[p] * (d[0] * d[0] + d[1] * d[1]); });
            const en = a => { let e = 0; pos.forEach((_, p) => { let y = P(p, n); A[p].forEach((q, i) => { const v = cx.mul(q, x[i]); y = [y[0] + a * v[0], y[1] + a * v[1]]; }); e += W[p] * (y[0] * y[0] + y[1] * y[1]); }); return e; };
            let a = 1, bestE = Math.abs(Math.log(en(1) / et)); for (let k = 1; k <= 20; k++) { const b = 1 + k * 0.05; if (!outs.every((s, i) => Math.hypot(...cx.mul(x[i], pr[i])) * b <= lim(s, n))) break; const v = Math.abs(Math.log(en(b) / et)); if (v < bestE) { bestE = v; a = b; } }
            x = x.map(v => [v[0] * a, v[1] * a]);
          }
          outs.forEach((s, i) => { const g = x ? cx.mul(x[i], pr[i]) : g0[i]; if (o.intero) { Gsol[s][n] = misto(g0[i], g, wb); return; } Gsol[s][n] = [g0[i][0] + wb * (g[0] - g0[i][0]), g0[i][1] + wb * (g[1] - g0[i][1])]; });
        }
        tp = {}; for (const s of outs) tp[s] = toTaps(n => n <= nTop ? Gsol[s][n] : start(s, n));
        tp = within(tp);
        anchor = fromTaps(tp);
       }
        cand.push({ m: metr(fromTaps(tp)), tp, lam });
      }
      // rifinitura: dalla partenza e dalle soluzioni si provano piccoli ritocchi (campane da 1/3 d'ottava, livello e fase, una cassa alla volta)
      // e si tengono solo quelli che migliorano il risultato intero: posti, curva e rimbombo insieme. Sotto, il controllo sui filtri veri.
      cand.push({ m: before, tp: tap0, lam: 0 });
      for (const c of o.refine === false ? [] : cand.slice()) { const tp = refine(c.tp); if (tp) cand.push({ m: metr(fromTaps(tp)), tp, lam: c.lam }); }
      const ok = m => m.sdSeats <= before.sdSeats + 0.05 && m.edt <= before.edt * 1.02 + 1 && Math.abs(m.bias) <= 1;
      for (const c of cand) if (ok(c.m) && (!best || c.m.score < best.m.score)) best = c;
      if (best && best.m.bias < -0.2) {   // livello medio un po' basso: si alza tutta la parte dei bassi (al massimo +2 dB), poi si riportano nei limiti le casse che li superano
        const k = Math.pow(10, Math.min(2, -best.m.bias) / 20), up = {}; for (const s of outs) up[s] = best.tp[s].map(v => v * k); const tp = within(up);
        const m = metr(fromTaps(tp)); if (ok(m) && m.score < best.m.score) best = { m, tp, lam: best.lam };
      }
      if (o.intero && best) { const tp = interi(best.tp), m = metr(fromTaps(tp)); best = ok(m) ? { ...best, tp, m } : null; }
      const used = best && best.m.score < before.score * 0.95;
      out.taps[j] = used ? best.tp : tap0; out.stats[j] = { before, after: used ? best.m : before, used, lam: best && best.lam };
    }
    return out;
  }

  /* Quanto un punto è lontano dal punto 1 secondo gli arrivi. d: spostamento più grande (m); ms: quello comune a tutte le casse (mediana);
     common: tolto quello, nessuna cassa si sposta più di 1,3 m, quindi può essere anche solo il ritardo della scheda, che cambia da una registrazione all'altra. */
  const PT_FAR = 1.3;
  function pointShift(p, p0, ks) {
    const v = ks.filter(k => p.ch[k] && p0.ch[k] && p.ch[k].arr != null && p0.ch[k].arr != null).map(k => p.ch[k].arr - p0.ch[k].arr); if (!v.length) return null;
    const s = [...v].sort((a, b) => a - b), n = s.length, m = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
    return { d: Math.max(...v.map(Math.abs)) * 343, ms: Math.round(m * 1e4) / 10, common: n > 1 && v.every(x => Math.abs(x - m) * 343 <= PT_FAR) };
  }

  const api = { votoSomma, lr4H, coppie, giraSicura, NOISE_F, noiseBands, noiseSig, noiseCheck, muti, livCassa, autoLo, tettoAlto, fermo, phaseGain, cohNew, cohAdd, cohBands, SAFE_MAX, lateOnset, pointShift, PT_FAR, safeCap, bandPower, frontPhase, lrPhase, lrCands, shortFir, consistentAvg, towardTarget, linearFir, linTaps, linearDesign, RT_BANDS, octaveBand, decayTimes, rt60, rtPack, roomTarget, SPK, FURN, ROOM_DEF, levelRise, preRingDb, loudDiff, kWeightDb, naturalCurve, smoothDb, makePink, artPerChannel, smoothHF, averageW, mainBoostAt, HF, fdwDelta, fdwTime, waterfall, roomModes, irDec, bassIRs, edtIR, xoScore, polarityCheck, bandSeg, segCorr, mimoRefine, speakerAngles, placementAdvice, roomAdvice, faderOf, dbOfFader, splOf, refLevel, checkConn, summary, bassSupport, withSupport, fft, pow2, GRID, makeSweep, snrBassi, inizioCurva, deconvolve, onset, peakIndex, response, smooth, average, bandMean, parseCal, interpLog, TARGETS, targetPts, target, autoPEQ, designFIR, alignSub, alignSubMulti, spread, irEnc, irDec, convolve, stepResp, designMixed, delayFir };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CinemaCal = api;
})(typeof window !== 'undefined' ? window : globalThis);
