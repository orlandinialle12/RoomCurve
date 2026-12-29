// RoomCurve - prova: le levette di Volume › Suono arrivano al motore, restano salvate e tornano uguali riaprendo (segnalazione di Mauro Ottonello, 29-12-2026).
// Banco parametrico su impianto 2.0, correzione accesa e spenta. Uso: node test/ui-suono.js
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js'), DSP = require('../app/dsp.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) fail++; console.log((c ? '  ok  ' : '  NO  ') + m); };
(async () => {
  const srv = serve(fakeMeasurements()), base = `http://127.0.0.1:${srv.address().port}/index.html`, br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const mk = (id, name, peq) => { const p = { ...DSP.defPreset(), id, name, useFir: false, tetto: true, calib: { date: '2026-12-29T10:00:00Z', mode: 'peq', target: 'flat', fs: 48000, summary: {} } }; p.ch = p.ch.map((c, k) => k < 2 ? { ...c, peq } : c); return p; };
  const pq = [{ on: true, type: 'peaking', f: 66.6, g: 10.7, q: 1.23 }, { on: true, type: 'peaking', f: 108.5, g: -6.9, q: 3.3 }];
  const cfg0 = { eng: { outName: 'Scheda USB', inName: 'CABLE Input', mode: 'exclusive', modeSet: true }, vol: 6, profile: 'music', dsp: { layout: '2.0', on: true, cur: 'b2', presets: [mk('b1', 'Uno', pq.slice(1)), mk('b2', 'Due', pq)] }, calib: { slots: [{ id: 'b1', date: 'x' }, { id: 'b2', date: 'x' }, null, null] } };
  const apri = async cfg => { const pg = await br.newPage({ viewport: { width: 1820, height: 1100 } }); pg.on('pageerror', e => ok(false, 'errore ' + e.message)); await pg.addInitScript(c => { localStorage.setItem('rc-lang', 'it'); window.__noWzBoot = true; window.__disk = { cfg: JSON.stringify(c) }; }, cfg); await pg.goto(base); await pg.waitForTimeout(1300);
    await pg.evaluate(() => { const E = window.__app.E; E.running = true; E.ready = true; E.st = { running: true, input: { name: 'CABLE Input', ch: 2, rate: 48000 }, output: { name: 'Scheda USB', ch: 2, rate: 48000, mode: 'exclusive' } }; location.hash = '#sinottico'; });
    await pg.waitForTimeout(400); await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Suono'); if (b) b.click(); }); await pg.waitForTimeout(400); return pg; };
  const ult = pg => pg.evaluate(() => { const c = window.__cmds, g = c.filter(x => x.cmd === 'config').pop(), v = c.filter(x => x.cmd === 'volume').pop(); return { Fx: g && g.cfg.Fx, by: g && g.cfg.Bypass, db: v ? v.db : g && g.cfg.MasterDb }; });
  const muovi = async (pg, k, v) => { const e = pg.locator(`[data-stz="${k}"]`); if (!await e.isVisible()) return ok(false, k + ': levetta non visibile'); await pg.evaluate(() => { window.__cmds.length = 0; }); await e.fill(String(v)); await pg.waitForTimeout(350); return ult(pg); };
  const V = { bass: 60, width: 150, voice: 70, center: 0.4, phase: 30, align: -1, trimOn: -2, trimOff: -3 };
  let pg = await apri(cfg0);
  for (const on of [true, false]) {
    await pg.evaluate(async on => { const A = window.__app; A.D.stz = {}; A.D.dsp.on = on; await A.applyDSP(); A.applyVol(); }, on); await pg.waitForTimeout(300); const q = on ? 'correzione accesa' : 'correzione spenta', b = await ult(pg); ok(!b.Fx && b.by === !on, q + ': a riposo niente effetti');
    for (const [k, v, f, w] of [['bass', 60, 'Bass', .6], ['width', 0, 'Width', 0], ['width', 200, 'Width', 2], ['voice', 100, 'Voice', 1]]) { const r = await muovi(pg, k, v); ok(r && r.Fx && r.Fx[f] === w && Math.abs(r.db - b.db) < 1e-9, `${q}: ${k} a ${v} arriva al motore e il volume generale non scende (${(r.db - b.db).toFixed(1)} dB)`); await muovi(pg, k, k === 'width' ? 100 : 0); }
    { const r = await muovi(pg, on ? 'trimOn' : 'trimOff', -3); ok(Math.abs(r.db - b.db + 3) < 1e-9, `${q}: Livello a -3 dB abbassa di 3 dB`); await muovi(pg, on ? 'trimOn' : 'trimOff', 0); }
    { const r = await muovi(pg, 'phase', 30); ok(r.Fx && r.Fx.PhaseL && r.Fx.PhaseLatency === 1024, q + ': sfasamento'); await muovi(pg, 'phase', 0); }
  }
  // salvate, e uguali riaprendo e tornando sul banco
  await pg.evaluate(async () => { window.__app.D.dsp.on = true; await window.__app.applyDSP(); }); for (const [k, v] of Object.entries(V)) await muovi(pg, k, v); await pg.waitForTimeout(900);
  const disco = await pg.evaluate(() => JSON.parse(JSON.stringify(window.__app.D))); ok(Object.entries(V).every(([k, v]) => disco.stz[k] === v), 'valori salvati: ' + JSON.stringify(disco.stz));
  await pg.evaluate(async () => { const A = window.__app; A.setPreset ? A.setPreset('b1') : 0; }); await pg.close();
  pg = await apri(disco); const vis = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-stz]')].map(e => [e.dataset.stz, +e.value]))); ok(Object.entries(V).every(([k, v]) => Math.abs(vis[k] - v) < 1e-6), 'riaperto: levette dove erano'); await pg.evaluate(() => window.__app.applyDSP()); await pg.waitForTimeout(300); const r = await ult(pg); ok(r.Fx && r.Fx.Bass === .6 && r.Fx.Width === 1.5 && r.Fx.Voice === .7, 'riaperto: il motore riceve gli stessi effetti');
  // in misura e nelle prove niente effetti
  await pg.evaluate(async () => { const A = window.__app; A.E.measuring = true; await A.applyDSP(); }); await pg.waitForTimeout(200); ok(!(await ult(pg)).Fx, 'durante la misura: niente effetti'); await pg.evaluate(async () => { const A = window.__app; A.E.measuring = false; await A.applyDSP(); }); if (process.env.FOTO) await pg.screenshot({ path: process.env.FOTO + '/suono.png' });
  await pg.click('[data-a="stz-reset"]'); await pg.waitForTimeout(400); ok(!(await ult(pg)).Fx, 'Azzera: tutto come prima');
  await br.close(); srv.close(); console.log(`\nregolazioni del suono: ${n - fail}/${n} prove superate`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('NO: ' + (e && e.stack || e)); process.exit(1); });
