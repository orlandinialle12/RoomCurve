// Real UI with deterministic synthetic worker replies. No playback, no engine,
// no real measurements. The independent ui-xover.js exercises the real worker.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {serve,fakeMeasurements}=require('./ui-comune.js');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
  const M=JSON.parse(fakeMeasurements());
  for(const seat of M.positions)seat.ch[8]=structuredClone(seat.ch[3]);
  const srv=serve(JSON.stringify(M)),url='http://127.0.0.1:'+srv.address().port+'/';
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--mute-audio','--use-fake-device-for-media-stream']});
    for(const lang of ['en','it','de']){
      const page=await browser.newPage({viewport:{width:lang==='de'?960:1300,height:1100}}),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route(u=>!u.href.startsWith(url),r=>r.abort());
      await page.addInitScript(lang=>{
        localStorage.setItem('rc-lang',lang);window.__noWzBoot=true;
        window.__disk={cfg:JSON.stringify({ui:'expert',seenUi:true,news:'99.0.0',dsp:{layout:'5.1'},calib:{classic:true,step:'imp',arr:'chair',bm:{on:true,xover:80},subs:{n:2,out:[6]},art:{on:false,mimo:false}}})};
        const Real=window.Worker;
        window.__case='headroom';
        window.Worker=class extends Real{
          constructor(url,...args){super(url,...args);this.mock=String(url).endsWith('xover-worker.js');if(this.mock)super.terminate()}
          postMessage(data,...args){
            if(!this.mock)return super.postMessage(data,...args);
            setTimeout(()=>{
              const best=data.plans.findIndex((p,i)=>i&&p.hz===100&&p.groups.every(g=>p.values[g]===100));
              const chosen=best>0?best:1;
              for(const [index,plan] of data.plans.entries()){
                const alt=index===chosen,base=!index;
                const groupCost=g=>base?1.85:!alt?1.95:window.__case==='worst'?(g==='c'?2.05:.15):1.2;
                const metrics=plan.groups.flatMap(g=>({fr:[0,1],c:[2],sur:[4,5],rear:[6,7]}[g]).map(channel=>({channel,group:g,shape:alt?({fr:1.7,c:2.5,sur:2.4,rear:2}[g]):2,cost:groupCost(g)})));
                const costs=plan.groups.map(groupCost),worst=Math.max(...costs),reserve=alt?(window.__case==='costly'?4:5.5):2;
                const row={plan,metrics,cost:(costs.reduce((a,b)=>a+b,0)/costs.length+worst)/2+.1*reserve,worst,reserve,delay:1.2,
                  subLoad:[{channel:3,power:alt?1.5:1},{channel:8,power:alt?.5:1}]};
                this.onmessage({data:{index,row}});
              }
              this.onmessage({data:{done:true}});
            },0);
          }
        };
      },lang);
      await page.goto(url+'index.html');
      await page.waitForFunction(()=>window.__app?.D&&window.__calM?.());
      await page.evaluate(()=>{document.getElementById('modal').hidden=true;location.hash='#calibrazione';Object.assign(__app.D.calib,{bm:{on:true,xover:80},bmx:{},subs:{n:2,out:[6]},det:{x:1,s:1},art:{on:false,mimo:false}});window.__calGo('fil')});
      const box=page.locator('[data-xo]');await box.waitFor({state:'attached',timeout:45000});
      const bassTab=await page.locator('.bmp').evaluate(p=>[...p.parentElement.querySelectorAll(':scope > .panel[data-t]')].indexOf(p));
      const tab=page.locator(`.acctabs button[data-i="${bassTab}"]`);
      if(await tab.getAttribute('aria-selected')!=='true')await tab.click();
      const state=()=>page.evaluate(()=>JSON.stringify([__app.D.calib.bm,__app.D.calib.bmx,__app.D.dsp]));
      const before=await state();
      const run=async()=>{if(await tab.getAttribute('aria-selected')!=='true')await tab.click();await box.evaluate(el=>{el.open=true;el.querySelector('[data-c="xoRun"]').click()});await page.waitForFunction(()=>!document.querySelector('[data-c="xoRun"]')?.disabled,null,{timeout:45000});};
      await run();
      const output=box.locator('output'),apply=box.locator('[data-results] button'),details=box.locator('[data-xo-details]');
      const notice=await output.textContent();
      const expected={en:[/100 Hz has a better score, but another 3\.5 dB of volume/,/Small difference/i,/anyway/],it:[/100 Hz ha un punteggio migliore, ma si perdono altri 3,5 dB di volume/,/Differenza piccola/,/comunque/],de:[/weitere 3,5 dB Lautstärke/,/Kleiner Unterschied/,/trotzdem/]}[lang];
      assert.match(notice,expected[0]);assert.match(notice,expected[1]);assert.match(notice,{en:/above 80 Hz/,it:/sopra 80 Hz/,de:/über 80 Hz/}[lang]);assert.match(notice,/Sub 1|sub 1/);assert.match(notice,/1[.,]8/);assert.doesNotMatch(notice,/[Ss]ub 2/);
      assert.equal(await state(),before);assert.equal(await apply.count(),1);assert.match(await apply.textContent(),expected[2]);
      assert.equal(await details.getAttribute('open'),null);
      await details.locator('summary').click();
      const center=await details.locator('[data-xo-group=c]').textContent(),sur=await details.locator('[data-xo-group=sur]').textContent();
      assert.match(center,/\+0[.,]50/);assert.match(sur,/\+0[.,]40/);
      const sub=await details.locator('[data-xo-load]').textContent();assert.match(sub,/\+1[.,]76/);assert.match(sub,/-3[.,]01/);
      assert.match(await details.textContent(),{en:/real limits of the sub/,it:/limiti veri del sub/,de:/echten Grenzen des Subs/}[lang]);
      if(process.env.XOVER_SCREENSHOT_DIR){
        const viewport=page.viewportSize();
        await page.setViewportSize({width:1050,height:1800});
        const dismiss=page.locator('#lavoro [data-lv=x]');if(await dismiss.isVisible())await dismiss.click();
        await box.evaluate(el=>el.scrollIntoView({block:'center'}));
        fs.mkdirSync(process.env.XOVER_SCREENSHOT_DIR,{recursive:true});
        await box.screenshot({path:path.join(process.env.XOVER_SCREENSHOT_DIR,`crossover-${lang}.png`)});
        await page.setViewportSize(viewport);
      }
      let confirmed=false;page.once('dialog',async d=>{assert.match(d.message(),expected[0]);assert.match(d.message(),{en:/go back/,it:/tornare/,de:/zurück/}[lang]);confirmed=true;await d.dismiss()});
      await apply.click();assert(confirmed);assert.equal(await state(),before);
      // A candidate failing the worst-group guard cannot be manually applied.
      await page.evaluate(()=>{window.__case='worst'});await run();assert.equal(await apply.count(),0);
      assert.equal(await state(),before);
      // better score, but 2 dB quieter: said in words next to Apply, whatever the limit is
      await page.evaluate(()=>{window.__case='costly'});await run();assert.equal(await apply.count(),1);assert.match(await output.textContent(),{en:/another 2\.0 dB of volume is lost/i,it:/si perdono altri 2,0 dB di volume/i,de:/weitere 2,0 dB Lautstärke/i}[lang]);
      await page.evaluate(()=>{window.__case='headroom'});await run();assert.equal(await apply.count(),1);
      // Existing stale comparison protection applies to the manual path too.
      await page.evaluate(()=>{__app.D.calib.bm.xover=90});await apply.evaluate(b=>b.click());assert(await apply.isDisabled());
      await page.evaluate(()=>{__app.D.calib.bm.xover=80});await run();
      page.once('dialog',d=>d.accept());await apply.click();
      const undo=page.locator('[data-c="xoUndo"]');await undo.waitFor({state:'attached',timeout:45000});
      assert.notEqual(await state(),before);await undo.evaluate(b=>b.click());
      assert.deepEqual(await page.evaluate(()=>{const c=__app.D.calib,q=__app.curPreset().calChoice;return [c.bm,c.bmx||{},q.bm,q.bmx||{}]}),[{on:true,xover:80},{},{on:true,xover:80},{}]);
      assert.deepEqual(errors,[]);await page.close();console.log(`Crossover diagnostics, confirmation, stale results, Undo (${lang}) PASS`);
    }
  }finally{await browser?.close();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
