import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGrinderClient} from '../grinder.js';
import {grinderErrorMessage} from '../grinder-panel.js';
const id='plugin:thiscup-crystal.reaplugin:crystal:fixture';
function fixture(nativeState='disconnected',receiptInstance){
 const calls=[];let reply=null,nativeDevices=[{id,type:'grinder',state:nativeState,available:true}];
 const raw={deviceId:id,connected:false,state:'unknown',busy:false,multiDevice:true,preferencesReady:true,workflowReady:true,initialized:true,commandFence:{instanceId:'fixture',revision:1},operations:[]};
 const client=createGrinderClient({baseUrl:'http://fixture.invalid',fetchImpl:async(url,options)=>{
  const path=new URL(url).pathname;calls.push({path,method:options.method});
  if(path.endsWith('/devices'))return Response.json(nativeDevices);
  if(path.endsWith('/devices/connect'))return reply?.()||Response.json({outcome:'conflict'},{status:409});
  if(options.method==='POST'){
   const body=JSON.parse(options.body);assert(['readAll','stop'].includes(body.commandId));
   if(body.commandId==='stop'){raw.connected=true;raw.state='idle';}
   raw.operations=[{id:'r1',kind:body.commandId,status:'done'}];return Response.json({result:{operationId:'r1',instanceId:receiptInstance}});
  }
  return Response.json(raw);
 }});
 return {client,calls,raw,setReply:fn=>reply=fn,setDevices:devices=>nativeDevices=devices};
}
test('明确连接仅转发一次给Decaid，不先读库存或隐式扫描',async()=>{
 const f=fixture();f.setDevices([]);
 f.setReply(()=>{f.raw.connected=true;f.raw.state='idle';return Response.json({outcome:'connected'});});
 const result=await f.client.connect();
 assert.equal(result.connected,true);assert(!Object.hasOwn(result,'nativeConnectionState'));
 assert.deepEqual(f.calls.map(c=>[c.method,c.path]),[
  ['GET','/api/v1/plugins/thiscup-crystal.reaplugin/ui'],
  ['PUT','/api/v1/devices/connect'],
  ['GET','/api/v1/plugins/thiscup-crystal.reaplugin/ui']
 ]);
});
test('原生404由Decaid裁决并保留原因，不自行扫描或改选设备',async()=>{
 const f=fixture();f.setDevices([]);
 f.setReply(()=>Response.json({error:'Device not found'},{status:404}));
 await assert.rejects(f.client.connect(),error=>error.status===404&&error.code==='http_404'&&error.message==='Device not found');
 assert.equal(f.calls.filter(c=>c.method==='PUT').length,1);
 assert(!f.calls.some(c=>c.path.endsWith('/devices')||c.path.includes('/scan')));
});
test('原生明确未发现本次连接目标时，提示显式扫描并保留原响应',async()=>{
 const f=fixture();f.setDevices([]);const reason=`Device not found: ${id}`;
 f.setReply(()=>Response.json({error:reason},{status:404}));
 await assert.rejects(f.client.connect(),error=>{
  assert.equal(error.status,404);assert.equal(error.code,'device_discovery_required');
  assert.equal(error.message,reason);assert.equal(error.details.error,reason);
  assert.match(grinderErrorMessage(error,'zh'),/更换磨豆机.*扫描设备.*再连接/);
  assert.match(grinderErrorMessage(error,'en'),/Change grinder.*Scan.*connect/i);
  assert(!grinderErrorMessage(error,'zh').includes(id));assert(!grinderErrorMessage(error,'en').includes(id));return true;
 });
 assert.deepEqual(f.calls.map(c=>[c.method,c.path]),[
  ['GET','/api/v1/plugins/thiscup-crystal.reaplugin/ui'],['PUT','/api/v1/devices/connect']
 ]);
});
for(const reason of ['Device not found: another-device','Endpoint not found'])test(`其他404不能误报为本次设备需扫描：${reason}`,async()=>{
 const f=fixture();f.setReply(()=>Response.json({error:reason},{status:404}));
 await assert.rejects(f.client.connect(),error=>error.code==='http_404'&&error.message===reason);
 assert.equal(f.calls.filter(c=>c.method==='PUT').length,1);assert(!f.calls.some(c=>c.path.includes('/scan')));
});
test('插件接口404提示检查插件，不提示扫描或发送连接',async()=>{
 const calls=[],client=createGrinderClient({baseUrl:'http://fixture.invalid',fetchImpl:async(url,options)=>{
  calls.push({path:new URL(url).pathname,method:options.method});return Response.json({error:'Plugin not found'},{status:404});
 }});
 await assert.rejects(client.connect(),error=>error.code==='not_installed');
 assert(calls.length>0);assert(calls.every(c=>c.method==='GET'&&c.path.includes('/plugins/')));
});
test('原生alreadyConnected而插件尚未同步时保留实际未确认状态，不伪造成功',async()=>{
 const f=fixture('connected');f.setReply(()=>Response.json({outcome:'alreadyConnected'}));
 const state=await f.client.connect();
 assert.equal(state.connected,false);assert(!Object.hasOwn(state,'nativeConnectionState'));
 assert.equal(f.calls.filter(c=>c.method==='PUT').length,1);
 assert.equal(f.client.cachedState.connected,false);assert(!Object.hasOwn(f.client.cachedState,'nativeConnectionState'));
});
test('插件已确认连接时不再发起原生连接',async()=>{
 const f=fixture('connected');f.raw.connected=true;f.raw.state='idle';
 assert.equal((await f.client.connect()).connected,true);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].method,'GET');
});
test('并发明确连接只转发一次，读回仍核对同一台设备',async()=>{
 const f=fixture();let accept,started;const begun=new Promise(resolve=>started=resolve);
 f.setReply(()=>{started();return new Promise(resolve=>accept=resolve);});
 const first=f.client.connect(),second=f.client.connect();await begun;
 assert.equal(f.calls.filter(c=>c.method==='PUT').length,1);
 f.raw.connected=true;f.raw.state='idle';f.raw.deviceId='other-grinder';accept(Response.json({outcome:'connected'}));
 const results=await Promise.allSettled([first,second]);
 assert(results.every(r=>r.status==='rejected'&&r.reason.code==='device_changed'));
});
for(const stale of ['idle','failure'])test('停止拒绝立即提示，旧'+stale+'不能恢复待机或盖掉新状态',async()=>{
 const raw={deviceId:id,connected:true,state:'grinding',busy:true,multiDevice:true,preferencesReady:true,commandFence:{instanceId:'fixture',revision:1}};
 let release,reads=0,posts=0;
 const client=createGrinderClient({baseUrl:'http://fixture.invalid',fetchImpl:async(url,{method,body})=>{
  if(method==='POST'){
   posts++;assert.equal(JSON.parse(body).commandId,'stop');
   return Response.json({ok:false,code:'stop_rejected',error:'stop not accepted'});
  }
  if(++reads===2)return new Promise(resolve=>{release=()=>resolve(stale==='idle'?Response.json({...raw,state:'idle',busy:false}):Response.json({error:'old'},{status:503}));});
  return Response.json(raw);
 }});
 await client.getState();
 const seen=[];client.subscribe(state=>seen.push(state));
 const previous=client.getState();
 let code;const stopped=client.stop().catch(error=>{code=error.code;});
 await new Promise(resolve=>setImmediate(resolve));
 const immediate=code,pending=client.cachedState;
 release();await stopped;const fresh=await previous;
 assert.equal(immediate,'stop_rejected');
 assert.equal(pending.observation,'checking');assert(pending.busy);
 assert.equal(fresh.state,'grinding');assert.equal(client.cachedState.state,'grinding');
 assert(!seen.some(state=>state.state==='idle'||state.observation==='unknown'));
 assert.equal(posts,1);assert.equal(reads,3);
});

test('原生连接请求在途也不阻挡停止指令',async()=>{
 const f=fixture();let accept,started;const begun=new Promise(resolve=>started=resolve);
 f.setReply(()=>{started();return new Promise(resolve=>accept=resolve);});
 const connecting=f.client.connect();await begun;
 await f.client.stop();
 assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 accept(Response.json({outcome:'connected'}));await connecting;
});
test('原生409保留结构化连接结果及原生原因',async()=>{
 const f=fixture('disconnected');f.setReply(()=>Response.json({deviceId:id,operation:'connect',outcome:'conflict',state:'disconnected',connectionError:{message:'Native connection already in progress'}},{status:409}));
 await assert.rejects(f.client.connect(),error=>error.code==='connection_conflict'&&error.status===409&&error.details?.outcome==='conflict'&&error.message==='Native connection already in progress');
 assert.equal(f.calls.filter(c=>c.method==='PUT').length,1);
});
test('同一设备并发读取参数只提交一次readAll，不重放任何参数或启动命令',async()=>{
 const f=fixture('connected');f.raw.connected=true;f.raw.state='idle';await f.client.getState();
 const results=await Promise.allSettled([f.client.readAll(),f.client.readAll()]);
 assert(results.every(r=>r.status==='fulfilled'));assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});
test('未明确选择磨豆机时仅提示选择，不自动选择唯一设备',async()=>{
 const f=fixture('disconnected');f.raw.deviceId=null;
 await assert.rejects(f.client.connect(),error=>error.code==='missing_device');assert(!f.calls.some(c=>c.method!=='GET'));
});
test('连接409中英文提示对应原生冲突，不泛化为设备未连接',()=>{
 assert.match(grinderErrorMessage({code:'connection_conflict'},'zh'),/Decaid.*连接/);
 assert.match(grinderErrorMessage({code:'connection_conflict'},'en'),/Decaid.*connection/i);
});

test('点击后首次读取若变更目标则拒绝连接，不发送 PUT',async()=>{
 const f=fixture();await f.client.getState();f.raw.deviceId='B';
 await assert.rejects(f.client.connect(),{code:'device_changed'});
 assert(f.calls.every(c=>c.method==='GET'));
});
for(const kind of ['stop','readAll']){
 test(kind+' 在插件重启后直接以新回执确认，不先等状态刷新或重发',async()=>{
  const f=fixture('connected','after-restart');
  f.raw.connected=true;f.raw.state='idle';await f.client.getState();
  f.raw.commandFence.instanceId='after-restart';
  const result=await f.client[kind]();
  assert.equal(result.commandFence.instanceId,'after-restart');
  assert.equal(result.operations[0].kind,kind);
  assert.equal(f.calls[1].method,'POST');
  assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 });
 test(kind+' 的回执与后续驱动实例不一致时仍拒绝确认',async()=>{
  const f=fixture('connected','other-instance');
  f.raw.connected=true;f.raw.state='idle';await f.client.getState();
  await assert.rejects(f.client[kind](),{code:'receipt_mismatch'});
  assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 });
}

for(const reason of ['kind','instance'])test('停止凭据不接受错误动作或其他驱动实例 '+reason,async()=>{
 const raw={connected:true,state:'idle',deviceId:id,busy:false,preferencesReady:true,multiDevice:true,commandFence:{instanceId:'one',revision:1}};
 let posts=0;
 const client=createGrinderClient({baseUrl:'http://fixture.invalid',fetchImpl:async(url,opt)=>{
   if(opt.method==='GET')return Response.json(raw);
   posts++;
   raw.operations=[{id:'old',kind:reason==='kind'?'readAll':'stop',status:'done'}];
   if(reason==='instance')raw.commandFence.instanceId='two';
   return Response.json({result:{operationId:'old'}});
 }});
 await client.getState();await assert.rejects(client.stop(),{code:'receipt_mismatch'});assert.equal(posts,1);
});

test('其他驱动仅展示，不能选中、重命名或触发扫描',async()=>{
 const f=fixture(),other='plugin:foreign:device';
 f.setDevices([{id:other,type:'grinder',name:'CRYSTAL'}, {id:'scales',type:'scale'}]);
 const devices=await f.client.listDevices();
 assert(devices.some(d=>d.id===other&&d.readOnly));
 assert(!devices.some(d=>d.id==='scales'));
 await assert.rejects(f.client.selectDevice(other),{code:'invalid_device'});
 await assert.rejects(f.client.renameDevice(other,'other'),{code:'invalid_device'});
 assert(f.calls.every(c=>c.method==='GET'&&!c.path.includes('scan')));
});
test('只读插件清单区分未安装、未加载与未知',async()=>{
 for(const [value,expected] of [[[],'missing'],[[{id:'thiscup-crystal.reaplugin',loaded:false}],'unloaded'],[null,null],[[{id:'thiscup-crystal.reaplugin',loaded:true}],null]]){
   const c=createGrinderClient({baseUrl:'http://fixture.invalid',fetchImpl:async(url,opts)=>{
     assert.equal(opts.method,'GET');assert.equal(new URL(url).pathname,'/api/v1/plugins');
     return Response.json(value,{status:value?200:403});
   }});
   assert.equal(await c.pluginStatus(),expected);
 }
});
