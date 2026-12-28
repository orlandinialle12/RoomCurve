// Deterministic scheduler and timeout checks. No audio, real timers or DOM.
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
let deadline,worker;
const ctx=vm.createContext({
  module:{}, document:{createElement:()=>({})},
  Worker:class{
    constructor(){worker=this}
    postMessage(data){this.data=data}
    terminate(){this.stopped=true}
  },
  setInterval(){},clearInterval(){},
  setTimeout(fn,ms){assert.equal(ms,90000);deadline=fn;return fn},
  clearTimeout(fn){if(fn===deadline)deadline=null}
});
vm.runInContext(fs.readFileSync(require.resolve('../app/xover-opt.js'),'utf8'),ctx);
const api=ctx.module.exports;
const c={bm:{on:true,xover:80},bmx:{}};
const scores=Object.fromEntries([60,70,80,90,100,110,120].map(h=>[h,{s:1}]));
const R={xoScores:{fr:scores},xoFloors:{fr:60}};
const plans=api.plans(c,R,120),pending=plans.map((_,i)=>i),rows=[];
while(pending.length){
  const i=api.nextPlan(plans,pending,rows);
  assert(pending.includes(i));
  pending.splice(pending.indexOf(i),1);
  rows.push({plan:plans[i],cost:Math.abs(plans[i].hz-100)});
}
assert.deepEqual(rows.slice(0,4).map(r=>r.plan.hz),[80,100,60,120]);
assert.equal(rows[4].plan.hz,90);
const output={append(node,n){this.count=n;this.note=node.textContent}};
const result={replaceChildren(){this.button=null},append(b){this.button=b},contains(b){return this.button===b}};
const box={isConnected:true,querySelector:q=>q==='output'?output:q==='[data-results]'?result:{value:120}};
let valid=true;
const run=()=>api.run(box,{c,R,valid:()=>valid,applied:()=>assert.fail('auto-apply')},false);
function send(index,cost,worst=1){
  worker.onmessage({data:{index,row:{plan:worker.data.plans[index],cost,worst,reserve:1,delay:1}}});
}
run();send(0,3);deadline();
assert(worker.stopped&&!result.button);
assert.match(output.textContent,/Time limit/);
run();send(0,3);send(4,1);send(1,2);deadline();
assert.equal(output.count,'3 / 7');
assert.equal(result.button.textContent,'Apply 100 Hz');
assert(worker.stopped&&!deadline);
assert.equal(c.bm.xover,80);
send(2,0); // stale after termination
assert.equal(result.button.textContent,'Apply 100 Hz');
run();send(0,3);send(4,1,2);deadline();
assert(!result.button); // original worst-group guard
run();send(0,3);send(4,1);valid=false;deadline();
assert(!result.button);
valid=true;run();api.stop(box);
assert(worker.stopped&&!deadline);
console.log('Crossover order, deadline, original guard, cancellation and late results PASS');
