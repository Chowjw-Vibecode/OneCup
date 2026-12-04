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
