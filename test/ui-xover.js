// Run with node test/ui-xover.js (Playwright). No native engine or audio devices.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {serve,fakeMeasurements}=require('./ui-comune.js');
(async()=>{
  const srv=serve(fakeMeasurements());
  const base='http://127.0.0.1:'+srv.address().port+'/';
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,
    args:['--mute-audio','--use-fake-device-for-media-stream']});
  try {
    const page=await browser.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(u=>!u.href.startsWith(base),r=>r.abort());
    await page.addInitScript(()=>{
      localStorage.setItem('rc-lang','en');
      window.__noWzBoot=true;
      window.__disk={cfg:JSON.stringify({ui:'expert',seenUi:true,news:'99.0.0',dsp:{layout:'5.1'},
        calib:{classic:true,step:'imp',arr:'chair',bm:{on:true,xover:80},art:{on:false,mimo:false}}})};
    });
    await page.goto(base+'index.html');
    await page.waitForFunction(()=>window.__app?.D&&window.__calM?.());
    await page.evaluate(()=>{
      document.getElementById('modal').hidden=true;
      location.hash='#calibrazione';
      Object.assign(__app.D.calib,{bm:{on:true,xover:80},det:{x:1,s:1},art:{on:false,mimo:false}});window.__calGo('fil');
    });
    const box=page.locator('[data-xo]');
    await box.waitFor({state:'attached',timeout:45000});
    const run=async()=>box.evaluate(el=>{el.open=true;el.querySelector('[data-c="xoRun"]').click()});
    const state=()=>page.evaluate(()=>JSON.stringify([__app.D.calib.bm,__app.D.calib.bmx,__app.D.dsp]));
    const before=await state();
    await run();
    await box.evaluate(el=>el.querySelector('[data-c="xoCancel"]').click());
    assert.equal(await state(),before);
    await run();
    await page.waitForFunction(()=>!document.querySelector('[data-c="xoRun"]')?.disabled,null,{timeout:120000});
    console.log(await box.locator('output').textContent(), errors);
    assert(await box.locator('tbody tr').count()>=2);
    assert.equal(await state(),before);
    const apply=box.locator('[data-results] button');
    assert.equal(await apply.count(),1);
    // A changed crossover must invalidate the old Apply button.
    await page.evaluate(()=>{__app.D.calib.bm.xover=90});
    await apply.evaluate(b=>b.click());
    assert(await apply.isDisabled());
    assert.equal(await page.evaluate(()=>__app.D.calib.bm.xover),90);
    await page.evaluate(()=>{__app.D.calib.bm.xover=80});
    await run();
    await apply.waitFor({state:'attached',timeout:120000});
    await apply.evaluate(b=>b.click());
    await page.locator('[data-c="xoUndo"]').waitFor({state:'attached',timeout:45000});
    assert.notEqual(await state(),before);
    await page.locator('[data-c="xoUndo"]').evaluate(b=>b.click());
    // the bank's own choices must follow both apply and undo
    assert.deepEqual(await page.evaluate(()=>{const c=__app.D.calib,q=__app.curPreset().calChoice;return [c.bm,c.bmx||{},q.bm,q.bmx||{}]}),[{on:true,xover:80},{},{on:true,xover:80},{}]);
    assert.deepEqual(errors,[]);
    console.log('Worker, cancel, preview, stale result, apply and undo OK');
  } finally {await browser.close();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
