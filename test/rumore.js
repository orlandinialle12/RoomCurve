/* RoomCurve - rumore di fondo per fasce di frequenza al passo Volume: conti del rumore, livello atteso della misura, consiglio */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), CAL = require('../app/calmath.js'), R = require('../app/righe.js');
const FS = 48000; let sd = 11; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, dB = v => 10 * Math.log10(v), rms = x => { let s = 0; for (const v of x) s += v * v; return dB(s / x.length); };
// rumore fatto a righe: g(f) = ampiezza della riga a f Hz, poi portato al livello voluto
const fatto = (n, g, liv, f0 = FS) => { const N = 1 << 18, a = new Float64Array(N), b = new Float64Array(N); for (let k = 2; k < N / 2; k++) { const m = g(k * f0 / N), p = 2 * Math.PI * rnd(); a[k] = a[N - k] = m * Math.cos(p); b[k] = m * Math.sin(p); b[N - k] = -b[k]; } CAL.fft(a, b, true); const q = 10 ** ((liv - rms(a)) / 20); return Float32Array.from({ length: n }, (_, i) => a[i % N] * q); };
const rosa = f => f >= 18 && f <= 21000 ? 1 / Math.sqrt(f) : 0, solo = (a, b) => f => f >= a && f < b ? 1 / Math.sqrt(f) : 0;

for (const f0 of [44100, 48000, 96000, 192000]) { const b = CAL.noiseBands(fatto(2.5 * f0, solo(63 / Math.SQRT2, 63 * Math.SQRT2), -60, f0), f0), i = CAL.NOISE_F.indexOf(63); assert(Math.abs(b[i] + 60) < 1.5, `${f0}: ronzio a 63 Hz a -60 dB letto ${b[i]}`); assert(b.every((v, j) => Math.abs(j - i) < 2 || v < -75), `${f0}: il ronzio non finisce nelle altre fasce ${b}`); }
{ // un colpo (porta, voce) in mezzo ai due secondi e mezzo non conta come rumore di fondo
  const x = fatto(2.5 * FS, rosa, -70), a = CAL.noiseBands(x, FS), y = x.slice(), c = fatto(4800, rosa, -25); for (let i = 0; i < c.length; i++) y[60000 + i] += c[i]; const b = CAL.noiseBands(y, FS); assert(a.every((v, i) => Math.abs(v - b[i]) < 3), 'un colpo solo non cambia il rumore di fondo'); }
assert.strictEqual(CAL.noiseBands(new Float32Array(1000), FS), null, 'registrazione troppo corta: nessun numero'); assert.strictEqual(CAL.noiseBands(new Float32Array(2.5 * FS), FS), null, 'microfono muto (tutti zeri): nessun numero, non «silenzio perfetto»');

{ // il livello atteso della misura, ottava per ottava, contro i segnali veri: prova del volume (rumore rosa filtrato) e misura (righe)
  const bq = (tipo, f, q) => { const w = 2 * Math.PI * f / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q); return tipo === 'bp' ? [al, 0, -al, 1 + al, -2 * c, 1 - al] : [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al]; };
  const passa = (x, [b0, b1, b2, a0, a1, a2]) => { let p = 0, q = 0, r = 0, s = 0; return x.map(v => { const y = (b0 * v + b1 * p + b2 * q - a1 * r - a2 * s) / a0; q = p; p = v; s = r; r = y; return y; }); };
  // lo stesso rumore rosa di calui.js (pinkBuf); al microfono arriva solo da 18 Hz in su
  const calui = fs.readFileSync(path.join(__dirname, '../app/calui.js'), 'utf8'), i0 = calui.indexOf('function pinkBuf('), i1 = calui.indexOf('return b}', i0) + 9, N = 1 << 18;
  const sala = x => { const a = Float64Array.from({ length: N }, (_, i) => x[i % x.length]), b = new Float64Array(N); CAL.fft(a, b); for (let k = 0; k < N; k++) { const f = Math.min(k, N - k) * FS / N; if (f < 18 || f > 21000) a[k] = b[k] = 0; } CAL.fft(a, b, true); return a; };
  const prova = new Function('AC', 'Math', calui.slice(i0, i1) + ';return pinkBuf(AC)')({ sampleRate: FS, createBuffer: (c, n) => { const d = new Float32Array(n); return { getChannelData: () => d }; } }, Object.assign(Object.create(null), Object.fromEntries(Object.getOwnPropertyNames(Math).map(k => [k, Math[k]])), { random: rnd })).getChannelData(0), S = R.make(FS, 2), mis = CAL.noiseBands(Float32Array.from({ length: 3 * S.P }, (_, i) => S.sig[0][i % S.P]), FS);
  const main = rms(sala(passa(prova, bq('bp', 1000, .25)))), sub = rms(sala(passa(prova, bq('lp', 100, 10 ** (1 / 20)))));
  if (process.env.STAMPA) console.log(main, sub, mis);
  for (const [k, l] of [[0, main], [3, sub]]) CAL.NOISE_F.forEach((f, i) => { if (f > 40 && f < 6000) assert(Math.abs(CAL.noiseSig(k, l) - mis[i]) < 1, `cassa ${k} a ${f} Hz: atteso ${CAL.noiseSig(k, l)}, vero ${mis[i]}`); });
}

const piatto = v => CAL.NOISE_F.map(() => v), con = (f, v) => { const b = piatto(-90); b[CAL.NOISE_F.indexOf(f)] = v; return b; };
assert.deepStrictEqual(CAL.noiseCheck(piatto(-90), { 0: -38, 1: -38 }).low, [], 'stanza silenziosa: basta');
{ const r = CAL.noiseCheck(con(63, -55), { 0: -38, 1: -38 }); assert.deepStrictEqual(r.low, [63]); assert.strictEqual(r.miss, 6, "misura a -49 per ottava, rumore a -55: margine 6, ne mancano 6"); }
{ const r = CAL.noiseCheck(con(1000, -52), { 0: -38, 1: -44 }); assert.deepStrictEqual(r.low, [1000]); assert.strictEqual(r.miss, 15, 'conta la cassa più piano: a -44 la misura è a -55 per ottava, il rumore a -52'); }
assert.deepStrictEqual(CAL.noiseCheck(con(31.5, -50), { 0: -38, 1: -38 }).low, [], 'a 31 Hz senza sub non si giudica: la cassa può non arrivarci');
assert.deepStrictEqual(CAL.noiseCheck(con(31.5, -50), { 0: -38, 1: -38, 3: -38 }).low, [31.5], 'col sub sì');
{ const b = con(63, -57), a = CAL.noiseCheck(b, { 0: -38 }), c = CAL.noiseCheck(b, { 0: -28 }); assert(a.low.length && !c.low.length, 'alzando le prove di 10 dB il rumore non dà più fastidio'); }
assert.strictEqual(CAL.noiseCheck(null, { 0: -38 }), null); assert.strictEqual(CAL.noiseCheck(piatto(-90), {}), null, 'nessuna cassa letta: nessun giudizio'); assert.strictEqual(CAL.noiseCheck(piatto(-90), { 0: null }), null);

{ // il consiglio non tocca mai il volume
  const src = fs.readFileSync(path.join(__dirname, '../app/calui.js'), 'utf8').replace(/\r\n/g, '\n'), i = src.indexOf('\nfunction noiseSay('), j = src.indexOf('\n}', i); assert(i > 0 && j > i, 'noiseSay in calui.js');
  const f = src.slice(i, j + 2), dico = new Function('noiseB', 'C', 'CAL', 'goalOf', 'outDb', 'busy', `${f};return noiseSay()`), c = { vq: 'soft', volRead: { 0: -38, 1: -38 } }, prima = JSON.stringify(c), g = x => x.vq === 'loud' ? -28 : -38;
  assert.strictEqual(dico(null, () => c, CAL, g, () => -20, false), '', 'non ancora ascoltato: niente');
  const ok = dico(piatto(-90), () => c, CAL, g, () => -20, false), pi = dico(con(63, -55), () => c, CAL, g, () => -20, false), am = dico(con(63, -55), () => c, CAL, g, () => -8, false);
  assert(/noisel ok/.test(ok) && /noisel warn/.test(pi) && /63/.test(pi) && /«Volume delle prove»/.test(pi) && /amplificatore/.test(am) && !/«Volume delle prove»/.test(am), 'tre frasi giuste');
  assert.strictEqual(JSON.stringify(c), prima, 'nessuna impostazione cambiata'); assert(!/\.(level|chGain|vq|volRead)(\[[^\]]*\])?\s*=[^=]/.test(f), 'noiseSay non scrive volumi');
  const tr = {}; for (const n of ['i18n-strada.js']) new Function('window', fs.readFileSync(path.join(__dirname, '../app', n), 'utf8'))(tr);
  for (const h of [ok, pi, am]) { const sm = (h.match(/<small[^>]*>(.*?)<\/small>/) || [])[1]; assert(/non dalla correzione/.test(sm) && tr.RC_I18N_EN_EXTRA[sm] && tr.RC_I18N_DE[sm], 'dice da cosa dipende il rumore, in tutte le lingue'); const t = h.replace(/<small.*?<\/small>/, '').replace(/<[^>]+>/g, '').trim(), k = Object.keys(tr.RC_I18N_DE).find(q => q.includes('{}') && new RegExp('^' + q.split('{}').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?') + '$').test(t)); assert(k && tr.RC_I18N_EN_EXTRA[k], 'tradotta: ' + t); }
}
console.log('Rumore di fondo per fasce: tutte le prove passano');
