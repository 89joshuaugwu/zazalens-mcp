import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,rename,link} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {getCurrentFile,saveConfig} from '../bin/config.mjs';
import {planBatch,applyBatch} from '../bin/batch.mjs';

test('batch skips a config changed after inspection and still updates remaining clients',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-conflict-'));
 try{
   const files=Object.fromEntries(['codex','claude-code','gemini','copilot'].map(c=>[c,path.join(root,c)]));
   for(const file of Object.values(files))await writeFile(file,'original');
   const plans=await planBatch(Object.keys(files),async client=>({client,filePath:files[client],previous:await getCurrentFile(files[client]),content:'updated',changed:true}));
   await writeFile(files['claude-code'],'assistant changed its settings');
   const results=await applyBatch(plans,saveConfig);
   assert.deepEqual(results.map(x=>x.status),['updated','conflict','updated','updated']);
   assert.equal(await readFile(files['claude-code'],'utf8'),'assistant changed its settings');
   for(const c of ['codex','gemini','copilot'])assert.equal(await readFile(files[c],'utf8'),'updated');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('a newly created config is not overwritten by a stale missing-file plan',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-new-conflict-'));
 try{
   const file=path.join(root,'config.json');
   const previous=await getCurrentFile(file);
   await writeFile(file,'new settings');
   await assert.rejects(saveConfig(file,previous,'would overwrite'),{code:'ZAZA_CONFIG_CONFLICT'});
   assert.equal(await readFile(file,'utf8'),'new settings');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('installer lock prevents another cooperating writer and preserves reviewed file',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-lock-'));
 try{
   const file=path.join(root,'config.json');
   await writeFile(file,'original');
   const previous=await getCurrentFile(file);
   await writeFile(file+'.zazalens-lock','');
   await assert.rejects(saveConfig(file,previous,'updated'),{code:'ZAZA_CONFIG_CONFLICT'});
   assert.equal(await readFile(file,'utf8'),'original');
   await rm(file+'.zazalens-lock');
   await saveConfig(file,previous,'updated');
   assert.equal(await readFile(file,'utf8'),'updated');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('an atomically replaced config is rejected even when its contents are identical',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-identity-'));
 try{
   const file=path.join(root,'config.json');
   await writeFile(file,'same');
   const previous=await getCurrentFile(file);
   await writeFile(file+'.new','same');
   await rename(file+'.new',file);
   await assert.rejects(saveConfig(file,previous,'updated'),{code:'ZAZA_CONFIG_CONFLICT'});
   assert.equal(await readFile(file,'utf8'),'same');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('hard-linked configurations are refused',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-hardlink-'));
 try{
   const file=path.join(root,'config.json');
   await writeFile(file,'same');
   await link(file,file+'.alias');
   await assert.rejects(getCurrentFile(file),/linked configuration/);
 }finally{await rm(root,{recursive:true,force:true});}
});
