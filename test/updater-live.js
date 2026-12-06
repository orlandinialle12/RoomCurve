// Prova dal vivo del download degli aggiornamenti: segue i redirect di GitHub come fa il programma
const { download, newer } = require('../updater.js'), fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const dest = path.join(os.tmpdir(), 'rc-manual-test.pdf'); try { fs.unlinkSync(dest); } catch (e) {}
  let last = 0; await download('https://github.com/orlandinialle12/RoomCurve/releases/latest/download/RoomCurve-Manual.pdf', dest, p => { last = p; });
  const b = fs.readFileSync(dest);
  if (b.length < 100000 || b.slice(0, 4).toString() !== '%PDF') throw new Error('file scaricato non valido (' + b.length + ' byte)');
  if (!newer('v9.0.0', '2.6.1') || newer('2.6.1', '2.6.1')) throw new Error('confronto versioni sbagliato');
  console.log('OK: scaricati ' + b.length + ' byte seguendo i redirect, avanzamento ' + Math.round(last * 100) + '%');
})().catch(e => { console.error('NO: ' + e.message); process.exit(1); });
