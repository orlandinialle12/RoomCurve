// Regolazioni di StanzaEQ: configurazione del motore, filtri di fase e limiti del calcolo
module.exports = ok => {
  const S = require('../app/stanza.js'), CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js');
  console.log('Regolazioni di StanzaEQ');
  const cfg = o => DSP.engineConfig(DSP.defPreset(), { layout: '2.0', fs: 48000, ...o }), b64 = a => Buffer.from(a.buffer).toString('base64'), win = { fs: 48000, windows: true, b64 };
  const zero = S.apply(cfg(), null, win); ok(JSON.stringify(zero) === JSON.stringify(cfg()), 'a zero: la configurazione è identica a prima');
  const c = S.apply(cfg(), { bass: 50, width: 150, voice: 100, center: 0.25, align: -1, phase: 30 }, win);
  ok(c.Fx.Bass === 0.5 && c.Fx.Width === 1.5 && c.Fx.Voice === 1 && c.LimOn === false && c.Fx.PhaseLatency === 1024, 'effetti passati al motore, limitatore sempre spento');
  ok(Math.abs(c.Ch[1].DelayMs - cfg().Ch[1].DelayMs - 0.75) < 1e-9 && c.Ch[0].DelayMs === cfg().Ch[0].DelayMs, 'centratura +0,25 e tempi -1 ms: si ritarda la destra di 0,75 ms');
  const other = S.apply(cfg(), { bass: 50, center: 0.5 }, { ...win, windows: false }); ok(!other.Fx && Math.abs(other.Ch[0].DelayMs - cfg().Ch[0].DelayMs - 0.5) < 1e-9, 'fuori da Windows: niente effetti, i ritardi sì');
  { const x = cfg({ measuring: true }); ok(JSON.stringify(S.apply(cfg({ measuring: true }), { bass: 100, align: 3, trimOn: 4 }, win)) === JSON.stringify(x), 'in misura: niente effetti né ritardi'); }
  { const off = S.apply(cfg({ dspOn: false }), { bass: 100, voice: 30, align: 3 }, win); ok(off.Bypass && off.Fx.Bass === 1 && off.Fx.DelayL === 3 && !off.Fx.DelayR && JSON.stringify({ ...off, Fx: undefined }) === JSON.stringify(cfg({ dspOn: false })), 'correzione spenta: gli effetti e i tempi valgono, tutto il resto resta com\'era');
    ok(!S.apply(cfg({ dspOn: false }), {}, win).Fx && JSON.stringify(S.apply(cfg({ dspOn: false }), { bass: 50, align: 1 }, { ...win, windows: false })) === JSON.stringify(cfg({ dspOn: false })), 'correzione spenta e levette a riposo, o fuori da Windows: configurazione identica'); }
  ok(S.trim({ trimOn: 4 }, true, -10, 12) === 4 && S.trim({ trimOff: 6 }, false, -2, 12) === 2 && S.trim({ trimOff: 6 }, false, 0, 12) === 0 && S.trim({ trimOn: -5 }, true, 0, 12) === -5 && S.trim({ trimOn: 6 }, true, 0, 3) === 3, 'livelli: senza correzione mai sopra 0 dB, con correzione mai sopra il volume massimo');
  { const A = require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'app.js'), 'utf8'); ok(!/stzTop|RCStanza\.margin/.test(A), 'gli effetti non abbassano più il volume in anticipo'); }
  // fase: differenza D − S uguale all'angolo, livelli invariati
  const f = S.phaseFirs(48000, 90), at = (h, hz) => { let re = 0, im = 0; h.forEach((v, i) => { const a = -2 * Math.PI * hz * (i - f.latency) / 48000; re += v * Math.cos(a); im += v * Math.sin(a); }); return { g: 20 * Math.log10(Math.hypot(re, im)), p: Math.atan2(im, re) * 180 / Math.PI }; };
  for (const hz of [500, 1000, 8000]) { const l = at(f.l, hz), r = at(f.r, hz); ok(Math.abs(r.p - l.p - 90) < 0.5 && Math.abs(l.g) < 0.05 && Math.abs(r.g) < 0.05, `fase 90° a ${hz} Hz: ${(r.p - l.p).toFixed(2)}°`); }
  // calcolo: quantità di ampiezza e punti di correzione, su una misura con un picco e una ondulazione fitta
  const G = CAL.GRID, meas = G.map(x => 8 * Math.exp(-(Math.log2(x / 80) ** 2) * 8) + 3 * Math.sin(Math.log2(x) * 2 * Math.PI * 4));
  const base = { custom: [{ f: 20, db: 0 }, { f: 20000, db: 0 }], maxBoost: 3, maxCut: 12, taps: 8192, fs: 48000, limit: 20000, deadband: 0 };
  const full = CAL.designFIR(meas, base), half = CAL.designFIR(meas, { ...base, amp: 0.5 }), none = CAL.designFIR(meas, { ...base, amp: 0 });
  ok(full.correction.every((v, i) => Math.abs(half.correction[i] - v / 2) < 1e-9) && none.correction.every(v => v === 0), 'ampiezza 50 % = metà dei dB, 0 % = niente');
  const err = o => { const r = CAL.designFIR(meas, { ...base, ...o }); let s = 0, n = 0; G.forEach((x, i) => { if (x > 600 && x < 3000) { s += (meas[i] + r.correction[i] - r.target[i]) ** 2; n++; } }); return Math.sqrt(s / n); };
  ok(err({ res: 24 }) < err({ res: 6 }) && err({ res: 6 }) < err({}), `più punti, più lineare: ${err({}).toFixed(2)} → ${err({ res: 6 }).toFixed(2)} → ${err({ res: 24 }).toFixed(2)} dB`);
  ok(CAL.designFIR(meas, { ...base, res: 48 }).correction.every(v => v <= 3 + 1e-9 && v >= -12 - 1e-9), 'con 480 punti i limiti di aumento e taglio valgono sempre');
  const pk = CAL.autoPEQ(meas, base), pk0 = CAL.autoPEQ(meas, { ...base, amp: 0.5 }); ok(pk.filters.length && pk0.filters.every((x, i) => Math.abs(x.g - pk.filters[i].g / 2) <= 0.06), 'anche i filtri parametrici seguono la quantità');
  for (const k of ['bk', 'warm', 'bright', 'loud', 'harman', 'flat']) ok(CAL.TARGETS[k] && CAL.targetPts(k).length > 1, 'curva ' + k);
};
