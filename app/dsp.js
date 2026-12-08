/* RoomCurve - formule dei filtri e formato dei preset (nessun audio passa da qui).
   Il suono in tempo reale lo elabora il motore nativo (engine/*.cs su Windows) oppure CamillaDSP (app/camilla.js):
   questo file calcola i coefficienti dei biquad (una sola volta, qui) e il motore li usa così come arrivano.
   Le stesse formule servono ai grafici e alla calibrazione, così quello che vedi è quello che senti.
   Filter formulas and preset format only (no audio runs here): the real-time engines receive these coefficients as-is. */
(function (root) {
  const CH = 13;   // 8 canali (L R C LFE Ls Rs Lr Rr) + 5 sub in più (S2..S6)
  const db2 = d => Math.pow(10, (d || 0) / 20);
  const BW_DB = 20 * Math.log10(Math.SQRT1_2); // Q di Butterworth espresso in dB, come vuole Web Audio per passa-alto/basso
  const MAINS = [0, 1, 2, 4, 5, 6, 7];

  function defChannel() { return { gain: 0, delay: 0, inv: false, mute: false, solo: false, peq: [], fir: null, xo: null }; } // xo: incrocio del canale (null = generale, numero in Hz, 'large' = nessun taglio)
  function defPreset(name) {
    return {
      id: Math.random().toString(36).slice(2, 9), name: name || 'Predefinito',
      ch: Array.from({ length: CH }, defChannel),
      bm: { on: false, xover: 80, subGain: -10, lfeLpf: 120, lfeTrim: 10 },
      limiter: { on: true, ceil: -1, auto: true }, // auto: margine automatico contro la saturazione (vedi headroomDb)
      night: false, dialog: 0, upmix: 'off'
    };
  }
  function normPreset(p) {
    const d = defPreset(p && p.name);
    const o = { ...d, ...(p || {}) };
    o.bm = { ...d.bm, ...((p && p.bm) || {}) };
    o.limiter = { ...d.limiter, ...((p && p.limiter) || {}) };
    o.ch = Array.from({ length: CH }, (_, k) => ({ ...defChannel(), ...(((p && p.ch) || [])[k] || {}) }));
    o.ch.forEach(c => { c.peq = Array.isArray(c.peq) ? c.peq.map(f => ({ on: f.on !== false, type: f.type || 'peaking', f: +f.f || 1000, g: +f.g || 0, q: +f.q || 1, ...(f.tone ? { tone: true } : {}) })) : [];
      c.geq = c.geq && Array.isArray(c.geq.b) ? { q: +c.geq.q || 3, b: c.geq.b.filter(x => Array.isArray(x) && x.length === 2).map(([f, g]) => [+f, +g]) } : null; });
    return o;
  }

  /* --- peaking "matched" (poli come il filtro analogico, zeri scelti per avere il guadagno giusto a 0 Hz, al centro e a Nyquist).
     La formula classica (RBJ, bilineare) stringe e deforma la campana sopra gli 8-10 kHz e cambia con la frequenza di campionamento;
     questa segue il filtro analogico fino quasi a Nyquist, così 44,1, 48 e 96 kHz suonano uguali. Sotto qualche kHz le due coincidono. */
  function matchedPeak(f, q, g, fs) {
    if (!(f > 0 && q > 0 && fs > 0) || !g || f >= fs * 0.49) return null;
    const A = Math.pow(10, g / 40), G2 = Math.pow(10, g / 10), w0 = 2 * Math.PI * f / fs;
    const z = 1 / (2 * q * A); // smorzamento dei poli: denominatore analogico s^2 + s/(A·Q) + 1
    const e = Math.exp(-z * w0), a2 = e * e;
    const a1 = z <= 1 ? -2 * e * Math.cos(w0 * Math.sqrt(1 - z * z)) : -2 * e * Math.cosh(w0 * Math.sqrt(z * z - 1));
    const A0 = (1 + a1 + a2) ** 2, A1 = (1 - a1 + a2) ** 2, A2 = -4 * a2;
    const T = W => { const x = W / w0, u = (1 - x * x) ** 2; return (u + (A * x / q) ** 2) / (u + (x / (A * q)) ** 2); }; // |H analogico|^2
    const p1 = Math.sin(w0 / 2) ** 2, p0 = 1 - p1, p2 = 4 * p0 * p1;
    const B0 = A0, B1 = A1 * T(Math.PI);
    const B2 = (G2 * (A0 * p0 + A1 * p1 + A2 * p2) - B0 * p0 - B1 * p1) / p2;
    const s0 = Math.sqrt(B0), s1 = Math.sqrt(B1), b1 = (s0 - s1) / 2, P = (s0 + s1) / 2, d = P * P + B2;
    if (!(d >= 0) || !isFinite(d)) return null;
    const b0 = (P + Math.sqrt(d)) / 2, b2 = P - b0;
    const c = [b0, b1, b2, 1, a1, a2];
    return c.every(isFinite) ? c : null;
  }

  /* --- risposta in frequenza dei filtri (per grafici e calcoli: è la stessa formula che usa il motore) --- */
  function biquadCoefs(type, f, q, g, fs) {
    const w0 = 2 * Math.PI * f / fs, cw = Math.cos(w0), sw = Math.sin(w0), A = Math.pow(10, g / 40);
    let b0, b1, b2, a0, a1, a2, al;
    switch (type) {
      case 'lowpass': al = sw / (2 * Math.pow(10, q / 20)); b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'highpass': al = sw / (2 * Math.pow(10, q / 20)); b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'peaking': { const m = matchedPeak(f, q, g, fs); if (m) return m; al = sw / (2 * q); b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; break; }
      case 'notch': al = sw / (2 * q); b0 = 1; b1 = -2 * cw; b2 = 1; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'lowshelf': { al = sw / 2 * Math.SQRT2; const s = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - s); a0 = (A + 1) + (A - 1) * cw + s; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s; break; }
      case 'highshelf': { al = sw / 2 * Math.SQRT2; const s = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - s); a0 = (A + 1) - (A - 1) * cw + s; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s; break; }
      default: return [1, 0, 0, 1, 0, 0];
    }
    return [b0 / a0, b1 / a0, b2 / a0, 1, a1 / a0, a2 / a0];
  }
  // risposta complessa [re, im] di un biquad alla frequenza fr
  function biquadH(c, fr, fs) {
    const w = 2 * Math.PI * fr / fs, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    const nr = c[0] + c[1] * c1 + c[2] * c2, ni = -(c[1] * s1 + c[2] * s2);
    const dr = 1 + c[4] * c1 + c[5] * c2, di = -(c[4] * s1 + c[5] * s2);
    const den = dr * dr + di * di;
    return [(nr * dr + ni * di) / den, (ni * dr - nr * di) / den];
  }
  // risposta in dB di una lista di filtri PEQ alle frequenze date
  function peqResponse(peq, freqs, fs) {
    const cs = (peq || []).filter(f => f.on !== false).map(f => biquadCoefs(f.type, f.f, f.q, f.g, fs));
    return freqs.map(fr => { let re = 1, im = 0; for (const c of cs) { const [a, b] = biquadH(c, fr, fs); const r = re * a - im * b; im = re * b + im * a; re = r; } return 10 * Math.log10(re * re + im * im + 1e-30); });
  }

  // Import dei filtri esportati da REW ("Filter 1: ON PK Fc 63.0 Hz Gain -6.0 dB Q 4.000")
  function parseREW(text) {
    const out = [];
    const T = { PK: 'peaking', PEQ: 'peaking', LS: 'lowshelf', LSC: 'lowshelf', LSQ: 'lowshelf', HS: 'highshelf', HSC: 'highshelf', HSQ: 'highshelf', HP: 'highpass', HPQ: 'highpass', LP: 'lowpass', LPQ: 'lowpass', NO: 'notch' };
    for (const line of String(text).split(/\r?\n/)) {
      const m = /Filter\s*\d+\s*:\s*(ON|OFF)\s+(\w+)\s+Fc\s+([\d.,]+)\s*(k?)Hz(?:\s+Gain\s+([-\d.,]+)\s*dB)?(?:\s+Q\s+([\d.,]+))?/i.exec(line);
      if (!m || !T[m[2].toUpperCase()]) continue;
      const type = T[m[2].toUpperCase()];
      let f = parseFloat(m[3].replace(',', '.')) * (m[4] ? 1000 : 1);
      let q = m[6] ? parseFloat(m[6].replace(',', '.')) : 0.707;
      if (type === 'highpass' || type === 'lowpass') q = 20 * Math.log10(q);
      out.push({ on: m[1].toUpperCase() === 'ON', type, f, g: m[5] ? parseFloat(m[5].replace(',', '.')) : 0, q });
    }
    return out;
  }


  /* --- EQ a terzi d'ottava calcolata con il rumore rosa (RTA): una campana per banda, sopra ai filtri del canale --- */
  function geqFilters(c) { return c && c.geq ? c.geq.b.filter(([, g]) => Math.abs(g) >= 0.05).map(([f, g]) => ({ on: true, type: 'peaking', f, g, q: c.geq.q || 3 })) : []; }
  function allPeq(c) { return (c.peq || []).concat(geqFilters(c)); }

  /* --- configurazione per il motore audio (Windows: engine/*.cs, oppure CamillaDSP: camilla.js) ---
     p: preset; o: {layout:'2.0'|'2.1'|'5.1'|'7.1', fs, dspOn, vol, mute, bypass, firB64:[8] (Float32 in base64 o null)} */
  const LAYOUTS = { '2.0': [0, 1], '2.1': [0, 1, 3], '5.1': [0, 1, 2, 3, 4, 5], '7.1': [0, 1, 2, 3, 4, 5, 6, 7] };
  const lr4 = (t, f, fs) => { const c = biquadCoefs(t, f, BW_DB, 0, fs); return [c, c.slice()]; };
  // upStyle: 'full' centrale + ambienza, 'center' solo centrale (voce davanti), 'amb' solo ambienza nei surround
  function matrices(n7, lay, upStyle) {
    const I = () => Array.from({ length: 8 }, () => new Array(8).fill(0));
    if (lay === '2.0' || lay === '2.1') {
      // riduzione a stereo (come i lettori: centrale e surround a -3 dB sui due lati), poi tutto a -3 dB per non saturare
      const pass = I(), g = Math.SQRT1_2; pass[0][0] = g; pass[1][1] = g; pass[0][2] = pass[1][2] = g * g; pass[0][4] = pass[1][5] = g * g; pass[0][6] = pass[1][7] = g * 0.5;
      if (lay === '2.1') pass[3][3] = 1; else { pass[0][3] = pass[1][3] = g * 0.5; }
      const up = I(); up[0][0] = 1; up[1][1] = 1; if (lay === '2.1') up[3][3] = 1; return { pass, up };
    }
    const pass = I(); for (let k = 0; k < (n7 ? 8 : 6); k++) pass[k][k] = 1;
    if (!n7) { pass[4][6] = Math.SQRT1_2; pass[5][7] = Math.SQRT1_2; }
    // matrice fissa (CamillaDSP su Linux/Mac; il motore di Windows usa l'estrazione adattiva, vedi engine/Dsp.cs Upmixer)
    // voce: il centrale prende L+R e i frontali perdono metà della parte comune (voce davanti a -6 dB, centrale +7,6 dB sopra)
    // ambienza: L-R con la stessa polarità nei due surround (mai in controfase), poi ritardi diversi a sinistra e a destra
    const up = I(), cen = upStyle !== 'amb', amb = upStyle !== 'center';
    if (cen) { up[0][0] = up[1][1] = 0.75; up[0][1] = up[1][0] = -0.25; up[2][0] = up[2][1] = 0.6; } else { up[0][0] = up[1][1] = 1; }
    if (amb) { up[4][0] = up[5][0] = .5; up[4][1] = up[5][1] = -.5; if (n7) { up[6][0] = up[7][0] = .35; up[6][1] = up[7][1] = -.35; } }
    return { pass, up };
  }
  // sub in più del preset: [{ch: 8.., out: canale della scheda (da 0), gainDb, delayMs, inv}]
  function subsOf(p) { const s = p && p.subs; if (!s || !(s.n > 1)) return []; return (s.list || []).slice(0, s.n - 1).map((x, j) => ({ ch: 8 + j, out: +x.out, gainDb: +x.gainDb || 0, delayMs: +x.delayMs || 0, inv: !!x.inv })).filter(x => x.out >= 0); }
  // filtri MIMO dei bassi: salvati con i FIR del preset all'indice 16 + canale (casse di supporto 0..7, sub in più 8..12)
  const supFir = (o, k) => (o.firB64 && o.firB64[16 + k]) || null;
  function engineConfig(p, o) {
    p = normPreset(p); o = o || {};
    const fs = o.fs || 48000, lay = o.layout || '5.1', n7 = lay === '7.1', CL = LAYOUTS[lay] || LAYOUTS['5.1'];
    const { pass, up } = matrices(n7, lay, p.upStyle || 'full');
    // senza subwoofer: il canale LFE (+10 dB come da standard) va a tutte le casse, divise in modo che la somma in stanza resti giusta,
    // e le casse restano a gamma intera (niente gestione dei bassi)
    const noSub = !!p.noSub && CL.includes(3);
    if (noSub) { const M = CL.filter(k => k !== 3), sc = lay.startsWith('2') ? Math.SQRT1_2 : 1, g = sc * Math.pow(10, (10 - 20 * Math.log10(M.length)) / 20);
      for (const k of M) pass[k][3] = g; for (let j = 0; j < 8; j++) pass[3][j] = 0; }
    const anySolo = p.ch.some((c, k) => CL.includes(k) && c.solo), coef = (t, f, q, g) => biquadCoefs(t, f, q, g || 0, fs);
    const ch = p.ch.map((c, k) => {
      let g = Math.pow(10, (c.gain + (k === 2 ? (p.dialog || 0) : 0)) / 20) * (c.inv ? -1 : 1);
      if (c.mute || (anySolo && !c.solo) || !CL.includes(k) || (noSub && k === 3)) g = 0;
      const xo = k === 3 ? null : c.xo, hasX = typeof xo === 'number' && xo >= 20;
      return { Gain: g, DelayMs: +c.delay || 0, Peq: allPeq(c).filter(f => f.on !== false).map(f => coef(f.type, f.f, f.q, f.g)), Fir: o.firB64 && o.firB64[k] ? o.firB64[k] : null,
        BmHp: hasX ? lr4('highpass', xo, fs) : null, BmLp: hasX ? lr4('lowpass', xo, fs) : null, Large: xo === 'large' };
    });
    // bassi per canale (solo motore di Windows, stessa frequenza della calibrazione): i bassi di ogni canale escono dalle casse scelte
    // con i loro filtri; tutto il resto aspetta la stessa latenza, e i sub non prendono più la somma dei bassi
    const A = p.artch, artOn = o.art && A && A.taps && A.fs === fs && p.bm && p.bm.on && !noSub && lay !== '2.0' && !o.bypassSub;
    if (artOn) for (let k = 0; k < 8; k++) ch[k].DelayMs += A.latMs;
    const art = artOn ? { Dec: A.dec, Taps: Array.from({ length: 8 }, (_, j) => A.taps[j] ? Array.from({ length: 13 }, (_, s) => A.taps[j][s] ? Array.from(A.taps[j][s]) : null) : null),
      Pre: (p.ch[0] && p.ch[0].peq || []).filter(f => f.tone && f.on !== false && f.type === 'lowshelf').map(f => coef(f.type, f.f, f.q, f.g)) } : null;
    return { Art: art, Layout: n7 ? 8 : 6, Bypass: o.dspOn === false || !!o.bypass, Upmix: p.upmix || 'off', MatPass: pass, MatUp: up, UpStyle: p.upStyle || 'full', UpAdaptive: !!(lay === '5.1' || lay === '7.1'), UpPost: [coef('highpass', 90, BW_DB, 0), coef('lowpass', 7000, BW_DB, 0)], UpPostDelayMs: 12, UpDelayMs: [0, 0, 0, 0, 12, 17, 20, 25],
      BmOn: !!p.bm.on && lay !== '2.0' && !noSub, BmHp: lr4('highpass', p.bm.xover, fs), BmLp: lr4('lowpass', p.bm.xover, fs), BmLfe: lr4('lowpass', p.bm.lfeLpf, fs), BmSubGain: Math.pow(10, p.bm.subGain / 20),
      Ch: ch.map((c, k) => k < 8 ? c : { Gain: 1, DelayMs: 0, Peq: [], Fir: null, BmHp: null, BmLp: null, Large: true }),
      Sup: artOn ? [] : [...(Array.isArray(p.bassSup) && lay !== '2.0' ? p.bassSup : []).filter(x => x && CL.includes(x.ch) && x.ch !== 3 && ch[x.ch].Gain !== 0 && ch[3].Gain !== 0)
        .map(x => supFir(o, x.ch) ? { Ch: x.ch, Gain: 1, DelayMs: 0, Hp: [biquadCoefs('highpass', +x.hp || 40, BW_DB, 0, fs)], Fir: supFir(o, x.ch) }
          : ({ Ch: x.ch, Gain: Math.pow(10, (+x.gainDb || 0) / 20) * (x.inv ? -1 : 1), DelayMs: +x.delayMs || 0, Hp: [biquadCoefs('highpass', +x.hp || 40, BW_DB, 0, fs)] })),
        // sub in più: ricevono l'uscita del sub principale (già corretta) con livello, ritardo e polarità propri
        ...subsOf(p).filter(x => ch[3].Gain !== 0).map(x => supFir(o, x.ch) ? { Ch: x.ch, Gain: 1, DelayMs: 0, Hp: [], Fir: supFir(o, x.ch) }
          : ({ Ch: x.ch, Gain: Math.pow(10, (+x.gainDb || 0) / 20) * (x.inv ? -1 : 1), DelayMs: +x.delayMs || 0, Hp: [] }))],
      SubOut: o.subOut || subsOf(p).map(x => [x.out, x.ch]), BypassSub: o.bypassSub || 0, SubOwnDelayMs: artOn ? 0 : +p.subOwn || 0,
      Night: !!p.night, LimOn: p.limiter ? p.limiter.on !== false : true, LimCeilDb: p.limiter ? +p.limiter.ceil || -1 : -1, MasterDb: o.vol || 0, Mute: !!o.mute };
  }

  /* --- bassi per canale (come Dirac ART) ---
     Ogni canale porta i suoi bassi (sotto l'incrocio) non solo al sub ma a tutte le casse scelte, ciascuna con un suo filtro:
     i filtri sono calcolati sulle misure di tutti i punti perché ogni canale arrivi uguale in tutti i posti, con meno rimbombo.
     Si lavora a frequenza ridotta (48 kHz / 32 = 1500 Hz): filtri lunghi ma poco calcolo. Il motore di Windows usa ArtProc
     (engine/Dsp.cs, uguale a questo); il resto dell'audio viene ritardato della stessa latenza perché tutto resti allineato. */
  const ART_DEC = fs => fs >= 88200 ? 64 : 32;
  function artAa(dec) {   // passa-basso a fase lineare per scendere e risalire di frequenza: piatto fino a ~300 Hz a 48 kHz
    const L = 8 * dec + 1, M = (L - 1) / 2, fc = 0.5 / dec, beta = 7, I0 = x => { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (x / 2 / k) * (x / 2 / k); s += t; } return s; };
    const h = new Float64Array(L); let sum = 0;
    for (let n = 0; n < L; n++) { const x = n - M, sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x), r = x / M; h[n] = sinc * I0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / I0(beta); sum += h[n]; }
    for (let n = 0; n < L; n++) h[n] /= sum; return h;
  }
  // stesso algoritmo del motore: ingressi [sorgente][campioni] (già passati nel passa-basso dell'incrocio) -> uscite [cassa][campioni]
  function ArtProc(dec, taps, nOut) {
    const aa = artAa(dec), La = aa.length, Q = Math.ceil(La / dec) + 1, src = Object.keys(taps).map(Number);
    const T = Math.max(1, ...src.flatMap(j => Object.values(taps[j]).map(t => t.length)));
    const xr = {}, hd = {}; for (const j of src) { xr[j] = new Float64Array(La); hd[j] = new Float64Array(T); }
    const ud = Array.from({ length: nOut }, () => new Float64Array(Q)); let w = 0, ph = dec - 1, hw = 0, uw = 0;
    this.latency = La - 1;
    this.process = (inp, n) => {
      const out = Array.from({ length: nOut }, () => new Float64Array(n));
      for (let i = 0; i < n; i++) {
        for (const j of src) xr[j][w] = inp[j] ? inp[j][i] : 0;
        if (++ph === dec) {
          ph = 0; hw = (hw + 1) % T; uw = (uw + 1) % Q;
          for (const j of src) { let d = 0; for (let m = 0; m < La; m++) d += aa[m] * xr[j][(w - m + La) % La]; hd[j][hw] = d; }
          for (let s = 0; s < nOut; s++) { let u = 0; for (const j of src) { const t = taps[j][s]; if (!t) continue; for (let q = 0; q < t.length; q++) u += t[q] * hd[j][(hw - q + T) % T]; } ud[s][uw] = u; }
        }
        for (let s = 0; s < nOut; s++) { let y = 0; for (let q = 0, m = ph; m < La; q++, m += dec) y += aa[m] * ud[s][(uw - q + Q) % Q]; out[s][i] = y * dec; }
        w = (w + 1) % La;
      }
      return out;
    };
  }

  // per CamillaDSP (non cambia frequenza al suo interno): lo stesso filtro a piena frequenza, con lo stesso ritardo del motore (La-1)
  function artFullFir(t, dec) {
    const aa = artAa(dec), La = aa.length, h = (La - 1) / 2, out = new Float32Array(h + t.length * dec + La);
    for (let q = 0; q < t.length; q++) { const v = t[q]; if (!v) continue; const b = h + q * dec; for (let m = 0; m < La; m++) out[b + m] += v * aa[m]; }
    return out;
  }

  /* --- margine automatico contro la saturazione (headroom) ---
     Somma per ogni cassa livello + EQ + FIR (+ dialoghi sul centrale) e trova il punto più alto sopra 0 dB: il volume generale
     scende di quanto serve perché un segnale a 0 dBFS non saturi mai, prima ancora del limitatore. Si calcola sul profilo completo
     (anche con "Prima" acceso), così il confronto Prima/Dopo resta alla pari. Non conta la somma dei bassi reindirizzati al sub. */
  const HR_F = []; for (let f = 20; f <= 20001; f *= Math.pow(2, 1 / 6)) HR_F.push(f);
  const firPk = new WeakMap();
  function firPeakDb(h, fs) {
    if (!h || !h.length) return null; let v = firPk.get(h); if (v) return v;
    v = HR_F.map(f => { const w = 2 * Math.PI * f / fs; let re = 0, im = 0; for (let n = 0; n < h.length; n++) { const x = h[n]; if (x) { re += x * Math.cos(w * n); im -= x * Math.sin(w * n); } } return 10 * Math.log10(re * re + im * im + 1e-30); });
    firPk.set(h, v); return v;
  }
  function headroomDb(p, o) {
    p = normPreset(p); o = o || {};
    if (p.limiter && p.limiter.auto === false) return 0;
    const fs = o.fs || 48000, CL = LAYOUTS[o.layout || '5.1'] || LAYOUTS['5.1'], anySolo = p.ch.some((c, k) => CL.includes(k) && c.solo);
    let top = 0;
    for (const k of CL) {
      // solo le casse principali: il sub spesso ha un livello alto voluto dalla curva (+10 dB) e il suo limitatore basta;
      // contarlo abbasserebbe di 10 dB tutte le altre casse
      const c = p.ch[k]; if (k === 3 || !c || c.mute || (anySolo && !c.solo)) continue;
      const g = (+c.gain || 0) + (k === 2 ? (+p.dialog || 0) : 0), eq = peqResponse(allPeq(c), HR_F, fs), fr = o.fir && o.fir[k] ? firPeakDb(o.fir[k], fs) : null;
      for (let i = 0; i < HR_F.length; i++) top = Math.max(top, g + eq[i] + (fr ? fr[i] : 0));
    }
    return Math.min(HR_MAX, Math.ceil(top * 2) / 2);
  }
  const HR_MAX = 6;   // oltre, i picchi rari li prende il limitatore: abbassare di più fa sembrare tutto spento

  const api = { ART_DEC, artAa, ArtProc, artFullFir, CH, LAYOUTS, matrices, engineConfig, subsOf, geqFilters, allPeq, defPreset, normPreset, biquadCoefs, biquadH, peqResponse, parseREW, BW_DB, MAINS, headroomDb, matchedPeak };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CinemaDSP = api;
})(typeof window !== 'undefined' ? window : globalThis);
