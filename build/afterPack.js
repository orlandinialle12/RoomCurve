// Mette l'icona e le informazioni di versione nell'exe di RoomCurve (senza firma digitale).
const path = require('path'), fs = require('fs');
/* Installatore: per sapere dove stanno i programmi dell'utente, il modello di electron-builder 25 legge 1024 caratteri da un pezzo di memoria che ne
   contiene poche decine. Se dopo quel pezzo non c'è altra memoria l'installatore si chiude da solo senza installare niente (System.dll, 0xc0000005:
   visto circa 1 volta su 8 sui Windows puliti di GitHub, solo alla prima installazione). Qui si legge fino alla fine del testo, come fa electron-builder 26. */
function nsisFix() {
  const f = path.join(path.dirname(require.resolve('app-builder-lib/package.json')), 'templates', 'nsis', 'multiUser.nsh'), t = fs.readFileSync(f, 'utf8');
  const bad = "System::Call '*$2(&w${NSIS_MAX_STRLEN} .s)'", good = "System::Call 'KERNEL32::lstrcpynW(w .s, p r2, i ${NSIS_MAX_STRLEN})p'";
  if (t.includes(bad)) { fs.writeFileSync(f, t.split(bad).join(good)); console.log('  • installatore: lettura della cartella dei programmi corretta'); }
  else if (!t.includes('lstrcpynW')) throw new Error('installatore: il modello è cambiato, controllare la lettura della cartella dei programmi');
}
module.exports = async ctx => {
  // Mac: firma "ad-hoc" (gratuita, senza certificato Apple). Senza nessuna firma i Mac con chip Apple dicono che l'app è danneggiata.
  if (ctx.electronPlatformName === 'darwin') {
    const app = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.app');
    require('child_process').execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
    console.log('  • firma ad-hoc applicata a ' + path.basename(app));
    return;
  }
  if (ctx.electronPlatformName !== 'win32') return;
  nsisFix();
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  try {
    const m = require('rcedit');
    const rcedit = m.rcedit || m.default || m;
    await rcedit(exe, {
      icon: path.join(__dirname, 'icon.ico'),
      'version-string': { ProductName: 'RoomCurve', FileDescription: 'RoomCurve - correzione audio', CompanyName: 'RoomCurve', LegalCopyright: '' },
      'file-version': ctx.packager.appInfo.version.split('-')[0],   // Windows vuole solo numeri: 3.17.0-beta.1 → 3.17.0
      'product-version': ctx.packager.appInfo.version.split('-')[0]
    });
    console.log('  • icona applicata a ' + path.basename(exe));
  } catch (e) {
    console.log('  • icona non applicata (' + e.message + '): il programma funziona lo stesso');
  }
};
module.exports.nsisFix = nsisFix;
