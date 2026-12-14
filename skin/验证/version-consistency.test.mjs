import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const skinDir=fileURLToPath(new URL('..',import.meta.url));
const manifest=JSON.parse(readFileSync(join(skinDir,'manifest.json'),'utf8'));
const QUERY_VERSION=/[?&]v=(\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?)/g;

function walk(dir,files=[]){
 for(const entry of readdirSync(dir,{withFileTypes:true})){
  if(entry.isDirectory()){
   if(entry.name==='验证'||entry.name==='assets')continue;
   walk(join(dir,entry.name),files);
  }else if(/\.(js|css|html)$/.test(entry.name)){
   files.push(join(dir,entry.name));
  }
 }
 return files;
}

test('all skin cache-busting v= query strings and SKIN_VERSION match manifest.json',()=>{
 assert.match(manifest.version,/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?$/);
 const appSource=readFileSync(join(skinDir,'app.js'),'utf8');
 const appVersion=appSource.match(/const\s+SKIN_VERSION\s*=\s*['"]([^'"]+)['"]/);
 assert.ok(appVersion,'SKIN_VERSION must be declared in skin/app.js');
 assert.equal(appVersion[1],manifest.version,'SKIN_VERSION must match skin/manifest.json');

 const mismatches=[];
 let matchedCount=0;
 for(const file of walk(skinDir)){
  const text=readFileSync(file,'utf8');
  for(const match of text.matchAll(QUERY_VERSION)){
   matchedCount++;
   if(match[1]!==manifest.version)mismatches.push(`${file.slice(skinDir.length)} -> ?v=${match[1]}`);
  }
 }
 assert.ok(matchedCount>0,'expected cache-busting ?v= query strings in skin assets');
 assert.deepEqual(mismatches,[],`version mismatch against manifest.json (${manifest.version})`);
});

// Match local module, stylesheet, frame and artwork references even if ?v= is absent.
// A template literal may include quoted expressions before its &v= field.
const LOCAL_ASSET=/(["'\x60])((?:\.\.?\/)+[\w./-]+\.(?:js|css|html|png|svg|webp|jpe?g|woff2?)(?:\?(?:(?!\1)[^\r\n])*)?)\1|url\(\s*((?:\.\.?\/)+[\w./-]+\.[\w]+(?:\?[^)\s]+)?)\s*\)/g;
function unversioned(text){
 const bad=[];
 for(const match of text.matchAll(LOCAL_ASSET)){
  const ref=match[2]??match[3];
  const versions=new URL(ref,'https://onecup.invalid/').searchParams.getAll('v');
  if(versions.length!==1||versions[0]!==manifest.version)bad.push(ref);
 }
 return bad;
}

test('detect missing local versions while allowing inline and external assets',()=>{
 const text=`import './a.js';url(./b.svg);<img src="../c.png">;import('./d.js?v=bad');url(data:image/png,abc);url(#ref);<a href="https://example.org/guide.html">`;
 assert.deepEqual(unversioned(text),['./a.js','./b.svg','../c.png','./d.js?v=bad']);
 assert.deepEqual(unversioned('`./flavor-wheel/index.html?lang=${x?\'zh\':\'en\'}&v='+manifest.version+'`'),[]);
});

test('local asset references require exactly one matching version',()=>{
 const bad=walk(skinDir).flatMap(file=>unversioned(readFileSync(file,'utf8')).map(ref=>file.slice(skinDir.length)+' -> '+ref));
 assert.deepEqual(bad,[]);
});
