'use strict';
// UI math only. The native post-map peak/reset case runs in --test-upmix.
const assert = require('node:assert/strict'), fs = require('node:fs');
const src = fs.readFileSync('app/calui.js', 'utf8');
const read = eval('(' + src.slice(src.indexOf('function levelDiagnostic('),src.indexOf('function paintLevelDiagnostic(')) + ')');
const map = [0,1,2,3,4,5,8,-1], peaks = [0,0,0,1,0,0,.125,0];
assert.equal(read(8,-20,-15,false,map,peaks,'it'),
 'Segnale di prova −20,0 dB · volume −15,0 dB · in tutto −35,0 dB · uscita 7, picco digitale −18,1 dBFS');
assert.equal(read(8,-20,-15,false,map,peaks,'en'),
 'Test signal −20.0 dB · volume −15.0 dB · total −35.0 dB · output 7, digital peak −18.1 dBFS');
assert.match(read(3,-16,-20,true,map,peaks,'it'), /in tutto muto · uscita 4, picco digitale 0,0 dBFS/);
assert.match(read(1,-16,-20,false,map,peaks,'it'), /nessun segnale/);
assert.doesNotMatch(read(9,-30,-28,false,map,peaks,'it'), /picco/);
assert.doesNotMatch(read(0,-30,-28,false,map,null,'it'), /picco/);
assert.doesNotMatch(read(0,-30,-28,false), /picco/);
// Only in Expert: Simple never shows the line, not even hidden in the page.
const paint = src.slice(src.indexOf('function paintLevelDiagnostic('),src.indexOf('function paintMeters('));
for (const ui of ['simple','expert']) {
 const added = [], els = {'#cMsg':{after:e=>{added.push(e);els['#levelDiagnostic']=e}}};
 const run = new Function('$','isEx','levelTest','A','outDb','levelDiagnostic','document','window', paint+';paintLevelDiagnostic()');
 run(q=>els[q], ()=>ui==='expert', {ch:3}, {E:{running:true,measuring:true,st:{outputMap:map},m:{portPeaks:peaks}},viaVirt:()=>true,camMode:()=>false,engineVolume:()=>({vol:-6,mute:false})}, ()=>-20, read, {createElement:()=>({})}, {RC_LANG:'it'});
 assert.equal(added.length, ui==='expert'?1:0, ui);
}
console.log('Levels diagnostics PASS');
