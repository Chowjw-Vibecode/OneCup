import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../grinder-panel.js',import.meta.url),'utf8');
function fixture({stream=true,native='connected',connected=false,observation='unknown'}={}){
 const id='plugin:thiscup-crystal.reaplugin:crystal:fixture';
 const context=vm.createContext({client:{connection:{deviceStreamConnected:stream},snapshot:{devices:[{id,type:'grinder',state:native}]}},state:{deviceId:id,connected,state:connected?'idle':'unknown',observation},activeDeviceId:id,previousSettings:false,recipeLoaded:false,readbackSeeded:false});
 const declarations=['nativeDeviceState','nativeConnecting','connectionStatusKey','deviceCaption'].map(name=>{const match=source.match(new RegExp(`^  const ${name}=.*;$`,'m'));assert(match,name);return match[0];});
 const functions=['connectionNote','statusLabel'].map(name=>{const match=source.match(new RegExp(`^  function ${name}\\(\\).*\\}$`,'m'));assert(match,name);return match[0];});
 vm.runInContext(`const t=key=>key;const devicePending=()=>false;const connected=()=>Boolean(state.connected);const uncertain=()=>['checking','unknown'].includes(state.observation)||state.state==='unknown';\n${declarations.join('\n')}\n${functions.join('\n')}\nglobalThis.deviceCaption=deviceCaption;`,context);
 return context;
}

test('设备流断开后，不把旧原生库存当作已连接',()=>{
 const f=fixture({stream:false});
 assert.equal(f.statusLabel(),'syncing');assert.match(f.deviceCaption(),/syncing$/);assert.equal(f.connectionNote(),'syncing');
});
test('原生已连接但插件尚未确认时，顶部与说明统一显示同步中',()=>{
 const f=fixture();
 assert.equal(f.statusLabel(),'syncing');assert.match(f.deviceCaption(),/syncing$/);assert.equal(f.connectionNote(),'syncing');
});
test('原生连接中时，顶部与说明统一显示连接中',()=>{
 const f=fixture({native:'connecting'});
 assert.equal(f.statusLabel(),'connecting');assert.match(f.deviceCaption(),/connecting$/);assert.equal(f.connectionNote(),'connecting');
});
test('失效流恢复且插件确认后，显示实时待机和已连接，不保留同步提示',()=>{
 const f=fixture({stream:false});
 assert.equal(f.statusLabel(),'syncing');
 f.client.connection.deviceStreamConnected=true;f.state.connected=true;f.state.state='idle';f.state.observation='ready';
 assert.equal(f.statusLabel(),'idle');assert.match(f.deviceCaption(),/connected$/);assert.equal(f.connectionNote(),'needsSettings');
});
test('未知插件状态和无原生连接时保留未确认，不假装已连接',()=>{
 const f=fixture({native:'disconnected'});
 assert.equal(f.statusLabel(),'unconfirmed');assert.match(f.deviceCaption(),/disconnected$/);assert.equal(f.connectionNote(),'disconnected');
});

test('设备列表失联不覆盖插件独立通道已确认的实时待机',()=>{
 const f=fixture({stream:false,connected:true,observation:'ready'});
 assert.equal(f.statusLabel(),'idle');assert.match(f.deviceCaption(),/connected$/);assert.equal(f.connectionNote(),'needsSettings');
});
test('插件未安装优先于失效库存与同步提示',()=>{
 const f=fixture({stream:false});f.state.available=false;
 assert.equal(f.statusLabel(),'unavailable');
});
test('原生仍连接中，插件提前出现link但未确认时保持连接中',()=>{
 const f=fixture({native:'connecting',connected:true});f.state.state='unknown';
 assert.equal(f.statusLabel(),'connecting');assert.match(f.deviceCaption(),/connecting$/);assert.equal(f.connectionNote(),'connecting');
});

function recoveryFixture({failure='connection failed'}={}){
 const calls=[],context=vm.createContext({
  disposed:false,initializing:false,switchingDevice:false,polling:false,deviceRevision:1,pollFailure:'',api:{listDevices(){}},activeDeviceId:'same-grinder',
  state:{deviceId:'same-grinder',connected:false,state:'unknown',observation:'unknown'},
  connectionFailure:'connection failed',failure,busy:false,startRequested:false,note:'connecting',
  syncDeviceSettings:()=>false,connectionNote:()=> 'connected',render:passive=>calls.push(passive),
  loadDeviceState:()=>{throw Error('Unexpected device switch')},grinderErrorMessage:error=>error.message,lang:'zh',onNotice(){},t:key=>key
 });
 vm.runInContext(`const connected=()=>Boolean(state.connected);const uncertain=()=>['checking','unknown'].includes(state.observation)||state.state==='unknown';`,context);
 context.api.getState=async()=>context.state;
 const declarations=[...source.matchAll(/^  (?:async )?function (\w+)\(/gm)];
 for(const name of ['acceptState','refresh','action']){const index=declarations.findIndex(match=>match[1]===name);assert(index>=0);vm.runInContext(source.slice(declarations[index].index,declarations[index+1].index),context);}
 return {context,calls};
}
test('同设备确认恢复后清除旧连接弹窗，并只执行一次结构刷新',()=>{
 const f=recoveryFixture(),ready={deviceId:'same-grinder',connected:true,state:'idle',observation:'ready'};
 f.context.acceptState(ready);
 assert.equal(f.context.connectionFailure,'');assert.equal(f.context.failure,'');assert.deepEqual(f.calls,[false]);
 f.context.acceptState(ready);assert.deepEqual(f.calls,[false,true]);
});
test('缓存connected仍checking或unknown时，不清除连接失败',()=>{
 for(const observation of ['checking','unknown']){
  const f=recoveryFixture();f.context.acceptState({deviceId:'same-grinder',connected:true,state:'idle',observation});
  assert.equal(f.context.connectionFailure,'connection failed');assert.equal(f.context.failure,'connection failed');
 }
});
test('连接恢复只清自身错误，不清除后来的停止失败',()=>{
 const f=recoveryFixture({failure:'stop failed'});
 f.context.acceptState({deviceId:'same-grinder',connected:true,state:'idle',observation:'ready'});
 assert.equal(f.context.connectionFailure,'');assert.equal(f.context.failure,'stop failed');
});

test('后来的非连接动作即使与连接错误文案相同，恢复后也不清除',async()=>{
 const f=recoveryFixture();
 await f.context.action('applying',async()=>{throw Error('connection failed')});
 f.context.acceptState({deviceId:'same-grinder',connected:true,state:'idle',observation:'ready'});
 assert.equal(f.context.failure,'connection failed');assert.equal(f.context.connectionFailure,'');
});
test('主动读取失败的文案即使与连接错误相同，恢复后也不清除',async()=>{
 const f=recoveryFixture();
 await f.context.action('reading',async()=>{throw Error('connection failed')});
 f.context.acceptState({deviceId:'same-grinder',connected:true,state:'idle',observation:'ready'});
 assert.equal(f.context.failure,'connection failed');assert.equal(f.context.connectionFailure,'');
});
test('轮询失败不覆盖停止错误，设备恢复时只清掉轮询提示',async()=>{
 const f=recoveryFixture({failure:'stop rejected'});f.context.connectionFailure='';
 f.context.api.getState=async()=>{throw Error('poll failed')};
 await f.context.refresh();
 assert.equal(f.context.failure,'stop rejected');assert.equal(f.context.pollFailure,'poll failed');
 f.context.acceptState({deviceId:'same-grinder',connected:true,state:'idle',observation:'ready'});
 assert.equal(f.context.failure,'stop rejected');assert.equal(f.context.pollFailure,'');
});
test('普通轮询错误随新状态恢复，换机前未完成的读取失败不带到新机',async()=>{
 const f=recoveryFixture({failure:''});f.context.connectionFailure='';
 f.context.api.getState=async()=>{throw Error('poll failed')};await f.context.refresh();
 assert.equal(f.context.pollFailure,'poll failed');assert.equal(f.context.failure,'');
 f.context.acceptState({deviceId:'same-grinder',connected:true,state:'unknown',observation:'checking',observationReason:'socket_open'});
 assert.equal(f.context.pollFailure,'poll failed');
 f.context.acceptState({deviceId:'same-grinder',connected:true,state:'idle',observation:'ready'});
 assert.equal(f.context.pollFailure,'');
 let reject;f.context.api.getState=()=>new Promise((_,fail)=>{reject=fail;});
 const request=f.context.refresh();f.context.deviceRevision++;reject(Error('old device'));await request;
 assert.equal(f.context.pollFailure,'');assert.equal(f.context.failure,'');
});
