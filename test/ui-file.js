// RoomCurve - prova: un file rovinato, tronco, troppo grande o sbagliato non blocca mai il programma e non cambia niente; un file buono si apre senza congelare la finestra;
// dopo un blocco RoomCurve dice cosa stava facendo e fa ripartire. Apre il vero programma in un browser senza finestra. Uso: node test/ui-file.js
const { chromium } = require('playwright'), { fakeMeasurements, serve } = require('./ui-comune.js');
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('  NO  ' + m); } };
(async () => {
  const MIS = fakeMeasurements(), srv = serve(MIS), base = `http://127.0.0.1:${srv.address().port}/index.html`;
  const br = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const apri = async (prima) => {
    const pg = await br.newPage({ viewport: { width: 1500, height: 900 } }), errs = []; pg.on('pageerror', e => errs.push(String(e.stack || e)));
    await pg.addInitScript(() => { localStorage.setItem('rc-lang', 'it'); window.__wz = true; window.__disk = { cfg: JSON.stringify({ eng: { outName: 'Scheda USB' }, dsp: { layout: '5.1' }, calib: { step: 'mis', arr: 'chair', mics: [{ deviceId: 'm1', label: 'Microfono di misura', pts: [[20, 0], [20000, 0]], file: 'mic.txt' }] }, ui: 'expert', seenUi: true, news: '99.0.0' }) }; });
    if (prima) await pg.addInitScript(prima.f, prima.a); await pg.goto(base); await pg.waitForTimeout(1500); await pg.evaluate(() => { const m = document.getElementById('modal'); if (!m.classList.contains('fermo')) m.hidden = true; }); return { pg, errs };
  };
  const fermo = pg => pg.waitForFunction(() => !window.RCLavoro.attivo, null, { timeout: 120000 });
  // quello che non deve cambiare: banchi, impostazioni del suono e misure salvate
  const stato = pg => pg.evaluate(() => JSON.stringify([window.__app.D.dsp, window.__app.D.calib.arr, window.__app.D.calib.slots || null, window.__blobs['misure.json'] || null]));
  // preme il pulsante vero con il file dato e misura quanto resta ferma la finestra
  const premi = (pg, sel, nome, testo) => pg.evaluate(async ([sel, nome, testo]) => {
    window.cabina.openText = async () => ({ name: nome, text: testo }); let max = 0, t = performance.now(), gira = true; const giro = () => { const o = performance.now(); max = Math.max(max, o - t); t = o; if (gira) setTimeout(giro, 10); }; giro();
    const b = document.querySelector(sel); if (!b) return { no: 'pulsante ' + sel }; b.click(); await new Promise(r => setTimeout(r, 150)); const T0 = Date.now(); while (window.RCLavoro.attivo && Date.now() - T0 < 120000) await new Promise(r => setTimeout(r, 40)); await new Promise(r => setTimeout(r, 200)); gira = false;
    const l = document.querySelector('#lavoro'); return { max: Math.round(max), cls: l && !l.hidden ? l.className : '', t: l && !l.hidden ? l.innerText.replace(/\s+/g, ' ') : '', vista: document.querySelector('main .view.cur').innerText.length }; }, [sel, nome, testo]);

  const J = () => JSON.parse(MIS), rotto = f => { const m = J(); f(m); return JSON.stringify(m); };
  const CATTIVI = {
    'tronco a metà': MIS.slice(0, MIS.length >> 1), 'vuoto': '', 'non è JSON': 'ciao', 'un altro tipo di file': JSON.stringify({ type: 'altro', v: 1 }),
    'un punto senza casse': rotto(m => { delete m.positions[1].ch; }), 'una curva mancante': rotto(m => { m.positions[2].ch[0].mag = null; }), 'una curva corta': rotto(m => { m.positions[0].ch[1].mag.length = 20; }),
    'canale che non esiste': rotto(m => { m.positions[0].ch[77] = m.positions[0].ch[0]; }), 'numeri impossibili': MIS.replace(/"mag":\[(-?[\d.]+)/, '"mag":[1e999'), 'testo al posto dei numeri': MIS.replace(/"mag":\[(-?[\d.]+)/, '"mag":["boh"'),
    'frequenza di campionamento assurda': rotto(m => { m.fs = -5; }), 'versione del futuro': rotto(m => { m.v = 99; })
  };

  console.log('File di misure rovinati: errore chiaro, niente cambia, il programma resta vivo');
  { const { pg, errs } = await apri(); await pg.evaluate(() => { location.hash = '#calibrazione'; window.__calGo('fil'); }); await pg.waitForTimeout(4000); await pg.evaluate(() => window.__calGo('esp')); await pg.waitForTimeout(600); await pg.click('#avanti .wznext'); await pg.waitForTimeout(3500);
    ok(await pg.evaluate(() => window.__app.savedSlots().length) === 1, 'c\'è una calibrazione buona da proteggere'); await pg.evaluate(() => window.__calGo('mis')); await pg.waitForTimeout(900); const s0 = await stato(pg);
    for (const k in CATTIVI) { const r = await premi(pg, '[data-c="import"]', 'prova.json', CATTIVI[k]); ok(/err/.test(r.cls) && /RC-FILE-\d\d/.test(r.t), `${k}: dice cosa non va, con il codice: ${JSON.stringify(r).slice(0, 220)}`); ok(r.vista > 200, `${k}: la pagina c'è ancora`); ok(await stato(pg) === s0, `${k}: calibrazione e misure di prima intatte`); await pg.evaluate(() => { const x = document.querySelector('#lavoro [data-lv="x"]'); if (x) x.click(); }); }
    ok(!errs.length, 'nessun errore del programma ' + errs.slice(0, 2).join(' | '));

    console.log('File buoni: si aprono, la finestra non si congela, e si torna indietro');
    const nuovo = JSON.stringify({ type: 'roomcurve-progetto', v: 1, calib: {}, misure: rotto(m => { m.arr = 'bed1'; m.positions.length = 5; }) && JSON.parse(rotto(m => { m.arr = 'bed1'; m.positions.length = 5; })) });
    const r = await premi(pg, '[data-c="import"]', 'progetto.json', nuovo); ok(!/err/.test(r.cls) && await pg.evaluate(() => window.__app.D.calib.arr) === 'bed1', 'un progetto buono si apre: ' + JSON.stringify(r).slice(0, 200)); ok(r.max < 2500, 'mentre lo legge la finestra risponde (fermata più lunga ' + r.max + ' ms)');
    ok(await pg.evaluate(() => !!window.__blobs['misure-prima.json']), 'le misure di prima sono in una copia di sicurezza'); await pg.evaluate(() => window.__calGo('mis')); await pg.waitForTimeout(700);
    { const b = pg.locator('[data-c="fileann"]').first(); ok(await b.count() === 1, 'c\'è «Rimetti le misure di prima»'); if (await b.count()) { await pg.evaluate(() => document.querySelector('[data-c="fileann"]').click()); await fermo(pg); await pg.waitForTimeout(1500); ok(JSON.parse(await pg.evaluate(() => window.__blobs['misure.json'])).positions.length === 9, 'e tornano i 9 punti di prima'); } }

    console.log('Annulla a metà: niente cambia');
    const s1 = await stato(pg); await pg.evaluate(() => { window.cabina.openText = async () => ({ name: 'grande.json', text: window.__grande }); }); await pg.evaluate(t => { window.__grande = t; }, nuovo);
    const an = await pg.evaluate(async () => { document.querySelector('[data-c="import"]').click(); for (let i = 0; i < 400; i++) { const b = [...document.querySelectorAll('#lavoro button')].find(b => /^Annulla/.test(b.textContent)); if (b) { b.click(); return true; } await new Promise(r => setTimeout(r, 5)); } return false; }); await fermo(pg); await pg.waitForTimeout(400);
    ok(an, 'mentre legge c\'è il pulsante Annulla'); ok(await stato(pg) === s1, 'annullato: misure e calibrazione come prima');

    console.log('Preset e configurazione rovinati');
    await pg.evaluate(() => window.__calGo('esp')); await pg.waitForTimeout(900); const s2 = await stato(pg);
    for (const [sel, nome] of [['[data-a="pr-imp"]', 'preset.roomcurve'], ['[data-a="cfg-imp"]', 'configurazione.json']]) for (const [k, t] of [['tronco', '{"type":"roomcurve-preset","v":1,"pre'], ['vuoto', ''], ['di un altro programma', '{"a":1}'], ['numeri impossibili', '{"type":"roomcurve-preset","v":1,"layout":"5.1","preset":{"name":"x","ch":[{"gain":1e999}]}}']]) {
      const r = await premi(pg, sel, nome, t); ok(/err/.test(r.cls) && /RC-FILE-\d\d/.test(r.t), `${nome} ${k}: errore chiaro ${JSON.stringify(r).slice(0, 200)}`); ok(await stato(pg) === s2, `${nome} ${k}: niente è cambiato`); await pg.evaluate(() => { const x = document.querySelector('#lavoro [data-lv="x"]'); if (x) x.click(); }); }
    ok(!errs.length, 'nessun errore del programma ' + errs.slice(0, 2).join(' | ')); await pg.close(); }

  console.log('Misure già rovinate sul disco (salvate da una versione vecchia): il programma si apre e si riparte');
  { const { pg } = await apri({ f: t => { window.__disk.blobs = { 'misure.json': t }; }, a: CATTIVI['un punto senza casse'] }); await pg.evaluate(() => { location.hash = '#calibrazione'; window.__calGo('mis'); }); await pg.waitForTimeout(2500);
    ok(await pg.evaluate(() => document.querySelector('#calView').innerText.length) > 200, 'la pagina Misura non è vuota'); await pg.evaluate(() => { location.hash = '#impostazioni'; }); await pg.waitForTimeout(500); ok(await pg.isVisible('#sLang'), 'e le altre pagine funzionano'); await pg.close(); }

  console.log('Dopo un blocco: cosa stava facendo e quattro pulsanti');
  { const { pg, errs } = await apri({ f: () => { let c; Object.defineProperty(window, 'cabina', { configurable: true, get: () => c, set: v => { v.ultimoBlocco = async () => ({ cosa: 'Sto leggendo le misure…', cod: 'RC-BLO-01', file: { tipo: 'misure', est: 'json', byte: 123456 }, quando: '2026-12-28T20:00:00Z' }); v.saveText = async (n, t) => { window.__salvato = [n, t]; return 'C:/x'; }; c = v; } }); }, a: 0 });
    const t = await pg.innerText('#mbox'); ok(/si è bloccato/.test(t) && /leggendo le misure/.test(t) && /RC-BLO-01/.test(t), 'dice cosa stava facendo e il codice: ' + t.replace(/\s+/g, ' ').slice(0, 200));
    ok(await pg.evaluate(() => ['senza', 'copia', 'pacco', 'aiuto'].every(k => document.querySelector(`#mbox [data-rd="${k}"]`))), 'i quattro pulsanti ci sono');
    await pg.click('[data-rd="copia"]'); await pg.waitForTimeout(300); const cp = await pg.evaluate(() => window.__clipboardText || ''); ok(/RC-BLO-01/.test(cp) && !/C:\\Users|\/home\//.test(cp), 'Copia errore: testo con il codice, senza nomi di cartelle');
    await pg.click('[data-rd="pacco"]'); await pg.waitForTimeout(600); const pk = await pg.evaluate(() => (window.__salvato || [])[1] || ''); ok(/RC-BLO-01/.test(pk) && /99\.0\.0/.test(pk), 'Salva pacchetto debug: un file con errore e versione'); ok(!/password|"ir"|"mag"/i.test(pk.replace(/niente password/gi, '')), 'nel pacchetto niente password e niente misure');
    await pg.click('[data-rd="senza"]'); await pg.waitForTimeout(1200); ok(await pg.evaluate(() => document.querySelector('#modal').hidden), 'Riapri senza caricare il file: si entra nel programma'); await pg.evaluate(() => { location.hash = '#calibrazione'; window.__calGo('mis'); }); await pg.waitForTimeout(900); ok(await pg.evaluate(() => document.querySelector('#calView').innerText.length) > 200, 'e la pagina Misura c\'è'); ok(!errs.length, errs.slice(0, 2).join(' | ')); await pg.close(); }

  await br.close(); srv.close(); console.log(`\nFile rovinati e ripartenza: ${n - fail}/${n} prove superate`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
