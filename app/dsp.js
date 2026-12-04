/* RoomCurve - motore DSP multicanale (5.1 / 7.1)
   Catena: ingresso -> matrice (passante / upmix / riduzione 7.1->5.1) -> gestione bassi
           -> per canale: livello, fase, ritardo, EQ parametrica, FIR, modalità notte, limitatore -> uscita
   Usato sia dalla finestra principale sia dalla finestra Web (YouTube). */
(function (root) {
  const CH = 8;
  const db2 = d => Math.pow(10, (d || 0) / 20);
  const BW_DB = 20 * Math.log10(Math.SQRT1_2); // Q di Butterworth espresso in dB, come vuole Web Audio per passa-alto/basso
  const MAINS = [0, 1, 2, 4, 5, 6, 7];

  function defChannel() { return { gain: 0, delay: 0, inv: false, mute: false, solo: false, peq: [], fir: null, xo: null }; } // xo: incrocio del canale (null = generale, numero in Hz, 'large' = nessun taglio)
  function defPreset(name) {
    return {
      id: Math.random().toString(36).slice(2, 9), name: name || 'Predefinito',
      ch: Array.from({ length: CH }, defChannel),
      bm: { on: false, xover: 80, subGain: -10, lfeLpf: 120 },
      limiter: { on: true, ceil: -1 },
      night: false, dialog: 0, upmix: 'off'
    };
  }
  function normPreset(p) {
    const d = defPreset(p && p.name);
    const o = { ...d, ...(p || {}) };
    o.bm = { ...d.bm, ...((p && p.bm) || {}) };
    o.limiter = { ...d.limiter, ...((p && p.limiter) || {}) };
    o.ch = Array.from({ length: CH }, (_, k) => ({ ...defChannel(), ...(((p && p.ch) || [])[k] || {}) }));
    o.ch.forEach(c => { c.peq = Array.isArray(c.peq) ? c.peq.map(f => ({ on: f.on !== false, type: f.type || 'peaking', f: +f.f || 1000, g: +f.g || 0, q: +f.q || 1 })) : []; });
    return o;
  }

  function create(ctx, opts) {
    opts = opts || {};
    const input = ctx.createGain();
    const output = ctx.createChannelMerger(CH);
    const inSplit = ctx.createChannelSplitter(CH);
    input.connect(inSplit);
    const inAn = [];
    for (let i = 0; i < CH; i++) { const a = ctx.createAnalyser(); a.fftSize = 512; inSplit.connect(a, i); inAn.push(a); }
    let nodes = [], live = null, structKey = '', cfg = null, firBuf = [], upActive = false, bypass = false, layout = '5.1';

    const mk = (type, set) => { const n = ctx['create' + type](); if (set) set(n); nodes.push(n); return n; };
    const biq = (type, f, q, g) => mk('BiquadFilter', n => { n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; if (g != null) n.gain.value = g; });
    const lr4 = (type, f, src) => { const a = biq(type, f, BW_DB), b = biq(type, f, BW_DB); src.connect(a); a.connect(b); return b; };

    function teardown() { try { inSplit.disconnect(); } catch (e) {} inAn.forEach((a, i) => inSplit.connect(a, i)); nodes.forEach(n => { try { n.disconnect(); } catch (e) {} }); nodes = []; live = null; }

    function key(p) {
      return JSON.stringify([bypass, layout, upActive, p.upmix, p.bm.on, p.limiter.on, p.night,
        p.ch.map((c, k) => [c.peq.length, c.peq.map(f => f.type), !!firBuf[k]])]);
    }

    function build() {
      teardown();
      const p = cfg; const n7 = layout === '7.1';
      const outs = n7 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 5];
      // 1) matrice
      const mat = [];
      for (let k = 0; k < CH; k++) mat.push(mk('Gain', g => { g.gain.value = 1; }));
      const link = (i, k, v) => { const g = mk('Gain', n => { n.gain.value = v; }); inSplit.connect(g, i); g.connect(mat[k]); };
      if (upActive && !bypass) {
        link(0, 0, 1); link(1, 1, 1); link(0, 2, 0.35); link(1, 2, 0.35);
        link(0, 4, 0.5); link(1, 4, -0.5); link(1, 5, 0.5); link(0, 5, -0.5);
        if (n7) { link(0, 6, 0.35); link(1, 6, -0.35); link(1, 7, 0.35); link(0, 7, -0.35); }
      } else {
        for (let k = 0; k < CH; k++) if (outs.includes(k)) link(k, k, 1);
        if (!n7) { link(6, 4, Math.SQRT1_2); link(7, 5, Math.SQRT1_2); }
      }
      // ritardo e filtro dei surround creati dall'upmix (effetto ambiente)
      const post = mat.map((m, k) => {
        if (upActive && !bypass && k >= 4) {
          const d = mk('Delay', n => { n.delayTime.value = 0.012; });
          const lp = biq('lowpass', 7000, BW_DB);
          m.connect(d); d.connect(lp); return lp;
        }
        return m;
      });
      // 2) gestione bassi
      const pre = [];
      if (p.bm.on && !bypass) {
        const sub = mk('Gain', g => { g.gain.value = db2(p.bm.subGain); });
        for (const k of outs) {
          if (k === 3) continue;
          pre[k] = lr4('highpass', p.bm.xover, post[k]);
          lr4('lowpass', p.bm.xover, post[k]).connect(sub);
        }
        const lfe = lr4('lowpass', p.bm.lfeLpf, post[3]);
        const sum = mk('Gain'); lfe.connect(sum); sub.connect(sum); pre[3] = sum;
      } else outs.forEach(k => { pre[k] = post[k]; });
      // 3) catena per canale
      const anySolo = p.ch.some((c, k) => outs.includes(k) && c.solo);
      live = { trim: [], delay: [], peq: [], comp: [], lim: [], sub: null };
      for (const k of outs) {
        const c = p.ch[k];
        let n = pre[k];
        const t = mk('Gain'); n.connect(t); n = t; live.trim[k] = t;
        const d = mk('Delay', x => { x.delayTime.value = 0; }); n.connect(d); n = d; live.delay[k] = d;
        live.peq[k] = [];
        if (!bypass) {
          for (const f of c.peq) { const b = biq(f.type, f.f, f.q, f.g); n.connect(b); n = b; live.peq[k].push(b); }
          if (firBuf[k]) { const cv = mk('Convolver', x => { x.normalize = false; x.buffer = firBuf[k]; }); n.connect(cv); n = cv; }
          if (p.night) { const cp = mk('DynamicsCompressor', x => { x.threshold.value = -32; x.knee.value = 12; x.ratio.value = 4; x.attack.value = 0.01; x.release.value = 0.35; }); n.connect(cp); n = cp; live.comp[k] = cp; }
        }
        if (p.limiter.on) { const l = mk('DynamicsCompressor', x => { x.threshold.value = p.limiter.ceil; x.knee.value = 0; x.ratio.value = 20; x.attack.value = 0.001; x.release.value = 0.1; }); n.connect(l); n = l; live.lim[k] = l; }
        n.connect(output, 0, k);
      }
      live.anySolo = anySolo;
      structKey = key(p);
      params();
    }

    function params() {
      if (!live) return;
      const p = cfg, t = ctx.currentTime;
      const anySolo = p.ch.some(c => c.solo);
      for (let k = 0; k < CH; k++) {
        const c = p.ch[k];
        if (live.trim[k]) {
          let g = bypass ? 1 : db2(c.gain + (k === 2 ? (p.dialog || 0) : 0)) * (c.inv ? -1 : 1);
          if (c.mute || (anySolo && !c.solo)) g = 0;
          live.trim[k].gain.setTargetAtTime(g, t, 0.01);
        }
        if (live.delay[k]) live.delay[k].delayTime.setTargetAtTime(bypass ? 0 : Math.min(0.19, Math.max(0, (c.delay || 0) / 1000)), t, 0.01);
        (live.peq[k] || []).forEach((b, i) => { const f = c.peq[i]; if (!f) return; b.frequency.value = f.f; b.Q.value = f.q; b.gain.value = f.on ? f.g : 0; if (!f.on && (f.type === 'highpass' || f.type === 'lowpass')) { b.frequency.value = f.type === 'highpass' ? 5 : 22000; } });
      }
    }

    function set(p, o) {
      cfg = normPreset(p);
      if (o && o.layout) layout = o.layout;
      if (o && 'bypass' in o) bypass = !!o.bypass;
      if (o && o.fir) firBuf = o.fir.map(a => {
        if (!a || !a.length) return null;
        const b = ctx.createBuffer(1, a.length, ctx.sampleRate); b.getChannelData(0).set(a); return b;
      });
      if (o && o.fir) structKey = '';
      if (cfg.upmix === 'on') upActive = true; else if (cfg.upmix === 'off') upActive = false;
      if (key(cfg) !== structKey || !live) build(); else params();
    }
    function setUpmixActive(v) { if (!cfg || cfg.upmix !== 'auto' || v === upActive) return; upActive = v; build(); }
    function setBypass(v) { bypass = !!v; if (cfg) build(); }
    // rileva se il contenuto è solo stereo guardando l'ingresso
    const buf = new Float32Array(512);
    function inputLevels() { return inAn.map(a => { a.getFloatTimeDomainData(buf); let m = 0; for (let i = 0; i < buf.length; i += 2) { const v = Math.abs(buf[i]); if (v > m) m = v; } return m; }); }
    set(opts.preset || defPreset(), { layout: opts.layout || '5.1' });
    return { input, output, set, setUpmixActive, setBypass, inputLevels, get upmixActive() { return upActive; }, get bypass() { return bypass; } };
  }

  /* --- risposta in frequenza dei filtri, identica a Web Audio (per grafici e calcoli) --- */
  function biquadCoefs(type, f, q, g, fs) {
    const w0 = 2 * Math.PI * f / fs, cw = Math.cos(w0), sw = Math.sin(w0), A = Math.pow(10, g / 40);
    let b0, b1, b2, a0, a1, a2, al;
    switch (type) {
      case 'lowpass': al = sw / (2 * Math.pow(10, q / 20)); b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'highpass': al = sw / (2 * Math.pow(10, q / 20)); b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'peaking': al = sw / (2 * q); b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; break;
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

  const api = { CH, create, defPreset, normPreset, biquadCoefs, biquadH, peqResponse, parseREW, BW_DB, MAINS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CinemaDSP = api;
})(typeof window !== 'undefined' ? window : globalThis);
