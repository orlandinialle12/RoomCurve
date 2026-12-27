'use strict';
const path = require('node:path');
const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');

// One controller per main window. Only claim one predefined key set, on opt-in.
module.exports = function attachVolumeOsd(win, log) {
  const owner = win.webContents;
  const registered = [];
  let overlay, ready, timer, generation = 0, lastMute = 0;

  // Discard the transparent surface after each burst. Leave key bindings intact.
  function closeOverlay() {
    generation++;
    clearTimeout(timer);
    const old = overlay;
    overlay = ready = null;
    if (old && !old.isDestroyed()) old.destroy();
  }

  function reset() {
    closeOverlay();
    for (const key of registered.splice(0)) globalShortcut.unregister(key);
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
        if (process.platform === 'win32') overlay.setAlwaysOnTop(true, 'screen-saver');
        const created = overlay;
        created.webContents.once('render-process-gone', () => {
          if (created === overlay) closeOverlay();
        });
        ready = overlay.loadFile(path.join(__dirname, 'volume-osd.html'));
      }
      // A stalled load or paint must not leave an invisible window around forever.
      timer = setTimeout(() => { if (id === generation) closeOverlay(); }, 4000);
      await ready;
      if (id !== generation || overlay.isDestroyed()) return;
      const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      overlay.setPosition(Math.round(area.x + (area.width - 384) / 2), area.y + area.height - 144);
      if (!overlay.isVisible()) {
        overlay.showInactive();
        if (process.platform === 'win32') overlay.moveTop();
      }
      await overlay.webContents.executeJavaScript(`paint(${db},${muted},${cap})`);
      if (id !== generation || overlay.isDestroyed()) return;
      overlay.webContents.invalidate();
      clearTimeout(timer);
      timer = setTimeout(() => { if (id === generation) closeOverlay(); }, 3050);
    } catch (err) {
      if (id !== generation) return;
      log('[volume] ' + err.message);
      closeOverlay();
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
