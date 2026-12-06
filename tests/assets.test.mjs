import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,rmSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyAssets} from '../scripts/verify.mjs';

test('public app assets and offline cache remain complete under a GitHub Pages subdirectory',()=>{
  assert.ok(verifyAssets(fileURLToPath(new URL('../docs/',import.meta.url)))>=8);
});

test('asset verification catches missing files, stale offline versions and absolute URLs',()=>{
  const temporaryRoot=resolve(tmpdir()),root=mkdtempSync(join(temporaryRoot,'houseboard-assets-'));
  const docs=join(root,'docs');
  try{
    cpSync(new URL('../docs/',import.meta.url),docs,{recursive:true});
    const original=readFileSync(join(docs,'index.html'),'utf8');
    writeFileSync(join(docs,'index.html'),original.replace(/app\.js\?v=\d+/, 'app.js?v=unavailable'));
    assert.throws(()=>verifyAssets(docs),/version is missing from the offline cache/);
    writeFileSync(join(docs,'index.html'),original.replace(/app\.js\?v=\d+/, '/app.js?v=current'));
    assert.throws(()=>verifyAssets(docs),/repository-relative/);
    writeFileSync(join(docs,'index.html'),original);unlinkSync(join(docs,'microphone.js'));
    assert.throws(()=>verifyAssets(docs),/Missing public asset: microphone/);
  }finally{
    if(dirname(root)!==temporaryRoot||!basename(root).startsWith('houseboard-assets-'))throw Error('Refusing cleanup outside the isolated asset fixture.');
    rmSync(root,{recursive:true,force:true});
  }
});
