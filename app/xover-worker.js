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
    for(const plan of plans){
      const choices=structuredClone(c);
      RCXover.assign(choices,plan);
      const {result,preset,fir}=self.solveCrossover(M,choices,structuredClone(p));
      const row=RCResponse.evaluate(M,choices,result,preset,fir,plan,CinemaDSP,CinemaCal.GRID);
      postMessage({row});
    }
    postMessage({done:true});
  } catch(e) {
    postMessage({error:String(e.message)});
  }
};
