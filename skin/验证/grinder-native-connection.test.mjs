import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGrinderClient} from '../grinder.js';
import {grinderErrorMessage} from '../grinder-panel.js';
const id='plugin:thiscup-crystal.reaplugin:crystal:fixture';
function fixture(nativeState='disconnected'){
 const calls=[];let reply=null,nativeDevices=[{id,type:'grinder',state:nativeState,available:true}];
 const raw={deviceId:id,connected:false,state:'unknown',busy:false,multiDevice:true,preferencesReady:true,workflowReady:true,initialized:true,commandFence:{instanceId:'fixture',revision:1},operations:[]};
 const client=createGrinderClient({baseUrl:'http://fixture.invalid',fetchImpl:async(url,options)=>{
  const path=new URL(url).pathname;calls.push({path,method:options.method});
  if(path.endsWith('/devices'))return Response.json(nativeDevices);
  if(path.endsWith('/devices/connect'))return reply?.()||Response.json({outcome:'conflict'},{status:409});
  if(options.method==='POST'){
   const body=JSON.parse(options.body);assert(['readAll','stop'].includes(body.commandId));
   if(body.commandId==='stop'){raw.connected=true;raw.state='idle';}
   raw.operations=[{id:'r1',status:'done'}];return Response.json({result:{operationId:'r1'}});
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
test('插件接口404仍显示插件未安装，不提示扫描或发送连接',async()=>{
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
