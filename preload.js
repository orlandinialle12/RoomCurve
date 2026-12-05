// RoomCurve - ponte sicuro tra interfaccia e sistema
const { contextBridge, ipcRenderer } = require('electron');
const inv = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
const CH = ['engine', 'tray'];
contextBridge.exposeInMainWorld('cabina', {
  engine: o => inv('engine-cmd', o),
  loadCfg: () => inv('cfg-load'),
  saveCfg: s => inv('cfg-save', s),
  saveBlob: (n, t) => inv('blob-save', n, t),
  loadBlob: n => inv('blob-load', n),
  saveText: (n, t) => inv('text-save', n, t),
  openText: exts => inv('text-open', exts),
  log: l => inv('log', l),
  openLogs: () => inv('open-logs'),
  setLogin: v => inv('set-login', v),
  getLogin: () => inv('get-login'),
  appInfo: () => inv('app-info'),
  openSound: () => inv('open-sound'),
  openSoundCpl: () => inv('open-sound-cpl'),
  openUrl: u => inv('open-url', u),
  quit: () => inv('quit'),
  installVbcable: () => inv('install-vbcable'),
  vbcableStatus: () => inv('vbcable-status'),
  rewReq: (m, p, b) => inv('rew-req', m, p, b),
  rewSend: files => inv('rew-send', files),
  openWavs: () => inv('open-wavs'),
  saveBundle: b => inv('save-bundle', b),
  lang: (() => { try { return ipcRenderer.sendSync('get-lang'); } catch (e) { return ''; } })(),
  setLang: l => ipcRenderer.send('set-lang', l),
  importCinema: () => inv('import-cinema'),
  hasCinema: () => inv('has-cinema'),
  on: (ch, cb) => { if (CH.includes(ch)) ipcRenderer.on(ch, (e, v) => cb(v)); }
});
