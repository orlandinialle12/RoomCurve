/* RoomCurve - motore CamillaDSP: lo avvia, gli manda la configurazione dal websocket e legge i livelli.
   Accetta gli stessi comandi del motore di Windows ({cmd:'start'|'stop'|'config'|'volume'|'devices'}) e
   risponde con gli stessi eventi (status, meters, error), così il resto del programma non cambia.
   CamillaDSP engine adapter: same commands and events as the Windows engine. */
(function () {
  const X = window.cabina, CC = window.CinemaCamilla;
  let ws = null, wsOpen = false, cfg = null, running = false, want = false, vol = { db: 0, mute: false }, listeners = [], pend = {}, poll = null, slow = null, st = null, firCache = {};
  const S = () => (window.__app && window.__app.D && window.__app.D.cam) || {};
  const emit = m => listeners.forEach(f => { try { f(m); } catch (e) {} });
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- websocket ---------- */
  function connect(port) {
    return new Promise((res, rej) => {
      let w; try { w = new WebSocket('ws://127.0.0.1:' + port); } catch (e) { return rej(e); }
      const to = setTimeout(() => { try { w.close(); } catch (e) {} rej(new Error('timeout')); }, 1500);
      w.onopen = () => { clearTimeout(to); ws = w; wsOpen = true; res(); };
      w.onerror = () => { clearTimeout(to); rej(new Error('websocket')); };
      w.onclose = () => { if (ws === w) { ws = null; wsOpen = false; for (const k in pend) { pend[k].forEach(p => p.rej(new Error('chiuso'))); delete pend[k]; } } };
      w.onmessage = e => { let j; try { j = JSON.parse(e.data); } catch (err) { return; }
        const k = Object.keys(j)[0], q = pend[k]; if (!q || !q.length) return; const p = q.shift(); const r = j[k];
        if (r && r.result === 'Ok') p.res(r.value); else p.rej(new Error(typeof r.result === 'string' ? r.result : JSON.stringify(r.result))); };
    });
  }
  // comando con risposta: {"SetVolume": -10} -> {"SetVolume":{"result":"Ok"}}
  function call(name, arg) {
    if (!ws || !wsOpen) return Promise.reject(new Error('CamillaDSP non collegato'));
    return new Promise((res, rej) => { (pend[name] = pend[name] || []).push({ res, rej }); ws.send(JSON.stringify(arg === undefined ? name : { [name]: arg }));
      setTimeout(() => { const q = pend[name]; const i = q ? q.findIndex(p => p.res === res) : -1; if (i >= 0) { q.splice(i, 1); rej(new Error('nessuna risposta da CamillaDSP')); } }, 5000); });
  }
  async function ensure() {
    if (wsOpen) return true;
    const s = S(), port = +s.port || 1234;
    try { await connect(port); return true; } catch (e) {}
    const exe = await X.camFind(s.path || '');
    if (!exe) throw new Error('Non trovo il programma camilladsp: scaricalo da github.com/HEnquist/camilladsp (versione 4) e indicalo qui sotto');
    if (!await X.camRunning()) await X.camStart(exe, port);
    for (let i = 0; i < 25; i++) { await sleep(200); try { await connect(port); return true; } catch (e) {} }
    throw new Error('CamillaDSP non risponde sulla porta ' + port);
  }

  /* ---------- configurazione ---------- */
  const fromB64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
  const toB64 = ab => { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i += 7) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  function opts() {
    const s = S();
    return { samplerate: +s.rate || 48000, chunksize: +s.chunk || 1024, title: 'RoomCurve',
      capture: { type: s.backend || 'Pulse', device: s.capture || null, channels: +s.inCh || 8 },
      playback: { type: s.backend || 'Pulse', device: s.playback || null, channels: +s.outCh || 8 },
      inOrder: s.inOrder || 'wav', outOrder: s.outOrder || 'wav' };
  }
  async function firPaths(c) {
    const need = [], names = {};
    (c.Ch || []).forEach((ch, k) => { if (!ch.Fir) return; const n = 'fir-' + CC.RC[k] + '-' + hash(ch.Fir) + '.wav'; names[k] = n; if (!firCache[n]) need.push({ k, n }); });
    if (need.length) {
      const fs = +S().rate || 48000;
      const paths = await X.camFiles(need.map(x => ({ name: x.n, b64: toB64(CC.wavF32(fromB64(c.Ch[x.k].Fir), fs)) })));
      need.forEach((x, i) => { firCache[x.n] = paths[i]; });
    }
    return k => names[k] ? firCache[names[k]] : null;
  }
  // filtri MIMO dei bassi sulle casse di supporto e sui sub in più
  async function supFirPaths(c) {
    const need = [], names = {};
    (c.Sup || []).forEach(x => { if (!x || !x.Fir) return; const n = 'mimo-' + x.Ch + '-' + hash(x.Fir) + '.wav'; names[x.Ch] = n; if (!firCache[n]) need.push({ x, n }); });
    if (need.length) {
      const fs = +S().rate || 48000;
      const paths = await X.camFiles(need.map(q => ({ name: q.n, b64: toB64(CC.wavF32(fromB64(q.x.Fir), fs)) })));
      need.forEach((q, i) => { firCache[q.n] = paths[i]; });
    }
    return k => names[k] ? firCache[names[k]] : null;
  }
  // bassi per canale: un FIR a piena frequenza per ogni coppia canale -> cassa
  async function artFirPaths(c) {
    const A = c.Art; if (!A || !A.Taps) return null; const need = [], names = {}, D = window.CinemaDSP;
    A.Taps.forEach((row, j) => (row || []).forEach((t, s) => { if (!t || !t.length) return; const n = 'art-' + j + '-' + s + '-' + hash(JSON.stringify(t)) + '.wav'; names[j + '_' + s] = n; if (!firCache[n]) need.push({ t, n }); }));
    if (need.length) {
      const fs = +S().rate || 48000;
      const paths = await X.camFiles(need.map(q => ({ name: q.n, b64: toB64(CC.wavF32(D.artFullFir(q.t, A.Dec), fs)) })));
      need.forEach((q, i) => { firCache[q.n] = paths[i]; });
    }
    return (j, s) => names[j + '_' + s] ? firCache[names[j + '_' + s]] : null;
  }
  async function makeConfig(c) { const o = opts(); o.firPath = await firPaths(c); o.supFirPath = await supFirPaths(c); o.artFirPath = await artFirPaths(c); return CC.build(c, o); }
  async function upload() {
    if (!cfg || !want) return;
    const conf = await makeConfig(cfg);
    await call('SetConfigJson', JSON.stringify(conf));
    if (!running) { running = true; status(); startPoll(); }
    await volume();
  }
  async function volume() { if (!wsOpen) return; try { await call('SetVolume', vol.db); await call('SetMute', !!vol.mute); } catch (e) {} }

  /* ---------- stato e livelli ---------- */
  function devName(d) { return d.device || (d.type === 'Pulse' ? 'predefinita' : 'predefinita'); }
  function status() {
    const o = opts();
    st = { running, input: { name: devName(o.capture), ch: o.capture.channels, rate: o.samplerate }, output: { name: devName(o.playback), ch: o.playback.channels, rate: o.samplerate } };
    emit(Object.assign({ ev: 'status' }, st));
  }
  const lin = d => d > -150 ? Math.pow(10, d / 20) : 0;
  function startPoll() {
    stopPoll(); let clip = 0, state = '';
    const o = opts(), io = CC.orderOf(o.inOrder, o.capture.channels), oo = CC.orderOf(o.outOrder, o.playback.channels);
    const lat = Math.round(o.chunksize * 2 / o.samplerate * 1000);
    poll = setInterval(async () => {
      if (!wsOpen) return;
      try {
        const [a, b] = await Promise.all([call('GetCaptureSignalPeak'), call('GetPlaybackSignalPeak')]);
        const inp = new Array(8).fill(0), outp = new Array(8).fill(0);
        (a || []).forEach((v, i) => { const k = io[i]; if (k >= 0 && k < 8) inp[k] = lin(v); });
        (b || []).forEach((v, i) => { const k = oo[i]; if (k >= 0 && k < 8) outp[k] = lin(v); });
        emit({ ev: 'meters', inp, outp, latencyMs: lat, adj: state || '—', under: clip, up: false });
      } catch (e) {}
    }, 100);
    slow = setInterval(async () => { if (!wsOpen) return; try { state = await call('GetState'); clip = await call('GetClippedSamples'); } catch (e) {} }, 1000);
  }
  function stopPoll() { clearInterval(poll); clearInterval(slow); poll = slow = null; }

  /* ---------- elenco delle schede (suggerimenti) ---------- */
  async function devices() {
    const s = S(), be = s.backend || 'Pulse', out = { ev: 'camdevs', capture: [], playback: [], msg: '' };
    if (be === 'Pulse') {
      const r = await X.pulseSinks();
      if (!r.ok) out.msg = 'pactl non risponde: ' + (r.msg || '');
      else { out.playback = r.sinks.filter(x => x.name !== 'roomcurve').map(x => ({ id: x.name, name: x.name + ' · ' + x.ch + ' canali', ch: x.ch, rate: x.rate })); out.capture = [{ id: 'roomcurve.monitor', name: 'roomcurve.monitor (scheda virtuale RoomCurve)' }]; out.def = r.def; }
    } else {
      try { await ensure();
        const [c, p] = await Promise.all([call('GetAvailableCaptureDevices', be), call('GetAvailablePlaybackDevices', be)]);
        const m = l => (l || []).map(x => ({ id: x[0], name: x[1] ? x[0] + ' · ' + x[1] : x[0] }));
        out.capture = m(c); out.playback = m(p);
      } catch (e) { out.msg = e.message; }
    }
    emit(out);
  }

  async function cmd(o) {
    try {
      switch (o.cmd) {
        case 'devices': await devices(); emit({ ev: 'ready' }); break;
        case 'config': cfg = o.cfg; if (running) await upload(); break;
        case 'volume': vol = { db: o.db || 0, mute: !!o.mute }; await volume(); break;
        case 'start': {
          want = true; const s = S();
          if (s.backend === 'Pulse' && (!s.capture || s.capture === 'roomcurve.monitor')) { const r = await X.pulseVirtual(s.makeDefault !== false); if (!r.ok) throw new Error('Non riesco a creare la scheda virtuale RoomCurve: ' + r.msg); }
          await ensure(); await upload(); break;
        }
        case 'stop': want = false; running = false; stopPoll(); try { await call('Stop'); } catch (e) {} status(); break;
        case 'quit': want = false; running = false; stopPoll(); await X.camStop(); break;
      }
      return true;
    } catch (e) {
      if (o.cmd === 'start' || o.cmd === 'config') { running = false; stopPoll(); status(); }
      emit({ ev: 'error', msg: 'CamillaDSP: ' + e.message }); return false;
    }
  }
  X.on('cam', m => {
    if (m.ev === 'exit') { ws = null; wsOpen = false; if (running) { running = false; stopPoll(); status(); } }
    else if (m.ev === 'restarted' && want) setTimeout(() => cmd({ cmd: 'start' }), 800);
    else if (m.ev === 'error' || m.ev === 'log') emit({ ev: 'error', msg: 'CamillaDSP: ' + m.msg });
  });
  // file .yml con la stessa configurazione, da usare senza RoomCurve
  async function exportYaml(c) {
    const conf = await makeConfig(c);
    return CC.toYaml(conf, 'RoomCurve -> CamillaDSP ' + new Date().toLocaleString() + '\nGenerato da RoomCurve: avvia con  camilladsp -p 1234 questo-file.yml');
  }
  window.CamEngine = { cmd, on: f => listeners.push(f), exportYaml, get running() { return running; } };
})();
