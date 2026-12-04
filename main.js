// RoomCurve - processo principale: finestra, icona nella barra, avvio con Windows, motore audio nativo
const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

app.setName('RoomCurve');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null, tray = null, eng = null, engBuf = '', quitting = false, engWanted = true, engRestarts = 0;
const userDir = () => app.getPath('userData');
const cfgFile = () => path.join(userDir(), 'config.json');
const today = () => new Date().toISOString().slice(0, 10);
const hidden = process.argv.includes('--nascosto');
const send = (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); };
function log(line) {
  try { const d = path.join(userDir(), 'registro'); fs.mkdirSync(d, { recursive: true }); fs.appendFileSync(path.join(d, 'roomcurve-' + today() + '.log'), new Date().toISOString() + ' ' + line + '\r\n'); } catch (e) {}
}

/* ---------- lingua: scelta nell'installazione (registro), poi dalle Opzioni ---------- */
const langFile = () => path.join(userDir(), 'lingua.txt');
function readLang() {
  try { const l = fs.readFileSync(langFile(), 'utf8').trim(); if (l === 'it' || l === 'en') return l; } catch (e) {}
  try { const out = require('child_process').execSync('reg query "HKCU\\Software\\RoomCurve" /v Language', { windowsHide: true }).toString();
    const m = out.match(/Language\s+REG_\w+\s+(\S+)/); if (m) return m[1].trim() === '1040' ? 'it' : 'en'; } catch (e) {}
  return /^it/i.test(app.getLocale() || '') ? 'it' : 'en';
}
let LANG = 'it';
const T = (it, en) => LANG === 'en' ? en : it;
/* ---------- motore audio nativo ---------- */
function enginePath() {
  const c = [path.join(process.resourcesPath || '', 'engine', 'RoomCurveEngine.exe'),
    path.join(__dirname, 'engine', 'bin', 'publish', 'RoomCurveEngine.exe'),
    path.join(__dirname, 'engine', 'bin', 'Release', 'net8.0-windows', 'win-x64', 'publish', 'RoomCurveEngine.exe')];
  return c.find(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
}
function startEngine() {
  const exe = enginePath();
  if (!exe) { send('engine', { ev: 'error', msg: T('Motore audio non trovato (RoomCurveEngine.exe)', 'Audio engine not found (RoomCurveEngine.exe)') }); return; }
  eng = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  engBuf = '';
  eng.stdout.on('data', d => {
    engBuf += d.toString('utf8');
    let i;
    while ((i = engBuf.indexOf('\n')) >= 0) {
      const line = engBuf.slice(0, i).trim(); engBuf = engBuf.slice(i + 1);
      if (!line) continue;
      try { const m = JSON.parse(line); if (m.ev !== 'meters') log('[motore] ' + line.slice(0, 400)); send('engine', m); } catch (e) { log('[motore?] ' + line.slice(0, 200)); }
    }
  });
  eng.stderr.on('data', d => log('[motore err] ' + d.toString().slice(0, 1000)));
  eng.on('exit', code => {
    log('[motore] uscito con codice ' + code); eng = null;
    send('engine', { ev: 'exit', code });
    if (engWanted && !quitting && engRestarts++ < 20) setTimeout(() => { startEngine(); send('engine', { ev: 'restarted' }); }, 1500);
  });
}
function engineCmd(o) { if (eng && eng.stdin.writable) { eng.stdin.write(JSON.stringify(o) + '\n'); return true; } return false; }

/* ---------- finestra e icona nella barra ---------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 900, minHeight: 600, backgroundColor: '#121418', title: 'RoomCurve', show: !hidden,
    icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.on('close', e => {
    if (quitting) return;
    e.preventDefault(); win.hide();
    if (tray && !app.__notified) { app.__notified = true; tray.displayBalloon && tray.displayBalloon({ title: 'RoomCurve', content: T('La correzione audio resta attiva qui. Clic sull\'icona per riaprire.', 'The audio correction keeps running here. Click the icon to reopen.') }); }
  });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F12' && i.control) win.webContents.toggleDevTools(); });
  win.webContents.on('console-message', (e, level, msg) => { if (level >= 3) log('[console] ' + msg); });
}
function trayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: T('Apri RoomCurve', 'Open RoomCurve'), click: () => { win.show(); win.focus(); } },
    { label: T('DSP acceso / spento', 'DSP on / off'), click: () => send('tray', 'toggle-dsp') },
    { type: 'separator' },
    { label: T('Esci (ferma la correzione)', 'Exit (stops the correction)'), click: () => { quitting = true; app.quit(); } }
  ]));
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'app', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('RoomCurve');
  trayMenu();
  tray.on('click', () => { win.show(); win.focus(); });
}

app.whenReady().then(() => {
  LANG = readLang();
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'speaker-selection', 'audioCapture'].includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => ['media', 'speaker-selection', 'audioCapture'].includes(perm));
  createWindow(); createTray(); startEngine();
});
app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
app.on('before-quit', () => { quitting = true; engWanted = false; try { engineCmd({ cmd: 'quit' }); } catch (e) {} setTimeout(() => { try { eng && eng.kill(); } catch (e) {} }, 800); });
app.on('window-all-closed', () => {});

/* ---------- IPC ---------- */
ipcMain.on('get-lang', e => { e.returnValue = LANG; });
ipcMain.on('set-lang', (e, l) => { if (l !== 'it' && l !== 'en') return; LANG = l; try { fs.mkdirSync(userDir(), { recursive: true }); fs.writeFileSync(langFile(), l); } catch (err) {} trayMenu(); });
ipcMain.handle('engine-cmd', (e, o) => engineCmd(o));
ipcMain.handle('cfg-load', () => { try { return fs.readFileSync(cfgFile(), 'utf8'); } catch (e) { return null; } });
ipcMain.handle('cfg-save', (e, s) => {
  try {
    const f = cfgFile(), bdir = path.join(userDir(), 'backup');
    fs.mkdirSync(userDir(), { recursive: true });
    if (fs.existsSync(f)) { fs.mkdirSync(bdir, { recursive: true }); const b = path.join(bdir, 'config-' + today() + '.json'); if (!fs.existsSync(b)) fs.copyFileSync(f, b); }
    fs.writeFileSync(f + '.tmp', s); fs.renameSync(f + '.tmp', f); return true;
  } catch (err) { log('cfg-save ' + err.message); return false; }
});
ipcMain.handle('blob-save', (e, name, text) => { try { const d = path.join(userDir(), 'dati'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, path.basename(name)), text); return true; } catch (err) { return false; } });
ipcMain.handle('blob-load', (e, name) => { try { return fs.readFileSync(path.join(userDir(), 'dati', path.basename(name)), 'utf8'); } catch (err) { return null; } });
ipcMain.handle('text-save', async (e, name, text) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name) });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, text); return r.filePath;
});
ipcMain.handle('text-open', async (e, exts) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'File', extensions: exts && exts.length ? exts : ['*'] }, { name: T('Tutti i file', 'All files'), extensions: ['*'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  try { return { name: path.basename(r.filePaths[0]), text: fs.readFileSync(r.filePaths[0], 'utf8') }; } catch (err) { return null; }
});
ipcMain.handle('log', (e, line) => { log(line); return true; });
ipcMain.handle('open-logs', () => shell.openPath(path.join(userDir(), 'registro')));
ipcMain.handle('set-login', (e, on) => { app.setLoginItemSettings({ openAtLogin: !!on, args: ['--nascosto'] }); return true; });
ipcMain.handle('get-login', () => app.getLoginItemSettings({ args: ['--nascosto'] }).openAtLogin);
ipcMain.handle('app-info', () => ({ version: app.getVersion(), data: userDir(), engine: !!enginePath() }));
ipcMain.handle('open-sound', () => shell.openExternal('ms-settings:sound'));
ipcMain.handle('open-sound-cpl', () => { spawn('control.exe', ['mmsys.cpl'], { detached: true, stdio: 'ignore' }).unref(); return true; });
ipcMain.handle('open-url', (e, u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return true; });
// prende preset, calibrazione e misure dal programma Cinema installato su questo PC
ipcMain.handle('import-cinema', () => {
  const src = path.join(app.getPath('appData'), 'Cinema');
  let cfg = null;
  try { cfg = fs.readFileSync(path.join(src, 'cabina-config.json'), 'utf8'); } catch (e) { return { ok: false, msg: T('Non trovo la configurazione di Cinema in ', 'Cinema configuration not found in ') + src }; }
  let n = 0;
  try {
    const sd = path.join(src, 'dati'), dd = path.join(userDir(), 'dati');
    fs.mkdirSync(dd, { recursive: true });
    for (const f of fs.readdirSync(sd)) if (/^fir-.*\.json$|^misure\.json$/.test(f)) { fs.copyFileSync(path.join(sd, f), path.join(dd, f)); n++; }
  } catch (e) {}
  return { ok: true, cfg, files: n };
});
ipcMain.handle('has-cinema', () => { try { return fs.statSync(path.join(app.getPath('appData'), 'Cinema', 'cabina-config.json')).isFile(); } catch (e) { return false; } });
ipcMain.handle('install-vbcable', () => new Promise(res => {
  const c = [path.join(process.resourcesPath || '', 'vbcable.ps1'), path.join(__dirname, 'build', 'vbcable.ps1')];
  const ps = c.find(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
  if (!ps) return res(9);
  const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps, '-lang', LANG], { windowsHide: true });
  p.on('exit', code => { log('[vbcable] uscita ' + code); res(code); }); p.on('error', () => res(8));
}));
ipcMain.handle('quit',() => { quitting = true; app.quit(); });
