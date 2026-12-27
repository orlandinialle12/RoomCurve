// Run the actual browser worker scripts in an isolated, DOM-free JS context.
// No devices, storage, playback, or production measurement data.
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {fakeMeasurements}=require('./ui-comune');
const CAL=require('../app/calmath.js'),DSP=require('../app/dsp.js');
const M=JSON.parse(fakeMeasurements());
M.positions=M.positions.slice(0,3);
M.lp=1;M.bz=1; // exercise the new-measurement/timing path
const groups=Object.fromEntries(['fr','c','sur','rear','sub','k0','k1','k2','k4','k5','k6','k7'].map(g=>
  [g,{base:'music',pts:CAL.targetPts('music'),lo:null,hi:null}]));
const c={mode:'peq',arr:'chair',groups,firstWeight:2,maxBoost:6,maxCut:12,limit:500,
  subOffset:10,bassTrim:0,art:{on:false,set:'front',hp:40,mimo:false},
  subs:{n:1,out:[]},bm:{on:true,xover:80},bmx:{},intensity:'normal',fm2:1,
  fMix:200,pre:1024,same:true,fdw:false};
const p=DSP.defPreset('worker test'),channels=['fr','c','sur'];
const plans=[80,100].map((hz,i)=>({groups:channels,hz,values:Object.fromEntries(channels.map(g=>[g,hz])),...(i?{}:{baseline:true})}));
const input={M,c,p,plans},before=JSON.stringify(input),msgs=[];
const context=vm.createContext({structuredClone,atob,btoa,postMessage:m=>msgs.push(m)});
context.self=context;
context.importScripts=(...files)=>files.forEach(file=>vm.runInContext(
  fs.readFileSync(path.join(__dirname,'../app',file),'utf8'),context,{filename:file}));
context.importScripts('xover-worker.js');
context.onmessage({data:input});
assert(!msgs.some(m=>m.error),msgs.find(m=>m.error)?.error);
assert.equal(msgs.length,3);
assert.equal(msgs[2].done,true);
for(let i=0;i<plans.length;i++){
  const row=msgs[i].row;
  assert.equal(row.plan.hz,plans[i].hz);
  assert(Number.isFinite(row.cost));
  assert(Number.isFinite(row.reserve));
  assert.equal(row.metrics.length,5); // L, R, C, Ls, Rs
}
assert.notEqual(msgs[0].row.cost,msgs[1].row.cost);
assert.equal(JSON.stringify(input),before);
console.log('Crossover worker full recomputation PASS');
