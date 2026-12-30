// RoomCurve - prove della pagina «Correzione della cassa»: apre il vero programma in un browser senza finestra, con il motore finto,
// carica misure inventate (test/speakerfir-ref.js) e controlla cosa arriva al motore, gli avvisi e le misure della stanza.
// Uso: node test/ui-speakerfir.js [cartella per le schermate]   (serve playwright; Chrome di sistema: CHROME_PATH=…)
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const SF = require('../app/speakerfir.js'), REF = require('./speakerfir-ref.js'), APP = path.join(__dirname, '..', 'app'), SHOTS = process.argv[2];
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('  NO  ' + msg); } };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: ${(+a).toFixed(3)} invece di ${(+b).toFixed(3)} (±${tol})`);
const cal = REF.cal.map(p => p.join(' ')).join('\n') + '\n' + Array.from({ length: 12 }, (_, i) => `${9000 + i * 1000} ${(2 - i * 0.3125).toFixed(4)}`).join('\n');   // il file vuole almeno 10 righe
const room = { id: 'stanza1', name: 'Salotto', useFir: false, calib: { date: '2026-01-01T10:00:00Z', fs: 48000 }, ch: [{ gain: -1 }, { gain: -2 }] };

const STUB = `<script>
window.__cmds=[];window.__blobs=JSON.parse(localStorage.getItem('t-blobs')||'{}');window.__cfg=localStorage.getItem('t-cfg');window.__bundles=[];
window.cabina={engine:async o=>{window.__cmds.push(JSON.parse(JSON.stringify(o)));return true},
 loadCfg:async()=>window.__cfg||JSON.stringify(window.__cfg0),saveCfg:async t=>{localStorage.setItem('t-cfg',t);return true},
 saveBlob:async(n,t)=>{window.__blobs[n]=t;localStorage.setItem('t-blobs',JSON.stringify(window.__blobs));return true},loadBlob:async n=>window.__blobs[n]??null,
 saveText:async()=>true,openText:async()=>window.__text||null,openWavs:async()=>window.__wavs||[],openMdat:async()=>null,saveBundle:async b=>{window.__bundles.push(b);return 'cartella'},
 log:async()=>{},openLogs:async()=>{},setLogin:async()=>{},getLogin:async()=>false,clipboardReadText:async()=>'',clipboardWriteText:async()=>true,
 appInfo:async()=>({version:'99.0.0',platform:'win32',arch:'x64',data:'x',engine:true}),openSound:async()=>{},openSoundCpl:async()=>{},openUrl:async()=>{},quit:async()=>{},
 importCinema:async()=>({ok:false}),on:()=>{},remoteSet:async()=>({ok:true}),remoteState:()=>{},updateReady:async()=>null,updateDownload:async()=>({ok:false}),updateInstall:async()=>({ok:false}),readLogs:async()=>[]};
</script>`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(APP, u === '/' ? 'index.html' : u); if (!f.startsWith(APP) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f); if (/index\.html$/.test(f)) b = Buffer.from(b.toString().replace('<script src="i18n-de.js">', STUB + '<script src="i18n-de.js">'));
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b);
}).listen(0);
const cfg0 = x => ({ eng: { outName: 'Scheda USB', mode: 'exclusive', modeSet: true }, dsp: { layout: '5.1', on: true, cur: room.id, presets: [room] }, calib: { step: 'imp', classic: true, slots: [{ id: room.id, name: room.name, date: room.calib.date }, null, null], ...(x && x.calib) },
  vol: -20, ui: 'expert', why: true, seenUi: true, news: '99.0.0', seenVer: '99.0.0', guide: { on: false }, ...(x && x.top) });

(async () => {
  const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const host = `http://127.0.0.1:${srv.address().port}/`, W = ms => new Promise(r => setTimeout(r, ms));
  const open = async (lang, x) => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }), pg = await ctx.newPage(), errs = []; pg.setDefaultTimeout(15000); pg.setDefaultNavigationTimeout(45000);
    pg.on('pageerror', e => errs.push(String(e.stack || e))); pg.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()); });
    await pg.route(u => !u.href.startsWith(host), r => r.fulfill({ status: 404, body: '{}' }));
    await pg.addInitScript(({ l, c }) => { localStorage.setItem('rc-lang', l); window.__cfg0 = c; window.__noWzBoot = true; window.__keepHash = true; window.__noTabs = true; /* pannelli tutti aperti: le schede si provano in ui-strada.js */ }, { l: lang, c: cfg0(x) });
    await pg.addLocatorHandler(pg.locator('#lavoro.ok .lvt'), async () => { await pg.locator('#lavoro.ok .lvt').click(); });   // con i caratteri larghi «Fatto» può coprire un pulsante: si chiude toccandolo, come fa una persona
    await pg.goto(host + 'index.html#cassa'); await pg.waitForTimeout(900);
    return { pg, errs, ctx };
  };
  const cfgOf = pg => pg.evaluate(async () => { await window.__app.applyDSP(); return window.__cmds.filter(x => x.cmd === 'config').pop().cfg; });
  const volOf = pg => pg.evaluate(() => { window.__app.applyVol(); return window.__cmds.filter(x => x.cmd === 'volume').pop().db; });
  const dec = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
  // due casse inventate: la destra è la stessa a metà volume e girata di polarità
  const loadTwo = async (pg, o) => {
    await pg.evaluate(({ s, cal }) => { const b = ab => { const u = new Uint8Array(ab); let t = ''; for (const v of u) t += String.fromCharCode(v); return btoa(t); }, E = window.RCRew.wavEncode;
      window.__wavs = [{ name: 'Sinistra.wav', b64: b(E([Float32Array.from(s)], 48000)) }, { name: 'Destra.wav', b64: b(E([Float32Array.from(s, v => -v / 2)], 48000)) }]; window.__text = { name: 'microfono 0 gradi.txt', text: cal }; }, { s: Array.from(REF.signal(48000)), cal });
    await pg.click('#spkView [data-s="wav"]'); await pg.waitForSelector('#spkSel-0');
    if (!o || !o.noMic) { await pg.click('#spkView [data-s="mic"]'); await pg.waitForTimeout(150); }
    for (const [i, v] of [['Dist', 1], ['Hs', 0.95], ['Hm', 1]]) { await pg.fill('#spk' + i, String(v)); await pg.dispatchEvent('#spk' + i, 'change'); }
    await pg.waitForTimeout(500);
  };
  const T = SF.floorDelay(0.95, 1, 1), want = SF.design(REF.signal(48000), 48000, { delay: T, cal: REF.cal.concat(Array.from({ length: 12 }, (_, i) => [9000 + i * 1000, 2 - i * 0.3125])).sort((a, b) => a[0] - b[0]) });
  const banner = pg => pg.evaluate(() => { const b = document.querySelector('#spkWarn'); return b && !b.hidden && b.offsetHeight > 0 ? b.innerText : ''; });

  const main = async () => {
    console.log('Pagina «Correzione della cassa»: dal file al motore');
    const { pg, errs } = await open('it'), off = await cfgOf(pg), vol0 = await volOf(pg);
    ok(!/"Spk"/.test(JSON.stringify(off)), 'di serie spenta: il motore non riceve nessun filtro della cassa');
    ok(await banner(pg) === '', 'di serie: nessun avviso');
    ok(await pg.evaluate(() => document.querySelector('#v-cassa').classList.contains('cur') && !document.querySelector('#strada a[href="#cassa"]') && /Salta/.test(document.querySelector('#avanti').textContent)), 'la pagina è dentro Misura, non nel menu, e «Salta» è sempre in vista');
    ok(/sperimentale/i.test(await pg.innerText('#spkView')), 'dice che è sperimentale'); await shot(pg, '1-vuota');
    ok(await pg.isDisabled('#spkView [data-s="save"]'), 'senza misure non si può salvare');
    await loadTwo(pg);
    ok(await pg.inputValue('#spkSel-0') === '0' && await pg.inputValue('#spkSel-1') === '1', 'sinistra e destra riconosciute dal nome');
    ok(await pg.evaluate(() => [...document.querySelectorAll('#spkView select[id^="spkSel-"]')].map(e => e.id).join()) === 'spkSel-0,spkSel-1,spkSel-2,spkSel-4,spkSel-5', 'una riga per ogni cassa dell\'impianto, senza il sub');
    const sum = await pg.innerText('#spkView'); ok(sum.includes('3,47 ms') && sum.includes('576 Hz'), 'dice quando arriva il rimbalzo e da che frequenza vale');
    ok(/calcolat/i.test(await pg.innerText('#spkRes')) && !/misurato dopo/i.test(sum), 'il risultato è detto «calcolato»'); await shot(pg, '2-risultato');
    ok(!/"Spk"/.test(JSON.stringify(await cfgOf(pg))), 'prima di salvare non arriva niente al motore');
    await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(500);
    const on = await cfgOf(pg), L = dec(on.Ch[0].Spk), R = dec(on.Ch[1].Spk);
    ok(L.length === 8192 && L.every((v, i) => Math.abs(v - want.fir[i]) < 1e-5), 'al motore arriva proprio il filtro calcolato');
    ok(R.every((v, i) => Math.abs(v - L[i]) < 1e-5), 'la destra, uguale ma più bassa e girata, ha lo stesso filtro');
    ok(!on.Ch.some((c, k) => k > 1 && c.Spk), 'le casse senza misura non hanno filtro');
    { const a = JSON.parse(JSON.stringify(on)); a.Ch.forEach(c => delete c.Spk); a.MasterDb = off.MasterDb; ok(JSON.stringify(a) === JSON.stringify(off), 'acceso cambia solo il filtro della cassa e il volume'); }
    const hr = SF.headroom({ 0: want }); ok(hr > 0, 'la prova ha un aumento'); near(await volOf(pg), vol0 - hr, 0.001, 'il volume scende di quanto il filtro alza al massimo'); near(on.MasterDb, vol0 - hr, 0.001, 'anche nella configurazione');

    console.log('Avviso: la stanza è stata misurata senza');
    let b = await banner(pg); ok(/rimisura/i.test(b) && b.includes('Salotto') && /senza/.test(b), 'avviso con il nome dello slot e cosa fare: ' + b.replace(/\n/g, ' · ')); await shot(pg, '3-avviso');
    for (const h of ['motore', 'sinottico', 'calibrazione', 'impostazioni']) { await pg.evaluate(x => { location.hash = x; }, h); await pg.waitForTimeout(250); ok((await banner(pg)).includes('Salotto'), 'avviso visibile anche in ' + h); }
    ok(await pg.evaluate(() => { const r = document.querySelector('#spkWarn').getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight; }), 'avviso in vista senza scorrere'); await shot(pg, '4-avviso-altrove');
    // misura e «Prima»: il filtro resta
    { const c = await pg.evaluate(async () => { const A = window.__app; A.stopAll(); await A.applyDSP(); const c = window.__cmds.filter(x => x.cmd === 'config').pop().cfg; A.measureEnd(); await A.applyDSP(); return c; }); ok(c.Bypass && c.Ch[0].Spk === on.Ch[0].Spk, 'durante la misura della stanza il filtro resta acceso'); }
    { const c = await pg.evaluate(async () => { const A = window.__app; A.D.dsp.on = false; await A.applyDSP(); const c = window.__cmds.filter(x => x.cmd === 'config').pop().cfg; A.D.dsp.on = true; await A.applyDSP(); return c; }); ok(c.Bypass && c.Ch[0].Spk === on.Ch[0].Spk, 'anche in «Prima» il filtro resta'); }
    // spegnere dall'avviso = tutto come prima
    await pg.click('#spkWarn [data-a="spk-off"]'); await pg.waitForTimeout(400);
    ok(await banner(pg) === '' && JSON.stringify(await cfgOf(pg)) === JSON.stringify(off), 'spento: avviso sparito e configurazione identica a prima'); near(await volOf(pg), vol0, 1e-9, 'spento: volume di prima');
    // slot misurato con questo filtro
    await pg.evaluate(async () => { const A = window.__app; A.curPreset().spk = A.D.spk.id; A.renderStatus(); }); b = await banner(pg); ok(/rimisura/i.test(b) && /spenta/.test(b), 'slot misurato con il filtro, ora spento: avviso');
    await pg.click('#spkWarn [data-a="spk-on"]'); await pg.waitForTimeout(400); ok(await banner(pg) === '' && (await cfgOf(pg)).Ch[0].Spk === on.Ch[0].Spk, 'riacceso dall\'avviso: tutto a posto');
    // un filtro nuovo rende vecchia la misura
    await pg.evaluate(() => { location.hash = 'cassa'; }); await pg.waitForTimeout(200); await pg.fill('#spkBoost', '1'); await pg.dispatchEvent('#spkBoost', 'change'); await pg.waitForTimeout(500); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(500);
    ok(/altro filtro/.test(await banner(pg)), 'filtro ricalcolato: avviso di rimisurare');
    await pg.evaluate(() => { const A = window.__app; A.curPreset().spk = A.D.spk.id; A.save(); A.renderStatus(); }); await pg.waitForTimeout(500);
    // esporta
    await pg.click('#spkView [data-s="exp"]'); await pg.waitForTimeout(200); { const x = await pg.evaluate(() => window.__bundles[0] && window.__bundles[0].files.map(f => f.name)); ok(x && x.length === 3 && x.filter(f => /\.wav$/.test(f)).length === 2, 'esporta due WAV e le istruzioni'); }
    // riapertura del programma
    await pg.reload(); await pg.waitForTimeout(900); { const c = await cfgOf(pg); ok(c.Ch[0].Spk && c.Ch[1].Spk && await banner(pg) === '', 'riaperto il programma il filtro c\'è ancora, senza avvisi'); }
    ok(/acces/i.test(await pg.innerText('#spkView')), 'la pagina dice che è accesa'); { const t = await pg.innerText('#spkView'); ok(/Altezza altoparlante più basso/.test(t) && !/Altezza tweeter/.test(t) && /due vie/.test(t), 'chiede l\'altezza dell\'altoparlante più basso, non del tweeter, e spiega quale'); } ok(await pg.inputValue('#spkHs') === '0.95' && await pg.inputValue('#spkBoost') === '1', 'e ricorda distanze e aumento del filtro salvato'); await shot(pg, '5-riaperta');
    await pg.evaluate(() => { const b = JSON.parse(localStorage.getItem('t-blobs')); delete b['cassa-fir.json']; localStorage.setItem('t-blobs', JSON.stringify(b)); }); await pg.reload(); await pg.waitForTimeout(900);
    ok(!/"Spk"/.test(JSON.stringify(await cfgOf(pg))) && /non si trova/.test(await banner(pg)), 'file del filtro sparito: lo dice, non fa finta di niente');
    ok(!errs.length, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
  };

  const cut = async () => {
    console.log('Taglio a mano, errori e misura senza file del microfono');
    const { pg, errs } = await open('it'); await loadTwo(pg, { noMic: true });
    ok(/microfono/.test(await pg.innerText('#spkMicWarn')), 'senza file del microfono lo dice');
    await pg.fill('#spkCut', '2'); await pg.dispatchEvent('#spkCut', 'change'); await pg.waitForTimeout(400); ok((await pg.innerText('#spkRes')).includes('1000 Hz'), 'taglio a 2 ms: vale da 1000 Hz');
    await pg.click('#spkView [data-s="tab"][data-k="1"]'); await pg.waitForTimeout(200); ok(await pg.inputValue('#spkCut') === '3.47', 'il taglio a mano vale solo per la cassa scelta');
    { await pg.locator('#spkTime').scrollIntoViewIfNeeded(); const r = await pg.locator('#spkTime').boundingBox(), p = await pg.evaluate(() => window.RCSpkUi.cutX()); await pg.mouse.move(r.x + p, r.y + 60); await pg.mouse.down(); await pg.mouse.move(r.x + p - 40, r.y + 60, { steps: 4 }); await pg.mouse.up(); await pg.waitForTimeout(400); const v = +await pg.inputValue('#spkCut'); ok(v < 3.4 && v > 0.5, 'la riga del rimbalzo si trascina (' + v + ' ms)'); }
    await pg.click('#spkView [data-s="cutreset"]'); await pg.waitForTimeout(200); ok(await pg.inputValue('#spkCut') === '3.47', 'si torna al valore delle distanze');
    await pg.fill('#spkCut', '0.1'); await pg.dispatchEvent('#spkCut', 'change'); await pg.waitForTimeout(400); ok(/non resta niente da correggere/.test(await pg.innerText('#spkRes')), 'taglio impossibile: spiegato'); await shot(pg, '6-errore');
    await pg.fill('#spkDist', '0'); await pg.dispatchEvent('#spkDist', 'change'); await pg.waitForTimeout(300); ok(/positive/.test(await pg.innerText('#spkGeo')), 'distanza zero: spiegato');
    await pg.evaluate(() => { window.__text = { name: 'altro.txt', text: 'ciao' }; }); await pg.click('#spkView [data-s="mic"]'); await pg.waitForTimeout(200); ok(/non riconosciuto/.test(await pg.innerText('#lavoro')), 'file del microfono sbagliato: rifiutato');
    ok(!errs.length, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
  };

  // misure della stanza in memoria fatte senza, poi si accende la correzione della cassa
  const memory = async () => {
    console.log('Misure in memoria, slot e correzione della cassa');
    const { pg, errs } = await open('it', { calib: { arr: 'chair', mode: 'peq' } }), r3 = a => a.map(v => Math.round(v * 1000) / 1000);
    const CAL = require('../app/calmath.js'), ir = Float32Array.from(REF.signal(48000)), res = CAL.response(ir, 48000, 0), one = () => ({ mag: r3(res.mag), re: r3(res.re.map(v => v * 1e3)), im: r3(res.im.map(v => v * 1e3)), arr: 0.01, snr: 60, ir: CAL.irEnc(ir) });
    const M = { v: 2, fs: 48000, layout: '5.1', arr: 'chair', date: '2026-01-01T10:00:00Z', positions: Array.from({ length: 2 }, () => ({ ch: Object.fromEntries([0, 1, 2, 3, 4, 5].map(k => [k, one()])), mic: 0, date: '2026-01-01T10:00:00Z', t0: 0 })) };
    await loadTwo(pg); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(400);
    const save = () => pg.evaluate(async () => { window.__calGo('esp'); await new Promise(r => setTimeout(r, 700)); document.querySelector('#calView [data-c="toslot"]').click(); await new Promise(r => setTimeout(r, 1500)); document.querySelectorAll('#modal button').forEach(b => 0); return { spk: window.__app.curPreset().spk, geo: window.__app.curPreset().geo }; });
    await pg.evaluate(m => { location.hash = 'calibrazione'; return window.__calSetM(m); }, M); await pg.waitForTimeout(500);
    { const r = await save(); ok(r.spk === '', 'lo slot ricorda com\'erano le misure (senza), non com\'è adesso (accesa): ' + JSON.stringify(r)); ok(/senza/.test(await banner(pg)), 'e l\'avviso resta'); }
    ok(/non è in questi file/.test(await pg.textContent('#calView')), 'chi esporta i filtri della stanza sa che la correzione della cassa non c\'è dentro');
    // misure nuove con il filtro: si salva e l'avviso sparisce
    { const id = await pg.evaluate(() => window.__app.D.spk.id); M.positions.forEach(p => { p.spk = id; }); await pg.evaluate(m => window.__calSetM(m), M); await pg.waitForTimeout(400); ok(/salva/i.test(await banner(pg)) && !/rimisurata/.test(await banner(pg)), 'rimisurato: l\'avviso chiede solo di salvare'); const r = await save(); ok(r.spk === id && await banner(pg) === '', 'salvato: avviso sparito ' + JSON.stringify(r)); }
    M.positions[1].spk = ''; await pg.evaluate(m => window.__calSetM(m), M); await pg.waitForTimeout(400); ok(/in memoria/.test(await banner(pg)), 'misure mescolate: lo dice prima di salvare');
    ok(!errs.length, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
  };

  const langs = async l => {
    const { pg, errs } = await open(l); await loadTwo(pg, { noMic: true }); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(500);
    const scan = () => pg.evaluate(() => { const re = /\b(cassa|casse|soffitto|salvato|misura|stanza|filtro|rimbalzo|della|sono|senza|accend|spegn|altezza|distanza|calcolat|microfono|prima|dopo)\b/i, out = []; for (const id of ['#spkView', '#spkWarn', '#lato', '#fascia']) { const w = document.createTreeWalker(document.querySelector(id), NodeFilter.SHOW_TEXT); let x; while ((x = w.nextNode())) if (re.test(x.nodeValue)) out.push(x.nodeValue.trim()); document.querySelectorAll(id + ' [title],' + id + ' [aria-label]').forEach(e => { for (const a of ['title', 'aria-label']) { const v = e.getAttribute(a); if (v && re.test(v)) out.push(v); } }); } return out; });
    // microfono senza nome: anche la parola di riserva è tradotta
    await pg.evaluate(async () => { navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'senzanome', label: '' }]; window.RCSpkUi.render(); await new Promise(r => setTimeout(r, 200)); }); ok(await pg.evaluate(() => [...document.querySelectorAll('#spkMicSel option')].some(o => o.value === 'senzanome')), l + ': il microfono senza nome è in elenco');
    let left = await scan();
    // riaperta, con una cassa in alto: soffitto e filtri già salvati
    await pg.reload(); await pg.waitForTimeout(1200); for (const [i, v] of [['Hs', 2.2], ['Hm', 2.2]]) { await pg.fill('#spk' + i, String(v)); await pg.dispatchEvent('#spk' + i, 'change'); } left = left.concat(await scan()); await pg.fill('#spkHs', '2.8'); await pg.dispatchEvent('#spkHs', 'change'); left = left.concat(await scan());
    ok(!left.length, `${l}: testi rimasti in italiano: ${left.slice(0, 6).join(' | ')}`); ok(!errs.length, l + ': nessun errore: ' + errs.slice(0, 2).join(' | ')); await shot(pg, '7-' + l);
  };

  // la misura vera della stanza, con l'uscita del browser rientrata nel microfono: scheda condivisa, quindi il motore non è di mezzo
  const loop = async withFir => {
    const { pg, errs } = await open('it', { calib: { arr: 'chair', level: -12, positions: 1 }, top: { eng: { outName: 'Scheda USB', mode: 'shared', modeSet: true }, dsp: { layout: '2.0', on: true, cur: room.id, presets: [room] } } });
    if (withFir) { await loadTwo(pg); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(400); }
    const r = await pg.evaluate(async () => {
      const A = window.__app, C0 = AudioNode.prototype.connect; A.audio(); await A.AC.resume(); const d = A.AC.createMediaStreamDestination(); d.channelCount = 1;
      AudioNode.prototype.connect = function (t, ...a) { if (t === A.AC.destination) { const sp = A.AC.createChannelSplitter(8); C0.call(this, sp); for (let i = 0; i < 8; i++) { const g = A.AC.createGain(); g.gain.value = 0.5; C0.call(sp, g, i); C0.call(g, d); } } return C0.call(this, t, ...a); };
      navigator.mediaDevices.getUserMedia = async () => d.stream; A.D.calib.mics = [{ deviceId: 'finto', label: 'finto' }];
      window.__calGo('mis'); await new Promise(r => setTimeout(r, 500)); document.querySelector('#avanti [data-c="meas"]').click(); await new Promise(r => setTimeout(r, 900)); const during = document.querySelector('.wznextpt, .misg .next').innerText; for (let i = 0; i < 160 && !(window.__calM() && window.__calM().positions[0]); i++) await new Promise(r => setTimeout(r, 250)); const M = window.__calM();
      return { spk: M && M.positions[0] && M.positions[0].spk, rep: M && M.positions[0] && M.positions[0].rep, tref: M && M.positions[0] && M.positions[0].tref, mag: M && M.positions[0] && [0, 1].map(k => M.positions[0].ch[k].mag), during, msg: document.querySelector('#calView').innerText, id: A.D.spk && A.D.spk.id };
    });
    ok(!errs.length, 'misura: nessun errore: ' + errs.slice(0, 2).join(' | ')); return r;
  };
  const measure = async () => {
    console.log('Misura della stanza con la scheda condivisa: il filtro della cassa c\'è anche lì');
    /* Il suono passa dal vivo: se il computer è troppo carico il browser perde pezzi di audio (visto: buchi da 12 a 70 ms) e la misura non vale.
       RoomCurve se ne accorge dai ritardi ripetuti e lo dice: qui si controlla che lo dica davvero, poi si rimisura come farebbe chi lo usa. */
    const good = async f => { for (let i = 1; ; i++) { const r = await loop(f); if (!r.mag || r.tref && r.tref.ok) return r;
      ok(/rimisura il punto/.test(r.msg), `audio interrotto dal computer (${r.rep && r.rep.ms} ms persi): RoomCurve lo dice e chiede di rimisurare`); if (i === 4) { ok(false, 'computer troppo carico: 4 misure interrotte di fila'); return r; } } };
    const a = await good(false), b = await good(true);
    ok(a.mag && b.mag, 'le due misure sono riuscite' + (a.mag && b.mag ? '' : ': ' + (a.mag ? b.msg : a.msg)));
    if (!a.mag || !b.mag) return;
    ok(/tutte le casse suonano insieme/.test(a.during), 'mentre misura spiega che le casse suonano insieme');
    ok(a.spk === '' && b.spk && b.spk === b.id, 'ogni misura ricorda se il filtro era acceso');
    const hr = SF.headroom({ 0: want });
    for (const k of [0, 1]) { let worst = 0; SF.GRID.forEach((f, i) => { if (f >= 100 && f <= 15000) worst = Math.max(worst, Math.abs(b.mag[k][i] - a.mag[k][i] - want.corr[i] + hr)); }); ok(worst < 0.3, `cassa ${k + 1}: con − senza = filtro calcolato (scarto massimo ${worst.toFixed(3)} dB)`); }
  };

// misura dentro RoomCurve: l'uscita del browser rientra nel microfono passando da una cassa inventata di cui si sa la risposta
  const nearBy = async () => {
    console.log('Misura da vicino dentro RoomCurve, senza REW');
    const MIC = REF.cal.concat(Array.from({ length: 12 }, (_, i) => [9000 + i * 1000, 2 - i * 0.3125])).sort((a, b) => a[0] - b[0]);
    const { pg, errs } = await open('it', { calib: { arr: 'chair', level: -12 }, top: { eng: { outName: 'Scheda USB', mode: 'shared', modeSet: true }, dsp: { layout: '2.0', on: true, cur: room.id, presets: [room] } } });
    const fs = await pg.evaluate(async () => { const A = window.__app; A.audio(); await A.AC.resume(); return A.AC.sampleRate; });
    await pg.evaluate(async ({ ir, mic }) => {
      const A = window.__app, C0 = AudioNode.prototype.connect, d = A.AC.createMediaStreamDestination(); d.channelCount = 1; window.__deaf = A.AC.createGain(); C0.call(window.__deaf, d);
      const b = A.AC.createBuffer(1, ir.length, A.AC.sampleRate); b.getChannelData(0).set(ir); window.__peaks = [];
      AudioNode.prototype.connect = function (t, ...a) { if (t === A.AC.destination) { const sp = A.AC.createChannelSplitter(8); C0.call(this, sp); for (let i = 0; i < 2; i++) { const c = A.AC.createConvolver(), g = A.AC.createGain(); c.normalize = false; c.buffer = b; g.gain.value = i ? -0.3 : 0.6; C0.call(sp, c, i); C0.call(c, g); C0.call(g, window.__deaf); } } return C0.call(this, t, ...a); };
      navigator.mediaDevices.getUserMedia = async () => d.stream.clone(); A.D.calib.mics = [{ deviceId: 'finto', label: 'finto', orient: '0', file: 'mio-microfono.txt', pts: mic }]; window.__calGo('mis'); await new Promise(r => setTimeout(r, 300)); location.hash = 'cassa';
    }, { ir: Array.from(REF.signal(fs)), mic: MIC }); await pg.waitForTimeout(500);
    for (const [i, v] of [['Dist', 1], ['Hs', 0.95], ['Hm', 1]]) { await pg.fill('#spk' + i, String(v)); await pg.dispatchEvent('#spk' + i, 'change'); }
    const wantN = SF.design(REF.signal(fs), fs, { delay: T, cal: MIC }), st = () => pg.evaluate(() => { const s = window.RCSpkUi.state; return { now: s.now, msg: s.msg, bad: s.bad, busy: s.busy, own: [0, 1].map(k => { const i = s.items[s.sel[k]]; return i ? i.own : null; }), res: [0, 1].map(k => s.res[k] && { corr: s.res[k].corr, meas: s.res[k].meas, range: s.res[k].range, cal: s.res[k].cal, err: s.res[k].err }), ver: s.ver[s.tab], mic: s.mic && s.mic.name }; });
    const done = async (sel, ms = 25000) => { await pg.click('#spkView [data-s="' + sel + '"]'); await pg.waitForFunction(() => window.RCSpkUi.state.busy, null, { timeout: 3000 }); await pg.waitForFunction(() => !window.RCSpkUi.state.busy, null, { timeout: ms }); await pg.waitForTimeout(200); return st(); };
    const diff = (a, b, lo, hi) => Math.max(...SF.GRID.map((f, i) => f >= lo && f <= hi ? Math.abs(a[i] - b[i]) : 0));
    const before = await pg.evaluate(() => JSON.stringify([window.__app.D.calib.slots, window.__app.D.dsp.presets, window.__blobs['misure.json'] || null]));
    ok(/Cassa 1 di 2: Sinistra/.test(await pg.innerText('#spkStepIn')) && !/Sub/.test(await pg.innerText('#spkStepIn')), 'comincia dalla sinistra; il sub non c\'è'); await shot(pg, '8-misura');
    // microfono che non sente: niente misura inventata
    await pg.evaluate(() => { window.__deaf.gain.value = 0; }); { const r = await done('nmeas'); ok(r.bad && /non sente Sinistra/.test(r.msg) && r.own[0] == null, 'microfono muto: lo dice e non salva niente'); } await pg.evaluate(() => { window.__deaf.gain.value = 1; });
    // il computer perde 60 ms di audio durante lo sweep: la prima volta si rifà da solo, se succede sempre lo dice e non salva
    const holes = n => pg.evaluate(n => { const g = window.__deaf.gain, A = window.__app.AC; window.__holes = 0; clearInterval(window.__hi); window.__hi = setInterval(() => { const b = document.querySelector('#spkView'); if (window.__holes >= n || !/misur/i.test(b.innerText)) return; if (window.__swT && A.currentTime > window.__swT + 1.2) { window.__swT = 0; window.__holes++; const t = A.currentTime + 0.05; g.setValueAtTime(0, t); g.setValueAtTime(1, t + 0.06); } }, 40); if (!window.__swP) { window.__swP = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (t, ...a) { if (this.buffer && this.buffer.duration > 2) window.__swT = t; return window.__swP.call(this, t, ...a); }; } }, n);
    await holes(9); { const r = await done('nmeas', 60000); ok(r.bad && /perso un pezzo di audio/.test(r.msg) && r.own[0] == null, 'audio interrotto ogni volta: lo dice e non salva: ' + r.msg.slice(0, 60)); }
    await holes(1);
    let r = await done('nmeas', 60000); ok(await pg.evaluate(() => { clearInterval(window.__hi); return window.__holes; }) === 1, 'audio interrotto una volta: rifà la misura da solo'); ok(r.own[0] === 0 && r.now === 1 && /Sinistra misurata/.test(r.msg) && /Destra/.test(r.msg), 'misurata: va da sola sul canale giusto e passa alla prossima: ' + r.msg);
    ok(r.mic === 'mio-microfono.txt' && r.res[0].cal, 'usa da solo il file del microfono di Calibrazione');
    ok(Math.abs(r.res[0].range[0] - wantN.range[0]) < 1 && diff(r.res[0].corr, wantN.corr, 20, 20000) < 0.35, 'filtro dalla misura = filtro della cassa vera, scarto massimo ' + diff(r.res[0].corr, wantN.corr, 20, 20000).toFixed(2) + ' dB'); await shot(pg, '9-misurata');
    // annullare non tocca le altre
    await pg.click('#spkView [data-s="nmeas"]'); await pg.waitForTimeout(700); await pg.click('#spkView [data-s="ncancel"]'); await pg.waitForFunction(() => !window.RCSpkUi.state.busy); r = await st(); ok(r.own[0] === 0 && r.own[1] == null && /annullata/.test(r.msg), 'annullata: la sinistra resta');
    // cambiare pagina ferma il suono
    await pg.click('#spkView [data-s="nmeas"]'); await pg.waitForTimeout(500); await pg.evaluate(() => { location.hash = 'sinottico'; }); await pg.waitForTimeout(900); ok(await pg.evaluate(() => !window.RCSpkUi.state.busy && !window.__app.E.measuring && !window.__app.E.spkOff), 'cambiando pagina la misura si ferma e l\'audio torna normale'); await pg.evaluate(() => { location.hash = 'cassa'; }); await pg.waitForTimeout(300);
    // lo stato si legge sempre: misurata ma non applicata, con prima e dopo, e il pulsante grande chiede l'altra cassa invece di «Salta»
    { const s = await pg.evaluate(() => ({ st: document.querySelector('.spkbox').dataset.st, t: document.querySelector('#spkState').innerText, g: document.querySelector('#avanti .wznext').innerText, a: document.querySelector('#avanti').innerText })); ok(s.st === 'pronta' && /ne manca ancora/.test(s.t) && /Finché non premi/.test(s.t) && /Dopo \(calcolato\)/.test(s.t) && /centro si sposta/.test(s.t), 'dice che è misurata ma non applicata, e che manca la destra: ' + s.t.slice(0, 60)); ok(/Misura la cassa Destra/.test(s.g) && /senza applicare/.test(s.a), 'il pulsante grande porta alla cassa dopo: ' + s.g); }
    await pg.evaluate(() => { window.__deaf.gain.value = 0; }); await done('nmeas'); ok(await pg.evaluate(() => document.querySelector('.spkbox').dataset.st === 'fallita' && !!document.querySelector('.spkbox [data-s="retry"]')), 'misura non riuscita: lo dice in alto, con Riprova'); await pg.evaluate(() => { window.__deaf.gain.value = 1; });
    // salta e salva
    await pg.click('#spkView [data-s="nskip"]'); await pg.waitForTimeout(200); r = await st(); ok(/saltata/.test(await pg.innerText('#spkStepIn')) && r.own[1] == null, 'cassa saltata');
    await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(600); { const c = await cfgOf(pg); ok(c.Ch[0].Spk && !c.Ch[1].Spk, 'salvata: filtro solo sulla cassa misurata, quella saltata suona come prima'); ok(await pg.evaluate(() => document.querySelector('.spkbox').dataset.st) === 'applicata' && /Manca l'ultimo passo/.test(await pg.innerText('#spkState')), 'applicata, ma la stanza è ancora da misurare: lo dice'); }
    ok(await pg.evaluate(() => JSON.stringify([window.__app.D.calib.slots, window.__app.D.dsp.presets, window.__blobs['misure.json'] || null])) === before, 'calibrazioni, slot e misure della stanza non cambiano');
    // controllo con il filtro acceso, e misura della cassa nuda anche a filtro acceso
    await pg.evaluate(() => { window.RCSpkUi.state.tab = 0; window.RCSpkUi.render(); }); r = await done('ncheck'); ok(r.ver && diff(r.ver, wantN.pred, wantN.range[0] * 1.5, 12000) < 0.6, 'controllo: la cassa misurata con il filtro è come il risultato calcolato, scarto ' + (r.ver ? diff(r.ver, wantN.pred, wantN.range[0] * 1.5, 12000).toFixed(2) : '?') + ' dB'); await shot(pg, '10-controllo');
    await pg.evaluate(() => { window.RCSpkUi.state.now = 0; window.RCSpkUi.render(); }); r = await done('nmeas'); ok(diff(r.res[0].corr, wantN.corr, 20, 20000) < 0.35, 'rifatta a filtro acceso: misura sempre la cassa nuda');
    // motore esclusivo: durante la misura passante e senza filtro, dopo torna
    { const c = await pg.evaluate(async () => { const A = window.__app, W = ms => new Promise(r => setTimeout(r, ms)); A.D.eng.mode = 'exclusive'; A.E.st = { input: { name: 'CABLE', ch: 8, rate: 48000 }, output: { name: 'Scheda', ch: 8, rate: 48000, mode: 'exclusive' } }; A.E.running = true; window.__cmds.length = 0; const p = window.RCNear.measure(0, {}); await W(900); const c = window.__cmds.filter(x => x.cmd === 'config').pop(); const warn = !document.querySelector('#spkWarn').hidden && /non sta agendo/.test(document.querySelector('#spkWarn').innerText); window.RCNear.cancel(); await p; await A.applyDSP(); const d = window.__cmds.filter(x => x.cmd === 'config').pop(); A.E.running = false; A.E.st = null; A.D.eng.mode = 'shared'; return { by: c && c.cfg.Bypass, spk: !!(c && c.cfg.Ch[0].Spk), warn, by2: d.cfg.Bypass, spk2: !!d.cfg.Ch[0].Spk }; });
      ok(c.by && !c.spk && !c.warn && !c.by2 && c.spk2, 'WASAPI esclusivo e ASIO: mentre misura il motore è in passante e senza filtro, poi torna: ' + JSON.stringify(c)); }
    // si riprende un altro giorno
    await pg.evaluate(() => { window.__app.save(); }); await pg.waitForTimeout(500); await pg.reload(); await pg.waitForTimeout(1200); r = await st(); ok(r.own[0] === 0 && r.res[0] && !r.res[0].err && diff(r.res[0].corr, wantN.corr, 20, 20000) < 0.35, 'riaperto il programma le misure ci sono ancora');
    await pg.click('#spkView [data-s="nclear"]'); await pg.click('#spkView [data-s="nclear"]'); await pg.waitForTimeout(300); r = await st(); ok(r.own[0] == null && (await cfgOf(pg)).Ch[0].Spk, 'cancellate le misure, il filtro salvato resta');
    ok(!errs.length, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
  };

  // cassa in alto (soffitto) misurata quando altre due hanno già il filtro da file, senza le misure sul disco
  const high = async () => {
    console.log('Cassa in alto: conta il soffitto, e i filtri già salvati restano');
    const { pg, errs } = await open('it', { calib: { arr: 'chair', level: -12, room: { h: 3.1 } }, top: { eng: { outName: 'Scheda USB', mode: 'shared', modeSet: true } } });
    await loadTwo(pg); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(500); const old = await cfgOf(pg); ok(old.Ch[0].Spk && old.Ch[1].Spk, 'sinistra e destra salvate da file');
    await pg.reload(); await pg.waitForTimeout(1200);
    await pg.evaluate(async sig => {
      const A = window.__app, C0 = AudioNode.prototype.connect; A.audio(); await A.AC.resume(); const ac = A.AC, d = ac.createMediaStreamDestination(), ir = sig[ac.sampleRate], b = ac.createBuffer(1, ir.length, ac.sampleRate), sp = ac.createConvolver(), g = ac.createGain();
      d.channelCount = 1; b.getChannelData(0).set(ir); sp.normalize = false; sp.buffer = b; g.gain.value = 0.6; C0.call(sp, g); C0.call(g, d);
      AudioNode.prototype.connect = function (t, ...a) { if (t === ac.destination && this.numberOfInputs >= 8) { const s = ac.createChannelSplitter(8); C0.call(this, s); for (let i = 0; i < 8; i++) C0.call(s, sp, i); } return C0.call(this, t, ...a); };
      navigator.mediaDevices.getUserMedia = async () => d.stream.clone(); A.D.calib.mics = [{ deviceId: 'finto', label: 'finto', orient: '0' }];
    }, Object.fromEntries([44100, 48000, 96000].map(f => [f, Array.from(REF.signal(f))])));
    const set = async (i, v) => { await pg.fill('#spk' + i, String(v)); await pg.dispatchEvent('#spk' + i, 'change'); }, geo = () => pg.innerText('#spkGeo');
    ok(await pg.inputValue('#spkCeil') === '3.1', 'propone l\'altezza della stanza scritta in Calibrazione'); await set('Dist', 1); await set('Hs', 0.95); await set('Hm', 1); await set('Ceil', 2.7); ok(/pavimento/.test(await geo()) && /3,47 ms/.test(await geo()), 'cassa in basso: conta il pavimento, come prima');
    await set('Hs', 2.2); await set('Hm', 2.2); { const g = await geo(); ok(/soffitto/.test(g) && /1,21 ms/.test(g) && /1656 Hz/.test(g), 'cassa in alto: conta il soffitto: ' + g); }
    await set('Hs', 2.8); ok(/soffitto deve/.test(await geo()), 'cassa più alta del soffitto: lo dice'); await set('Hs', 2.2);
    ok(await pg.inputValue('#spkHt') === '2.2', 'l\'altoparlante più alto parte uguale a quello più basso'); await set('Ht', 2.4); ok(/soffitto/.test(await geo()) && /0,76 ms/.test(await geo()), 'tweeter più vicino al soffitto: conta lui'); await set('Ht', 2); ok(/più alto non può/.test(await geo()), 'più alto scritto sotto il più basso: lo dice'); await set('Ht', 2.2);
    ok(/filtro già salvato/i.test(await pg.innerText('#spkStepIn')), 'dice quali casse hanno già un filtro salvato');
    await pg.click('#spkView [data-s="goto"][data-k="4"]'); await pg.click('#spkView [data-s="nmeas"]'); await pg.waitForFunction(() => window.RCSpkUi.state.busy, null, { timeout: 3000 }); await pg.waitForFunction(() => !window.RCSpkUi.state.busy, null, { timeout: 25000 }); await pg.waitForTimeout(200);
    const r = await pg.evaluate(() => { const s = window.RCSpkUi.state, q = s.res[4]; return { msg: s.msg, cut: window.RCSpkUi.cut(4), range: q && q.range }; }); ok(r.range && Math.abs(r.cut - 1.2076) < 0.001 && Math.abs(r.range[0] - 1656) < 2, 'surround sinistra: taglio al soffitto, filtro da 1656 Hz: ' + JSON.stringify(r)); await shot(pg, '11-cassa-alta');
    await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(600); let c = await cfgOf(pg); ok(c.Ch[4].Spk, 'surround sinistra salvata'); ok(c.Ch[0].Spk === old.Ch[0].Spk && c.Ch[1].Spk === old.Ch[1].Spk, 'sinistra e destra tengono il filtro di prima, identico'); ok(!c.Ch[2].Spk && !c.Ch[3].Spk && !c.Ch[5].Spk, 'le altre e il sub restano senza');
    // riaperto il programma: soffitto e taglio sono quelli
    await pg.evaluate(() => window.__app.save()); await pg.waitForTimeout(500); await pg.reload(); await pg.waitForTimeout(1200); ok(await pg.inputValue('#spkCeil') === '2.7' && await pg.evaluate(() => Math.abs(window.RCSpkUi.cut(4) - 1.2076) < 0.001), 'riaperto il programma il taglio resta al soffitto');
    // togliere il filtro a una cassa sola: si salta
    await pg.click('#spkView [data-s="goto"][data-k="1"]'); await pg.click('#spkView [data-s="nskip"]'); await pg.waitForTimeout(150); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(600); c = await cfgOf(pg); ok(c.Ch[0].Spk === old.Ch[0].Spk && !c.Ch[1].Spk && c.Ch[4].Spk, 'saltata la destra: perde il filtro solo lei');
    // saltata tempo fa, poi rifatta da file: riaperto il programma il suo filtro resta
    await loadTwo(pg, { noMic: true }); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(500); const again = await cfgOf(pg); ok(again.Ch[0].Spk && again.Ch[1].Spk && again.Ch[4].Spk, 'destra rifatta da file: di nuovo tre filtri');
    await pg.reload(); await pg.waitForTimeout(1200); { const s = await pg.innerText('#spkStepIn'); ok(/Destra · filtro già salvato/.test(s) && !/saltata/.test(s), 'riaperto: la destra non risulta più saltata'); }
    await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(500); c = await cfgOf(pg); ok(c.Ch[1].Spk === again.Ch[1].Spk && c.Ch[0].Spk === again.Ch[0].Spk && c.Ch[4].Spk, 'salvando di nuovo restano tutti e tre');
    // con dei file caricati ogni riga dice se il filtro salvato resta, e «Non corretta» lo toglie davvero
    await loadTwo(pg, { noMic: true }); const pick = async (k, v) => { await pg.evaluate(([k, v]) => { const e = document.querySelector('#spkSel-' + k); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]); await pg.waitForTimeout(150); };
    await pick(1, 'keep'); ok(await pg.inputValue('#spkSel-1') === 'keep' && /Destra · filtro già salvato/.test(await pg.innerText('#spkStepIn')), 'si può tenere il filtro salvato invece del file nuovo'); await pick(0, ''); await pg.click('#spkView [data-s="save"]'); await pg.waitForTimeout(500);
    c = await cfgOf(pg); ok(!c.Ch[0].Spk && c.Ch[1].Spk === again.Ch[1].Spk && c.Ch[4].Spk, '«Non corretta» toglie il filtro solo a quella cassa');
    ok(!errs.length, 'nessun errore: ' + errs.slice(0, 2).join(' | '));
  };

  const jobs = { nearBy, high, main, cut, memory, en: () => langs('en'), de: () => langs('de'), measure }, only = process.env.ONLY;
  // le prove con il suono dal vivo (nearBy, measure) da sole e una alla volta: insieme a tutte le altre il computer perdeva pezzi di audio
  const live = ['nearBy', 'measure'], run = ([k, f]) => f().catch(e => ok(false, k + ': ' + String(e.message).split('\n').slice(0, 1).concat((String(e.message).match(/<[^\n]*intercepts pointer events/) || [])).join(' '))), list = Object.entries(jobs).filter(([k]) => !only || only.split(',').includes(k));
  await Promise.all(list.filter(([k]) => !live.includes(k)).map(run)); for (const j of list.filter(([k]) => live.includes(k))) await run(j);
  await browser.close(); srv.close();
  console.log(`\n${n - fail}/${n} controlli superati`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
