// Calibrazione vera su Windows: programma Electron vero, motore vero, due cavi virtuali. Uso: node vera.js <nome> <electron.exe> <cartella del programma> <modi>
const { chromium } = require('playwright'), { spawn } = require('child_process'), wait = ms => new Promise(r => setTimeout(r, ms));
const [nome, exe, dir, modi, N = '6'] = process.argv.slice(2), PORT = 9400 + Math.floor(Math.random() * 500);
(async () => {
  const env = { ...process.env, APPDATA: process.env.TEMP + '\\rc-' + nome }; require('fs').mkdirSync(env.APPDATA, { recursive: true }); delete env.NODE_OPTIONS;
  const p = spawn(exe, [dir, '--user-data-dir=' + env.APPDATA, '--remote-debugging-port=' + PORT], { stdio: ['ignore', 'pipe', 'pipe'], env }); p.stderr.on('data', d => { if (/Error/.test(d)) console.log('  [' + nome + ']', String(d).slice(0, 300)); }); let b; for (let i = 0; i < 40 && !b; i++) { await wait(1000); b = await chromium.connectOverCDP('http://127.0.0.1:' + PORT).catch(() => null); }
  if (!b) { console.log('non si apre', nome); p.kill(); process.exit(1); } let pg; for (let i = 0; i < 40 && !pg; i++) { pg = b.contexts().flatMap(c => c.pages()).find(x => /index\.html/.test(x.url())); await wait(500); } pg.on('pageerror', e => console.log('ERRORE', e.message)); await wait(6000);
  for (const modo of modi.split(',')) {
    const r0 = await pg.evaluate(async modo => {
      const A = window.__app, D = A.D, E = A.E, W = ms => new Promise(r => setTimeout(r, ms)); for (const e of document.querySelectorAll('[data-a="news-x"],[data-a="g-skip"],.modal .x')) if (e.offsetParent) e.click();
      const dev = n => (E.devs || []).find(d => d.name.includes(n)), i = dev('Hi-Fi Cable Input'), o = (E.devs || []).find(d => /^CABLE Input/.test(d.name)); if (!i || !o) return 'schede: ' + JSON.stringify(E.devs);
      const md = navigator.mediaDevices, L = await md.enumerateDevices(), m = L.find(d => d.kind === 'audioinput' && /^CABLE Output/.test(d.label)); if (!m) return 'microfoni: ' + L.map(d => d.kind + ' ' + d.label).join('; ');
      // un microfono vero sente tutte e due le casse insieme: il cavo le tiene separate, quindi si sommano
      if (!md.__o) { md.__o = md.getUserMedia.bind(md); md.getUserMedia = async c => { const s = await md.__o({ audio: { ...c.audio, channelCount: 2 } }), ac = A.AC, src = ac.createMediaStreamSource(s), g = ac.createGain(), d = ac.createMediaStreamDestination(); g.channelCount = 1; g.channelCountMode = 'explicit'; g.gain.value = .5; d.channelCount = 1; src.connect(g); g.connect(d);
        const n = ac.createBufferSource(), nb = ac.createBuffer(1, 96000, 48000), x = nb.getChannelData(0); for (let q = 0; q < x.length; q++) x[q] = (Math.random() * 2 - 1) * 1e-4; n.buffer = nb; n.loop = true; n.connect(d); n.start(); return d.stream; }; }
      document.querySelector('[data-a="eng-stop"]')?.click(); await W(1200);
      Object.assign(D.eng, { kind: 'native', in: i.id, out: o.id, inName: i.name, outName: o.name, mode: modo, asio: 'FlexASIO', modeSet: true }); D.dsp.layout = '2.0'; D.vol = 0;
      D.calib = Object.assign(D.calib || {}, { step: 'mis', arr: 'desk', intensity: 'strong', firStep: 1, autoPt: 0, level: -15, segnale: null, mics: [{ deviceId: m.deviceId, label: 'Microfono di prova', orient: '90' }] });
      window.cabina.engine({ cmd: 'start', in: i.id, out: o.id, inName: i.name, outName: o.name, mode: modo, asio: 'FlexASIO' }); await W(3500); location.hash = '#calibrazione'; await W(500); window.__calGo('mis'); await W(700); return 'motore ' + (E.running ? E.st.output.mode + ' ' + E.st.output.format : 'fermo ' + E.err) + ' · finestra ' + (A.AC ? A.AC.sampleRate : '-');
    }, modo); console.log(`== ${nome} ${modo}: ${r0}`); if (!/motore/.test(r0)) continue;
    let buoni = 0, cattivi = []; for (let k = 0; k < +N; k++) {
      await pg.evaluate(() => { const M = window.__calM && window.__calM(); if (M && M.positions) M.positions.length = 0; window.__app.D.calib.cur = 0; const c = document.querySelector('#cMsg'); if (c) c.textContent = ''; window.__calGo('mis'); }); await wait(500);
      await pg.evaluate(() => { const b = document.querySelector('#avanti .wznext'); b && b.click(); }); await wait(2500);
      for (let i = 0; i < 60; i++) { if (!(await pg.evaluate(() => window.__app.E.measuring))) break; await wait(500); } await wait(900);
      const r = await pg.evaluate(() => { const M = window.__calM() || {}, P = (M.positions || []).filter(Boolean)[0]; return { ok: !!P, snr: P && [P.ch[0].snr, P.ch[1].snr], ppm: P && P.tref && P.tref.ppm, d: P && Math.round((P.ch[1].arr - P.ch[0].arr) * 1e6) / 1000, msg: (document.querySelector('#cMsg') || {}).textContent || '', log: window.RCDiaMis ? window.RCDiaMis.ultima : null, u: (() => { const s = window.__app.AC.playbackStats || window.__app.AC.playoutStats; return s ? (s.underrunEvents ?? s.fallbackFramesEvents) : null; })(), lat: [window.__app.AC.baseLatency, window.__app.AC.outputLatency] }; });
      if (r.ok) buoni++; else cattivi.push(r.msg.slice(0, 160)); if (k === 0 || !r.ok) console.log('   ', JSON.stringify({ ...r, log: undefined }).slice(0, 420)); if (r.log && (k === 0 || !r.ok || r.log.dove !== 'regolare' || r.log.registrazione.contatore || r.log.registrazione.riparatiMs)) console.log('    registro', r.log.dove, JSON.stringify({ f: r.log.finestra, r: r.log.registrazione, m: r.log.motore }));
    }
    console.log(`>> ${nome} ${modo}: punti buoni ${buoni}/${N}`);
  }
  p.kill(); setTimeout(() => process.exit(0), 1500);
})().catch(e => { console.log('NO ' + (e && e.stack || e)); process.exit(1); });
