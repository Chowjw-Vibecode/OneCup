import test from 'node:test';
import assert from 'node:assert/strict';
import {DecaidClient} from '../client.js';
for(const phase of ['info','write','readback']){
 test('Stop cancels a late '+phase+' result without another poll or a false start',async()=>{
  const c=new DecaidClient('http://fixture.invalid'),calls=[];
  let reached,resume;
  const waiting=new Promise(resolve=>reached=resolve);
  const paused=new Promise(resolve=>resume=resolve);
  const gate=async step=>{if(step===phase){reached();await paused}};
  c.get=async path=>{
   if(path.endsWith('info')){calls.push('info');await gate('info');return {GHC:false}}
   if(!calls.includes('write')){calls.push('idle');return {state:{state:'idle'}}}
   calls.push('readback');await gate('readback');return {state:{state:'espresso'}};
  };
  c.put=async path=>{
   if(path==='/machine/state/idle'){calls.push('stop');return}
   assert.equal(path,'/machine/state/espresso');calls.push('write');await gate('write');
  };
  const start=c.command('espresso');
  await waiting;await c.command('stop');resume();
  await assert.rejects(start,{code:'apiUnknownState'});
  const stages=['info','idle','write','readback'];
  assert.deepEqual(calls,[...stages.slice(0,stages.indexOf(phase)+1),'stop']);
  assert.equal(c.writeBusy,false);
 });
}
for(const action of ['espresso','steam','hotwater','flush']){
 test(action+' preflight cannot outlive stop or a connection change',async()=>{
  for(const cancel of ['stop','close','needswater','heating','sleeping']){
   const c=new DecaidClient('http://fixture.invalid'),writes=[];
   let release;
   const state=new Promise(resolve=>release=resolve);
   c.get=async p=>p.endsWith('info')?{GHC:false}:state;
   c.put=async path=>writes.push(path);
   const start=c.command(action);
   await Promise.resolve();
   if(cancel==='stop')await c.command('stop');
   if(cancel==='close')c.close();
   release({state:{state:['stop','close'].includes(cancel)?'idle':cancel}});
   await assert.rejects(start);
   assert.deepEqual(writes,cancel==='stop'?['/machine/state/idle']:[]);
  }
 });
}
