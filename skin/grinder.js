// Use our Decaid driver; the skin never owns a Bluetooth connection.
const PLUGIN = 'thiscup-crystal.reaplugin';
const ENDPOINT = `/plugins/${PLUGIN}/ui`;
const MODES = { manual: 1, timed: 2, smart: 3 };
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

export class GrinderError extends Error {
  constructor(message, code = 'grinder_error') { super(message); this.name = 'GrinderError'; this.code = code; }
}

export function validateGrinderConfig(input) {
  if (!input || typeof input !== 'object') throw new GrinderError('请先读取小方参数', 'invalid_config');
  const out = {};
  for (const [key, max, label] of [['grindSize',1500,'间距'],['motorRpm',1500,'刀盘转速'],['feedRpm',150,'进豆转速']]) {
    const value = input[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > max) {
      throw new GrinderError(`${label}须为 1–${max} 的整数`, 'invalid_config');
    }
    out[key] = value;
  }
  if (!Object.hasOwn(MODES, input.bootMode)) throw new GrinderError('请选择研磨模式', 'invalid_config');
  out.bootMode = input.bootMode;
  return out;
}

function profileIdentity(value) {
  // This is an explicit ProfileRecord identity supplied by the host UI, never
  // workflow.id or a name. Names are metadata and are not unique in Decaid.
  const profileId = value?.profileId;
  if (typeof profileId !== 'string' || !profileId.trim()) return null;
  const profile = value?.profile || value;
  if (!profile || typeof profile.title !== 'string' || !profile.title.trim()) throw new GrinderError('请先选择咖啡方案', 'missing_profile');
  return { key: JSON.stringify(['decaid-profile', profileId]), profileId, title:profile.title };
}

export function createGrinderClient({ baseUrl, fetchImpl = globalThis.fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now() } = {}) {
  const rawBase = baseUrl || `${globalThis.location?.protocol || 'http:'}//${globalThis.location?.hostname || 'localhost'}:8080`;
  const base = rawBase.replace(/\/$/, '').replace(/\/api\/v1$/, '') + '/api/v1';
  let generation = 0, operation = null, cached = null, inflightRead = null;
  let readRevision=0, observer=null, seenDevice=false;
  let connectionTask=null, selectionTask=null, readAllTask=null;
  const listeners = new Set();
  const publish = value => { cached = clone(value); for (const fn of listeners) { try { fn(clone(cached)); } catch {} } return clone(cached); };
  async function request(path, method = 'GET', body, timeoutMs = 75000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(base + path, { method, headers: { Accept:'application/json', ...(body !== undefined ? {'Content-Type':'application/json'} : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal:controller.signal, cache:'no-store' });
      const data = await response.json().catch(() => {
        if (response.ok && method === 'GET' && path.startsWith('/store/')) {
          throw new GrinderError('研磨方案库返回的数据无法识别', 'recipe_store_unavailable');
        }
        return null;
      });
      if (!response.ok) {
        const conflict=response.status===409&&data?.outcome==='conflict';
        const error=new GrinderError(data?.connectionError?.message||data?.error||data?.message||(conflict?'Decaid 暂未接受连接请求，请查看设备连接状态':`小方接口返回 ${response.status}`),data?.code||(conflict?'connection_conflict':`http_${response.status}`));
        error.details=data;error.status=response.status;throw error;
      }
      if (data?.ok === false) throw new GrinderError(data.error || '小方未完成操作', data.code || 'device_rejected');
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new GrinderError('小方操作未确认，请读取状态后再试', 'timeout');
      throw error;
    } finally { clearTimeout(timer); }
  }
  const command = async (commandId, params = {}) => {
    const data = await request(ENDPOINT, 'POST', { commandId, params });
    return data?.result;
  };
  function check(token) { if (token !== generation) throw new GrinderError('操作已停止', 'cancelled'); }
  function invalidate(observation,reason) {
    readRevision++;
    return publish({...cached,state:'unknown',observation,observationReason:reason,
      busy:Boolean(operation)||cached?.busy===true,operation:operation||cached?.operation||null});
  }
  function closeSocket(owner) {
    owner.clearTimer(owner.retryTimer);owner.retryTimer=null;
    const socket=owner.socket;owner.socket=null;owner.open=false;
    if(socket){socket.onopen=socket.onmessage=socket.onerror=socket.onclose=null;try{socket.close();}catch{}}
  }
  function lostObservation(owner,reason) {
    if(observer!==owner||owner.suspended)return;
    closeSocket(owner);
    if(!seenDevice&&cached?.observation==='unavailable'&&cached?.observationReason==='no_device'){owner.suspended=true;return;}
    invalidate('unknown',reason);
    // Retry the notification connection only during an outage, never poll BLE
    // or HTTP in the background. Every restored socket gets a complete GET.
    owner.retryTimer=owner.setTimer(()=>{owner.retryTimer=null;openSocket(owner);},Math.min(1000*2**owner.retries++,15000));
  }
  function openSocket(owner) {
    if(observer!==owner||owner.socket||owner.suspended)return;
    if(typeof owner.WebSocketImpl!=='function'){invalidate('unknown','socket_unsupported');return;}
    let socket;
    try {socket=new owner.WebSocketImpl(base.replace(/^http/,'ws').replace(/\/api\/v1$/,'/ws/v1')+`/plugins/${PLUGIN}/changed`);}
    catch {lostObservation(owner,'socket_error');return;}
    owner.socket=socket;
    socket.onopen=()=>{
      if(observer!==owner||owner.socket!==socket)return;
      owner.open=true;invalidate('checking','socket_open');
      getState().catch(()=>{});
    };
    socket.onmessage=()=>{
      if(observer!==owner||owner.socket!==socket||!owner.open)return;
      invalidate('checking','changed');getState().catch(()=>{});
    };
    socket.onerror=()=>{if(owner.socket===socket)lostObservation(owner,'socket_error');};
    socket.onclose=()=>{if(owner.socket===socket)lostObservation(owner,'socket_closed');};
  }
  async function getState() {
    if (inflightRead) return inflightRead;
    inflightRead = (async () => {
      while(true) {
        const revision=readRevision,owner=observer;
        try {
          const raw = await request(`${ENDPOINT}?state=1`, 'GET', undefined, 8000);
          // A changed event, reconnect or page restore invalidates a response
          // already in transit. Do not publish its old idle; fetch once more.
          if(revision!==readRevision){if(owner&&!observer)return clone(cached);continue;}
          if(!raw||typeof raw.connected!=='boolean'||typeof raw.busy!=='boolean'||!['idle','grinding','unknown','error'].includes(raw.state))throw new GrinderError('小方状态尚未确认', 'invalid_state');
          seenDevice ||= raw.connected||raw.busy||raw.state==='grinding';
          const noDevice=!raw.connected&&!seenDevice;
          if(owner&&raw.connected&&owner.suspended){owner.suspended=false;openSocket(owner);}
          const incompatible=raw.multiDevice!==true;
          const observation=incompatible?'unknown':raw.preferencesReady===false?'checking':noDevice?'unavailable':!raw.connected?'unknown':owner&&!owner.open?'checking':['unknown','error'].includes(raw.state)?'unknown':'ready';
          if(owner&&observation==='ready')owner.retries=0;
          return publish({ ...raw, available:true, connected:raw.connected, deviceBusy:raw.busy||!!raw.grind, busy:Boolean(operation)||!!raw.grind||raw.busy||raw.state==='grinding', operation:operation||raw.operation, config:raw.config ? clone(raw.config) : null, values:raw.values || {}, observedAt:now(),observation,observationReason:incompatible?'incompatible_driver':noDevice?'no_device':!raw.connected?'device_disconnected':owner&&!owner.open?'socket_pending':null });
        } catch (error) {
          if(revision!==readRevision){if(owner&&!observer)return clone(cached);continue;}
          if (error.code === 'invalid_state') {
            // A malformed response is not proof that the plugin is absent or old.
            // Retain the last verified identity, block apply/start, and retry observation.
            if(owner)lostObservation(owner,'invalid_state');
            else invalidate('unknown','invalid_state');
            throw error;
          }
          if (error.status === 404) {
            if(owner){owner.suspended=true;closeSocket(owner);}
            return publish({ available:false, connected:false, state:'unavailable', busy:Boolean(operation)||cached?.busy===true, operation:operation||cached?.operation||null, config:null, values:{}, observedAt:now(),observation:seenDevice?'unknown':'unavailable',observationReason:'plugin_missing' });
          }
          if(owner)lostObservation(owner,'read_failed');
          else invalidate('unknown','read_failed');
          throw error;
        }
      }
    })().finally(() => { inflightRead = null; });
    return inflightRead;
  }
  function observe({WebSocketImpl=globalThis.WebSocket,setTimer=(...args)=>globalThis.setTimeout(...args),clearTimer=(...args)=>globalThis.clearTimeout(...args)}={}) {
    if(observer)return observer.stop;
    const owner={WebSocketImpl,setTimer,clearTimer,socket:null,open:false,retries:0,retryTimer:null,suspended:false};
    observer=owner;
    owner.stop=()=>{if(observer!==owner)return;observer=null;closeSocket(owner);invalidate('unknown','observation_stopped');};
    refreshObservation();return owner.stop;
  }
  async function refreshObservation() {
    if(!observer){observe();return getState().catch(()=>clone(cached));}
    const owner=observer;owner.suspended=false;owner.clearTimer(owner.retryTimer);owner.retryTimer=null;
    invalidate('checking','refresh');
    try {
      const state=await getState();
      if(observer===owner&&!owner.suspended)openSocket(owner);
      return state;
    } catch {return clone(cached);}
  }
  // Only the explicitly opened panel needs diagnostics. A forbidden /plugins
  // response cannot distinguish missing from unloaded.
  async function pluginStatus() {
    try {
      const entries=await request('/plugins','GET',undefined,3000);
      if(!Array.isArray(entries)||!entries.every(p=>typeof p?.id==='string'))return null;
      const plugin=entries.find(p=>p.id===PLUGIN);
      if(!plugin)return 'missing';
      return plugin.loaded===false?'unloaded':null;
    }catch{return null;}
  }
  const supported=id=>typeof id==='string'&&id.startsWith(`plugin:${PLUGIN}:crystal:`);
  async function listDevices({scan=false}={}) {
    if(scan)await request('/devices/scan?connect=false');
    const [native,current]=await Promise.all([request('/devices'),getState()]);
    const all=new Map((current.devices||[]).map(d=>[d.id,{...d,available:false}]));
    for(const d of (Array.isArray(native)?native:native?.devices||[])){
      if(supported(d?.id))all.set(d.id,{...all.get(d.id),...d,alias:all.get(d.id)?.alias||'',available:d.available!==false});
      else if(d?.type==='grinder'&&typeof d.id==='string')all.set(d.id,{id:d.id,name:d.name||d.id,state:d.state,readOnly:true});
    }
    if(current.deviceId&&!all.has(current.deviceId))all.set(current.deviceId,{id:current.deviceId,name:current.deviceName,alias:current.deviceAlias,available:false,state:'disconnected'});
    return [...all.values()].map(d=>({...d,selected:d.id===current.deviceId}));
  }
  function selectDevice(id) {
    if(connectionTask||selectionTask)return Promise.reject(new GrinderError('请等待当前连接或切换完成','busy'));
    selectionTask=selectDeviceOnce(id).finally(()=>{selectionTask=null;});
    return selectionTask;
  }
  async function selectDeviceOnce(id) {
    if(!supported(id))throw new GrinderError('请在 Decaid 中管理其他驱动的磨豆机','invalid_device');
    if(operation)throw new GrinderError('请等待当前操作完成','busy');
    // Known devices are already in the fresh driver snapshot. Native discovery
    // is needed only for a newly scanned device, not every picker selection.
    const current=await getState();
    if(current?.multiDevice!==true)throw new GrinderError('请先更新磨豆机插件','incompatible_driver');
    const device=(current.devices||[]).find(d=>d.id===id)||(await listDevices()).find(d=>d.id===id);
    if(!device)throw new GrinderError('未发现该磨豆机，请重新扫描','not_found');
    if(current.deviceId===id)return current;
    await command('selectDevice',{deviceId:id,name:device.name});
    invalidate('checking','device_selected');
    const state=await getState();
    if(state.deviceId!==id)throw new GrinderError('磨豆机选择已改变，请重新选择','device_changed');
    return state;
  }
  async function renameDevice(id,name) {
    if(!supported(id))throw new GrinderError('请在 Decaid 中管理其他驱动的磨豆机','invalid_device');
    const alias=String(name??'').trim();
    if(!alias||alias.length>24)throw new GrinderError('名称须为1–24个字符','invalid_name');
    if(!(await listDevices()).some(d=>d.id===id))throw new GrinderError('未发现该磨豆机','not_found');
    await command('renameDevice',{deviceId:id,name:alias});
    invalidate('checking','device_renamed');await getState();return listDevices();
  }
  function selectedId() {
    if(!cached?.deviceId)throw new GrinderError('请先选择磨豆机','missing_device');
    return cached.deviceId;
  }
  function sameDevice(state,id) {if(state.deviceId!==id)throw new GrinderError('磨豆机选择已改变，请重新读取后操作','device_changed');}
  function connect(expectedId=cached?.deviceId) {
    // Share concurrent explicit clicks; a failed request is never auto-replayed.
    if(connectionTask)return connectionTask;
    if(operation||selectionTask)return Promise.reject(new GrinderError('请等待当前操作完成','busy'));
    connectionTask=connectOnce(expectedId).finally(()=>{connectionTask=null;});
    return connectionTask;
  }
  async function connectOnce(expectedId) {
    const current = await getState();
    if (!current.available) throw new GrinderError('小方插件不可用，请检查安装和自动加载；仍可正常冲煮', 'not_installed');
    if(current.preferencesReady===false)throw new GrinderError('设备偏好正在读取，请稍后重试','preferences_loading');
    if(current.multiDevice!==true)throw new GrinderError('请先更新磨豆机插件','incompatible_driver');
    if(!current.deviceId)throw new GrinderError('请先在更换磨豆机中明确选择设备','missing_device');
    if(expectedId!==undefined)sameDevice(current,expectedId);
    if (!supported(current.deviceId))throw new GrinderError('请在 Decaid 中管理其他驱动的磨豆机','invalid_device');
    if (current.connected) return current;
    const id=current.deviceId;
    // Decaid owns connection decisions; discovery remains an explicit UI action.
    try { await request('/devices/connect', 'PUT', { deviceId:id }); }
    catch (error) {
      if (error.status===404 && error.details?.error===`Device not found: ${id}`)
        error.code='device_discovery_required';
      throw error;
    }
    invalidate('checking','device_connected');const state = await getState();sameDevice(state,id);
    return state;
  }
  async function ensureReady(deviceId) {
    const state = await getState();sameDevice(state,deviceId);
    if(state.multiDevice!==true)throw new GrinderError('请先更新磨豆机插件','incompatible_driver');
    if(state.preferencesReady!==true)throw new GrinderError('设备偏好正在读取，请稍后重试','preferences_loading');
    if (!state.available) throw new GrinderError('小方插件不可用，请检查安装和自动加载', 'not_installed');
    if (!state.connected) throw new GrinderError('小方未连接', 'not_connected');
    if (state.workflowReady !== true) throw new GrinderError('当前曲线尚未确认，请重载配套小方插件并等待状态同步', 'workflow_unconfirmed');
    if (state.initialized === false || state.deviceBusy || state.state !== 'idle') throw new GrinderError('小方正在运行、调距或读取参数，请等待完成', 'busy');
  }
  async function run(kind, fn) {
    if (operation||connectionTask||selectionTask) throw new GrinderError('请等待当前操作完成', 'busy');
    const token = ++generation; operation = kind;publish({...cached,busy:true,operation:kind});
    try { return await fn(token); }
    finally { if (generation === token) operation = null; await getState().catch(() => {}); }
  }
  async function waitForOperation(receipt, token, deviceId, kind, instanceId) {
    if (!receipt?.operationId) throw new GrinderError('小方未返回操作凭据，请先读取状态', 'missing_receipt');
    const deadline=now()+80000;
    while (true) {
      check(token); const state=await getState(); check(token);sameDevice(state,deviceId);
      if (!state.available||!state.connected) throw new GrinderError('小方连接已中断；操作不会自动重试', 'not_connected');
      const record=state.operations?.find(item=>item.id===receipt.operationId);
      if (!instanceId || state.commandFence?.instanceId!==instanceId ||
          (receipt.instanceId!==undefined && receipt.instanceId!==instanceId) ||
          (receipt.kind!==undefined && receipt.kind!==kind) || (record && record.kind!==kind))
        throw new GrinderError('磨豆机操作回执无法确认，请检查设备；不会重复发送','receipt_mismatch');
      if (record?.status==='done') return state;
      if (record?.status==='error') throw new GrinderError(record.error||'小方未完成操作', record.code||'device_rejected');
      if (record?.status==='cancelled') throw new GrinderError(record.error||'操作已停止', 'cancelled');
      if (now()>=deadline) throw new GrinderError('小方操作未确认，请读取状态；不会重复发送', 'timeout');
      await sleep(200);
    }
  }
  function observedFence() {
    const fence=cached?.commandFence;
    if(typeof fence?.instanceId!=='string'||!Number.isSafeInteger(fence.revision)) throw new GrinderError('请先读取小方状态，再明确应用或开始；插件需支持停止保护', 'missing_fence');
    return clone(fence);
  }
  async function atomicCommand(kind,config,token,commandFence,beforeSend,expectedWorkflow,deviceId) {
    await ensureReady(deviceId);check(token);beforeSend?.();
    const receipt=await command(kind,{deviceId,config,commandFence,expectedWorkflow});check(token);
    const result=await waitForOperation(receipt,token,deviceId,kind,commandFence.instanceId);
    if(kind==='apply'){
      const v=result.values;
      if(result.parametersConfirmed===false||!v||v.targetAngle!==config.grindSize||v.motorRpm!==config.motorRpm||v.feedRpm!==config.feedRpm)
        throw new GrinderError('设备读回与请求参数不一致，请重新读取；未确认应用成功', 'settings_unconfirmed');
    }
    return result;
  }
  async function apply(input,{beforeSend,expectedWorkflow}={}) {
    const config = validateGrinderConfig(input), commandFence=observedFence(),deviceId=selectedId();
    return run('applying', token => atomicCommand('apply',config,token,commandFence,beforeSend,clone(expectedWorkflow),deviceId));
  }
  async function start(input,{beforeSend,expectedWorkflow}={}) {
    if (Number.isInteger(input?.grindSize) && input.grindSize < 10)
      throw new GrinderError('刀距过近，拒绝启动。', 'gap_too_small');
    const config = validateGrinderConfig(input), commandFence=observedFence(),deviceId=selectedId();
    if (config.motorRpm <= 0) throw new GrinderError('启动前请设置刀盘转速', 'invalid_config');
    return run('starting', token => atomicCommand('start',config,token,commandFence,beforeSend,clone(expectedWorkflow),deviceId));
  }
  async function stop() {
    // Stop must not wait behind adjustment or a pending start sequence.
    if(!cached?.deviceId)await getState();
    const deviceId=selectedId(),instanceId=cached?.commandFence?.instanceId,token=++generation; operation = 'stopping';
    invalidate('checking','stop_requested');
    let result;
    try {
      const receipt=await command('stop',{deviceId});
      result=await waitForOperation(receipt,token,deviceId,'stop',receipt?.instanceId??instanceId);
      return result;
    } finally {
      if(token===generation){
        operation=null;
        // A pre-stop poll cannot confirm idle. Show a rejection immediately,
        // keeping Stop available until the next fresh observation.
        invalidate('checking','stop_result');
        const refresh=getState().catch(()=>{});
        if(result)await refresh;
      }
    }
  }
  function readAll() {
    if(readAllTask&&readAllTask.id===cached?.deviceId)return readAllTask.promise;
    const task={id:cached?.deviceId};
    task.promise=(async()=>{
      if(!cached?.deviceId)await getState();const deviceId=task.id=selectedId(),instanceId=cached?.commandFence?.instanceId;
      return run('reading',async token=>{
        const receipt=await command('readAll',{deviceId});
        return waitForOperation(receipt,token,deviceId,'readAll',receipt?.instanceId??instanceId);
      });
    })().finally(()=>{if(readAllTask===task)readAllTask=null;});
    readAllTask=task;return task.promise;
  }
  const recipeStore = '/store/thiscup-crystal-recipes-v3';
  const isMap = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const storeUnavailable = () => new GrinderError('研磨方案库未能完整读取，请重试', 'recipe_store_unavailable');
  let recipeListStatus = null;

  // Hive stores the UTF-8 key length in one byte. Hash each full ID with
  // FNV-1a 64 using browser primitives available on plain LAN HTTP.
  function fingerprint(id) {
    let hash = 0xcbf29ce484222325n;
    for (const byte of new TextEncoder().encode(JSON.stringify(id))) {
      hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
    }
    return hash.toString(16).padStart(16, '0');
  }
  const recipeKey = (deviceId, profileId) => `d-${fingerprint(deviceId)}-p-${fingerprint(profileId)}`;
  const matchesIdentity = (record, deviceId, profileId) =>
    record?.schemaVersion === 4 && record.deviceId === deviceId && record.profileId === profileId;
  const readStore = path => request(path, 'GET', undefined, 8000);

  function recipeConfig(record) {
    if (typeof record?.title !== 'string' || !record.title.trim()) return null;
    try { return validateGrinderConfig(record.config); }
    catch { return null; }
  }

  async function getRecipe(profile) {
    const identity = profileIdentity(profile);
    if (!identity) return null;
    if (!cached) await getState();
    if (!cached?.deviceId) return null;
    const deviceId = selectedId(), {profileId} = identity;
    const record = await readStore(`${recipeStore}/${recipeKey(deviceId, profileId)}`).catch(() => undefined);
    sameDevice(await getState(), deviceId);
    if (record === null) return null;
    const config = matchesIdentity(record, deviceId, profileId) && recipeConfig(record);
    if (!config) throw storeUnavailable();
    return config;
  }

  async function listRecipes() {
    if (!cached) await getState();
    const deviceId = cached?.deviceId;
    const entries = await readStore(recipeStore + '?full=1').catch(() => null);
    sameDevice(await getState(), deviceId);
    if (!isMap(entries)) {
      recipeListStatus = 'unavailable';
      throw storeUnavailable();
    }
    const recipes = [];
    recipeListStatus = 'complete';
    for (const [key, record] of Object.entries(entries)) {
      const {deviceId:owner, profileId} = record ?? {};
      const config = recipeConfig(record);
      if (!config || record.schemaVersion !== 4 || typeof owner !== 'string' || !owner ||
          typeof profileId !== 'string' || !profileId || key !== recipeKey(owner, profileId)) {
        recipeListStatus = 'partial';
        continue;
      }
      if (owner === deviceId) recipes.push({...record, key, config});
    }
    return recipes;
  }

  async function saveRecipe(profile, input, {beforeSend}={}) {
    const identity = profileIdentity(profile);
    if (!identity) throw new GrinderError('请先从方案库选择曲线，再保存研磨方案', 'missing_profile_identity');
    if (!cached) await getState();
    const deviceId = selectedId(), {profileId, title} = identity, config = validateGrinderConfig(input);
    const path = `${recipeStore}/${recipeKey(deviceId, profileId)}`;
    const existing = await readStore(path).catch(() => { throw storeUnavailable(); });
    if (existing !== null && !matchesIdentity(existing, deviceId, profileId)) {
      throw new GrinderError('保存位置已有其他身份的记录，请保留草稿', 'recipe_identity_conflict');
    }
    const record = {schemaVersion:4, deviceId, profileId, title, config, updatedAt:new Date(now()).toISOString()};
    sameDevice(await getState(), deviceId);
    beforeSend?.();
    await request(path, 'POST', record);
    const saved = await readStore(path).catch(() => null);
    if (!matchesIdentity(saved, deviceId, profileId) || saved.title !== title || saved.updatedAt !== record.updatedAt ||
        Object.keys(config).some(field => saved.config?.[field] !== config[field])) {
      throw new GrinderError('研磨方案保存后读回不一致，请重新读取', 'recipe_unconfirmed');
    }
    sameDevice(await getState(), deviceId);
    return clone(saved);
  }
  return { getState, observe, refreshObservation, pluginStatus, listDevices, selectDevice, renameDevice, connect, readAll, apply, start, stop, getRecipe, listRecipes, saveRecipe,
    subscribe(fn) { listeners.add(fn); if (cached) fn(clone(cached)); return () => listeners.delete(fn); },
    get recipeListStatus() { return recipeListStatus; },
    get cachedState() { return clone(cached); }
  };
}
