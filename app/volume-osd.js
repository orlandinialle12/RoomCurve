'use strict';
const path = require('node:path');
const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');

// One controller per main window. Only claim one predefined key set, on opt-in.
module.exports = function attachVolumeOsd(win, log) {
  const owner = win.webContents;
  const registered = [];
  let overlay, ready, timer, generation = 0, lastMute = 0;

  function reset() {
    generation++;
    clearTimeout(timer);
    for (const key of registered.splice(0)) globalShortcut.unregister(key);
    if (overlay && !overlay.isDestroyed()) overlay.destroy();
    overlay = ready = null;
    lastMute = 0;
  }

  function enable(event, active, fnKeys) {
    if (event.sender !== owner) return;
    if (active !== true) return reset();
    const actions = ['VolumeDown', 'VolumeUp', 'VolumeMute'];
    const keys = fnKeys === true ? ['F1', 'F2', 'VolumeMute'] : actions;
    if (registered.length && registered[0] === keys[0]) return;
    if (registered.length) reset();
    for (const [i, key] of keys.entries()) {
      const handle = () => {
        if (owner.isDestroyed() || owner.isLoadingMainFrame()) return;
        if (key === 'VolumeMute') {
          const now = Date.now(), repeat = now - lastMute < 450;
          lastMute = now;
          if (repeat) return;
        }
        owner.send('volume-key', actions[i]);
      };
      try {
        if (globalShortcut.register(key, handle)) {
          registered.push(key);
          continue;
        }
      } catch (err) { log('[volume] ' + err.message); }
      reset();
      owner.send('volume-unavailable');
      return;
    }
  }

  async function display(event, db, muted, cap) {
    if (event.sender !== owner || !registered.length || typeof muted !== 'boolean' ||
        !Number.isFinite(db) || !Number.isFinite(cap) || cap < -40 || cap > 12 || db < -60 || db > cap) return;
    const id = ++generation;
    clearTimeout(timer);
    try {
      if (!overlay || overlay.isDestroyed()) {
        overlay = new BrowserWindow({
          width: 384, height: 108, transparent: true, hasShadow: false, frame: false,
          show: false, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true,
          webPreferences: { partition: 'riquadro-volume', sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
        });
        overlay.setIgnoreMouseEvents(true);
        ready = overlay.loadFile(path.join(__dirname, 'volume-osd.html'));
      }
      await ready;
      if (id !== generation || overlay.isDestroyed()) return;
      const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      overlay.setPosition(Math.round(area.x + (area.width - 384) / 2), area.y + area.height - 144);
      await overlay.webContents.executeJavaScript(`paint(${db},${muted},${cap})`);
      if (id !== generation || overlay.isDestroyed()) return;
      overlay.showInactive();
      timer = setTimeout(() => {
        if (id === generation && !overlay.isDestroyed()) overlay.hide();
      }, 3050);
    } catch (err) {
      if (id !== generation) return;
      log('[volume] ' + err.message);
      if (overlay && !overlay.isDestroyed()) overlay.destroy();
    }
  }

  ipcMain.on('volume-keys', enable);
  ipcMain.on('volume-osd', display);
  owner.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) reset(); });
  owner.on('render-process-gone', reset);
  owner.once('destroyed', () => {
    reset();
    ipcMain.off('volume-keys', enable);
    ipcMain.off('volume-osd', display);
  });
};
