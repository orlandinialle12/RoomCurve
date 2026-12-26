'use strict';
// UI math only. The native post-map peak/reset case runs in --test-upmix.
const assert = require('node:assert/strict'), fs = require('node:fs');
const src = fs.readFileSync('app/calui.js', 'utf8');
const read = eval('(' + src.slice(src.indexOf('function levelDiagnostic('),src.indexOf('function paintLevelDiagnostic(')) + ')');
const map = [0,1,2,3,4,5,8,-1], peaks = [0,0,0,1,0,0,.125,0];
assert.equal(read(8,-20,-15,false,map,peaks),
 'Test -20.0 dB · Master -15.0 dB · Σ -35.0 dB · OUT 7 PCM peak -18.1 dBFS');
assert.match(read(3,-16,-20,true,map,peaks), /MUTE.*OUT 4 PCM peak 0.0 dBFS/);
assert.match(read(1,-16,-20,false,map,peaks), /−∞ dBFS/);
assert.doesNotMatch(read(9,-30,-28,false,map,peaks), /peak/);
assert.doesNotMatch(read(0,-30,-28,false,map,null), /peak/);
assert.doesNotMatch(read(0,-30,-28,false), /peak/);
console.log('Levels diagnostics PASS');
