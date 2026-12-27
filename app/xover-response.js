// Predict one programme channel at a time, before master gain and nonlinear processing.
// Use the same LR4, PEQ, signed gains and support routing as the playback graph.
const RCResponse=(()=>{
  const mul=([a,b],[c,d])=>[a*c-b*d,a*d+b*c];
  const add=([a,b],[c,d])=>[a+c,b+d];
  const amp=z=>Math.hypot(...z);
  const db=x=>20*Math.log10(Math.max(1e-10,x));
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const rms=a=>Math.sqrt(mean(a.map(x=>x*x)));
  const keys={fr:[0,1],c:[2],sur:[4,5],rear:[6,7]};
  function phase(ms,f,fs){
    const n=ms*fs/1000, i=Math.floor(n);
    const t=-2*Math.PI*f*(n-i===.5 && i%2===0?i:Math.round(n))/fs;
    return [Math.cos(t),Math.sin(t)];
  }
  function taps(h,f,fs){
    if(!h)return [1,0];
    const t=-2*Math.PI*f/fs,x=Math.cos(t),y=Math.sin(t);
    let a=0,b=0;
    for(let i=h.length-1;i>=0;i--){const v=a*x-b*y+h[i];b=b*x+a*y;a=v}
    return [a,b];
  }
  function mic(e,i){
    const a=e?.re?.[i],b=e?.im?.[i],level=e?.mag?.[i];
    if(![a,b,level].every(Number.isFinite)||!(a||b))throw Error('Missing magnitude or phase');
    const g=10**(level/20)/Math.hypot(a,b);
    return [g*a,g*b];
  }
  function evaluate(M,c,R,p,fir,plan,D,grid){
    const fs=M.fs, seats=M.positions.filter(Boolean);
    const cfg=D.engineConfig(p,{layout:M.layout,fs,firB64:fir});
    if(!cfg.BmOn||p.artch||c.art?.mode==='perch'||!seats.length)throw Error('Requires summed bass management');
    const wt=seats.map((q,i)=>i===0?+c.firstWeight||1:1),sum=wt.reduce((a,b)=>a+b,0);
    const avg=a=>a.reduce((v,x,i)=>v+x*wt[i],0)/sum;
    const channels=plan.groups.flatMap(g=>keys[g].filter(k=>R.ch[k]).map(k=>({g,k,errors:[],spread:[],cancel:[]})));
    if(!channels.length||!cfg.Ch[3].Gain)throw Error('Missing subwoofer or speaker');
    // Redirected bass sent to each sub: equal, uncorrelated main channels, mean power over 25-250 Hz.
    // A digital estimate only. Not SPL, cone travel or compression, and without the film LFE channel.
    const drive=[0,...cfg.Sup.filter(s=>s.Ch>=8).map(()=>0)];
    let bins=0;
    for(let i=0;i<grid.length;i+=2){
      const f=grid[i];if(f<25||f>250)continue;
      const filter=coefs=>coefs.reduce((h,b)=>mul(h,D.biquadH(b,f,fs)),[1,0]);
      const chain=x=>mul(mul([x.Gain,0],phase(x.DelayMs,f,fs)),mul(filter(x.Peq||x.Hp||[]),taps(x.Fir,f,fs)));
      const extras=cfg.Sup.map(s=>[s.Ch,chain(s)]);
      const sub=mul(chain(cfg.Ch[3]),[cfg.BmSubGain,0]);
      const bass=seats.map(({ch})=>{
        let v=mul(mic(ch[3],i),phase(cfg.SubOwnDelayMs,f,fs));
        for(const [k,h] of extras)v=add(v,mul(mic(ch[k],i),h));
        return mul(v,sub);
      });
      const power=channels.reduce((t,a)=>t+amp(filter(cfg.Ch[a.k].BmLp||cfg.BmLp))**2,0)*amp(sub)**2;
      drive[0]+=power;bins++;
      extras.filter(([k])=>k>=8).forEach(([,h],n)=>{drive[n+1]+=power*amp(h)**2});
      for(const a of channels){
        const x=cfg.Ch[a.k],xo=plan.values[a.g];
        if(!x.Gain||x.Large)throw Error('Muted or incompatible channel');
        const hp=mul(filter(x.BmHp||cfg.BmHp),chain(x)),lp=filter(x.BmLp||cfg.BmLp);
        const cancellations=[];
        const y=seats.map(({ch},j)=>{
          const main=mul(mic(ch[a.k],i),hp),low=mul(bass[j],lp),total=amp(add(main,low));
          cancellations.push(Math.max(0,db(amp(main)+amp(low))-db(total)));
          return db(total);
        });
        const m=avg(y);
        a.spread.push(Math.sqrt(avg(y.map(v=>(v-m)**2))));
        a.errors.push(m-R.ch[a.k].target[i]);
        if(f>=xo/1.41&&f<=xo*1.41)a.cancel.push(avg(cancellations));
      }
    }
    // Remove a constant level offset. Never pool left/right samples as extra seats.
    const metrics=channels.map(a=>{
      const offset=mean(a.errors),errors=a.errors.map(v=>v-offset);
      const shape=rms(errors),spread=mean(a.spread),dip=rms(errors.map(x=>Math.min(0,x))),cancel=mean(a.cancel);
      const high=Math.max(0,(plan.values[a.g]-100)/50);
      return {channel:a.k,group:a.g,shape,spread,dip,cancel,high,
        cost:.30*shape+.25*spread+.15*dip+.15*cancel+.05*high};
    });
    // Estimate the reserve even if automatic attenuation is disabled. Never change the preset.
    const reserve=D.headroomDb({...p,limiter:{...p.limiter,auto:true}},{layout:M.layout,fs,fir});
    const costs=plan.groups.map(g=>mean(metrics.filter(x=>x.group===g).map(x=>x.cost)));
    const worst=Math.max(...costs),cost=(mean(costs)+worst)/2+.10*reserve;
    if(!Number.isFinite(cost))throw Error('Invalid response');
    const load=drive.map(v=>v>0?10*Math.log10(v/bins):NaN);
    return {plan,cost,worst,reserve,load,metrics,delay:cfg.Ch[3].DelayMs,inverted:cfg.Ch[3].Gain<0};
  }
  return {evaluate,taps,phase,mic};
})();
if(typeof module!=='undefined')module.exports=RCResponse;
