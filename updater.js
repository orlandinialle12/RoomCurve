// RoomCurve - aggiornamenti: confronto delle versioni e download con i redirect di GitHub (usato da main.js e dalle prove)
const fs = require('fs');
const crypto = require('crypto');
const vnum = v => String(v || '').replace(/^v/, '').split('.').map(x => parseInt(x) || 0);
const newer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
// verifica che il file sha256 corrisponda al file scaricato (formato: "hash  nomefile")
function verifySha256(file, shaFile) {
  try {
    const expected = fs.readFileSync(shaFile, 'utf8').trim().split(/\s+/)[0];
    const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    return expected === actual;
  } catch (e) { return false; }
}
function download(url, dest, onp) {
  return new Promise((res, rej) => {
    const get = (u, n) => require('https').get(u, { headers: { 'User-Agent': 'RoomCurve', Accept: 'application/octet-stream' } }, r => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && n < 8) { r.resume(); return get(new URL(r.headers.location, u).toString(), n + 1); }
      if (r.statusCode !== 200) { r.resume(); return rej(new Error('HTTP ' + r.statusCode)); }
      const tot = +r.headers['content-length'] || 0; let got = 0, last = 0;
      const f = fs.createWriteStream(dest + '.part');
      r.on('data', c => { got += c.length; const p = tot ? got / tot : 0; if (p - last > 0.01) { last = p; onp && onp(p); } });
      r.pipe(f); f.on('error', rej);
      f.on('finish', () => f.close(() => { try { if (tot && fs.statSync(dest + '.part').size !== tot) throw new Error('download incompleto'); fs.renameSync(dest + '.part', dest); res(dest); } catch (e) { rej(e); } }));
    }).on('error', rej);
    get(url, 0);
  });
}
module.exports = { vnum, newer, download, verifySha256 };
