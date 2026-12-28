// Classic worker. No app startup, audio, storage or IPC in this context.
importScripts('dsp.js','calmath.js','xover-opt.js','xover-response.js');
self.__app={
  LAYOUTS:CinemaDSP.LAYOUTS,
  clamp:(x,lo,hi)=>Math.max(lo,Math.min(hi,x)),
  LBL:['L','R','C','LFE','Ls','Rs','Lb','Rb'],
  chList:()=>CinemaDSP.LAYOUTS[self.__app.D.dsp.layout]
};
importScripts('calui.js');
self.onmessage=({data})=>{
  const {M,c,p,plans}=data;
  self.__app.D={dsp:{layout:M.layout}};
  try {
    // Only bm.xover and group overrides vary during this request. Support
    // depends on the global crossover. Alignment, filters and scoring still
    // run separately for every group combination.
    const cache={support:new Map(),mimo:new Map()}, pending=plans.map((_,i)=>i), rows=[];
    while(pending.length){
      const index=RCXover.nextPlan(plans,pending,rows);
      pending.splice(pending.indexOf(index),1);
      const plan=plans[index];
      const choices=structuredClone(c);
      RCXover.assign(choices,plan);
      const {result,preset,fir}=self.solveCrossover(M,choices,structuredClone(p),cache);
      const row=RCResponse.evaluate(M,choices,result,preset,fir,plan,CinemaDSP,CinemaCal.GRID);
      rows.push(row);
      postMessage({row,index});
    }
    postMessage({done:true});
  } catch(e) {
    postMessage({error:String(e.message)});
  }
};
