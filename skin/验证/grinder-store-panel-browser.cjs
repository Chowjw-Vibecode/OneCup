// Offline browser reproduction using the panel, the production client and an in-memory HTTP store.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='http://onecup.test';

(async()=>{
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:1007,height:602}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin||route.request().method()!=='GET')return route.abort();
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh"><div id="host"></div></html>'});
      const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
      if(!file.startsWith(root+path.sep))return route.abort();
      return route.fulfill({path:file});
    });
    await page.goto(origin);
    await page.evaluate(async()=>{
      const {mountGrinderUI}=await import('/grinder-panel.js');
      const {createGrinderClient}=await import('/grinder.js');
      const config={grindSize:640,motorRpm:1300,feedRpm:30,bootMode:'smart'};
      const fixture={
        raw:{deviceId:'fixture-A',deviceName:'A',connected:true,state:'idle',busy:false,multiDevice:true,
          preferencesReady:true,initialized:true,workflowReady:true,parametersConfirmed:false,configSource:'saved',
          config,values:{servoAngle:111,motorRpm:0,feedRpm:0,bootSign:0,targetAngle:0}},
        writes:[],store:new Map(),storeReads:[],v3Failed:false,native:{devices:[]}
      };
      const client=createGrinderClient({baseUrl:location.origin,fetchImpl:async(url,options)=>{
        const {pathname}=new URL(url);
        if(options.method!=='GET'){
          fixture.writes.push({pathname,method:options.method});
          if(options.method!=='POST'||!pathname.includes('/thiscup-crystal-recipes-v3/'))throw Error('Unexpected command');
          fixture.store.set(pathname.split('/').at(-1),JSON.parse(options.body));
          return Response.json({ok:true});
        }
        if(pathname.includes('/plugins/'))return Response.json(fixture.raw);
        fixture.storeReads.push(pathname);
        if(fixture.v3Failed)return Response.json({error:'v3 fault'},{status:500});
        if(pathname.endsWith('/thiscup-crystal-recipes-v3'))return Response.json(Object.fromEntries(fixture.store));
        if(pathname.includes('/thiscup-crystal-recipes-v3/'))return Response.json(fixture.store.get(pathname.split('/').at(-1))||null);
        return Response.json({error:'retired store'},{status:500});
      }});
      fixture.mount=(overrides={},observationOnly=true)=>{
        fixture.panel?.close();Object.assign(client,overrides);
        fixture.panel=mountGrinderUI(document.querySelector('#host'),{client:{grinder:client,snapshot:fixture.native},getWorkflow:()=>({profile:{title:'fixture profile'}}),getProfileIdentity:()=>'fixture-profile',observationOnly});
      };
      fixture.update=async(patch)=>{Object.assign(fixture.raw,patch);await client.getState();};
      window.lab=fixture;fixture.mount();
    });
    const fields=()=>page.locator('.gp-parameter strong').allTextContents();
    const feedback=()=>page.locator('.gp-parameters .gp-feedback').innerText();
    const click=action=>page.locator('[data-gp="'+action+'"]').first().click();
    async function openList(){
      await click('recipes');await page.locator('.gp-recipe-view').waitFor();
      return page.locator('.gp-recipes').innerText();
    }
    const main=()=>page.locator('.gp-recipe-view [data-gp="main"]').click();
    const ready=()=>page.locator('[data-gp="save"]:enabled').waitFor();
    await ready();
    assert.doesNotMatch(await feedback(),/暂时无法读取/);
    assert.deepEqual(await fields(),['640','1300','30']);assert.match(await feedback(),/上次设置.*设备待确认/);
    assert.match(await page.locator('.gp-live').innerText(),/尚未确认/);
    assert.equal(await page.locator('[data-mode="smart"]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.gp-error-modal').count(),0);
    let list=await openList();assert.match(list,/还没有保存的方案/);assert.doesNotMatch(list,/暂时无法读取/);
    await main();await page.evaluate(()=>{lab.v3Failed=true;lab.mount();});
    await ready();assert.match(await feedback(),/曲线方案暂时无法读取/);
    list=await openList();assert.match(list,/方案列表暂时无法读取/);assert.doesNotMatch(list,/还没有保存/);
    await main();await page.evaluate(()=>lab.v3Failed=false);
    assert.match(await openList(),/还没有保存的方案/);await main();
    assert.deepEqual(await page.evaluate(()=>lab.writes),[]);
    await click('save');
    await page.waitForFunction(()=>document.querySelector('.gp-feedback').textContent.includes('已保存到'));
    list=await openList();assert.match(list,/fixture profile/);assert.doesNotMatch(list,/暂时无法读取/);await main();
    await page.evaluate(()=>lab.mount());
    await page.waitForFunction(()=>document.querySelector('.gp-feedback').textContent.includes('已读取曲线方案'));
    assert.deepEqual(await fields(),['640','1300','30']);
    const writes=await page.evaluate(()=>lab.writes);assert.equal(writes.length,1);assert.match(writes[0].pathname,/thiscup-crystal-recipes-v3\//);
    await page.evaluate(()=>{lab.store.values().next().value.config={};lab.mount();});
    await ready();assert.match(await feedback(),/曲线方案暂时无法读取/);
    list=await openList();assert.match(list,/部分研磨方案暂时无法读取/);assert.doesNotMatch(list,/还没有保存/);await main();
    await page.evaluate(async()=>{
      lab.store.clear();
      await lab.update({parametersConfirmed:true,values:{targetAngle:640,servoAngle:640,motorRpm:1300,feedRpm:30,bootSign:3}});
      lab.mount();
    });
    await ready();assert.deepEqual(await fields(),['640','1300','30']);
    assert.match(await feedback(),/已读取设备参数/);assert.doesNotMatch(await feedback(),/暂时无法读取/);
    await page.evaluate(()=>lab.update({parametersConfirmed:true,values:{targetAngle:500,servoAngle:498,motorRpm:1000,feedRpm:45,bootSign:1}}));
    assert.deepEqual(await fields(),['500','1000','45']);assert.match(await feedback(),/已读取设备参数/);
    await page.evaluate(()=>lab.update({state:'unknown'}));
    assert(await page.locator('[data-gp="start"]').isDisabled());assert(await page.locator('[data-gp="apply"]').isDisabled());
    await page.evaluate(()=>lab.update({state:'idle'}));
    await page.evaluate(()=>{
      lab.delayed=new Promise(resolve=>lab.finishA=resolve);
      lab.mount({getRecipe:()=>lab.raw.deviceId==='fixture-A'?lab.delayed:Promise.reject(Error('B store unavailable'))});
    });
    assert.deepEqual(await fields(),['500','1000','45']);
    await page.evaluate(()=>lab.update({deviceId:'fixture-B',deviceName:'B',configSource:'default',parametersConfirmed:false,values:{},config:{grindSize:200,motorRpm:500,feedRpm:20,bootMode:'manual'}}));
    await page.waitForFunction(()=>document.querySelector('.gp-feedback').textContent.includes('暂时无法读取'));
    assert.deepEqual(await fields(),['—','—','—']);assert(await page.locator('[data-gp="start"]').isDisabled());
    await page.evaluate(()=>lab.finishA({grindSize:222,motorRpm:1234,feedRpm:23,bootMode:'timed'}));
    assert.deepEqual(await fields(),['—','—','—']);assert.match(await feedback(),/暂时无法读取/);
    await page.evaluate(()=>lab.update({configSource:'saved',config:{grindSize:650,motorRpm:900,feedRpm:42,bootMode:'timed'}}));
    assert.deepEqual(await fields(),['650','900','42']);
    // A list rejection for B cannot reopen the list or add an error after switching to C.
    await page.evaluate(()=>{lab.mount({listRecipes:()=>new Promise((resolve,reject)=>lab.rejectList=reject)});});
    await click('recipes');await page.waitForFunction(()=>Boolean(lab.rejectList));
    await page.evaluate(async()=>{await lab.update({deviceId:'fixture-C',deviceName:'C'});lab.rejectList(Error('late B failure'));});
    assert.equal(await page.locator('.gp-recipe-view').count(),0);
    // A late stop failure from C must not be attributed to the newly selected grinder.
    await page.evaluate(async()=>{
      lab.mount({stop:()=>new Promise((_,reject)=>lab.rejectOldStop=reject)},false);
      await lab.update({connected:true,state:'grinding'});
    });
    await click('stop');await page.waitForFunction(()=>Boolean(lab.rejectOldStop));
    await page.evaluate(async()=>{
      await lab.update({deviceId:'fixture-C2',deviceName:'C2',state:'idle'});
      lab.rejectOldStop(Object.assign(Error('late stop'),{code:'timeout'}));
      await new Promise(resolve=>requestAnimationFrame(resolve));
    });
    assert.doesNotMatch(await feedback(),/尚未确认结果|late stop/);
    assert.equal(await page.locator('.gp-feedback.error').count(),0);
    // Opening a disconnected panel only reads. The existing Connect button is explicit.
    await page.evaluate(async()=>{
      await lab.update({connected:false});
      lab.connectCalls=0;
      lab.mount({connect:async()=>{lab.connectCalls++;throw Object.assign(Error('native conflict'),{code:'connection_conflict'})}},false);
    });
    await page.waitForFunction(()=>document.querySelector('.gp-dialog')&&document.querySelector('.gp-state'));
    assert.equal(await page.evaluate(()=>lab.connectCalls),0);
    assert.equal(await page.locator('.gp-error-modal').count(),0);
    await click('connect');
    await page.locator('.gp-error-modal').waitFor();
    assert.match(await page.locator('.gp-error-modal').innerText(),/Decaid.*连接/);assert.equal(await page.evaluate(()=>lab.connectCalls),1);
    assert.deepEqual(await page.evaluate(()=>lab.writes),writes);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.gp-error-modal').count(),0);
    assert(!/Decaid.*连接/.test(await feedback()));
    await page.evaluate(()=>lab.mount({connect:()=>new Promise((_,reject)=>lab.failConnect=reject)},false));
    await click('connect');
    await page.evaluate(async()=>{await lab.update({deviceId:'fixture-D'});lab.failConnect(Error('late failure'));});
    assert.equal(await page.locator('.gp-error-modal').count(),0);
    assert(!/late failure/.test(await feedback()));
    await page.evaluate(()=>lab.update({connected:true,state:'error',initialized:false,error:'read failure'}));
    await page.locator('[data-gp="read"]:enabled').waitFor();
    assert(await page.locator('[data-gp="start"]').isDisabled());
    assert(await page.locator('[data-gp="apply"]').isDisabled());
    await page.evaluate(()=>lab.update({connected:false,state:'unknown',error:null}));
    await page.evaluate(()=>{
      lab.native.devices=[{id:lab.raw.deviceId,type:'grinder',state:'connecting'}];
      lab.mount({getRecipe:async()=>null,connect:async()=>{throw Error('Unexpected duplicate connection');}},false);
    });
    await page.waitForFunction(()=>document.querySelector('.gp-state')?.textContent.includes('正在连接'),{},{timeout:2000});
    assert.equal(await page.locator('.gp-error-modal').count(),0);assert.deepEqual(await page.evaluate(()=>lab.writes),writes);
    const reads=await page.evaluate(()=>lab.storeReads);
    assert(reads.some(p=>p.endsWith('/thiscup-crystal-recipes-v3')));
    assert.deepEqual(reads.filter(p=>!/^\/api\/v1\/store\/thiscup-crystal-recipes-v3(\/|$)/.test(p)),[]);
    assert.deepEqual(errors,[]);console.log('PASS: v3 only, 640 µm without recipe, v3 failures and bad records, explicit save/readback, device switches, read-only panel open and native connection status');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
