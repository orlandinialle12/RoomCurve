// RoomCurve - prova: una cassa spenta, debole o collegata al contrario durante la misura, con rumore rosa e con sweep (difetto trovato con la 3.22.0:
// la cassa spenta si salvava con quello che arrivava dall'altra, poi veniva alzata di 15 dB). Uso: node test/ui-canale.js
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) fail++; console.log((c ? '  ok  ' : '  NO  ') + m); };
(async () => {
  const srv = serve(fakeMeasurements()), base = `http://127.0.0.1:${srv.address().port}/index.html`, arg = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  const br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: arg } : { args: arg });
  const run = async (nome, sig, liv, dia) => { const ui = 'expert'; return (async () => { const pg = await br.newPage({ viewport: { width: 1360, height: 900 } }), errs = []; pg.on('pageerror', e => errs.push(String(e.stack || e)));
    await pg.addInitScript(ui => { localStorage.setItem('rc-lang', 'it'); window.__noWzBoot = true; window.__startView = 'sinottico'; window.__disk = window.__disk || { cfg: JSON.stringify({ eng: { outName: 'Scheda USB', inName: 'CABLE Input', mode: 'exclusive', modeSet: true }, dsp: { layout: '2.0', on: true }, calib: { step: 'mis', arr: 'desk', intensity: 'strong', firStep: 1, autoPt: 10, level: -15, mics: [{ deviceId: 'finto', label: 'finto' }] }, ui, seenUi: true, starAsked: true, news: '99.0.0', seenVer: '99.0.0' }), blobs: { 'misure.json': 'null' } }; }, ui);
    await pg.addInitScript(([l, d]) => { window.__liv = l; window.__dia = d; }, [liv, dia]); await pg.goto(base); await pg.waitForTimeout(1200);
    await pg.evaluate(async () => { const A = window.__app, C0 = AudioNode.prototype.connect, E = A.E; E.st = { input: { name: 'CABLE Output', ch: 8, rate: 48000 }, output: { name: 'Scheda USB', ch: 2, rate: 48000 } }; E.running = true; E.ready = true;
      let dst = null; window.__freq = []; AudioNode.prototype.connect = function (t, a, b) { if (this instanceof OscillatorNode) window.__freq.push(this.frequency.value);
        if (A.AC && t === A.AC.destination && dst) { if (!(this instanceof ChannelMergerNode)) return C0.call(this, t); const sp = A.AC.createChannelSplitter(this.numberOfInputs); C0.call(this, sp); [[0, .5 * window.__liv[0], .0095], [1, .5 * window.__liv[1], .0099], [1, .5 * window.__dia[0], .0095], [0, .5 * window.__dia[1], .0099]].forEach(([i, g, d]) => { const G = A.AC.createGain(), D = A.AC.createDelay(1); G.gain.value = g; D.delayTime.value = d; (window.__dly = window.__dly || []).push([D, d]); C0.call(sp, G, i); C0.call(G, D); C0.call(D, dst); }); return t; }
        return a == null ? C0.call(this, t) : b == null ? C0.call(this, t, a) : C0.call(this, t, a, b); };
      A.audio(); await A.AC.resume(); dst = A.AC.createMediaStreamDestination(); dst.channelCount = 1;
      { const s = A.AC.createBufferSource(), b = A.AC.createBuffer(1, 96000, 48000), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 2e-4; s.buffer = b; s.loop = true; C0.call(s, dst); s.start(); }
      navigator.mediaDevices.getUserMedia = async () => dst.stream; location.hash = '#calibrazione'; await new Promise(r => setTimeout(r, 300)); window.__calGo('mis'); });
    const w = ms => pg.waitForTimeout(ms), stato = () => pg.evaluate(() => { const p = ((window.__calM() || {}).positions || [])[0], C = window.CinemaCal; return { t: (document.querySelector('#cMsg') || {}).textContent || '', p: p ? [0, 1].map(k => ({ lv: C.bandMean(p.ch[k].mag, 300, 3000), arr: p.ch[k].arr * 1000 })) : null }; });
    await pg.evaluate(s => { window.__app.D.calib.segnale = s; window.__app.D.calib.autoPt = 0; }, sig); await w(700); await pg.click('#avanti .wznext'); let r = null;
    for (let i = 0; i < 600; i++) { await w(100); r = await stato(); if (r.p || /non salvato|Nessuna misura/.test(r.t)) break; } await w(500); r = await stato(); const err = errs[0]; await pg.close(); return { ...r, err }; })(); };
  for (const sig of ['righe', 'sweep']) {
    const giu = async (n, liv, dia, f) => { for (let i = 0; i < 3; i++) { const r = await run(n, sig, liv, dia); if (!f(r) && i < 2 && !/spento/.test(r.t) && !r.p) continue; ok(f(r) && !r.err, `${sig}, ${n}: ${r.p ? 'salvato, sinistra ' + r.p[0].lv.toFixed(1) + ' dB, destra ' + r.p[1].lv.toFixed(1) + ' dB' : r.t.slice(0, 210)} ${r.err || ''}`); return; } };
    await giu('tutte e due accese', [1, 1], [0, 0], r => r.p && Math.abs(r.p[0].lv - r.p[1].lv) < 0.5);
    await giu('sinistra spenta, si sente solo la diafonia a -40 dB', [.01, 1], [0, 0], r => !r.p && /Sinistro \(\d+ dB sotto le altre\) sembra spento/.test(r.t));
    await giu('destra spenta, diafonia a -40 dB', [1, .01], [0, 0], r => !r.p && /Destro \(\d+ dB sotto le altre\) sembra spento/.test(r.t));
    await giu('sinistra spenta e muta', [0, 1], [0, 0], r => !r.p && /non sente|spento/.test(r.t));
    await giu('sinistra debole di 14 dB', [.2, 1], [0, 0], r => r.p && Math.abs(r.p[1].lv - r.p[0].lv - 14) < 0.7 && /Sinistro suona 14 dB/.test(r.t));
    // i canali non si scambiano: quello che esce a sinistra resta a sinistra anche se è il più forte
    await giu('destra più piano di 6 dB', [1, .5], [0, 0], r => r.p && Math.abs(r.p[0].lv - r.p[1].lv - 6) < 0.6 && r.p[0].arr < r.p[1].arr);
  }
  await br.close(); srv.close(); console.log(`\ncanali: ${n - fail}/${n} prove superate`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('NO: ' + (e && e.stack || e)); process.exit(1); });
