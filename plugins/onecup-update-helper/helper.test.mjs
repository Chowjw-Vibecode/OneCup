import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import manifest from './manifest.json' with {type:'json'};
import {webcrypto} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createPlugin} from './helper.js';
import * as pairing from '../../skin/update-pairing.js';
const {preparePairedInstall}=pairing;
import {createSkinUpdater, UPDATE_STORAGE_KEY, CHINA_MIRROR_STORAGE_KEY} from '../../skin/update.js';

const context={apiUrl:'http://127.0.0.1:8080',pageUrl:'http://localhost:19011/',host:{app:'decent.app',platform:'android'}};
const target={version:'0.2.45',url:'https://gitee.com/chowjw/OneCup/releases/download/v0.2.45/onecup-0.2.45.zip'};
const pair = await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
const pub = Buffer.from(await webcrypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const decode=r=>({...r,body:JSON.parse(r.body)});
function fixture({make=createPlugin,installed='0.2.44',read,write,key=pub}={}) {
  let seq=0;
  const operations=[],packets=[];
  const plugin=make({localApi:async(path,opts={})=>{
    operations.push({path,opts});
    if(path==='/api/v1/webui/skins/this-cup')return read?read():{status:200,body:JSON.stringify({id:'this-cup',version:installed})};
    assert.equal(path,'/api/v1/webui/skins/install/url');
    return write?write():{status:200,body:'{}'};
  }});
  plugin.onLoad({onecupPublicKey:key});
  assert.equal(plugin.id,manifest.id);
  assert.equal(plugin.version,manifest.version);
  const call=(method,body,query={})=>decode(plugin.handleHttpRequest({method,endpoint:'update',body,query,requestId:'decaid_untestable_'+(++seq)}));
  const fetchImpl=async(url,init)=>{
    assert.equal(new URL(url).origin,context.apiUrl);
    assert.deepEqual([init.redirect,init.credentials,init.referrerPolicy],['error','omit','no-referrer']);
    const payload=init.body&&JSON.parse(init.body);packets.push({method:init.method,url,payload});
    const req=call(init.method,payload,Object.fromEntries(new URL(url).searchParams));
    return {status:req.status,ok:req.status<300,url,redirected:false,json:async()=>req.body};
  };
  return {plugin,operations,packets,call,fetchImpl,async prepare(config=target){return preparePairedInstall(context,config,{keys:async()=>pair,fetchImpl,wait:turn})}};
}

test('production Decaid bundle verifies a real non-exportable WebCrypto key and sends only the exact official mirror URL',async()=>{
  const sandbox=vm.createContext({});
  vm.runInContext(readFileSync(new URL('dist/package/plugin.js',import.meta.url),'utf8'),sandbox);
  const f=fixture({make:sandbox.createPlugin});
  const submit=await f.prepare(); await submit();
  assert.equal(pair.privateKey.extractable,false);
  assert.deepEqual(f.operations.map(r=>r.path),['/api/v1/webui/skins/this-cup','/api/v1/webui/skins/install/url']);
  assert.equal(f.operations[1].opts.body.url,target.url);
  const wire=JSON.stringify(f.packets);
  assert(!wire.includes(pub));assert(!wire.includes('privateKey'));assert(!wire.includes('https://gitee'));
  const post=f.packets.find(p=>p.method==='POST');
  assert.equal(f.call('POST',post.payload).status,403);
  assert.equal(f.operations.length,2);
});

test('missing grant/pairing, guessed signature and modified source, version, URL or path cannot install',async()=>{
  assert.equal(fixture({key:''}).call('GET').status,403);
  const f=fixture(); let captured;
  const submit=await preparePairedInstall(context,target,{keys:async()=>pair,fetchImpl:async(url,init)=>{
    if(init.method==='POST'){captured=JSON.parse(init.body);throw Error('paused')};return f.fetchImpl(url,init);
  }});
  await assert.rejects(submit,/paused/);
  for(const edit of [{source:'github'},{version:'0.2.46'},{url:'https://x.invalid/plugin.zip'},{source:'__proto__'},{signature:'0'.repeat(128)},{version:'0.2.45/other'}]){
    const r=f.call('POST',{...captured,...edit}); assert([400,403].includes(r.status));
  }
  assert.deepEqual(f.operations,[]);
  assert.equal(f.call('POST',captured).status,202); await turn();
  assert.equal(f.operations.length,2);
});
test('a signed request for an older or current version never invokes native install',async()=>{
  for(const installed of ['0.2.45','1.0.0']){
    const f=fixture({installed});await (await f.prepare())();assert.equal(f.operations.length,1);
  }
});
test('only the two exact release paths can be signed; a LAN API or redirected helper receives no signature',async()=>{
  let n=0;
  for(const url of ['https://example.org/x.zip',target.url+'?x=1',target.url.replace('OneCup','Other'),target.url.replace('0.2.45.zip','x.zip')]){
    await assert.rejects(preparePairedInstall(context,{...target,url},{keys:async()=>pair,fetchImpl:()=>n++}));
  }
  await assert.rejects(preparePairedInstall({...context,apiUrl:'http://192.0.2.22:8080'},target,{keys:async()=>pair,fetchImpl:()=>n++}));
  assert.equal(n,0);
  await assert.rejects(preparePairedInstall(context,target,{keys:async()=>pair, fetchImpl:async(_url,init)=>{
    assert.equal(init.method,'GET');assert.equal(init.redirect,'error');return{redirected:true,url:'https://elsewhere.invalid'};
  }}),/origin/);
});
test('concurrent signed requests and an ambiguous native timeout never cause a duplicate installation',async()=>{
  let reject;
  const f=fixture({write:()=>new Promise((_resolve,r)=>{reject=r})});
  const send=await f.prepare();
  const pending=send();
  // Capture the accepted request before the next asynchronous poll.
  while(!reject)await turn();
  assert.equal(f.call('POST',f.packets.find(x=>x.method==='POST').payload).status,403);
  const second=await f.prepare();await assert.rejects(second,err=>err.status===409 && err.details.attempt===send.attempt && err.details.version && err.details.source==="china");
  reject(Error('unknown'));
  await assert.rejects(pending,/Unconfirmed update/);
  const third=await f.prepare();await assert.rejects(third,err=>err.status===409);
  assert.equal(f.operations.filter(x=>x.opts.method==='POST').length,1);
});
test('unpaired clients keep native fallback; native mirror download errors reach the existing fallback logic',async()=>{
  assert.equal(await preparePairedInstall(context,target,{keys:async()=>null}),null);
  const error="Couldn't install the skin. Check your internet connection and try again.";
  const f=fixture({write:()=>({status:500,body:JSON.stringify({error})})});
  await assert.rejects(async()=>{await(await f.prepare())()},x=>x.status===500&&x.details.error===error);
  const g=fixture();await(await g.prepare({version:'0.2.45',url:'https://github.com/Chowjw-Vibecode/OneCup/releases/download/v0.2.45/onecup-0.2.45.zip'}))();assert(g.operations[1].opts.body.url.startsWith('https://github.com/'));
});


test('packaged plugin passes the actual Decaid v0.9.2 load checks and registered HTTP callback',
  {skip: !process.env.DECAID_SOURCE && 'set DECAID_SOURCE to the official Decaid checkout'},
  async()=>{
    const source=execFileSync('git',['-C',process.env.DECAID_SOURCE,'show','v0.9.2:lib/src/plugins/plugin_manager.dart'],{encoding:'utf8'});
    const start=source.indexOf('// The plugin must export'), end=source.indexOf('return plugin;',start);
    assert.ok(start>=0 && end>start);
    const native=source.slice(start,end+'return plugin;'.length).replace('${jsonEncode(settings)}','settings');
    assert(native.includes('plugin.id !== pluginId') && native.includes('plugin.__httpRequestHandler = plugin.handleHttpRequest') && native.includes('plugin.onLoad(settings)'));
    const handler=readFileSync(new URL('dist/package/plugin.js',import.meta.url),'utf8');
    const context=vm.createContext({host:{},pluginId:manifest.id,settings:{onecupPublicKey:pub},__plugins__:{}});
    vm.runInContext('(()=>{'+handler+'\n'+native+'})()',context);
    const result=context.__plugins__[manifest.id];
    assert.equal(result.id,manifest.id);
    assert.equal(result.__httpRequestHandler,result.handleHttpRequest);
    const request={method:'GET',endpoint:'update',query:{},requestId:'native_contract_1'};
    assert.equal(result.__httpRequestHandler(request).status,200);
    result.onUnload();
    assert.equal(result.__httpRequestHandler(request).status,404);
    context.pluginId='different.reaplugin';
    assert.throws(()=>vm.runInContext('(()=>{'+handler+'\n'+native+'})()',context),/Plugin ID mismatch/);
  });

// Run the production pairing transport and the ZIP's compiled plugin together.
// The updater and the plug-in read the installed version independently in Decaid.
function pairedLifecycle({beforeInstallRead, delayedInstall=false, missingReceiptStatus}={}) {
  const runtime=vm.createContext({});
  const bundle=execFileSync('unzip',['-p',fileURLToPath(new URL('dist/onecup-update-helper.reaplugin.zip',import.meta.url)),'plugin.js']);
  vm.runInContext(bundle.toString('utf8'),runtime);
  const github='https://github.com/Chowjw-Vibecode/OneCup/releases/download/v0.2.45/onecup-0.2.45.zip';
  const skinContext={...context,connection:{connected:true,machineConnected:true,stale:false},
    settings:{simulatedDevices:[]},machineState:'idle',busy:false,canInstall:true};
  let installed='0.2.44', clock=0, timer=null, finishTick=null, reloads=0;
  const receiptStates=[],versionReads=[];
  const prefs=new Map([[CHINA_MIRROR_STORAGE_KEY,'false']]);
  const storage={getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v)};
  const helper=fixture({make:runtime.createPlugin,
    read:()=>{
      const injected=beforeInstallRead?.(v=>{installed=v});
      return injected??{status:200,body:JSON.stringify({id:'this-cup',version:installed})};
    },
    write:()=>{if(!delayedInstall)installed=target.version;return{status:200,body:'{}'};}
  });
  async function localFetch(url,init) {
    const response=await helper.fetchImpl(url,init);
    if (init.method==='GET' && new URL(url).searchParams.has('attempt')) {
      if(missingReceiptStatus)return{...response,status:missingReceiptStatus,ok:false,json:async()=>({error:'receipt no longer available'})};
      receiptStates.push((await response.json()).state);
    }
    return response;
  }
  const client={
    async get(path){
      if(path==='/machine/state')return{state:{state:'idle'}};
      assert.equal(path,'/webui/skins/this-cup');
      versionReads.push(installed);
      return{id:'this-cup',version:installed};
    },
    post(){assert.fail('paired operation must go through the packaged helper');}
  };
  function open() {
    const updater=createSkinUpdater({
      currentVersion:'0.2.44',getContext:()=>skinContext,getClient:()=>client,storage,events:null,
      now:()=>clock,setTimer:(fn,delay)=>(timer={fn,delay}),clearTimer:()=>{timer=null},
      fetchImpl:async()=>({ok:true,json:async()=>[{tag_name:'v0.2.45',prerelease:false,draft:false,
        assets:[{name:'onecup-0.2.45.zip',size:100,state:'uploaded',browser_download_url:github}]}]}),
      prepareInstall:(ctx,asset)=>preparePairedInstall(ctx,asset,{keys:async()=>pair,fetchImpl:localFetch,wait:turn}),
      readReceipt:(ctx,attempt)=>pairing.readPairedReceipt(ctx,attempt,localFetch),
      reload:()=>{reloads++},
      onStatus:({phase})=>{
        if(['error','awaiting_confirmation','pairing_required','reload_pending','unsupported','current'].includes(phase))finishTick?.(phase);
      }
    });
    updater.start();
    return updater;
  }
  return {
    open, helper, receiptStates,versionReads, get reloads(){return reloads},
    get pending(){return JSON.parse(prefs.get(UPDATE_STORAGE_KEY)).pending},
    get signedPosts(){return helper.packets.filter(packet=>packet.method==='POST').length},
    get nativeInstalls(){return helper.operations.filter(op=>op.opts.method==='POST').length},
    setInstalled(v){installed=v},
    allowReceipts(){missingReceiptStatus=null},
    get nextDelay(){return timer?.delay},
    async nextAutomaticTick() {
      assert.ok(timer,'updater must schedule a real follow-up');
      const task=timer;
      clock+=task.delay;
      let guard;
      try {
        const done=new Promise((resolve,reject)=>{
          finishTick=resolve;
          guard=setTimeout(()=>reject(Error('updater tick did not settle')),2000);
        });
        task.fn();
        await done;
        await turn();
      } finally {finishTick=null;clearTimeout(guard);}
    }
  };
}

const unreadableVersions=[
  ['HTTP error',()=>({status:503,body:'{}'})],
  ['native read throws',()=>{throw Error('native read interrupted')}],
  ['malformed JSON',()=>({status:200,body:'{'})],
  ['unrelated skin',()=>({status:200,body:'{"id":"other","version":"0.2.44"}'})],
  ['invalid version',()=>({status:200,body:'{"id":"this-cup","version":"?"}'})]
];
for (const [label,failRead] of unreadableVersions) {
  test('pre-install version failure can be retried: '+label,async()=>{
    let fail=true;
    const f=pairedLifecycle({beforeInstallRead:()=>fail?failRead():null});
    const updater=f.open();
    try {
      updater.setEnabled(true);
      if(label==='native read throws')await f.nextAutomaticTick();
      else await updater.checkNow();
      assert.equal(f.nativeInstalls,0);
      assert.ok(f.receiptStates.includes('version_unavailable'),'helper must explicitly confirm that install was never submitted');
      assert.equal(updater.status.phase,'error');
      assert.equal(f.pending,null);
      fail=false;
      if(label==='native read throws'){ assert.equal(f.nextDelay,30000); await f.nextAutomaticTick(); }
      else await updater.checkNow();
      assert.equal(f.signedPosts,2);
      assert.equal(f.nativeInstalls,1);
      assert.equal(updater.status.phase,'reload_pending');
      assert.equal(f.pending,null);
    } finally {updater.dispose();}
  });
}

for (const missingReceiptStatus of [403,404]) {
  test('losing an accepted installation receipt ('+missingReceiptStatus+') survives manual, scheduled and reopened checks',async()=>{
    const f=pairedLifecycle({delayedInstall:true,missingReceiptStatus});
    let updater=f.open();
    try {
      updater.setEnabled(true);
      await f.nextAutomaticTick();
      assert.equal(f.nativeInstalls,1);
      assert.equal(updater.status.phase,'awaiting_confirmation');
      assert.equal(f.pending.version,target.version);
      const versionReadsBefore=f.versionReads.length;
      await updater.checkNow();
      await f.nextAutomaticTick();
      updater.dispose();
      updater=f.open();
      await f.nextAutomaticTick();
      await updater.checkNow();
      assert(f.versionReads.length>=versionReadsBefore+4);
      assert.equal(f.pending.version,target.version);
      assert.equal(updater.status.phase,'awaiting_confirmation');
      assert.equal(f.signedPosts,1);
      assert.equal(f.nativeInstalls,1);
      f.setInstalled(missingReceiptStatus===403?'0.2.46':target.version);
      await updater.checkNow();
      assert.equal(f.pending,null);
      assert.equal(updater.status.phase,'reload_pending');
      assert.equal(f.signedPosts,1);
      assert.equal(f.nativeInstalls,1);
      assert.equal(f.reloads,1);
    } finally {updater.dispose();}
  });
}

test('a concurrent same-version install is acknowledged without a second native install',async()=>{
  const f=pairedLifecycle({beforeInstallRead:setInstalled=>{setInstalled(target.version);}});
  const updater=f.open();
  try {
    updater.setEnabled(true);
    await updater.checkNow();
    assert(f.receiptStates.includes('not_newer'));
    assert.equal(f.nativeInstalls,0);
    assert.equal(f.pending,null);
    assert.equal(updater.status.phase,'reload_pending');
  } finally {updater.dispose();}
});

test('an ordinary paired automatic check signs once, installs once and confirms readback',async()=>{
  const f=pairedLifecycle();
  const updater=f.open();
  try {
    updater.setEnabled(true);
    await f.nextAutomaticTick();
    assert.equal(f.signedPosts,1);
    assert.equal(f.nativeInstalls,1);
    assert.equal(f.versionReads.at(-1),target.version);
    assert.equal(f.pending,null);
    assert.equal(updater.status.phase,'reload_pending');
    assert.equal(f.reloads,1);
  } finally {updater.dispose();}
});


test('after reopening, a recovered receipt can confirm that the native installer never ran',async()=>{
  let fail=true;
  const f=pairedLifecycle({missingReceiptStatus:404,beforeInstallRead:()=>fail?{status:503,body:'{}'}:null});
  let updater=f.open();
  try {
    updater.setEnabled(true);
    await updater.checkNow();
    assert.equal(updater.status.phase,'awaiting_confirmation');
    assert.equal(f.nativeInstalls,0);
    const attempt=f.pending.attempt;
    assert.ok(attempt);
    updater.dispose();
    updater=f.open();
    await f.nextAutomaticTick();
    assert.equal(f.pending.attempt,attempt);
    assert.equal(f.signedPosts,1);
    f.allowReceipts();
    await updater.checkNow();
    assert.ok(f.receiptStates.includes('version_unavailable'));
    assert.equal(f.signedPosts,1,'recovery must be read-only until the next retry');
    assert.equal(f.nativeInstalls,0);
    assert.equal(f.pending,null);
    assert.equal(updater.status.phase,'error');
    assert.equal(f.nextDelay,30000);
    fail=false;
    await f.nextAutomaticTick();
    assert.equal(f.nativeInstalls,1);
    assert.equal(f.signedPosts,2);
    assert.equal(updater.status.phase,'reload_pending');
  } finally {updater.dispose();}
});

test('native download error with extra fields is not exposed as download-only proof',async()=>{
  const f=fixture({write:async()=>({status:500,body:JSON.stringify({error:"Couldn't install the skin. Check your internet connection and try again.",extra:true})})});
  const submit=await f.prepare();
  await assert.rejects(submit,e=>e.status===500 && e.details.error===undefined);
});
