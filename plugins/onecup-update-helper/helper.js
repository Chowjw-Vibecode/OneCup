// Decaid supplies the approved extension-management grant through host.localApi.
// Only the public verification key crosses the native pairing screen.
import manifest from './manifest.json' with {type:'json'};
import {p256} from '@noble/curves/nist.js';

const STABLE = /^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;
const PUBLIC_KEY = /^04[0-9a-f]{128}$/;
const SIGNATURE = /^[0-9a-f]{128}$/;
const urls = {
  china: 'https://gitee.com/chowjw/OneCup/releases/download/',
  github: 'https://github.com/Chowjw-Vibecode/OneCup/releases/download/'
};
const own = (object,key) => Object.prototype.hasOwnProperty.call(object,key);
const reply = (status, body) => ({status, headers:{'Content-Type':'application/json','Cache-Control':'no-store'}, body:JSON.stringify(body)});
function newer(target, installed) {
  if (typeof installed !== 'string' || !STABLE.test(installed) || typeof target !== 'string' || !STABLE.test(target)) return false;
  const left = target.split('.').map(Number), right = installed.split('.').map(Number);
  const first = left.findIndex((v,i)=>v!==right[i]);
  return first >= 0 && left[first] > right[first];
}

export function createPlugin(host) {
  let publicKey = '', challenge = '', expires = 0, job = null, alive = false;
  function consume() { challenge = ''; expires = 0; }
  async function run(attempt) {
    let current;
    try {
      const row = await host.localApi('/api/v1/webui/skins/this-cup');
      current = row.status === 200 ? JSON.parse(row.body) : null;
    } catch { /* A version lookup cannot dispatch an installation. */ }
    if (current?.id !== 'this-cup' || typeof current.version !== 'string' || !STABLE.test(current.version)) {
      attempt.state = 'version_unavailable';
      return;
    }
    if (!newer(attempt.version,current.version)) {
      attempt.state = 'not_newer';
      return;
    }
    if (!alive || attempt !== job) return;
    try {
      const url = urls[attempt.source]+'v'+attempt.version+'/onecup-'+attempt.version+'.zip';
      const result = await host.localApi('/api/v1/webui/skins/install/url',{method:'POST',body:{url}});
      attempt.state = 'finished'; attempt.status = result.status;
      // Mirror fallback needs the native download-only error from an audited build.
      if (result.status !== 200) {
        try {
          const details = JSON.parse(result.body);
          if (Object.keys(details).length === 1 && typeof details.error === 'string' && details.error.length <= 350) attempt.error = details.error;
        } catch {}
      }
    } catch { attempt.state = 'unknown'; }
  }
  async function reconcile(attempt) {
    if (attempt.checking) return;
    attempt.checking=true;
    try {
      const row=await host.localApi('/api/v1/webui/skins/this-cup');
      const installed=row.status===200 ? JSON.parse(row.body) : null;
      if (installed?.id==='this-cup' && (installed.version===attempt.version || newer(installed.version,attempt.version))) {
        attempt.state='finished'; attempt.status=200;
      }
    } catch {} finally { attempt.checking=false; }
  }
  return {
    id: manifest.id,
    version: manifest.version,
    onLoad(settings={}) { publicKey = String(settings.onecupPublicKey || '').trim(); consume(); alive=true; },
    onUnload() { alive=false; publicKey=''; consume(); },
    handleHttpRequest(req) {
      if (!alive || req.endpoint !== 'update') return reply(404,{});
      if (!PUBLIC_KEY.test(publicKey)) return reply(403,{code:'pair_required'});
      if (req.method === 'GET') {
        if (job?.state === 'unknown') void reconcile(job);
        if (req.query && own(req.query,'attempt')) {
          if (!job || req.query.attempt !== job.id) return reply(404,{code:'unknown_attempt'});
          return reply(200,{state:job.state,status:job.status,error:job.error});
        }
        if (!challenge || Date.now() >= expires) {
          // The native request ID identifies this dispatch. The challenge is public;
          // only the private key can authorize consuming it.
          challenge = req.requestId;
          expires = Date.now()+60000;
        }
        return reply(200,{challenge});
      }
      if (req.method !== 'POST') return reply(405,{});
      const b = req.body;
      if (!b || Object.keys(b).sort().join(',') !== 'challenge,signature,source,version' ||
          typeof b.version !== 'string' || !STABLE.test(b.version) || typeof b.source !== 'string' || !own(urls,b.source) ||
          typeof b.signature !== 'string' || !SIGNATURE.test(b.signature)) return reply(400,{});
      if (!challenge || b.challenge !== challenge || Date.now() >= expires) return reply(403,{code:'expired'});
      const message = JSON.stringify(['onecup-skin-install-v1',challenge,b.source,b.version]);
      let verified=false;
      try {
        verified=p256.verify(b.signature,Uint8Array.from(message,c=>c.charCodeAt(0)),publicKey,
          {prehash:true,lowS:false,format:'compact'});
      } catch {}
      if (!verified) return reply(403,{code:'signature_rejected'});
      if (job?.state === 'running' || job?.state === 'unknown') {
        consume();
        return reply(409,{code:'pending',attempt:job.id,version:job.version,source:job.source});
      }
      const attempt={id:challenge,version:b.version,source:b.source,state:'running'};
      consume(); job=attempt;
      void run(attempt);
      return reply(202,{attempt:attempt.id});
    }
  };
}
