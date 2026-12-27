// RoomCurve - prova nel programma vero: protezioni sopra i 2 dB anche senza sblocco, avviso dell'arrivo del sub, cassa senza bassi, dati nel file d'aiuto. Uso: node test/ui-protezioni.js
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js'), CAL = require('../app/calmath.js'), DSP = require('../app/dsp.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('  NO  ' + m); } };
// la stessa stanza con il sub che al punto 3 arriva prima piano e poi forte, e con la destra senza niente sotto 1 kHz
// una stanza a cui mancano davvero i bassi: avvallamenti larghi a 35 Hz nel sub e a 160 Hz nelle casse
const M0 = JSON.parse(fakeMeasurements()); for (const p of M0.positions) for (const k in p.ch) { const d = DSP.peqResponse([{ on: true, type: 'peaking', f: +k === 3 ? 35 : 160, q: .8, g: -11 }], CAL.GRID, M0.fs); p.ch[k].mag = p.ch[k].mag.map((v, i) => v + d[i]); }
const M1 = JSON.parse(JSON.stringify(M0)), fs = M0.fs;
{ const x = CAL.irDec(M1.positions[2].ch[3].ir), d = Math.round(fs * 0.02), y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = 0.45 * x[i] + (i >= d ? x[i - d] : 0); M1.positions[2].ch[3].ir = CAL.irEnc(y); }
(async () => {
  const srv = serve(JSON.stringify(M0)), base = `http://127.0.0.1:${srv.address().port}/index.html`;
  const br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const open = async (lang, ui, calib) => { const pg = await br.newPage({ viewport: { width: 1600, height: 1000 } }), errs = []; pg.on('pageerror', e => errs.push(String(e.stack || e)));
    await pg.addInitScript(o => { localStorage.setItem('rc-lang', o.lang); window.__noWzBoot = true; window.__startView = 'sinottico'; window.__disk = { cfg: JSON.stringify({ ui: o.ui, seenUi: true, news: '99.0.0', eng: { outName: 'Scheda USB', mode: 'exclusive', modeSet: true }, dsp: { layout: '5.1' }, calib: { mics: [{ deviceId: '', label: 'Microfono' }], step: 'fil', arr: 'chair', bm: { on: true, xover: 80 }, ...o.calib } }) }; }, { lang, ui, calib });
    await pg.goto(base); await pg.waitForTimeout(900); await pg.evaluate(async () => { location.hash = '#calibrazione'; await new Promise(r => setTimeout(r, 900)); }); return { pg, errs }; };
  const look = (pg, set = {}) => pg.evaluate(async set => { const A = window.__app, W = ms => new Promise(r => setTimeout(r, ms)), C = A.D.calib, G = window.CinemaCal.GRID, at = f => G.findIndex(x => x >= f);
    window.__calGo('fil'); await W(600);
    const dt = document.querySelector('#calView [data-c="det"][aria-expanded="false"]'); if (dt && Object.keys(set).length && !set.intens) { dt.click(); await W(700); }
    // come un utente: si scrive nel campo o si sceglie nella tendina
    for (const [k, v] of Object.entries(set)) { const e = document.querySelector(`#calView [data-v="${k}"]`); if (e) { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); await W(900); const si = document.querySelector('#modal:not([hidden]) [data-c="bigon"]'); if (si) { window.__avviso = document.getElementById('mbox').innerText; si.click(); await W(900); } } else if (k === 'intens') { C.intensity = v; window.__calR(true); window.__calRefresh(); await W(700); } else throw Error('manca ' + k); }
    const r = window.__calR(); const txt = document.querySelector('#calView').innerText + ' ' + [...document.querySelectorAll('#calView .bigb')].map(e => e.textContent).join(' '); window.__calGo('esp'); await W(400);
    const max = Math.max(...Object.values(r.ch).flatMap(x => x.corr || [])), low = Math.max(...Object.values(r.ch).map(x => Math.max(...(x.corr || [0]).slice(0, at(50))))), delays = Object.values(r.ch).map(x => x.delay).join();
    const c0 = window.__cmds.length, b = document.querySelector('#calView [data-c="toslot"][data-i="0"],#avanti [data-c="toslot"]') || document.querySelector('#avanti button'); if (b) { b.click(); await W(2500); }
    const p = A.curPreset(); return { max, low, delays, txt, safe: p.safeBoost === true, hr: A.HR, saved: !!b, warn: r.warn, avviso: window.__avviso || '', big: !!C.bigBoost }; }, set);
  const R = {};
  for (const [k, lang, ui, c] of [['serie', 'it', 'expert', {}], ['nove', 'it', 'expert', { mb: 9 }], ['decisa', 'it', 'expert', { intens: 'strong' }], ['noveEN', 'en', 'expert', { mb: 9 }], ['noveDE', 'de', 'expert', { mb: 9 }]]) { const { pg, errs } = await open(lang, ui, {}); R[k] = await look(pg, c); ok(!errs.length, k + ': nessun errore ' + errs[0]); if (process.env.FOTO) await pg.screenshot({ path: process.env.FOTO + '/' + k + '.png' });
    console.log(k.padEnd(8), 'aumento massimo', R[k].max.toFixed(2), 'sotto i 50 Hz', R[k].low.toFixed(2), 'slot protetto', R[k].safe, 'volume abbassato di', R[k].hr, 'salvato', R[k].saved); await pg.close(); }
  ok(R.serie.max <= 2.01 && !R.serie.safe && !R.serie.hr && !/Protezioni attive/.test(R.serie.txt), 'di serie (2 dB): tutto come prima, volume compreso');
  ok(R.nove.low <= 3.01 && R.nove.safe && R.nove.hr > 0 && R.nove.big && /Parti a volume basso/.test(R.nove.avviso) && /parti a volume basso\. Usati davvero.*Il volume più alto possibile/s.test(R.nove.txt) && !R.decisa.big && !R.decisa.avviso, 'Aumento max 9: prima l\'avviso, poi bassi profondi entro 3 dB, volume che scende e scritta; fino a 6 dB nessun avviso');
  ok(/highest (possible )?volume/i.test(R.noveEN.txt) && !/Protezioni attive|Usati|Limiti/.test(R.noveEN.txt) && /höchste/i.test(R.noveDE.txt) && !/Protezioni attive|Usati|Limiti:/.test(R.noveDE.txt), 'la scritta è tradotta in inglese e tedesco');
  for (const [lang, ui, re] of [['it', 'expert', /Arrivo del sub dubbio \(punto 3: /], ['it', 'expert', /Arrivo del sub dubbio \(punto 3: /], ['en', 'expert', /Uncertain subwoofer arrival \(point 3: /], ['de', 'expert', /Ankunft des Subwoofers unsicher \(Punkt 3: /]]) { const { pg, errs } = await open(lang, ui, {});
    const a = await look(pg); await pg.evaluate(m => window.__calSetM(m), M1); const b = await look(pg); ok(!re.test(a.txt) && re.test(b.txt), `${lang} ${ui}: avviso del sub solo quando serve: ${(b.txt.match(/.{0,60}(\(pun|\(poi|\(Pun).{0,60}/i) || [b.txt.slice(0, 300)])[0]}`); ok(a.delays === b.delays, `${ui}: l'avviso non cambia i ritardi ${a.delays} / ${b.delays}`); ok(!errs.length, 'nessun errore ' + errs[0]);
    if (lang === 'it' && ui === 'expert') { const h = await pg.evaluate(() => window.RCBandText(window.__calM())); ok(h.length === 55 && /30-80 Hz/.test(h[0]), 'file d\'aiuto: una riga leggibile per ogni punto e cassa (' + h.length + ')'); }
    await pg.close(); }
  console.log(`Protezioni e avvisi: ${n - fail}/${n} prove superate`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
