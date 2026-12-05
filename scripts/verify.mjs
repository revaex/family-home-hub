// Buildless verification: public assets, syntax checks and the built-in Node test suite.
import {readFileSync,readdirSync,existsSync,statSync} from 'node:fs';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';

const projectRoot=fileURLToPath(new URL('../',import.meta.url));

export function verifyAssets(docsRoot){
  const base=new URL('https://houseboard.invalid/family-home-hub/'),checked=new Set();
  function asset(value,{directory=false}={}){
    if(typeof value!=='string'||!value||value.startsWith('/')||value.includes('\\'))throw Error('Public assets must use repository-relative URLs.');
    const url=new URL(value,base);
    if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))throw Error('Public asset escapes the repository subdirectory: '+value);
    let target=resolve(docsRoot,decodeURIComponent(url.pathname.slice(base.pathname.length)));
    const inside=relative(docsRoot,target);
    if(inside.startsWith('..')||isAbsolute(inside))throw Error('Public asset escapes docs/: '+value);
    if(directory&&existsSync(target)&&statSync(target).isDirectory())target=join(target,'index.html');
    if(!existsSync(target)||!statSync(target).isFile())throw Error('Missing public asset: '+value);
    checked.add(url.href);return url.href;
  }
  const html=readFileSync(join(docsRoot,'index.html'),'utf8');
  const htmlAssets=[...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)].map(match=>match[1]);
  for(const value of htmlAssets)asset(value);
  const manifest=JSON.parse(readFileSync(join(docsRoot,'manifest.webmanifest'),'utf8'));
  asset(manifest.start_url,{directory:true});
  const scope=new URL(manifest.scope,base);
  if(scope.href!==base.href)throw Error('Manifest scope must stay within this repository subdirectory.');
  if(!Array.isArray(manifest.icons)||!manifest.icons.length)throw Error('Manifest must include an app icon.');
  for(const icon of manifest.icons)asset(icon.src);
  const sw=readFileSync(join(docsRoot,'sw.js'),'utf8');
  const self={registration:{scope:base.href},location:{origin:base.origin},addEventListener(){}};
  const cached=JSON.parse(vm.runInNewContext(sw+'\nJSON.stringify(ASSETS)',{self,URL}));
  if(!Array.isArray(cached)||!cached.length)throw Error('Service worker must precache the public app shell.');
  const cacheUrls=new Set(cached.map(value=>asset(value,{directory:true})));
  for(const value of htmlAssets)if(!cacheUrls.has(new URL(value,base).href))throw Error('HTML asset version is missing from the offline cache: '+value);
  return checked.size;
}

function javascriptFiles(directory){
  return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
    const target=join(directory,entry.name);
    return entry.isDirectory()?javascriptFiles(target):entry.isFile()&&/\.(?:js|mjs|cjs)$/.test(entry.name)?[target]:[];
  });
}
function command(args){
  const result=spawnSync(process.execPath,args,{cwd:projectRoot,stdio:'inherit',timeout:120000});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Verification command failed: node '+args.join(' '));
}
function main(){
  const count=verifyAssets(join(projectRoot,'docs'));
  console.log('Public assets and offline-cache versions verified: '+count+' URLs.');
  const files=['docs','server','scripts','tests'].flatMap(directory=>javascriptFiles(join(projectRoot,directory)));
  for(const file of files)command(['--check',file]);
  console.log('JavaScript syntax checks passed: '+files.length+' files.');
  command(['--test']);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{main()}catch(error){console.error(error.message);process.exitCode=1}
}
