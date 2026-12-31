import {isUsageEnvironment} from './usage.js?v=0.2.51';

const DB = 'onecup.updatePairing.v1';
const CHALLENGE = /^[A-Za-z0-9_.-]{1,240}$/;
const STABLE = /^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;
const hex = bytes => Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const failure = (message, status=0, details=null) => Object.assign(new Error(message),{status,details});
const endpoint = '/api/v1/plugins/onecup-update-helper.reaplugin/update';

async function pairingKeys(create) {
  const db = await new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('keys');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  function access(value) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('keys',value?'readwrite':'readonly'), store=tx.objectStore('keys');
      const req=value?store.add(value,'pair'):store.get('pair');
      tx.oncomplete=()=>resolve(value??req.result??null);
      tx.onabort=()=>reject(tx.error??req.error);
    });
  }
  try {
    let keys=await access();
    if (!keys && create) {
      const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
      try { keys=await access(pair); }
      catch (error) { if(error.name!=='ConstraintError')throw error; keys=await access(); }
    }
    if (keys && (keys.privateKey?.extractable!==false || keys.privateKey.type!=='private' ||
        keys.privateKey.algorithm.name!=='ECDSA' || keys.privateKey.algorithm.namedCurve!=='P-256' ||
        keys.publicKey?.type!=='public')) throw failure('Invalid pairing key');
    return keys;
  } finally { db.close(); }
}

export async function copyPairingPublicKey(context) {
  if (!isUsageEnvironment(context)) throw failure('Pair on the tablet');
  const pair=await pairingKeys(true);
  const publicKey=hex(await crypto.subtle.exportKey('raw',pair.publicKey));
  try { await navigator.clipboard.writeText(publicKey); }
  catch {
    const box=document.createElement('textarea');
    box.value=publicKey; box.readOnly=true; box.style.position='fixed'; box.style.opacity='0';
    document.body.append(box);
    try { box.select(); if(!document.execCommand('copy')) throw failure('Copy unavailable'); }
    finally { box.remove(); }
  }
}

async function helperRequest(context,fetchImpl,method,params,body) {
  const local = new URL(endpoint,new URL(context.apiUrl).origin);
  const url=new URL(local);
  if(params)url.search=new URLSearchParams(params).toString();
  const res=await fetchImpl(url.href,{method,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(10000),...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  if(res.redirected || res.url!==url.href) throw failure('Unexpected pairing response origin');
  let data=null;
  try { data=await res.json(); } catch {}
  if(!res.ok)throw failure('Update helper rejected the request',res.status,data);
  return data;
}

export async function readPairedReceipt(context,attempt,fetchImpl=globalThis.fetch) {
  if (!isUsageEnvironment(context) || !CHALLENGE.test(attempt)) throw failure('Invalid receipt');
  // Status codes from this GET describe the receipt, never the install POST.
  try { return await helperRequest(context,fetchImpl,'GET',{attempt}); }
  catch(error) {
    if(error.status===404 && error.details?.code==='unknown_attempt')return {state:'unknown_attempt'};
    throw failure('Unconfirmed update');
  }
}

export async function preparePairedInstall(context,target,{keys=pairingKeys,fetchImpl=globalThis.fetch,
  wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}) {
  if (!isUsageEnvironment(context)) throw failure('Pairing requires the tablet');
  const pair=await keys(false);
  if (!pair) return null;
  if (!STABLE.test(target.version) || (target.installedVersion!==undefined && !STABLE.test(target.installedVersion)))
    throw failure('Paired installs require stable releases',400,{code:'stable_required'});
  const urls = {china:'https://gitee.com/chowjw/OneCup',github:'https://github.com/Chowjw-Vibecode/OneCup'};
  const source=Object.keys(urls).find(k=>target.url===urls[k]+'/releases/download/v'+target.version+'/onecup-'+target.version+'.zip');
  if (!source) throw failure('Unknown release source',400);
  const request=(method,params,body)=>helperRequest(context,fetchImpl,method,params,body);
  const {challenge}=await request('GET');
  if(typeof challenge!=='string'||!CHALLENGE.test(challenge))throw failure('Invalid update challenge');
  const message=new TextEncoder().encode(JSON.stringify(['onecup-skin-install-v1',challenge,source,target.version]));
  const signature=hex(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,message));
  async function submit() {
    const receipt=await request('POST',null,{challenge,version:target.version,source,signature});
    if(receipt?.attempt!==challenge)throw failure('Unconfirmed update');
    for(let i=0;i<60;i++) {
      const result=await readPairedReceipt(context,challenge,fetchImpl);
      if(result?.state==='version_unavailable')return 'version_unavailable';
      if(result?.state==='finished') {
        if(result.status===200)return;
        throw failure('Native installer returned an error',result.status,{error:result.error});
      }
      if(result?.state==='not_newer')return 'not_newer'; // updater reads and confirms the installed skin
      if(result?.state!=='running')throw failure('Unconfirmed update');
      await wait(2000);
    }
    throw failure('Update confirmation pending');
  }
  submit.attempt=challenge;
  return submit;
}
