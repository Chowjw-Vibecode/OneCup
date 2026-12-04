import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DecaidClient} from '../client.js';

test('主秤直接由 A 切到 B 后等待新帧，同秤或辅助秤刷新保留当前读数', () => {
  class Socket { close() {} }
  const client = new DecaidClient('http://preview.invalid', {WebSocket: Socket});
  client.get = async () => [];
  try {
    client.subscribe(() => {});
    const send = (path, value) => client.sockets.get(path).onmessage({data: JSON.stringify(value)});
    const a = {id:'A', type:'scale', state:'connected'};
    const b = {id:'B', type:'scale', state:'connected', connectionRole:'primary'};
    const aux = {id:'aux', type:'scale', state:'connected', connectionRole:'auxiliary'};
    const first = Date.now() - 100;
    const weight = (offset, grams) => send('/scale/snapshot', {
      timestamp:new Date(first + offset).toISOString(), weight:grams
    });
    send('/devices', {devices:[a, {...b, state:'disconnected'}]});
    weight(0, 11.1);
    const socketA=client.sockets.get('/scale/snapshot');
    assert.equal(client.snapshot.scale.weight, 11.1);
    send('/devices', {devices:[aux, {...a, name:'renamed'}]});
    assert.equal(client.snapshot.scale.weight, 11.1);

    send('/devices', {devices:[aux, {...a, state:'disconnected'}, b]});
    assert.equal(client.connection.scaleConnected, true);
    assert.equal(client.snapshot.scale, null);
    assert.equal(client.lastScaleAt, 0);
    assert.equal(client.connection.scaleStale, true);
    assert.equal(client.connection.scaleStreamConnected, false);
    // A produced this after its last accepted reading, before the handoff.
    // Its transport delivers the queued frame and status only after B connects.
    socketA.onmessage({data:JSON.stringify({timestamp:new Date(first+1).toISOString(),weight:11.2})});
    assert.equal(client.snapshot.scale, null);
    socketA.onmessage({data:JSON.stringify({status:'disconnected'})});
    assert.equal(client.connection.scaleConnected, true);
    assert.equal(client.connection.scaleStale, true);
    weight(0, 11.1);
    assert.equal(client.snapshot.scale, null);
    weight(1, 0);
    assert.equal(client.snapshot.scale.weight, 0);
    assert.equal(client.connection.scaleStale, false);
    send('/devices', {devices:[b]});
    assert.equal(client.snapshot.scale.weight, 0);
    weight(2, 22.2);
    assert.equal(client.snapshot.scale.weight, 22.2);
  } finally {
    client.close();
  }
});


function nativeFixture() {
  class Socket { close() {} }
  const client=new DecaidClient('http://preview.invalid',{WebSocket:Socket});
  const calls=[];
  client.request=async(method,path)=>{calls.push([method,path]);return [];};
  client.subscribe(()=>{});
  const send=(path,value)=>client.sockets.get(path).onmessage({data:JSON.stringify(value)});
  return {client,calls,send};
}

test('设备流完整跟随原生连接状态，关闭或旧订阅事件不能恢复已失效状态',t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const {client,send}=nativeFixture();
  try{
    const status={phase:'connectingScale',pendingAmbiguity:'scale',foundScales:[{id:'B'}],error:{kind:'scaleConnectFailed',deviceId:'A'},extra:{native:true}};
    send('/devices',{devices:[{id:'A',type:'scale',state:'connecting'}],connectionStatus:status});
    assert.equal(client.connection.deviceStreamConnected,true);
    assert.deepEqual(client.snapshot.deviceConnectionStatus,status);
    const old=client.sockets.get('/devices');old.onclose();
    assert.equal(client.connection.deviceStreamConnected,false);
    assert.equal(client.snapshot.deviceConnectionStatus,null);
    assert.equal(client.snapshot.deviceError,null);
    old.onmessage({data:JSON.stringify({devices:[],connectionStatus:status})});
    assert.equal(client.snapshot.deviceConnectionStatus,null);
    t.mock.timers.tick(2000);
    send('/devices',{devices:[],connectionStatus:{phase:'ready',pendingAmbiguity:null,error:null}});
    assert.equal(client.connection.deviceStreamConnected,true);
    assert.equal(client.snapshot.deviceConnectionStatus.phase,'ready');
    client.close();
    assert.equal(client.connection.deviceStreamConnected,false);
    assert.equal(client.snapshot.deviceConnectionStatus,null);
    old.onmessage({data:JSON.stringify({devices:[],connectionStatus:status})});
    assert.equal(client.snapshot.deviceConnectionStatus,null);
  }finally{client.close();}
});

test('原生连接失败或有多台秤时只更新显示，不自动扫描、选秤或连接',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const {client,calls,send}=nativeFixture();
  try{
    const devices=[{id:'A',type:'scale',state:'connected',connectionRole:'primary'},
      {id:'B',type:'scale',state:'connected',connectionRole:'auxiliary'}];
    send('/devices',{devices,connectionStatus:{phase:'ready',error:null}});
    assert.equal(client.connection.scaleConnected,true);
    send('/devices',{devices:devices.map(d=>({...d,state:'disconnected'})),connectionStatus:{phase:'idle',error:{kind:'scaleConnectFailed',deviceId:'A',timestamp:new Date().toISOString()}}});
    for(let i=0;i<10;i++)await Promise.resolve();
    t.mock.timers.tick(90000);
    for(let i=0;i<10;i++)await Promise.resolve();
    await client.refreshDevices();
    assert(calls.every(([method,path])=>method==='GET'&&path==='/devices'));
    assert.equal(typeof client.recoverPreferredScale,'undefined');
    assert.equal(client.connection.scaleConnected,false);
  }finally{client.close();}
});

test('重量数据流断开不冒充BLE断开，原生断开仍清理主秤状态',t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']});
  const {client,send}=nativeFixture();
  const first=Date.now()-100;
  try{
    const scale={id:'A',type:'scale',state:'connected'};
    send('/devices',{devices:[scale],connectionStatus:{phase:'ready'}});
    send('/scale/snapshot',{timestamp:new Date(first).toISOString(),weight:12});
    assert.equal(client.connection.scaleStale,false);
    const old=client.sockets.get('/scale/snapshot');old.onclose();
    assert.equal(client.connection.scaleConnected,true);
    assert.equal(client.connection.scaleStreamConnected,false);
    assert.equal(client.connection.scaleStale,true);
    assert.equal(client.snapshot.scale,null);
    t.mock.timers.tick(2000);
    send('/scale/snapshot',{status:'connected'});
    assert.equal(client.connection.scaleStale,true);
    old.onmessage({data:JSON.stringify({timestamp:new Date(first+1).toISOString(),weight:99})});
    assert.equal(client.snapshot.scale,null);
    send('/scale/snapshot',{timestamp:new Date(first+2).toISOString(),weight:13});
    assert.equal(client.connection.scaleStreamConnected,true);
    assert.equal(client.connection.scaleStale,false);
    send('/scale/snapshot',{status:'disconnected'});
    assert.equal(client.connection.scaleConnected,false);
    assert.equal(client.snapshot.devices[0].state,'disconnected');
    assert.equal(client.snapshot.scale,null);
  }finally{client.close();}
});

test('坏设备列表不把旧connected缓存当作新读回',async()=>{
  for(const invalid of [{},null,{devices:[]}]){
    const client=new DecaidClient('http://preview.invalid');
    client.snapshot.devices=[{id:'A',type:'scale',state:'connected'}];
    client.get=async()=>invalid;
    await assert.rejects(client.refreshDevices(),e=>e.code==='apiInvalidResponse');
    assert.equal(client.snapshot.devices[0].state,'connected');
  }
});
