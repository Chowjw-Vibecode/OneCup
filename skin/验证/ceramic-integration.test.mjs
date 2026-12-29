// Development integration checks only: current source + DOM/API doubles.
// No browser, real network, timers or hardware is started by this file.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {beanSnapshot} from '../cup-telemetry.js';
import {stageLabel} from '../stage-labels.js';
import {isPreparation,isProfileSample} from '../brew-timeline.js';
import {readFile} from 'node:fs/promises';

const ceramicSource=await readFile(new URL('../ceramic-ui.js',import.meta.url),'utf8');
const appSource=await readFile(new URL('../app.js',import.meta.url),'utf8');
const beansSource=await readFile(new URL('../beans.js',import.meta.url),'utf8');
const copy=x=>structuredClone(x);
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function productionFunction(name){
 const declarations=[...appSource.matchAll(/^(?:async )?function (\w+)\(/gm)],index=declarations.findIndex(match=>match[1]===name);
 assert(index>=0,name);return appSource.slice(declarations[index].index,declarations[index+1]?.index??appSource.length);
}
function errorExplainer(state){
 const start=appSource.indexOf('const strings = {'),end=appSource.indexOf('const paramSpec = {',start);
 assert(start>=0&&end>start);
 const extra=[...appSource.matchAll(/^Object\.assign\(strings\.(?:zh|en), \{[\s\S]*?^\}\);/gm)].filter(match=>match.index>end).map(match=>match[0]).join('\n');
 const context=vm.createContext({s:state,TypeError});
 vm.runInContext(appSource.slice(start,end)+'\n'+extra+'\n'+productionFunction('explainError'),context);
 return context.explainError;
}
function dom(){
 const ids=new Map(),selectors=new Map(),lists=new Map();
 class Element extends EventTarget{
  constructor(){super();this.children=[];this.dataset={};this.style={setProperty(name,value){this[name]=value;}};this.attributes={};this.textContent='';this.value='';this.hidden=false;this.disabled=false;this.className='';this.classList={toggle:(name,on)=>{const names=new Set(this.className.split(/\s+/).filter(Boolean));on?names.add(name):names.delete(name);this.className=[...names].join(' ');},contains:name=>this.className.split(/\s+/).includes(name)};}
  setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}removeAttribute(name){delete this.attributes[name];}
  append(...items){for(const item of items){item.parentElement=this;this.children.push(item);}}before(){}after(){}focus(){}remove(){this.removed=true;}
  querySelector(selector){this.selectors??=new Map();if(!this.selectors.has(selector))this.selectors.set(selector,new Element());return this.selectors.get(selector);}
  querySelectorAll(selector){if(selector==='small')return this.small??=Array.from({length:2},()=>new Element());return [];}
 }
 const get=id=>{if(!ids.has(id)){const el=new Element();el.id=id;el.parentElement=new Element();ids.set(id,el);}return ids.get(id);};
 const document={body:new Element(),activeElement:new Element(),getElementById:get,createElement:()=>new Element(),
  querySelector(selector){if(selector==='.ceramic-tools')return null;if(selector==='.ceramic-message')return document.body.children.find(el=>el.className.includes('ceramic-message')&&!el.removed)||null;if(!selectors.has(selector))selectors.set(selector,new Element());return selectors.get(selector);},
  querySelectorAll:selector=>lists.get(selector)??[]};
 const likes=['like','neutral','dislike'].map(value=>{const el=new Element();el.dataset.ceramicLike=value;return el;});lists.set('[data-ceramic-like]',likes);
 const steps=['temperature:1','flow:1','duration:1'].map(value=>{const el=new Element();el.dataset.ceramicSteamStep=value;return el;});
 lists.set('[data-ceramic-steam-step]',steps);lists.set('[data-ceramic-steam-step],[data-ceramic-steam-edit]',steps);
 return {document,get,likes,steps,lists};
}
function fixture({language='en',mode='ready',canStart=false}={}){
 const d=dom(),calls=[],storage=new Map([['/machine/settings',{steamPurgeMode:0}]]),notices=[];
 const workflow={profile:{title:'Recipe',steps:[{temperature:92}],target_weight:56},context:{targetDoseWeight:16,targetYield:56,coffeeName:'Original bean'},steamSettings:{targetTemperature:155,flow:1,duration:40},hotWaterData:{targetTemperature:80,volume:100,flow:5,duration:30}};
 const s={language,mode,workflow:copy(workflow),draft:copy(workflow),runWorkflow:copy(workflow),runId:'shot-1',modal:null,busy:false,connection:{connected:true,machineConnected:true,stale:false,scaleStale:false},snapshot:{machine:{state:{state:'idle'},groupTemperature:92,steamTemperature:154},scale:{weight:56}},trace:[{time:34,weight:56}],lastShot:{id:'shot-1'},stopWeight:56};
 let ui,beansOptions;const panels=[];
 const currentMachine=()=>s.snapshot.machine.state.state;
 const annotations=new Map();
 const client={async get(path){calls.push(['get',path]);return path==='/workflow'?copy(s.workflow):path==='/machine/info'?copy(s.machineInfo??null):copy(storage.get(path)??null);},
  async post(path,payload){calls.push(['post',path,copy(payload)]);storage.set(path,copy(payload));},
  async put(path,payload){calls.push(['put',path,copy(payload)]);annotations.set(path,copy(payload.annotations));},
  async shot(id){return {id,annotations:copy(annotations.get('/shots/'+id)??{})};},
  async saveWorkflow(request,expected){calls.push(['saveWorkflow',copy(request),copy(expected)]);return {...copy(expected),...copy(request)};},
  async command(action){calls.push(['command',action]);}};
 const api={state:s,client,explainError:errorExplainer(s),render:()=>ui?.render(),notice:(...args)=>notices.push(args),running:()=>['steam','hotwater','espresso','hotwater_rinse'].includes(currentMachine()),editable:()=>currentMachine()==='idle'&&!s.busy,canStart:()=>canStart,machineState:currentMachine,
  viewOf:w=>({name:w?.profile?.title,dose:w?.context?.targetDoseWeight,target:w?.context?.targetYield,temperature:w?.profile?.steps?.[0]?.temperature}),shotYield:()=>56,
  openDialog:id=>{s.modal=id;api.render();},closeDialog:()=>{ui.beforeClose(s.modal);s.modal=null;api.render();},
  setWorkflow:read=>{s.workflow=copy(read);s.draft=copy(read);},updateAux:read=>{s.workflow=copy(read);api.render();},
  openProfiles:()=>calls.push(['openProfiles']),command:action=>client.command(action)};
 api.withWrite=vm.runInNewContext('('+productionFunction('withWrite')+')',{s,render:api.render,editable:api.editable,status(){},toast:api.notice,explainError:api.explainError});
 const panel=kind=>{const handle={kind,closed:false,close(){handle.closed=true;},dismiss(){handle.closed=true;}};panels.push(handle);return handle;};
 const context=vm.createContext({stageLabel,beanSnapshot,mountSteamPitcher:()=>({render(){}}),document:d.document,structuredClone,guardDismissClick(){},location:{search:"?api=fixture"},sessionStorage:{getItem(){return null},setItem(){},removeItem(){}},paintGauge(){},setGroupHeadHint(){},mountBeans:(_host,options)=>{beansOptions=options;return panel('beans');},mountProfileEditor:()=>panel('editor')});
 vm.runInContext(ceramicSource.replace(/^import .*;\n/gm,'').replace('export function mountCeramic','function mountCeramic'),context);ui=context.mountCeramic(api);
 return {...d,s,ui,api,client,calls,storage,notices,panels,setMachine(value){s.snapshot.machine.state.state=value;},get beansOptions(){return beansOptions;}};
}

function machineDispatch(f){
 const context=vm.createContext({usageReporter:{enabled:true},runTelemetryIdentity:null,runTelemetryMetadata:null,runTelemetryBean:null,telemetryFinishedMarker:null,runTelemetryShotId:null,cupEnvironmentMetadata:()=>({machineInfo:copy(f.s.machineInfo)}),machineIdentity:async info=>({machine_id:info?.serialNumber??null,identity_status:info?.serialNumber?'known':'unknown'}),beanSnapshot,cupReporter:null,s:f.s,$:f.get,isPreparation,isProfileSample,document:f.document,window:{ceramicUI:f.ui},client:f.client,clone:copy,
  num:value=>Number.isFinite(value)?value:null,machineState:f.api.machineState,render:f.api.render,scheduleRender:f.api.render,persistRunDraft(){},requestAnimationFrame(){},setTimeout(){},
  displayManager:{machineChanged(){}},commandConfirmed(){},sampleOf:()=>({time:0,weight:0}),loadFinishedShot(){},refreshHistory(){}});
 const start=appSource.indexOf('const activeStates = '),end=appSource.indexOf('const running = ',start);assert(start>=0&&end>start);
 vm.runInContext(appSource.slice(start,end)+'\n'+['openDialog','closeDialog','alignedScale','onSnapshot'].map(productionFunction).join('\n'),context);
 const dispatch=state=>context.onSnapshot({machine:{state:{state},timestamp:'2026-10-31T06:00:00.000Z'},shotState:{state:state==='espresso'?'pouring':'idle',shotId:'shot-new'},scale:{weight:0}});dispatch.snapshot=value=>context.onSnapshot(value);dispatch.context=context;return dispatch;
}

for(const language of ['zh','en'])test(`non-coffee machine operations never render as a brewing shot (${language})`,()=>{
 const f=fixture({language,mode:'finished'});
 f.api.running=()=>f.s.snapshot.machine.state.state!=='idle';
 const cases=[['cleaning','正在清洁','Cleaning','cleaning.jpg'],['descaling','正在除垢','Descaling','descaling.jpg'],['fwupgrade','固件更新中','Updating firmware','firmware_upgrade.jpg'],['hotwater','热水中','Dispensing hot water',null],['hotwater_rinse','冲洗中','Flushing',null]];
 for(const [state,cn,en,image] of cases){
  f.setMachine(state);f.s.snapshot.machine.profileFrame=0;f.get('phaseName').textContent='previous coffee stage';f.ui.render();
  assert.equal(f.document.body.dataset.ceramicScreen,'operation');
  assert.equal(f.get('stageTitle').textContent,language==='zh'?cn:en);
  assert.equal(f.get('connectionText').textContent,language==='zh'?cn:en);
  assert.equal(f.get('phaseName').textContent,'');
  assert.equal(f.get('ceramicStateArt').hidden,false);
  const art=f.get('ceramicStateArt').querySelector('img');assert.equal(art.hidden,!image);
  if(image)assert.equal(art.src,'assets/classic/'+image);
 }
 f.setMachine('espresso');f.ui.render();assert.equal(f.document.body.dataset.ceramicScreen,'brew');assert.equal(f.get('ceramicStateArt').hidden,true);
 f.setMachine('idle');f.ui.render();assert.equal(f.document.body.dataset.ceramicScreen,'taste');
 assert.equal(f.calls.some(c=>['command','saveWorkflow','post','put'].includes(c[0])),false);
});

test('ratio shows two useful decimals without rounding a 16 g / 60 g recipe to 1:3.8',()=>{
 const f=fixture();f.s.draft.context.targetYield=60;f.ui.render();
 assert.equal(f.get('ceramicAdjustRatio').textContent,'Ratio  1:3.75');
 assert.match(f.get('ceramicRecipeSummary').textContent,/1:3\.75$/);
});

for(const canStart of [false,true])test(`steam navigation and unsaved edits do not issue commands (screen start ${canStart})`,async()=>{
 const f=fixture({canStart});f.document.querySelector('[data-command="steam"]').onclick();
 assert.equal(f.s.modal,'ceramicSteamDialog');assert.equal(f.get('ceramicSteamTemperature').textContent,'155');
 f.steps[0].onclick();assert.equal(f.get('ceramicSteamTemperature').textContent,'156');assert.equal(f.get('ceramicSteamApply').disabled,false);
 f.api.closeDialog();f.document.querySelector('[data-command="steam"]').onclick();
 await flush();assert.equal(f.get('ceramicSteamTemperature').textContent,'155');
 assert.deepEqual(f.calls,[['get','/machine/settings'],['get','/machine/settings']]);
});

test('steam Apply writes only settings; running steam keeps an explicit Stop action',async()=>{
 const f=fixture();f.document.querySelector('[data-command="steam"]').onclick();f.steps[1].onclick();
 await f.get('ceramicSteamApply').onclick();
 assert.deepEqual(f.calls.map(call=>call[0]),['get','saveWorkflow']);assert.deepEqual(f.calls[0],['get','/machine/settings']);
 const request=f.calls[1][1];assert.deepEqual(Object.keys(request),['steamSettings']);assert.equal(request.steamSettings.flow,1.1);
 f.setMachine('steam');f.ui.render();
 assert.equal(f.s.modal,'ceramicSteamDialog');assert.equal(f.get('ceramicSteamStop').hidden,false);assert.equal(f.get('ceramicSteamApply').hidden,true);assert.equal(f.get('ceramicSteamStart').hidden,true);
 assert(f.steps.every(button=>button.disabled));await f.get('ceramicSteamStop').onclick();assert.deepEqual(f.calls.at(-1),['command','stop']);
});

test('English steam errors do not show untranslated driver messages',async()=>{
 const f=fixture();f.document.querySelector('[data-command="steam"]').onclick();f.steps[0].onclick();
 f.client.saveWorkflow=async()=>{throw Object.assign(new Error('机器正在运行，停止后才能更改'),{code:'apiMachineRunning'});};
 await f.get('ceramicSteamApply').onclick();
 const dialog=f.document.querySelector('.ceramic-message').children[0];
 assert.equal(dialog.children[0].textContent,'Action not completed');
 assert.doesNotMatch(dialog.children[1].textContent,/[\u3400-\u9fff]/u,'The English error body must be localized as well as its heading');
});

test('unknown Chinese steam errors get an English fallback, while Chinese mode retains the detail',async()=>{
 for(const language of ['en','zh']){
  const f=fixture({language});f.document.querySelector('[data-command="steam"]').onclick();f.steps[0].onclick();
  f.client.saveWorkflow=async()=>{throw new Error('未知的设备错误详情');};
  await f.get('ceramicSteamApply').onclick();
  const body=f.document.querySelector('.ceramic-message').children[0].children[1].textContent;
  if(language==='en'){assert(body.trim());assert.doesNotMatch(body,/[\u3400-\u9fff]/u);}else assert.equal(body,'未知的设备错误详情');
 }
});

test('changing the tasting bean during an in-flight save cannot silently mark an unsaved bean as saved',async()=>{
 const f=fixture({mode:'finished'});await flush();f.ui.render();f.likes[0].onclick();
 const gate=deferred(),originalPost=f.client.post;
 f.client.post=async(...args)=>{await originalPost(...args);await gate.promise;};
 const saving=f.get('ceramicSaveTaste').onclick();await flush();
 if(!f.get('ceramicBeans').disabled){f.get('ceramicBeans').onclick();await f.beansOptions.onSelect({id:'new-bean',name:'New bean'});}
 gate.resolve();assert.equal(await saving,true);
 const persisted=f.storage.get('/store/thiscup/tasting-shot-1');
 assert(f.get('ceramicBeanName').textContent===persisted.bean?.name||!f.get('ceramicSaveTaste').disabled,'UI bean differs from saved data, so Save must remain available');
});

test('a previous shot save completing late retains the new shot feedback and the next edit saves to its own shot',async()=>{
 const f=fixture({mode:'finished'});await flush();f.likes[0].onclick();
 const saved=[];f.api.onAssessmentSaved=(shot,notes,client)=>saved.push([shot.id,notes.shotId,client]);
 const gate=deferred(),originalPost=f.client.post;f.client.post=async(...args)=>{await originalPost(...args);await gate.promise;};
 const saving=f.get('ceramicSaveTaste').onclick();await flush();
 f.storage.set('/store/thiscup/tasting-shot-2',{shotId:'shot-2',note:'Second cup saved note',like:'neutral',acid:null,sweet:null,bitter:null,flavors:[],bean:null});
 f.s.runId='shot-2';f.s.lastShot={id:'shot-2'};f.ui.render();await flush();
 const note=f.get('ceramicNote');
 assert.equal(note.value,'Second cup saved note');assert.equal(note.disabled,false); // The old cup's request must not lock the new cup.
 assert.equal(f.ui.canAutoUpdate(),false,'old save still in flight');
 gate.resolve();await saving;
 assert.deepEqual(saved,[['shot-1','shot-1',f.client]]);
 assert.equal(f.ui.canAutoUpdate(),true);assert.equal(note.value,'Second cup saved note');assert.equal(note.disabled,false);
 assert(f.calls.filter(call=>['post','put'].includes(call[0])).every(call=>call[1].endsWith('shot-1')));
 note.value='New cup notes';note.oninput({target:note});
 assert.equal(f.get('ceramicSaveTaste').disabled,false);
 await f.get('ceramicSaveTaste').onclick();
 assert.equal(f.storage.get('/store/thiscup/tasting-shot-2').note,'New cup notes');
 assert.equal(f.storage.get('/store/thiscup/tasting-shot-1').note,'');
 assert.deepEqual(saved.map(([id])=>id),['shot-1','shot-2']);
});


for(const wrong of [1,2])test('tasting rejects a different shot at read '+wrong,async()=>{
 const f=fixture({mode:'finished'});await flush();f.likes[0].onclick();
 const read=f.client.shot;let reads=0,events=0;
 f.api.onAssessmentSaved=()=>events++;
 f.client.shot=async id=>({...await read(id),id:++reads===wrong?'another':id});
 assert.equal(await f.get('ceramicSaveTaste').onclick(),false);
 assert.equal(f.calls.filter(([method])=>method==='put').length,wrong-1);
 assert.equal(f.calls.filter(([method])=>method==='post').length,0);
 assert.equal(events,0);assert.equal(f.ui.canAutoUpdate(),false);
});
for(const variant of ['default','saved','manual','empty'])test('tasting takes bean from recorded shot unless explicitly chosen: '+variant,async()=>{
 const f=fixture({mode:'running'});f.setMachine('espresso');f.ui.render();await flush();f.setMachine('idle');
 f.s.runWorkflow=copy(f.s.runWorkflow);f.s.runWorkflow.context.coffeeName='Actual bean';f.s.runWorkflow.context.extras={thisCupBeanId:'actual'};
 const previous={id:'chosen',name:'Explicit choice'};
 if(variant==='saved')f.storage.set('/store/thiscup/tasting-shot-1',{shotId:'shot-1',bean:previous});
 if(variant==='empty'){f.s.runWorkflow.context.coffeeName='';f.s.runWorkflow.context.extras={}}
 f.s.lastShot={id:'shot-1',workflow:copy(f.s.runWorkflow)};f.s.mode='finished';f.ui.render();await flush();
 if(variant==='manual'){f.get('ceramicBeans').onclick();await f.beansOptions.onSelect(previous);await flush()}
 f.likes[0].onclick();assert.equal(await f.get('ceramicSaveTaste').onclick(),true);
 const actual=f.storage.get('/store/thiscup/tasting-shot-1').bean;
 assert.equal(actual?.id??null,variant==='empty'?null:variant==='default'?'actual':'chosen');
 assert.equal(actual?.name??null,variant==='empty'?null:variant==='default'?'Actual bean':'Explicit choice');
});
test('Repeat this cup restores the shot recipe without starting or replacing unrelated auxiliary settings',async()=>{
 const f=fixture({mode:'finished'});await flush();
 f.s.workflow.profile.title='Current different profile';f.s.draft=copy(f.s.workflow);
 f.get('ceramicRepeat').onclick();await flush();
 assert.deepEqual(f.calls.filter(call=>call[0]!=='get').map(call=>call[0]),['saveWorkflow']);
 const write=f.calls.find(call=>call[0]==='saveWorkflow');
 assert.deepEqual(Object.keys(write[1]).sort(),['context','profile']);
 assert.equal(write[1].profile.title,'Recipe');assert.equal(f.s.workflow.profile.title,'Recipe');
 assert.equal(f.s.workflow.steamSettings.targetTemperature,155);assert.equal(f.s.mode,'ready');
});

function appFixture(names){
 if(names.includes('renderDevicesAndAmbient'))names=[...names,'scaleIsConnecting','renderScaleNativeStatus'];
 const d=dom(),calls=[],timers=[];
 const s={modal:null,language:'en',workflow:{profile:{title:'Recipe'},hotWaterData:{targetTemperature:80,volume:100}},draft:{profile:{title:'Recipe'},hotWaterData:{targetTemperature:80,volume:100}},settings:{},connection:{scaleConnected:false},snapshot:{machine:{state:{state:'idle'}}},busy:false};
 const context=vm.createContext({cupReporter:null,document:d.document,$:d.get,s,window:{},clone:copy,t:key=>key,fmt:v=>String(v),num:v=>typeof v==='number'?v:null,explainError:error=>error.message,
  client:{async get(path){calls.push(['get',path]);return {};},async command(action){calls.push(['command',action]);}},
  running:()=>false,editable:()=>true,connected:()=>false,machineState:()=>s.snapshot.machine.state.state,canStartFromScreen:()=>false,
  render(){},renderHotWater(){},renderKeypad(){},requestAnimationFrame(){},setTimeout:(fn,delay)=>{const timer={fn,delay};timers.push(timer);return timer;},clearTimeout:timer=>{if(timer)timer.cleared=true;},
  status:(...args)=>calls.push(['status',...args]),toast:(...args)=>calls.push(['toast',...args]),setGroupHeadHint(){},hotWaterUnit:()=> 'mL',hotWaterUsesWeight:()=>false,
  hotWaterDirty:()=>!!s.hotWaterDraft&&JSON.stringify(s.hotWaterDraft)!==JSON.stringify(s.workflow.hotWaterData),parameterSpec:()=>({min:0,max:2000})});
 vm.runInContext(names.map(productionFunction).join('\n'),context);
 return {...d,s,calls,timers,context};
}

test('hot-water entry and draft edits remain read-only, and closing discards the draft',async()=>{
 const f=appFixture(['openDialog','closeDialog','openHotWater','setHotWaterParam']);
 await f.context.openHotWater();f.context.setHotWaterParam('hotWaterData.volume',180);
 assert.equal(f.s.hotWaterDraft.volume,180);f.context.closeDialog();
 assert.equal(f.s.hotWaterDraft,null);assert.equal(f.s.workflow.hotWaterData.volume,100);assert.deepEqual(f.calls,[['get','/settings']]);
});

test('opening a dialog does not take focus back from a switch before the next frame',()=>{
 const f=appFixture(['openDialog']),{document,$}=f.context,frames=[];
 f.context.requestAnimationFrame=fn=>frames.push(fn);
 const first=$('settingsDialog').querySelector('input,button:not(:disabled),textarea');
 first.focus=()=>{document.activeElement=first};
 f.context.openDialog('settingsDialog');
 assert.equal(document.activeElement,first);
 document.activeElement=$('skinUpdateEnabled');
 for(const frame of frames)frame();
 assert.equal(document.activeElement,$('skinUpdateEnabled'));
});

test('Stop bypasses pending configuration and stale/disconnected UI guards',async()=>{
 const f=appFixture(['sendCommand']);f.s.busy=true;f.s.awaiting={action:'steam'};
 await f.context.sendCommand('stop');assert.deepEqual(f.calls.filter(call=>call[0]==='command'),[['command','stop']]);
 await f.context.sendCommand('stop');assert.equal(f.calls.filter(call=>call[0]==='command').length,1,'Pending Stop must not duplicate commands');
});

test('firmware updates never receive a generic idle/stop command',async()=>{
 const f=appFixture(['sendCommand']);f.s.snapshot.machine.state.state='fwupgrade';
 await f.context.sendCommand('stop');
 assert.equal(f.calls.filter(call=>call[0]==='command').length,0);
 assert.equal(Boolean(f.s.stopPending),false);
 f.s.snapshot.machine.state.state='steam';await f.context.sendCommand('stop');
 assert.deepEqual(f.calls.filter(call=>call[0]==='command'),[['command','stop']]);
});

test('Stop remains pending until a connected idle snapshot, then clears its waiting message',async()=>{
 const f=appFixture(['sendCommand','commandConfirmed']);f.s.awaiting={action:'steam'};
 f.s.snapshot.machine.state.state='espresso';await f.context.sendCommand('stop');
 assert.equal(f.s.awaiting,null);assert.equal(f.s.stopAwaiting,true);
 assert.equal(f.calls.at(-1)[1],'acceptedStop');
 f.s.snapshot.machine.state.state='idle';f.context.commandConfirmed();
 assert.equal(f.s.stopAwaiting,true,'A stale idle value cannot confirm Stop');
 f.context.connected=()=>true;f.context.commandConfirmed();
 assert.equal(f.s.stopAwaiting,false);assert.equal(f.calls.at(-1)[1],'stopped');
});

test('display sliders remain a draft when settings closes without Save',()=>{
 const f=appFixture(['closeDialog']),preferences={activeBrightness:80,sleepBrightness:40,rotationMinutes:20};
 f.s.displaySettings={ready:true,preferences:copy(preferences)};f.s.displayDraft=copy(preferences);f.s.modal='settingsDialog';
 f.context.DEFAULT_DISPLAY_PREFERENCES=preferences;f.context.displayManager={save(){f.calls.push(['saveDisplay']);}};f.context.renderDisplaySettings=()=>{};
 const start=appSource.indexOf('for (const id of ["activeBrightness","sleepBrightness","rotationMinutes"])');
 const end=appSource.indexOf('$("galleryButton").onclick',start);assert(start>=0&&end>start);
 vm.runInContext(appSource.slice(start,end),f.context);
 f.get('sleepBrightness').value='55';f.get('sleepBrightness').oninput();f.context.closeDialog();
 assert.equal(f.s.displayDraft.sleepBrightness,55);assert.equal(f.s.displaySettings.preferences.sleepBrightness,40);assert.deepEqual(f.calls,[]);
});

test('sleep art rotates at the configured interval, restores on wake, and keeps a running grinder stop reachable',()=>{
 const f=appFixture(['renderDevicesAndAmbient','scheduleAmbientRotation']);
 f.context.store={get:(_key,fallback)=>fallback};f.context.renderScaleTimer=()=>{};
 f.context.client.grinder={cachedState:{connected:true,state:'idle',observation:'ready'}};
 let protection=0;f.context.window.thisCupGrinderPanel={closeProtection(){},openProtection(){protection++;f.get('grinderHost').childElementCount=1;}};
 f.s.ambientAssets={sleep:['classic/a.jpg','classic/b.jpg'],waterNeeded:'classic/water.jpg'};
 f.s.displaySettings={preferences:{rotationMinutes:20}};f.get('ambientScreen').hidden=true;
 f.s.snapshot.machine.state.state='sleeping';f.context.renderDevicesAndAmbient();
 const ambient=f.get('ambientScreen');assert.equal(ambient.hidden,false);assert.equal(f.get('ambientImage').src,'assets/classic/a.jpg');
 for(const selector of ['.ambient-shade','.ambient-top','.ambient-content'])assert.equal(ambient.querySelector(selector).hidden,true);
 assert.equal(f.timers.at(-1).delay,1200000);f.timers.at(-1).fn();assert.equal(f.get('ambientImage').src,'assets/classic/b.jpg');
 f.s.snapshot.machine.state.state='idle';f.context.renderDevicesAndAmbient();assert.equal(ambient.hidden,true);
 f.s.snapshot.machine.state.state='needswater';f.context.renderDevicesAndAmbient();assert.equal(ambient.hidden,false);assert.equal(f.get('ambientImage').src,'assets/classic/water.jpg');assert.equal(ambient.querySelector('.ambient-content').hidden,false);
 f.s.snapshot.machine.state.state='sleeping';f.context.client.grinder.cachedState.state='grinding';f.context.renderDevicesAndAmbient();assert.equal(ambient.hidden,true);assert.equal(protection,1);
 assert.deepEqual(f.calls,[]);
});

for (const machine of ['sleeping','needswater']) test(machine+' does not trap Back in grinder protection after a disconnect',()=>{
 const f=appFixture(['renderDevicesAndAmbient','scheduleAmbientRotation']);
 f.context.store={get:(_key,fallback)=>fallback};f.context.renderScaleTimer=()=>{};
 f.s.snapshot.machine.state.state=machine;
 const grinder=f.context.client.grinder={cachedState:{}};
 let opens=0,panel=false;
 Object.defineProperty(f.get('grinderHost'),'childElementCount',{get:()=>Number(panel)});
 f.context.window.thisCupGrinderPanel={openProtection(){opens++;panel=true;},closeProtection(){panel=false;}};
 function report(connected,state,observation,busy=false){
   grinder.cachedState={connected,state,observation,busy};
   f.context.renderDevicesAndAmbient();
 }
 report(false,'unknown','checking');report(false,'unknown','unknown');
 assert.equal(opens,0);assert.equal(f.get('ambientScreen').hidden,false);
 report(true,'grinding','ready',true);assert.equal(panel,true);
 report(false,'unknown','unknown');assert.equal(panel,true,'retain the open Stop control');
 assert.equal(f.get('ambientScreen').hidden,true,'ambient must not cover Stop during a disconnect');
 panel=false; // user pressed Back
 report(false,'unknown','unknown');report(false,'unknown','unknown');
 assert.equal(opens,1);assert.equal(panel,false);assert.equal(f.get('ambientScreen').hidden,false);
 assert.equal(f.s.grinderOperationPending,true,'disconnect cannot confirm completion');
 report(true,'grinding','ready',true);assert.equal(opens,1);assert.equal(f.get('ambientScreen').hidden,false);
 report(true,'idle','ready');report(true,'grinding','ready',true);assert.equal(opens,2);
 assert.deepEqual(f.calls,[]);
});

test('read-only grinder work leaves sleeping screen in place and active motion owns the screen until idle',()=>{
 const f=appFixture(['renderDevicesAndAmbient','scheduleAmbientRotation']);
 f.context.store={get:(_key,fallback)=>fallback};f.context.renderScaleTimer=()=>{};
 f.s.snapshot.machine.state.state='sleeping';
 const grinder=f.context.client.grinder={};
 const host=f.get('grinderHost'),ambient=f.get('ambientScreen');let opens=0;
 f.context.window.thisCupGrinderPanel={
   openProtection(){host.childElementCount=1;opens++;},
   closeProtection(){host.childElementCount=0;}
 };
 function report(patch){
   grinder.cachedState={connected:true,state:'idle',observation:'ready',busy:false,...patch};
   f.context.renderDevicesAndAmbient();
 }
 for(const operation of ['reading',{kind:'readAll'},{kind:'motor'}]){
   report({operation,busy:true});report({operation,busy:true,state:'unknown',observation:'checking'});
   report({});assert.equal(opens,0);assert.equal(ambient.hidden,false);
 }
 report({phase:'adjusting',operation:{kind:'start'},busy:true,state:'unknown',observation:'unknown',observationReason:'socket_closed'});
 assert.equal(opens,0,'stale phase cannot establish motion');
 report({phase:'adjusting',operation:{kind:'start'},busy:true,state:'unknown',observation:'unknown'});
 assert.equal(opens,1);assert.equal(ambient.hidden,true,'fresh moving-burr phase makes Stop accessible');
 report({state:'unknown',observation:'checking'});
 assert.equal(ambient.hidden,true);
 report({grind:{ack:true,busy:false}});assert.equal(ambient.hidden,true,'driver is waiting for motor start');
 report({state:'grinding',busy:true,operation:{kind:'readAll'}});assert.equal(ambient.hidden,true);
 report({busy:true,operation:{kind:'readAll'}});assert.equal(ambient.hidden,false);
 assert.equal(opens,1);
 report({busy:true});assert.equal(opens,2,'older driver without operation name still offers Stop');
});

for(const state of ['espresso','hotwater','hotwater_rinse'])for(const modal of ['ceramicAdjustDialog','ceramicSteamDialog'])test(`physical ${state} start leaves ${modal} so Stop is reachable`,()=>{
 const f=fixture();f.s.modal=modal;machineDispatch(f)(state);
 if(state==='espresso')assert.equal(f.s.mode,'running');
 assert.equal(f.s.modal,null,'Full-screen editor must not cover live controls after a physical start');assert.deepEqual(f.calls,state==='espresso'?[['get','/machine/info']]:[]);
});

test('physical steam start retains its own page and Stop, while a keypad cannot jump back over a new operation',()=>{
 const f=fixture();f.document.querySelector('[data-command="steam"]').onclick();machineDispatch(f)('steam');
 assert.equal(f.s.modal,'ceramicSteamDialog');assert.equal(f.get('ceramicSteamStop').hidden,false);
 const g=fixture();g.s.modal='keypadDialog';g.s.keyReturn='ceramicAdjustDialog';g.s.customNumber=()=>assert.fail('Unconfirmed keypad must not apply');
 machineDispatch(g)('hotwater');assert.equal(g.s.modal,null);assert.equal(g.s.keyReturn,null);assert.equal(g.s.customNumber,null);assert.deepEqual(g.calls,[]);
});

test('a physical start restores unconfirmed tweak data and closes standalone bean/profile panels',async()=>{
 for(const kind of ['beans','editor']){
  const f=fixture({mode:'finished'});await flush();
  f.s.workflow.profile.title='Current recipe';f.s.draft=copy(f.s.workflow);const baseline=copy(f.s.draft);
  f.get('ceramicTweak').onclick();assert.equal(f.s.draft.profile.title,'Recipe');
  if(kind==='beans')f.get('ceramicBeans').onclick();else f.get('profileDetails').onclick();
  assert.equal(f.panels[0].closed,false);machineDispatch(f)('espresso');
  assert.deepEqual(f.s.draft,baseline);assert.equal(f.s.mode,'running');assert.equal(f.panels[0].closed,true);assert.equal(f.s.modal,null);
  assert(f.calls.every(call=>call[0]==='get'),'Navigation and physical-state observations must not issue writes or starts');
 }
});

test('品鉴离开前只保留一个弹窗，未选择时允许取消',async()=>{
 const f=fixture({mode:'finished'});await flush();f.likes[0].onclick();
 f.get('ceramicChangeProfile').onclick();const first=f.document.querySelector('.ceramic-message');
 f.get('ceramicTweak').onclick();const current=f.document.querySelector('.ceramic-message');
 assert(first.removed);assert(current);assert.notEqual(current,first);
 assert.equal(current.dispatchEvent(new Event('cancel',{cancelable:true})),true);
});

test('保存评价期间 Escape 不关闭确认框，确认后只跳转一次',async()=>{
 const f=fixture({mode:'finished'});await flush();f.likes[0].onclick();
 const gate=deferred(),post=f.client.post;
 f.client.post=async(...args)=>{await post(...args);await gate.promise};
 f.get('ceramicChangeProfile').onclick();const box=f.document.querySelector('.ceramic-message');
 const saving=box.onclick({target:{dataset:{choice:'save'}}});await flush();
 const cancel=new Event('cancel',{cancelable:true});box.dispatchEvent(cancel);
 const opened=()=>f.calls.filter(([name])=>name==='openProfiles').length;
 assert.equal(opened(),0);gate.resolve();await saving;
 assert(cancel.defaultPrevented);assert.equal(opened(),1);assert(box.removed);
});

test('评价读回期间出现新编辑，放弃时恢复整份已确认评价',async()=>{
 const f=fixture({mode:'finished'});await flush();
 const acid=f.get('ceramicAcid'),note=f.get('ceramicNote'),gate=deferred(),post=f.client.post;
 f.client.post=async(...args)=>{await post(...args);await gate.promise};
 note.oninput({target:{value:'saved'}});f.likes[0].onclick();acid.oninput({target:{value:'4'}});
 const saving=f.get('ceramicSaveTaste').onclick();await flush();
 acid.oninput({target:{value:'2'}});gate.resolve();assert.equal(await saving,true);
 assert.equal(acid.title,'2');assert.equal(f.get('ceramicSaveTaste').disabled,false);
 f.get('ceramicChangeProfile').onclick();
 await f.document.querySelector('.ceramic-message').onclick({target:{dataset:{choice:'discard'}}});
 assert.equal(acid.title,'4');assert.equal(note.value,'saved');assert.equal(f.likes[0].getAttribute('aria-pressed'),'true');
 assert.equal(f.get('ceramicSaveTaste').disabled,true);
});

test('a tasting Save-and-adjust continuation cannot reopen an editor over a physical extraction',async()=>{
 const f=fixture({mode:'finished'});await flush();f.likes[0].onclick();f.get('ceramicTweak').onclick();
 const confirmation=f.document.querySelector('.ceramic-message');assert(confirmation);
 const gate=deferred(),post=f.client.post;f.client.post=async(...args)=>{await post(...args);await gate.promise;};
 const confirming=confirmation.onclick({target:{dataset:{choice:'save'}}});await flush();
 machineDispatch(f)('espresso');gate.resolve();await confirming;await flush();
 assert.equal(f.s.mode,'running');assert.equal(f.s.modal,null,'A stale Save-and-adjust action must not reopen an editor over Stop');
});

test('busy bean operations can yield the screen, without a late error rebuilding their overlay',async()=>{
 const declarations=[...beansSource.matchAll(/^ (?:async )?function (\w+)\(/gm)];
 const source=names=>names.map(name=>{const i=declarations.findIndex(match=>match[1]===name);assert(i>=0,name);return beansSource.slice(declarations[i].index,declarations[i+1]?.index??beansSource.length);}).join('\n');
 const events=[],gate=deferred(),context=vm.createContext({clearInterval(){},scaleTimer:0,document:{removeEventListener(){}},escapeKey(){},busy:false,disposed:false,error:'',root:{remove(){events.push('remove');}},onClose(){events.push('close');},onError(){events.push('error');},errorText:e=>e.message,render(){events.push('render');}});
 vm.runInContext(source(['dismiss','close','report','task']),context);
 const pending=context.task(()=>gate.promise);context.close();assert.equal(context.disposed,false);
 context.dismiss();assert.equal(context.disposed,true);gate.reject(new Error('late device response'));await pending;
 assert.deepEqual(events,['render','remove','close']);
});

test('closing adjustment after an explicit remote reset does not revive the old draft (F43)',async()=>{
 const f=fixture();f.s.workflowRevision=1;f.get('ceramicAdjust').onclick();f.s.draft.context.targetDoseWeight=16.1;
 f.s.workflow.context.targetDoseWeight=18;f.s.draft=copy(f.s.workflow);f.s.workflowRevision=2;
 f.api.closeDialog();assert.equal(f.s.draft.context.targetDoseWeight,18);assert.equal(f.s.ceramicDraftActive,false);
});
test('cancelling further changes after reload keeps the new baseline',()=>{
 const f=fixture();f.s.workflowRevision=1;f.get('ceramicAdjust').onclick();
 f.s.workflow.context.targetDoseWeight=18;f.s.draft=copy(f.s.workflow);f.s.workflowRevision++;
 f.s.draft.context.targetDoseWeight=16.5;
 f.api.closeDialog();
 assert.equal(f.s.draft.context.targetDoseWeight,18);assert.notEqual(f.s.draft,f.s.workflow);
 assert.equal(f.s.ceramicDraftActive,false);
});
test('tasting adjustment explicitly holds its draft even before a value changes (F23)',async()=>{
 const f=fixture({mode:'finished'});await flush();f.get('ceramicTweak').onclick();assert.equal(f.s.ceramicDraftActive,true);f.api.closeDialog();assert.equal(f.s.ceramicDraftActive,false);
});
test('tasting does not overwrite a remotely changed note when only acidity was edited (F39)',async()=>{
 const f=fixture({mode:'finished'});await flush();f.get('ceramicNote').oninput({target:{value:'Old note'}});await f.get('ceramicSaveTaste').onclick();
 await f.client.put('/shots/shot-1',{annotations:{espressoNotes:'New remote note',enjoyment:10}});
 f.get('ceramicAcid').oninput({target:{value:'4'}});assert.equal(await f.get('ceramicSaveTaste').onclick(),true);
 const shot=await f.client.shot('shot-1');assert.equal(shot.annotations.espressoNotes,'New remote note');assert.equal(shot.annotations.enjoyment,10);
});
test('tasting refuses same-field note conflicts before any writes (F39)',async()=>{
 const f=fixture({mode:'finished'});await flush();f.get('ceramicNote').oninput({target:{value:'Local note'}});
 await f.client.put('/shots/shot-1',{annotations:{espressoNotes:'Remote note'}});const count=f.calls.length;
 assert.equal(await f.get('ceramicSaveTaste').onclick(),false);assert.equal(f.calls.slice(count).filter(x=>['put','post'].includes(x[0])).length,0);
 assert.equal((await f.client.shot('shot-1')).annotations.espressoNotes,'Remote note');
});

test('brew refresh translates known stage names without changing the profile',()=>{const f=fixture({language:'en'});f.s.workflow.profile.steps[0].name='建立压力';f.setMachine('espresso');f.s.snapshot.machine.profileFrame=0;f.ui.render();assert.match(f.get('phaseName').textContent,/Build pressure/);assert.equal(f.s.workflow.profile.steps[0].name,'建立压力');});

test('热水、冲洗与打奶中央保留十分位，不改设定值或空读数',()=>{
 const f=fixture();f.s.connection.scaleConnected=true;f.s.connection.scaleStale=false;
 f.setMachine('hotwater');
 for(const [weight,shown] of [[9.9,'9.9'],[10,'10.0'],[10.1,'10.1'],[0,'0.0'],[-0.02,'0.0'],[100,'100.0'],[null,'—']]){
  f.s.snapshot.scale.weight=weight;f.ui.render();
  assert.equal(f.get('ceramicWaterElapsed').textContent,shown);
  assert.equal(f.get('ceramicWaterAmount').textContent,'100');
 }
 f.setMachine('flush');f.ui.render();assert.equal(f.get('ceramicWaterElapsed').textContent,'0.0');
 f.setMachine('steam');f.ui.render();assert.equal(f.get('ceramicSteamElapsed').innerHTML,'0.0<small>s</small>');
 assert.equal(f.get('ceramicSteamTemperature').textContent,'155');
 assert.deepEqual(f.calls,[]);
});

test('热水中央随秤读数变化，冲洗中央计时、右侧显示液重',()=>{
 const f=fixture({language:'zh'});
 f.s.connection.scaleConnected=true;f.s.snapshot.scale.weight=37.5;
 for(const state of ['hotwater','hotwater_rinse','flush','rinse','hotwater']){
  f.setMachine(state);f.s.connection.scaleStale=false;f.ui.render();
  const water=state==='hotwater';
  assert.equal(f.get('ceramicWaterCenterUnit').textContent,water?'g':'s');
  assert.equal(f.get('ceramicWaterElapsed').textContent,water?'37.5':'0.0');
  assert.equal(f.get('ceramicWaterAmount').textContent,water?'100':'37.5');
  f.s.connection.scaleStale=true;f.ui.render();
  if(water)assert.equal(f.get('ceramicWaterElapsed').textContent,'—');
  else{
   assert(Number.isFinite(Number(f.get('ceramicWaterElapsed').textContent)));
   assert.equal(f.get('ceramicWaterAmount').textContent,'—');
  }
 }
 assert.deepEqual(f.calls,[]);
});


for(const legacyConflict of [false,true])test('skin installation blocks new machine commands while Stop remains available, legacy conflict='+legacyConflict,async()=>{
 const f=appFixture(['sendCommand']);f.context.skinUpdater={status:{legacyConflict}};f.s.skinUpdating=true;await f.context.sendCommand('espresso');
 assert.equal(f.calls.some(c=>c[0]==='command'),false);assert(f.calls.some(c=>c[0]==='toast'&&c[1]===(legacyConflict?'updateLegacyStatus':'updateInstalling')));
 f.s.snapshot.machine.state.state='steam';await f.context.sendCommand('stop');assert.deepEqual(f.calls.filter(c=>c[0]==='command'),[['command','stop']]);
});

test('automatic skin installation context preserves drafts, dialogs, grinder work and tasting edits',()=>{
 const f=appFixture(['skinUpdateContext']);f.context.location={href:'http://localhost:25123/'};f.context.dirty=()=>false;f.context.hotWaterDirty=()=>false;f.context.window.ceramicUI={canAutoUpdate:()=>true};
 assert.equal(f.context.skinUpdateContext().canInstall,true);
 for(const key of ['skinUpdating','displayDirty','favoriteBusy','scaleBusy','scaleTareBusy','scaleTimerBusy','workflowConflict','stopPending','stopAwaiting']){f.s[key]=true;assert.equal(f.context.skinUpdateContext().canInstall,false,key);f.s[key]=false;}
 f.s.inventorySync={status:'pending'};assert.equal(f.context.skinUpdateContext().canInstall,false);f.s.inventorySync=null;
 f.context.dirty=()=>true;assert.equal(f.context.skinUpdateContext().canInstall,false);f.context.dirty=()=>false;
 f.context.hotWaterDirty=()=>true;assert.equal(f.context.skinUpdateContext().canInstall,false);f.context.hotWaterDirty=()=>false;
 f.context.window.ceramicUI.canAutoUpdate=()=>false;assert.equal(f.context.skinUpdateContext().canInstall,false);f.context.window.ceramicUI.canAutoUpdate=()=>true;
 f.context.client.grinder={cachedState:{available:true,connected:true,state:'grinding',busy:true}};assert.equal(f.context.skinUpdateContext().canInstall,false);f.context.client.grinder.cachedState={available:false};
 f.context.document.querySelectorAll=()=>[{getClientRects:()=>[{}]}];f.context.getComputedStyle=()=>({visibility:'visible'});assert.equal(f.context.skinUpdateContext().canInstall,false);
});

test('opted-out shots skip telemetry metadata and identity capture',async()=>{
 const f=fixture(),dispatch=machineDispatch(f);
 dispatch.context.usageReporter.enabled=false;
 dispatch.snapshot({machine:{state:{state:'espresso'},timestamp:'2026-10-31T06:00:00.000Z'},shotState:{state:'pouring',shotId:'private-cup'},scale:{weight:0}});
 await flush();
 assert.equal(dispatch.context.runTelemetryMetadata,null);
 assert.equal(dispatch.context.runTelemetryIdentity,null);
});

test('a new shot ID refreezes telemetry machine and beans even when the idle frame was missed',async()=>{
 const f=fixture(),dispatch=machineDispatch(f),recorded=[];
 dispatch.context.cupReporter={remember:(id,options)=>{recorded.push({id,metadata:copy(options.metadata),bean:copy(options.bean)});return true},flush:async()=>{}};
 const frame=(state,id,phase,second)=>({machine:{state:{state},timestamp:'2026-10-31T06:00:'+String(second).padStart(2,'0')+'.000Z'},shotState:{state:phase,shotId:id},scale:{weight:0}});
 f.s.workflow.context.extras={thisCupBeanId:'bean-A'};f.s.ceramicBean={id:'bean-A',name:'Coffee A'};f.s.machineInfo={model:'DE1Pro',serialNumber:'machine-A'};
 dispatch.snapshot(frame('espresso','cup-A','pouring',0));await flush();assert.equal(dispatch.context.runTelemetryMetadata.machine.machine_id,'machine-A');assert.equal(dispatch.context.runTelemetryBean.name,'Coffee A');
 f.s.workflow.context.extras={thisCupBeanId:'bean-B'};f.s.ceramicBean={id:'bean-B',name:'Coffee B'};f.s.machineInfo={model:'DE1XL',serialNumber:'machine-B'};
 dispatch.snapshot(frame('espresso','cup-B','pouring',1));await flush();assert.equal(dispatch.context.runTelemetryMetadata.machine.machine_id,'machine-B');
 dispatch.snapshot(frame('idle','cup-B','stopping',2));await flush();assert.equal(recorded.length,0);
 dispatch.snapshot(frame('idle','cup-B','finished',3));await flush();assert.equal(recorded.length,1);assert.equal(recorded[0].id,'cup-B');assert.equal(recorded[0].metadata.machine.machine_id,'machine-B');assert.equal(recorded[0].bean.name,'Coffee B');
});

test('new cup identity reads machine info instead of reusing a stale cached serial',async()=>{
 const f=fixture(),dispatch=machineDispatch(f);f.s.machineInfo={model:'Old model',serialNumber:'old-machine'};
 f.client.get=async path=>path==='/machine/info'?{model:'New model',serialNumber:'new-machine',version:'1358'}:null;
 dispatch.snapshot({machine:{state:{state:'espresso'},timestamp:'2026-10-31T06:00:00.000Z'},shotState:{state:'pouring',shotId:'fresh-cup'},scale:{weight:0}});await flush();
 assert.equal(dispatch.context.runTelemetryMetadata.machine.machine_id,'new-machine');assert.equal(dispatch.context.runTelemetryMetadata.machineInfo.model,'New model');
});

for(const order of ['shot-first','machine-first','shot-reset-before-machine'])test(`cup completion persists independently of machine/UI finish ordering (${order})`,async()=>{
 const f=fixture(),dispatch=machineDispatch(f),recorded=[];
 dispatch.context.cupReporter={remember:(id,options)=>{recorded.push({id,metadata:copy(options.metadata)});return true},flush:async()=>{}};
 const machine=(state,second)=>({machine:{state:{state},timestamp:`2026-10-31T06:00:0${second}.000Z`}});
 dispatch.snapshot({...machine('espresso',0),shotState:{state:'pouring',shotId:'cup-A'}});await flush();
 if(order==='machine-first')dispatch.snapshot(machine('idle',1));
 dispatch.snapshot({shotState:{state:'finished',shotId:'cup-A'}});
 // The finished stream is authoritative even while the machine stream still
 // says espresso. It may reset to idle before that stream catches up.
 assert.equal(recorded.length,1);assert.equal(recorded[0].id,'cup-A');
 if(order==='shot-reset-before-machine')dispatch.snapshot({shotState:{state:'idle',shotId:null}});
 dispatch.snapshot(machine('idle',2));
 dispatch.snapshot({shotState:{state:'finished',shotId:'cup-A'}});
 assert.equal(recorded.length,1);
});

test('inventory remembers the finished cup once when the shot resets before idle and history is unavailable',async()=>{
 const f=fixture(),dispatch=machineDispatch(f),queued=[];
 f.s.workflow.context.extras={thisCupBeanId:'bean-1'};
 f.client.shot=async()=>{throw Object.assign(Error('not yet stored'),{status:404})};
 Object.assign(dispatch.context,{status(){},setTimeout:fn=>queueMicrotask(fn)});
 dispatch.context.rememberInventoryShot=(client,id)=>{assert.equal(client,f.client);queued.push(id)};
 vm.runInContext(productionFunction('loadFinishedShot'),dispatch.context);
 const machine=state=>({machine:{state:{state},timestamp:'2026-10-31T06:00:00.000Z'}});
 dispatch.snapshot({...machine('espresso'),shotState:{state:'pouring',shotId:'A'}});
 dispatch.snapshot({shotState:{state:'finished',shotId:'A'}});
 dispatch.snapshot({shotState:{state:'idle',shotId:null}});
 assert.deepEqual(queued,[]);
 dispatch.snapshot(machine('idle'));await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.s.finishedReadFailure?.phase,'finished');
 assert.deepEqual(queued,['A']);
 dispatch.snapshot({shotState:{state:'finished',shotId:'A'}});
 assert.deepEqual(queued,['A']);
});

test('idle before finished then reset still promotes the in-flight history read once',async()=>{
 const f=fixture(),dispatch=machineDispatch(f),reads=[];
 const shot={id:'shot-new',annotations:{}};
 f.client.shot=async id=>{
  reads.push(id);
  if(reads.length<=4)throw Object.assign(Error('history not ready'),{status:404});
  return shot;
 };
 Object.assign(dispatch.context,{status(){},syncFinishedInventory(){},setTimeout:fn=>queueMicrotask(fn)});
 vm.runInContext(productionFunction('loadFinishedShot'),dispatch.context);
 dispatch('espresso');dispatch('idle');
 const id=shot.id;
 dispatch.snapshot({shotState:{state:'finished',shotId:id}});
 dispatch.snapshot({shotState:{state:'idle',shotId:null}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.s.loadedFinishedId,id);assert.equal(f.s.lastShot?.id,id);
 dispatch('idle');assert.deepEqual(reads,Array(5).fill(id));
});

test('a physical stop without a shot ID reaches tasting without claiming the prior record',()=>{
 const f=fixture(),dispatch=machineDispatch(f);
 f.s.lastShot={id:'previous',annotations:{espressoNotes:'earlier cup'}};
 const machine=(state,second)=>({machine:{state:{state},timestamp:`2026-10-31T06:00:0${second}.000Z`}});
 dispatch.snapshot({...machine('espresso',0),shotState:{state:'pouring'}});
 dispatch.snapshot({...machine('idle',1),shotState:{state:'idle'}});
 assert.equal(f.s.mode,'finished');assert.equal(f.s.runId,null);
 assert.ok(f.get('ceramicRetryInventory').hidden);assert.ok(f.get('ceramicSaveTaste').disabled);
 assert.equal(f.get('ceramicNote').value,'');assert.equal(f.s.inventorySync,undefined);
});
test('a preceding cup finish cannot be attached to a new run after runId is cleared',async()=>{
 const f=fixture(),dispatch=machineDispatch(f),recorded=[];
 dispatch.context.cupReporter={remember:id=>{recorded.push(id);return true},flush:async()=>{}};
 const machine=(state,second)=>({machine:{state:{state},timestamp:`2026-10-31T06:00:0${second}.000Z`}});
 dispatch.snapshot({...machine('espresso',0),shotState:{state:'pouring',shotId:'cup-A'}});
 dispatch.snapshot({shotState:{state:'finished',shotId:'cup-A'}});
 dispatch.snapshot(machine('idle',1));
 f.s.runId=null;
 dispatch.snapshot(machine('espresso',2));assert.equal(f.s.runId,null);
 dispatch.snapshot({shotState:{state:'finished',shotId:'cup-A'}});assert.deepEqual(recorded,['cup-A']);
 dispatch.snapshot({shotState:{state:'pouring',shotId:'cup-B'}});
 dispatch.snapshot({shotState:{state:'finished',shotId:'cup-A'}});assert.deepEqual(recorded,['cup-A']);
 dispatch.snapshot({shotState:{state:'finished',shotId:'cup-B'}});
 dispatch.snapshot(machine('idle',3));assert.deepEqual(recorded,['cup-A','cup-B']);
});

test('local cup persistence gates skin installation through busy while native network outbox does not',()=>{
 const f=appFixture(['skinUpdateContext']);f.context.location={href:'http://localhost:25123/'};f.context.dirty=()=>false;f.context.hotWaterDirty=()=>false;f.context.window.ceramicUI={canAutoUpdate:()=>true};
 f.context.cupReporter={hasPendingLocal:true};assert.equal(f.context.skinUpdateContext().busy,true);assert.equal(f.context.skinUpdateContext().canInstall,true);
 f.context.cupReporter={hasPendingLocal:false};assert.equal(f.context.skinUpdateContext().busy,false);assert.equal(f.context.skinUpdateContext().canInstall,true);
});

test('pairing help notice re-translates on language switch and clears when auto-update turns off',()=>{
 const f=appFixture(['renderSkinUpdateSetting','skinUpdateContext']);
 f.context.location={href:'http://localhost:25123/'};
 f.context.window.__DECENT_HOST__={app:'decent.app',platform:'android'};
 f.context.isUsageEnvironment=()=>true;
 f.context.SKIN_VERSION='0.2.44';
 f.context.dirty=()=>false;f.context.hotWaterDirty=()=>false;f.context.window.ceramicUI={canAutoUpdate:()=>true};
 f.context.t=key=>`${f.s.language}:${key}`;
 let enabled=true;
 f.context.skinUpdater={get status(){return {phase:'waiting',enabled,chinaMirror:true};}};
 f.s.language='zh';f.s.skinPairNotice='updatePairHint';
 f.context.renderSkinUpdateSetting();
 assert.equal(f.context.$('skinUpdatePair').hidden,false);
 assert.equal(f.context.$('skinPairHelp').hidden,false);
 assert.equal(f.context.$('skinPairHelp').textContent,'zh:updatePairHint');
 f.s.language='en';
 f.context.renderSkinUpdateSetting();
 assert.equal(f.context.$('skinPairHelp').textContent,'en:updatePairHint');
 enabled=false;
 f.context.renderSkinUpdateSetting();
 assert.equal(f.context.$('skinUpdatePair').hidden,true);
 assert.equal(f.context.$('skinPairHelp').hidden,true);
 assert.equal(f.context.$('skinPairHelp').textContent,'');
 assert.equal(f.s.skinPairNotice,null);
});

test('timeline drops stale samples on disconnect, stream loss and primary handoff',()=>{
 const f=appFixture(['alignedScale']), owner=f.context.client;
 owner.lastPrimaryScaleId='A';
 owner.connection={scaleConnected:true,scaleStreamConnected:true,scaleStale:false};
 const t=Date.parse('2026-12-01T00:00:00Z');
 const at=(ms,weight)=>({timestamp:new Date(t+ms).toISOString(),weight,weightFlow:2});
 assert.equal(f.context.alignedScale(at(0,16),t).weight,16);
 owner.connection.scaleConnected=false;
 assert.equal(f.context.alignedScale(null,t+5),null);
 owner.connection.scaleConnected=true;
 assert.equal(f.context.alignedScale(at(30,11),t+20),null);
 assert.equal(f.context.alignedScale(at(30,11),t+40).weight,11);
 owner.lastPrimaryScaleId='B';
 assert.equal(f.context.alignedScale(at(80,25),t+50),null);
 owner.connection.scaleStreamConnected=false;
 assert.equal(f.context.alignedScale(at(80,25),t+90),null);
 owner.connection.scaleStreamConnected=true;
 assert.equal(f.context.alignedScale(at(105,23),t+100),null);
 owner.connection.scaleStale=true;
 assert.equal(f.context.alignedScale(at(105,23),t+110),null);
 assert.equal(f.s.scaleSamples.length,0);
});

test('only a previously idle grinder can disconnect without blocking updates',()=>{
 const f=appFixture(['skinUpdateContext','renderDevicesAndAmbient','scheduleAmbientRotation']);
 Object.assign(f.context,{location:{href:'http://localhost:25123/'},dirty:()=>false,renderScaleTimer(){}});
 f.context.window.ceramicUI={canAutoUpdate:()=>true};
 const grinder=f.context.client.grinder={};
 function report(patch){
   grinder.cachedState={available:true,connected:true,state:'idle',deviceId:'A',observation:'ready',busy:false,...patch};
   f.context.renderDevicesAndAmbient();
   return f.context.skinUpdateContext().canInstall;
 }
 const absent={available:false,connected:false,state:'unavailable',observation:'unavailable',observationReason:'plugin_missing'};
 const disconnected={connected:false,state:'unknown',observation:'unknown',observationReason:'device_disconnected'};
 assert.equal(report(absent),true);
 assert.equal(report({}),true);
 assert.equal(report(disconnected),true);
 assert.equal(report({...disconnected,deviceId:'B'}),false);
 assert.equal(report({...disconnected,observationReason:'read_failed'}),false);
 assert.equal(report({state:'grinding',busy:true}),false);
 assert.equal(report(absent),false);
 assert.equal(report(disconnected),false);
 assert.equal(report({}),true);
 assert.equal(report({phase:'adjusting',state:'unknown',observation:'unknown'}),false);
 assert.equal(report(absent),false);
});

test('failed motion panel mount can retry, success keeps Stop above overlays and Back is respected',()=>{
 const f=appFixture(['renderDevicesAndAmbient','scheduleAmbientRotation']);
 f.context.store={get:(_key,fallback)=>fallback};f.context.renderScaleTimer=()=>{};
 const host=f.get('grinderHost');let attempts=0;
 f.s.snapshot.machine.state.state='sleeping';
 f.context.client.grinder={cachedState:{connected:true,state:'grinding',observation:'ready',busy:true}};
 const render=f.context.renderDevicesAndAmbient;
 f.context.window.thisCupGrinderPanel={openProtection(){if(++attempts===1)return;render();host.childElementCount=1;},closeProtection(){}};
 render();assert.equal(f.s.grinderProtectionShown,false);
 render();assert.equal(attempts,2);assert.equal(host.classList.contains('protect-motion'),true);
 host.childElementCount=0;render();assert.equal(attempts,2);
 f.context.client.grinder.cachedState={connected:true,state:'idle',observation:'ready'};
 render();assert.equal(host.classList.contains('protect-motion'),false);
});

test('a new known shot without idle starts a separate trace and recipe',()=>{
 const f=fixture(), send=machineDispatch(f);
 send('espresso');
 f.s.trace.push({time:19,weight:45});
 f.s.workflow.profile.title='Second';
 send.snapshot({machine:{state:{state:'espresso'},timestamp:'2026-10-31T06:01:00.000Z'},shotState:{state:'pouring',shotId:'second'}});
 assert.equal(f.s.runId,'second');
 assert.equal(f.s.runWorkflow.profile.title,'Second');
 assert.equal(f.s.runOriginKnown,false);
 assert.ok(!f.s.trace.some(x=>x.weight===45));
});
test('switching servers during a favorite read cannot write either store',async()=>{
 const pending=deferred(),writes=[];
 const s={favorites:[]};
 const c=vm.createContext({s,client:{get:()=>pending.promise,post:()=>writes.push('A')},toast(){},explainError:String});
 vm.runInContext(productionFunction('toggleFavorite'),c);
 const op=c.toggleFavorite('extra');
 c.client={post:()=>writes.push('B')};pending.resolve(['a']);await op;
 assert.deepEqual(writes,[]);assert.deepEqual(s.favorites,[]);
});
test('unchanged history readback cannot confirm a new rating or send an event',async()=>{
 const d=dom(),shot={id:'one',annotations:{espressoNotes:'old'}}, events=[],messages=[];
 d.get('tastingNotes').value='new';
 const c=vm.createContext({s:{selectedShot:shot},$:d.get,enc:encodeURIComponent,t:x=>x,client:{shot:async()=>copy(shot),put:async()=>{}},
  toast:(...args)=>messages.push(args),explainError:String,cupReporter:{enqueue:async()=>events.push(1)},renderShotDetail(){}});
 vm.runInContext(productionFunction('saveReview'),c);
 await c.saveReview();
 assert.deepEqual(events,[]);assert.equal(messages[0][1],true);
 assert.equal(d.get('tastingNotes').value,'new');assert.equal(d.get('saveReview').disabled,false);
});
function pendingHistoryReview(){
 const d=dom(),write=deferred(),read=deferred(),events=[],messages=[],renders=[],writes=[],reads=[];
 const shot={id:'A/1',annotations:{espressoNotes:'old',enjoyment:4}},s={selectedShot:shot,historySequence:1};
 const saved={id:shot.id,annotations:{espressoNotes:'new',enjoyment:8}};
 d.get('tastingNotes').value='new';d.get('enjoyment').value='8';d.get('enjoyment').dataset.touched='true';
 const client={
  async shot(id){reads.push(id);if(id==='B')return {id,annotations:{espressoNotes:'B notes'}};return writes.length?read.promise:copy(shot)},
  async put(path,body){writes.push([path,copy(body)]);await write.promise}
 };
 const c=vm.createContext({s,client,$:d.get,enc:encodeURIComponent,t:x=>x,explainError:String,toast:(...args)=>messages.push(args),
  renderHistoryList(){},renderShotDetail(){renders.push(s.selectedShot.id);d.get('tastingNotes').value=s.selectedShot.annotations.espressoNotes},
  cupReporter:{enqueue:async(row,options)=>events.push([row,options.type,options.client])}});
 vm.runInContext(['saveReview','selectShot'].map(productionFunction).join('\n'),c);
 return {c,s,d,client,write,read,events,messages,renders,writes,reads,saved,job:c.saveReview()};
}

test('user navigation cannot cancel the pre-read of a review save',async()=>{
 const f=pendingHistoryReview();
 vm.runInContext(productionFunction('leaveHistory'),f.c);
 f.c.leaveHistory(()=>assert.fail('Cannot navigate during save'));
 await flush();assert.equal(f.writes.length,1);
 f.write.resolve();await flush();f.read.resolve(f.saved);await f.job;
 let navigated=false;f.c.leaveHistory(()=>{navigated=true});assert.ok(navigated);
 assert.equal(f.writes[0][0],'/shots/A%2F1');
});
test('history draft is discarded only after confirmation for the same cup',()=>{
 const f=appFixture(['leaveHistory']);f.s.modal='historyDialog';
 let confirm,moved=0;
 f.context.window.ceramicUI={confirmHistoryDiscard:fn=>{confirm=fn}};
 f.s.selectedShot={id:'a',annotations:{espressoNotes:'note',enjoyment:4}};
 f.get('tastingNotes').value='note';const score=f.get('enjoyment');score.value='7';score.dataset.touched='true';
 f.context.leaveHistory(()=>moved++);assert.equal(moved,0);
 f.s.selectedShot={id:'b'};confirm();assert.equal(moved,0);
 f.context.leaveHistory(()=>moved++);assert.equal(moved,0);confirm();assert.equal(moved,1);
});
test('a screen-initiated rinse closes settings before the command and accepts stop',async()=>{
 const f=appFixture(['sendCommand']);f.s.modal='settingsDialog';
 Object.assign(f.context,{connected:()=>true,canStartFromScreen:()=>true,closeDialog(){f.s.modal=null}});
 const sent=[],pending=deferred();
 f.context.client.command=async action=>{sent.push([action,f.s.modal]);if(action==='flush')await pending.promise};
 const job=f.context.sendCommand('flush');
 await f.context.sendCommand('stop');pending.resolve();await job;
 assert.deepEqual(sent,[['flush',null],['stop',null]]);assert.equal(f.s.awaiting,null);
});
test('closing history during review defers updates through readback, including on error',async()=>{
 for(const fail of [true,false]){
  const f=pendingHistoryReview();await flush();
  Object.assign(f.c,{document:f.d.document,location:{href:'http://localhost:25123/'},window:{ceramicUI:{canAutoUpdate:()=>true}},machineState:()=> 'idle',running:()=>false,dirty:()=>false,hotWaterDirty:()=>false});
  vm.runInContext(productionFunction('skinUpdateContext'),f.c);
  f.s.modal=null;f.s.historySequence++;
  const deferred=()=>{const x=f.c.skinUpdateContext();return Boolean(x.busy||!x.canInstall)};
  assert.equal(deferred(),true);
  f.write.resolve();await flush();assert.equal(deferred(),true);
  if(fail)f.read.reject(Error('offline'));else f.read.resolve(f.saved);
  await f.job;assert.equal(deferred(),false);assert.equal(f.events.length,fail?0:1);
 }
});
for(const phase of ['write','readback'])test('same server reconnect preserves a verified review during '+phase,async()=>{
 const f=pendingHistoryReview();f.client.baseUrl='http://localhost:8080';await flush();
 if(phase==='readback'){f.write.resolve();await flush()}
 f.c.client={baseUrl:f.client.baseUrl,shot:async()=>f.saved};
 f.write.resolve();f.read.resolve(f.saved);await f.job;
 assert.equal(f.writes.length,1);assert.deepEqual(f.events,[[f.saved,'assessment_saved',f.c.client]]);
 assert.deepEqual(f.messages,[]);assert.deepEqual(f.renders,[]);
});
test('leaving during the initial history check still cancels the unsubmitted write',async()=>{
 const f=pendingHistoryReview();await f.c.selectShot('B');
 f.write.resolve();f.read.resolve(f.saved);await f.job;
 assert.deepEqual(f.writes,[]);assert.deepEqual(f.events,[]);assert.deepEqual(f.messages,[]);assert.equal(f.s.selectedShot.id,'B');
});
for(const view of ['same shot','other shot','closed'])test(`confirmed history review is queued once for the original shot (${view})`,async()=>{
 const f=pendingHistoryReview();await flush();
 assert.deepEqual(f.writes,[['/shots/A%2F1',{annotations:f.saved.annotations}]]);
 if(view==='other shot'){await f.c.selectShot('B');f.d.get('tastingNotes').value='B draft'}
 if(view==='closed')f.s.historySequence++;
 f.write.resolve();f.read.resolve(f.saved);await f.job;
 assert.deepEqual(f.reads,view==='other shot'?['A/1','B','A/1']:['A/1','A/1']);
 assert.deepEqual(f.events,[[f.saved,'assessment_saved',f.client]]);
 assert.deepEqual(f.messages,view==='same shot'?[['ratingSaved']]:[]);
 assert.deepEqual(f.renders,view==='closed'?[]:[view==='other shot'?'B':'A/1']);
 if(view==='other shot'){assert.equal(f.s.selectedShot.id,'B');assert.equal(f.d.get('tastingNotes').value,'B draft')}
 if(view==='same shot')assert.equal(f.s.selectedShot,f.saved);
});
for(const mismatch of ['id','espressoNotes','enjoyment','offline'])test(`unconfirmed history review after selection is not reported (${mismatch})`,async()=>{
 const f=pendingHistoryReview();await flush();f.write.resolve();await flush();
 assert.deepEqual(f.reads,['A/1','A/1']);await f.c.selectShot('B');
 if(mismatch==='offline')f.read.reject(Error('offline'));
 else{
  if(mismatch==='id')f.saved.id='B';else f.saved.annotations[mismatch]=null;
  f.read.resolve(f.saved);
 }
 await f.job;
 assert.deepEqual(f.events,[]);assert.deepEqual(f.messages,[]);assert.deepEqual(f.renders,['B']);assert.equal(f.s.selectedShot.id,'B');
});
for(const phase of ['write','readback'])test(`changing servers during history ${phase} never reports the previous server's review`,async()=>{
 const f=pendingHistoryReview();await flush();assert.equal(f.writes.length,1);
 if(phase==='readback'){f.write.resolve();await flush()}
 const newReads=[];f.c.client={shot:async id=>{newReads.push(id);return f.saved}};
 f.write.resolve();f.read.resolve(f.saved);await f.job;
 assert.deepEqual(newReads,[]);assert.deepEqual(f.reads,phase==='write'?['A/1']:['A/1','A/1']);
 assert.deepEqual(f.events,[]);assert.deepEqual(f.messages,[]);assert.deepEqual(f.renders,[]);
});
test('reconnect drops old loading indicators, and a different address drops device context',async()=>{
 for(const same of [true,false]){
  const d=dom(),s={baseUrl:'http://a.invalid',scaleBusy:true,scaleTimerBusy:true,loadingFinishedId:'one',workflow:{},machineInfo:{GHC:false},info:{old:true},settings:{old:true},connectSequence:0};
  d.get('scalePanelMessage').textContent='loading';
  const c=vm.createContext({s,$:d.get,URL,window:{},displayManager:null,client:{close(){}},render(){},status(){},explainError:String,
   DecaidClient:class{constructor(){throw Error('offline')}},dirty:()=>false,hotWaterDirty:()=>false});
  vm.runInContext(['setScalePanelMessage','connect'].map(productionFunction).join('\n'),c);
  await c.connect(same?s.baseUrl:'http://b.invalid');
  assert.equal(s.loadingFinishedId,null);assert.equal(d.get('scalePanelMessage').textContent,'');
  assert.equal(Boolean(s.workflow),same);assert.equal(Boolean(s.machineInfo),same);assert.equal(Boolean(s.info),same);
 }
});

test('late machine identity reaches screen start and stale info cannot cross handoff',async()=>{
 const {DecaidClient}=await import('../client.js');
 const f=fixture(),dispatch=machineDispatch(f),c=new DecaidClient('http://fixture.invalid');
 const reads=[];
 c.snapshot.machine=f.s.snapshot.machine;c.closed=false;c.emit=()=>dispatch.snapshot({...c.snapshot});
 c.get=path=>path==='/machine/info'?new Promise(resolve=>reads.push(resolve)):Promise.resolve({});
 const devices=id=>{c.setDevices(id?[{id,type:'machine',state:'connected'}]:[]);c.emit()};
 const canStart=vm.runInContext(appSource.match(/const canStartFromScreen = (.*);/)[1],dispatch.context);
 devices(null);devices('A');assert.equal(canStart(),false);
 devices('B');reads[1]({model:'B',GHC:false});await flush();assert.equal(canStart(),true);
 reads[0]({model:'A',GHC:true});await flush();assert.equal(canStart(),true);
 devices(null);assert.equal(canStart(),false);
 devices('B');reads[2]({model:'B',GHC:true});await flush();assert.equal(canStart(),false);
});

test('a user can resend a stalled stop and late failure cannot overwrite it',async()=>{
 const f=appFixture(['sendCommand']),first=deferred();let now=0,count=0;
 f.context.performance={now:()=>now};
 f.context.client.command=()=>++count===1?first.promise:Promise.resolve();
 const pending=f.context.sendCommand('stop');
 now=1100;assert.equal(count,1);
 await f.context.sendCommand('stop');assert.equal(count,2);
 first.reject(Error('late'));await pending;
 assert.equal(f.s.stopAwaiting,true);assert.equal(f.calls.some(([k])=>k==='toast'),false);
});

test('poll retries incomplete context with reads only and preserves local edits',async()=>{
 const f=appFixture(['pollWorkflow','setWorkflow']);
 vm.runInContext(appSource.slice(appSource.indexOf('async function connect(base)'),appSource.indexOf('let renderPending = false;')),f.context);
 const draft=f.s.draft;let reads=0;
 f.s.workflow=null;f.s.retryContext=true;f.s.ceramicDraftActive=true;
 Object.assign(f.context,{workflowPollClosed:false,displayManager:null,usageReporter:null,skinUpdater:null,
  store:{set(){}},loadFavorites(){},refreshHistory(){},markWorkflowConflict(){f.s.workflowConflict=true}});
 f.context.client={async loadContext(){if(!reads++)throw Error('503');return {info:{version:'1'},workflow:{profile:{title:'remote'}}}}};
 await f.context.pollWorkflow();await f.context.pollWorkflow();
 assert.equal(reads,2);assert.equal(f.s.retryContext,false);assert.equal(f.s.info.version,'1');
 assert.equal(f.s.draft,draft);assert.equal(f.s.workflowConflict,true);
});

test('clock rollback needs paced machine frames before scale and screen recover',async t=>{
 const {DecaidClient}=await import('../client.js');
 let now=10000;t.mock.method(performance,'now',()=>now);
 const c=new DecaidClient('http://fixture.invalid',{WebSocket:class{close(){}}});
 c.get=async()=>[];
 const f=fixture(),dispatch=machineDispatch(f);
 t.after(c.subscribe(s=>dispatch.snapshot({...s})));
 c.setDevices([{id:'m',type:'machine',state:'connected'},{id:'s',type:'scale',state:'connected'}]);
 const send=(kind,time)=>c.sockets.get('/'+kind+'/snapshot').onmessage({data:JSON.stringify({timestamp:new Date(time).toISOString(),state:{state:'idle'},weight:time})});
 send('machine',70000);send('scale',70000);
 now+=6000;send('machine',10000);assert.equal(c.connection.stale,true);assert.equal(c.lastMachineTimestamp,70000);
 send('machine',10100);send('machine',10200);assert.equal(c.lastMachineTimestamp,70000);
 now+=1100;send('machine',11100);assert.equal(c.connection.stale,true);
 send('machine',70000);assert.equal(c.connection.stale,true);
 now+=200;send('machine',11300);send('scale',11300);
 assert.equal(c.connection.stale,false);assert.equal(Date.parse(f.s.snapshot.machine.timestamp),11300);
 assert.equal(c.snapshot.scale.weight,11300);assert.equal(c.connection.scaleStale,false);
});
