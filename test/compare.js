// Confronta l'uscita del vero camilladsp (test/out/uscita.raw) con la catena calcolata qui in JavaScript,
// seguendo passo per passo il motore di Windows (engine/Dsp.cs, Graph.Process): gestione bassi, livello, ritardo, PEQ.
const fs = require('fs'), path = require('path'), CC = require('../app/camilla.js');
const out = path.join(__dirname, 'out'), cfg = JSON.parse(fs.readFileSync(path.join(out, 'ascolto-cfg.json'), 'utf8'));
const fsr = 48000, N = 24000, used = 6;
const run = (c, x) => { let s1 = 0, s2 = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], o = c[0] * v + s1; s1 = c[1] * v - c[4] * o + s2; s2 = c[2] * v - c[5] * o; y[i] = o; } return y; };
const chain = (cs, x) => (cs || []).reduce((a, c) => run(c, a), x);
const imp = () => { const a = new Float64Array(N); a[0] = 0.25; return a; };
// 1) matrice passante 5.1: Ls = Ls + 0.7071 Lr (anche Lr ha l'impulso)
const w = []; for (let k = 0; k < 8; k++) { w[k] = imp(); if (k >= used) w[k].fill(0); }
for (const k of [4, 5]) for (let i = 0; i < N; i++) w[k][i] += 0.7071 * (i === 0 ? 0.25 : 0);
// 2) gestione bassi
const bass = new Float64Array(N);
for (let k = 0; k < used; k++) { if (k === 3 || cfg.Ch[k].Large) continue;
  const lp = chain(cfg.Ch[k].BmLp || cfg.BmLp, w[k]); for (let i = 0; i < N; i++) bass[i] += lp[i];
  w[k] = chain(cfg.Ch[k].BmHp || cfg.BmHp, w[k]); }
w[3] = chain(cfg.BmLfe, w[3]); for (let i = 0; i < N; i++) w[3][i] += bass[i] * cfg.BmSubGain;
// 3) livello, ritardo, PEQ
for (let k = 0; k < used; k++) { const c = cfg.Ch[k], d = Math.round(c.DelayMs * fsr / 1000), y = new Float64Array(N);
  for (let i = d; i < N; i++) y[i] = w[k][i - d] * c.Gain; w[k] = chain(c.Peq, y); }
// bassi attivi: copia del sub (dopo la sua catena), passa-alto, ritardo, livello, sommata nella cassa
for (let k = 8; k < 13; k++) w[k] = new Float64Array(N);
const tap = w[3].slice();
if (cfg.SubOwnDelayMs && (cfg.Sup || []).length) { const d = Math.round(cfg.SubOwnDelayMs * fsr / 1000), y = new Float64Array(N); for (let i = d; i < N; i++) y[i] = tap[i - d]; w[3] = y; }
for (const x of cfg.Sup || []) { const t = chain(x.Hp, tap), d = Math.round(x.DelayMs * fsr / 1000); for (let i = d; i < N; i++) w[x.Ch][i] += x.Gain * t[i - d]; }
// uscita della scheda (ordine standard a 8 canali)
const ord = CC.orderOf('wav', 8).slice(); for (const [d, k] of cfg.SubOut || []) ord[d] = k;
const got = new Float32Array(fs.readFileSync(path.join(out, 'uscita.raw')).buffer.slice(0));
const frames = Math.floor(got.length / 8); let worst = 0, fail = 0;
for (let j = 0; j < 8; j++) {
  const k = ord[j], ref = (k < used || k >= 8) ? w[k] : new Float64Array(N); let err = 0, peak = 0;
  for (let i = 0; i < Math.min(N, frames); i++) { err = Math.max(err, Math.abs(got[i * 8 + j] - ref[i])); peak = Math.max(peak, Math.abs(ref[i])); }
  const db = peak > 0 ? 20 * Math.log10(err / peak + 1e-12) : (err < 1e-6 ? -200 : 0);
  console.log(`uscita ${j} (${CC.RC[k] || '-'}): differenza massima ${err.toExponential(2)} (${db.toFixed(0)} dB sotto il picco)`);
  worst = Math.max(worst, db); if (db > -80) fail++;
}
console.log(fail ? 'NO: camilladsp non suona come il calcolo' : 'OK: camilladsp suona come il motore di RoomCurve (oltre 80 dB di accordo)');
process.exit(fail ? 1 : 0);
