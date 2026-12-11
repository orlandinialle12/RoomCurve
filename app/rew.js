// RoomCurve - collegamento con REW (Room EQ Wizard) ed esportazione dei filtri per altri programmi.
// REW: misure da e verso REW tramite file WAV o tramite l'API locale di REW (localhost:4735, non serve la versione Pro).
// Esportazione: FIR in WAV, Equalizer APO, CamillaDSP, PEQ in formato REW, biquad per miniDSP/SigmaStudio, livelli e ritardi.
(function () {
  'use strict';
  const A = () => window.__app;
  const X = () => window.cabina || {};
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DSP = window.CinemaDSP, CAL = window.CinemaCal;
  const LBL = ['L', 'R', 'C', 'LFE', 'Ls', 'Rs', 'Lr', 'Rr'];
  const NAMES = ['Sinistro', 'Destro', 'Centrale', 'Subwoofer', 'Surround sinistro', 'Surround destro', 'Posteriore sinistro', 'Posteriore destro'];
  const NAMES_EN = ['Left', 'Right', 'Centre', 'Subwoofer', 'Surround left', 'Surround right', 'Rear left', 'Rear right'];
  const APO = ['L', 'R', 'C', 'SUB', 'SL', 'SR', 'RL', 'RR'];

  /* ---------- base64 <-> byte ---------- */
  function abToB64(ab) { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  function b64ToAb(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }

  /* ---------- WAV ---------- */
  // canali float a 32 bit (formato 3), tutti della stessa lunghezza
  function wavEncode(chs, fs) {
    const nc = chs.length, n = chs[0].length, data = n * nc * 4, ab = new ArrayBuffer(44 + data), v = new DataView(ab);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + data, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 3, true);
    v.setUint16(22, nc, true); v.setUint32(24, fs, true); v.setUint32(28, fs * nc * 4, true); v.setUint16(32, nc * 4, true); v.setUint16(34, 32, true);
    w(36, 'data'); v.setUint32(40, data, true);
    let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { v.setFloat32(o, chs[c][i] || 0, true); o += 4; }
    return ab;
  }
  function wavDecode(ab) {
    const v = new DataView(ab), tag = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    if (ab.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('non è un file WAV');
    let o = 12, fmt = null, dOff = 0, dLen = 0;
    while (o + 8 <= ab.byteLength) {
      const id = tag(o), len = v.getUint32(o + 4, true);
      if (id === 'fmt ') { let f = v.getUint16(o + 8, true); if (f === 0xFFFE) f = v.getUint16(o + 32, true); fmt = { f, nc: v.getUint16(o + 10, true), fs: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) }; }
      if (id === 'data') { dOff = o + 8; dLen = Math.min(len, ab.byteLength - dOff); }
      o += 8 + len + (len & 1);
    }
    if (!fmt || !dOff) throw new Error('WAV senza dati');
    const bps = fmt.bits / 8, n = Math.floor(dLen / (bps * fmt.nc)), chs = Array.from({ length: fmt.nc }, () => new Float32Array(n));
    for (let i = 0; i < n; i++) for (let c = 0; c < fmt.nc; c++) {
      const p = dOff + (i * fmt.nc + c) * bps; let x;
      if (fmt.f === 3) x = bps === 8 ? v.getFloat64(p, true) : v.getFloat32(p, true);
      else if (bps === 2) x = v.getInt16(p, true) / 32768;
      else if (bps === 3) { let t = v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getInt8(p + 2) << 16); x = t / 8388608; }
      else if (bps === 4) x = v.getInt32(p, true) / 2147483648;
      else x = (v.getUint8(p) - 128) / 128;
      chs[c][i] = x;
    }
    return { fs: fmt.fs, chs };
  }

  /* ---------- filtri ---------- */
  function biquadRun(c, x) { const [b0, b1, b2, , a1, a2] = c; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function peqImpulse(peq, fs, n) { let h = new Float32Array(n); h[0] = 1; for (const f of (peq || []).filter(f => f.on !== false)) h = biquadRun(DSP.biquadCoefs(f.type, f.f, f.q, f.g || 0, fs), h); return h; }
  // FIR completo di un canale: filtro + livello + ritardo + polarità (pronto per la convoluzione)
  function fullFir(r, fs, mode) {
    const base = mode === 'peq' || !r.fir ? peqImpulse(r.peq, fs, 16384) : Float32Array.from(r.fir);
    const d = Math.round((r.delay || 0) / 1000 * fs), g = Math.pow(10, (r.trim || 0) / 20) * (r.inv ? -1 : 1), h = new Float32Array(d + base.length);
    for (let i = 0; i < base.length; i++) h[d + i] = base[i] * g;
    return h;
  }
  const fx = (v, n) => (Math.round(v * Math.pow(10, n)) / Math.pow(10, n)).toFixed(n);
  const REWTYPE = { peaking: 'PK', lowshelf: 'LS', highshelf: 'HS', lowpass: 'LP', highpass: 'HP', notch: 'NO' };
  function rewLine(f, i) {
    const t = REWTYPE[f.type] || 'PK', pad = s => (s + '        ').slice(0, 8);
    if (t === 'PK') return `Filter ${String(i + 1).padStart(2)}: ON  ${pad(t)} Fc ${fx(f.f, 1).padStart(7)} Hz  Gain ${fx(f.g, 1).padStart(5)} dB  Q ${fx(f.q, 3).padStart(6)}`;
    if (t === 'LS' || t === 'HS') return `Filter ${String(i + 1).padStart(2)}: ON  ${pad(t)} Fc ${fx(f.f, 1).padStart(7)} Hz  Gain ${fx(f.g, 1).padStart(5)} dB`;
    return `Filter ${String(i + 1).padStart(2)}: ON  ${pad(t)} Fc ${fx(f.f, 1).padStart(7)} Hz`;
  }
  function miniDsp(peq, fs) {
    const on = (peq || []).filter(f => f.on !== false); if (!on.length) return '# nessun filtro / no filters\n';
    return on.map((f, i) => { const c = DSP.biquadCoefs(f.type, f.f, f.q, f.g || 0, fs); return `biquad${i + 1},\nb0=${c[0].toPrecision(15)},\nb1=${c[1].toPrecision(15)},\nb2=${c[2].toPrecision(15)},\na1=${(-c[4]).toPrecision(15)},\na2=${(-c[5]).toPrecision(15)}${i < on.length - 1 ? ',' : ''}`; }).join('\n') + '\n';
  }
  // ADAU170x SigmaDSP parameters use signed 5.23 values in 32-bit words. SigmaStudio
  // biquad feedback coefficients have the opposite sign from DSP.biquadCoefs().
  function sigmaHex(v) {
    if (!Number.isFinite(v) || v < -16 || v >= 16) throw new RangeError('coefficiente fuori dal formato SigmaDSP 5.23');
    const q = Math.round(v * 0x800000);
    if (q < -0x8000000 || q > 0x7FFFFFF) throw new RangeError('coefficiente fuori dal formato SigmaDSP 5.23');
    return '0x' + (q >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }
  function sigmaBiquad(c) {
    return [c[0], c[1], c[2], -c[4], -c[5]].map(sigmaHex);
  }
  function sigmaHeadroom(peq, fs, level) {
    const top = Math.min(20000, fs / 2 - 1), freqs = Array.from({ length: 1025 }, (_, i) => 10 * Math.pow(top / 10, i / 1024));
    for (const f of (peq || []).filter(f => f.on !== false)) if (f.f >= 10 && f.f <= top) freqs.push(f.f);
    const peak = Math.max(0, ...DSP.peqResponse(peq, freqs, fs));
    return Math.max(0, peak + (Number(level) || 0)) + 3;
  }
  function sigmaStudioText(peq, fs, k, channel, info) {
    const on = (peq || []).filter(f => f.on !== false), lines = [
      `# IMPORTANT: Coefficients are valid ONLY at ${fs} Hz. Recalculate for any other DSP sample rate.`,
      '# RoomCurve - SigmaStudio / ADAU biquad parameters',
      `# Channel: ${LBL[k]} (${NAMES_EN[k]} / ${NAMES[k]})`,
      `# Sample rate: ${fs} Hz`,
      `# Number of sections: ${on.length}`,
      `# Channel delay: ${fx(channel.delay || 0, 2)} ms / ${Math.round((channel.delay || 0) * fs / 1000)} samples (nearest sample)`,
      `# Channel level: ${fx(channel.trim || 0, 1)} dB`,
      `# Crossover: ${(() => { const x = info.xoverOf ? info.xoverOf(k) : info.xover; return typeof x === 'number' ? fx(x, 1) + ' Hz' : 'none'; })()}`,
      `# Suggested input attenuation: at least ${fx(sigmaHeadroom(on, fs, channel.trim), 1)} dB (estimated PEQ boost + 3 dB safety margin).`,
      '# Estimate covers this channel PEQ and level only; source peaks and other processing may need more headroom.',
      '# Target: ADAU170x SigmaDSP, signed 5.23 Q23 in 32-bit two\'s-complement hexadecimal',
      '# ADAU recurrence: y=b0*x+b1*x1+b2*x2+a1*y1+a2*y2; a1/a2 = negative normalized denominator terms.',
      '# Use Filters > Second Order > Single Precision > 1/2/N Ch > General (2nd order).',
      '# Not compatible with SigmaDSP families or projects using another fixed-point format.',
      '# Manual parameter sheet; not a native SigmaStudio project/XML import.',
      ...(info.mode !== 'peq' ? ['# FIR/mixed calibration: this file contains a PEQ approximation only; original FIR filters are not included.'] : []),
      ''
    ];
    on.forEach((f, i) => {
      const c = DSP.biquadCoefs(f.type, f.f, f.q, f.g || 0, fs);
      lines.push(`[Section ${i + 1}]`);
      const fields = [['b0', c[0]], ['b1', c[1]], ['b2', c[2]], ['a1', -c[4]], ['a2', -c[5]]];
      for (const [name, value] of fields) {
        try { lines.push(`${name}=${sigmaHex(value)}`); }
        catch (err) { throw new RangeError(`SigmaStudio ${LBL[k]} sezione ${i + 1} ${name}: ${err.message}`); }
      }
      lines.push('');
    });
    return lines.join('\n');
  }
  function sigmaStudioFiles(R, info, ks, dir) {
    const peqOf = k => info.mode === 'peq' ? R.ch[k].peq : info.peqAlt(k), root = dir ? dir + '/' : '';
    const files = ks.map(k => ({ name: `${root}${LBL[k]}.txt`, text: sigmaStudioText(peqOf(k), R.fs, k, R.ch[k], info) }));
    files.push({ name: `${root}LEGGIMI.txt`, text: sigmaReadme(info.mode) });
    return files;
  }
  function sigmaReadme(mode) {
    const firNote = mode === 'peq' ? '' : '\nModo FIR/misto: viene esportata solo un’approssimazione PEQ; i filtri FIR originali non sono inclusi.\nFIR/mixed mode: only a PEQ approximation is exported; the original FIR filters are not included.\n';
    return `RoomCurve - SIGMASTUDIO / ADAU170x\n\nITALIANO\nUn file per canale, con le sezioni biquad in cascata e i coefficienti 5.23 esadecimali alla frequenza di campionamento della calibrazione. Inserisci i cinque valori in un blocco SigmaStudio Filters > Second Order > Single Precision > General (2nd order) per ogni sezione, nell'ordine indicato nel file. I coefficienti a1 e a2 sono negati rispetto ai coefficienti del denominatore normalizzato RoomCurve: così rispettano la ricorrenza ADAU con segno positivo sui campioni d’uscita precedenti.\nI coefficienti valgono SOLO al sample rate indicato in ogni scheda: se il DSP usa un’altra frequenza, i filtri devono essere ricalcolati.\nFormato supportato: ADAU170x SigmaDSP 5.23. Non usare questi valori con famiglie o progetti SigmaDSP configurati per altri formati fixed-point.\nRitardo e livello sono riportati come riferimento da impostare a mano. Il crossover è indicato se configurato. La stima di headroom considera la risposta PEQ e il livello del canale, più 3 dB di margine; picchi del programma e altre elaborazioni possono richiederne di più.\nQuesta è una scheda di parametri da copiare nei blocchi: non è un progetto SigmaStudio né un file XML importabile, perché il formato nativo dipende dal progetto e dalla versione.\nSono esportati solo i filtri PEQ; livelli, ritardi, polarità, FIR e gestione dei bassi non sono inclusi nei coefficienti.\n${firNote}\nENGLISH\nOne file per channel, with cascaded biquad sections and 5.23 hexadecimal coefficients at the calibration sample rate. Enter the five values into one SigmaStudio Filters > Second Order > Single Precision > General (2nd order) block per section, in the order shown in the file. a1 and a2 are negated relative to RoomCurve's normalized denominator coefficients, matching the ADAU recurrence with positive feedback terms.\nCoefficients are valid ONLY at the sample rate shown in each sheet; recalculate the filters if the DSP uses another sample rate.\nSupported format: ADAU170x SigmaDSP 5.23. Do not use these values with SigmaDSP families or projects configured for other fixed-point formats.\nDelay and level are shown as values to set manually. A crossover is shown when configured. The headroom estimate uses the PEQ response and channel level plus 3 dB safety margin; program peaks and other processing may need more.\nThis is a parameter sheet for manual entry, not a SigmaStudio project or importable XML file; native formats depend on the target project and version.\nOnly PEQ filters are exported; levels, delays, polarity, FIR, and bass management are not encoded in the coefficients.\n${firNote}`;
  }

  /* ---------- esportazione dei filtri ---------- */
  // R: risultato del calcolo della calibrazione (calui compute()), info: {mode, target, peqAlt(k), xover}
  async function exportFilters(R, info) {
    const fs = R.fs, ks = Object.keys(R.ch).map(Number).sort((a, b) => a - b), files = [], date = new Date().toLocaleString();
    const peqOf = k => info.mode === 'peq' ? R.ch[k].peq : info.peqAlt(k);
    const firs = {};
    for (const k of ks) { firs[k] = fullFir(R.ch[k], fs, info.mode); files.push({ name: `FIR/${LBL[k]}.wav`, b64: abToB64(wavEncode([firs[k]], fs)) }); }
    const n = Math.max(...ks.map(k => firs[k].length)), order = [0, 1, 2, 3, 4, 5, 6, 7].filter(k => ks.includes(k));
    files.push({ name: 'FIR/RoomCurve-multicanale-multichannel.wav', b64: abToB64(wavEncode(order.map(k => { const a = new Float32Array(n); a.set(firs[k]); return a; }), fs)) });
    // Equalizer APO
    let apo = `# RoomCurve - Equalizer APO (${date})\n# Convoluzione con i FIR completi (livello, ritardo e polarità già dentro) / full FIR convolution (level, delay, polarity included)\n# Frequenza di campionamento dei FIR / FIR sample rate: ${fs} Hz\n`;
    for (const k of ks) apo += `\nChannel: ${APO[k]}\nConvolution: FIR\\${LBL[k]}.wav\n`;
    files.push({ name: 'EqualizerAPO-FIR.txt', text: apo });
    let apoP = `# RoomCurve - Equalizer APO, solo PEQ / PEQ only (${date})\n`;
    for (const k of ks) { const r = R.ch[k]; apoP += `\nChannel: ${APO[k]}\nPreamp: ${fx(r.trim || 0, 1)} dB\nDelay: ${fx(r.delay || 0, 2)} ms\n` + (r.inv ? `Copy: ${APO[k]}=-1*${APO[k]}\n` : '') + peqOf(k).filter(f => f.on !== false).map((f, i) => rewLine(f, i)).join('\n') + '\n'; }
    files.push({ name: 'EqualizerAPO-PEQ.txt', text: apoP });
    // PEQ in formato REW e biquad miniDSP
    for (const k of ks) {
      const p = peqOf(k).filter(f => f.on !== false);
      files.push({ name: `PEQ/${LBL[k]}.txt`, text: `Filter Settings file\n\nRoom EQ V5.40\nDated: ${date}\n\nNotes: RoomCurve - ${NAMES_EN[k]} / ${NAMES[k]} - level ${fx(R.ch[k].trim || 0, 1)} dB, delay ${fx(R.ch[k].delay || 0, 2)} ms${R.ch[k].inv ? ', inverted polarity' : ''}\n\nEqualiser: Generic\n${p.map((f, i) => rewLine(f, i)).join('\n')}\n` });
      files.push({ name: `miniDSP/48kHz/${LBL[k]}.txt`, text: miniDsp(p, 48000) });
      files.push({ name: `miniDSP/96kHz/${LBL[k]}.txt`, text: miniDsp(p, 96000) });
    }
    files.push(...sigmaStudioFiles(R, info, ks, 'SigmaStudio'));
    // CamillaDSP
    let cdsp = `# RoomCurve - CamillaDSP (v4), ${date}\n# Completa la sezione devices con le tue schede / fill in devices for your sound cards.\n# I numeri dei canali seguono l'ordine dell'uscita / channel numbers follow the output order: ${order.map((k, i) => i + '=' + LBL[k]).join(', ')}\ndevices:\n  samplerate: ${fs}\n  chunksize: 4096\n  capture: {type: Stdin, channels: ${order.length}, format: F32_LE}\n  playback: {type: Stdout, channels: ${order.length}, format: F32_LE}\nfilters:\n`;
    for (const k of order) cdsp += `  rc_${LBL[k]}:\n    type: Conv\n    parameters:\n      type: Wav\n      filename: FIR/${LBL[k]}.wav\n`;
    cdsp += 'pipeline:\n' + order.map((k, i) => `  - type: Filter\n    channels: [${i}]\n    names: [rc_${LBL[k]}]\n`).join('');
    files.push({ name: 'CamillaDSP.yml', text: cdsp });
    // livelli e ritardi
    const xo = info.xover ? `${info.xover} Hz` : '-';
    let tab = `RoomCurve - livelli, ritardi, polarità / levels, delays, polarity (${date})\nModo / mode: ${info.mode} · Curva / target: ${info.target} · Incrocio sub / sub crossover: ${xo}\n\nCanale      Livello dB  Ritardo ms  Polarità  Diff. dist. cm\n`;
    for (const k of ks) { const r = R.ch[k]; tab += `${(LBL[k] + '          ').slice(0, 12)}${fx(r.trim || 0, 1).padStart(10)}  ${fx(r.delay || 0, 2).padStart(10)}  ${(r.inv ? 'invertita' : 'normale').padEnd(8)}  ${r.dist != null ? String(r.dist).padStart(9) : '        -'}\n`; }
    files.push({ name: 'Livelli e ritardi - Levels and delays.txt', text: tab });
    files.push({ name: 'LEGGIMI - README.txt', text: readme(fs, info) });
    const res = await X().saveBundle({ folder: 'RoomCurve filtri ' + new Date().toISOString().slice(0, 10), files: files.map(f => f.text != null ? { name: f.name, text: f.text.replace(/\r?\n/g, '\r\n') } : f) });
    return res;
  }
  function readme(fs, info) {
    return `RoomCurve - FILTRI PER ALTRI PROGRAMMI / FILTERS FOR OTHER PROGRAMS
====================================================================

ITALIANO
FIR\\*.wav            Un FIR per canale, già con livello, ritardo e polarità (${fs} Hz, float 32 bit).
                      Per JRiver, Roon, HQPlayer, Equalizer APO, CamillaDSP e altri programmi di convoluzione.
FIR\\RoomCurve-multicanale-multichannel.wav  Gli stessi FIR in un solo file multicanale.
EqualizerAPO-FIR.txt  Copia questa cartella nella cartella config di Equalizer APO e aggiungi a config.txt:
                      Include: <nome cartella>\\EqualizerAPO-FIR.txt
EqualizerAPO-PEQ.txt  Solo filtri parametrici, livelli e ritardi (per chi non vuole la convoluzione).
PEQ\\*.txt             Filtri parametrici nel formato di REW (in REW: EQ > Import filter settings).
miniDSP\\48kHz, 96kHz  Coefficienti biquad per miniDSP (Advanced biquad programming), scegli la frequenza del tuo modello.
SigmaStudio\\*.txt     Coefficienti biquad 5.23 per ADAU, un file per canale, alla frequenza di calibrazione. Inseriscili nei blocchi General (2nd order); non è un file progetto/XML.
CamillaDSP.yml        Configurazione di esempio (convoluzione); completa la sezione devices.
Livelli e ritardi     Tabella da copiare a mano su processori o amplificatori.
Nota: ${info.mode === 'peq' ? 'la calibrazione è in modo PEQ: i FIR sono la risposta degli stessi filtri.' : 'la calibrazione è in modo FIR: i file PEQ sono una versione approssimata con filtri parametrici.'}
La gestione dei bassi (incrocio verso il sub) NON è dentro i FIR: impostala nel tuo processore o programma.
I FIR sono a ${fs} Hz: se il tuo programma lavora a un'altra frequenza, lascia che li ricampioni o rifai la calibrazione a quella frequenza.

ENGLISH
FIR\\*.wav            One FIR per channel, level, delay and polarity included (${fs} Hz, 32-bit float).
                      For JRiver, Roon, HQPlayer, Equalizer APO, CamillaDSP and other convolution programs.
FIR\\RoomCurve-multicanale-multichannel.wav  The same FIRs in one multichannel file.
EqualizerAPO-FIR.txt  Copy this folder into Equalizer APO's config folder and add to config.txt:
                      Include: <folder name>\\EqualizerAPO-FIR.txt
EqualizerAPO-PEQ.txt  Parametric filters, levels and delays only (no convolution).
PEQ\\*.txt             Parametric filters in REW format (in REW: EQ > Import filter settings).
miniDSP\\48kHz, 96kHz  Biquad coefficients for miniDSP (Advanced biquad programming): pick your model's sample rate.
SigmaStudio\\*.txt     ADAU 5.23 biquad coefficients, one file per channel, at the calibration sample rate. Enter them in General (2nd order) blocks; this is not a project/XML file.
CamillaDSP.yml        Example configuration (convolution); fill in the devices section.
Levels and delays     Table to copy by hand into processors or AVRs.
Note: ${info.mode === 'peq' ? 'the calibration is in PEQ mode: the FIRs are the response of the same filters.' : 'the calibration is in FIR mode: the PEQ files are an approximate parametric version.'}
Bass management (crossover to the sub) is NOT inside the FIRs: set it in your processor or program.
The FIRs are at ${fs} Hz: if your program runs at another rate, let it resample them or calibrate again at that rate.
`;
  }
  async function exportSigmaStudio(R, info) {
    const ks = Object.keys(R.ch).map(Number).sort((a, b) => a - b);
    const files = sigmaStudioFiles(R, info, ks, '');
    const res = await X().saveBundle({ folder: 'RoomCurve SigmaStudio ' + new Date().toISOString().slice(0, 10), files: files.map(f => ({ name: f.name, text: f.text.replace(/\r?\n/g, '\r\n') })) });
    return res;
  }

  /* ---------- REW: invio delle misure ---------- */
  // M: misure di RoomCurve. Ogni punto e canale diventa un WAV (risposta all'impulso) importato in REW.
  async function sendToRew(M) {
    // provato con REW 5.40: /import/impulse-response-data vuole float a 32 bit big-endian in base64
    const beB64 = h => { const ab = new ArrayBuffer(h.length * 4), v = new DataView(ab); for (let i = 0; i < h.length; i++) v.setFloat32(i * 4, h[i], false); return abToB64(ab); };
    const list = [];
    // i canali di ogni punto tengono i tempi di arrivo relativi (si vedono le differenze di distanza in REW)
    (M.positions || []).forEach((p, i) => { if (!p) return; const arrs = Object.values(p.ch).filter(e => e && e.ir).map(e => e.arr || 0), a0 = Math.min(...arrs);
      for (const k in p.ch) { const e = p.ch[k]; if (!e || !e.ir) continue; const ir = CAL.irDec(e.ir), on = CAL.onset(ir, M.fs).onset, want = Math.round((0.02 + (e.arr || 0) - a0) * M.fs), sh = want - on;
        const h = new Float32Array(Math.max(0, sh) + ir.length); if (sh >= 0) h.set(ir, sh); else h.set(ir.subarray(-sh));
        list.push({ identifier: `RoomCurve P${i + 1} ${LBL[k]}`, h }); } });
    if (!list.length) return { ok: false, msg: 'Nessuna misura da inviare' };
    let n = 0;
    for (const it of list) {
      const r = await X().rewReq('POST', '/import/impulse-response-data', { identifier: it.identifier, startTime: 0, sampleRate: M.fs, applyCal: true, data: beB64(it.h) });
      if (!r || !r.ok) return { ok: false, n, msg: (r && r.msg) || 'REW non risponde' };
      n++;
    }
    return { ok: true, n };
  }

  /* ---------- REW: misure da REW ---------- */
  function guessCh(name) {
    const s = ' ' + name.toLowerCase().replace(/[_\-.()]/g, ' ') + ' ';
    const tests = [[3, /\b(sub|lfe|subwoofer)\b/], [6, /\b(lr|sbl|rear left|back left|posteriore sinistro|rl|bl)\b/], [7, /\b(rr|sbr|rear right|back right|posteriore destro|br)\b/], [4, /\b(ls|sl|surround left|surround sinistro|left surround)\b/], [5, /\b(rs|sr|surround right|surround destro|right surround)\b/], [2, /\b(c|center|centre|centrale|centro)\b/], [0, /\b(l|left|fl|sinistro|sx)\b/], [1, /\b(r|right|fr|destro|dx)\b/]];
    for (const [k, re] of tests) if (re.test(s)) return k;
    return 0;
  }
  function guessPt(name) { const m = name.match(/(?:p|pos|punto|point|mlp|#)\s*(\d+)/i) || name.match(/(\d+)(?!.*\d)/); return m ? Math.max(0, +m[1] - 1) : 0; }
  function decodeRewIr(o) {
    const fs = Math.round(o.sampleRate || (o.sampleInterval ? 1 / o.sampleInterval : 48000)), ab = b64ToAb(o.data || '');
    const n = Math.floor(ab.byteLength / 4), v = new DataView(ab), pick = le => { const a = new Float32Array(n); let ok = true, mx = 0; for (let i = 0; i < n; i++) { const x = v.getFloat32(i * 4, le); if (!isFinite(x)) { ok = false; break; } a[i] = x; mx = Math.max(mx, Math.abs(x)); } return ok && mx > 0 && mx < 1e6 ? a : null; };
    const a = pick(false) || pick(true); if (!a) throw new Error('dati non leggibili');
    return { fs, ir: a, t0: +o.startTime || 0 };
  }
  async function listRew() {
    const r = await X().rewReq('GET', '/measurements');
    if (!r || !r.ok) throw new Error(r && r.msg || 'REW non risponde');
    const j = r.json; let list = [];
    if (Array.isArray(j)) list = j.map((m, i) => ({ id: m.id ?? m.index ?? (i + 1), title: m.title || m.name || ('#' + (i + 1)) }));
    else if (j && typeof j === 'object') list = Object.entries(j).map(([id, m]) => ({ id, title: (m && (m.title || m.name)) || ('#' + id) }));
    return list;
  }
  async function fetchRewIr(id) { const r = await X().rewReq('GET', `/measurements/${encodeURIComponent(id)}/impulse-response?normalised=false`); if (!r || !r.ok) throw new Error(r && r.msg || 'errore'); return decodeRewIr(r.json); }

  // finestra di importazione: elementi {name, fs, ir, t0}
  function importDialog(items, opts) {
    const old = document.getElementById('rewDlg'); if (old) old.remove();
    const nPts = opts.points, nm = opts.pointName;
    const chs = opts.chans;
    const d = document.createElement('div'); d.id = 'rewDlg'; d.className = 'rewdlg';
    d.innerHTML = `<div class="rewbox"><h3>Importa misure da REW</h3>
      <p class="note">Scegli per ogni misura il canale e il punto. Le misure importate sostituiscono quelle di RoomCurve (sono su un'altra scala di livello).</p>
      <div class="rewlist">${items.map((it, i) => `<div class="rewrow"><span title="${esc(it.name)}">${esc(it.name)}</span>
        <select data-rc="${i}">${chs.map(k => `<option value="${k}"${guessCh(it.name) === k ? ' selected' : ''}>${LBL[k]} · ${esc(NAMES[k])}</option>`).join('')}<option value="-1">Non importare</option></select>
        <select data-rp="${i}">${Array.from({ length: nPts }, (_, p) => `<option value="${p}"${Math.min(nPts - 1, guessPt(it.name)) === p ? ' selected' : ''}>Punto ${p + 1} · ${esc(nm(p))}</option>`).join('')}</select></div>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="rewTime"> Le misure di REW hanno un riferimento di tempo (loopback o acustico): usa i loro tempi per calcolare i ritardi</label>
      <label class="chk"><input type="checkbox" id="rewCal"> Applica il file di calibrazione del microfono 1 (lascialo spento se in REW era già applicato)</label>
      <div class="row"><button class="act" id="rewGo">Importa</button><button id="rewNo">Annulla</button></div></div>`;
    document.body.appendChild(d);
    return new Promise(res => {
      d.querySelector('#rewNo').onclick = () => { d.remove(); res(null); };
      d.querySelector('#rewGo').onclick = () => {
        const out = items.map((it, i) => ({ ...it, ch: +d.querySelector(`[data-rc="${i}"]`).value, pt: +d.querySelector(`[data-rp="${i}"]`).value })).filter(x => x.ch >= 0);
        const o = { timing: d.querySelector('#rewTime').checked, cal: d.querySelector('#rewCal').checked }; d.remove(); res({ items: out, opts: o });
      };
    });
  }
  async function fromWavFiles() {
    const fl = await X().openWavs(); if (!fl || !fl.length) return [];
    const items = [];
    for (const f of fl) {
      try { const w = wavDecode(b64ToAb(f.b64)); w.chs.forEach((ch, c) => items.push({ name: f.name.replace(/\.wav$/i, '') + (w.chs.length > 1 ? ` (canale ${c + 1})` : ''), fs: w.fs, ir: ch, t0: 0 })); }
      catch (e) { A().toast(f.name + ': ' + e.message); }
    }
    return items;
  }
  async function fromRewApi() {
    const list = await listRew(); if (!list.length) throw new Error('In REW non ci sono misure aperte');
    const items = [];
    for (const m of list) { try { const r = await fetchRewIr(m.id); items.push({ name: m.title, ...r }); } catch (e) { } }
    if (!items.length) throw new Error('REW non ha dato le risposte all\'impulso');
    return items;
  }

  window.RCRew = { wavEncode, wavDecode, exportFilters, exportSigmaStudio, sendToRew, importDialog, fromWavFiles, fromRewApi, fullFir, rewLine, miniDsp, sigmaHex, sigmaBiquad, sigmaStudioText, LBL };
})();
