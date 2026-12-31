import {isUsageEnvironment} from './usage.js?v=0.2.51';
export const CUP_ENDPOINT='https://stats.zhouchenxing.com/usage-stats/api/v1/cup-events';
const ROOT='/store/onecup-cup-outbox',RECEIPTS='/store/onecup-cup-receipts';
const RECOVERY='/store/onecup-cup-recovery';
const RETRY=15*60*1000;
// Only named analysis fields leave the tablet. Keep in sync with the service.
const analysisKeys=new Set(`
profile workflow measurements result bean taste device versions
version title steps notes author description beverage_type target_volume target_volume_count_start target_weight tank_temperature
id name dose yield temperature targetDoseWeight targetYield targetTemperature context steamSettings hotWaterData rinseData hotWaterSettings rinseSettings customLimit
coffeeName coffeeRoaster grindSetting grinderModel coffeeAge coffeeOrigin coffeeVariety coffeeProcess flowCalibration
pump pressure flow transition sensor seconds weight volume exit limiter condition type value range
extras hyperex plugin pulseCount skip limit ip_flow_limit thisCupBeanId thisCupBeanSnapshot
machine scale time timestamp state substate subState profileFrame frameNumber frameNumberExt
groupTemperature targetGroupTemperature groupPressure groupFlow mixTemperature headTemperature steamTemperature setMixTemperature setHeadTemperature setGroupFlow setGroupPressure
targetPressure targetFlow waterTemperature steamPressure pressureGoal flowGoal temperatureGoal
weightFlow timerValue stale elapsed espressoVolume totalVolume volumePour volumePreinfuse volumeTotal
annotations espressoNotes enjoyment actualDoseWeight actualYield stopReason duration actual_yield_source last_recorded_scale_weight last_recorded_scale_weight_source measurement_span_seconds timezone iana utc_offset_minutes
roast process date origin variety roaster openedAt like acid sweet sweetness bitter note flavors
model platform machine_id identity_status onecup decaid decaid_build firmware system system_source
`.trim().split(/\s+/));
const extraKeys=new Set('hyperex plugin pulseCount skip limit ip_flow_limit thisCupBeanId thisCupBeanSnapshot'.split(' '));
function analysisSnapshot(value,parent=''){
 if(Array.isArray(value))return value.map(item=>analysisSnapshot(item,parent));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value)
  .filter(([key])=>(parent==='extras'?extraKeys:analysisKeys).has(key))
  .map(([key,item])=>[key,analysisSnapshot(item,key)]));
 return typeof value==='string'&&/^\s*data:/i.test(value)?null:value;
}
const forbidden=key=>{
 const normalized=String(key).toLowerCase().replace(/[^a-z0-9]/g,'');
 return ['token','password','secret','accesskey','apikey','authorization','credential','serialnumber','macaddress','deviceid'].some(part=>normalized.includes(part))||
  ['serial','serialno','ip','ipaddress','localip','baseurl','hostname','url','address'].includes(normalized);
};
export function cleanSnapshot(value,depth=0){
 if(depth>40)throw Error('Telemetry snapshot is too deep');
 if(value===null||typeof value==='boolean'||typeof value==='string')return value;
 if(typeof value==='number')return Number.isFinite(value)?value:null;
 if(Array.isArray(value))return value.map(v=>cleanSnapshot(v,depth+1));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k,v])=>!forbidden(k)&&v!==undefined).map(([k,v])=>[k,cleanSnapshot(v,depth+1)]));
 return null;
}
const pick=(value,keys)=>Object.fromEntries(keys.map(k=>[k,value?.[k]??null]));
export const beanSnapshot=bean=>bean?cleanSnapshot(pick(bean,['id','name','roast','process','date','origin','variety','roaster','openedAt'])):null;
const canonical=value=>value&&typeof value==='object'?(Array.isArray(value)?value.map(canonical):Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]))):value;
const stable=value=>JSON.stringify(canonical(value));
export async function digest(value,cryptoImpl=globalThis.crypto){
 const bytes=await cryptoImpl.subtle.digest('SHA-256',new TextEncoder().encode(stable(value)));
 return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export async function machineIdentity(machineInfo,cryptoImpl=globalThis.crypto){
 const raw=machineInfo?.serialNumber;
 if(!['string','number'].includes(typeof raw)||(typeof raw==='number'&&(!Number.isSafeInteger(raw)||raw<=0))||/^(unknown|null|none|undefined|0)$/i.test(String(raw).trim())||!String(raw).trim()||String(raw).length>128||/[\u0000-\u001f]/.test(String(raw)))return {machine_id:null,identity_status:'unknown'};
 return {machine_id:await digest(['onecup-decent-machine-v1',String(raw).trim()],cryptoImpl),identity_status:'known'};
}
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
export function cupPayload(shot,{feedback=null,bean=null,info=null,machineInfo=null,machine=null,host=null,timezone=null,onecupVersion=null}={}){
 const context=shot.workflow?.context??{},a=shot.annotations??{},points=shot.measurements??[];
 const lastWeight=[...points].reverse().find(p=>finite(p.scale?.weight)!==null)?.scale?.weight;
 const machinePoints=points.filter(p=>p.machine?.timestamp);
 const elapsed=machinePoints.length?(Date.parse(machinePoints.at(-1).machine.timestamp)-Date.parse(machinePoints[0].machine.timestamp))/1000:null;
 const usedBeanId=context.extras?.thisCupBeanId;
 const savedBean=context.extras?.thisCupBeanSnapshot;
 const selectedBean=feedback&&Object.hasOwn(feedback,'bean')?feedback.bean:usedBeanId&&savedBean?.id===usedBeanId?savedBean:usedBeanId&&bean?.id===usedBeanId?bean:null;
 const taste=feedback?pick(feedback,['like','acid','sweet','bitter','note','flavors']):{like:null,acid:null,sweet:null,bitter:null,note:a.espressoNotes??null,flavors:null};
 if(feedback&&Object.hasOwn(feedback,'like'))taste.enjoyment=feedback.like===null?null:({like:10,neutral:5,dislike:0}[feedback.like]??null);
 else if(a.enjoyment!==undefined){
  taste.enjoyment=a.enjoyment;
  if(finite(a.enjoyment)!==null)taste.like=a.enjoyment>=8?'like':a.enjoyment>=4?'neutral':'dislike';
 }
 return analysisSnapshot(cleanSnapshot({
  profile:shot.workflow?.profile??null,
  workflow:shot.workflow??null,
  measurements:points,
  result:{timestamp:shot.timestamp??null,stopReason:shot.stopReason??null,annotations:a,actualDoseWeight:finite(a.actualDoseWeight),actualYield:finite(a.actualYield),actual_yield_source:finite(a.actualYield)!==null?'shot.annotations.actualYield':null,last_recorded_scale_weight:finite(lastWeight),last_recorded_scale_weight_source:'shot.measurements.scale.weight',duration:finite(shot.duration),measurement_span_seconds:finite(elapsed),timezone},
  bean:feedback&&Object.hasOwn(feedback,'bean')&&feedback.bean===null?null:beanSnapshot(selectedBean)??{id:context.extras?.thisCupBeanId??null,name:context.coffeeName??null,roaster:context.coffeeRoaster??null},
  taste,
  device:{model:machineInfo?.model??null,platform:host?.platform??null,...(machine??{machine_id:null,identity_status:'unknown'})},
  versions:{onecup:onecupVersion,decaid:info?.fullVersion??info?.version??null,decaid_build:info?.buildNumber??null,firmware:machineInfo?.version??null,system:host?.osVersion??host?.systemVersion??info?.osVersion??info?.systemVersion??null,system_source:host?.osVersion?'host.osVersion':host?.systemVersion?'host.systemVersion':info?.osVersion?'info.osVersion':info?.systemVersion?'info.systemVersion':null}
 }));
}
async function optional(client,path){try{return await client.get(path)}catch(e){if(e.status===404)return null;throw e}}
export function createCupReporter({isEnabled=()=>false,getContext,getClient,getInstallationId,getMetadata=()=>({}),fetchImpl=globalThis.fetch?.bind(globalThis),cryptoImpl=globalThis.crypto,now=()=>Date.now(),setTimer=setTimeout,clearTimer=clearTimeout,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),events=globalThis.window,pendingStorage,onError=()=>{}}){
 let timer=null,active=false,busy=false,disposed=false;
 const volatileStores=new Map(),identities=new Map(),writing=new Set();
 let recoveryIssue=null,recoveryScanAt=0,recoverySource=null,deliveryIssue=null,discarded=null;
 const memory=(key=pendingKey())=>{if(!volatileStores.has(key))volatileStores.set(key,new Map());return volatileStores.get(key)};
 const context=()=>{try{return getContext()}catch{return {}}};
 const native=()=>{const c=context();return isUsageEnvironment(c)&&Array.isArray(c.settings?.simulatedDevices)&&c.settings.simulatedDevices.length===0};
 const allowed=()=>isEnabled()&&native();
 const settled=()=>{const c=context();return native()&&c.connection?.connected===true&&c.connection.machineConnected===true&&c.connection.stale===false&&!c.busy&&['idle','schedidle','sleeping','needswater'].includes(c.machineState)};
 const idle=()=>isEnabled()&&settled();
 function schedule(delay=30000){if(timer!==null)clearTimer(timer);timer=null;if(active&&!disposed)timer=setTimer(()=>{timer=null;void flush()},delay)}
 async function queueEvent(shot,{type='shot_completed',feedback=null,bean=null,metadata=null,revision=null,occurred_at=null,installId=null,client=getClient()}={}){
  if(!allowed()||!client||client!==getClient()||!shot?.id||!['shot_completed','assessment_saved'].includes(type))return false;
  const id=installId??getInstallationId();if(!id)throw Error('Persistent installation identity is unavailable');
  const contextKey=await digest(['onecup-cup-context-v1',shot.id],cryptoImpl);
  let m=metadata??getMetadata();
  const savedContext=await optional(client,`/store/onecup-cup-context/${contextKey}`);
  if(type==='assessment_saved')m=savedContext??{onecupVersion:m.onecupVersion};
  const identity=m.machine??await machineIdentity(m.machineInfo,cryptoImpl);
  if(type==='shot_completed'&&!savedContext){
   const frozen={machineInfo:pick(m.machineInfo,['model','version']),machine:identity,info:pick(m.info,['version','fullVersion','buildNumber']),host:pick(m.host,['platform','osVersion','systemVersion']),onecupVersion:m.onecupVersion??null,timezone:m.timezone??null};
   await client.post(`/store/onecup-cup-context/${contextKey}`,frozen);
  }
  const payload=cupPayload(shot,{...m,machine:identity,feedback,bean});
  const eventId=await digest({install_id:id,shot_id:shot.id,event_type:type,...(type==='assessment_saved'?(installId?{revision}:{payload,revision}):{})},cryptoImpl);
  const receipt=await optional(client,`${RECEIPTS}/${eventId}`);if(receipt?.event_id===eventId)return true;
  const path=`${ROOT}/${eventId}`;let entry=await optional(client,path);
  if(!entry){
   const occurred=occurred_at??new Date(now()).toISOString();
   entry={consent:1,event:{schema:1,event_id:eventId,install_id:id,product:'this_cup',shot_id:shot.id,event_type:type,occurred_at:occurred??new Date(now()).toISOString(),payload},next_at:0,attempts:0,last_error:null};
   await client.post(path,entry);
   const saved=await client.get(path);if(stable(saved)!==stable(entry))throw Error('Cup outbox was not confirmed');
  }
  void flush();return true;
 }
 const markerStorage=()=>pendingStorage??globalThis.localStorage;
 const pendingKey=()=> 'onecup.cup.pending.v1:'+String(context().apiUrl??'');
 function pending(storageKey=pendingKey()){
  const rows=JSON.parse(markerStorage().getItem(storageKey)||'{}');
  if(!rows||typeof rows!=='object'||Array.isArray(rows)||Object.values(rows).some(v=>!v||typeof v.shot_id!=='string'||!['shot_completed','assessment_saved'].includes(v.type)))throw Error('Pending cup markers are unreadable');
  return rows;
 }
 function savePending(rows,storageKey=pendingKey()){markerStorage().setItem(storageKey,JSON.stringify(rows));if(markerStorage().getItem(storageKey)!==JSON.stringify(rows))throw Error('Pending cup marker was not saved')}
 function remember(shotId,options={}){
  if(!allowed()||!shotId)return false;
  const key=(options.type??'shot_completed')+':'+shotId+(options.revision?':'+options.revision:'');
  const metadata=cleanSnapshot(options.metadata??getMetadata());
  const marker={consent:1,...(options.snapshot?{snapshot:options.snapshot,installId:options.installId}:{}),shot_id:shotId,type:options.type??'shot_completed',feedback:cleanSnapshot(options.feedback??null),bean:beanSnapshot(options.bean),metadata,revision:options.revision??null,occurred_at:options.occurred_at??new Date(now()).toISOString(),next_at:0};
  const storageKey=pendingKey();memory(storageKey).set(key,marker);
  const rows=pending(storageKey);rows[key]=marker;savePending(rows,storageKey);
  if(options.identityPromise){
   const identityKey=JSON.stringify([storageKey,key]),tracking={pending:true};identities.set(identityKey,tracking);
   void Promise.resolve(options.identityPromise).then(()=>{
    if(disposed)return;
    const latest=pending(storageKey),current=latest[key]??memory(storageKey).get(key);
    if(current&&identities.get(identityKey)===tracking){
     const updated={...current,metadata:cleanSnapshot(options.metadata??{})};
     latest[key]=updated;memory(storageKey).set(key,updated);savePending(latest,storageKey);
    }
   }).catch(error=>onError(error,{persisted:false})).finally(()=>{
    tracking.pending=false;if(storageKey===pendingKey())void flush();
   });
  }
  return true;
 }
 function forget(shotId,type,revision,storageKey=pendingKey()){const key=type+':'+shotId+(revision?':'+revision:'');memory(storageKey).delete(key);const rows=pending(storageKey);delete rows[key];savePending(rows,storageKey)}
 async function enqueue(shot,options={}){
  if(!allowed()||options.client&&options.client!==getClient())return false;
  const storageKey=pendingKey();
  if(options.type==='assessment_saved'&&!options.revision){
   const bytes=new Uint8Array(16);cryptoImpl.getRandomValues(bytes);
   options={...options,revision:[...bytes].map(v=>v.toString(16).padStart(2,'0')).join(''),occurred_at:new Date(now()).toISOString()};
  }
  const key=JSON.stringify([storageKey,'assessment_saved:'+shot?.id+':'+options.revision]);
  if(options.type==='assessment_saved'){
   if(writing.has(key))return false;
   const snapshot=analysisSnapshot(cleanSnapshot(pick(shot,['id','timestamp','duration','workflow','measurements','annotations','stopReason'])));
   options={...options,snapshot,installId:getInstallationId(),feedback:cleanSnapshot(options.feedback??null),bean:beanSnapshot(options.bean),metadata:cleanSnapshot(options.metadata??getMetadata())};
   shot=snapshot;
   writing.add(key);
  }
  try{remember(shot?.id,options)}catch(error){onError(error,{persisted:false})}
  try{const result=await queueEvent(shot,options);if(result)try{forget(shot.id,options.type??'shot_completed',options.revision,storageKey)}catch{}return result}
  catch(error){onError(error,{persisted:false});throw error}
  finally{writing.delete(key)}
 }
 function settleMarker(key,expected,next,storageKey=pendingKey()){
  const current=memory(storageKey).get(key);
  if(current&&stable(current)===expected){if(next)memory(storageKey).set(key,next);else memory(storageKey).delete(key)}
  const latest=pending(storageKey);
  if(stable(latest[key])!==expected)return;
  if(next)latest[key]=next;else delete latest[key];
  savePending(latest,storageKey);
 }
 async function clearDelivered(client,key,path){
  const receipt=await optional(client,`${RECEIPTS}/${key}`);
  if(receipt?.event_id!==key)return false;
  await client.delete(path);return true;
 }
 // Reporting is off: drop unsent copies. Decaid's own shot history, saved
 // reviews and beans are separate records and are never touched here.
 function discardMarkers(){
  const storage=markerStorage(),keys=new Set([pendingKey(),...volatileStores.keys()]);
  if(typeof storage.key==='function')for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith('onecup.cup.pending.v1:'))keys.add(key)}
  volatileStores.clear();identities.clear();
  for(const key of keys)if(storage.getItem(key)!==null)storage.removeItem(key);
 }
 async function discard(){
  if(!native())return;
  try{discardMarkers()}catch(error){onError(error,{persisted:true,reason:'storage'})}
  const client=getClient();
  if(!client||discarded===client||!settled())return;
  busy=true;
  try{
   for(const root of [ROOT,RECOVERY])for(const key of Object.keys(await optional(client,root+'?full=1')??{})){
    if(isEnabled()||client!==getClient()||!settled())return;
    await client.delete(`${root}/${key}`);
   }
   recoveryIssue=deliveryIssue=null;discarded=client;
  }catch(error){onError(error,{persisted:true,reason:'storage'})}finally{busy=false}
 }
 async function flush({force=false}={}){
  if(active&&!disposed&&!busy&&!isEnabled()){await discard();schedule();return}
  if(!active||disposed||busy||!idle()){schedule();return}
  discarded=null;
  const client=getClient(),storageKey=pendingKey();if(!client){schedule();return}busy=true;
  try{
   let markers={},markerStoreReadable=true;try{markers=pending(storageKey)}catch(error){markerStoreReadable=false;onError(error,{persisted:false})}
   markers={...markers,...Object.fromEntries(memory(storageKey))};
   // Decaid storage survives the skin's WebView origin changing after an update.
   const recovery=new Map();
   if(recoverySource!==storageKey){recoverySource=storageKey;recoveryIssue=null;deliveryIssue=null;recoveryScanAt=0}
   if(force||now()>=recoveryScanAt){
    try{
     const backup=await optional(client,RECOVERY+'?full=1')??{};
     recoveryIssue=null;recoveryScanAt=now()+RETRY;
     for(const [hash,row] of Object.entries(backup)){
      if(!/^[a-f0-9]{64}$/.test(hash)||!row?.marker?.shot_id||row.key!=='shot_completed:'+row.marker.shot_id)continue;
      if(row.marker.consent!==1){await client.delete(RECOVERY+'/'+hash);continue}
      recovery.set(row.key,RECOVERY+'/'+hash);
      markers[row.key]??=row.marker;
      recoveryIssue??={shotId:row.marker.shot_id,reason:'history',backedUp:true};
     }
    }catch(error){onError(error,{persisted:true,reason:'storage'})}
   }
   for(const [key,marker] of Object.entries(markers)){
    if(!idle()||client!==getClient())break;
    if(writing.has(JSON.stringify([storageKey,key]))||marker.next_at>now()&&!force||identities.get(JSON.stringify([storageKey,key]))?.pending)continue;
    const expected=stable(marker);
    // Queued by a version that never asked. Do not send it after opt-in.
    if(marker.consent!==1){if(markerStoreReadable)settleMarker(key,expected,null,storageKey);continue}
    try{
     let shot=marker.snapshot,previous;
     if(shot&&shot.id!==marker.shot_id)throw Error('Pending cup history mismatch');
     if(!shot)for(let attempt=0;attempt<4;attempt++){
      if(!idle()||client!==getClient())throw Error('Machine became busy');
      if(marker.type==='shot_completed')await wait(500);
      try{shot=await client.shot(marker.shot_id)}catch(error){
       if(error?.status===404)throw Object.assign(Error('Cup history unavailable'),{historyMissing:true});
       throw error;
      }
      if(shot?.id!==marker.shot_id)throw Error('Pending cup history mismatch');
      const fingerprint=stable([shot.workflow,shot.measurements,shot.stopReason,shot.timestamp,shot.duration,shot.annotations?.actualDoseWeight,shot.annotations?.actualYield]);
      if(marker.type!=='shot_completed'||previous===fingerprint)break;
      previous=fingerprint;
      if(attempt===3)throw Error('Finished cup is still changing');
     }
     if(!idle()||client!==getClient()||storageKey!==pendingKey())break;
     if(await queueEvent(shot,{...marker,client})){
      if(markerStoreReadable)settleMarker(key,expected,null,storageKey);
      else if(stable(memory(storageKey).get(key))===expected)memory(storageKey).delete(key);
      if(recovery.has(key)){
       await client.delete(recovery.get(key));
       if(recoveryIssue?.shotId===marker.shot_id)recoveryIssue=null;
      }
     }
    }catch(error){
     const reason=error.historyMissing?'history':'retry';
     let next={...marker,next_at:now()+RETRY,reason,missing:reason==='history'?(marker.missing??0)+1:0};
     onError(error,{persisted:markerStoreReadable,reason,shotId:marker.shot_id});
     if(next.missing>=3&&marker.type==='shot_completed'&&markerStoreReadable&&idle()&&client===getClient()&&storageKey===pendingKey()){
      try{
       // Only move the original marker once. Never overwrite a backup
       // with a different marker or adopt the next installation's identity.
       if(!recovery.has(key)){
        const path=RECOVERY+'/'+await digest(key,cryptoImpl);
        const installId=marker.installId??getInstallationId();
        if(!installId)throw Error('Persistent installation identity is unavailable');
        const backup={key,marker:{...next,installId}};
        await client.post(path,backup);
        if(stable(await client.get(path))!==stable(backup))throw Error('Cup recovery not confirmed');
       }
       recoveryIssue={shotId:marker.shot_id,reason,backedUp:true};
       recoveryScanAt=now()+RETRY;
       next=null;
      }catch(e){next.reason='storage';onError(e,{persisted:false,reason:'storage',shotId:marker.shot_id})}
     }
     if(markerStoreReadable)settleMarker(key,expected,next,storageKey);
     else if(stable(memory(storageKey).get(key))===expected)memory(storageKey).set(key,next);
    }
   }
   const rows=await optional(client,ROOT+'?full=1')??{};
   // Surface the first retained rejection from this scan, without another
   // store, transport attempt or update lock. A matching receipt wins.
   let retained=null;
   const noteRejection=entry=>{retained??={shotId:entry.event.shot_id,reason:entry.last_error}};
   for(const [key,entry]of Object.entries(rows)){
    if(client!==getClient()||!idle())break;
    if(!entry?.event||entry.event.event_id!==key)continue;
    const path=`${ROOT}/${key}`;
    if(entry.consent!==1){await client.delete(path);continue}
    // A receipt remains authoritative even if an older page resurrected a
    // queue row or its reservation would otherwise delay the next attempt.
    if(await clearDelivered(client,key,path))continue;
    if(client!==getClient()||storageKey!==pendingKey()||!idle())break;
    if(['too_large','conflict','invalid'].includes(entry.last_error)){noteRejection(entry);continue}
    if(entry.next_at>now()&&!force)continue;
    const previousAttempt={attempts:entry.attempts??0,next_at:entry.next_at??0};
    entry.attempts=previousAttempt.attempts+1;entry.next_at=now()+RETRY;
    await client.post(path,entry);
    if(await clearDelivered(client,key,path))continue;
    // Reserving the retry interval is asynchronous: recheck the machine and
    // source immediately before transport, and undo an unused reservation.
    if(!active||disposed||client!==getClient()||storageKey!==pendingKey()||!idle()){
     const reserved=await optional(client,path);
     if(reserved&&stable(reserved)===stable(entry))await client.post(path,{...reserved,...previousAttempt});
     await clearDelivered(client,key,path);
     break;
    }
    try{
     const response=await fetchImpl(CUP_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...entry.event,payload:analysisSnapshot(entry.event.payload)}),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
     if(!response.ok){const error=Error('Cup upload failed');error.status=response.status;throw error}
     const ack=await response.json();if(ack.accepted!==true||ack.event_id!==key)throw Error('Cup acknowledgement mismatch');
     await client.post(`${RECEIPTS}/${key}`,{event_id:key,acknowledged_at:new Date(now()).toISOString()});
     if((await client.get(`${RECEIPTS}/${key}`))?.event_id!==key)throw Error('Cup receipt was not confirmed');
     await client.delete(path);
    }catch(error){
     entry.last_error=error.status===413?'too_large':error.status===409?'conflict':error.status>=400&&error.status<500&&![408,429].includes(error.status)?'invalid':'retry';
     await client.post(path,entry);
     if(!await clearDelivered(client,key,path)){
      if(entry.last_error!=='retry')noteRejection(entry);
      onError(error,{event_id:key,persisted:true,permanent:entry.last_error!=='retry'});
     }
    }
   }
   if(client===getClient()&&storageKey===pendingKey()&&idle())deliveryIssue=retained;
  }catch(error){onError(error,{persisted:false})}finally{busy=false;schedule()}
 }
 function pendingState(){
  try{
   let blocked=false,issue=null;
   const sourceKeys=new Set([pendingKey(),...volatileStores.keys()]),storage=markerStorage();
   if(typeof storage.key==='function'&&Number.isInteger(storage.length)){
    for(let index=0;index<storage.length;index++){
     const key=storage.key(index);if(typeof key==='string'&&key.startsWith('onecup.cup.pending.v1:'))sourceKeys.add(key);
    }
   }
   for(const key of sourceKeys){
    for(const marker of Object.values({...pending(key),...Object.fromEntries(volatileStores.get(key)??[])})){
     blocked=true;
     const reason=key!==pendingKey()?'source':marker.reason;
     if(reason)issue??={shotId:marker.shot_id,reason};
    }
   }
   return {blocked,issue:issue??(recoverySource===pendingKey()?recoveryIssue??deliveryIssue:null)};
  }catch{return {blocked:true,issue:{shotId:null,reason:'storage'}}}
 }
 const online=()=>void flush({force:true});
 return {get hasPendingLocal(){return pendingState().blocked},get pendingIssue(){return pendingState().issue},enqueue,remember,flush,start(){if(disposed||active)return;active=true;events?.addEventListener('online',online);schedule(0)},stop(){active=false;if(timer!==null)clearTimer(timer);timer=null},dispose(){this.stop();disposed=true;events?.removeEventListener('online',online)}};
}
