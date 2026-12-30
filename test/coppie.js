// RoomCurve - prova di CAL.coppie: casse finte con ritardi, livelli e fili girati noti. I numeri di ogni coppia devono essere quelli veri, prima e dopo il calcolo.
'use strict';
const assert = require('assert'), CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js'), FS = 48000;
const biq = (x, c) => { let a = 0, b = 0; const y = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], o = c[0] * v + a; a = c[1] * v - c[4] * o + b; b = c[2] * v - c[5] * o; y[i] = o; } return y; };
const G = { 0: [0, 0, 1], 1: [0.4, 3, 1], 2: [1.2, -2, 1], 3: [4, 0, 1], 4: [-2.5, 5, -1], 5: [-3, 5, 1] };   // ms, dB, segno
const uno = (k, ms, db, sg) => { const L = Math.round(FS * 0.4); let x = new Float64Array(L); x[Math.round(FS * (0.02 + ms / 1000))] = Math.pow(10, db / 20) * sg; x = biq(x, DSP.biquadCoefs(k === 3 ? 'lowpass' : 'highpass', k === 3 ? 160 : 60, DSP.BW_DB, 0, FS)); if (k !== 3) x = biq(x, DSP.biquadCoefs('lowpass', 18000, DSP.BW_DB, 0, FS));
  const r = CAL.response(x, FS, Math.round(FS * 0.014)), o = CAL.onset(x, FS).onset; return { mag: r.mag, re: r.re, im: r.im, arr: o / FS, snr: 60, ir: CAL.irEnc(Float32Array.from(x.slice(Math.max(0, o - Math.round(FS * 0.01))))) }; };
const P = [0, 1, 2].map(() => ({ ch: Object.fromEntries(Object.entries(G).map(([k, g]) => [k, uno(+k, ...g)])) })), chans = [0, 1, 2, 3, 4, 5], front = CAL.frontPhase(P, chans, FS), pol = CAL.polarityCheck(P, chans, FS);
const fai = ch => CAL.coppie(P, { fs: FS, chans, ch, lv: Object.fromEntries(chans.filter(k => k !== 3).map(k => [k, G[k][1]])), front, pol, lrd: 0, xo: () => 80 });
const zero = Object.fromEntries(chans.map(k => [k, { delay: 0, trim: 0, inv: false }])), giusti = Object.fromEntries(chans.map(k => [k, { delay: 4 - G[k][0], trim: -G[k][1], inv: false }]));
const A = fai(zero), B = fai(giusti), q = (L, t, k) => L.find(x => x.tipo === t && (t === 'sub' ? x.b === k : t === 'lr' || x.a === k)), vicino = (a, b, tol, m) => assert(Math.abs(a - b) <= tol, `${m}: ${a} invece di ${b}`);
vicino(q(A, 'lr').ms1, -0.4, 0.03, 'L e R, prima'); vicino(q(A, 'lr').db1, -3, 0.01, 'livello L e R'); assert(q(A, 'lr').st !== 'ok', 'L e R diverse: si vede');
vicino(q(A, 'c', 2).ms1, 1, 0.05, 'centro, prima'); vicino(q(A, 'sur', 5).ms1, -3.2, 0.05, 'surround destra, prima'); assert(q(A, 'sur', 5).st === 'bad', 'surround a 3 ms: sbagliata');
for (const [t, k] of [['lr'], ['c', 2], ['sur', 5]]) { const x = q(B, t, k); vicino(x.ms1, 0, 0.05, t + ' dopo'); vicino(x.db1, 0, 0.01, t + ' livello dopo'); assert.strictEqual(x.st, 'ok', t + ' a posto'); }
vicino(q(B, 'sur', 4).ms1, 0, 0.05, 'surround girata: il tempo è giusto lo stesso'); assert(q(B, 'sur', 4).inv && q(B, 'sur', 4).st === 'bad', 'surround con i fili girati: si vede'); assert(!B.some(x => x.tipo !== 'sub' && x.inv && x.a !== 4), 'le altre no');
// il ritardo del sub che va meglio con la sinistra (i filtri di sub e casse spostano la fase: non è quello degli arrivi)
let best = { v: -99 }; for (let d = 0; d <= 16; d += 0.25) { const c = { ...giusti, 3: { delay: d, trim: -G[3][1], inv: false }, 0: { ...giusti[0], delay: 8 }, 1: { ...giusti[1], delay: 7.6 }, 4: { ...giusti[4], delay: 10.5 } }, v = q(fai(c), 'sub', 0).s1; if (v > best.v) best = { v, c }; }
const s0 = q(A, 'sub', 0).s1, s1 = best.v, F = fai(best.c); assert(s1 > s0 + 1 && s1 > -1.5, `sub a tempo con la sinistra: ${s0} → ${s1} dB`); assert(Math.abs(q(F, 'sub', 1).s1 - s1) < 0.3, 'e con la destra'); assert(q(F, 'sub', 4).s1 < s1 - 6, 'sub con la cassa girata: si perdono i bassi');
const gir = { ...best.c, 4: { ...best.c[4], inv: true } }; assert(q(fai(gir), 'sub', 4).s1 > s1 - 0.3, 'girata dal programma: con il sub torna a posto');
assert.deepStrictEqual(CAL.coppie([], { fs: FS, chans, ch: zero, lv: {}, xo: () => 80 }), [], 'senza misure: niente');
console.log('Coppie di casse, prima e dopo: tutte le prove passano');
