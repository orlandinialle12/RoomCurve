'use strict';
// Run with node test/volume-osd.js. No Electron session, audio devices or OS shortcuts.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ipcMain = new EventEmitter(), keys = new Map(), messages = [], paints = [];
const owner = Object.assign(new EventEmitter(), {
  isDestroyed: () => false, isLoadingMainFrame: () => false,
  send: (...args) => messages.push(args)
});
let busy, visible = false;
class BrowserWindow {
  constructor(options) {
    assert.equal(options.focusable, false);
    this.webContents = { executeJavaScript: async code => paints.push(code) };
  }
  setIgnoreMouseEvents(value) { assert(value); }
  async loadFile() {}
  setPosition() {}
  showInactive() { visible = true; }
  destroy() { this.dead = true; visible = false; }
  isDestroyed() { return this.dead; }
}
const electron = {
  BrowserWindow, ipcMain,
  screen: { getCursorScreenPoint: () => ({}), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
  globalShortcut: {
    register(key, cb) { if (key === busy) return false; keys.set(key, cb); return true; },
    unregister(key) { keys.delete(key); }
  }
};
const file = path.resolve(__dirname, '../app/volume-osd.js');
const ctx = { module: {}, __dirname: path.dirname(file), setTimeout, clearTimeout,
  require: id => id === 'electron' ? electron : require(id) };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx);
ctx.module.exports({ webContents: owner }, assert.fail);
const emit = (ch, ...args) => ipcMain.emit(ch, { sender: owner }, ...args);
const flush = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  ipcMain.emit('volume-keys', { sender: {} }, true);
  assert.equal(keys.size, 0);
  busy = 'VolumeMute';
  emit('volume-keys', true);
  assert.equal(keys.size, 0);
  assert.deepEqual(messages.pop(), ['volume-unavailable']);
  busy = null;
  emit('volume-keys', true);
  assert.equal(keys.size, 3);
  emit('volume-keys', true, true);
  assert.deepEqual([...keys.keys()], ['F1', 'F2', 'VolumeMute']);
  keys.get('F1')(); keys.get('F2')();
  assert.deepEqual(messages.splice(0), [['volume-key','VolumeDown'],['volume-key','VolumeUp']]);
  emit('volume-keys', true, 'untrusted');
  assert.deepEqual([...keys.keys()], ['VolumeDown','VolumeUp','VolumeMute']);
  busy = 'F2';
  emit('volume-keys', true, true);
  assert.equal(keys.size, 0);
  assert.deepEqual(messages.pop(), ['volume-unavailable']);
  busy = null;
  emit('volume-keys', true);
  keys.get('VolumeMute')();
  keys.get('VolumeMute')();
  assert.deepEqual(messages, [['volume-key', 'VolumeMute']]);
  emit('volume-osd', 1, false, 0);
  emit('volume-osd', -25, false, 0);
  emit('volume-osd', -25, true, 0);
  await flush();
  assert.deepEqual(paints, ['paint(-25,true,0)']);
  assert(visible);
  emit('volume-keys', false);
  assert(!visible);
  assert.equal(keys.size, 0);
  emit('volume-keys', true);
  emit('volume-osd', -28, false, 0);
  owner.emit('destroyed');
  await flush();
  assert(!visible);
  assert.equal(keys.size, 0);
  assert.equal(ipcMain.listenerCount('volume-osd'), 0);
  console.log('PASS volume OSD');
})().catch(err => { console.error(err); process.exitCode = 1; });
