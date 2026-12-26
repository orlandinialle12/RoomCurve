'use strict';
// Pure DSP and simulated native routing. No devices or playback.
const assert = require('node:assert/strict'), fs = require('node:fs');
const DSP = require('../app/dsp.js');
const p = DSP.defPreset(), o = {layout:'5.1', fs:48000, art:true};
p.bm.on = true;
p.subs = {n:6, list:Array.from({length:5},(_,i)=>({out:6+i, gainDb:-4, inv:true, delayMs:2}))};
const cfg = () => DSP.engineConfig(p,o), base=cfg();
p.subTrim = {8:{out:6,db:-6},9:{out:7,db:3},10:{out:9,db:-8}};
const scale = 10**(-6/20);
assert.deepEqual(cfg().SubOut, [[6,8],[7,9],[8,10],[9,11],[10,12]]);
assert.equal(cfg().Sup[0].Gain, base.Sup[0].Gain*scale);
assert.deepEqual(cfg().Sup.slice(1),base.Sup.slice(1));
p.bassMimo=true;o.firB64={24:'mock'};
assert.equal(cfg().Sup[0].Gain,scale);
p.artch={fs:48000,dec:32,latMs:1,taps:[{8:[1,-1],9:[.5]}]};
for(let i=0;i<2;i++){
 assert.deepEqual(cfg().Art.Taps[0][8],[scale,-scale]);
 assert.deepEqual(cfg().Art.Taps[0][9],[.5]);
}
assert.deepEqual(p.artch.taps[0][8],[1,-1]);
Object.assign(o,{bypass:true,bypassSub:8,subOut:[[6,8]]});
assert.equal(cfg().Sup[0].Gain,1);
assert.equal(cfg().BypassSub,8);
assert.deepEqual(cfg().SubOut,[[6,8]]);

const src=fs.readFileSync('app/calui.js','utf8').replaceAll('\r','');
const part=src.slice(src.indexOf('const chDb='),src.indexOf('\n}',src.indexOf('function stopLevel()'))+2);
const c={chGain:{3:-16},level:-20,subs:{out:[6,7]}},C=()=>c;
const extraSubs=()=>[8,9],chans=()=>[0,1,2,3,4,5],outBaseNow=()=>[0,1,2,3,4,5,-1,-1];
let busy=false,levelTest=null;
const macOn=()=>false,camOff=()=>false,paintVol=()=>{},openMics=async()=>{},sleep=async()=>{};
const log=[],warnings=[];
const node=()=>({connect:(_,i,k)=>{if(k!=null)log.push(k)},disconnect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){},cancelAndHoldAtTime(){}},frequency:{},start(){},stop(){},context:{currentTime:0}});
const ac={sampleRate:8000,currentTime:0,createBufferSource:node,createGain:node,createBiquadFilter:node,createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)})};
const measOut=()=>null,A={D:{eng:{}},E:{st:{}},AC:ac,camMode:()=>false,chList:chans,audio(){},wch:(_,k)=>k,viaVirt:()=>true,
 stopAll(){const k=this.E.measSub;log.push('route '+k);this.E.st.outputMap=k?{[c.subs.out[k-8]]:k}:{}},
 measureEnd(){log.push('end')},toast:t=>warnings.push(t)};
const window={RC_LANG:'en'},NAMES={8:'Sub 2'};
const api=eval(part+'\n;({playPreview,stopLevel,chDb,outDb,levelChannels})');
(async()=>{
 assert.equal(api.chDb(8),-16);c.chGain[8]=-10;
 assert.equal(api.outDb(8),-30);assert.equal(api.outDb(3),-36);
 assert.equal(api.levelChannels().length,8);
 await api.playPreview(8);await api.playPreview(9);await api.playPreview(3);api.stopLevel();
 assert.deepEqual(log,['route 8',3,'route 9',3,'route 0',3,'end']);
 assert.equal(A.E.measSub,0);
 for(const out of [0,7,8,-1]){c.subs.out[0]=out;await api.playPreview(8)}
 assert.equal(warnings.length,4);assert.equal(log.length,7);
 await more();
 console.log('Extra sub levels PASS');
})().catch(e=>{console.error(e);process.exitCode=1});

// Moving one sub by hand moves only that one; the others keep the automatic level, and follow the next automatic run.
async function more(){
 const pick=(a,b)=>{const i=src.indexOf(a);assert(i>=0,a);return src.slice(i,src.indexOf(b,i))};
 const auto=pick("  if(ok.length){const old={},need={};","  for(const k of Object.keys(read)")+pick("  if(ok.includes(3))delete c.subAuto","\n");
 const hand=pick("else if(v==='ch'){","\n else if(v==='w')").replace("else if(v==='ch')","");
 const q={chGain:{3:-16},level:-20,volRead:{},subs:{out:[6,7]}};
 const run=new Function('C','read','goal','clamp','t','$','A','what','levelTest','outGain','extraSubs',
  src.slice(src.indexOf('const chDb='),src.indexOf('\n',src.indexOf('const chDb=')))+'\nconst c=C(),outDb=k=>Math.min(0,c.level+chDb(k));\nif(what==="auto"){const ok=Object.keys(read).map(Number);'+auto+'\n}else if(what==="hand")'+hand+'\nreturn [3,8,9].map(chDb)');
 const go=(what,o={})=>run(()=>q,o.read||{},-30,(x,a,b)=>Math.max(a,Math.min(b,x)),{value:o.v,dataset:{k:o.k}},()=>null,{save(){}},what,null,()=>1,()=>[8,9]);
 assert.deepEqual(go('read'),[-16,-16,-16]);              // old project: as before
 assert.deepEqual(go('hand',{k:3,v:-10}),[-10,-16,-16]);   // only the main sub moves
 assert.deepEqual(go('hand',{k:3,v:-8}),[-8,-16,-16]);
 assert.deepEqual(go('hand',{k:8,v:-4}),[-8,-4,-16]);      // only Sub 2 moves
 const a=go('auto',{read:{0:-40,3:-50}});                  // new automatic run: Sub 3 follows it, Sub 2 keeps its own value
 assert.equal(a[2],a[0]);assert.notEqual(a[2],-16);assert.equal(a[1],-4);
 const restore=new Function('cur','p',pick('Object.assign(cur,p,{id:cur.id','}else D.dsp.presets.push(p)')+';return cur');
 const old={id:'a',subTrim:{8:{out:6,db:-9}}};
 assert.equal(restore({...old},{name:'copia vecchia'}).subTrim,undefined);
 assert.deepEqual(restore({...old},{name:'copia',subTrim:{8:{out:6,db:-3}}}).subTrim,{8:{out:6,db:-3}});
}
