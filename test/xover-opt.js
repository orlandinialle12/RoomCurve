const assert = require('node:assert/strict');
const api = require('../app/xover-opt.js');
const scores={fr:{60:{s:0},80:{s:1},90:{s:3}},sur:{80:{s:5},90:{s:3}},ctr:{}};
const c={bm:{on:true,xover:70},bmx:{ctr:'large',fr:60}};
const rows=api.rank(scores,c.bmx);
assert.deepEqual(rows.map(x=>x.hz),[90,80]);
assert.equal(api.rank(scores).length,0);
api.apply(c,rows);
assert.deepEqual(c.bmx,{fr:null,ctr:'large',sur:null});
assert.equal(c.bm.xover,90);
assert.deepEqual(api.rank({fr:{80:{s:NaN}}}),[]);
assert.equal(api.panel(api.inspect({}),false),'');
const cal=require('../app/calmath.js');
const h={re:cal.GRID.map(()=>1),im:cal.GRID.map(()=>0)};
const flat=cal.xoScore([{main:h,sub:h}],80,48000,false);
assert.ok(api.rank({fr:{80:flat}})[0].cost<.01);
assert.deepEqual(api.rank(scores,{fr:'large',ctr:'large',sur:'large'}),[]);
assert.deepEqual(api.rank(scores,c.bmx,{sur:81}).map(r=>r.hz),[90]);
assert.deepEqual(api.rank({fr:{150:{s:0}}},{},{fr:151}),[]);
assert.deepEqual(api.rank(scores,c.bmx,{fr:NaN}),[]);
assert.equal(api.apply(c,[]),false);
const stale={bm:{on:true,xover:70},bmx:{fr:'large'}};
assert.equal(api.apply(stale,rows),false);
assert.equal(stale.bm.xover,70);
assert.equal(api.apply({bm:{on:false}},rows),false);
assert.deepEqual(api.rank(scores,{fr:'large',ctr:'large'},{fr:180}).map(r=>r.hz),[90,80]);
const report=api.inspect(scores,{ctr:'large'},{fr:65,sur:72});
assert.deepEqual(report.skipped[0],{hz:60,low:['fr','sur'],missing:[]});
assert.deepEqual(report.skipped[1],{hz:70,low:['sur'],missing:['fr']});
assert.match(api.panel(report,false),/below floor/);
assert.doesNotMatch(api.panel(api.inspect({'<img>':{}},{},{'<img>':160}),true),/<img>/);
assert.ok(api.undo(c));
assert.deepEqual(c,{bm:{on:true,xover:70},bmx:{ctr:'large',fr:60}});
assert.ok(!api.undo(c));
api.apply(c,rows);
assert.ok(!api.undo({...c,bm:{...c.bm}}));
c.bmx.fr=100;
assert.ok(!api.undo(c));

const response=require('../app/xover-response.js');
const dsp=require('../app/dsp.js');
const options={bm:{on:true,xover:120},bmx:{fr:120,c:80,sur:'large'}};
const estimate={xoScores:{fr:{80:{s:3},100:{s:1},120:{s:2}},c:{80:{s:1},100:{s:2},120:{s:4}},sur:{}},
  xoFloors:{fr:75,c:60,sur:160}};
const plans=api.plans(options,estimate,100);
assert(plans[0].baseline);
assert.deepEqual(plans[0].values,{fr:120,c:80});
assert(plans.slice(1).every(p=>p.hz<=100&&p.values.fr>=75&&!('sur' in p.values)));
const mixed=plans.find(p=>p.values.fr===100&&p.values.c===80);
assert(mixed);
const snapshot=structuredClone(options);
assert(api.apply(options,[mixed]));
assert.deepEqual(options.bmx,{fr:null,c:80,sur:'large'});
assert(api.undo(options));
assert.deepEqual(options,snapshot);
assert.equal(api.plans(options,estimate,60).length,1);
assert.equal(api.plans(options,estimate,NaN).length,0);
const baseline={plan:plans[0],cost:3,worst:3,reserve:2};
const better={plan:mixed,cost:2.5,worst:2.5,reserve:2};
assert.equal(api.decision([baseline,better]),better);
for(const invalid of [{cost:2.99},{cost:NaN},{worst:4},{reserve:5.1}]){
  assert.equal(api.decision([baseline,{...better,...invalid}]),null);
}
// volume guard: +3 dB. Beyond it the plan is not suggested, but it is reported with its price
assert.equal(api.decision([baseline,{...better,reserve:5}]).cost,2.5);
assert.equal(api.heldBack([baseline,{...better,reserve:5}]),null);
assert.equal(api.heldBack([baseline,{...better,reserve:5.1}]).cost,2.5);
for(const no of [{cost:2.99},{worst:4}])assert.equal(api.heldBack([baseline,{...better,reserve:9,...no}]),null);
{ const b={...baseline,load:[-3,-4]}, q=o=>api.remarks(b,{...better,load:[-2,-4.5],reserve:4.5,...o});
  assert.deepEqual([q().small,q().high,q().lost],[false,true,2.5]);   // gain .5, 100 Hz
  assert.ok(q({cost:2.61}).small);                                    // gain .39 with two subs
  assert.ok(!api.remarks({...baseline,load:[-3]},{...better,cost:2.61,load:[-2]}).small);   // one sub: not marked
  assert.deepEqual(q().load,[{sub:1,db:1},{sub:2,db:-.5}]);
  assert.ok(!q({plan:{groups:['fr'],values:{fr:80}}}).high); }
const grid=cal.GRID, target=grid.map(()=>0);
const flatMic=g=>({re:grid.map(()=>g),im:target,mag:grid.map(()=>20*Math.log10(g))});
const p=dsp.defPreset('test');
p.bm={on:true,xover:80,subGain:0,lfeLpf:120};
const measurement={fs:48000,layout:'2.1',positions:[1,2].map(()=>({ch:{0:flatMic(1),1:flatMic(1),3:flatMic(1)}}))};
const result={ch:{0:{target},1:{target}}};
const plan={groups:['fr'],values:{fr:80}};
const score=(fir=[])=>response.evaluate(measurement,{firstWeight:2},result,p,fir,plan,dsp,grid);
assert(score().cost<1e-6);
{ // sub load follows level and crossover, and stays apart from the speaker reserve
  const one=score(); assert.equal(one.load.length,1);
  p.ch[3].gain=-6; assert(Math.abs(score().load[0]-one.load[0]+6)<1e-6); p.ch[3].gain=0;
  p.bm.xover=120; assert(score().load[0]>one.load[0]+1); p.bm.xover=80;
  p.subs={n:2,list:[{out:6,delayMs:0,inv:false,gainDb:-3}]};
  for(const seat of measurement.positions)seat.ch[8]=flatMic(1);
  const two=score(); assert.equal(two.load.length,2); assert(Math.abs(two.load[0]-two.load[1]-3)<1e-6);
  for(const seat of measurement.positions)delete seat.ch[8]; delete p.subs; }
p.ch[3].inv=true;
assert(score().cost>1);
p.ch[3].inv=false;
p.ch[3].delay=5;
assert(score().cost>.2);
p.ch[3].delay=0;
p.ch[3].gain=-10;
assert(score().cost>.2);
p.ch[3].gain=0;
assert(score([[.5]]).cost>.1);
p.ch[1].peq=[{type:'peaking',f:160,g:6,q:1}];
assert(score().metrics[1].shape>.1);
assert(score().metrics[0].spread<1e-10);
p.ch[1].peq=[];
p.subs={n:2,list:[{out:6,delayMs:0,inv:false,gainDb:0}]};
for(const seat of measurement.positions)seat.ch[8]=flatMic(1);
assert(score().cost>.1);
p.bassMimo=true;
const fir=[];fir[24]=[0];
assert(score(fir).cost<1e-6);
delete measurement.positions[1].ch[8];
assert.throws(()=>score(),/Missing magnitude/);
