import {brandMarkup} from "./brand.js?v=0.2.48";
import {guardDismissClick} from "./dismiss-guard.js?v=0.2.48";
const GP_TEXT = {
  zh: {title:'研磨准备',profile:'当前曲线',other:'读取其他方案',saved:'已保存到当前曲线',draft:'尚未应用',matched:'已读取曲线方案',device:'使用磨豆机当前参数',gap:'刀盘间距',rpm:'刀盘转速',feed:'进豆转速',manual:'手动',timed:'定时',smart:'智能',mode:'启动模式',apply:'应用参数',save:'保存研磨方案',start:'开始研磨',stop:'停止研磨',back:'返回',read:'读取设备',connect:'连接',connecting:'正在连接',connected:'已连接',disconnected:'未连接',unavailable:'小方插件不可用',idle:'待机',grinding:'研磨中',unknown:'调整中',error:'设备异常',reading:'正在读取',applying:'正在应用',starting:'正在启动',stopping:'正在停止',applied:'参数已应用',failed:'操作未完成',empty:'还没有保存的方案',search:'搜索方案',borrow:'借用',borrowed:'已载入草稿',cancel:'取消',done:'完成',clear:'清空',range:'范围',invalid:'请输入范围内的整数',close:'返回冲煮',live:'设备读数',noProfile:'未选曲线',loading:'正在读取方案',note:'应用到磨豆机；保存到曲线',ready:'准备好了',finished:'研磨结束',missing:'请先读取完整参数',retry:'重试连接'},
  en: {title:'Prepare to grind',profile:'Current profile',other:'Load recipe',saved:'Saved to this profile',draft:'Not applied',matched:'Profile recipe loaded',device:'Using grinder settings',gap:'Burr gap',rpm:'Burr speed',feed:'Feed speed',manual:'Manual',timed:'Timed',smart:'Smart',mode:'Start mode',apply:'Apply settings',save:'Save grind recipe',start:'Start grinding',stop:'Stop grinder',back:'Back',read:'Read grinder',connect:'Connect',connecting:'Connecting',connected:'Connected',disconnected:'Disconnected',unavailable:'CRYSTAL plugin unavailable',idle:'Idle',grinding:'Grinding',unknown:'Adjusting',error:'Device error',reading:'Reading',applying:'Applying',starting:'Starting',stopping:'Stopping',applied:'Settings applied',failed:'Action failed',empty:'No saved recipes yet',search:'Search recipes',borrow:'Use recipe',borrowed:'Loaded as draft',cancel:'Cancel',done:'Done',clear:'Clear',range:'Range',invalid:'Enter a whole number within range',close:'Back to brewing',live:'Device readings',noProfile:'No profile selected',loading:'Loading recipe',note:'Apply to grinder · Save to profile',ready:'Ready',finished:'Grinding finished',missing:'Read the complete settings first',retry:'Reconnect'}
};
const GP_FIELDS = {grindSize:{label:'gap',unit:'μm',max:1500},motorRpm:{label:'rpm',unit:'rpm',max:1500},feedRpm:{label:'feed',unit:'rpm',max:150}};
const GP_MODES = ['smart','timed','manual'];
GP_TEXT.zh.unavailableNote='请在 Decaid 插件页检查小方是否已安装并启用自动加载。';
GP_TEXT.en.unavailableNote='Check installation and auto-load in Decaid Plugins.';
Object.assign(GP_TEXT.zh,{previousSettings:'上次设置 · 设备待确认',needsSettings:'设备参数待确认；请填入或借用有效方案，再明确应用',deviceRead:'已读取设备参数',readKept:'设备读数已更新，当前草稿保留',connectedRead:'已连接 · 已读取设备参数',connectedRecipe:'已连接 · 已读取曲线方案',unconfirmed:'尚未确认',timedNote:'时长：在磨豆机上设置',syncing:'正在同步'});
Object.assign(GP_TEXT.en,{previousSettings:'Previous settings · Device not confirmed',needsSettings:'Device settings are unconfirmed. Enter or borrow a valid recipe, then apply it.',deviceRead:'Grinder settings loaded',readKept:'Device readings updated; your draft is unchanged',connectedRead:'Connected · Grinder settings loaded',connectedRecipe:'Connected · Profile recipe loaded',unconfirmed:'Not yet confirmed',timedNote:'Duration is set on the grinder',syncing:'Syncing'});
Object.assign(GP_TEXT.zh,{savedTo:'已保存到',savedAfterChange:'当前曲线已更换，请返回后重新打开小方。',saveNeedsProfile:'重试保存研磨方案',profileChanged:'曲线已更换或发生冲突，请返回后重新打开小方。草稿未应用。'});
Object.assign(GP_TEXT.en,{savedTo:'Saved to',savedAfterChange:'The current profile changed. Go back and reopen the grinder.',saveNeedsProfile:'Retry saving recipe',profileChanged:'The profile changed or has a conflict. Go back and reopen the grinder. Your draft has not been applied.'});
Object.assign(GP_TEXT.zh,{changeDevice:'更换磨豆机',chooseDevice:'选择磨豆机',deviceName:'磨豆机名称',rename:'改名',saveName:'保存名称',scan:'扫描设备',noDevices:'未发现磨豆机',choose:'使用这台',emptyGuide:'在研磨页保存方案后，可在这里借用。',selectedDevice:'当前选择',unknownDevice:'选择磨豆机',deviceChanged:'设备已切换，正在读取对应方案',nameRequired:'请输入名称（最多24个字）',deviceConflict:'设备已切换，请确认当前磨豆机后再操作'});
Object.assign(GP_TEXT.en,{changeDevice:'Change grinder',chooseDevice:'Choose a grinder',deviceName:'Grinder name',rename:'Rename',saveName:'Save name',scan:'Scan',noDevices:'No grinders found',choose:'Use this grinder',emptyGuide:'Save a grind recipe to a profile to reuse it here.',selectedDevice:'Selected',unknownDevice:'Choose a grinder',deviceChanged:'Grinder changed. Loading its recipe…',nameRequired:'Enter a name (up to 24 characters)',deviceConflict:'The selected grinder changed. Check the device before continuing.'});
Object.assign(GP_TEXT.zh,{recipeUnread:'曲线方案暂时无法读取',partialRecipes:'部分研磨方案暂时无法读取',unavailableRecipes:'研磨方案列表暂时无法读取',retryRecipes:'请稍后重新打开方案列表。'});
Object.assign(GP_TEXT.en,{recipeUnread:'Profile recipe unavailable',partialRecipes:'Some grind recipes are unavailable',unavailableRecipes:'Grind recipes are unavailable',retryRecipes:'Reopen the recipe list to try again.'});
const GP_ERRORS = {
  gap_too_small: ['刀距过近，拒绝启动。', 'Burr gap too small. Start refused.'],
  invalid_config: ['请检查刀盘间距、转速和研磨模式，数值须为允许范围内的整数。', 'Check the burr gap, speeds and grinding mode. Enter whole numbers within the allowed ranges.'],
  missing_profile: ['请先选择咖啡方案。', 'Choose a coffee profile first.'],
  device_rejected: ['磨豆机未完成操作，请读取状态后再试。', 'The grinder could not complete this action. Read its status before trying again.'],
  timeout: ['磨豆机尚未确认结果，请先读取状态；命令不会自动重发。', 'Grinder did not confirm. Check status. No auto-retry.'],
  cancelled: ['操作已取消。', 'The operation was cancelled.'],
  invalid_state: ['磨豆机状态尚未确认，请重新读取。', 'The grinder status is unconfirmed. Read its status again.'],
  not_installed: ['请在 Decaid 插件页检查小方是否已安装并启用自动加载。', 'Check CRYSTAL installation and auto-load in Decaid Plugins.'],
  receipt_mismatch: ['操作结果未确认，请查看磨豆机，必要时使用实体停止键。', 'Result unconfirmed. Check the grinder and use its physical stop if needed.'],
  not_found: ['未发现小方，请通电并关闭其他连接小方的应用。', 'No CRYSTAL grinder was found. Turn it on and disconnect it from other apps.'],
  selected_device_offline: ['选定磨豆机不在线，请开机后重试；不会连接另一台。', 'The selected grinder is offline. Turn it on and try again. Another grinder will not be connected automatically.'],
  ambiguous_device: ['发现多台磨豆机，请先选择要使用的一台。', 'More than one grinder was found. Choose the grinder you want to use.'],
  missing_device: ['请先选择磨豆机。', 'Choose a grinder first.'],
  device_discovery_required: ['Decaid 当前未发现这台磨豆机。请进入“更换磨豆机 → 扫描设备”，找到设备后再连接。', 'Decaid has not discovered this grinder. Open “Change grinder → Scan”, find it, then connect again.'],
  device_changed: ['磨豆机已切换，请确认设备后再操作。', 'The selected grinder changed. Check the device before continuing.'],
  invalid_name: ['请输入有效的设备名称。', 'Enter a valid grinder name.'],
  duplicate_name: ['这个名称已被另一台磨豆机使用。', 'Another grinder already uses this name.'],
  invalid_device: ['设备不可用，请重新扫描。', 'This grinder is unavailable. Scan for devices again.'],
  preferences_loading: ['正在读取默认设备，请稍后重试。', 'Loading the preferred grinder. Please try again shortly.'],
  incompatible_driver: ['请更新配套磨豆机插件后再连接。', 'Update the companion grinder plugin before connecting.'],
  not_connected: ['磨豆机连接已中断，请重新连接；操作不会自动重试。', 'The grinder is disconnected. Reconnect it; the action will not be retried automatically.'],
  connection_conflict: ['Decaid 暂未接受连接请求，请查看设备连接状态后再操作。', 'Decaid has not accepted this connection request. Check its device connection status before continuing.'],
  workflow_unconfirmed: ['当前曲线尚未确认，请重载配套小方插件并等待状态同步。', 'The current coffee profile is unconfirmed. Reload the companion grinder plugin and wait for it to sync.'],
  busy: ['磨豆机正在运行、调距或读取参数，请等待完成。', 'The grinder is running, adjusting or reading settings. Wait for it to finish.'],
  missing_receipt: ['磨豆机未返回操作凭据，请先读取状态。', 'The grinder did not acknowledge the action. Read its status before trying again.'],
  missing_fence: ['请先读取磨豆机状态，再应用或开始；如仍失败，请更新配套插件。', 'Read the grinder status before applying settings or starting. Update the companion plugin if this persists.'],
  missing_profile_identity: ['无法唯一匹配当前曲线，请在方案库中确认后保存。研磨参数已保留。', 'The current profile could not be uniquely identified. Select it in the library, then save. Your grind settings are unchanged.'],
  settings_unconfirmed: ['设备读回与请求参数不一致，请重新读取；未确认应用成功。', 'Grinder readings do not match the requested settings. Read its status again; application is unconfirmed.'],
  recipe_store_unavailable: ['研磨方案存储暂时无法读取。', 'Grind recipe storage is unavailable.'],
  recipe_identity_conflict: ['保存位置与已有方案身份不符，请重新读取。', 'The stored recipe identity does not match. Read it again.'],
  recipe_unconfirmed: ['研磨方案保存后读回不一致，请重新读取。', 'The saved grind recipe could not be verified. Load it again before using it.'],
  grinder_error: ['研磨操作未完成，请读取磨豆机状态后再试。', 'The grinder action could not be completed. Read its status before trying again.']
};
export function grinderErrorMessage(error, language='zh') {
  const english=String(language).toLowerCase().startsWith('en');
  const message=typeof error?.message==='string'?error.message.trim():'';
  // Keep specific field/device details in Chinese; driver codes localize the
  // same failures in English without exposing untranslated backend messages.
  if(!english&&message&&/[\u3400-\u9fff]/u.test(message))return message;
  if(Object.hasOwn(GP_ERRORS,error?.code))return GP_ERRORS[error.code][english?1:0];
  const http=/^http_(\d{3})$/.exec(error?.code||'');
  if(http)return english?`The grinder service returned HTTP ${http[1]}. Check the connection and read its status again.`:`磨豆机接口返回 HTTP ${http[1]}，请检查连接并重新读取状态。`;
  if(message&&!/[\u3400-\u9fff\uf900-\ufaff]/u.test(message))return message;
  return GP_ERRORS.grinder_error[english?1:0];
}
const gpEscape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gpCopy = value => value == null ? null : JSON.parse(JSON.stringify(value));
const gpCanonical = value => Array.isArray(value)?value.map(gpCanonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,gpCanonical(value[key])])):value;
const gpProfileSnapshot = workflow => JSON.stringify(gpCanonical(workflow?.profile ?? workflow ?? null));

/** Mounts an isolated grinder dialog. Opening/typing never applies a recipe. */
export function mountGrinderUI(container,{client,getWorkflow,getProfileIdentity=()=>null,refreshProfileLibrary=null,onNotice=()=>{},onClose=()=>{},observationOnly=false,machineControl=null,resume=null}={}) {
  if (!container || !client?.grinder) throw new Error('Grinder container and client.grinder are required');
  const api=client.grinder, lang=document.documentElement.lang?.toLowerCase().startsWith('en')?'en':'zh', t=key=>GP_TEXT[lang][key]||key;
  const capturedWorkflow=gpCopy(getWorkflow?.() ?? null);
  const expectedWorkflow={id:capturedWorkflow?.id,profile:capturedWorkflow?.profile};
  const profile=gpCopy(capturedWorkflow?.profile ?? capturedWorkflow);
  let profileId=getProfileIdentity();
  const recipeProfile={profileId,profile};
  const profileSnapshot=gpProfileSnapshot(profile);
  const priorFocus=document.activeElement;
  let disposed=false, busy=false, polling=false, pollFailure='', state=api.cachedState||null, draft={}, dirty=false, note=t('loading'), failure='', recipes=[], view='main', editKey=null, editValue='', editFresh=true;
  let recipeLoaded=false,draftOwned=false,readbackSeeded=false,previousSettings=false;
  let connectionFailure='', initializing=true, recipePending=false, recipeUnavailable=false, recipeListStatus='complete';
  let confirmedBadge=null, badgeDeadline=0, badgeTimer=null;
  let devices=[], deviceCandidate=null, renameId=null, renameValue='', activeDeviceId=null, deviceRevision=0, switchingDevice=false, stopRequest=null;
  const deviceDrafts=resume?.profileSnapshot===profileSnapshot && resume.profileId===profileId
    ? resume.drafts : new Map();
  function keepDraft(){
    if(activeDeviceId&&draftOwned)deviceDrafts.set(activeDeviceId,{draft:gpCopy(draft),dirty,recipeLoaded});
    return {profileId,profileSnapshot,drafts:deviceDrafts};
  }
  const devicePending=()=>initializing||switchingDevice||(state?.deviceId||null)!==activeDeviceId;
  const nativeDeviceState=()=>client.connection?.deviceStreamConnected===false?null:client.snapshot?.devices?.find(d=>d.id===(state?.deviceId||activeDeviceId)&&d.type==='grinder')?.state;
  const nativeConnecting=()=>nativeDeviceState()==='connecting';
  const connectionStatusKey=()=>state?.available===false||connected()&&!uncertain()?null:nativeConnecting()?'connecting':client.connection?.deviceStreamConnected===false||nativeDeviceState()==='connected'?'syncing':null;
  const connectWaiting=()=>!connected()&&['connecting','connected'].includes(nativeDeviceState());
  const deviceCaption=()=>devicePending()?t('loading'):`${activeDeviceId?activeDeviceId.split(':').slice(-2).join(':').toUpperCase():''} · ${t(connectionStatusKey()||(connected()?'connected':'disconnected'))}`;
  const deviceLabel=()=>devicePending()?(lang==='en'?'Switching grinder…':'正在切换磨豆机…'):state?.deviceAlias||state?.deviceName||devices.find(d=>d.id===activeDeviceId)?.alias||devices.find(d=>d.id===activeDeviceId)?.name||t('unknownDevice');
  const deviceBlocked=()=>devicePending()||busy||Boolean(state?.busy||state?.grind)||running()||Boolean(machineControl?.active());
  async function explainUnavailable(revision){
    const status=await api.pluginStatus?.();
    if(disposed||revision!==deviceRevision||state?.available!==false)return;
    if(status==='unloaded')note=lang==='zh'?'插件已安装但未加载，请在 Decaid 插件页启用并开启自动加载。':'Installed but not loaded. Enable CRYSTAL and auto-load in Decaid Plugins.';
    if(status==='missing')note=lang==='zh'?'请在 Decaid 插件页安装并启用「小方 · CRYSTAL 控制器」。':'Install and enable the OneCup CRYSTAL controller in Decaid Plugins.';
    render(true);
  }
  function loadDeviceState(initial){
    stopRequest=null;
    const revision=++deviceRevision;
    keepDraft();
    if((initial?.deviceId||null)!==activeDeviceId){
      recipes=[];recipeListStatus='complete';failure='';connectionFailure='';
      if(view==='recipes'||view==='keypad')view='main';
    }
    state=initial;activeDeviceId=initial?.deviceId||null;
    const kept=activeDeviceId&&deviceDrafts.get(activeDeviceId);
    draftOwned=Boolean(kept);dirty=Boolean(kept?.dirty);recipeLoaded=Boolean(kept?.recipeLoaded);
    readbackSeeded=false;previousSettings=false;recipeUnavailable=false;
    draft=kept?gpCopy(kept.draft):{bootMode:GP_MODES.includes(initial?.config?.bootMode)?initial.config.bootMode:'manual'};
    syncDeviceSettings(initial);
    note=dirty?t('draft'):initial?.available===false?t('unavailableNote'):connectionNote();
    // Device readings are independent of the profile store. A slow lookup may
    // update this device only, and must preserve any draft the user has edited.
    recipePending=Boolean(profileId&&(!api.listDevices||activeDeviceId));
    if(recipePending)void loadProfileRecipe(revision);
    if(initial?.available===false)void explainUnavailable(revision);
    render();
  }
  async function loadProfileRecipe(revision){
    let recipe, unavailable=false;
    try{recipe=await api.getRecipe(recipeProfile);}catch{unavailable=true;}
    if(disposed||revision!==deviceRevision)return;
    recipePending=false;recipeUnavailable=unavailable;
    if(!draftOwned&&usableConfig(recipe)){
      draft=gpCopy(recipe);recipeLoaded=true;previousSettings=false;readbackSeeded=false;note=connectionNote();
    }
    render();
  }
  async function showDevices(scan=false){devices=await api.listDevices({scan});deviceCandidate=activeDeviceId||devices.find(d=>d.selected)?.id||null;view='devices';}

  let startRequested=false, sawGrinding=false, startInFlight=false, idleAfterGrinding=false, unsubscribe=null, timer=null;
  const root=document.createElement('div'); root.className='gp-overlay'; root.tabIndex=-1; root.setAttribute('role','dialog'); root.setAttribute('aria-modal','true'); root.setAttribute('aria-label',t('title'));
  container.appendChild(root);
  const connected=()=>Boolean(state?.connected);
  const compatible=()=>state?.available!==false&&typeof state?.busy==='boolean'&&['idle','grinding','unknown','error'].includes(state?.state);
  const uncertain=()=>['checking','unknown'].includes(state?.observation)||state?.state==='unknown'||state?.state==='error'||Boolean(state?.grind&&!state.grind.busy);
  const canStop=()=>connected()||uncertain()||state?.state==='grinding';
  const running=()=>state?.state==='grinding';
  const showStop=()=>busy||state?.busy||state?.operation||running()||uncertain();
  const blocked=()=>devicePending()||!compatible()||busy||Boolean(state?.busy||state?.grind)||running()||uncertain();
  const canRead=()=>connected()&&(!blocked()||(
    state.state==='error'&&state.available===true&&state.multiDevice===true&&state.preferencesReady===true&&
    !state.observationReason&&!devicePending()&&!busy&&!state.busy&&!state.grind&&!state.operation
  ));
  const usableConfig=value=>value&&Object.entries(GP_FIELDS).every(([key,{max}])=>Number.isInteger(value[key])&&value[key]>0&&value[key]<=max)&&GP_MODES.includes(value.bootMode);
  const configComplete=()=>Boolean(usableConfig(draft));
  const saveBlocked=()=>devicePending()||recipePending||busy||running()||!profile||(!profileId&&!refreshProfileLibrary)||!configComplete();
  const commandBlocked=()=>recipePending||!connected()||blocked()||!configComplete();
  const notify=(message)=>{note=message; failure=''; onNotice(message);};
  const cleanConfig=()=>({grindSize:Number(draft.grindSize),motorRpm:Number(draft.motorRpm),feedRpm:Number(draft.feedRpm),bootMode:draft.bootMode});
  const validReadback=next=>next?.parametersConfirmed!==false&&['targetAngle','motorRpm','feedRpm'].every(key=>Number.isInteger(next?.values?.[key])&&next.values[key]>0);
  function syncDeviceSettings(next){
    if(recipeLoaded||draftOwned)return false;
    const values=next?.values||{};
    // 4 and 5 mean stop and adjust. Only the three start modes are selectable.
    const bootMode=({1:'manual',2:'timed',3:'smart'})[values.bootSign]
      ||(GP_MODES.includes(next?.config?.bootMode)?next.config.bootMode:draft.bootMode);
    const measured={grindSize:values.targetAngle,motorRpm:values.motorRpm,feedRpm:values.feedRpm,bootMode};
    const confirmed=Boolean(next?.connected&&next.initialized!==false&&validReadback(next)&&usableConfig(measured));
    const saved=next?.configSource==='saved'&&usableConfig(next.config)?next.config:null;
    // Defaults and partial registers cannot fill missing fields. A previously
    // confirmed value stays labelled as historical when confirmation is lost.
    const config=confirmed?measured:saved;
    const changed=confirmed!==readbackSeeded||(config&&(!confirmed&&!previousSettings||Object.keys(measured).some(key=>config[key]!==draft[key])));
    if(config)draft=gpCopy(config);
    previousSettings=!confirmed&&Boolean(saved||previousSettings||readbackSeeded);
    readbackSeeded=confirmed;
    return Boolean(changed);
  }
  function connectionNote(){return connectionStatusKey()?t(connectionStatusKey()):previousSettings?t('previousSettings'):!connected()?t('disconnected'):recipeLoaded?t('connectedRecipe'):readbackSeeded?t('connectedRead'):t('needsSettings');}
  function finishClose(){
    if(disposed)return; disposed=true; clearInterval(timer); clearTimeout(badgeTimer); unsubscribe?.(); root.removeEventListener('click',click); root.removeEventListener('input',input); root.removeEventListener('keydown',keydown); root.remove(); onClose(); if(priorFocus?.isConnected)priorFocus.focus();
  }
  function acceptState(next){
    if(disposed||!next)return;
    // Socket activity alone does not confirm recovery of a failed read.
    if(next.deviceId!==activeDeviceId||next.observation==='ready'||next.observation==='unavailable'||next.observationReason==='device_disconnected')pollFailure='';
    if(initializing||switchingDevice){state=next;render(true);return;}
    if(api.listDevices&&((next.deviceId||null)!==activeDeviceId||next.available!==state?.available)){loadDeviceState(next);return;}
    state=next;
    const recovered=Boolean(connectionFailure&&connected()&&!uncertain());
    if(recovered){if(failure===connectionFailure)failure='';connectionFailure='';}
    const seeded=syncDeviceSettings(next);if(seeded&&!busy)note=connectionNote();
    if(startRequested&&next.connected){
      if(next.state==='grinding'){sawGrinding=true;note=t('grinding');}
      if(sawGrinding&&next.state==='idle'&&!next.busy){
        idleAfterGrinding=true;
        if(!startInFlight){notify(t('finished'));finishClose();return;}
      }
    }
    render(!seeded&&!recovered);
  }
  async function refresh(){
    if(disposed||polling)return; polling=true;
    const revision=deviceRevision;
    try{acceptState(await api.getState());}
    catch(error){if(!disposed&&revision===deviceRevision){pollFailure=grinderErrorMessage(error,lang);render(true);}}
    finally{polling=false;}
  }
  function dismissConnection(){
    if(failure===connectionFailure)failure='';
    connectionFailure='';note=connectionNote();render();
  }
  async function action(label,fn,{refreshAfter=true}={}){
    if(busy||disposed)return; busy=true; failure='';note=t(label);render();
    let succeeded=false;
    try{await fn();succeeded=true;}catch(error){if(!disposed){if(label!=='connecting')connectionFailure='';failure=grinderErrorMessage(error,lang);onNotice(failure);}}
    finally{busy=false;if(!disposed){if(refreshAfter||!succeeded)await refresh();render();}}
  }
  function statusLabel(){if(state?.available===false)return t('unavailable');if(connectionStatusKey())return t(connectionStatusKey());if(uncertain())return t('unconfirmed');if(!connected())return t('disconnected');return t(state?.state||'idle');}
  function badgePresentation(){
    const current={deviceId:state?.deviceId,label:statusLabel(),status:!connectionStatusKey()&&connected()?(running()?'running':'online'):'offline'};
    // Only bridge brief notification-to-GET gaps. Safety controls still consume
    // the immediate unconfirmed state; an outage or device change is never held.
    const transient=!connectionStatusKey()&&state?.observation==='checking'&&state?.observationReason==='changed'&&connected()&&confirmedBadge?.deviceId===state?.deviceId;
    if(transient){
      if(!badgeDeadline){badgeDeadline=Date.now()+300;badgeTimer=setTimeout(()=>{badgeTimer=null;if(!disposed)render(true);},300);}
      if(Date.now()<badgeDeadline)return confirmedBadge;
    }else{
      clearTimeout(badgeTimer);badgeTimer=null;badgeDeadline=0;
      confirmedBadge=state?.observation==='ready'?current:null;
    }
    return current;
  }
  function deviceStatus(id,initial){
    if(client.connection?.deviceStreamConnected===false)return t('syncing');
    const native=client.snapshot?.devices;
    const value=Array.isArray(native)?native.find(d=>d.id===id)?.state:initial;
    const key=value==='connected'?'connected':value==='connecting'?'connecting':'disconnected';
    return t(key)+(id===activeDeviceId?' · '+t('selectedDevice'):'');
  }
  function updateMachine(){
    if(disposed)return;
    if(view==='devices')for(const el of root.querySelectorAll('[data-device-status]')){
      const id=el.dataset.deviceStatus;
      const label=deviceStatus(id,devices.find(d=>d.id===id)?.state);
      if(el.textContent!==label)el.textContent=label;
    }
    const active=Boolean(machineControl?.active());
    root.classList.toggle('gp-machine-active',active);
    const stop=root.querySelector('[data-gp="machine-stop"]');
    if(stop)stop.hidden=!active||machineControl?.canStop?.()===false;
  }
  function activeLayer(){
    return connectionFailure?root.querySelector('.gp-error-modal'):view==='keypad'?root.querySelector('.gp-keypad-layer'):['recipes','devices','rename'].includes(view)?root.querySelector('.gp-subview'):null;
  }
  function syncLayerAccess(){
    const layer=activeLayer();
    // A visual shadow does not block hit testing. Inert also removes the
    // background from keyboard navigation; the handler below is the final gate.
    for(const child of root.querySelector('.gp-dialog')?.children||[])child.inert=Boolean(layer&&child!==layer);
  }
  function render(passive=false){
    if(disposed)return;
    updateMachine();
    const cardDisabled=blocked()?'disabled':'';
    const deviceValues=state?.values||{};
    const actualGap=deviceValues.servoAngle??deviceValues.observedSetting??state?.observedSetting;
    const actualRpm=deviceValues.motorRpm??deviceValues.observedRpm??state?.observedRpm;
    const actualFeed=deviceValues.feedRpm;
    const coldReadback=connected()&&!validReadback(state);
    const gapReading=devicePending()||!connected()?'— μm':coldReadback?t('unconfirmed'):actualGap!=null?`${actualGap} μm`:'— μm';
    const rpmReading=devicePending()||!connected()?'— rpm':coldReadback?'—':actualRpm!=null?`${actualRpm} rpm`:'— rpm';
    const feedReading=devicePending()||!connected()?'— rpm':coldReadback?'—':actualFeed!=null?`${actualFeed} rpm`:'— rpm';
    // Connection copy describes current state; action receipts remain historical.
    const connectionCopy=['connectedRecipe','connectedRead','previousSettings','needsSettings','disconnected','connecting','syncing'].some(key=>note===t(key));
    const currentNote=connectionCopy?connectionNote():note;
    const badgeView=badgePresentation(),status=badgeView.status;
    // Keep the layout with the badge during a brief changed -> GET gap.
    // Command guards still use the immediate, unconfirmed device state.
    const displayRunning=status==='running';
    const deviceFault=state?.state==='error'&&state.error ? grinderErrorMessage({message:state.error},lang) : '';
    const feedbackError=failure||deviceFault||pollFailure;
    const feedbackText=feedbackError||[recipeUnavailable?t('recipeUnread'):null,displayRunning?t('grinding'):currentNote].filter(Boolean).join(' · ');
    const deviceButton=root.querySelector('[data-gp=devices]');if(deviceButton){deviceButton.disabled=deviceBlocked();deviceButton.querySelector('strong').textContent=deviceLabel();deviceButton.querySelector('small').textContent=deviceCaption();}

    if(passive){
      root.querySelector('.gp-dialog')?.classList.toggle('is-running',displayRunning);
      root.querySelectorAll('.gp-run-actions>[data-gp="stop"]').forEach(el=>{el.hidden=!showStop();});
      const badge=root.querySelector('.gp-state');if(badge){if(badge.className!==`gp-state ${status}`)badge.className=`gp-state ${status}`;if(badge.textContent!==badgeView.label)badge.replaceChildren(document.createElement('i'),document.createTextNode(badgeView.label));}
      const live=root.querySelectorAll('.gp-live strong');if(live[0])live[0].textContent=gapReading;if(live[1])live[1].textContent=rpmReading;if(live[2])live[2].textContent=feedReading;
      const heading=root.querySelector('.gp-header h2');if(heading)heading.textContent=displayRunning?t('grinding'):t('title');
      root.querySelectorAll('[data-gp="stop"]').forEach(el=>{el.disabled=!canStop();});
      if(view==='main'){
        root.querySelectorAll('[data-gp="edit"],[data-gp="increment"],[data-gp="mode"]').forEach(el=>{el.disabled=blocked()||(el.dataset.gp==='increment'&&!Number.isFinite(draft[el.dataset.field]));});
        const recipesButton=root.querySelector('[data-gp="recipes"]');if(recipesButton)recipesButton.disabled=deviceBlocked();
        root.querySelectorAll('[data-gp="apply"],[data-gp="start"]').forEach(el=>{el.disabled=commandBlocked();});
        const save=root.querySelector('[data-gp="save"]');if(save)save.disabled=saveBlocked();
        const read=root.querySelector('[data-gp="read"]');if(read)read.disabled=!canRead();
        root.querySelectorAll('[data-gp="connect"]').forEach(el=>{el.disabled=busy||state?.available===false||connectWaiting();el.textContent=t(connectWaiting()?connectionStatusKey():el.closest('.gp-error-modal')?'retry':'connect');});
        const feedback=root.querySelector('.gp-feedback');if(feedback){feedback.textContent=feedbackText;feedback.classList.toggle('error',Boolean(feedbackError));}
        // A connection transition changes Connect into Start, but stable polling
        // must not replace buttons or steal focus from an in-progress touch.
        if(Boolean(root.querySelector('.gp-footer [data-gp="connect"]'))===connected()){render();}
      }
      syncLayerAccess();
      return;
    }
    const profileTitle=gpEscape(profile?.title||profile?.name||t('noProfile'));
    root.innerHTML=`<section class="gp-dialog ${displayRunning?'is-running':''}">
      <header class="gp-header"><div class="gp-brand">${brandMarkup()}</div><h2>${displayRunning?t('grinding'):t('title')}</h2><div class="water-header-actions"><span class="gp-state ${status}"><i></i>${gpEscape(badgeView.label)}</span><onecup-water></onecup-water></div></header>
      <div class="gp-profile ${String(profile?.title||profile?.name||'').length>14?'gp-long-profile':''}"><span>${t('profile')}</span><strong>${profileTitle}</strong></div>
      ${api.listDevices?`<button type="button" class="gp-device-select" data-gp="devices" ${deviceBlocked()?'disabled':''}><span><strong>${gpEscape(deviceLabel())}</strong><small>${gpEscape(deviceCaption())}</small></span><b>${t('changeDevice')} ›</b></button>`:''}
      <img class="gp-burr-art" src="${new URL('./assets/ceramic/slices/grinder-art.png?v=0.2.48',import.meta.url).href}" alt="" aria-hidden="true"/>
      <div class="gp-main">
        <div class="gp-toolbar"><div class="gp-mode" aria-label="${t('mode')}">${GP_MODES.map(mode=>`<button type="button" class="${draft.bootMode===mode?'selected':''}" data-gp="mode" data-mode="${mode}" aria-pressed="${draft.bootMode===mode}" ${cardDisabled}>${t(mode)}</button>`).join('')}</div><button type="button" class="gp-link" data-gp="recipes" ${deviceBlocked()?'disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h7l2 3h9v12H3V6Zm0 3V3h7l2 3h8v3"/></svg>${t('other')} ›</button></div>
        <div class="gp-parameters"><p class="gp-feedback ${feedbackError?'error':''}" role="status">${gpEscape(feedbackText)}</p>${Object.entries(GP_FIELDS).map(([key,field])=>`<div class="gp-parameter-row"><label>${t(field.label)}</label><button class="gp-round" type="button" data-gp="increment" data-field="${key}" data-delta="-1" aria-label="${lang==='zh'?'减少':'Decrease '}${t(field.label)}" ${blocked()||!Number.isFinite(draft[key])?'disabled':''}>−</button><button type="button" class="gp-parameter ${dirty?'is-draft':''}" data-gp="edit" data-field="${key}" ${cardDisabled}><strong>${draft[key]!=null?gpEscape(draft[key]):'—'}</strong><small>${field.unit}</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-1 5 5-1L21 7l-4-4L4 16Zm11-11 4 4"/></svg></button><button class="gp-round" type="button" data-gp="increment" data-field="${key}" data-delta="1" aria-label="${lang==='zh'?'增加':'Increase '}${t(field.label)}" ${blocked()||!Number.isFinite(draft[key])?'disabled':''}>+</button></div>`).join('')}</div>
        ${draft.bootMode==='timed'?`<p class="gp-timed-note">${t('timedNote')}</p>`:''}<div class="gp-save-actions"><button type="button" class="gp-button" data-gp="apply" ${commandBlocked()?'disabled':''}>${t('apply')}</button><button type="button" class="gp-link gp-save" data-gp="save" ${saveBlocked()?'disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v19l-7-5-7 5V3Z"/></svg><span>${t(profileId?'save':'saveNeedsProfile')}<small>${profileTitle}${activeDeviceId?' · '+gpEscape(deviceLabel()):''}</small></span></button></div>
      </div>
      <div class="gp-live"><span>${t('live')}</span><div><small>${t('gap')}</small><strong>${gpEscape(gapReading)}</strong></div><div><small>${t('rpm')}</small><strong>${gpEscape(rpmReading)}</strong></div><div><small>${t('feed')}</small><strong>${gpEscape(feedReading)}</strong></div><button type="button" class="gp-link" data-gp="read" ${!canRead()?'disabled':''}>${t('read')} ↻</button></div>
      <footer class="gp-footer"><button type="button" class="gp-back" data-gp="close">‹　${t('back')}</button><div class="gp-run-actions">${!connected()?`<button type="button" class="gp-button gp-primary" data-gp="connect" ${busy||state?.available===false||connectWaiting()?'disabled':''}>${t(connectWaiting()?connectionStatusKey():'connect')}</button>`:`<button type="button" class="gp-button gp-primary" data-gp="start" ${commandBlocked()?'disabled':''}>▷　${t('start')}</button>`}<button type="button" class="gp-button gp-stop" data-gp="stop" ${!showStop()?'hidden':''} ${!canStop()?'disabled':''}>■ ${t('stop')}</button></div></footer>
      ${view==='recipes'?recipeHTML():''}${view==='devices'?devicesHTML():''}${view==='rename'?renameHTML():''}${view==='keypad'?keypadHTML():''}${connectionFailure?`<div class="gp-error-modal" role="alertdialog" aria-label="${t('failed')}"><div><h3>${lang==='zh'?'无法连接磨豆机':'Could not connect to the grinder'}</h3><p>${gpEscape(failure||t('disconnected'))}</p><footer>${stopHTML()}<button class="gp-button" data-gp="dismiss-error">${t('cancel')}</button><button class="gp-button gp-primary" data-gp="connect" ${connectWaiting()?'disabled':''}>${t(connectWaiting()?connectionStatusKey():'retry')}</button></footer></div></div>`:''}</section>`;
    if(machineControl){
      const stop=document.createElement('button');stop.type='button';stop.className='gp-machine-stop';stop.dataset.gp='machine-stop';
      stop.textContent=lang==='zh'?'■ 停止咖啡机':'■ Stop coffee machine';root.appendChild(stop);
    }
    updateMachine();
    syncLayerAccess();
    if(connectionFailure)root.querySelector('.gp-error-modal [data-gp="dismiss-error"]')?.focus({preventScroll:true});
    else if(view==='keypad')root.focus({preventScroll:true});
  }
  function stopHTML(){return `<button type="button" class="gp-button gp-stop" data-gp="stop" ${!canStop()?'disabled':''}>■ ${t('stop')}</button>`;}
  const profileIsCurrent=()=>getProfileIdentity()===profileId && gpProfileSnapshot(getWorkflow?.())===profileSnapshot;
  async function ensureProfileBinding() {
    if (disposed || gpProfileSnapshot(getWorkflow?.()) !== profileSnapshot) throw new Error(t('profileChanged'));
    if (!profileId && refreshProfileLibrary) await refreshProfileLibrary();
    if (disposed || gpProfileSnapshot(getWorkflow?.()) !== profileSnapshot) throw new Error(t('profileChanged'));
    const currentId = getProfileIdentity();
    if (profileId && currentId !== profileId) throw new Error(t('profileChanged'));
    if (!currentId) throw Object.assign(new Error('Profile identity unavailable'), {code:'missing_profile_identity'});
    profileId = currentId;
    recipeProfile.profileId = currentId;
  }

  function beforeSend(){
    if(api.listDevices&&(!activeDeviceId||api.cachedState?.deviceId!==activeDeviceId||switchingDevice))throw new Error(t('deviceConflict'));
    if(disposed||!profileIsCurrent())throw new Error(t('profileChanged'));
  }
  function requireCurrentProfile(){
    if(profileIsCurrent())return true;
    failure=t('profileChanged');note='';render();onNotice(failure);return false;
  }
  function devicesHTML(){return `<section class="gp-subview gp-devices"><header class="gp-subheader"><h3>${t('chooseDevice')}</h3><div class="water-header-actions"><onecup-water></onecup-water><button class="gp-button" data-gp="scan-devices" ${busy?'disabled':''}>${t('scan')}</button></div><button class="gp-back" data-gp="main">← ${t('back')}</button></header><div class="gp-device-list">${devices.length?devices.map(d=>d.readOnly?`<article class="gp-device-card"><button disabled><strong>${gpEscape(d.name)}</strong><small>${lang==='zh'?'其他驱动 · 请在 Decaid 中管理':'Other driver · Manage in Decaid'}</small></button></article>`:`<article class="gp-device-card ${d.id===deviceCandidate?'selected':''}"><button data-gp="device-candidate" data-id="${gpEscape(d.id)}" ${busy?'disabled':''}><strong>${gpEscape(d.alias||d.name)}</strong><small>${gpEscape(d.name)} · ${gpEscape(d.id.split(':').slice(-2).join(':').toUpperCase())}</small><span data-device-status="${gpEscape(d.id)}">${deviceStatus(d.id,d.state)}</span></button><button class="gp-link" data-gp="rename-device" data-id="${gpEscape(d.id)}" ${busy?'disabled':''}>✎ ${t('rename')}</button></article>`).join(''):`<div class="gp-empty"><strong>${t('noDevices')}</strong><p>${lang==='zh'?'打开磨豆机，然后扫描设备。':'Turn on your grinder, then scan for devices.'}</p></div>`}</div><p class="gp-feedback error">${gpEscape(failure)}</p><footer>${stopHTML()}<button class="gp-button gp-primary" data-gp="select-device" ${!deviceCandidate||deviceBlocked()?'disabled':''}>${t('choose')}</button></footer></section>`;}
  function renameHTML(){return `<section class="gp-subview gp-rename"><header class="gp-subheader"><h3>${t('deviceName')}</h3><div class="water-header-actions"><onecup-water></onecup-water></div><button class="gp-back" data-gp="devices">← ${t('back')}</button></header><input data-device-alias maxlength="24" value="${gpEscape(renameValue)}" aria-label="${t('deviceName')}" autocomplete="off"><p class="gp-feedback error">${gpEscape(failure)}</p><footer>${stopHTML()}<button class="gp-button gp-primary" data-gp="save-device-name" ${busy?'disabled':''}>${t('saveName')}</button></footer></section>`;}
  function recipeHTML(){
    const incomplete=recipeListStatus!=='complete';
    const message=t(recipeListStatus==='unavailable'?'unavailableRecipes':'partialRecipes');
    let content;
    if(recipes.length){
      content=(incomplete?`<p role="status">${message}</p>`:'')+recipes.map((r,i)=>`<button type="button" class="gp-recipe" data-gp="borrow" data-index="${i}"><strong>${gpEscape(r.title||r.key)}</strong><small>${gpEscape(r.config?.grindSize??'—')} μm · ${gpEscape(r.config?.motorRpm??'—')} rpm · ${gpEscape(t(r.config?.bootMode||'manual'))}</small><span>↗</span></button>`).join('');
    }else{
      content=`<div class="gp-empty" role="status"><strong>${incomplete?message:t('empty')}</strong><p>${t(incomplete?'retryRecipes':'emptyGuide')}</p></div>`;
    }
    return `<section class="gp-subview gp-recipe-view"><header class="gp-subheader"><h3>${t('other')}</h3><div class="water-header-actions"><onecup-water></onecup-water>${stopHTML()}</div><button type="button" class="gp-back" data-gp="main">← ${t('back')}</button></header>${failure?`<p class="gp-feedback error" role="alert">${gpEscape(failure)}</p>`:''}${recipes.length?`<input class="gp-search" data-gp-search type="search" placeholder="${t('search')}" aria-label="${t('search')}">`:""}<div class="gp-recipes">${content}</div></section>`;
  }
  function keypadHTML(){const field=GP_FIELDS[editKey];return `<div class="gp-keypad-layer"><section class="gp-keypad" role="dialog" aria-modal="true" aria-label="${t(field.label)}"><header class="gp-subheader"><h3>${t(field.label)}</h3><onecup-water></onecup-water></header><div class="gp-keypad-body"><div class="gp-keypad-reading"><strong>${gpEscape(editValue||'0')}</strong><span>${field.unit}</span><span class="gp-key-range">${t('range')} 1–${field.max} ${field.unit}</span><p data-gp-key-error role="alert">${gpEscape(failure)}</p></div><div class="gp-keys">${['7','8','9','4','5','6','1','2','3','clear','0','delete'].map(k=>`<button type="button" data-gp="key" data-key="${k}" aria-label="${k==='delete'?(lang==='zh'?'退格':'Backspace'):k==='clear'?t('clear'):k}">${k==='clear'?'C':k==='delete'?'⌫':k}</button>`).join('')}</div></div><footer class="gp-keypad-footer">${stopHTML()}<button type="button" class="gp-button" data-gp="main">${t('cancel')}</button><button type="button" class="gp-button gp-primary" data-gp="key-done">${t('done')}</button></footer></section></div>`;}
  function keypadKey(key){if(key==='clear'){editValue='';editFresh=false;}else if(key==='delete'){editValue=editValue.slice(0,-1);editFresh=false;}else if(/^[\d.\-]$/.test(key)){editValue=(editFresh?'':editValue)+key;editFresh=false;editValue=editValue.replace(/^0+(?=\d)/,'').slice(0,5);}render();}
  async function click(event){
    const button=event.target.closest('[data-gp]');if(!button||button.disabled)return;const command=button.dataset.gp;
    if(command==='machine-stop'){if(machineControl?.canStop?.()!==false)await machineControl?.stop();return;}
    const layer=activeLayer();
    // Reject background events even if dispatched programmatically, or queued
    // before a modal opened. Stop must remain usable during every modal.
    if(layer&&command!=='stop'&&(!layer.contains(button)||['start','apply','save'].includes(command)))return;
    if(['apply','start'].includes(command)&&(commandBlocked()||!requireCurrentProfile()))return;
    if(command==='close'){guardDismissClick(event);finishClose();return;}
    if(command==='devices'){if(deviceBlocked())return;await action('loading',()=>showDevices());return;}
    if(command==='scan-devices'){await action('loading',()=>showDevices(true));return;}
    if(command==='device-candidate'){if(busy)return;deviceCandidate=button.dataset.id;render();return;}
    if(command==='rename-device'){renameId=button.dataset.id;const d=devices.find(d=>d.id===renameId);renameValue=d?.alias||d?.name||'';failure='';view='rename';render();root.querySelector('[data-device-alias]')?.focus();return;}
    if(command==='save-device-name'){if(!renameValue.trim()||[...renameValue.trim()].length>24){failure=t('nameRequired');render();return;}await action('loading',async()=>{await api.renameDevice(renameId,renameValue.trim());await showDevices();});return;}
    if(command==='select-device'){if(deviceBlocked())return;await action('loading',async()=>{switchingDevice=true;try{const selected=await api.selectDevice(deviceCandidate);loadDeviceState(selected||await api.getState());view='main';connectionFailure='';}finally{switchingDevice=false;}},{refreshAfter:false});return;}
    if(command==='main'){guardDismissClick(event);view='main';render();return;}
    if(command==='dismiss-error'){guardDismissClick(event);dismissConnection();return;}
    if(command==='increment'){if(blocked())return;const k=button.dataset.field;const n=Number(draft[k]);if(!Number.isFinite(n))return;const step=k==='motorRpm'?10:1;draft[k]=Math.min(GP_FIELDS[k].max,Math.max(1,n+Number(button.dataset.delta)*step));dirty=true;draftOwned=true;note=t('draft');render();return;}
    if(command==='edit'){editKey=button.dataset.field;editValue=String(draft[editKey]??'');editFresh=true;view='keypad';render();return;}
    if(command==='key'){keypadKey(button.dataset.key);return;}
    if(command==='key-done'){const value=Number(editValue);if(editValue===''||!Number.isInteger(value)||value<=0||value>GP_FIELDS[editKey].max){root.querySelector('[data-gp-key-error]').textContent=t('invalid');return;}draft[editKey]=value;dirty=true;draftOwned=true;note=t('draft');guardDismissClick(event);view='main';render();return;}
    if(command==='mode'){draft.bootMode=button.dataset.mode;dirty=true;draftOwned=true;note=t('draft');render();return;}
    if(command==='recipes'){
      if(deviceBlocked())return;
      const revision=deviceRevision;
      await action('loading',async()=>{
        let result=[],status;
        try{result=await api.listRecipes()||[];status=api.recipeListStatus||'complete';}
        catch{status='unavailable';}
        if(disposed||revision!==deviceRevision||(api.listDevices&&activeDeviceId!==api.cachedState?.deviceId))return;
        recipes=result;recipeListStatus=status;view='recipes';note=dirty?t('draft'):connectionNote();
      });
      return;
    }
    if(command==='borrow'){if(devicePending()||activeDeviceId!==api.cachedState?.deviceId){recipes=[];view='main';failure=t('deviceConflict');render();return;}const recipe=recipes[Number(button.dataset.index)];if(recipe?.config){draft=gpCopy(recipe.config);dirty=true;draftOwned=true;view='main';note=t('borrowed');failure='';render();}return;}
    if(command==='connect'){
      const revision=deviceRevision,id=activeDeviceId;
      connectionFailure='';
      await action('connecting',async()=>{
        try {
          const next=await api.connect(id);
          if(disposed||revision!==deviceRevision||next.deviceId!==id)return;
          state=next;syncDeviceSettings(state);notify(connectionNote());
        }catch(error){
          if(disposed||revision!==deviceRevision||connected()&&!uncertain())return;
          connectionFailure=grinderErrorMessage(error,lang);throw error;
        }
      });return;
    }
    if(command==='read'){if(!canRead())return;await action('reading',async()=>{const revision=deviceRevision,next=await api.readAll();if(disposed||revision!==deviceRevision||(next?.deviceId||null)!==activeDeviceId)return;state=next;syncDeviceSettings(next);notify(t(recipeLoaded||draftOwned?'readKept':readbackSeeded?'deviceRead':previousSettings?'previousSettings':'needsSettings'));});return;}
    if(command==='save'){if(saveBlocked())return;const revision=deviceRevision,config=cleanConfig();
      const checkDevice=()=>{if(revision!==deviceRevision)throw new Error(t('deviceConflict'));beforeSend();};
      await action('loading',async()=>{await ensureProfileBinding();checkDevice();await api.saveRecipe(recipeProfile,config,{beforeSend:checkDevice});if(disposed||revision!==deviceRevision)return;recipeUnavailable=false;recipeLoaded=true;draftOwned=true;previousSettings=false;readbackSeeded=false;notify(`${t('savedTo')}「${profile?.title||t('noProfile')}」${profileIsCurrent()?'':` · ${t('savedAfterChange')}`}`);});return;}
    if(command==='apply'){draftOwned=true;await action('applying',async()=>{await api.apply(cleanConfig(),{beforeSend,expectedWorkflow});dirty=false;notify(t('applied'));});return;}
    if(command==='start'){
      draftOwned=true;await action('starting',async()=>{startRequested=true;sawGrinding=false;idleAfterGrinding=false;startInFlight=true;try{await api.start(cleanConfig(),{beforeSend,expectedWorkflow});dirty=false;}catch(error){startRequested=false;sawGrinding=false;throw error;}finally{startInFlight=false;}if(idleAfterGrinding&&sawGrinding){notify(t('finished'));finishClose();}});return;
    }
    if(command==='stop'){
      // Stop stays available while a start/apply command is awaiting its result.
      const request=stopRequest={};
      failure='';connectionFailure='';note=t('stopping');render();
      try{
        await api.stop();
        if(disposed||request!==stopRequest)return;
        note=connectionNote();
        await refresh();
      }catch(error){
        if(disposed||request!==stopRequest)return;
        failure=grinderErrorMessage(error,lang);
      }
      if(!disposed&&request===stopRequest)render();
      return;
    }
  }
  function input(event){if(event.target.matches('[data-device-alias]')){renameValue=event.target.value;return;}if(event.target.matches('[data-gp-search]')){const q=event.target.value.trim().toLocaleLowerCase();root.querySelectorAll('.gp-recipe').forEach(el=>{el.hidden=!el.textContent.toLocaleLowerCase().includes(q);});}}
  function keydown(event){
    if(event.key==='Escape'){event.preventDefault();if(connectionFailure){dismissConnection();return;}if(view!=='main'){view='main';render();}else finishClose();return;}
    if(view==='keypad'&&!connectionFailure){if(/^[\d.\-]$/.test(event.key)||event.key==='Backspace'){event.preventDefault();keypadKey(event.key==='Backspace'?'delete':event.key);}if(event.key==='Enter'&&!event.target.closest('button')){event.preventDefault();root.querySelector('[data-gp="key-done"]').click();}}
    if(event.key==='Tab'){
      const layer=activeLayer(),scope=layer||root;
      const candidates=[...scope.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
      if(layer)candidates.push(...root.querySelectorAll('[data-gp="machine-stop"]:not(:disabled)'));
      const focusable=candidates.filter(el=>!el.hidden&&!el.closest('[inert]')&&el.getClientRects().length);
      const first=focusable[0],last=focusable.at(-1),outside=!focusable.includes(document.activeElement);
      if(outside||(event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last)){
        event.preventDefault();(event.shiftKey?last:first)?.focus();
      }
    }
  }
  try {
    root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('keydown',keydown);render();root.querySelector('.gp-back').focus();
    if(typeof api.subscribe==='function')unsubscribe=api.subscribe(acceptState);
  } catch(error) { finishClose(); throw error; }
  (async()=>{
    busy=true;
    try{
      // Resolve newly imported profiles before reading their saved grind recipe.
      // A failed catalog read leaves device controls available and Save retryable.
      let bindingError = null;
      if (!profileId && refreshProfileLibrary) {
        try { await ensureProfileBinding(); } catch (error) { bindingError = error; }
      }
      if(disposed)return;
      const initial=await api.getState();if(disposed)return;
      loadDeviceState(initial);
      if (bindingError) failure=grinderErrorMessage(bindingError,lang);if(disposed)return;initializing=false;render();
      if(disposed)return;
      if(!observationOnly)timer=setInterval(refresh,1500);
    }catch(error){if(!disposed){failure=grinderErrorMessage(error,lang);connectionFailure=!connected()&&!observationOnly?failure:'';if(error.code==='ambiguous_device'&&api.listDevices){try{await showDevices();connectionFailure='';}catch(listError){failure=grinderErrorMessage(listError,lang);}}if(!observationOnly)timer=setInterval(refresh,1500);}}
    finally{initializing=false;busy=false;if(!disposed)render();}
  })();
  return {close:finishClose,destroy:finishClose,refresh,updateMachine,keepDraft};
}

export function grinderEntryState(api,state,language='zh') {
  const en=language.startsWith('en');
  const missing=state?.observationReason==='plugin_missing';
  const ready=state?.available===true&&state?.observation==='ready';
  return {disabled:!api,connected:ready&&Boolean(state?.connected),
    title:!api?(en?'Grinder controls are not ready yet.':'磨豆机控制尚未就绪。')
      :missing?(en?'Check installation and auto-load. Tap to retry.':'请检查磨豆机插件安装及自动加载，点击重试。')
      :state?.observationReason==='incompatible_driver'?(en?'Update the companion grinder plugin.':'请更新配套磨豆机插件。')
      :!ready?(en?'Status is unconfirmed. Tap to read again.':'状态尚未确认，点击重新读取。')
      :state.connected?(en?'Connected':'已连接'):(en?'Connect grinder':'连接磨豆机')};
}

function attachGrinderEntry(){
  const button=document.querySelector('#grinderButton'),host=document.querySelector('#grinderHost');
  if(!button||!host||button.dataset.gpAttached)return;
  button.dataset.gpAttached='true';
  const cssUrl=new URL('./grinder.css?v=0.2.48',import.meta.url).href;
  if(![...document.querySelectorAll('link[rel="stylesheet"]')].some(link=>link.href===cssUrl)){
    const link=document.createElement('link');link.rel='stylesheet';link.href=cssUrl;document.head.appendChild(link);
  }
  let activeMount=null,opening=false,openRetryAfter=0,protection=false,observedApi=null,unsubscribeEntry=null;
  let resume=null,detaching=false,protectionFailures=0;
  let confirmedEntry=null,entryDeadline=0,entryTimer=null;
  function paintEntry(state){
    const lang=document.documentElement.lang?.toLowerCase().startsWith('en')?'en':'zh';
    const entry=grinderEntryState(observedApi,state,lang);
    const transient=state?.observation==='checking'&&state?.observationReason==='changed'&&state?.available===true&&state?.connected&&confirmedEntry&&confirmedEntry.deviceId===state.deviceId;
    if(transient){
      if(!entryDeadline){entryDeadline=Date.now()+300;entryTimer=setTimeout(()=>{entryTimer=null;paintEntry(observedApi?.cachedState);},300);}
      if(Date.now()<entryDeadline)entry.connected=confirmedEntry.connected;
    }else{
      clearTimeout(entryTimer);entryTimer=null;entryDeadline=0;
      confirmedEntry=state?.observation==='ready'?{deviceId:state.deviceId,connected:entry.connected}:null;
    }
    button.disabled=entry.disabled;
    button.classList.toggle('connected',entry.connected);
    button.setAttribute('aria-disabled',String(entry.disabled));
    button.title=entry.title;
  }
  function updateEntry(){
    const currentApi=window.thisCup?.client?.grinder??null;
    if(currentApi!==observedApi){
      clearTimeout(entryTimer);entryTimer=null;entryDeadline=0;confirmedEntry=null;
      unsubscribeEntry?.();unsubscribeEntry=null;observedApi=currentApi;
      if(typeof currentApi?.subscribe==='function')unsubscribeEntry=currentApi.subscribe(paintEntry);
    }
    paintEntry(currentApi?.cachedState);
    activeMount?.updateMachine();
  }
  function open(observationOnly=false){
    if(activeMount||opening||detaching||(observationOnly&&(protectionFailures>=3||Date.now()<openRetryAfter)))return;
    const app=window.thisCup;
    if(!app?.client?.grinder){app?.notice?.(document.documentElement.lang?.startsWith('en')?'Grinder controls are not ready yet.':'磨豆机控制尚未就绪。');return;}
    // State refresh publishes synchronously and may request this panel again.
    // Claim the opening operation before refresh or mount can notify listeners.
    opening=true;
    try {
    protection=observationOnly;
    activeMount=mountGrinderUI(host,{client:app.client,getWorkflow:()=>app.getWorkflow(),getProfileIdentity:()=>app.getProfileIdentity?.()??null,refreshProfileLibrary:()=>app.refreshProfileLibrary(),onNotice:message=>app.notice?.(message),onClose:()=>{
      activeMount=null;
      protection=false;
      if(!detaching&&app.state?.grinderProtectionShown)app.render?.();
    },observationOnly,resume:observationOnly?null:resume,machineControl:{active:()=>app.isRunning(),canStop:()=>String(app.state?.snapshot?.machine?.state?.state??'').toLowerCase()!=='fwupgrade',stop:()=>app.stop()}});
    if(!observationOnly)resume=null;
    openRetryAfter=0;protectionFailures=0;
    if(app.client.grinder.cachedState?.observation!=='ready'){
      try { Promise.resolve(app.client.grinder.refreshObservation?.()).catch(()=>{}); } catch {}
    }
    } catch(error) {
      protection=false;
      if(observationOnly)protectionFailures++;
      openRetryAfter=Date.now()+5000;
      app.notice?.(document.documentElement.lang?.startsWith('en')?'Unable to open grinder controls. Please try again.':'无法打开研磨页面，请重试。');
    } finally { opening=false; }
  }
  button.addEventListener('click',()=>open(false));
  function detachClient(sameAddress){
    if(!sameAddress)resume=null;
    else if(activeMount&&!protection)resume=activeMount.keepDraft();
    detaching=true;
    try {
      if(protection&&window.thisCup?.state)window.thisCup.state.grinderProtectionShown=false;
      activeMount?.destroy();
      clearTimeout(entryTimer);
      unsubscribeEntry?.();unsubscribeEntry=null;observedApi=null;
    } finally {detaching=false;}
  }
  function restoreClient(){
    updateEntry();
    if(resume&&!activeMount)open();
  }
  function closeProtection(){
    protectionFailures=0;openRetryAfter=0;
    if(protection)activeMount?.close();
  }
  window.thisCupGrinderPanel={updateEntry,detachClient,restoreClient,openProtection:()=>open(true),closeProtection};
  // The main app can replace its client after reconnecting. Rebind the entry's
  // observer on its render hook, without opening a second device connection.
  const previousDevicesRender=window.thisCupDevicesRender;
  window.thisCupDevicesRender=(...args)=>{previousDevicesRender?.(...args);updateEntry();};
  updateEntry();window.thisCup?.render?.();
}
if(typeof document!=='undefined'){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attachGrinderEntry,{once:true});
  else attachGrinderEntry();
}
