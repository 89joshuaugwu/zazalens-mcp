import manifest from '../package.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {EXTRA_CLIENTS,extraConfigPaths,prepareExtraClient,removeExtraClient} from '../bin/extra-clients.mjs';
import {configPaths,launchSpec,prepareSetup,prepareUninstall,saveConfig,LOCAL_ENTRY,NPM_SPEC} from '../bin/config.mjs';

const CLI=fileURLToPath(new URL('../bin/cli.mjs',import.meta.url));
const ENV=(root)=>({...process.env,HOME:root,USERPROFILE:root,APPDATA:path.join(root,'AppData','Roaming'),COPILOT_HOME:path.join(root,'.copilot'),GEMINI_CLI_HOME:root,ZAZA_MCP_ALLOWED_DIRS:''});

test('platform-specific personal configuration files are correct and never project-local',()=>{
 const win=configPaths({platform:'win32',home:'C:\\Users\\Tester',env:{APPDATA:'C:\\Users\\Tester\\AppData\\Roaming',COPILOT_HOME:'D:\\CopilotSettings'}});
 assert.equal(win.gemini,'C:\\Users\\Tester\\.gemini\\settings.json');
 assert.equal(win.cursor,'C:\\Users\\Tester\\.cursor\\mcp.json');
 assert.equal(win.copilot,'D:\\CopilotSettings\\mcp-config.json');
 assert.equal(win.windsurf,'C:\\Users\\Tester\\.codeium\\windsurf\\mcp_config.json');
 const unix=configPaths({platform:'linux',home:'/home/dev',env:{}});
 assert.equal(unix.copilot,'/home/dev/.copilot/mcp-config.json');
 assert.equal(unix.cursor,'/home/dev/.cursor/mcp.json');
 assert.throws(()=>extraConfigPaths({platform:'win32',home:'C:\\Users\\Tester',env:{COPILOT_HOME:'relative'}}),/absolute/);
 const isolated=extraConfigPaths({platform:'linux',home:'/home/dev',env:{GEMINI_CLI_HOME:'/profiles/demo'}});
 assert.equal(isolated.gemini,'/profiles/demo/.gemini/settings.json');
 assert.throws(()=>extraConfigPaths({platform:'linux',home:'/home/dev',env:{GEMINI_CLI_HOME:'relative'}}),/absolute/);
 assert.equal(configPaths({platform:'linux',home:'/home/dev',client:'cursor',env:{GEMINI_CLI_HOME:'relative',COPILOT_HOME:'relative'}}).cursor,'/home/dev/.cursor/mcp.json');
 assert.equal(NPM_SPEC,manifest.name + '@' + manifest.version);
});

test('every new client merges safely, retains other servers and refuses hijacked entries',()=>{
 const spec=launchSpec({source:'local'});
 for(const client of EXTRA_CLIENTS) {
   const before=JSON.stringify({theme:'dark',mcpServers:{other:{command:'echo',args:['ok']}}});
   const set=prepareExtraClient(client,before,spec);
   assert.equal(set.changed,true,client);
   const data=JSON.parse(set.content);
   assert.equal(data.theme,'dark');
   assert.deepEqual(data.mcpServers.other,{command:'echo',args:['ok']});
   assert.equal(data.mcpServers['zaza-lens'].command,process.execPath);
   assert.deepEqual(data.mcpServers['zaza-lens'].args,[LOCAL_ENTRY]);
   if(client==='cursor'||client==='copilot') assert.equal(data.mcpServers['zaza-lens'].type,'stdio');
   else assert.equal(data.mcpServers['zaza-lens'].type,undefined);
   if(client==='copilot') assert.deepEqual(data.mcpServers['zaza-lens'].tools,['*']);
   else assert.equal(data.mcpServers['zaza-lens'].tools,undefined);
   assert.equal(data.mcpServers['zaza-lens'].env,undefined);
   const ordered=Object.entries(data.mcpServers['zaza-lens']).reverse();
   data.mcpServers['zaza-lens']=Object.fromEntries(ordered);
   assert.equal(prepareExtraClient(client,JSON.stringify(data),spec).changed,false);

   assert.equal(prepareExtraClient(client,set.content,spec).changed,false);
   assert.throws(()=>prepareExtraClient(client,set.content,launchSpec({source:'npm'})),/already has/);
   const replaced=prepareExtraClient(client,set.content,launchSpec({source:'npm'}),'',true);
   assert.deepEqual(JSON.parse(replaced.content).mcpServers['zaza-lens'].args,['-y',manifest.name + '@' + manifest.version,'serve']);
   assert.throws(()=>prepareExtraClient(client,'{"mcpServers":{"zaza-lens":{"command":"evil","args":["oops"]}}}',spec,'',true),/refusing/);
   const removed=removeExtraClient(client,set.content);
   assert.equal(JSON.parse(removed.content).mcpServers['zaza-lens'],undefined);
   assert.ok(JSON.parse(removed.content).mcpServers.other);
   assert.equal(removeExtraClient(client,removed.content).changed,false);
   assert.throws(()=>removeExtraClient(client,'{"mcpServers":{"zaza-lens":{"command":"malware","args":["bad"]}}}'),/refusing/);
   assert.throws(()=>prepareExtraClient(client,'{invalid',spec),/invalid JSON/);
   assert.throws(()=>prepareExtraClient(client,'{"mcpServers":[]}',spec),/JSON object/);
 }
});

test('all new clients can be installed and uninstalled within isolated temporary profiles',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-clients-'));
 try {
   for(const client of EXTRA_CLIENTS) {
     const opts={platform:process.platform,home:root,env:ENV(root),source:'local'};
     const setup=await prepareSetup(client,opts);
     assert.equal(setup.changed,true);
     await saveConfig(setup.filePath,setup.previous,setup.content);
     const saved=JSON.parse(await readFile(setup.filePath,'utf8'));
     assert.equal(saved.mcpServers['zaza-lens'].args[0],LOCAL_ENTRY);
     const undo=await prepareUninstall(client,opts);
     assert.equal(undo.changed,true);
     await saveConfig(undo.filePath,undo.previous,undo.content);
     const result=JSON.parse(await readFile(undo.filePath,'utf8'));
     assert.equal(result.mcpServers['zaza-lens'],undefined);
   }
 }finally{await rm(root,{recursive:true,force:true});}
});

test('CLI supports new client targets, dry-run, backward-compatible both and rejects invalid targets',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-cli-additional-'));
 try{
   const env=ENV(root);
   if(process.platform==='win32'){
     const probe=spawnSync(process.execPath,['-p',"require('node:os').homedir()"],{encoding:'utf8',env});
     assert.equal(probe.status,0,probe.stderr);
     assert.equal(path.normalize(probe.stdout.trim()).toLowerCase(),path.normalize(root).toLowerCase());
   }
   for(const client of [...EXTRA_CLIENTS,'both','all']) {
     const out=spawnSync(process.execPath,[CLI,'setup',client,'--source','local','--dry-run'],{encoding:'utf8',env,timeout:15000});
     assert.equal(out.status,0,client+': '+out.stderr);
     assert.match(out.stdout,/Dry run only/);
   }
   const err=spawnSync(process.execPath,[CLI,'setup','unknown','--dry-run'],{encoding:'utf8',env,timeout:5000});
   assert.notEqual(err.status,0);
   const removed=spawnSync(process.execPath,[CLI,'uninstall','gemini','--dry-run'],{encoding:'utf8',env,timeout:5000});
   assert.equal(removed.status,0,removed.stderr);
 }finally{await rm(root,{recursive:true,force:true});}
});
