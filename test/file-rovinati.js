// RoomCurve - file di misure, progetti, preset e configurazioni: buoni, vecchi, tronchi, rovinati, troppo grandi, con canali sbagliati e numeri impossibili.
// Un file buono torna identico; uno sbagliato dice che cosa non va e dove, e non cambia niente. Uso: node test/file-rovinati.js
'use strict';
const R = require('../app/leggi-misure.js'), C = require('../app/calmath.js'), PR = require('../app/preset.js'), DF = require('../app/diario-file.js'), DI = require('../app/diario.js'), fs = require('fs'), os = require('os'), path = require('path');
const { fakeMeasurements } = require('./ui-comune');
let n = 0, ko = 0; const ok = (c, t) => { n++; if (!c) { ko++; console.log('  NO  ' + t); } };
const N = C.GRID.length, cl = o => JSON.parse(JSON.stringify(o)), M = JSON.parse(fakeMeasurements()); R.conIr(C.irDec);
const F = Buffer.from(Float32Array.from({ length: 64 }, (_, i) => i === 5 ? 1 : 0).buffer).toString('base64');
const filtro = id => ({ id, name: 'Banco', ch: [{ gain: -2, delay: 1.5, peq: [{ type: 'peaking', f: 80, q: 2, g: -4, on: true }] }] });
const prog = () => ({ type: 'roomcurve-project', v: 2, calib: { arr: 'chair', step: 'fil', mode: 'fir', groups: { fr: { base: 'music' } }, slots: [{ id: 'loro' }], mics: [{ deviceId: 'suo' }] }, misure: cl(M) });
const pres = () => ({ type: 'roomcurve-preset', v: 1, app: '3.21.0', dsp: { layout: '2.0', cur: 'a', presets: [filtro('a'), filtro('b')] }, calib: { slots: [{ id: 'a' }, { id: 'b' }] }, top: {}, firs: { a: [F, F], b: null } });
const e = (o, tipo, info) => R.esamina(typeof o === 'string' ? o : JSON.stringify(o), { tipo, n: N, ...info }), cod = (...a) => (e(...a).err || {}).cod;
// buoni: identici, un numero alla volta
{ const r = e(M, 'misure'); ok(!r.err && JSON.stringify(r.m) === JSON.stringify(M), 'misure buone: identiche'); ok(R.pulisci(M, N).m === M && R.pulisci(M, 0).m === M, 'misure buone: nemmeno copiate'); }
{ const r = e(prog(), 'progetto'); ok(!r.err && JSON.stringify(r.m) === JSON.stringify(M) && r.calib.mode === 'fir', 'progetto buono: identico'); ok(!e(prog(), 'misure').err, 'le misure si leggono anche da un progetto'); }
{ const p = pres(), r = e(p, 'preset'); ok(!r.err && JSON.stringify(r.j) === JSON.stringify(p), 'preset buono: identico'); }
{ const v = cl(M); delete v.v; for (const p of v.positions) if (p) for (const k in p.ch) { delete p.ch[k].ir; delete p.ch[k].re; delete p.ch[k].im; } ok(!e(v, 'misure').err, 'misure di una versione vecchia (senza versione, senza risposta nel tempo): si aprono'); }
{ const v = cl(M); v.positions = [null, ...v.positions, null]; ok(!e(v, 'misure').err, 'punti saltati: vanno bene'); ok(!e('\uFEFF' + JSON.stringify(M), 'misure').err, 'segno iniziale di Windows: va bene'); }
// tronchi e di altro tipo
const T = JSON.stringify(M); for (const q of [.1, .5, .97, .9999]) ok(cod(T.slice(0, Math.floor(T.length * q)), 'misure') === 'RC-FILE-08', 'file tronco al ' + q * 100 + '%');
ok(cod('', 'misure') === 'RC-FILE-07' && cod('ciao', 'misure') === 'RC-FILE-01' && cod('[1,2]', 'misure') === 'RC-FILE-01' && cod('null', 'preset') === 'RC-FILE-01', 'vuoto, testo, altro tipo');
ok(cod(M, 'progetto') === 'RC-FILE-01' && cod(pres(), 'progetto') === 'RC-FILE-01' && cod(prog(), 'preset') === 'RC-FILE-01' && cod(prog(), 'config') === 'RC-FILE-01' && cod(pres(), 'config') === 'RC-FILE-01', 'file giusto con il pulsante sbagliato: detto, non aperto');
ok(cod({ ...M, v: 9 }, 'misure') === 'RC-FILE-02' && cod({ ...prog(), v: 9 }, 'progetto') === 'RC-FILE-02' && cod({ ...pres(), v: 9 }, 'preset') === 'RC-FILE-02', 'fatti con una versione più nuova');
ok(cod('', 'misure', { grande: true }) === 'RC-FILE-06', 'troppo grande');
// un pezzo alla volta
const con = f => { const m = cl(M); f(m, m.positions.find(Boolean)); return e(m, 'misure'); }, k0 = Object.keys(M.positions.find(Boolean).ch)[0], prova = (t, c, f, dove) => { const r = con(f); ok(r.err && r.err.cod === c && (!dove || dove.test(r.err.dove.join())), t + ' → ' + (r.err ? r.err.cod + ' ' + r.err.dove : 'aperto')); return r; };
{ const r = prova('numeri mancanti', 'RC-FILE-05', (m, p) => { p.ch[k0].mag[7] = null; }, /punto 1, L/); ok(r.parti && r.m && !r.m.positions[0].ch[k0], 'le parti buone si possono usare lo stesso'); }
prova('numeri infiniti', 'RC-FILE-05', (m, p) => { p.ch[k0].mag[3] = 1e9; }); prova('testo al posto dei numeri', 'RC-FILE-05', (m, p) => { p.ch[k0].mag[3] = 'x'; });
ok(cod(T.replace(/"mag":\[[-\d.]+/, '"mag":[NaN'), 'misure') === 'RC-FILE-05' && cod(T.replace(/"mag":\[[-\d.]+/, '"mag":[1e999'), 'misure') === 'RC-FILE-05', 'NaN e infinito scritti nel file');
prova('curva corta', 'RC-FILE-04', (m, p) => { p.ch[k0].mag.length = 100; }); prova('frequenza della scheda', 'RC-FILE-04', m => { m.fs = -1; }); prova('canale che non esiste', 'RC-FILE-03', (m, p) => { p.ch.pippo = p.ch[k0]; }, /canale pippo/); prova('canale 40', 'RC-FILE-03', (m, p) => { p.ch[40] = p.ch[k0]; });
prova('punto senza casse', 'RC-FILE-07', m => { m.positions[0] = { xx: 1 }; }, /punto 1/); prova('cassa vuota', 'RC-FILE-07', (m, p) => { p.ch[k0] = null; }); prova('tempo impossibile', 'RC-FILE-05', (m, p) => { p.ch[k0].arr = 1e7; }); prova('risposta tagliata', 'RC-FILE-08', (m, p) => { p.ch[k0].ir = 'AAAAA'; });
{ const x = Buffer.from(Float32Array.from([1, NaN, 2]).buffer).toString('base64'); prova('risposta con numeri impossibili', 'RC-FILE-05', (m, p) => { p.ch[k0].ir = x; }); }
ok(cod({ ...M, positions: [] }, 'misure') === 'RC-FILE-07' && cod({ ...M, positions: 'x' }, 'misure') === 'RC-FILE-07', 'nessun punto');
// filtri
const pc = f => { const p = pres(); f(p); return e(p, 'preset'); }; ok(pc(p => { p.dsp.presets[1].ch[0].gain = 900; }).err.cod === 'RC-FILE-05' && pc(p => { p.dsp.presets[0].ch[0].peq[0].f = -3; }).err.cod === 'RC-FILE-04' && pc(p => { p.dsp.presets[0] = null; }).err.cod === 'RC-FILE-07' && pc(p => { p.firs.a[1] = 'AAA'; }).err.cod === 'RC-FILE-08', 'filtri con livelli, frequenze, pezzi o FIR sbagliati');
{ const r = pc(p => { p.misure = { positions: [{ ch: {} , x: 1 }] , v: 9 }; }); ok(r.err && r.parti && !r.j.misure && r.j.dsp.presets.length === 2, 'preset con le misure rovinate: i filtri si possono usare lo stesso'); }
// impostazioni di un progetto: microfono e banchi restano i propri
{ const mia = { mics: [{ deviceId: 'mio' }], slots: [{ id: 'mio1' }], step: 'mis', arr: 'sofa' }, c = R.calib(mia, prog().calib); ok(c.mics[0].deviceId === 'mio' && c.slots[0].id === 'mio1' && c.mode === 'fir' && c.arr === 'chair', 'aprendo il progetto di un altro restano i propri banchi e il proprio microfono');
  const s = R.calib(mia, { groups: { fr: { base: 3, pts: [{ f: null }], lo: 'x' }, c: null }, maxBoost: 'x', subs: { n: 'x', out: 3 }, bm: [], excl: {} }); ok(!s.groups.fr.base && !s.groups.fr.pts && s.groups.fr.lo === null && !('c' in s.groups) && !('maxBoost' in s) && s.subs.n === 1 && Array.isArray(s.subs.out) && !('bm' in s) && !('excl' in s), 'impostazioni senza senso: tornano quelle di serie'); }
// preset importato: i propri banchi non spariscono
{ const mio = { eng: {}, cam: {}, dsp: { layout: '2.0', cur: 'mio1', presets: [filtro('mio1')] }, calib: { slots: [{ id: 'mio1' }, null, null, null], mics: [] } }, r = PR.apply(mio, PR.parse(JSON.stringify(pres())), {}).D; ok(r.calib.slots[0].id === 'mio1' && r.calib.slots.filter(Boolean).length === 3, 'importando un preset i propri banchi restano al loro posto: ' + r.calib.slots.map(s => s && s.id)); }
// registro: niente dati privati, segno di lavoro in corso
{ const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-diario-')), mk = () => DF({ dir: () => d, version: '9.9.9', os: () => 'Prova' }), a = mk();
  a.scrivi({ k: 'errore', cod: 'RC-X', msg: 'C:\\Users\\Mario Rossi\\Desktop\\a.json mario@rossi.it http://192.168.1.7:8780/?k=segreto12' }); const t = fs.readFileSync(path.join(d, 'registro', fs.readdirSync(path.join(d, 'registro'))[0]), 'utf8');
  ok(!/Mario|mario@|192\.168|segreto/.test(t) && /RC-X/.test(t) && /9\.9\.9/.test(t), 'registro senza nome utente, e-mail, indirizzi e codici');
  a.inCorso({ cosa: 'Sto aprendo il progetto', file: { tipo: 'progetto', est: 'json', byte: 10 } }); const b = mk(), u = b.ultimo(); ok(u && u.cosa === 'Sto aprendo il progetto' && u.v === '9.9.9' && b.ultimo() === null, 'chiuso a metà: alla riapertura si sa che cosa stava facendo, una volta sola');
  a.inCorso({ cosa: 'x' }); a.inCorso(null); ok(mk().ultimo() === null, 'finito bene: nessun avviso'); fs.writeFileSync(path.join(d, 'in-corso.json'), '{rotto'); ok(mk().ultimo() === null, 'segno rovinato: nessun blocco'); fs.rmSync(d, { recursive: true }); }
{ const c = DI.codice; ok(c('Sto esportando i filtri', 'x') === 'RC-ESP-01' && c('Sto salvando la correzione', 'x') === 'RC-SAL-01' && c('audio', 'La scheda è occupata') === 'RC-AUD-02' && c('Sto misurando', 'la registrazione si è interrotta') === 'RC-MIS-03' && c('Sto calcolando la correzione', '') === 'RC-CAL-01' && c('boh', '') === 'RC-GEN-01', 'un codice per ogni tipo di errore'); }
console.log(`File rovinati e registro: ${n - ko}/${n} prove superate`); process.exitCode = ko ? 1 : 0;
