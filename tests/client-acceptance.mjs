// Real CLI acceptance checks: isolated profile, no account/API credentials,
// no model prompts, no execution of arbitrary user configuration.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile);
const client=process.env.ZAZA_CLIENT;
const cli=process.env.ZAZA_CLIENT_BIN;
const known={codex:'codex','claude-code':'claude',gemini:'gemini',copilot:'copilot'};
assert.equal(cli,known[client]);
const bin=path.resolve(process.argv[2],cli);
const repo=fileURLToPath(new URL('../',import.meta.url));
const home=await mkdtemp(path.join(os.tmpdir(),'zaza-real-client-'));
const work=path.join(home,'work');
const env={
 PATH:process.env.PATH,HOME:home,USERPROFILE:home,
 APPDATA:path.join(home,'AppData','Roaming'),CODEX_HOME:path.join(home,'.codex'),
 CLAUDE_CONFIG_DIR:path.join(home,'.claude'),
 GEMINI_CLI_HOME:home,COPILOT_HOME:path.join(home,'.copilot'),
 CI:'1',NO_COLOR:'1',TERM:'dumb',
 DISABLE_TELEMETRY:'1',DISABLE_AUTOUPDATER:'1',
 ZAZA_MCP_ALLOWED_DIRS:''
};
if(process.env.LANG)env.LANG=process.env.LANG;
async function command(file,args,timeout=60000){
 const {stdout,stderr}=await run(file,args,{cwd:work,env,timeout,maxBuffer:2*1024*1024});
 return (stdout+'\n'+stderr).trim();
}
try{
 await mkdir(work,{recursive:true});
 const ver=await command(bin,['--version']);
 console.log('Official '+client+' version:',ver.slice(0,200));
 const installer=path.join(repo,'bin','cli.mjs');
 console.log(await command(process.execPath,[installer,'setup',client,'--source','local','--yes']));
 if(client==='gemini'){
   // Trust only the deliberately isolated CI workspace, never an actual user
   // directory. The current Gemini CLI honors its folderTrust settings.
   const settings=path.join(home,'.gemini','settings.json');
   const value=JSON.parse(await readFile(settings,'utf8'));
   value.security={...(value.security||{}),folderTrust:{enabled:false}};
   await writeFile(settings,JSON.stringify(value,null,2)+'\n');
 }
 const result=await command(bin,['mcp','list',...(client==='copilot'?['--json']:[])],90000);
 console.log(result.slice(0,4000));
 assert.match(result,/zaza[-_]lens/i,'The actual CLI did not discover the installed MCP entry');
 if(['claude-code','gemini'].includes(client)){
   assert.match(result,/connected|✓\s*Connected/i,'The actual CLI did not report a connected server');
   assert.doesNotMatch(result,/(?:disconnected|failed to connect|connection failed)/i);
   console.log('PASS: real CLI reports connected local MCP');
 }else{
   console.log('PASS: real CLI discovers the installed configuration (model-session execution not tested)');
 }
 const status=await command(process.execPath,[installer,'status',client]);
 assert.match(status,/configured-review|current/);
 await command(process.execPath,[installer,'uninstall',client,'--yes']);
 const after=await command(bin,['mcp','list',...(client==='copilot'?['--json']:[])],90000);
 assert.doesNotMatch(after,/zaza[-_]lens/i,'The actual client still lists the uninstalled entry');
 console.log('PASS: uninstall no longer appears in actual client configuration');
}finally{await rm(home,{recursive:true,force:true,maxRetries:3,retryDelay:200});}
