// Focused development checks. Runs the current UI functions in Node with DOM
// and API doubles; no browser, BLE, network or physical-device calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {DecaidClient} from '../client.js';
import {stageLabel} from '../stage-labels.js';

const ceramicSource=await readFile(new URL('../ceramic-ui.js',import.meta.url),'utf8');
const pitcherSource=await readFile(new URL('../steam-pitcher.js',import.meta.url),'utf8');
const appSource=await readFile(new URL('../app.js',import.meta.url),'utf8');
const copy=value=>structuredClone(value);
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

function domFixture(){
 const ids=new Map(),selectors=new Map();
 class Element extends EventTarget{
  constructor(){super();this.children=[];this.dataset={};this.style={setProperty(name,value){this[name]=value;}};this.attributes={};this.textContent='';this.value='';this.hidden=false;this.className='';this.classes=new Set();this.classList={toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)};}
  set id(value){this._id=value;ids.set(value,this);}
  get id(){return this._id;}
  setAttribute(name,value){this.attributes[name]=String(value);}
  append(...items){for(const item of items){item.parentElement=this;this.children.push(item);}}
  before(){}after(){}focus(){}remove(){this.removed=true;}
  querySelector(selector){this.selectors??=new Map();if(!this.selectors.has(selector))this.selectors.set(selector,new Element());return this.selectors.get(selector);}
  querySelectorAll(selector){if(selector==='small')return this.small??=(Array.from({length:2},()=>new Element()));return [];}
 }
 const get=id=>{if(!ids.has(id)){const el=new Element();el.id=id;el.parentElement=new Element();ids.set(id,el);}return ids.get(id);};
 const likes=['like','neutral','dislike'].map(value=>{const el=new Element();el.dataset.ceramicLike=value;return el;});
 const clears=['acid','sweet','bitter'].map(value=>{const el=new Element();el.dataset.ceramicClear=value;selectors.set(`[data-ceramic-clear="${value}"]`,el);return el;});
 const document={body:new Element(),activeElement:new Element(),createElement:()=>new Element(),getElementById:get,
  querySelector(selector){if(selector==='.ceramic-tools')return null;if(selector==='.ceramic-message')return document.body.children.find(el=>el.className.includes('ceramic-message')&&!el.removed)||null;if(!selectors.has(selector))selectors.set(selector,new Element());return selectors.get(selector);},
  querySelectorAll(selector){if(selector==='[data-ceramic-like]')return likes;if(selector.includes('.ceramic-sensory input'))return [...likes,...clears];if(selector==='.overlay')return [...ids.values()].filter(el=>el.id.endsWith('Dialog'));return [];}};
 return {document,get,likes};
}

function ceramicFixture({language='zh',stored=null,sessionStorage={getItem(){return null},setItem(){},removeItem(){}}}={}){
 const dom=domFixture(),calls=[],notices=[],storage=new Map(),nativeShot={id:'shot-1',annotations:{espressoNotes:'',enjoyment:null}};
 if(stored)storage.set('/store/thiscup/tasting-shot-1',copy(stored));
 const workflow={id:'current-workflow',profile:{title:'Current profile',target_weight:40,steps:[{temperature:93}]},context:{targetDoseWeight:18,targetYield:40,coffeeName:'Current bean'},steamSettings:{duration:40}};
 const runWorkflow={profile:{title:'甜甜萃',target_weight:56,steps:[{temperature:92}]},context:{targetDoseWeight:16,targetYield:56,coffeeName:'Old shot bean'}};
 const state={language,mode:'finished',workflow:copy(workflow),draft:copy(workflow),runWorkflow:copy(runWorkflow),runId:'shot-1',modal:null,
  connection:{connected:true,stale:false,machineConnected:true,scaleStale:false,scaleConnected:true},snapshot:{machine:{groupTemperature:92},scale:{weight:56,weightFlow:1.5}},trace:[{time:34,weight:56}],lastShot:{id:'shot-1'},stopWeight:56};
 const client={
  async exclusive(fn){if(this.writeBusy)throw Error("write busy");this.writeBusy=true;try{return await fn()}finally{this.writeBusy=false}},
  async requireIdle(){if(api.machineState()!=="idle"||api.running())throw Error("not idle");return {state:{state:"idle"}}},
  async get(path){calls.push(['get',path]);return path==='/workflow'?copy(state.workflow):copy(storage.get(path)??null);},
  async post(path,payload){calls.push(['post',path,copy(payload)]);storage.set(path,copy(payload));},
  async put(path,payload){calls.push(['put',path,copy(payload)]);nativeShot.annotations={...nativeShot.annotations,...copy(payload.annotations)};},
  async shot(id){calls.push(['shot',id]);return copy(nativeShot);},
  async saveWorkflow(recipe,expected){calls.push(['saveWorkflow',copy(recipe),copy(expected)]);return {...copy(expected),...copy(recipe)};}
 };
 let ui,beansOptions,flavorOptions,flavorHandle;
 const api={state,client,running:()=>false,editable:()=>true,machineState:()=> 'idle',canStart:()=>false,
  render:()=>ui?.render(),notice:(...args)=>notices.push(args),shotYield:()=>56,
  viewOf:w=>({name:w?.profile?.title,dose:w?.context?.targetDoseWeight,target:w?.context?.targetYield,temperature:w?.profile?.steps?.[0]?.temperature}),
  setWorkflow:w=>{state.workflow=copy(w);state.draft=copy(w);},updateAux:w=>{state.workflow=copy(w);},
  openDialog:id=>{state.modal=id;api.render();},closeDialog:()=>{ui.beforeClose(state.modal);state.modal=null;api.render();},
  openProfiles:()=>calls.push(['openProfiles']),command:action=>calls.push(['command',action])};
 const context=vm.createContext({openFlavorWheel:options=>{flavorOptions=options;flavorHandle={closed:false,close(){flavorHandle.closed=true;options.onClose()}};return flavorHandle;},stageLabel,document:dom.document,structuredClone,guardDismissClick(){},location:{search:"?api=fixture"},sessionStorage,paintGauge(){},setGroupHeadHint(){},mountBeans:(_host,options)=>{beansOptions=options;},mountProfileEditor(_host,options){api.editor=options}});
 vm.runInContext(pitcherSource.replace(/export function /g,'function '),context);
 vm.runInContext(ceramicSource.replace(/^import .*;\n/gm,'').replace('export function mountCeramic','function mountCeramic'),context);
 ui=context.mountCeramic(api);
 return {...dom,state,api,ui,calls,notices,storage,nativeShot,get beansOptions(){return beansOptions;},get flavorOptions(){return flavorOptions;},get flavorHandle(){return flavorHandle;}};
}

test('tweak a finished shot is draft-only, and Cancel restores the old draft and screen',async()=>{
 const f=ceramicFixture();await flush();const before=copy({draft:f.state.draft,workflow:f.state.workflow,mode:f.state.mode});
 f.get('ceramicTweak').onclick();await flush();
 assert.equal(f.state.modal,'ceramicAdjustDialog');assert.equal(f.state.mode,'ready');assert.equal(f.state.draft.profile.title,'甜甜萃');
 assert.equal(f.calls.some(call=>call[0]==='saveWorkflow'||call[0]==='command'||call[1]==='/workflow'),false);
 f.state.draft.context.targetYield=60;f.state.draft.profile.steps[0].temperature=91;
 f.api.closeDialog();
 assert.deepEqual(f.state.draft,before.draft);assert.deepEqual(f.state.workflow,before.workflow);assert.equal(f.state.mode,before.mode);
 assert.equal(f.calls.some(call=>['saveWorkflow','post','put','command'].includes(call[0])),false);
});

test('a confirmed tweak is not reverted by the dialog close hook',async()=>{
 const f=ceramicFixture();await flush();f.get('ceramicTweak').onclick();await flush();
 f.state.draft.context.targetYield=60;const confirmed=copy(f.state.draft);
 // setWorkflow is the already-confirmed application callback; this check is
 // only for the ceramic page's commit-versus-cancel close behavior.
 f.api.setWorkflow(confirmed);f.ui.draftApplied();
 assert.equal(f.state.modal,null);assert.equal(f.state.mode,'ready');assert.deepEqual(f.state.draft,confirmed);
});

for(const language of ['zh','en'])test(`unlink tasting bean stays unlinked on render and reload (${language})`,async()=>{
 const f=ceramicFixture({language});await flush();f.ui.render();assert.equal(f.get('ceramicBeanName').textContent,'Old shot bean');
 f.get('ceramicBeans').onclick();await f.beansOptions.onSelect(null);
 const emptyLabel=language==='zh'?'关联咖啡豆 ＋':'Add coffee ＋';
 assert.equal(f.get('ceramicBeanName').textContent,emptyLabel);assert(f.get('ceramicBeans').classes.has('unlinked'));
 assert.equal(await f.get('ceramicSaveTaste').onclick(),true);
 const stored=f.storage.get('/store/thiscup/tasting-shot-1');assert.equal(stored.bean,null);
 assert.equal(f.calls.some(call=>call[0]==='saveWorkflow'),false);
 const reopened=ceramicFixture({language,stored});await flush();reopened.ui.render();
 assert.equal(reopened.get('ceramicBeanName').textContent,emptyLabel);
});

test('tasting choices store native 10/5/0 and clearing a choice writes explicit null',async()=>{
 const f=ceramicFixture({language:'en'});await flush();
 assert.deepEqual(f.likes.map(button=>button.textContent),['Loved it','Okay','Not for me']);
 for(const [index,value] of [[0,10],[1,5],[2,0]]){
  f.likes[index].onclick();assert.equal(await f.get('ceramicSaveTaste').onclick(),true);
  assert.equal(f.nativeShot.annotations.enjoyment,value);assert.equal(f.get('ceramicSaveTaste').disabled,true);
 }
 f.likes[2].onclick();assert.equal(await f.get('ceramicSaveTaste').onclick(),true);
 const write=f.calls.filter(call=>call[0]==='put').at(-1)[2];
 assert(Object.hasOwn(write.annotations,'enjoyment'));assert.equal(write.annotations.enjoyment,null);
 assert.equal(f.nativeShot.annotations.enjoyment,null);assert.equal(f.storage.get('/store/thiscup/tasting-shot-1').like,null);
});

test('tasting save does not claim success if native history keeps an old score',async()=>{
 const f=ceramicFixture();await flush();f.nativeShot.annotations.enjoyment=7;
 f.api.client.put=async(path,payload)=>{f.calls.push(['put',path,copy(payload)]);};
 f.likes[0].onclick();assert.equal(await f.get('ceramicSaveTaste').onclick(),false);
 assert.equal(f.notices.some(([message])=>message==='评价已保存'),false);assert.equal(f.get('ceramicSaveTaste').disabled,false);
});

test('Change profile opens the picker without applying a workflow or starting the machine',async()=>{
 const f=ceramicFixture();await flush();f.get('ceramicChangeProfile').onclick();
 assert.deepEqual(f.calls.filter(call=>!['get','shot'].includes(call[0])),[['openProfiles']]);
});

// Extract complete top-level declarations, retaining the production bodies.
function appFunction(name){
 const declarations=[...appSource.matchAll(/^(?:async )?function (\w+)\(/gm)],at=declarations.findIndex(match=>match[1]===name);
 assert(at>=0,`Missing production function ${name}`);
 return appSource.slice(declarations[at].index,declarations[at+1]?.index??appSource.length);
}
function scaleFixture(){
 const dom=domFixture(),calls=[],errors=[],reads=[],writes=[],timers=[],renders=[];
 const state={modal:null,language:'en',scalePanelSequence:0,scaleBusy:false,devices:[{id:'baseline',type:'scale',state:'connected'}],settings:{baseline:true}};
 const client=Object.assign(new DecaidClient('http://fixture.invalid',{fetch:()=>{throw Error('Unexpected network request')}}),{get(path){const task=deferred();calls.push(['get',path]);reads.push({path,...task});return task.promise;},put(path,payload){const task=deferred();calls.push(['put',path,copy(payload)]);writes.push({path,...task});return task.promise;}});
 client.scanDevices=async()=>{client.setDevices(['scale-a','old-scale'].map(disconnectedScale));return client.snapshot.devices;};
 client.requireIdle=async()=>({state:{state:'idle'}});
 client.connection.deviceStreamConnected=true;
 client.request=(method,path,payload,timeout)=>{assert.equal(method,'PUT');assert.equal(timeout,35000);return client.put(path,payload)};
 const context=vm.createContext({document:dom.document,$:dom.get,s:state,client,window:{ceramicUI:{error:(...args)=>errors.push(args)}},
  render(){renders.push(['app',state.modal]);},renderDevicesAndAmbient(){renders.push(['devices',state.modal]);},renderScalePanel(){renders.push(['scale',state.modal]);dom.get('scanScales').disabled=!!state.scaleBusy;context.renderScaleNativeStatus();},running:()=>false,toast:()=>{},t:key=>key,explainError:error=>error.message,
  requestAnimationFrame(){},setTimeout(fn,delay){timers.push({fn,delay});return timers.length;}});
 vm.runInContext(['openDialog','closeDialog','scaleIsConnecting','setScalePanelMessage','renderScaleNativeStatus','openScales','scanScales','connectScale','scaleTimer'].map(appFunction).join('\n'),context);
 return {...dom,state,client,context,calls,errors,reads,writes,timers,renders};
}
const connectedScale=id=>({id,type:'scale',state:'connected'});
const disconnectedScale=id=>({id,type:'scale',state:'disconnected',available:true});
function resolveOpen(f,index,devices,settings={}){f.reads[index].resolve(devices);f.reads[index+1].resolve(settings);}

test('closing the scale panel before its initial reads finish prevents auto-connect and stale updates',async()=>{
 const f=scaleFixture(),before=copy({devices:f.state.devices,settings:f.state.settings});
 const pending=f.context.openScales();assert.equal(f.reads.length,2);f.context.closeDialog();
 resolveOpen(f,0,[disconnectedScale('old-scale')],{old:true});await pending;
 assert.equal(f.state.modal,null);assert.deepEqual({devices:f.state.devices,settings:f.state.settings},before);
 assert.equal(f.writes.length,0);assert.equal(f.errors.length,0);
});

test('reopening the scale panel ignores the previous session when reads finish out of order',async()=>{
 const f=scaleFixture(),first=f.context.openScales();f.context.closeDialog();const second=f.context.openScales();
 resolveOpen(f,2,[connectedScale('new-scale')],{new:true});await second;
 resolveOpen(f,0,[disconnectedScale('old-scale')],{old:true});await first;
 assert.equal(f.state.modal,'scaleDialog');assert.deepEqual(f.state.devices,[connectedScale('new-scale')]);assert.deepEqual(f.state.settings,{new:true});assert.equal(f.writes.length,0);
});

test('changing the client invalidates pending scale reads',async()=>{
 const f=scaleFixture(),before=copy(f.state.devices),pending=f.context.openScales();
 f.context.client={get:()=>{throw Error('Replacement client must not be called');}};
 resolveOpen(f,0,[disconnectedScale('old-scale')]);await pending;
 assert.deepEqual(f.state.devices,before);assert.equal(f.writes.length,0);assert.equal(f.errors.length,0);
});

test('an initial scale-read failure after closing does not reopen an error prompt',async()=>{
 const f=scaleFixture(),pending=f.context.openScales();f.context.closeDialog();
 f.reads[0].reject(Error('late failure'));f.reads[1].resolve({});await pending;
 assert.equal(f.errors.length,0);assert.equal(f.get('scalePanelMessage').textContent,'');
});

test('native connecting state or auxiliary ownership prevents another UI connect request',async()=>{
 for(const [devices,status] of [
  [[{id:'other-scale',type:'scale',state:'connecting'}],null],
  [[],{phase:'connectingScale'}],
  [[{id:'scale-a',type:'scale',state:'connected',connectionRole:'auxiliary'}],null],
 ]){
  const f=scaleFixture();f.client.setDevices(devices);f.client.snapshot.deviceConnectionStatus=status;
  f.context.openDialog('scaleDialog');await f.context.connectScale('scale-a',false);
  assert.equal(f.writes.length,0);assert.equal(f.errors.length,0);
 }
});
test('closing while a scale connect command is pending suppresses follow-up reads and prompts',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const pending=f.context.connectScale('scale-a',false);await flush();
 assert.equal(f.writes.length,1);f.context.closeDialog();f.writes[0].resolve({});await pending;
 assert.equal(f.reads.length,0);assert.equal(f.errors.length,0);assert.equal(f.state.scaleBusy,false);
 assert.deepEqual(f.state.devices,[connectedScale('baseline')]);
});

test('pending native request stays busy across close and reopen, then allows the next explicit action',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const first=f.context.connectScale('scale-a',false);await flush();
 assert.equal(f.writes.length,1);f.context.closeDialog();assert.equal(f.state.scaleBusy,true);
 const reopened=f.context.openScales();resolveOpen(f,0,[disconnectedScale('scale-a'),disconnectedScale('old-scale')]);await reopened;
 assert.equal(f.get('scanScales').disabled,true);
 await f.context.connectScale('old-scale',false);assert.equal(f.writes.length,1);
 f.writes[0].resolve({});await first;assert.equal(f.state.scaleBusy,false);assert.equal(f.reads.length,2);
 assert.equal(f.get('scanScales').disabled,false);
 const next=f.context.connectScale('old-scale',false);await flush();assert.equal(f.writes.length,2);
 f.writes[1].resolve({});await flush();f.reads[2].resolve([connectedScale('old-scale')]);await next;
 assert.equal(f.state.scaleBusy,false);assert.equal(f.errors.length,0);
});

test('a scan completing after panel reopen unlocks the current panel without another scan',async()=>{
 const f=scaleFixture(),scan=deferred();let scans=0;f.client.scanDevices=()=>{scans++;return scan.promise;};
 f.context.openDialog('scaleDialog');const pending=f.context.scanScales();assert.equal(f.state.scaleBusy,true);
 f.context.closeDialog();const reopened=f.context.openScales();resolveOpen(f,0,[disconnectedScale('scale-a')]);await reopened;
 assert.equal(f.get('scanScales').disabled,true);scan.resolve([disconnectedScale('scale-a')]);await pending;
 assert.equal(f.state.scaleBusy,false);assert.equal(f.get('scanScales').disabled,false);assert.equal(scans,1);
 assert.equal(f.get('scalePanelMessage').textContent,'scanDone');assert.equal(f.writes.length,0);
});

for(const outcome of ['success','failure'])test(`a scan ${outcome} while hidden replaces loading before the panel is reopened`,async()=>{
 const f=scaleFixture(),scan=deferred();let scans=0;f.client.scanDevices=()=>{scans++;return scan.promise;};
 f.context.openDialog('scaleDialog');const pending=f.context.scanScales();f.context.closeDialog();
 if(outcome==='success')scan.resolve([disconnectedScale('scale-a')]);else scan.reject(Error('scan failed'));
 await pending;assert.equal(f.state.scaleBusy,false);
 const reopened=f.context.openScales();resolveOpen(f,0,[disconnectedScale('scale-a')]);await reopened;
 assert.equal(f.get('scalePanelMessage').textContent,outcome==='success'?'scanDone':'scan failed');
 assert.equal(f.get('scanScales').disabled,false);assert.equal(scans,1);assert.equal(f.writes.length,0);
});

for(const outcome of ['success','failure'])for(const timerState of ['pending','failed'])test(`scan ${outcome} cannot replace a newer ${timerState} timer notice`,async()=>{
 const f=scaleFixture(),scan=deferred();f.client.scanDevices=()=>scan.promise;
 f.state.connection={scaleConnected:true,scaleStale:false};f.context.openDialog('scaleDialog');
 const pending=f.context.scanScales(),timer=f.context.scaleTimer('start');
 if(timerState==='failed'){f.writes[0].reject(Error('same timeout'));await timer;}
 const message=f.get('scalePanelMessage').textContent;
 if(outcome==='success')scan.resolve([disconnectedScale('scale-a')]);else scan.reject(Error('same timeout'));
 await pending;assert.equal(f.state.scaleBusy,false);assert.equal(f.get('scalePanelMessage').textContent,message);
 assert.equal(f.state.scaleTimerBusy,timerState==='pending');assert.equal(f.writes.length,1);
 if(timerState==='pending'){f.writes[0].resolve({});await timer;assert.equal(f.get('scalePanelMessage').textContent,'timerCommandSent');}
});

for(const outcome of ['success','failure'])test(`old scan ${outcome} cannot affect a replacement client`,async()=>{
 const f=scaleFixture(),scan=deferred();f.client.scanDevices=()=>scan.promise;
 f.context.openDialog('scaleDialog');const pending=f.context.scanScales();
 f.context.client={baseUrl:'http://replacement.invalid'};f.state.scaleBusy=true;f.state.devices=[connectedScale('new-scale')];
 f.context.setScalePanelMessage('new host status');
 if(outcome==='success')scan.resolve([disconnectedScale('old-scale')]);else scan.reject(Error('old scan failed'));
 await pending;assert.equal(f.state.scaleBusy,true);assert.deepEqual(f.state.devices,[connectedScale('new-scale')]);
 assert.equal(f.get('scalePanelMessage').textContent,'new host status');assert.equal(f.writes.length,0);
});

test('a failed scale request is visible after reopening the same client and releases the current panel',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const pending=f.context.connectScale('scale-a',false);await flush();
 f.context.closeDialog();const reopened=f.context.openScales();resolveOpen(f,0,[disconnectedScale('scale-a')]);await reopened;
 f.writes[0].reject(Error('connection request lost'));await pending;
 assert.equal(f.get('scalePanelMessage').textContent,'connection request lost');assert.equal(f.get('scanScales').disabled,false);
 assert.equal(f.writes.length,1);assert.equal(f.state.scaleBusy,false);
});

test('an old client request completion cannot clear a newer client busy flag or status',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const pending=f.context.connectScale('scale-a',false);await flush();
 const replacement={baseUrl:'http://other-host.invalid',connection:{deviceStreamConnected:true},snapshot:{devices:[connectedScale('new-scale')]}};
 f.context.client=replacement;f.state.scaleBusy=true;f.state.devices=[connectedScale('new-scale')];f.state.scalePanelSequence++;
 f.get('scalePanelMessage').textContent='new host status';f.writes[0].resolve({});await pending;
 assert.equal(f.state.scaleBusy,true);assert.deepEqual(f.state.devices,[connectedScale('new-scale')]);
 assert.equal(f.get('scalePanelMessage').textContent,'new host status');assert.equal(f.reads.length,0);assert.equal(f.errors.length,0);
});

test('a scale connect read finishing after a reopen cannot overwrite the new session',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const connecting=f.context.connectScale('old-scale',false);await flush();
 f.writes[0].resolve({});await flush();assert.equal(f.reads.length,1);
 f.context.closeDialog();const reopened=f.context.openScales();
 resolveOpen(f,1,[connectedScale('new-scale')],{new:true});await reopened;
 f.reads[0].resolve([connectedScale('old-scale')]);await connecting;
 assert.deepEqual(f.state.devices,[connectedScale('new-scale')]);assert.deepEqual(f.state.settings,{new:true});assert.equal(f.errors.length,0);
});

test('a native disconnected readback is shown without polling or inventing a connection failure',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const pending=f.context.connectScale('scale-a',false);await flush();
 f.writes[0].resolve({});await flush();f.reads[0].resolve([disconnectedScale('scale-a')]);await pending;
 assert.equal(f.reads.length,1);assert.equal(f.writes.length,1);assert.equal(f.errors.length,0);assert.equal(f.state.scaleBusy,false);
 assert.equal(f.timers.some(timer=>timer.delay===500),false);assert.equal(f.get('scalePanelMessage').textContent,'');
 assert.match(f.get('scaleNativeStatus').textContent,/no primary scale connected/);
});

test('打开面板时只有另一台秤，或首选秤已被主动断开，均不自动连接',async()=>{
 for(const id of ['original','bookoo']){
  const f=scaleFixture();
  if(id==='original')f.client.manuallyDisconnectedScale=id;
  const opening=f.context.openScales();
  resolveOpen(f,0,[disconnectedScale(id)],{preferredScaleId:'original'});
  await opening;assert.equal(f.writes.length,0);
 }
});
test('opening the scale panel only reads native state even with one available scale',async()=>{
 const f=scaleFixture(),pending=f.context.openScales();resolveOpen(f,0,[disconnectedScale('scale-a')]);await pending;
 assert.equal(f.writes.length,0);assert.deepEqual(f.calls.map(call=>call[0]),['get','get']);
 assert.match(f.get('scaleNativeStatus').textContent,/no primary scale connected/);assert.equal(f.errors.length,0);
});

test('native 409 is read back once without an automatic retry or retry popup',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const pending=f.context.connectScale('scale-a',false);await flush();
 f.writes[0].reject(Object.assign(Error('native conflict'),{status:409}));await flush();
 f.client.snapshot.deviceConnectionStatus={phase:'connectingScale'};
 f.reads[0].resolve([{...disconnectedScale('scale-a'),state:'connecting'}]);await pending;
 assert.equal(f.writes.length,1);assert.equal(f.reads.length,1);assert.equal(f.errors.length,0);
 assert.match(f.get('scaleNativeStatus').textContent,/Decaid is connecting a scale/);
 assert.match(f.get('scalePanelMessage').textContent,/did not accept/);
});

test('native primary success clears only its own UI connection error',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');const pending=f.context.connectScale('scale-a',false);await flush();
 f.writes[0].reject(Error('connection request lost'));await pending;
 assert.equal(f.get('scalePanelMessage').textContent,'connection request lost');
 f.client.setDevices([{...connectedScale('different-scale'),name:'Different'}]);f.context.renderScaleNativeStatus();
 assert.equal(f.get('scalePanelMessage').textContent,'connection request lost');
 f.client.setDevices([{...connectedScale('scale-a'),name:'Primary'}]);f.context.renderScaleNativeStatus();
 assert.equal(f.get('scalePanelMessage').textContent,'');
 f.get('scalePanelMessage').scaleConnectionError={source:f.client.baseUrl,id:'scale-a',text:'old connection error'};
 f.get('scalePanelMessage').textContent='power setting error';f.context.renderScaleNativeStatus();
 assert.equal(f.get('scalePanelMessage').textContent,'power setting error');
});

for(const status of [500,409])test(`failed primary disconnect keeps its error while the same scale remains connected (${status})`,async()=>{
 const f=scaleFixture();f.client.setDevices([connectedScale('scale-a')]);f.context.openDialog('scaleDialog');
 const pending=f.context.connectScale('scale-a',true);await flush();
 f.writes[0].reject(Object.assign(Error('disconnect failed'),{status}));await flush();
 if(status===409)f.reads[0].resolve([connectedScale('scale-a')]);await pending;
 assert.match(f.get('scalePanelMessage').textContent,status===409?/did not accept/:/disconnect failed/);
 f.context.renderScaleNativeStatus();assert.notEqual(f.get('scalePanelMessage').textContent,'');
 f.client.setDevices([disconnectedScale('scale-a')]);f.context.renderScaleNativeStatus();
 assert.equal(f.get('scalePanelMessage').textContent,'');
 assert.equal(f.writes.length,1);assert.equal(f.state.scaleBusy,false);
});

for(const status of [500,409])test(`reopening preserves an unresolved disconnect error until native disconnect (${status})`,async()=>{
 const f=scaleFixture();f.client.setDevices([connectedScale('scale-a')]);f.context.openDialog('scaleDialog');
 const pending=f.context.connectScale('scale-a',true);await flush();
 f.writes[0].reject(Object.assign(Error('disconnect failed'),{status}));await flush();
 if(status===409)f.reads[0].resolve([connectedScale('scale-a')]);await pending;
 const failure=f.get('scalePanelMessage').textContent,notice=f.get('scalePanelMessage').scaleConnectionError;
 f.context.closeDialog();const readIndex=f.reads.length,reopened=f.context.openScales();
 assert.equal(f.get('scalePanelMessage').textContent,failure);
 assert.equal(f.get('scalePanelMessage').scaleConnectionError,notice);
 resolveOpen(f,readIndex,[connectedScale('scale-a')]);await reopened;
 assert.equal(f.get('scalePanelMessage').textContent,failure);assert.equal(f.writes.length,1);
 f.client.connection.deviceStreamConnected=false;f.client.setDevices([disconnectedScale('scale-a')]);f.context.renderScaleNativeStatus();
 assert.equal(f.get('scalePanelMessage').textContent,failure,'Unconfirmed stream cannot clear the error');
 f.client.connection.deviceStreamConnected=true;f.context.renderScaleNativeStatus();
 assert.equal(f.get('scalePanelMessage').textContent,'');assert.equal(f.get('scalePanelMessage').scaleConnectionError,undefined);
});

for(const otherNotice of [false,true])test(`reopening on another service drops only the former connection notice (${otherNotice})`,async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');
 f.get('scalePanelMessage').scaleConnectionError={source:'http://old-service.invalid',id:'scale-a',disconnect:true,text:'old failure'};
 f.get('scalePanelMessage').textContent=otherNotice?'current setting failure':'old failure';
 const pending=f.context.openScales();resolveOpen(f,0,[connectedScale('scale-a')]);await pending;
 assert.equal(f.get('scalePanelMessage').textContent,otherNotice?'current setting failure':'');
 assert.equal(f.get('scalePanelMessage').scaleConnectionError,undefined);assert.equal(f.writes.length,0);
});

for(const operation of ['timer','scan','read','power','conflict-read'])test(`a ${operation} error with identical text is not cleared as an old disconnect error`,async()=>{
 const f=scaleFixture();f.client.setDevices([connectedScale('scale-a')]);f.state.connection={scaleConnected:true,scaleStale:false};f.context.openDialog('scaleDialog');
 const failure=operation==='power'?'scalePowerUnconfirmed':operation==='conflict-read'?'Decaid did not accept this request. Check the current device status.':'same timeout';
 const pending=f.context.connectScale('scale-a',true);await flush();
 f.writes[0].reject(Error(failure));await pending;
 assert(f.get('scalePanelMessage').scaleConnectionError);
 if(operation==='timer'){
  const next=f.context.scaleTimer('start');f.writes[1].reject(Error(failure));await next;
 }else if(operation==='scan'){
  f.client.scanDevices=async()=>{throw Error(failure)};await f.context.scanScales();
 }else if(operation==='read'){
  const next=f.context.openScales();f.reads[0].reject(Error(failure));f.reads[1].resolve({});await next;
 }else if(operation==='power'){
  vm.runInContext(appFunction('saveScalePower').split('\nsetupExtraPanels();')[0],f.context);
  Object.assign(f.state,{baseUrl:f.client.baseUrl,connectSequence:1});f.get('scalePowerMode').value='displayOff';
  f.client.post=async()=>{throw Object.assign(Error('settings failed'),{status:500})};await f.context.saveScalePower();
 }else{
  const next=f.context.connectScale('scale-a',true);await flush();
  f.writes[1].reject(Object.assign(Error('conflict'),{status:409}));await flush();
  f.reads[0].reject(Error(failure));await next;
 }
 assert.equal(f.get('scalePanelMessage').textContent,failure);
 assert.equal(f.get('scalePanelMessage').scaleConnectionError,undefined);
 f.client.setDevices([disconnectedScale('scale-a')]);f.context.renderScaleNativeStatus();
 assert.equal(f.get('scalePanelMessage').textContent,failure);
 assert.equal(f.writes.length,operation==='timer'||operation==='conflict-read'?2:1);
});

for(const outcome of ['success','failure'])test(`old scale timer ${outcome} cannot change the new client after a real reconnect`,async()=>{
 const f=scaleFixture();f.state.connection={scaleConnected:true,scaleStale:false};f.context.openDialog('scaleDialog');
 Object.assign(f.state,{baseUrl:f.client.baseUrl,connectSequence:0,historySequence:0});
 const first=f.context.scaleTimer('start');assert.equal(f.state.scaleTimerBusy,true);
 Object.assign(f.context,{URL,displayManager:null,dirty:()=>false,hotWaterDirty:()=>false,status(){},
  createDisplayManager:()=>({state:{},refresh(){}}),
  DecaidClient:class {constructor(baseUrl){this.baseUrl=baseUrl;this.grinder={subscribe:()=>()=>{},observe:()=>()=>{}};}
   subscribe(){}async loadContext(){throw Error('fixture context unavailable');}
   put(path){const task=deferred();f.writes.push({path,...task});return task.promise;}
  }});
 vm.runInContext(appFunction('connect'),f.context);
 await f.context.connect('http://replacement.invalid');
 assert.notEqual(f.context.client,f.client);assert.equal(f.state.scaleTimerBusy,false);
 f.state.connection={scaleConnected:true,scaleStale:false};
 const second=f.context.scaleTimer('stop');assert.equal(f.writes.length,2);assert.equal(f.state.scaleTimerBusy,true);
 f.get('scalePanelMessage').textContent='new timer request';
 if(outcome==='success')f.writes[0].resolve({});else f.writes[0].reject(Error('old timer failure'));
 await first;assert.equal(f.state.scaleTimerBusy,true);assert.equal(f.get('scalePanelMessage').textContent,'new timer request');
 f.writes[1].resolve({});await second;
 assert.equal(f.state.scaleTimerBusy,false);assert.equal(f.get('scalePanelMessage').textContent,'timerCommandSent');
 assert.deepEqual(f.writes.map(w=>w.path),['/scale/timer/start','/scale/timer/stop']);
});

test('a timer completion on the same client replaces the hidden loading message before reopening',async()=>{
 const f=scaleFixture();f.state.connection={scaleConnected:true,scaleStale:false};f.context.openDialog('scaleDialog');
 const pending=f.context.scaleTimer('start');f.context.closeDialog();f.writes[0].resolve({});await pending;
 assert.equal(f.get('scalePanelMessage').textContent,'timerCommandSent');assert.equal(f.state.scaleTimerBusy,false);
});

test('unknown native device stream disables connect and shows syncing rather than cached success',async()=>{
 const f=scaleFixture();f.client.setDevices([{...connectedScale('scale-a'),name:'Cached'}]);f.client.connection.deviceStreamConnected=false;
 f.context.openDialog('scaleDialog');await f.context.connectScale('scale-a',false);
 assert.equal(f.writes.length,0);assert.match(f.get('scaleNativeStatus').textContent,/Syncing Decaid/);
 assert.doesNotMatch(f.get('scaleNativeStatus').textContent,/Cached/);
});

test('steam two-press setting reads native state and saves only its own key',async()=>{
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0,steamFlow:.8});
 f.get('ceramicTasteSteam').onclick();await flush();
 const control=f.get('ceramicSteamPurge');assert.equal(control.checked,false);assert.equal(control.disabled,false);
 control.checked=true;await control.onchange();
 assert.equal(control.checked,true);assert.equal(control.disabled,false);
 assert.deepEqual(f.calls.filter(c=>c[0]==='post'),[['post','/machine/settings',{steamPurgeMode:1}]]);
 assert.equal(f.calls.some(c=>c[0]==='command'),false);
});
test('steam switch locks while running and when readback is unknown',async()=>{
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});
 f.get('ceramicTasteSteam').onclick();await flush();
 f.api.running=()=>true;f.ui.render();assert.equal(f.get('ceramicSteamPurge').disabled,true);
 f.api.running=()=>false;f.api.client.post=async()=>{throw Error('timeout')};
 f.get('ceramicSteamPurge').checked=true;await f.get('ceramicSteamPurge').onchange();
 assert.equal(f.get('ceramicSteamPurge').disabled,true);
});

test('steam switch rejects disconnected and unknown state even after successful load',async()=>{
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});
 f.get('ceramicTasteSteam').onclick();await flush();
 f.state.connection.stale=true;f.state.connection.machineConnected=false;f.api.machineState=()=> 'unknown';f.ui.render();
 const x=f.get('ceramicSteamPurge');assert.equal(x.disabled,true);x.checked=true;await x.onchange();
 assert.equal(f.calls.some(c=>c[0]==='post'),false);
});
test('steam save readback stays on originating client and never reports success on new host',async()=>{
 const f=ceramicFixture(),pending=deferred(),calls=[];
 const A={get:async p=>{if(p==='/machine/settings')calls.push('A-get');return {steamPurgeMode:0}},post:async()=>{calls.push('A-post');await pending.promise}},B={get:async()=>{calls.push('B-get');return {steamPurgeMode:1}}};
 Object.assign(A,{exclusive:f.api.client.exclusive,requireIdle:f.api.client.requireIdle});f.api.client=A;f.get('ceramicTasteSteam').onclick();await flush();
 const x=f.get('ceramicSteamPurge');x.checked=true;const saving=x.onchange();await flush();f.api.client=B;pending.resolve();await saving;
 await flush();assert.equal(calls[calls.indexOf('A-post')+1],'A-get');assert.equal(x.checked,true);assert.equal(x.disabled,false);
 assert.equal(f.notices.some(([m])=>/已保存|saved/.test(m)),false);
});

test('steam switch reloads after disconnect and reconnect',async()=>{
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});
 f.get('ceramicTasteSteam').onclick();await flush();
 f.state.connection.stale=true;f.ui.render();assert.equal(f.get('ceramicSteamPurge').disabled,true);
 f.storage.set('/machine/settings',{steamPurgeMode:1});f.state.connection.stale=false;f.ui.render();await flush();
 assert.equal(f.get('ceramicSteamPurge').checked,true);assert.equal(f.get('ceramicSteamPurge').disabled,false);
});
test('old host failure does not report error on new host, which is loaded automatically',async()=>{
 const f=ceramicFixture(),pending=deferred();
 const A={get:async()=>({steamPurgeMode:0}),post:async()=>pending.promise},B={get:async()=>({steamPurgeMode:1})};
 Object.assign(A,{exclusive:f.api.client.exclusive,requireIdle:f.api.client.requireIdle});f.api.client=A;f.get('ceramicTasteSteam').onclick();await flush();f.get('ceramicSteamPurge').checked=true;
 const save=f.get('ceramicSteamPurge').onchange();await flush();f.api.client=B;f.get('ceramicTasteSteam').onclick();pending.reject(Error('old host failure'));await save;await flush();
 assert.equal(f.get('ceramicSteamPurge').checked,true);assert.equal(f.get('ceramicSteamPurge').disabled,false);
 assert.equal(f.notices.some(([m])=>String(m).includes('old host')),false);
});

 test('steam reconnect during a pending save refreshes the same host after completion',async()=>{
 const f=ceramicFixture(),pending=deferred();let value=0;
 f.api.client={...f.api.client,get:async()=>({steamPurgeMode:value}),post:async()=>pending.promise};
 f.get('ceramicTasteSteam').onclick();await flush();const x=f.get('ceramicSteamPurge');x.checked=true;
 const save=x.onchange();await flush();f.state.connection.stale=true;f.ui.render();
 f.state.connection.stale=false;f.ui.render();value=1;pending.resolve();await save;await flush();
 assert.equal(x.disabled,false);assert.equal(x.checked,true);
 assert.equal(f.notices.some(([m])=>/已保存|saved/.test(m)),false);
});

test('closing steam keeps automatic updates paused through the stop-mode write and readback',async()=>{
 const f=ceramicFixture(),write=deferred(),read=deferred();
 f.storage.set('/machine/settings',{steamPurgeMode:0});
 f.get('ceramicTasteSteam').onclick();await flush();
 f.api.client.post=()=>write.promise;f.api.client.get=()=>read.promise;
 const x=f.get('ceramicSteamPurge');x.checked=true;
 const save=x.onchange();await flush();
 f.ui.beforeClose('ceramicSteamDialog');f.state.modal=null;
 assert.equal(f.ui.canAutoUpdate(),false);
 write.resolve();await flush();assert.equal(f.ui.canAutoUpdate(),false);
 read.resolve({steamPurgeMode:1});await save;assert.equal(f.ui.canAutoUpdate(),true);
});

test('steam switch locks immediately on socket disconnect before snapshot expires',async()=>{
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});
 f.get('ceramicTasteSteam').onclick();await flush();f.state.connection.connected=false;f.ui.render();
 const x=f.get('ceramicSteamPurge');assert.equal(x.disabled,true);x.checked=true;await x.onchange();
 assert.equal(f.calls.some(c=>c[0]==='post'),false);
});

test('steam open deduplicates reads and does not read while disconnected or steaming',async()=>{
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});f.get('ceramicTasteSteam').onclick();await flush();
 assert.equal(f.calls.filter(c=>c[1]==='/machine/settings').length,1);
 for(const state of ['disconnected','steam']){f.api.closeDialog();f.calls.length=0;f.state.connection.connected=state!=='disconnected';f.api.machineState=()=>state==='steam'?'steam':'idle';f.get('ceramicTasteSteam').onclick();await flush();assert.equal(f.calls.filter(c=>c[1]==='/machine/settings').length,0)}
});
test('steam pending selection stays visible; failure is unknown and retry is read only',async()=>{
 const f=ceramicFixture(),pending=deferred();f.storage.set('/machine/settings',{steamPurgeMode:0});f.get('ceramicTasteSteam').onclick();await flush();
 f.api.client.post=()=>pending.promise;const x=f.get('ceramicSteamPurge');x.checked=true;const save=x.onchange();await flush();
 assert.equal(x.checked,true);assert.equal(x.disabled,true);pending.reject(Error('timeout'));await save;
 assert.equal(x.indeterminate,true);assert.equal(f.get('ceramicSteamPurgeRetry').hidden,false);
 f.storage.set('/machine/settings',{steamPurgeMode:1});await f.get('ceramicSteamPurgeRetry').onclick();assert.equal(x.checked,true);assert.equal(x.disabled,false);
 assert.equal(f.notices.some(([m])=>/已保存|saved/.test(m)),false);
});
test('steam null response produces controlled error and can recover',async()=>{
 const f=ceramicFixture();f.get('ceramicTasteSteam').onclick();await flush();
 assert.equal(f.get('ceramicSteamPurge').indeterminate,true);assert.equal(f.notices.some(([m])=>/Cannot read|TypeError/.test(m)),false);
 f.storage.set('/machine/settings',{steamPurgeMode:0});await f.get('ceramicSteamPurgeRetry').onclick();assert.equal(f.get('ceramicSteamPurge').disabled,false);
});
test('steam save respects shared lock and fresh native idle check',async()=>{
 for(const mode of ['busy','running','switch']){
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});f.get('ceramicTasteSteam').onclick();await flush();
 if(mode==='busy')f.api.client.writeBusy=true;
 if(mode==='running')f.api.client.requireIdle=async()=>{throw Error('machine running')};
 if(mode==='switch')f.api.client.requireIdle=async()=>{f.state.connection.connected=false};
 f.get('ceramicSteamPurge').checked=true;await f.get('ceramicSteamPurge').onchange();assert.equal(f.calls.some(c=>c[0]==='post'),false);
 }
});
test('steam readback mismatch never claims saved',async()=>{
 const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});f.get('ceramicTasteSteam').onclick();await flush();f.api.client.post=async()=>{};
 f.get('ceramicSteamPurge').checked=true;await f.get('ceramicSteamPurge').onchange();assert.equal(f.get('ceramicSteamPurge').indeterminate,true);assert.equal(f.notices.some(([m])=>/已保存|saved/.test(m)),false);
});

test('steam reopen ignores stale read from previous dialog session',async()=>{
 const f=ceramicFixture(),old=deferred();let count=0;
 f.api.client.get=async()=>++count===1?old.promise:{steamPurgeMode:1};f.get('ceramicTasteSteam').onclick();await flush();f.api.closeDialog();f.get('ceramicTasteSteam').onclick();await flush();old.resolve({steamPurgeMode:0});await flush();
 assert.equal(f.get('ceramicSteamPurge').checked,true);assert.equal(f.get('ceramicSteamPurge').disabled,false);
});

 test('steam setting rejects native inactive states other than idle',async()=>{
 for(const mode of ['sleeping','heating','preheating','needswater','schedidle']){const f=ceramicFixture();f.storage.set('/machine/settings',{steamPurgeMode:0});f.get('ceramicTasteSteam').onclick();await flush();f.api.client.requireIdle=async()=>({state:{state:mode}});f.get('ceramicSteamPurge').checked=true;await f.get('ceramicSteamPurge').onchange();assert.equal(f.calls.some(c=>c[0]==='post'),false)}
});


test('flavor wheel confirms only into the current tasting draft; explicit save preserves other feedback',async()=>{
 const f=ceramicFixture({stored:{shotId:'shot-1',flavors:['Stone fruit','Chocolate'],acid:4,sweet:2,bitter:1,note:'',like:null}});await flush();
 f.get('ceramicFlavors').onclick();assert.deepEqual([...f.flavorOptions.values],['Stone fruit','Chocolate']);
 f.flavorOptions.onConfirm(['Stone fruit','sca:fruit:0:0','sca:other:0:4']);
 assert.equal(f.calls.some(c=>['post','put','command'].includes(c[0])),false);
 await f.get('ceramicSaveTaste').onclick();await flush();
 const saved=f.storage.get('/store/thiscup/tasting-shot-1');assert.deepEqual([...saved.flavors],['Stone fruit','sca:fruit:0:0','sca:other:0:4']);assert.equal(saved.acid,4);assert.equal(saved.sweet,2);assert.equal(saved.bitter,1);
 assert.equal(f.calls.some(c=>c[0]==='command'||c[0]==='saveWorkflow'),false);
});

test('cancel and stale flavor confirmation cannot change another shot or an active operation',async()=>{
 const f=ceramicFixture();await flush();f.get('ceramicFlavors').onclick();const first=f.flavorOptions;
 f.flavorHandle.close();assert.equal(f.get('ceramicSaveTaste').disabled,true);
 f.get('ceramicFlavors').onclick();const stale=f.flavorOptions;f.state.runId='shot-2';f.state.lastShot={id:'shot-2'};f.ui.render();await flush();
 stale.onConfirm(['sca:fruit:0:0']);f.get('ceramicFlavors').onclick();assert.deepEqual([...f.flavorOptions.values],[]);
 const operation=f.flavorOptions;f.ui.operationStarted();assert.equal(f.flavorHandle.closed,true);operation.onConfirm(['sca:fruit:0:0']);
 assert.equal(f.calls.some(c=>['post','put','command'].includes(c[0])),false);assert.equal(f.get('ceramicSaveTaste').disabled,true);
});


test('flavor picker waits for the current shot feedback load so old flavors cannot be overwritten by a stale empty seed',async()=>{
 const f=ceramicFixture();await flush();const pending=deferred();f.api.client.get=async()=>pending.promise;
 f.state.runId='shot-2';f.state.lastShot={id:'shot-2'};f.ui.render();
 assert.equal(f.get('ceramicFlavors').disabled,true);f.get('ceramicFlavors').onclick();assert.equal(f.flavorOptions,undefined);
 pending.resolve({shotId:'shot-2',flavors:['Stone fruit','Chocolate']});await flush();
 assert.equal(f.get('ceramicFlavors').disabled,false);f.get('ceramicFlavors').onclick();assert.deepEqual([...f.flavorOptions.values],['Stone fruit','Chocolate']);
 assert.equal(f.calls.some(c=>['post','put','command'].includes(c[0])),false);
});

for(const status of [409,500])test('late scale '+status+' cannot replace a newer timer notice after reopening',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');
 const first=f.context.connectScale('scale-a',false);await flush();
 f.context.closeDialog();const reopened=f.context.openScales();
 resolveOpen(f,0,[connectedScale('other'),disconnectedScale('scale-a')]);await reopened;
 f.state.connection={scaleConnected:true,scaleStale:false};
 const timer=f.context.scaleTimer('start');f.writes[1].reject(Error('timer failed'));await timer;
 f.writes[0].reject(Object.assign(Error('old connect error'),{status}));await flush();
 assert.equal(f.reads.length,status===409?3:2);
 if(status===409)f.reads[2].resolve([connectedScale('other')]);
 await first;
 assert.equal(f.get('scalePanelMessage').textContent,'timer failed');
 assert.equal(f.writes.length,2);
});
test('a late timer error cannot replace a newer panel error',async()=>{
 const f=scaleFixture();f.context.openDialog('scaleDialog');
 f.state.connection={scaleConnected:true,scaleStale:false};
 const timer=f.context.scaleTimer('reset');
 f.context.setScalePanelMessage('newer error');
 f.writes[0].reject(Error('old timer error'));await timer;
 assert.equal(f.get('scalePanelMessage').textContent,'newer error');
 assert.equal(f.state.scaleTimerBusy,false);
});

test('慢读间仅修改喜好，保存保留原有笔记、酸甜苦、风味与已解除的豆子关联',async()=>{
 const f=ceramicFixture(),pending=deferred();await flush();
 const path='/store/thiscup/tasting-shot-2',saved={shotId:'shot-2',bean:null,flavors:['Apple','Cherry'],acid:2,sweet:4,bitter:1};
 f.nativeShot.id='shot-2';f.nativeShot.annotations={espressoNotes:'old note',enjoyment:10};
 f.state.runId='shot-2';f.state.lastShot={id:'shot-2',annotations:copy(f.nativeShot.annotations)};
 const get=f.api.client.get;f.api.client.get=()=>pending.promise;f.ui.render();f.likes[1].onclick();
 f.storage.set(path,saved);f.api.client.get=get;pending.resolve(saved);await flush();
 assert.equal(f.get('ceramicNote').value,'old note');
 assert.equal(await f.get('ceramicSaveTaste').onclick(),true);
 assert.deepEqual(f.calls.find(c=>c[0]==='put')[2].annotations,{enjoyment:5});
 assert.deepEqual(f.storage.get(path),{...saved,note:'old note',like:'neutral'});
});

test('放弃编辑后取消微调，只改喜好不回写放弃的笔记',async()=>{
 const f=ceramicFixture();await flush();const input=f.get('ceramicNote');
 input.value='saved';input.oninput({target:input});await f.get('ceramicSaveTaste').onclick();
 input.value='discarded';input.oninput({target:input});f.get('ceramicTweak').onclick();
 await f.document.querySelector('.ceramic-message').onclick({target:{dataset:{choice:'discard'}}});
 f.api.closeDialog();assert.equal(input.value,'saved');f.likes[1].onclick();await f.get('ceramicSaveTaste').onclick();
 assert.equal(f.storage.get('/store/thiscup/tasting-shot-1').note,'saved');
});

test('未选与清除后的首次单击中点可落为3，已拖动的数值不被点击事件重置',async()=>{
 const f=ceramicFixture();await flush();const target=f.get('ceramicAcid');
 assert.equal(target.title,'未记录');
 const tap={target,isPrimary:true,button:0,pointerId:1,clientX:50,clientY:10};
 target.getBoundingClientRect=()=>({left:0,right:100,top:0,bottom:20});
 target.onpointerdown(tap);target.onpointercancel();target.onpointerup(tap);assert.equal(target.title,'未记录');
 target.onpointerdown(tap);target.onpointerup(tap);assert.equal(target.title,'3');
 f.document.querySelector('[data-ceramic-clear="acid"]').onclick();assert.equal(target.title,'未记录');
 target.onclick({target});assert.equal(target.title,'3');
 target.value=4;target.oninput({target});target.onclick({target});assert.equal(target.title,'4');
});

test('停止窗口禁止启动，失联时提示状态未知，恢复后允许显式重试或退出',async()=>{
 const f=ceramicFixture();await flush();f.api.canStart=()=>true;
 let state='steam';f.api.machineState=()=>state;f.state.snapshot.machine.state={substate:'puffing'};
 f.api.command=action=>{f.state.stopPending=true;f.state.stopAwaiting=true;f.calls.push(['command',action])};
 f.ui.render();const panel=f.document.body.children.find(c=>c.className==='steam-pitcher-overlay');
 const stop=panel.querySelector('.steam-pitcher-stop'),back=panel.querySelector('.steam-pitcher-back');
 await stop.onclick();f.ui.render();assert.equal(stop.disabled,true);
 f.state.connection.stale=true;f.ui.render();assert.match(panel.querySelector('h2').textContent,/未知/);
 assert.match(f.get('ceramicSteamState').textContent,/未知/);assert.equal(back.disabled,false);
 f.state.connection.stale=false;f.state.stopPending=false;f.ui.render();assert.equal(stop.disabled,false);
 assert.equal(f.calls.filter(c=>c[0]==='command').length,1);await stop.onclick();
 assert.equal(f.calls.filter(c=>c[0]==='command').length,2);back.onclick();assert.equal(panel.hidden,true);
 state='idle';f.state.stopAwaiting=false;f.ui.render();f.get('ceramicTasteSteam').onclick();
 assert.equal(f.get('ceramicSteamStart').disabled,true);
 f.state.stopPending=false;f.ui.render();assert.equal(f.get('ceramicSteamStart').disabled,false);
});

test('草稿恢复仅覆盖实际编辑字段，保留主动清除的酸度与未编辑的甜度和风味',async()=>{
 const data=new Map(),sessionStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const f=ceramicFixture({sessionStorage});
 f.document.querySelector('[data-ceramic-clear="acid"]').onclick();f.likes[1].onclick();
 assert.equal(await f.get('ceramicSaveTaste').onclick(),true);await flush();
 const stored={shotId:'shot-1',acid:5,sweet:4,flavors:['Cherry'],bean:null};
 const restored=ceramicFixture({sessionStorage,stored});await flush();
 assert.equal(restored.get('ceramicAcid').title,'未记录');assert.equal(restored.get('ceramicSweet').title,'4');
 assert.equal(await restored.get('ceramicSaveTaste').onclick(),true);
 const saved=restored.storage.get('/store/thiscup/tasting-shot-1');
 assert.deepEqual(saved.flavors,['Cherry']);assert.equal(saved.like,'neutral');assert.equal(saved.bean,null);assert.equal(saved.acid,null);
});

test('targetless editor save keeps the effective yield visible and omits null from PUT',async()=>{
 const f=ceramicFixture();f.state.mode='ready';
 f.api.setProfileDraft=p=>{f.state.draft.profile=p};
 f.get('profileDetails').onclick();
 f.api.editor.onSave({...f.state.draft.profile,target_weight:null,steps:[{temperature:91}]});
 assert.equal(f.state.draft.context.targetYield,40);
 assert.equal(f.get('ceramicYield').textContent,'40');
 const c=new DecaidClient('http://fixture.invalid');let patch;
 c.requireIdle=async()=>{};c.get=async()=>patch?f.state.draft:f.state.workflow;c.put=async(_,p)=>{patch=p};
 await c.saveWorkflow({...f.state.draft,context:{targetYield:null}},f.state.workflow);
 assert.equal(patch.context?.targetYield,undefined);assert.equal(patch.profile.steps[0].temperature,91);
});

test('integer-only fields reject fractional edits before PUT and preserve untouched legacy fractions',async()=>{
 const c=new DecaidClient('http://fixture.invalid'),writes=[];
 const base={profile:{title:'P'},steamSettings:{duration:30.5,flow:1.5}};
 c.requireIdle=async()=>{};c.get=async()=>writes.length?{...base,steamSettings:{...base.steamSettings,...writes[0].steamSettings}}:base;
 c.put=async(_,p)=>writes.push(p);
 for(const group of ['steamSettings','hotWaterData','rinseData']){
  for(const field of ['duration','targetTemperature',...(group==='hotWaterData'?['volume']:[])]){
   await assert.rejects(c.saveWorkflow({[group]:{[field]:31.5}},base),{code:'integerOnly'});
  }
 }
 assert.equal(writes.length,0);
 const read=await c.saveWorkflow({steamSettings:{duration:30.5,flow:1.6}},base);
 assert.deepEqual(writes,[{steamSettings:{flow:1.6}}]);assert.equal(read.steamSettings.duration,30.5);
});

test('keypad blocks decimals for duration but allows flow and keeps a legacy value visible',()=>{
 const {get,document}=domFixture(),s={selectedKey:'steamSettings.duration',keyText:'30.5',keyFresh:true};
 const ctx=vm.createContext({s,$:get,document,num:Number,t:key=>key,editable:()=>true});
 vm.runInContext(appSource.slice(appSource.indexOf('const auxiliarySpecs ='),appSource.indexOf('const profileOf ='))+
  '\nconst parameterSpec = key=>auxiliarySpecs[key];\n'+appFunction('renderKeypad')+appFunction('keypadInput'),ctx);
 ctx.renderKeypad();assert.equal(get('keypadDone').disabled,true);assert.equal(s.keyText,'30.5');
 ctx.keypadInput('3');ctx.keypadInput('.');assert.equal(s.keyText,'3');
 s.selectedKey='steamSettings.flow';ctx.keypadInput('.');assert.equal(s.keyText,'3.');
});
