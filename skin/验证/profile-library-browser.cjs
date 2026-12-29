// Local browser self-check; all non-local requests and real device writes are blocked.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');const assert=require('node:assert/strict');const fs=require('node:fs');
const origin=process.env.ONECUP_TEST_ORIGIN||'http://127.0.0.1:18999',out=process.env.ONECUP_TEST_OUTPUT||'/tmp/onecup-library-check';fs.mkdirSync(out,{recursive:true});
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});const results=[];
for(const language of ['zh','en'])for(const [width,height]of [[1007,602],[1340,800],[390,844]]){const p=await b.newPage({viewport:{width,height}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await p.addInitScript(()=>{window.WebSocket=class {close(){}};});await p.goto(origin);await p.waitForFunction(()=>window.profileLibrary&&window.thisCup);
await p.evaluate(async(language)=>{const {profileLibraryData}=await import('./profile-library-data.js');const s=thisCup.state;s.connectSequence++;thisCup.client.close();const entries=Object.entries(profileLibraryData).filter(([,v])=>v.referenceProfile).map(([name,v],i)=>({id:`fixture:${i}`,profile:structuredClone(v.referenceProfile)}));const current=entries.find(e=>e.profile.title==='Adaptive v2');Object.assign(s,{profiles:entries,favorites:[current.id],mode:'prepare',busy:false,awaiting:null,workflowConflict:false,connection:{connected:true,machineConnected:true,stale:false},profileIdentity:current.id,language,snapshot:{machine:{state:{state:'idle'}}},history:[]});s.workflow={profile:structuredClone(current.profile),context:{targetDoseWeight:19,targetYield:36}};s.draft=structuredClone(s.workflow);s.hotWaterDraft=null;window.libraryWrites=[];thisCup.client.get=async path=>path.startsWith('/profiles')?s.profiles:path==='/workflow'?s.workflow:path==='/store/thiscup/favorites'?s.favorites:path==='/machine/state'?{state:{state:'idle'}}:{};thisCup.client.history=async()=>s.history;thisCup.client.selectProfile=async(entry)=>{libraryWrites.push(structuredClone(entry));return{profile:entry.profile,context:{targetYield:entry.profile.target_weight}}};thisCup.render();},language);
await p.locator('#chooseProfile').click();const host=p.locator('.onecup-profile-library');await host.waitFor();await p.evaluate(()=>document.fonts.ready);
// The homepage entry opens the list even when the current profile is resolved.
assert.equal(await p.evaluate(()=>thisCup.state.profileIdentity?.startsWith('fixture:')),true);
assert(await host.locator('.pl-profiles').isVisible());
assert.equal(await host.locator('.pl-detail').count(),0);
assert.equal(await host.locator('.pl-categories button[aria-current=page]').textContent(),language==='en'?'Favorites':'常用');
assert.equal(await host.locator('.pl-profile').count(),1);
assert.equal(await host.locator('.pl-profile .pl-name strong').textContent(),'Adaptive v2');
await host.locator('.pl-categories button').filter({hasText:language==='en'?/^All$/:/^全部$/}).click();assert(await host.locator('.pl-profile').count()>=60);await p.screenshot({path:`${out}/list-${width}-${language}.png`});


if(width>820){
 // Both panels must follow the live host, without reopening or resetting the draft.
 await p.evaluate(async language=>{
  document.documentElement.dataset.theme='dark';
  window.onlineProfiles.open();
  const {openFlavorWheel}=await import('./flavor-wheel.js');
  window.testWheel=openFlavorWheel({locale:language});
 },language);
 const online=p.locator('#onlineProfileHost');
 await online.waitFor({state:'visible'});
 await p.waitForFunction(()=>document.querySelector('.flavor-wheel-overlay iframe')?.contentDocument?.documentElement?.dataset.theme==='dark');
 for(const theme of ['light','dark']){
  await p.evaluate(value=>document.documentElement.dataset.theme=value,theme);
  assert.equal(await online.getAttribute('data-theme'),theme);
  assert.equal(await p.locator('.flavor-wheel-overlay iframe').evaluate(el=>el.contentDocument.documentElement.dataset.theme||'light'),theme);
 }
 await p.evaluate(()=>{testWheel.close();onlineProfiles.close();document.documentElement.dataset.theme='light';});
 assert.equal(await online.getAttribute('data-theme'),'dark','closed host must detach from theme changes');
 await p.evaluate(()=>onlineProfiles.open());
 assert.equal(await online.getAttribute('data-theme'),'light');
 await p.evaluate(()=>onlineProfiles.close());
}
const cards=host.locator('.pl-profiles');
await cards.evaluate(node=>node.scrollTop=node.scrollHeight);
assert(await cards.evaluate(node=>node.scrollTop>0));
await host.locator('.pl-categories button').filter({hasText:language==='en'?/^Light roast$/:/^浅烘$/}).click();
assert.equal(await cards.evaluate(node=>node.scrollTop),0);
await cards.evaluate(node=>node.scrollTop=node.scrollHeight);
await host.locator('.pl-categories button').filter({hasText:language==='en'?/^All$/:/^全部$/}).click();
assert.equal(await cards.evaluate(node=>node.scrollTop),0);
if(width>820){await host.getByRole('button',{name:language==='en'?/Cards/:/小图/}).click();const visible=await host.locator('.pl-profile').evaluateAll(nodes=>nodes.filter(n=>{const r=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect();return r.top>=p.top&&r.bottom<=p.bottom+1}).length);assert(visible>=8,`grid visible ${visible} at ${width}`);await p.screenshot({path:`${out}/grid-${width}-${language}.png`});}
await host.locator('input[type=search]').fill('Adaptive v2');await host.locator('.pl-profile').click();await host.locator('.pl-guide').waitFor();await host.locator('.pl-stage-select').selectOption('3');await host.locator('.pl-guide').evaluate(e=>e.scrollTop=250);await p.evaluate(()=>{thisCup.state.history=[{workflow:{profile:{title:'Other'},context:{}},timestamp:3}];window.profileLibrary.refresh()});assert.equal(await host.locator('.pl-stage-select').inputValue(),'3');
if(language==='en'){assert.equal(await host.getByRole('button',{name:'Close',exact:true}).count(),1);assert.equal(await host.locator('.pl-categories').innerText().then(t=>/[\u4e00-\u9fff]/.test(t)),false);assert(!(await host.locator('.pl-stage-info').innerText()).match(/[\u4e00-\u9fff]/));}
await p.screenshot({path:`${out}/detail-${width}-${language}.png`});
if(width>820){const left=await host.locator('.pl-chart-pane').boundingBox();await host.locator('.pl-guide').evaluate(e=>e.scrollTop=300);const rightScroll=await host.locator('.pl-guide').evaluate(e=>e.scrollTop);assert(rightScroll>0);assert.deepEqual(await host.locator('.pl-chart-pane').boundingBox(),left);}
await host.getByRole('button',{name:language==='en'?/full introduction/:/完整介绍/}).click();assert((await host.locator('.pl-info').innerText()).includes(language==='en'?'Author’s intent':'作者思路'));
const body=host.locator('.pl-info-body');
const headingBefore=await host.locator('.pl-info-heading').boundingBox();
const reading=await body.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,columns:getComputedStyle(el.querySelector('.pl-info-text')).display,sidebar:!!el.closest('.onecup-profile-library').querySelector('.pl-categories')}));
assert(reading.width>=Math.min(width-150,895),JSON.stringify(reading));assert(reading.scrollWidth<=reading.width+1);assert(reading.height>=height-180);assert.equal(reading.columns,'block');assert.equal(reading.sidebar,false);
await p.screenshot({path:`${out}/intro-${width}-${language}.png`});
await body.evaluate(el=>el.scrollTop=el.scrollHeight);
assert(await body.evaluate(el=>el.scrollTop)>0);assert.deepEqual(await host.locator('.pl-info-heading').boundingBox(),headingBefore);
assert(await body.evaluate(el=>el.scrollTop+el.clientHeight>=el.scrollHeight-1));
await host.getByRole('button',{name:language==='en'?/Back to profile/:/返回方案/}).click();
const apply=host.getByRole('button',{name:language==='en'?/Use this profile/:/使用此方案/});
assert(await apply.isDisabled(),'No service context yet');
await p.evaluate(()=>{thisCup.state.info={fullVersion:'fixture'};thisCup.render()});
assert(await apply.isEnabled(),'Ready after the service context arrives');
await apply.click();await host.waitFor({state:'detached'});assert.equal(await p.evaluate(()=>libraryWrites.length),1);assert.equal(await p.evaluate(()=>libraryWrites[0].profile.target_weight),36);
await p.evaluate(()=>{const s=thisCup.state,entry=s.profiles[0];entry.profile.target_weight=null;s.workflow.context.targetYield=37;profileLibrary.open(entry)});
assert.match(await host.locator('.pl-guide').innerText(),language==='en'?/keep the current target of 37 g/:/沿用当前的 37 g/);
await p.evaluate(()=>{thisCup.state.workflow.context.targetYield=39;profileLibrary.refresh()});
assert.match(await host.locator('.pl-guide').innerText(),/39 g/);
assert.deepEqual(errors,[]);results.push({viewport:[width,height],language,passed:true});await p.close();}
await b.close();fs.writeFileSync(out+'/browser-results.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));})().catch(e=>{console.error(e);process.exit(1)});
