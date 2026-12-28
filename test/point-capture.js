// node test/point-capture.js — real processor and receiver, synthetic frames only.
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../app/calui.js'),'utf8');
const proc=code.split('const code=`class R extends AudioWorkletProcessor')[1].split('`;')[0];
const read=code.slice(code.indexOf('let pointCaptureId='),code.indexOf('async function measure(pi)'));
async function run(mode,frames=600){
 // Replay the excluded-channel CI timing with and without a duplicate
 // render quantum in the drain tail, after the requested samples end.
 const tail=mode==='tail-ok'||mode==='tail-repeat';
 let R,cb,queue=[],events=[],dropped=false;
 const port={start(){},addEventListener(_,f){cb=f},removeEventListener(){cb=null},postMessage(data){worker.port.onmessage({data});if(data.cmd==='end')setImmediate(drain)}};
 function drain(){for(let data of queue.splice(0)){if(mode==='transport'&&data.d&&!dropped){dropped=true;continue}if(mode==='timeout'&&data.end)continue;cb?.({data})}}
 class AudioWorkletProcessor{constructor(){this.port={postMessage(data,tr){queue.push(structuredClone(data,{transfer:tr||[]}))}}}}
 let ctx=vm.createContext({AudioWorkletProcessor,registerProcessor:(_,p)=>R=p,sampleRate:48000,currentFrame:tail?518400:10909440,mics:[{node:{port}}],cancel:false,macOn:()=>false,A:{ev:(_,s)=>events.push(s)},setTimeout:(f,n)=>setTimeout(f,mode==='timeout'?50:n),clearTimeout});
 vm.runInContext('class R extends AudioWorkletProcessor'+proc+'\n'+read,ctx);
 const worker=new R(), rec=ctx.beginPointCapture(),data=new Float32Array(frames*128);
 if(mode==='stereo')port.postMessage({ch:1});
 for(let i=0;i<frames;i++){
  if(i===151&&mode==='p2'){assert.equal(ctx.currentFrame,10928768);ctx.currentFrame-=128}
  if(mode==='unstable'&&i%100===99)ctx.currentFrame-=128;
  if(i===400&&mode==='jump')ctx.currentFrame+=128;
  if(i===400&&mode==='repeat')ctx.currentFrame-=128;
  if(mode==='tail-repeat'&&i===(782336-518400)/128){assert.equal(ctx.currentFrame,782336);ctx.currentFrame-=128}
  const block=data.subarray(i*128,i*128+128);block.fill((i%199)/199);
  worker.process(i===400&&mode==='empty'?[[]]:mode==='stereo'?[[new Float32Array(128),block]]:[[block]]);ctx.currentFrame+=128;
  drain();
 }
 if(mode==='unstable'){await assert.rejects(rec,/timeout/);console.log('unstable timeout PASS');return}
 let list=await rec;
 if(mode==='p2'){
  const [o]=await ctx.finishPointCapture(list,'P2',10928640+43200,ctx.currentFrame);
  assert.equal(o.first,10928640);assert.equal(o.gap,false);assert(events[0].includes('"resets":1'));
  assert(Buffer.from(o.data.buffer).equals(Buffer.from(data.buffer,151*128*4)));console.log('P2 PASS',events);return
 }
 if(tail){
  const task=ctx.finishPointCapture(list,'P1',561600,758208);
  if(mode==='tail-ok'){
   const [o]=await task;
   assert(Buffer.from(o.data.buffer).equals(Buffer.from(data.buffer)));
  }else await assert.rejects(task,/frame gap \/ transport/);
  const info=JSON.parse(events.at(-1).split('mic capture ')[1]);
  assert.equal(info.count,268800);
  assert.equal(info.tail,28992);
  assert.deepEqual(info.gap,mode==='tail-ok'?null:{expected:782336,actual:782208});
  assert.equal(cb,null);
  console.log(mode,'PASS');
  return;
 }
 const last=10909440+frames*128;
 const task=ctx.finishPointCapture(list,'P1',10909440+(mode==='late'?-1:0),last+(mode==='short'?1:0));
 if(mode==='ok'||mode==='stereo'){
  let [o]=await task;if(mode==='stereo'){assert.equal(o.all.length,2);assert(!o.all[0].some(Boolean));assert(o.all[1].every((v,i)=>v===data[i]))}
  assert.equal(o.first,10909440);assert(Buffer.from(o.data.buffer).equals(Buffer.from(data.buffer)));
 }else await assert.rejects(task,/Point not saved/);
 assert.equal(cb,null);console.log(mode,frames,events.at(-1));
}
(async()=>{await run('tail-ok',2100);await run('tail-repeat',2100);await run('p2',12500);await run('ok',33751);await run('stereo');await run('unstable');await run('ok',2250);for(let m of ['jump','repeat','empty','transport','late','short','timeout'])await run(m)})().catch(e=>{console.error(e);process.exitCode=1})
