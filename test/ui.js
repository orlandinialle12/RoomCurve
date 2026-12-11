// RoomCurve - prove dell'interfaccia: apre il vero programma (app/index.html) in un browser senza finestra, con il motore audio
// finto (registra i comandi che riceverebbe) e misure finte generate qui, poi fa clic come un utente e controlla cosa arriva al motore.
// Uso: node test/ui.js   (serve playwright; per usare il Chrome di sistema: CHROME_PATH=/usr/bin/google-chrome node test/ui.js)
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js');
const APP = path.join(__dirname, '..', 'app');
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('  NO  ' + msg); } };

/* ---------- motore e sistema finti (come preload.js, senza Electron) ---------- */
const STUB = `<script>
window.__cmds=[];window.__blobs={};window.__aiCalls=[];
window.__availableModels=['roomcurve-test','qwen3:4b'];
window.cabina={engine:async o=>{window.__cmds.push(JSON.parse(JSON.stringify(o)));return true},
 loadCfg:async()=>JSON.stringify({eng:{outName:'Scheda USB'},dsp:{layout:'5.1'},calib:{step:'imp'},ui:'expert',seenUi:true,news:'99.0.0'}),saveCfg:async()=>true,
 saveBlob:async(n,t)=>{window.__blobs[n]=t;return true},loadBlob:async n=>n in window.__blobs?window.__blobs[n]:(n==='misure.json'?await (await fetch('/misure.json')).text():null),
 saveText:async()=>true,openText:async()=>null,log:async()=>{},openLogs:async()=>{},setLogin:async()=>{},getLogin:async()=>false,
 clipboardReadText:async()=>window.__clipboardText||'',clipboardWriteText:async text=>{window.__clipboardText=text;return true},
 appInfo:async()=>({version:'99.0.0',platform:'win32',arch:'x64',data:'x',engine:true}),openSound:async()=>{},openSoundCpl:async()=>{},openUrl:async()=>{},quit:async()=>{},
 importCinema:async()=>({ok:false}),on:(ch,cb)=>{(window.__on=window.__on||{})[ch]=cb},remoteSet:async()=>({ok:true}),remoteState:()=>{},
 updateReady:async()=>null,updateDownload:async()=>({ok:false}),updateInstall:async()=>({ok:false}),readLogs:async()=>[],
 aiModels:async()=>({ok:true,models:window.__availableModels}),aiChat:async req=>{window.__aiCalls.push(JSON.parse(JSON.stringify(req)));return{ok:true,answer:'Risposta IA locale di prova.',actions:req.message==='Proponi una modifica sicura.'?[{type:'gain',channel:0,value:-1}]:[]}}};
</script>`;

/* ---------- misure finte: 9 punti, 5.1, casse con passa-alto a 50 Hz, sub fino a 120 Hz, riflessioni e una risonanza ---------- */
function fakeMeasurements() {
  const fs = 48000, L = Math.round(fs * 0.4), on = Math.round(fs * 0.02), dist = [3.0, 3.0, 2.8, 3.2, 2.2, 2.2];
  const run = (c, x) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[4] * y1 - c[5] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
  const positions = [];
  for (let j = 0; j < 9; j++) {
    const ch = {};
    for (let k = 0; k < 6; k++) {
      let x = new Float64Array(L); x[on] = 0.5; x[on + Math.round(fs * (0.0031 + j * 0.0004))] += 0.25; x[on + Math.round(fs * 0.0072)] -= 0.15;
      for (let i = on; i < L; i++) { const t = (i - on) / fs; x[i] += 0.01 * Math.exp(-t * 6) * Math.sin(2 * Math.PI * 45 * t + j); }
      if (k === 3) { x = run(DSP.biquadCoefs('lowpass', 120, DSP.BW_DB, 0, fs), run(DSP.biquadCoefs('lowpass', 120, DSP.BW_DB, 0, fs), x)); }
      else { x = run(DSP.biquadCoefs('highpass', 50, DSP.BW_DB, 0, fs), x); x = run(DSP.biquadCoefs('lowpass', 18000, DSP.BW_DB, 0, fs), x); }
      const res = CAL.response(x, fs, on - Math.round(fs * 0.002)), r3 = a => a.map(v => Math.round(v * 1000) / 1000);
      ch[k] = { mag: r3(res.mag), re: r3(res.re.map(v => v * 1e3)), im: r3(res.im.map(v => v * 1e3)), arr: dist[k] / 343 + 0.3, snr: 60, ir: CAL.irEnc(Float32Array.from(x.slice(0, L))) };
    }
    positions.push({ ch, mic: 0, date: '2026-12-08T10:00:00Z', t0: 0 });
  }
  return JSON.stringify({ v: 2, fs, layout: '5.1', arr: 'chair', positions, date: '2026-12-08T10:00:00Z' });
}

function serve(meas) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
  return http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0].split('#')[0]);
    if (u === '/misure.json') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(meas); }
    const f = path.join(APP, u === '/' ? 'index.html' : u);
    if (!f.startsWith(APP) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    let b = fs.readFileSync(f);
    if (u === '/' || u === '/index.html') b = Buffer.from(b.toString().replace('<script src="i18n.js"></script>', STUB + '<script src="i18n.js"></script>'));
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b);
  }).listen(0);
}

(async () => {
  const srv = serve(fakeMeasurements()), port = srv.address().port, base = `http://127.0.0.1:${port}/index.html`;
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const open = async lang => {
    const pg = await browser.newPage({ viewport: { width: 1360, height: 900 } }), errs = [];
    pg.on('pageerror', e => errs.push(String(e.stack||e))); pg.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()+' @ '+JSON.stringify(m.location())); });
    await pg.route(u => !u.href.startsWith(`http://127.0.0.1:${port}/`), r => r.fulfill({ status: 404, body: '{}' })); // niente internet: GitHub, font
    await pg.addInitScript(l => { try { localStorage.setItem('rc-lang', l); } catch (e) {} }, lang);
    await pg.goto(base); await pg.waitForTimeout(1500);
    await pg.evaluate(() => { const m = document.getElementById('modal'); if (m) m.hidden = true; });
    return { pg, errs };
  };
  const lastCfg = pg => pg.evaluate(() => { const c = window.__cmds.filter(x => x.cmd === 'config').pop(); return c ? c.cfg : null; });
  const lastVol = pg => pg.evaluate(() => { const c = window.__cmds.filter(x => x.cmd === 'volume').pop(); return c ? c.db : null; });
  const settle = pg => pg.waitForTimeout(400);

  console.log('1) Il programma si apre in italiano, inglese e tedesco');
  {
    const { pg, errs } = await open('it');
    ok(await pg.locator('#upAuto').count() === 1, 'pagina principale caricata');
    ok(errs.length === 0, 'nessun errore in italiano: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
    const en = await open('en');
    const txt = await en.pg.evaluate(() => document.body.innerText);
    ok(/Upmix to 5\.1/.test(txt) && /Keep in stereo/.test(txt), 'in inglese i pulsanti dello stereo sono tradotti');
    ok(await en.pg.evaluate(() => window.RC_tr('Prima: segnale passante (DSP spento)')) === 'Before: signal passed through (DSP off)', 'il messaggio di bypass è tradotto in inglese');
    ok(en.errs.length === 0, 'nessun errore in inglese: ' + en.errs.slice(0, 2).join(' | '));
    await en.pg.close();
    const de = await open('de');
    const deText = await de.pg.evaluate(() => document.body.innerText);
    ok(/Auf 5\.1 hochmischen/.test(deText), 'in tedesco i pulsanti dello stereo sono tradotti');
    ok(await de.pg.evaluate(() => window.RC_tr('Prima: segnale passante (DSP spento)')) === 'Vorher: Audiosignal im Bypass (DSP aus)', 'il messaggio di bypass è tradotto in tedesco');
    ok(!/Ich sehe die virtuelles Audiogerät/.test(deText), 'il messaggio VB-CABLE ha una formulazione tedesca corretta');
    ok(await de.pg.evaluate(() => window.RC_tr('schermo')) === 'Leinwand', 'in tedesco «schermo» viene tradotto come «Leinwand»');
    ok(de.errs.length === 0, 'nessun errore in tedesco: ' + de.errs.slice(0, 2).join(' | '));
    await de.pg.close();
  }

  console.log('1b) Geometrie ohne Mikrofon auf Deutsch');
  {
    const { pg, errs } = await open('de');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    const entry = await pg.locator('[data-c="step"][data-s="geo"]').innerText();
    ok(entry.includes('Ohne Mikrofon') && !/Senza microfono|dalla pianta/.test(entry), 'Auswahl «Ohne Mikrofon» ist übersetzt');
    await pg.locator('[data-c="step"][data-s="geo"]').click(); await pg.waitForTimeout(500);
    const text = await pg.locator('#calView').innerText();
    ok(text.includes('Raumplan') && text.includes('Abstände und Verzögerungen') && text.includes('Raumvolumen:'), 'Geometrieseite ist auf Deutsch');
    ok(!/Pianta della stanza|Distanze e ritardi|Sono le risonanze teoriche|Volume della stanza|Salva e attiva/.test(text), 'keine italienischen Texte in der Geometrieseite');
    const fullText = await pg.locator('body').innerText();
    ok(!/Passo 2 di 3|Metti le misure della stanza|Senza microfono/.test(fullText), 'Anleitungstexte sind ebenfalls auf Deutsch');
    const untranslated = await pg.evaluate(() => [
      'Sono le risonanze teoriche tra le pareti (f = c / 2 × dimensione). Non ce ne sono due quasi uguali: buona proporzione della stanza. Il sub in un angolo dà più bassi ma eccita tutte le risonanze; a un quarto della larghezza dalla parete ne attenua alcune. Con un microfono le corregge la calibrazione completa.',
      'L: in quella direzione la parete è a 5 m. Spostala sulla pianta o allarga la stanza.',
      'Il microfono non sente il rumore rosa (solo +5.0 dB rispetto al silenzio): la cassa non suona. Controlla collegamenti, volume dell\'amplificatore e che la correzione sia avviata (percorso DSP). Le barre grigie sono solo il rumore della stanza.',
      'il microfono non sente il rumore rosa (L)',
      'testo troppo lungo per il QR'
    ].filter(s => window.RC_tr(s) === s));
    ok(untranslated.length === 0, 'le note dinamiche e gli errori non restano in italiano: ' + untranslated.join(' | '));
    ok(errs.length === 0, 'keine Browserfehler: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('1c) Geometria senza microfono in inglese');
  {
    const { pg, errs } = await open('en');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    await pg.locator('[data-c="step"][data-s="geo"]').click(); await pg.waitForTimeout(500);
    const text = await pg.locator('#calView').innerText();
    ok(text.includes('Room plan') && text.includes('Distances and delays') && text.includes('Room volume:'), 'geometry page is in English');
    ok(!/Pianta della stanza|Distanze e ritardi|Volume della stanza/.test(text), 'no Italian text on the geometry page');
    ok(errs.length === 0, 'no browser errors: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('2) Contenuti stereo e profili (bug 3.6.8: il profilo Musica spegneva la conversione in 5.1)');
  {
    const { pg, errs } = await open('it');
    for (const prof of ['film', 'music', 'night']) {
      await pg.click(`.top [data-a="prof"][data-v="${prof}"]`).catch(() => pg.evaluate(p => { window.__app.D.profile = p; window.__app.applyDSP(); }, prof));
      await pg.click('#upAuto'); await settle(pg);
      let cfg = await lastCfg(pg); ok(cfg && cfg.Upmix === 'auto', `profilo ${prof}: «Converti in 5.1» arriva al motore (Upmix=${cfg && cfg.Upmix})`);
      await pg.click('#upOff'); await settle(pg);
      cfg = await lastCfg(pg); ok(cfg && cfg.Upmix === 'off', `profilo ${prof}: «Lascia in stereo» arriva al motore`);
    }
    await pg.click('#upAuto'); await settle(pg);
    ok(await pg.locator('#upStyleRow').isVisible(), 'con «Converti in 5.1» compaiono gli stili');
    await pg.click('[data-a="ups"][data-v="amb"]'); await settle(pg);
    let cfg = await lastCfg(pg); ok(cfg.MatUp[2][0] === 0 && cfg.MatUp[2][1] === 0 && cfg.MatUp[4][0] !== 0, 'stile «Solo ambienza»: niente al centrale, ambienza ai surround');
    ok(cfg.UpStyle === 'amb' && cfg.UpAdaptive === true && Math.sign(cfg.MatUp[4][0]) === Math.sign(cfg.MatUp[5][0]), 'ambienza: stile al motore, estrazione adattiva, surround con la stessa polarità');
    await pg.click('[data-a="ups"][data-v="center"]'); await settle(pg);
    cfg = await lastCfg(pg); ok(cfg.MatUp[2][0] > 0 && cfg.MatUp[4][0] === 0, 'stile «Solo voce al centrale»: centrale sì, surround no');
    ok(cfg.UpStyle === 'center' && cfg.MatUp[0][0] < 1 && cfg.MatUp[0][1] < 0, 'voce al centrale: stile al motore, e la voce si toglie anche da L e R');
    await pg.click('#upOff'); await settle(pg);
    ok(!(await pg.locator('#upStyleRow').isVisible()), 'con «Lascia in stereo» gli stili spariscono');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('3) Bassi, alti e «Azzera» (bug 3.6.5)');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { const A = window.__app; A.D.profile = 'music'; A.D.tone.music = { b: 4, t: -3, d: 2 }; A.save(); });
    await pg.click('.top [data-a="prof"][data-v="music"]').catch(() => {}); await settle(pg);
    await pg.evaluate(() => { document.getElementById('tones').__h = ''; });
    await pg.click('[data-a="tone-reset"]'); await settle(pg);
    const v = await pg.evaluate(() => [...document.querySelectorAll('#tones input[data-tone]')].map(i => +i.value));
    ok(v.length === 3 && v.every(x => x === 0), 'dopo «Azzera» i tre cursori sono a 0: ' + v.join(', '));
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('4) Volume e margine anti-saturazione');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(async () => { const A = window.__app, p = A.curPreset(); p.ch[0].gain = 2; p.ch[0].peq = [{ on: true, type: 'peaking', f: 60, g: 3, q: 2 }]; p.limiter = { ...(p.limiter || {}), auto: true }; A.D.vol = -20; A.D.dsp.on = true; await A.applyDSP(); A.applyVol(); });
    await pg.waitForTimeout(500);
    ok(await pg.evaluate(() => window.__app.HR) === 5, 'margine calcolato: +2 dB di livello e +3 dB di EQ = 5 dB');
    ok(await lastVol(pg) === -25, 'al motore arriva il volume abbassato del margine (−20 − 5 = ' + (await lastVol(pg)) + ')');
    await pg.evaluate(async () => { const A = window.__app; A.D.profile = 'music'; A.D.tone.music = { b: 6, t: 0, d: 0 }; await A.applyDSP(); A.applyVol(); });
    await pg.waitForTimeout(400);
    ok(await pg.evaluate(() => window.__app.HR) === 5 && await lastVol(pg) === -25, 'bassi del profilo a +6: medi e alti non si abbassano (margine sempre 5 dB)');
    await pg.evaluate(() => { window.__app.D.tone.music = { b: 0, t: 0, d: 0 }; });
    await pg.evaluate(async () => { const A = window.__app; A.curPreset().limiter.auto = false; await A.applyDSP(); A.applyVol(); });
    await pg.waitForTimeout(300);
    ok(await lastVol(pg) === -20, 'margine spento: volume come impostato');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5) Calibrazione completa con le misure finte (filtri, alti, esportazione nello slot)');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; });
    await pg.waitForTimeout(800);
    await pg.evaluate(() => { const c = window.__app.D.calib; c.arr = 'chair'; c.mode = 'peq'; c.bm = { on: true, xover: 80 }; window.__calGo('fil'); });
    await pg.waitForTimeout(6000);
    const note = await pg.evaluate(() => [...document.querySelectorAll('.note')].some(e => /Sopra gli 8 kHz la correzione è dolce/.test(e.innerText)));
    ok(note, 'nella pagina delle curve c\'è la nota sugli alti');
    const slot = pg.locator('[data-c="toslot"]').first();
    ok(await slot.count() === 1, 'c\'è il pulsante per salvare nello slot');
    if (await slot.count()) { await slot.click(); await pg.waitForTimeout(2500); }
    const P = await pg.evaluate(() => window.__app.curPreset());
    const peq = (P.ch[0] && P.ch[0].peq) || [];
    ok(peq.length > 0, `filtri PEQ salvati per la cassa sinistra (${peq.length})`);
    ok(peq.filter(f => f.f >= 5000).every(f => f.q <= 2 && f.g <= 3 && f.g >= -6), 'sopra i 5 kHz solo campane larghe, tra −6 e +3 dB');
    ok(peq.filter(f => f.g > 0).every(f => f.q <= 3), 'gli aumenti sono larghi (Q ≤ 3)');
    const cfg = await lastCfg(pg);
    ok(cfg && cfg.Ch && cfg.Ch[0].Peq.length === peq.filter(f => f.on !== false).length, 'i filtri salvati arrivano al motore');
    ok(errs.length === 0, 'nessun errore nella calibrazione: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5b) CamillaDSP: «Canali ingresso» si salva (bug 3.6.12)');
  {
    const { pg, errs } = await open('it');
    const v = await pg.evaluate(async () => { const s = document.createElement('select'); s.id = 'cInCh'; s.innerHTML = '<option>2</option><option>6</option><option>8</option>'; s.value = '6'; document.body.appendChild(s);
      s.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); s.remove(); return window.__app.D.cam.inCh; });
    ok(v === 6, 'scegliendo 6 canali in ingresso resta 6 (era ' + v + ')');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5c) Bassi per canale (come Dirac ART): calcolo al salvataggio nello slot');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    await pg.evaluate(() => { const c = window.__app.D.calib; c.arr = 'chair'; c.mode = 'peq'; c.bm = { on: true, xover: 80 }; window.__calGo('fil'); });
    await pg.waitForTimeout(6000);
    ok(await pg.locator('select[data-v="intens"]').count() === 1, 'c\'è «Intensità della correzione»');
    ok(!(await pg.evaluate(() => /Dirac|Audyssey/.test(document.body.innerText))), 'nella calibrazione non compaiono nomi di altri prodotti');
    const sf = await pg.evaluate(() => { const G = window.CinemaCal.GRID, pts = [{ f: 20, db: 0 }, { f: 20000, db: 0 }];
      const m = G.map(f => 6 * Math.exp(-((Math.log2(f / 2000)) ** 2) * 8) - 8 * Math.exp(-((Math.log2(f / 150)) ** 2) * 8));
      const o = window.__calSofter(m, pts, 0.5), at = f => G.findIndex(g => g >= f); return { hi: o[at(2000)], hi0: m[at(2000)], lo: o[at(150)], lo0: m[at(150)] }; });
    ok(sf.hi > sf.hi0 * 0.4 && sf.hi < sf.hi0 * 0.65 && Math.abs(sf.lo - sf.lo0) < 0.3, `intensità «Delicata»: il picco a 2 kHz va corretto a metà (${sf.hi0.toFixed(1)} → ${sf.hi.toFixed(1)} dB), il buco a 150 Hz resta intero (${sf.lo0.toFixed(1)} → ${sf.lo.toFixed(1)} dB)`);
    const sel = pg.locator('select[data-v="artmode"]');
    ok(await sel.count() === 1, 'c\'è la scelta «Come escono i bassi»');
    if (await sel.count()) { await sel.selectOption('perch'); await pg.waitForTimeout(800); }
    ok(await pg.evaluate(() => document.body.innerText.includes('45 ms')), 'la nota avvisa del ritardo di circa 45 ms');
    await pg.locator('[data-c="toslot"]').first().click(); await pg.waitForTimeout(30000);
    const r = await pg.evaluate(() => { const A = window.__app, P = A.curPreset(), c = A.D.calib, cfg = window.__cmds.filter(x => x.cmd === 'config').pop();
      return { msg: c.artMsg, art: !!P.artch, srcs: P.artch ? Object.keys(P.artch.taps).length : 0, cfgArt: !!(cfg && cfg.cfg.Art), nTaps: cfg && cfg.cfg.Art ? cfg.cfg.Art.Taps.filter(Boolean).length : 0, sup: cfg ? cfg.cfg.Sup.length : -1 }; });
    ok(r.art ? (r.cfgArt && r.nTaps === r.srcs && r.srcs >= 5 && r.sup === 0) : !!r.msg, 'bassi per canale: o i filtri di tutti i canali arrivano al motore, o un messaggio spiega perché no (' + JSON.stringify(r) + ')');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5d) Rumore rosa con il microfono in movimento');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#rta'; }); await pg.waitForTimeout(1500);
    const cb = pg.locator('input[data-r="pkmmm"]');
    ok(await cb.count() === 1, 'c\'è la scelta «Microfono in movimento»');
    if (await cb.count()) { await cb.check(); await pg.waitForTimeout(500); }
    ok(await pg.locator('select[data-r="pkms"]').count() === 1 && await pg.evaluate(() => /Misura con il microfono in movimento/.test(document.body.innerText)), 'con il microfono in movimento cambiano durata e pulsante');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5e) Importa: misure esportate e file progetto (bug 3.7.3: il progetto dava «File non valido»)');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#calibrazione'; }); await pg.waitForTimeout(800);
    const r = await pg.evaluate(async () => {
      const meas = JSON.parse(await (await fetch('/misure.json')).text()); meas.arr = 'bed1';
      const c = window.__app.D.calib; c.arr = 'chair'; window.__calGo('mis'); await new Promise(r => setTimeout(r, 800));
      const out = {};
      for (const [k, file] of [['progetto', { type: 'roomcurve-progetto', v: 1, calib: {}, misure: meas }], ['misure', meas]]) {
        window.cabina.openText = async () => ({ name: k + '.json', text: JSON.stringify(file) });
        const b = [...document.querySelectorAll('[data-c="import"]')][0]; if (!b) { out[k] = 'nessun pulsante'; continue; }
        b.click(); await new Promise(r => setTimeout(r, 1500));
        out[k] = { arr: c.arr, n: window.__calR() ? Object.keys(window.__calR().ch).length : 0 };
      }
      return out; });
    ok(r.progetto && r.progetto.arr === 'bed1' && r.progetto.n > 0, 'Importa accetta il file progetto e prende la disposizione delle misure (' + JSON.stringify(r.progetto) + ')');
    ok(r.misure && r.misure.n > 0, 'Importa accetta le misure esportate');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5f) Profili legati agli slot e pareggio del livello fra slot (idea di hansbkk)');
  {
    const { pg, errs } = await open('it');
    const r = await pg.evaluate(async () => {
      const A = window.__app, D = A.D, w = ms => new Promise(r => setTimeout(r, ms));
      const base = A.curPreset(), mk = (n, t) => { const p = JSON.parse(JSON.stringify(base)); p.id = 'slt' + n; p.name = 'Slot ' + n + ' · prova'; p.lvlTrim = t; D.dsp.presets.push(p); return p; };
      const a = mk(1, -2), b = mk(2, 1.5); D.calib.slots = [{ id: a.id, name: a.name }, { id: b.id, name: b.name }]; D.dsp.on = true;
      const click = sel => { const e = document.querySelector(sel); if (e) e.click(); return !!e; };
      location.hash = '#motore'; await w(600);
      click('[data-a="prof"][data-v="film"]'); await w(400);
      const box = document.getElementById('eProfSlot'); const hasBox = !!box;
      A.setPreset(a.id); if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); } await w(200);
      click('[data-a="prof"][data-v="music"]'); await w(200); A.setPreset(b.id); await w(200);
      click('[data-a="prof"][data-v="film"]'); await w(300); const afterFilm = D.dsp.cur;
      const trimA = A.slotTrim();
      click('[data-a="prof"][data-v="music"]'); await w(300); const afterMusic = D.dsp.cur, trimB = A.slotTrim();
      D.dsp.on = false; const trimOff = A.slotTrim(); D.dsp.on = true;
      location.hash = '#rta'; await w(800);
      const panel = /Pareggia il livello degli slot/.test(document.getElementById('rtaView')?.innerText || '');
      return { hasBox, afterFilm, afterMusic, trimA, trimB, trimOff, panel, ida: a.id, idb: b.id };
    });
    ok(r.hasBox, 'casella «Ogni profilo ricorda il suo slot» presente con 2 slot');
    ok(r.afterFilm === r.ida && r.afterMusic === r.idb, 'cambiando profilo si passa allo slot legato (' + r.afterFilm + ', ' + r.afterMusic + ')');
    ok(r.trimA === -2 && r.trimB === 1.5 && r.trimOff === 0, 'ritocco di livello dello slot applicato solo con «Dopo» (' + [r.trimA, r.trimB, r.trimOff] + ')');
    ok(r.panel, 'pagina RTA: riquadro «Pareggia il livello degli slot»');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5g) Novità dopo un aggiornamento da una versione vecchia: finestra entro lo schermo e chiudibile');
  {
    const { pg, errs } = await open('it');
    await pg.setViewportSize({ width: 1280, height: 600 });
    const r = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.__app.news('3.7.7', '3.0.9'); await w(300);
      const m = document.getElementById('mbox'), b = m.querySelector('[data-a="news-ok"]'), rb = b.getBoundingClientRect();
      const n = m.querySelectorAll('.newsl li').length, inView = rb.bottom <= innerHeight && rb.top >= 0, fits = m.getBoundingClientRect().height <= innerHeight;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await w(100);
      return { n, inView, fits, closed: document.getElementById('modal').hidden };
    });
    ok(r.n <= 8 && r.fits && r.inView, 'novità: al massimo 8 voci, finestra dentro lo schermo, «Ho capito» visibile (' + JSON.stringify(r) + ')');
    ok(r.closed, 'novità: Esc chiude la finestra');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5h) Novità della 3.8.1 tradotte in italiano, inglese e tedesco');
  for (const [lang, expected] of [['it', 'Traduzione tedesca migliorata'], ['en', 'Improved German translation'], ['de', 'Deutsche Übersetzung überarbeitet']]) {
    const { pg, errs } = await open(lang);
    const text = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.__app.news('3.8.1', '3.8.0'); await w(300);
      return document.getElementById('mbox').innerText;
    });
    ok(text.includes(expected), 'novità 3.8.1 tradotte in ' + lang);
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5i) Novità della 3.8.2 tradotte in italiano, inglese e tedesco');
  for (const [lang, expected] of [['it', 'DSP attivo e spento ora si distinguono davvero'], ['en', 'DSP on/off now works as expected'], ['de', 'DSP-Ein/Aus arbeitet jetzt wie erwartet']]) {
    const { pg, errs } = await open(lang);
    const text = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.__app.news('3.8.2', '3.8.1'); await w(300);
      return document.getElementById('mbox').innerText;
    });
    ok(text.includes(expected), 'novità 3.8.2 tradotte in ' + lang);
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5j) Novità della 3.8.3 e istruzioni Ollama nelle Opzioni, in italiano, inglese e tedesco');
  for (const [lang, newsText, optionsText] of [
    ['it', 'Ollama va scaricato e avviato separatamente', 'Scarica Ollama'],
    ['en', 'Ollama must be downloaded and started separately', 'Download Ollama'],
    ['de', 'Ollama muss separat heruntergeladen und gestartet werden', 'Ollama herunterladen']
  ]) {
    const { pg, errs } = await open(lang);
    const content = await pg.evaluate(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      window.__app.news('3.8.3', '3.8.2'); await w(300);
      return {
        news: document.getElementById('mbox').innerText,
        options: document.getElementById('v-impostazioni').innerText
      };
    });
    ok(content.news.includes(newsText), 'novità 3.8.3 tradotte in ' + lang);
    ok(content.options.includes(optionsText), 'download Ollama nelle Opzioni tradotto in ' + lang);
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('5k) DSP spento = bypass reale');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { window.__app.curPreset().ch[0].peq = [{ on: true, type: 'peaking', f: 100, g: -6, q: 1 }]; });
    await pg.locator('#bDsp').click(); await settle(pg);
    const off = await lastCfg(pg);
    await pg.locator('#bDsp').click(); await settle(pg);
    const active = await lastCfg(pg);
    ok(off.Bypass === true, 'il pulsante DSP in alto invia il bypass quando è spento');
    ok(active.Bypass === false && active.Ch[0].Peq.length === 1, 'il pulsante DSP in alto applica i filtri quando è acceso');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('6) Pagina DSP');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#dsp'; }); await pg.waitForTimeout(1500);
    ok(await pg.locator('#hrNote').count() === 1 && await pg.locator('#lmA').count() === 1, 'c\'è il margine automatico con la sua nota');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  console.log('7) Assistente IA locale: modelli, misure e modifiche confermate');
  {
    const { pg, errs } = await open('it');
    await pg.evaluate(() => { location.hash = '#assistente'; }); await pg.waitForTimeout(500);
    ok(await pg.locator('#aiModel option').count() === 2, 'tutti i modelli installati restano disponibili');
    ok((await pg.locator('#aiStatus').innerText()).includes('Connesso'), 'stato della connessione Ollama mostrato');
    ok((await pg.locator('#aiView').innerText()).includes('Ollama'), 'l’assistente indica chiaramente il motore locale richiesto');
    ok(await pg.locator('#aiModel').inputValue() === 'qwen3:4b', 'qwen3:4b viene preselezionato quando è installato');
    await pg.locator('#aiModel').selectOption('roomcurve-test');
    await pg.evaluate(() => window.__ai.refreshModels());
    ok(await pg.locator('#aiModel').inputValue() === 'roomcurve-test', 'la scelta manuale resta selezionata dopo l’aggiornamento');
    await pg.locator('[data-ai="quick"][data-mode="analyze"]').click(); await pg.waitForTimeout(250);
    const analysis = await pg.evaluate(() => {
      const call = window.__aiCalls[window.__aiCalls.length - 1];
      return { available: call && call.context.measurements && call.context.measurements.available,
        response: document.getElementById('aiMessages').innerText.includes('Risposta IA locale di prova.') };
    });
    ok(analysis.available, 'la richiesta di analisi include solo il riepilogo campionato delle misure locali');
    ok(analysis.response, 'la risposta del modello viene mostrata senza alterazioni');
    await pg.locator('#aiMessages [data-ai="copy"]').last().click();
    ok(await pg.evaluate(() => window.__clipboardText) === 'Risposta IA locale di prova.', 'la risposta dell’assistente può essere copiata negli appunti');
    await pg.evaluate(() => {
      window.__clipboardText = 'testo da incollare ';
      const field = document.getElementById('aiPrompt'); field.value = 'prima dopo'; field.setSelectionRange(6, 6);
    });
    await pg.locator('#aiView [data-ai="paste"]').click();
    const pastedValue = await pg.locator('#aiPrompt').inputValue();
    ok(pastedValue === 'prima testo da incollare dopo', `il testo dagli appunti si inserisce nella posizione del cursore (${JSON.stringify(pastedValue)})`);
    for (const [lang, copy, paste, recommended] of [
      ['en', 'Copy response', 'Paste from clipboard', 'Recommended: qwen3:4b'],
      ['de', 'Antwort kopieren', 'Aus Zwischenablage einfügen', 'Empfehlung: qwen3:4b']
    ]) {
      const localized = await open(lang);
      await localized.pg.evaluate(() => { location.hash = '#assistente'; }); await localized.pg.waitForTimeout(500);
      await localized.pg.locator('#aiView [data-ai="quick"]').first().click(); await localized.pg.waitForTimeout(250);
      const text = await localized.pg.locator('#aiView').innerText();
      ok(text.includes(copy) && text.includes(paste) && text.includes(recommended), `testi assistenza tradotti in ${lang}: ${text.slice(-240)}`);
      await localized.pg.close();
    }
    await pg.locator('#aiPrompt').fill('Proponi una modifica sicura.');
    await pg.locator('#aiSend').click(); await pg.waitForTimeout(250);
    const before = await pg.evaluate(() => window.__app.curPreset().ch[0].gain);
    ok(await pg.locator('#aiProposal [data-ai="apply"]').count() === 1 && before === 0, 'le modifiche appaiono come proposta e non si applicano da sole');
    await pg.locator('#aiProposal [data-ai="apply"]').click(); await pg.waitForTimeout(500);
    const after = await pg.evaluate(() => window.__app.curPreset().ch[0].gain);
    ok(after === -1, 'il livello cambia solo dopo la conferma esplicita');
    ok(errs.length === 0, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
    await pg.close();
  }

  await browser.close(); srv.close();
  console.log(`\n${n - fail}/${n} prove dell'interfaccia superate`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('NO: ' + (e && e.stack || e)); process.exit(1); });
