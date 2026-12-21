import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeOnlineProfile,saveOnlineRecord} from '../online-profile-service.js';
import {profileLibraryData} from '../profile-library-data.js';
import {referenceMatches} from '../profile-library.js';
import {profileIntroModel} from '../profile-intro.js';
import {DecaidClient} from '../client.js';
import {mountBeans} from '../beans.js';

const original=profileLibraryData['Adaptive v3'].referenceProfile;
test('在线预览与保存统一拒绝负数和越界计量段，保留零',async()=>{
 const valid={...original,target_volume_count_start:0,steps:[{...original.steps[0],pump:'flow',flow:0}]};
 assert.equal(normalizeOnlineProfile(valid).steps[0].flow,0);
 for(const [profile,field] of [[{...valid,target_volume_count_start:1},'target_volume_count_start'],
  [{...valid,steps:[{...valid.steps[0],flow:-2}]},'steps.0.flow'],[{...valid,tank_temperature:-1},'tank_temperature']]){
  const error={code:'invalidProfile',field};
  assert.throws(()=>normalizeOnlineProfile(profile),error);await assert.rejects(saveOnlineRecord({}, {profile}),error);
 }
});
test('同名删段及计量段、水箱温度、版本改变不再命中实测或显示库版本简介',()=>{
 for(const patch of [{steps:original.steps.slice(0,1)},{target_volume_count_start:original.target_volume_count_start+1},{tank_temperature:20},{version:'changed'}]){
  const profile={...original,...patch};assert.equal(referenceMatches(profile,original),false);
  const m=profileIntroModel({profile});assert.match(m.description,/参考版不同/);
  assert.notEqual(m.description,profileLibraryData['Adaptive v3'].guide.summary);
 }
});

test('豆仓清零页自动跟随秤连接、过期、断开和主秤切换，不因重量变化反复渲染',async t=>{
 const old=globalThis.document,root={setAttribute(){},remove(){},addEventListener(k,fn){this[k]=fn}};
 globalThis.document={createElement:()=>root,addEventListener(){},removeEventListener(){}};
 let tick,renders=0,current={connected:false};
 t.mock.method(globalThis,'setInterval',fn=>{tick=fn});
 Object.defineProperty(root,'innerHTML',{set(html){this.html=html;renders++}});
 const client={get:async path=>path==='/store/thiscup/beans'?{version:1,beans:[{id:'1',name:'Test'}]}:null};
 const tares=[],getScale=()=>current;
 const panel=mountBeans({append(){}},{client,getScale});t.after(()=>{panel.dismiss();globalThis.document=old});
 const click=action=>root.click({target:{closest:selector=>selector==='[data-bean-action]'?{dataset:{beanAction:action}}:null}});
 await new Promise(resolve=>setImmediate(resolve));await click('weigh');await click('net');
 assert.match(root.html,/data-bean-action="manualZero"/);
 current={client,connected:true,id:'A',weight:0,tare:()=>tares.push('A')};tick();
 assert.match(root.html,/data-bean-action="zero"/);
 const before=renders;current={...current,weight:10};tick();assert.equal(renders,before);
 for(const change of [{stale:true},{connected:false},{weight:null}]){
  const live=current;current={...live,...change};tick();assert.match(root.html,/data-bean-action="manualZero"/);
  current=live;tick();assert.match(root.html,/data-bean-action="zero"/);
 }
 current={...current,id:'B',tare:()=>tares.push('B')};tick();assert.deepEqual(tares,[]);
 await click('zero');assert.deepEqual(tares,['B']);assert.match(root.html,/beanWeight/);
});

test('豆仓旧清零按钮不跨连接、断开、主秤切换或等待空闲期间的换秤执行',async t=>{
 const old=globalThis.document;const root={setAttribute(){},remove(){},addEventListener(k,fn){this[k]=fn}};
 globalThis.document={createElement:()=>root,addEventListener(){},removeEventListener(){}};

 const client={get:async path=>path==='/store/thiscup/beans'?{version:1,beans:[{id:'1',name:'Test'}]}:null};
 let state={connected:false},calls=0,swap=false;
 client.requireIdle=async()=>{if(swap)state.id='C'};
 client.put=async path=>{assert.equal(path,'/scale/tare');calls++};
 const getScale=()=>({...state,client,tare:check=>DecaidClient.prototype.tare.call(client,check)});
 const panel=mountBeans({append(){}},{client,getScale});t.after(()=>{panel.dismiss();globalThis.document=old});
 const click=async action=>root.click({target:{closest:selector=>selector==='[data-bean-action]'?{dataset:{beanAction:action}}:null}});
 await new Promise(resolve=>setImmediate(resolve));await click('weigh');await click('net');
 assert.match(root.innerHTML,/data-bean-action="manualZero"/);
 state={connected:true,id:'A',weight:2};await click('manualZero');assert.equal(calls,0);
 assert.match(root.innerHTML,/data-bean-action="zero"/);
 state.id='B';await click('zero');assert.equal(calls,0);
 state.connected=false;await click('zero');assert.equal(calls,0);assert.match(root.innerHTML,/manualZero/);
 state.connected=true;await click('manualZero');swap=true;await click('zero');assert.equal(calls,0);
 swap=false;await click('zero');assert.equal(calls,1);assert.match(root.innerHTML,/beanWeight/);
});
