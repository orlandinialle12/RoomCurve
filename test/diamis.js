// node test/diamis.js - registro delle misure: il giudizio su chi ha perso il suono, con casi inventati e con una misura vera del metodo a righe
const assert = require('assert'), D = require('../app/diamis.js'), R = require('../app/righe.js');
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('  ok  ' + m); };
const bene = { vuote: 0, piene: 0, buchiSorgente: 0, saltiCattura: 0, tardi: 0 }, g = (motore, registrazione, finestra) => D.giudizio({ motore, registrazione, finestra });
ok(g(bene, {}).dove === 'regolare', 'tutto regolare');
ok(g({ ...bene, vuote: 3 }, { salto: 40 }).dove === 'motore' && g({ ...bene, vuote: 1 }, {}).vero === true, 'motore senza audio: strappo vero, anche se la misura è riuscita');
ok(g({ ...bene, piene: 1 }, {}).dove === 'motore', 'riserva troppo piena e buttata: strappo vero');
ok(g({ ...bene, buchiSorgente: 2 }, { salto: 9 }).dove === 'sorgente', 'suono già bucato alla scheda virtuale: strappo vero prima del motore');
ok(g({ ...bene, saltiCattura: 1 }, {}).dove === 'sorgente' && g(bene, {}, { interruzioni: 2 }).dove === 'sorgente', 'pezzi persi dalla cattura o dalla finestra: strappo vero prima del motore');
{ const x = g({ ...bene, tardi: 2 }, { salto: 9 }); ok(x.dove === 'scheda' && x.vero === null, 'scheda in ritardo e campioni persi: probabile, non sicuro'); }
ok(g({ ...bene, tardi: 1 }, {}).dove === 'regolare', 'un passo della scheda con la misura buona non è un problema');
ok(g(bene, { vuotoMs: 10, riparatiMs: 10 }).dove === 'regolare', 'zeri infilati da Chromium e tolti: misura regolare');
{ const x = g(bene, { salto: 9 }); ok(x.dove === 'microfono' && x.vero === false, 'motore pulito e campioni persi: si è perso in registrazione'); }
ok(g(bene, { gap: 'drain timeout' }).dove === 'microfono' && g(bene, { vuotoMs: 12 }).dove === 'microfono', 'buco nella registrazione: microfono');
ok(g(bene, { motivo: 'orologio' }).dove === 'microfono' && g(null, { motivo: 'orologio', contatore: -128 }).dove === 'nonso', 'punto rifiutato per il tempo: mai scritto «regolare»');
{ const x = g(null, { salto: 9 }); ok(x.dove === 'nonso' && x.vero === null, 'senza i contatori del motore non si inventa la causa'); }
// una misura vera del metodo: 5 campioni tolti a metà e la registrazione buona
{ const fs = 48000, S = R.make(fs, 2), a = R.render(S, 0), b = R.render(S, 1), x = new Float32Array(a.length + 9600); for (let i = 0; i < a.length; i++) { x[4800 + 460 + i] += a[i] * .4 + b[i] * .3; } for (let i = 0; i < x.length; i++) x[i] += (Math.sin(i * 12.9898) * 43758.5453 % 1) * 1e-4;
  const r0 = R.measure(x, 4800, S); ok(r0.ch && !r0.bad, 'registrazione buona: accettata'); const h = Math.round(4800 + S.P * 1.6), y = Float32Array.from([...x.subarray(0, h), ...x.subarray(h + 5)]), r1 = R.measure(y, 4800, S); ok(r1.bad && !r1.ch, `cinque campioni persi: rifiutata (${r1.bad}, ${r1.n})`);
  // microfono più lento della scheda: Chromium infila zeri senza perdere niente. Il punto si salva, e la curva è quella della registrazione buona
  { const p1 = Math.round(4800 + S.P * 1.3), p2 = Math.round(4800 + S.P * 2.4), v = Float32Array.from([...x.subarray(0, p1), ...new Float32Array(480), ...x.subarray(p1, p2), ...new Float32Array(480), ...x.subarray(p2)]).subarray(0, x.length);
    ok(R.salto(v, 4800, S) > 2 && R.riparaSicuro(v, null, 4800, S).tolti === 960, 'zeri infilati due volte: trovati e tolti'); const r2 = R.measure(v, 4800, S), d = r2.ch ? Math.max(...r2.ch.map((c, k) => Math.max(...c.ir.map((q, i) => Math.abs(q - r0.ch[k].ir[i]))) / Math.max(...r0.ch[k].ir.map(Math.abs)))) : 9; ok(r2.riparati === 960 && d < 0.003, `punto salvato, risposta uguale (differenza massima ${(d * 100).toFixed(2)} %)`);
    // pezzo perso davvero e sostituito da zeri: togliere gli zeri non basta, resta rifiutato
    const w = x.slice(); w.fill(0, p1, p1 + 480); const w2 = Float32Array.from([...x.subarray(0, p1), ...new Float32Array(480), ...x.subarray(p1 + 700)]); ok(R.riparaSicuro(w2, null, 4800, S) === null && R.measure(w2, 4800, S).bad, 'pezzo perso davvero: resta rifiutato'); const r3 = R.measure(w, 4800, S); ok(!r3.riparati, 'zeri al posto del suono: niente viene spostato'); }
  ok(D.vuoto(x, 4800, x.length) < 64, 'rumore del microfono: nessun buco'); const z = x.slice(); z.fill(0, 90000, 90960); ok(D.vuoto(z, 4800, z.length) === 960, 'venti millisecondi di zeri: trovati'); }
// apri, conta, chiudi: nel registro restano scheda, modo, frequenza, buffer, motivo
{ D.apri({ cosa: 'punto 1' }, { sampleRate: 48000, baseLatency: .02, outputLatency: .05 }, { st: { output: { name: 'MOTU M4', mode: 'asio', rate: 48000, ch: 4, format: 'ASIO MOTU M Series, 4 canali, buffer 256' }, input: { name: 'CABLE Input', rate: 48000 } } }, { eng: {} }, { nome: 'Mic' }); D.motore({ mis: { ...bene, vuote: 2 } }); D.registra({ salto: 480, motivo: 'salto' }); const c = D.chiudi({ esito: 'scartato' });
  ok(c.scheda === 'MOTU M4' && c.modo === 'asio' && /buffer 256/.test(c.formato) && c.frequenza === 48000 && c.registrazione.salto === 480 && c.strappoVero === true && /interrotto davvero/.test(D.frase(c)), 'registro completo'); ok(!D.aperta && D.chiudi({}) === null, 'chiuso una volta sola'); }
console.log(`\nregistro delle misure: ${n}/${n} prove superate`);
