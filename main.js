// RoomCurve - processo principale: finestra, icona nella barra, avvio automatico, motore audio (nativo su Windows, CamillaDSP su Linux e macOS)
const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage, session, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const AICore = require('./app/ai-core.js');
const AIOllama = require('./app/ai-ollama.js');
const AIPrompt = require('./app/ai-prompt.js');

app.setName('RoomCurve');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const IS_WIN = process.platform === 'win32';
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
  try { const l = fs.readFileSync(langFile(), 'utf8').trim(); if (l === 'it' || l === 'en' || l === 'de') return l; } catch (e) {}
  if (IS_WIN) try { const out = require('child_process').execSync('reg query "HKCU\\Software\\RoomCurve" /v Language', { windowsHide: true }).toString();
    const m = out.match(/Language\s+REG_\w+\s+(\S+)/); if (m) { const c = m[1].trim(); return c === '1040' ? 'it' : c === '1031' ? 'de' : 'en'; } } catch (e) {}
  const loc = app.getLocale() || '';
  return /^it/i.test(loc) ? 'it' : /^de/i.test(loc) ? 'de' : 'en';
}
let LANG = 'it';
const T = (it, en, de) => LANG === 'en' ? en : LANG === 'de' ? (de || en) : it;
/* ---------- motore audio nativo ---------- */
function enginePath() {
  const c = [path.join(process.resourcesPath || '', 'engine', 'RoomCurveEngine.exe'),
    path.join(__dirname, 'engine', 'bin', 'publish', 'RoomCurveEngine.exe'),
    path.join(__dirname, 'engine', 'bin', 'Release', 'net8.0-windows', 'win-x64', 'publish', 'RoomCurveEngine.exe')];
  return c.find(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
}
function startEngine() {
  if (!IS_WIN) return;   // su Linux e macOS il suono lo elabora CamillaDSP
  const exe = enginePath();
  if (!exe) { send('engine', { ev: 'error', msg: T('Motore audio non trovato (RoomCurveEngine.exe)', 'Audio engine not found (RoomCurveEngine.exe)', 'Audio-Engine nicht gefunden (RoomCurveEngine.exe)') }); return; }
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
    if (tray && !app.__notified) { app.__notified = true; tray.displayBalloon && tray.displayBalloon({ title: 'RoomCurve', content: T('La correzione audio resta attiva qui. Clic sull\'icona per riaprire.', 'The audio correction keeps running here. Click the icon to reopen.', 'Die Audiokorrektur läuft hier weiter. Klick auf das Symbol zum erneuten Öffnen.') }); }
  });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F12' && i.control) win.webContents.toggleDevTools(); });
  win.webContents.on('console-message', (e, level, msg) => { if (level >= 3) log('[console] ' + msg); });
  win.webContents.on('did-finish-load', () => log('[avvio] interfaccia caricata'));
  win.webContents.on('render-process-gone', (e, d) => log('[console] interfaccia chiusa: ' + d.reason));
}
// stato mostrato nel menu dell'icona: profilo d'ascolto e Prima/Dopo (lo manda l'interfaccia)
let trayState = { profile: 'film', dspOn: true };
ipcMain.on('set-tray', (e, st) => { if (st && typeof st === 'object') { trayState = { profile: String(st.profile || 'film'), dspOn: st.dspOn !== false }; trayMenu(); } });
function trayMenu() {
  if (!tray) return;
  const prof = (k, it, en, de) => ({ label: T(it, en, de), type: 'radio', checked: trayState.profile === k, click: () => send('tray', 'profile:' + k) });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: T('Apri RoomCurve', 'Open RoomCurve', 'RoomCurve öffnen'), click: () => { win.show(); win.focus(); } },
    { type: 'separator' },
    prof('film', 'Film', 'Movies', 'Filme'), prof('music', 'Musica', 'Music', 'Musik'), prof('night', 'Notte (volume basso)', 'Night (low volume)', 'Nacht (geringe Lautstärke)'),
    { type: 'separator' },
    { label: T('Senza correzione (Prima)', 'Without correction (Before)', 'Ohne Korrektur (Vorher)'), type: 'checkbox', checked: !trayState.dspOn, click: () => send('tray', 'toggle-dsp') },
    { type: 'separator' },
    { label: T('Esci (ferma la correzione)', 'Exit (stops the correction)', 'Beenden (stoppt die Korrektur)'), click: () => { quitting = true; app.quit(); } }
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
  log('[avvio] RoomCurve ' + app.getVersion() + ' su ' + process.platform + ' ' + process.arch);
  const failed = lastUpdateFailed(), up = pendingUpdate(); if (up && !failed && installUpdate(up.file).ok) return;
  LANG = readLang();
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'speaker-selection', 'audioCapture'].includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => ['media', 'speaker-selection', 'audioCapture'].includes(perm));
  createWindow(); createTray(); startEngine();
  if (failed) setTimeout(() => offerManualUpdate(failed), 2500);
});
app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
app.on('before-quit', () => { quitting = true; engWanted = false; camStop(); try { engineCmd({ cmd: 'quit' }); } catch (e) {} setTimeout(() => { try { eng && eng.kill(); } catch (e) {} }, 800); });
app.on('window-all-closed', () => {});

/* ---------- IPC ---------- */
/* ---------- REW (localhost:4735) e file per altri programmi ---------- */
function rewHttp(method, pth, body) {
  return new Promise(res => {
    const data = body != null ? Buffer.from(JSON.stringify(body)) : null;
    const req = require('http').request({ host: '127.0.0.1', port: 4735, path: pth, method, headers: Object.assign({ Accept: 'application/json' }, data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}), timeout: 60000 }, r => {
      const ch = []; r.on('data', c => ch.push(c)); r.on('end', () => { const t = Buffer.concat(ch).toString('utf8'); let j = null; try { j = JSON.parse(t); } catch (e) {} res({ ok: r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, json: j, msg: r.statusCode >= 300 ? (j && (j.message || j.error) || t.slice(0, 200)) : '' }); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', err => res({ ok: false, status: 0, msg: T("REW non risponde: apri REW e attiva l'API (Preferenze > API > Start server)", 'REW does not answer: open REW and start the API (Preferences > API > Start server)', 'REW antwortet nicht: öffne REW und starte die API (Preferences > API > Start server)') + ' [' + err.code + ']' }));
    if (data) req.write(data); req.end();
  });
}
ipcMain.handle('rew-req', (e, method, pth, body) => rewHttp(method, pth, body));
ipcMain.handle('rew-send', async (e, files) => {
  const dir = path.join(require('os').tmpdir(), 'RoomCurve-REW', String(Date.now())); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const f of files) {
    const p = path.join(dir, path.basename(f.name)); fs.writeFileSync(p, Buffer.from(f.b64, 'base64'));
    const r = await rewHttp('POST', '/import/impulse-response', { path: p.replace(/\\/g, '/') });
    if (!r.ok) return { ok: false, n, msg: r.msg || ('REW: errore ' + r.status), dir };
    n++;
  }
  log('[rew] inviate ' + n + ' misure');
  return { ok: true, n, dir };
});
ipcMain.handle('open-wavs', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'WAV', extensions: ['wav'] }] });
  if (r.canceled) return [];
  return r.filePaths.slice(0, 64).map(p => ({ name: path.basename(p), b64: fs.readFileSync(p).toString('base64') }));
});
ipcMain.handle('save-bundle', async (e, b) => {
  const r = await dialog.showOpenDialog(win, { title: T('Scegli dove salvare i filtri', 'Choose where to save the filters', 'Wähle, wo die Filter gespeichert werden'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  let dir = path.join(r.filePaths[0], String(b.folder || 'RoomCurve').replace(/[<>:"/\\|?*]/g, '-')), i = 2;
  while (fs.existsSync(dir)) dir = path.join(r.filePaths[0], String(b.folder).replace(/[<>:"/\\|?*]/g, '-') + ' (' + (i++) + ')');
  for (const f of b.files || []) {
    const rel = String(f.name).split('/').map(x => x.replace(/[<>:"\\|?*]/g, '-')).filter(x => x && x !== '..');
    const p = path.join(dir, ...rel); fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, f.b64 != null ? Buffer.from(f.b64, 'base64') : Buffer.from(String(f.text), 'utf8'));
  }
  shell.openPath(dir);
  return dir;
});

ipcMain.on('get-lang', e => { e.returnValue = LANG; });
ipcMain.on('set-lang', (e, l) => { if (l !== 'it' && l !== 'en' && l !== 'de') return; LANG = l; try { fs.mkdirSync(userDir(), { recursive: true }); fs.writeFileSync(langFile(), l); } catch (err) {} trayMenu(); });
ipcMain.handle('engine-cmd', (e, o) => engineCmd(o));
// impostazioni: se config.json manca o è rovinato si riprende l'ultima copia di sicurezza valida (cartella backup, una al giorno)
ipcMain.handle('cfg-load', () => {
  try { const s = fs.readFileSync(cfgFile(), 'utf8'); JSON.parse(s); return s; } catch (e) {}
  try {
    const bdir = path.join(userDir(), 'backup'), list = fs.readdirSync(bdir).filter(f => /^config-.*\.json$/.test(f)).sort().reverse();
    for (const f of list) { try { const s = fs.readFileSync(path.join(bdir, f), 'utf8'); JSON.parse(s); log('[impostazioni] config.json mancante o rovinato: ripreso ' + f); return s; } catch (e) {} }
  } catch (e) {}
  return null;
});
ipcMain.handle('cfg-save', (e, s) => {
  try {
    const f = cfgFile(), bdir = path.join(userDir(), 'backup');
    fs.mkdirSync(userDir(), { recursive: true });
    if (fs.existsSync(f)) { fs.mkdirSync(bdir, { recursive: true }); const b = path.join(bdir, 'config-' + today() + '.json'); if (!fs.existsSync(b)) fs.copyFileSync(f, b); }
    fs.writeFileSync(f + '.tmp', s); fs.renameSync(f + '.tmp', f); return true;
  } catch (err) { log('cfg-save ' + err.message); return false; }
});
// Opzioni › «Ripristina una copia»: le copie di sicurezza (una al giorno) da scegliere; quella attuale viene salvata prima
ipcMain.handle('cfg-restore', async () => {
  try {
    const bdir = path.join(userDir(), 'backup'); let list = [];
    try { list = fs.readdirSync(bdir).filter(f => /^config-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse().slice(0, 6); } catch (e) {}
    if (!list.length) { await dialog.showMessageBox(win, { type: 'info', message: T('Non ci sono ancora copie di sicurezza.', 'There are no backups yet.', 'Es gibt noch keine Sicherungen.') }); return false; }
    const lab = f => { const d = f.slice(7, 17), st = fs.statSync(path.join(bdir, f)); return d + ' (' + Math.max(1, Math.round(st.size / 1024)) + ' KB)'; };
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: [...list.map(lab), T('Annulla', 'Cancel', 'Abbrechen')], cancelId: list.length, title: 'RoomCurve',
      message: T('Quale copia delle impostazioni vuoi ripristinare?', 'Which settings backup do you want to restore?', 'Welche Sicherung der Einstellungen möchtest du wiederherstellen?'),
      detail: T('Ogni giorno RoomCurve salva una copia di impostazioni, slot e calibrazioni. Quelle attuali vengono messe da parte prima (backup/config-prima-del-ripristino.json), poi il programma si riavvia.', 'Every day RoomCurve saves a copy of settings, slots and calibrations. The current ones are set aside first (backup/config-prima-del-ripristino.json), then the app restarts.', 'RoomCurve speichert jeden Tag eine Kopie von Einstellungen, Slots und Kalibrierungen. Die aktuellen werden vorher beiseitegelegt (backup/config-prima-del-ripristino.json), dann startet das Programm neu.') });
    if (r.response >= list.length) return false;
    const src = path.join(bdir, list[r.response]); JSON.parse(fs.readFileSync(src, 'utf8'));
    try { fs.copyFileSync(cfgFile(), path.join(bdir, 'config-prima-del-ripristino.json')); } catch (e) {}
    fs.copyFileSync(src, cfgFile()); log('[impostazioni] ripristinata la copia ' + list[r.response]);
    app.relaunch(); quitAll(); return true;
  } catch (err) { log('[impostazioni] ripristino: ' + err.message); return false; }
});
ipcMain.handle('blob-save', (e, name, text) => { try { const d = path.join(userDir(), 'dati'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, path.basename(name)), text); return true; } catch (err) { return false; } });
ipcMain.handle('blob-load', (e, name) => { try { return fs.readFileSync(path.join(userDir(), 'dati', path.basename(name)), 'utf8'); } catch (err) { return null; } });
ipcMain.handle('image-save', async (e, name, dataUrl) => {
  const m = /^data:image\/png;base64,(.+)$/.exec(String(dataUrl || '')); if (!m) return false;
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), path.basename(name)), filters: [{ name: 'PNG', extensions: ['png'] }] });
  if (r.canceled || !r.filePath) return false; fs.writeFileSync(r.filePath, Buffer.from(m[1], 'base64')); return r.filePath;
});
ipcMain.handle('text-save', async (e, name, text) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name) });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, text); return r.filePath;
});
ipcMain.handle('text-open', async (e, exts) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'File', extensions: exts && exts.length ? exts : ['*'] }, { name: T('Tutti i file', 'All files', 'Alle Dateien'), extensions: ['*'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  try { return { name: path.basename(r.filePaths[0]), text: fs.readFileSync(r.filePaths[0], 'utf8') }; } catch (err) { return null; }
});
ipcMain.handle('log', (e, line) => { log(line); return true; });
// ultimi registri, per il pacchetto d'aiuto (al massimo 3 giorni, 300 kB ciascuno)
ipcMain.handle('logs-read', (e, n) => { try { const d = path.join(userDir(), 'registro'); return fs.readdirSync(d).filter(f => f.endsWith('.log')).sort().slice(-Math.min(5, +n || 3)).map(f => { const t = fs.readFileSync(path.join(d, f), 'utf8'); return { file: f, text: t.slice(-300000) }; }); } catch (err) { return []; } });
ipcMain.handle('open-logs', () => shell.openPath(path.join(userDir(), 'registro')));
ipcMain.handle('set-login', (e, on) => { app.setLoginItemSettings({ openAtLogin: !!on, args: ['--nascosto'] }); return true; });
ipcMain.handle('get-login', () => app.getLoginItemSettings({ args: ['--nascosto'] }).openAtLogin);
ipcMain.handle('app-info', () => {
  const packageType = process.env.APPIMAGE
    ? 'appimage'
    : process.platform === 'linux' && (fs.existsSync('/var/lib/rpm') || fs.existsSync('/usr/lib/sysimage/rpm'))
      ? 'rpm'
      : 'deb';
  return { version: app.getVersion(), data: userDir(), engine: IS_WIN && !!enginePath(), platform: process.platform, arch: process.arch, appimage: !!process.env.APPIMAGE, packageType };
});
ipcMain.handle('open-sound', () => IS_WIN && shell.openExternal('ms-settings:sound'));
ipcMain.handle('open-sound-cpl', () => { if (!IS_WIN) return false; spawn('control.exe', ['mmsys.cpl'], { detached: true, stdio: 'ignore' }).unref(); return true; });
// grafico negli appunti (se la copia dal programma non riesce)
ipcMain.handle('copy-image', (e, d) => { if (typeof d !== 'string' || !d.startsWith('data:image/png;base64,')) return false; clipboard.writeImage(nativeImage.createFromDataURL(d)); return true; });
ipcMain.handle('clipboard-read-text', () => clipboard.readText().slice(0, 20000));
ipcMain.handle('clipboard-write-text', (e, text) => {
  if (typeof text !== 'string' || text.length > 20000) return false;
  clipboard.writeText(text);
  return true;
});
ipcMain.handle('open-url', (e, u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return true; });
ipcMain.handle('vbcable-status', () => new Promise(res => {
  if (!IS_WIN) return res('na');
  const c = [path.join(process.resourcesPath || '', 'vbcable.ps1'), path.join(__dirname, 'build', 'vbcable.ps1')];
  const ps = c.find(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
  if (!ps) return res('unknown');
  let out = '';
  const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps, '-status'], { windowsHide: true });
  p.stdout.on('data', d => { out += d; });
  p.on('exit', () => { const v = (out.trim().split(/\s+/).pop() || 'unknown'); log('[vbcable] stato ' + v); res(v); }); p.on('error', () => res('unknown'));
}));
ipcMain.handle('install-vbcable', () => new Promise(res => {
  if (!IS_WIN) return res(9);
  const c = [path.join(process.resourcesPath || '', 'vbcable.ps1'), path.join(__dirname, 'build', 'vbcable.ps1')];
  const ps = c.find(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
  if (!ps) return res(9);
  const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps, '-lang', LANG], { windowsHide: true });
  p.on('exit', code => { log('[vbcable] uscita ' + code); res(code); }); p.on('error', () => res(8));
}));
ipcMain.handle('quit',() => { quitting = true; app.quit(); });

/* ---------- CamillaDSP (Linux, macOS, e Windows se scelto): il programma esterno che elabora il suono ---------- */
let cam = null, camWanted = false, camArgs = null, camRestarts = 0;
const camDir = () => path.join(userDir(), 'camilladsp');
const exeName = IS_WIN ? 'camilladsp.exe' : 'camilladsp';
const isFile = p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };
function camFind(pref) {
  const home = require('os').homedir();
  const c = [pref, path.join(camDir(), exeName), path.join(home, exeName), path.join(home, 'camilladsp', exeName), path.join(home, 'bin', exeName), path.join(home, '.local', 'bin', exeName),
    '/usr/local/bin/camilladsp', '/usr/bin/camilladsp', '/opt/homebrew/bin/camilladsp', '/opt/camilladsp/camilladsp']
    .concat(String(process.env.PATH || '').split(path.delimiter).filter(Boolean).map(d => path.join(d, exeName)));
  return c.find(p => p && isFile(p)) || null;
}
function camStart(exe, port) {
  camStop(); camWanted = true; camArgs = [exe, port];
  // -w: aspetta la configurazione dal websocket (la manda l'interfaccia); solo su questo PC (127.0.0.1)
  try { cam = spawn(exe, ['-w', '-p', String(port), '-a', '127.0.0.1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { send('cam', { ev: 'error', msg: e.message }); return false; }
  const lg = d => String(d).split(/\r?\n/).filter(Boolean).forEach(l => { log('[camilladsp] ' + l.slice(0, 400)); if (/ERROR|panicked/i.test(l)) send('cam', { ev: 'log', msg: l.slice(0, 300) }); });
  cam.stdout.on('data', lg); cam.stderr.on('data', lg);
  cam.on('error', e => { log('[camilladsp] ' + e.message); send('cam', { ev: 'error', msg: e.message }); });
  cam.on('exit', code => {
    log('[camilladsp] uscito con codice ' + code); cam = null; send('cam', { ev: 'exit', code });
    if (camWanted && !quitting && camRestarts++ < 20) setTimeout(() => { if (camWanted && !cam) { camStart(...camArgs); send('cam', { ev: 'restarted' }); } }, 1500);
  });
  log('[camilladsp] avviato ' + exe + ' porta ' + port);
  return true;
}
function camStop() { camWanted = false; if (cam) { try { cam.kill(); } catch (e) {} cam = null; } }
function run(cmd, args) {
  return new Promise(res => { let out = '', err = ''; let p; try { p = spawn(cmd, args, { windowsHide: true }); } catch (e) { return res({ code: -1, out: '', err: e.message }); }
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; }); p.on('error', e => res({ code: -1, out, err: e.message })); p.on('exit', code => res({ code, out, err })); });
}
ipcMain.handle('cam-find', (e, pref) => camFind(pref));
ipcMain.handle('cam-start', (e, exe, port) => camStart(exe, port || 1234));
ipcMain.handle('cam-stop', () => { camStop(); return true; });
ipcMain.handle('cam-running', () => !!cam);
ipcMain.handle('cam-pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: T('Dov\'è il programma camilladsp?', 'Where is the camilladsp program?', 'Wo ist das Programm camilladsp?'), properties: ['openFile'] });
  return r.canceled ? null : r.filePaths[0];
});
// scrive i FIR in file WAV che CamillaDSP legge; restituisce i percorsi completi
ipcMain.handle('cam-files', (e, files) => {
  const d = camDir(); fs.mkdirSync(d, { recursive: true });
  return (files || []).map(f => { const p = path.join(d, path.basename(f.name)); fs.writeFileSync(p, Buffer.from(f.b64, 'base64')); return p; });
});
// PulseAudio / PipeWire: elenco delle uscite e scheda virtuale "RoomCurve" a 8 canali
ipcMain.handle('pulse-sinks', async () => {
  const r = await run('pactl', ['list', 'short', 'sinks']);
  if (r.code !== 0) return { ok: false, msg: r.err || 'pactl non trovato' };
  const def = (await run('pactl', ['get-default-sink'])).out.trim();
  return { ok: true, def, sinks: r.out.split('\n').filter(Boolean).map(l => { const c = l.split('\t'); const m = /(\d+)ch\s+(\d+)Hz/.exec(c[3] || ''); return { name: c[1], ch: m ? +m[1] : 2, rate: m ? +m[2] : 48000 }; }) };
});
ipcMain.handle('pulse-virtual', async (e, makeDefault) => {
  const l = await run('pactl', ['list', 'short', 'sinks']);
  if (l.code !== 0) return { ok: false, msg: l.err || 'pactl non trovato' };
  if (!l.out.split('\n').some(x => x.split('\t')[1] === 'roomcurve')) {
    const r = await run('pactl', ['load-module', 'module-null-sink', 'sink_name=roomcurve', 'sink_properties=device.description=RoomCurve', 'channels=8',
      'channel_map=front-left,front-right,front-center,lfe,rear-left,rear-right,side-left,side-right']);
    if (r.code !== 0) return { ok: false, msg: r.err };
    log('[pulse] creata la scheda virtuale roomcurve');
  }
  if (makeDefault) await run('pactl', ['set-default-sink', 'roomcurve']);
  return { ok: true };
});

/* ---------- telecomando dal telefono: una pagina web sulla rete di casa (solo con il codice segreto) ---------- */
const http = require('http'), os = require('os');
let remSrv = null, remKey = '', remPort = 8780, remState = {};
const lanIps = () => Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address);
function remoteStop() { if (remSrv) { try { remSrv.close(); } catch (e) {} remSrv = null; } }
function remoteStart(port, key) {
  remoteStop(); remKey = String(key || ''); remPort = port;
  if (remKey.length < 6) return Promise.resolve({ ok: false, msg: 'codice troppo corto' });
  const page = fs.readFileSync(path.join(__dirname, 'app', 'remote.html'));
  const srv = http.createServer((q, r) => {
    let u; try { u = new URL(q.url, 'http://x'); } catch (e) { r.writeHead(400); return r.end(); }
    if (u.searchParams.get('k') !== remKey) { r.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return r.end('RoomCurve: codice sbagliato / wrong code'); }
    const hdr = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    if (u.pathname === '/') { r.writeHead(200, { ...hdr, 'Content-Type': 'text/html; charset=utf-8' }); return r.end(page); }
    if (u.pathname === '/api') {
      const c = u.searchParams.get('c');
      if (c && ['vol', 'volset', 'mute', 'ab', 'prof', 'preset', 'loud', 'swap'].includes(c)) send('remote', { c, v: String(u.searchParams.get('v') || '').slice(0, 40) });
      return setTimeout(() => { r.writeHead(200, { ...hdr, 'Content-Type': 'application/json' }); r.end(JSON.stringify(remState)); }, c ? 300 : 0);
    }
    r.writeHead(404); r.end();
  });
  return new Promise(res => {
    srv.once('error', e => { log('[telecomando] ' + e.message); res({ ok: false, msg: e.code === 'EADDRINUSE' ? 'porta ' + port + ' già in uso' : e.message }); });
    srv.listen(port, '0.0.0.0', () => { remSrv = srv; log('[telecomando] attivo sulla porta ' + port); res({ ok: true, ips: lanIps(), port }); });
  });
}
ipcMain.handle('remote-set', (e, o) => o && o.on ? remoteStart(+o.port || 8780, o.key) : (remoteStop(), { ok: true, off: true }));
ipcMain.on('remote-state', (e, st) => { if (st && typeof st === 'object') remState = st; });

/* ---------- assistente IA locale: richieste solo al servizio Ollama sul PC ---------- */
function ollamaRequest(method, pathname, body, timeoutMs) {
  return new Promise(resolve => {
    let settled = false, size = 0, requestError = '';
    const chunks = [];
    const finish = result => { if (settled) return; settled = true; resolve(result); };
    const data = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      hostname: '127.0.0.1', port: 11434, path: pathname, method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {},
      timeout: timeoutMs || 10000
    }, res => {
      res.on('data', chunk => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) { requestError = 'Risposta del modello troppo grande.'; req.destroy(new Error(requestError)); return; }
        chunks.push(chunk);
      });
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode < 200 || res.statusCode >= 300) {
          let reason = '';
          try { const json = JSON.parse(text); reason = json.error || ''; } catch (e) {}
          finish({ ok: false, error: reason || `Ollama ha risposto con HTTP ${res.statusCode}.` });
          return;
        }
        try { finish({ ok: true, data: JSON.parse(text) }); }
        catch (e) { finish({ ok: false, error: 'Risposta non valida da Ollama.' }); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', err => finish({ ok: false, error: requestError || (err.message === 'timeout'
      ? 'Ollama non ha risposto in tempo. Riprova o scegli un modello più capace.'
      : 'Ollama non è raggiungibile su questo PC. Installalo e avvialo, poi aggiorna i modelli.') }));
    if (data) req.write(data);
    req.end();
  });
}
ipcMain.handle('ai-models', async () => {
  const result = await ollamaRequest('GET', '/api/tags');
  if (!result.ok) return result;
  const models = result.data && Array.isArray(result.data.models)
    ? result.data.models.map(x => x && typeof x.name === 'string' ? x.name : '').filter(Boolean)
    : [];
  return { ok: true, models };
});
ipcMain.handle('ai-chat', async (e, input) => {
  if (!input || typeof input !== 'object' || typeof input.model !== 'string' || typeof input.message !== 'string') {
    return { ok: false, error: 'Richiesta IA non valida.' };
  }
  const model = input.model.trim(), message = input.message.trim();
  if (!model || model.length > 200 || !message || message.length > 4000) return { ok: false, error: 'La domanda o il modello selezionato non sono validi.' };
  let context;
  try {
    context = JSON.stringify(input.context == null ? {} : input.context);
    if (context.length > 20000) return { ok: false, error: 'Il contesto da analizzare è troppo grande.' };
  } catch (err) { return { ok: false, error: 'Contesto IA non valido.' }; }
  const tags = await ollamaRequest('GET', '/api/tags');
  if (!tags.ok) return tags;
  const models = tags.data && Array.isArray(tags.data.models) ? tags.data.models.map(x => x && x.name).filter(Boolean) : [];
  if (!models.includes(model)) return { ok: false, error: 'Il modello selezionato non è più disponibile. Aggiorna l’elenco.' };
  const history = Array.isArray(input.history) ? input.history.slice(-2).filter(x =>
    x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string' && x.content.length <= 1000)
    .map(x => ({ role: x.role, content: x.content })) : [];
  try {
    const messages = AIPrompt.buildMessages({ message, context: JSON.parse(context), history, language: input.language });
    const result = await ollamaRequest('POST', '/api/chat', AIOllama.chatRequest(model, messages), AIOllama.CHAT_TIMEOUT_MS);
    if (!result.ok) return result;
    const content = result.data && result.data.message && result.data.message.content;
    if (typeof content !== 'string') return { ok: false, error: 'Il modello non ha restituito una risposta.' };
    return { ok: true, ...AICore.parseResponse(content) };
  } catch (err) {
    return { ok: false, error: 'Il modello ha restituito una risposta non valida o non è riuscito a completare la richiesta. Riprova con una domanda più specifica.' };
  }
});

/* ---------- aggiornamenti: scarica la nuova versione da GitHub e la installa ----------
   Windows: installazione silenziosa e riavvio del programma; Linux (AppImage): sostituisce il file e riparte;
   Mac e .deb: apre il file scaricato (va trascinato/installato a mano). Con "da solo" si installa al prossimo avvio. */
const updDir = () => path.join(userDir(), 'aggiornamenti');
const { newer, download, verifySha256 } = require('./updater.js');
// L'installer va avviato solo quando RoomCurve è chiuso del tutto: se un suo processo (motore audio, finestre di Electron)
// tiene aperti i file, l'installer non li può sostituire, rinuncia e riapre la versione vecchia. Si passa da cmd (niente file
// di script, che l'antivirus può togliere): aspetta 3 secondi, poi l'installer stesso aspetta che RoomCurve sia sparito
// (build/installer.nsh, customInit) e chiude a forza quello che resta.
function launchAfterQuit(file, args) {
  const q = s => '"' + s + '"';
  const line = 'ping -n 4 127.0.0.1 >nul & start "" ' + q(file) + (args.length ? ' ' + args.join(' ') : '');
  const p = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', q(line)], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
  p.on('error', err => log('[aggiornamento] avvio installer: ' + err.message));
  p.unref();
}
function quitAll() {
  quitting = true; engWanted = false; camStop(); try { engineCmd({ cmd: 'quit' }); } catch (e) {}
  // il motore ha mezzo secondo per chiudersi da solo, poi si chiude a forza
  setTimeout(() => { try { if (eng && eng.exitCode == null) eng.kill(); } catch (e) {} app.quit(); }, 500);
}
function installUpdate(file) {
  try {
    if (!isFile(file)) return { ok: false, msg: 'file non trovato' };
    // verifica l'integrità del file scaricato con il checksum SHA256, se disponibile
    const j = loadPronto();
    if (j && j.sha && isFile(j.sha)) {
      if (!verifySha256(file, j.sha)) { log('[aggiornamento] checksum non corrispondente: installazione annullata'); return { ok: false, msg: 'checksum non corrispondente' }; }
    }
    if (IS_WIN) {
      // l'installer stesso fa tutto, come gli aggiornamenti standard di Electron: aspetta che RoomCurve si chiuda (se serve lo chiude),
      // installa in silenzio e riapre la versione nuova (--force-run). Niente script PowerShell: l'antivirus li blocca.
      // Un segno su disco permette al prossimo avvio di capire se l'aggiornamento non è riuscito (vedi lastUpdateFailed).
      let ver = ''; try { ver = JSON.parse(fs.readFileSync(path.join(updDir(), 'pronto.json'), 'utf8')).version || ''; } catch (e) {}
      try { fs.writeFileSync(path.join(updDir(), 'tentativo.json'), JSON.stringify({ version: ver, from: app.getVersion(), file, time: Date.now() })); } catch (e) {}
      try { fs.unlinkSync(path.join(updDir(), 'aggiorna.ps1')); } catch (e) {}
      launchAfterQuit(file, ['/S', '--updated', '--force-run']);
    }
    else if (process.platform === 'linux' && process.env.APPIMAGE && /\.AppImage$/i.test(file)) {
      const t = process.env.APPIMAGE; fs.copyFileSync(file, t + '.nuovo'); fs.chmodSync(t + '.nuovo', 0o755); fs.renameSync(t + '.nuovo', t);
      spawn(t, [], { detached: true, stdio: 'ignore' }).unref();
    } else { shell.openPath(file); return { ok: true, manual: true }; }
    try { fs.unlinkSync(path.join(updDir(), 'pronto.json')); } catch (e) {}
    log('[aggiornamento] installo ' + path.basename(file));
    quitAll();
    return { ok: true };
  } catch (err) { log('[aggiornamento] ' + err.message); return { ok: false, msg: err.message }; }
}
ipcMain.handle('update-download', async (e, o) => {
  try {
    fs.mkdirSync(updDir(), { recursive: true });
    const dest = path.join(updDir(), path.basename(o.name));
    if (!isFile(dest)) await download(o.url, dest, p => send('upd', { p }));
    // scarica anche il checksum SHA256 generato dal workflow di build, per verificare l'integrità prima di installare
    const shaUrl = o.url + '.sha256';
    const shaDest = dest + '.sha256';
    try { await download(shaUrl, shaDest); } catch (err) { log('[aggiornamento] checksum non disponibile (' + err.message + ')'); }
    fs.writeFileSync(path.join(updDir(), 'pronto.json'), JSON.stringify({ file: dest, version: o.version, auto: !!o.auto, sha: isFile(shaDest) ? shaDest : null }));
    log('[aggiornamento] scaricata la versione ' + o.version);
    return { ok: true, file: dest };
  } catch (err) { log('[aggiornamento] ' + err.message); return { ok: false, msg: err.message }; }
});
ipcMain.handle('update-install', (e, file) => installUpdate(file));
ipcMain.handle('update-ready', () => { try { const j = JSON.parse(fs.readFileSync(path.join(updDir(), 'pronto.json'), 'utf8')); return newer(j.version, app.getVersion()) && isFile(j.file) ? j : null; } catch (e) { return null; } });
// all'avvio: aggiornamento già scaricato e "da solo" attivo -> lo installa prima di aprire; vecchi file -> via
// l'ultimo aggiornamento è riuscito? se dopo il tentativo la versione è ancora vecchia, non si riprova in silenzio (niente chiusure a ripetizione):
// si propone l'installazione normale, con le sue finestre
function loadPronto() {
  try { return JSON.parse(fs.readFileSync(path.join(updDir(), 'pronto.json'), 'utf8')); } catch (e) { return null; }
}
function lastUpdateFailed() {
  try {
    const f = path.join(updDir(), 'tentativo.json'), t = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f);
    if (t.version && newer(t.version, app.getVersion())) { log('[aggiornamento] non riuscito: dopo il tentativo c\'è ancora la ' + app.getVersion() + ' (voleva la ' + t.version + ')'); return isFile(t.file) ? t : null; }
    if (t.version) log('[aggiornamento] riuscito: ' + (t.from || '?') + ' -> ' + app.getVersion());
  } catch (e) {}
  return null;
}
async function offerManualUpdate(t) {
  try {
    const r = await dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, { type: 'warning', buttons: [T('Installa adesso', 'Install now', 'Jetzt installieren'), T('Più tardi', 'Later', 'Später')], defaultId: 0, cancelId: 1,
      title: 'RoomCurve', message: T('L\'aggiornamento automatico alla versione ' + t.version + ' non è riuscito.', 'The automatic update to version ' + t.version + ' did not work.', 'Das automatische Update auf Version ' + t.version + ' ist fehlgeschlagen.'),
      detail: T('RoomCurve si chiude e si apre l\'installazione normale: segui le sue finestre. Le tue impostazioni e calibrazioni restano.', 'The normal setup will open: follow its windows (if it asks to close RoomCurve, answer OK). Your settings and calibrations are kept.', 'Das normale Setup öffnet sich: folge seinen Fenstern (wenn es fragt, ob RoomCurve geschlossen werden soll, mit OK antworten). Deine Einstellungen und Kalibrierungen bleiben erhalten.') });
    if (r.response === 0) { log('[aggiornamento] apro l\'installazione normale (dopo aver chiuso RoomCurve)'); if (IS_WIN) { launchAfterQuit(t.file, []); quitAll(); } else shell.openPath(t.file); }
  } catch (e) { log('[aggiornamento] ' + e.message); }
}
function pendingUpdate() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(updDir(), 'pronto.json'), 'utf8'));
    if (newer(j.version, app.getVersion()) && isFile(j.file)) return j.auto && (IS_WIN || process.env.APPIMAGE) ? j : null;
  } catch (e) {}
  try { for (const f of fs.readdirSync(updDir())) fs.unlinkSync(path.join(updDir(), f)); } catch (e) {}
  return null;
}
