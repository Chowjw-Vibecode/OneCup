import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {copyFile, mkdir, rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
process.chdir(here);
await mkdir('dist/package', {recursive:true});
await build({entryPoints:['helper.js'], outfile:'dist/package/plugin.js', format:'iife', globalName:'OneCupUpdateHelper',
  footer:{js:'function createPlugin(host) { return OneCupUpdateHelper.createPlugin(host); }'},
  bundle:true, platform:'browser', target:'es2020', legalComments:'inline'});
for (const [source,name] of [['manifest.json','manifest.json'],['../../LICENSE','LICENSE'],['node_modules/@noble/curves/LICENSE','LICENSE-noble-curves'],['node_modules/@noble/hashes/LICENSE','LICENSE-noble-hashes']])
  await copyFile(source, 'dist/package/'+name);
await rm('dist/onecup-update-helper.reaplugin.zip',{force:true});
execFileSync('zip',['-X','-q','../onecup-update-helper.reaplugin.zip','manifest.json','plugin.js','LICENSE','LICENSE-noble-curves','LICENSE-noble-hashes'],{cwd:'dist/package'});
