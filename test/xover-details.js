// Additional presentation-only diagnostics, independently checked against the
// equal-power redirected-bass definition used in the offline crossover study.
const assert=require('node:assert/strict');
const opt=require('../app/xover-opt.js'),resp=require('../app/xover-response.js');
const D=require('../app/dsp.js'),CAL=require('../app/calmath.js');
const groups=['fr','c','sur','rear'],plan=(hz,baseline=false)=>({groups,hz,values:Object.fromEntries(groups.map(g=>[g,hz])),...(baseline?{baseline:true}:{})});
const base={plan:plan(80,true),cost:3,worst:3,reserve:2};
const row=(o={})=>({plan:plan(100),cost:2.7,worst:3,reserve:5.5,...o});
const originalDecision=rows=>{const [b,...r]=rows;if(!b?.plan.baseline||!r.length||rows.some(x=>!Number.isFinite(x.cost)))return null;const best=r.sort((a,b)=>a.cost-b.cost)[0];return b.cost-best.cost<Math.max(.15,.03*b.cost)||best.worst>b.worst+.15||best.reserve>b.reserve+3?null:best};
// Independent reference of the pre-change decision, including boundary cases,
// ties, relative threshold and every combination of the three guards.
for(const cost of [0,1,3,10,20])for(const gain of [-.1,0,.14,.15,.16,.29,.3,.39,.4,1])for(const worst of [2.9,3,3.15,3.16])for(const reserve of [1,2,3,5,5.01,7]){
  const a={...base,cost},b=row({cost:cost-gain,worst,reserve}),c=row({plan:plan(110),cost:b.cost});
  assert.equal(opt.decision([a,b,c]),originalDecision([a,b,c]));
}
assert.equal(opt.decision([base,row()]),null);
assert.equal(opt.comparison([base,row()],2).manual,true);
assert.equal(opt.comparison([base,row()],2).small,true);
assert.equal(opt.comparison([base,row()],1).small,false);
assert.equal(opt.comparison([base,row()],4).small,false);
assert.equal(opt.comparison([base,row({cost:2.5})],2).small,false);
assert.equal(opt.comparison([base,row({cost:2.9})],2).manual,false);
assert.equal(opt.comparison([base,row({worst:3.16})],2).manual,false);
assert.equal(opt.comparison([base,row({reserve:5})],2).manual,false);
assert.equal(opt.decision([base,row({reserve:5})]).plan.hz,100);
assert.equal(opt.comparison([base,row({reserve:NaN})],2),null);
const a={...base,metrics:groups.flatMap((g,j)=>Array.from({length:g==='c'?1:2},()=>({group:g,shape:j+1,cost:1})))},
  b={...row(),metrics:a.metrics.map(m=>({...m,shape:m.shape+(m.group==='fr'?-1:m.group==='c'?1:m.group==='sur'?.6:0),cost:.8}))};
assert.deepEqual(opt.groupDetails(a,b).map(x=>x.group),groups);
assert.deepEqual(opt.groupDetails(a,b).map(x=>Math.round(x.delta*10)),[-10,10,6,0]);
assert.equal(opt.groupDetails(a,b)[1].current,2);
assert.equal(opt.groupDetails(a,b)[1].next,3);
assert.equal(opt.loadDetails({subLoad:[{channel:3,power:1},{channel:8,power:0}]},{subLoad:[{channel:3,power:4},{channel:8,power:3},{channel:9,power:2}]})[0].delta,10*Math.log10(4));
assert.deepEqual(opt.loadDetails({subLoad:[{channel:3,power:1},{channel:8,power:null}]},{subLoad:[{channel:3,power:0},{channel:8,power:3}]}).map(x=>x.delta),[null,null]);

const fs=48000,grid=CAL.GRID,target=grid.map(()=>0),flat={mag:target,re:grid.map(()=>1),im:target};
const groupKeys={fr:[0,1],c:[2],sur:[4,5],rear:[6,7]};
const avg=x=>x.reduce((s,v)=>s+v,0)/x.length,pow=x=>x[0]**2+x[1]**2;
// Independent separate power-only computation: unlike the production code,
// multiply individual filter powers rather than complex transfer functions.
function reference(cfg,layout){
  const mains=D.LAYOUTS[layout].filter(k=>k!==3),energy=[];
  const outs=[[3,cfg.Ch[3]],...cfg.Sup.filter(x=>cfg.SubOut.some(([,k])=>x.Ch===k)).map(x=>[x.Ch,x])];
  for(let i=0;i<grid.length;i+=2){const f=grid[i];if(f<25||f>250)continue;
    const filt=x=>(x||[]).reduce((s,b)=>s*pow(D.biquadH(b,f,fs)),1);
    // Explicit DFT, independent of the production Horner recursion.
    const fir=h=>h?pow(h.reduce(([r,i],v,n)=>[r+v*Math.cos(-2*Math.PI*f*n/fs),i+v*Math.sin(-2*Math.PI*f*n/fs)],[0,0])):1;
    const chain=x=>x.Gain**2*filt(x.Peq||x.Hp)*fir(x.Fir);
    const low=avg(mains.map(k=>cfg.Ch[k].Large?0:filt(cfg.Ch[k].BmLp||cfg.BmLp)));
    energy.push(outs.map(([k,x])=>low*cfg.BmSubGain**2*chain(cfg.Ch[3])*(k===3?1:chain(x))));
  }
  return outs.map(([channel],i)=>({channel,power:avg(energy.map(x=>x[i]))}));
}
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
function fixture(layout,n){
  const mains=D.LAYOUTS[layout].filter(k=>k!==3),g=groups.filter(x=>groupKeys[x].some(k=>mains.includes(k)));
  const ch=Object.fromEntries([...D.LAYOUTS[layout],...Array.from({length:n-1},(_,i)=>8+i)].map(k=>[k,flat]));
  const M={fs,layout,positions:[{ch},{ch}]},R={ch:Object.fromEntries(mains.map(k=>[k,{target}]))};
  const p=D.defPreset('synthetic'),fir=[];
  p.bm={on:true,xover:80,subGain:-3,lfeLpf:120};
  p.subs={n,list:Array.from({length:n-1},(_,i)=>({out:D.LAYOUTS[layout].length+i,delayMs:1+i,inv:i%2===0,gainDb:-2-i}))};
  p.ch[3].peq=[{type:'peaking',f:55,g:3,q:1}];p.ch[3].gain=2;
  const evaluate=()=>resp.evaluate(M,{firstWeight:2},R,p,fir,{groups:g,values:Object.fromEntries(g.map(x=>[x,p.bm.xover]))},D,grid);
  const check=()=>{const got=evaluate(),expected=reference(D.engineConfig(p,{layout,fs,firB64:fir}),layout);
    assert.equal(got.subLoad.length,n);
    for(const e of expected){const r=got.subLoad.find(x=>x.channel===e.channel);if(e.power===0)assert.equal(r.power,null);else near(r.power,e.power)}
    return got;
  };
  return {M,R,p,fir,evaluate,check};
}
for(const [layout,n] of [['2.1',1],['5.1',2],['7.1',4]]){
  const {p,fir,check,evaluate}=fixture(layout,n),start=check();
  p.bm.xover=120;const next=check();assert(next.subLoad.every((x,i)=>x.power>start.subLoad[i].power));
  // Discrete LFE is excluded; channel-specific crossover, gains, PEQ and FIR are not.
  p.bm.lfeLpf=60;assert.deepEqual(check().subLoad,next.subLoad);
  p.ch[0].xo=60;check();
  p.bassSup=[{ch:0,gainDb:-4,delayMs:1,hp:40,inv:false}];const support=check();
  p.bassSup=[];assert.deepEqual(check().subLoad,support.subLoad);
  fir[3]=[.3,.6,.1];p.useFir=true;check();
  if(n>1){
    const old=check();p.subs.list[0].gainDb+=6;const raised=check();near(opt.loadDetails(old,raised)[1].delta,6);near(opt.loadDetails(old,raised)[0].delta,0);
    p.bassMimo=true;for(let k=8;k<8+n-1;k++)fir[16+k]=[.3,(k-7)*.1,.2];check();
    const mi=check();p.subTrim={8:{out:p.subs.list[0].out,db:-4}};const trim=check();near(opt.loadDetails(mi,trim)[1].delta,-4);
    fir[24]=[0];assert.equal(check().subLoad[1].power,null);
    // Invalid physical output route must be unavailable, never reported as zero load.
    p.subs.list[0].out=-1;assert.equal(evaluate().subLoad[1].power,null);
  }
}
console.log('Crossover guard explanations, group diagnostics and 1/2/4-sub digital load PASS');
