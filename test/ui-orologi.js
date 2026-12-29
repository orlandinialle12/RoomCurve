// RoomCurve - prova: calibrazione intera con un microfono che ha un orologio più lento della scheda virtuale, come con VB-CABLE e una scheda USB.
// Chromium infila 10 ms di zeri nella registrazione senza perdere niente: i punti devono salvarsi lo stesso. Uso: node test/ui-orologi.js [ppm] [punti]
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js'), PPM = +(process.argv[2] || -1500), N = +(process.argv[3] || 6);
(async () => {
  const srv = serve(fakeMeasurements()), base = `http://127.0.0.1:${srv.address().port}/index.html`, br = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const pg = await br.newPage({ viewport: { width: 1360, height: 900 } }); pg.on('pageerror', e => console.log('ERRORE', e.message));
  await pg.addInitScript(() => { localStorage.setItem('rc-lang', 'it'); window.__noWzBoot = true; window.__disk = { cfg: JSON.stringify({ eng: { outName: 'Scheda USB', inName: 'CABLE Input', mode: 'exclusive', modeSet: true }, dsp: { layout: '2.0', on: true }, calib: { step: 'mis', arr: 'desk', intensity: 'strong', firStep: 1, autoPt: 0, level: -15, mics: [{ deviceId: 'x', label: 'Mic USB', orient: '90' }] } }) }; });
  await pg.goto(base); await pg.waitForTimeout(1200);
  await pg.evaluate(async ppm => {
    const A = window.__app, E = A.E, C0 = AudioNode.prototype.connect; E.st = { input: { name: 'CABLE Input', ch: 2, rate: 48000 }, output: { name: 'Scheda USB', ch: 2, rate: 48000 } }; E.running = true; E.ready = true;
    A.audio(); await A.AC.resume(); const ac = A.AC, fs = ac.sampleRate, code = `registerProcessor('eco',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(960);this.n=0}process(i){const a=i[0]||[];for(let k=0;k<128;k++){this.b[this.n++]=(a[0]?a[0][k]*.5:0)+(a[1]?a[1][k]*.45:0)+(Math.random()-.5)*2e-4;if(this.n===960){this.port.postMessage(this.b.slice(0));this.n=0}}return true}})`;
    await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' }))); const eco = new AudioWorkletNode(ac, 'eco', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' }), z = ac.createGain(); z.gain.value = 0; C0.call(eco, z); C0.call(z, ac.destination);
    AudioNode.prototype.connect = function (t, a, b) { if (t === ac.destination) { C0.call(this, eco); } return a == null ? C0.call(this, t) : b == null ? C0.call(this, t, a) : C0.call(this, t, a, b); };
    // il microfono: stesso suono, campionato al suo passo e consegnato a pezzi da 10 ms del suo tempo
    const g = new MediaStreamTrackGenerator({ kind: 'audio' }), w = g.writable.getWriter(), r = 1 + ppm * 1e-6, Q = Math.round(fs / 100); let buf = new Float32Array(0), pos = 0, n = 0, t0 = 0; eco.port.onmessage = e => { const q = new Float32Array(buf.length + e.data.length); q.set(buf); q.set(e.data, buf.length); buf = q; if (!t0 && buf.length > fs * .15) t0 = performance.now(); };
    setInterval(() => { if (!t0) return; const due = (performance.now() - t0) / 1000 * fs * r; while (n + Q <= due) { const d = new Float32Array(Q); if (pos + Q / r + 4 > buf.length) { t0 += 5; return; }
      for (let i = 0; i < Q; i++) { const p = pos + i / r, k = Math.max(1, Math.floor(p)), f = p - k, a = buf[k - 1], b = buf[k], c = buf[k + 1], e = buf[k + 2]; d[i] = b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - e + f * (3 * (b - c) + e - a))); } pos += Q / r; w.write(new AudioData({ format: 'f32', sampleRate: fs, numberOfFrames: Q, numberOfChannels: 1, timestamp: Math.round(n / fs * 1e6), data: d })); n += Q; }
      const via = Math.floor(pos) - 8; if (via > 48000) { buf = buf.slice(via); pos -= via; } }, 4);
    navigator.mediaDevices.getUserMedia = async () => new MediaStream([g]); location.hash = '#calibrazione'; await new Promise(r => setTimeout(r, 300)); window.__calGo('mis');
  }, PPM);
  let buoni = 0; for (let k = 0; k < N; k++) {
    await pg.evaluate(() => { const M = window.__calM && window.__calM(); if (M && M.positions) M.positions.length = 0; window.__app.D.calib.cur = 0; window.__calGo('mis'); }); await pg.waitForTimeout(400); await pg.click('#avanti .wznext'); await pg.waitForTimeout(3000);
    for (let i = 0; i < 80; i++) { if (!await pg.evaluate(() => window.__app.E.measuring)) break; await pg.waitForTimeout(300); } await pg.waitForTimeout(700);
    const r = await pg.evaluate(() => { const p = ((window.__calM() || {}).positions || [])[0]; return { ok: !!p, snr: p && [p.ch[0].snr, p.ch[1].snr], ppm: p && p.tref.ppm, d: p && Math.round((p.ch[1].arr - p.ch[0].arr) * 1e6), msg: (document.querySelector('#cMsg') || {}).textContent, reg: window.RCDiaMis && window.RCDiaMis.ultima && window.RCDiaMis.ultima.registrazione }; });
    if (r.ok) buoni++; console.log(`  punto ${k + 1}: ${r.ok ? 'salvato, segnale ' + r.snr + ' dB, orologi ' + r.ppm + ' ppm, L-R ' + r.d + ' µs' : 'SCARTATO: ' + String(r.msg).slice(0, 110)} ${r.reg ? JSON.stringify(r.reg) : ''}`);
  }
  console.log(`\nmicrofono a ${PPM} ppm: ${buoni}/${N} punti salvati`); await br.close(); srv.close(); process.exit(buoni === N || process.env.SOLO_GUARDA ? 0 : 1);
})().catch(e => { console.error('NO: ' + (e && e.stack || e)); process.exit(1); });
