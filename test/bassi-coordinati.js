// Bassi coordinati: una cassa girata da RoomCurve deve aiutare il sub nel verso giusto, e il calcolo nuovo deve scegliere la somma migliore di casse e sub.
// Stanza finta, nessun dispositivo e nessuna misura vera.
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js'), FS = 48000;
// stesso contesto di node: in un contesto separato il calcolo è molto più lento. Per questo run.js lo lancia come processo a parte
const ctx = globalThis; ctx.self = ctx; ctx.postMessage = () => {};
ctx.importScripts = (...f) => f.forEach(x => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../app', x), 'utf8'), { filename: x }));
ctx.importScripts('xover-worker.js');
const imp = (ms, modi, verso) => { const n = FS / 2, h = new Float32Array(n), d = Math.round(ms * FS / 1000); h[d] = verso;
  for (const [f, a, tau] of modi) for (let i = d; i < n; i++) { const t = (i - d) / FS; h[i] += verso * a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t); } return h; };
const misura = (ms, modi, verso = 1) => { const h = imp(ms, modi, verso), st = Math.max(0, Math.round((ms - 2) * FS / 1000)), r = CAL.response(h, FS, st); return { re: r.re, im: r.im, mag: r.mag, arr: ms / 1000, snr: 50, ir: CAL.irEnc(h) }; };
const stanza = (sb, versoL) => ({ v: 2, fs: FS, layout: '5.1', arr: 'chair', date: 'm', lp: 1, bz: 1, z2: 1, ...(sb ? { sb } : {}),
  positions: [1, 0.6, 1.3].map((a, i) => ({ date: 'p' + i, ch: {
    0: misura(10 + i * 0.4, [[42, 0.004 * a, 0.2], [95, 0.004, 0.1]], versoL), 1: misura(11 - i * 0.3, [[42, 0.005, 0.2], [70, 0.004 * a, 0.12]]), 2: misura(10.5, [[55, 0.003, 0.1]]),
    3: misura(13 + i * 0.2, [[42, 0.012 * a, 0.3], [64, 0.008 * (2 - a), 0.2]]), 4: misura(7, [[60, 0.003, 0.1]]), 5: misura(7.5, [[60, 0.003, 0.1]]) } })) });
const groups = () => Object.fromEntries(['fr', 'c', 'sur', 'rear', 'sub', 'k0', 'k1', 'k2', 'k4', 'k5', 'k6', 'k7'].map(g => [g, { base: 'music', pts: CAL.targetPts('music'), lo: null, hi: null }]));
const scelte = girate => ({ mode: 'peq', arr: 'chair', groups: groups(), firstWeight: 2, maxBoost: 6, maxCut: 12, limit: 500, subOffset: 0, bassTrim: 0, art: { on: true, set: 'front', hp: 40, mimo: true },
  subs: { n: 1, out: [] }, bm: { on: true, xover: 80 }, bmx: {}, intensity: 'normal', fm2: 1, fMix: 200, pre: 1024, same: true, fdw: false, ...(girate ? { polFix: { d: 'p0', ks: [0] } } : {}) });
const risolvi = (sb, girata, cache) => { ctx.__app.D = { dsp: { layout: '5.1' } }; return ctx.solveCrossover(stanza(sb, girata ? -1 : 1), scelte(girata), DSP.defPreset('x'), cache); };

let casi = 0;
for (const sb of [1, 2]) {
  const a = risolvi(sb, false), b = risolvi(sb, true), sa = a.preset.bassSup, sg = b.preset.bassSup;
  assert(sa.length && sa.some(x => x.ch === 0), 'la cassa sinistra aiuta il sub');
  assert.equal(b.preset.ch[0].inv, !a.preset.ch[0].inv, 'la cassa collegata al contrario esce girata');
  assert.equal(b.preset.ch[1].inv, a.preset.ch[1].inv);
  // stessa stanza, fili girati e raddrizzati dal programma: dalla cassa deve uscire lo stesso suono, anche per l'aiuto ai bassi
  for (const x of sa) { const y = sg.find(q => q.ch === x.ch), k = x.ch === 0 ? -1 : 1; assert(y);
    assert.equal(y.inv, k < 0 ? !x.inv : x.inv, 'verso dell\'aiuto di ' + x.ch);
    assert(Math.abs(y.gainDb - x.gainDb) < 1e-6 && Math.abs(y.delayMs - x.delayMs) < 1e-6);
    const fa = a.fir[16 + x.ch], fb = b.fir[16 + x.ch]; assert.equal(!!fa, !!fb);
    if (fa) { let e = 0, t = 0; for (let i = 0; i < fa.length; i++) { e += (fb[i] - k * fa[i]) ** 2; t += fa[i] ** 2; } assert(e < 1e-6 * t, 'filtro dell\'aiuto girato con la cassa'); } }
  // misure di prima: calcolo di prima. Misure nuove: somma finale confrontata con i bassi normali
  const s = a.result.art.somma;
  assert.equal(!!s, sb === 2);
  if (s) { assert([s.con, s.senza].every(q => ['posti', 'forma', 'edt', 's'].every(k => Number.isFinite(q[k])))); casi++; }
}
// nella ricerca dell'incrocio resta il calcolo svelto
assert.equal(risolvi(2, false, { support: new Map(), mimo: new Map() }).result.art.somma, undefined);
assert(casi === 1);
console.log('Bassi coordinati: cassa girata e somma finale PASS');
