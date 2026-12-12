import manifest from '../package.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, writeFile, readdir, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync, spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {configPaths,packageSpec,launchSpec,prepareCodex,prepareClaude,removeCodex,removeClaude,codexBlock,SERVER,LOCAL_ENTRY} from '../bin/config.mjs';

const cli=fileURLToPath(new URL('../bin/cli.mjs',import.meta.url));

// Each CLI test must use temporary home/config directories. On Windows,
// os.homedir() uses USERPROFILE rather than HOME; overriding HOME alone can
// accidentally modify a developer's real ~/.codex/config.toml.
function isolatedEnv(root){
  return {
    ...process.env,
    HOME:root,
    USERPROFILE:root,
    APPDATA:path.join(root,'AppData','Roaming'),
    CLAUDE_CONFIG_DIR:root,
    COPILOT_HOME:path.join(root,'.copilot'),
    GEMINI_CLI_HOME:root,
    ZAZA_MCP_ALLOWED_DIRS:''
  };
}
function tempConfigPaths(root){
  return configPaths({platform:process.platform,home:root,env:isolatedEnv(root)});
}
function call(args,root){
  const env=isolatedEnv(root);
  if(process.platform==='win32') {
    // Fail safely before running any write-capable CLI if Windows does not
    // resolve the test subprocess's profile to the temporary directory.
    const probe=spawnSync(process.execPath,['-p',"require('node:os').homedir()"],{encoding:'utf8',env});
    assert.equal(probe.status,0,probe.stderr);
    assert.equal(path.normalize(probe.stdout.trim()).toLowerCase(),path.normalize(root).toLowerCase());
  }
  return spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:20000,env});
}

test('GitHub and future npm launcher use a single executable and pin refs safely',()=>{
  assert.equal(packageSpec('github'),'github:89joshuaugwu/zazalens-mcp');
  assert.equal(packageSpec('github','v1.3.0'),'github:89joshuaugwu/zazalens-mcp#v1.3.0');
  assert.equal(packageSpec('npm'),manifest.name + '@' + manifest.version);
  assert.throws(()=>packageSpec('github','bad\ncommand'));
  assert.throws(()=>packageSpec('npm','v1.3.0'));
  assert.equal(launchSpec({platform:'win32'}).command,'npx.cmd');
  assert.deepEqual(launchSpec({platform:'linux',source:'github'}).args,['--allow-git=root','-y','github:89joshuaugwu/zazalens-mcp','serve']);
  assert.equal(launchSpec({platform:'linux',source:'local'}).args[0],LOCAL_ENTRY);
  assert.equal(launchSpec({platform:'linux',source:'local'}).command,process.execPath);
  assert.equal(configPaths({platform:'win32',home:'C:\\Users\\Example',env:{APPDATA:'C:\\Users\\Example\\AppData\\Roaming'}}).codex,'C:\\Users\\Example\\.codex\\config.toml');
});

test('Codex TOML preserves other settings and refuses duplicate server keys',()=>{
  const old='model = "gpt-6"\n[mcp_servers.existing]\ncommand = "echo"\n';
  const spec=launchSpec({source:'github',platform:'linux'});
  const first=prepareCodex(old,spec);
  assert.equal(first.changed,true);
  assert.match(first.content,/model = "gpt-6"/);
  assert.match(first.content,/\[mcp_servers.zaza_lens\]/);
  assert.equal(prepareCodex(first.content,spec).changed,false);
  assert.throws(()=>prepareCodex(old+'\n[mcp_servers.zaza_lens]\ncommand = "node"\n',spec),/already has/);
  assert.match(codexBlock(spec,'/tmp/pictures'),/ZAZA_MCP_ALLOWED_DIRS/);
  assert.equal(SERVER,'zaza_lens');
});

test('Claude JSON setup preserves unrelated entries and refuses invalid or duplicate configs',()=>{
  const source='{"theme":"dark","mcpServers":{"other":{"command":"echo"}}}';
  const spec=launchSpec({source:'github',platform:'linux'});
  const first=prepareClaude(source,spec);
  assert.equal(JSON.parse(first.content).mcpServers.other.command,'echo');
  assert.equal(JSON.parse(first.content).mcpServers['zaza-lens'].args[2],'github:89joshuaugwu/zazalens-mcp');
  assert.equal(prepareClaude(first.content,spec).changed,false);
  assert.throws(()=>prepareClaude('{bad',spec),/invalid JSON/);
  assert.throws(()=>prepareClaude('{"mcpServers":{"zaza-lens":{"command":"other"}}}',spec),/already has/);
  assert.throws(()=>prepareClaude('{"mcpServers":[]}',spec),/must be a JSON object/);
});

test('explicit upgrade replaces only existing Zaza Lens settings',()=>{
  const spec=launchSpec({source:'github',platform:'linux'});
  const old='model = "gpt-6"\n[mcp_servers.zaza_lens]\ncommand = "node"\nargs = ["/Users/test/zazalens-mcp/mcp/stdio.mjs"]\n[mcp_servers.zaza_lens.env]\nZAZA_MCP_ALLOWED_DIRS = "/tmp/images"\n[mcp_servers.other]\ncommand = "echo"\n';
  const updated=prepareCodex(old,spec,'',true).content;
  assert.equal((updated.match(/\[mcp_servers.zaza_lens\]/g)||[]).length,1);
  assert.match(updated,/\[mcp_servers.other\]/);
  assert.doesNotMatch(updated,/ZAZA_MCP_ALLOWED_DIRS/);
  assert.match(updated,/github:89joshuaugwu\/zazalens-mcp/);
  assert.throws(()=>prepareCodex('[mcp_servers.zaza_lens]\ncommand = "something-else"\n',spec,'',true),/does not appear/);
  const c=prepareClaude('{"mcpServers":{"zaza-lens":{"command":"node","args":["C:/tools/zazalens-mcp/mcp/stdio.mjs"]},"other":{"command":"echo"}}}',spec,'',true);
  assert.equal(JSON.parse(c.content).mcpServers.other.command,'echo');
  assert.equal(JSON.parse(c.content).mcpServers['zaza-lens'].command,'npx');
  assert.throws(()=>prepareClaude('{"mcpServers":{"zaza-lens":{"command":"some-other-agent","args":[]}}}',spec,'',true),/does not appear/);
});

test('CLI dry-run makes no changes and setup for both clients backs up existing config',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'zazalens-cli-test-'));
  try {
    const dry=call(['setup','both','--source','github','--dry-run'],root);
    assert.equal(dry.status,0,dry.stderr);
    assert.match(dry.stdout,/Dry run only/);
    const homeFiles=await readdir(root);
    assert.equal(homeFiles.length,0);
    const sandbox=tempConfigPaths(root);
    const cd=path.dirname(sandbox.codex);
    const cl=path.dirname(sandbox.claude);
    await mkdir(cd,{recursive:true});
    await mkdir(cl,{recursive:true});
    await writeFile(path.join(cd,'config.toml'),'model = "gpt-6"\n');
    await writeFile(path.join(cl,'claude_desktop_config.json'),' {"mcpServers":{"another":{"command":"echo"}}} ');
    const installed=call(['setup','both','--source','github','--yes'],root);
    assert.equal(installed.status,0,installed.stderr+'\n'+installed.stdout);
    const codex=await readFile(path.join(cd,'config.toml'),'utf8');
    const claude=JSON.parse(await readFile(path.join(cl,'claude_desktop_config.json'),'utf8'));
    assert.match(codex,/model = "gpt-6"/);
    assert.match(codex,/github:89joshuaugwu\/zazalens-mcp/);
    assert.equal(claude.mcpServers.another.command,'echo');
    assert.equal(claude.mcpServers['zaza-lens'].args.at(-1),'serve');
    assert.equal(claude.mcpServers['zaza-lens'].env,undefined);
    assert.ok((await readdir(cd)).some(f=>f.includes('backup')));
    assert.ok((await readdir(cl)).some(f=>f.includes('backup')));
    const again=call(['setup','both','--source','github','--yes'],root);
    assert.equal(again.status,0,again.stderr);
    assert.match(again.stdout,/Already configured/);
  }finally {await rm(root,{recursive:true,force:true});}
});

test('CLI refuses malformed or pre-existing entries instead of overwriting',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'zazalens-cli-test-'));
  try {
    const file=tempConfigPaths(root).claude;
    const folder=path.dirname(file);
    await mkdir(folder,{recursive:true});
    await writeFile(file,'INVALID JSON');
    const attempt=call(['setup','claude','--source','github','--yes'],root);
    assert.notEqual(attempt.status,0);
    assert.equal(await readFile(file,'utf8'),'INVALID JSON');
  }finally {await rm(root,{recursive:true,force:true});}
});

test('CLI serve subcommand keeps stdout JSON-RPC only',async()=>{
  const child=spawn(process.execPath,[cli,'serve'],{stdio:['pipe','pipe','pipe'],env:{...process.env,ZAZA_MCP_ALLOWED_DIRS:''}});
  let out='',err='';child.stdout.on('data',chunk=>out+=chunk);child.stderr.on('data',chunk=>err+=chunk);
  child.stdin.end(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n');
  const code=await new Promise((resolve,reject)=>{const tm=setTimeout(()=>{child.kill();reject(Error('timeout'));},5000);child.on('close',n=>{clearTimeout(tm);resolve(n);});});
  assert.equal(code,0,err);
  assert.ok(JSON.parse(out.trim()).result.tools.some(t=>t.name==='inspect_text'));
});


test('safe uninstall removes only Zaza Lens entries and preserves everything else',()=>{
  const local=launchSpec({source:'local'});
  const codex='model = "gpt-6"\n[mcp_servers.other]\ncommand = "echo"\n';
  const withZaza=prepareCodex(codex,local,'/tmp/images').content;
  assert.match(withZaza,/mcp_servers.zaza_lens.env/);
  const removed=removeCodex(withZaza);
  assert.equal(removed.changed,true);
  assert.match(removed.content,/\[mcp_servers.other\]/);
  assert.doesNotMatch(removed.content,/mcp_servers.zaza_lens/);
  assert.equal(removeCodex(removed.content).changed,false);
  assert.throws(()=>removeCodex('[mcp_servers.zaza_lens]\ncommand = "other"\nargs = ["script.js"]\n'),/does not appear/);
  assert.throws(()=>removeCodex('[mcp_servers.zaza_lens.env]\nX = "secret"\n'),/Orphan/);

  const claude='{"theme":"dark","mcpServers":{"other":{"command":"echo"}}}';
  const withClaude=prepareClaude(claude,local).content;
  const removedClaude=removeClaude(withClaude);
  const data=JSON.parse(removedClaude.content);
  assert.equal(data.theme,'dark');
  assert.equal(data.mcpServers.other.command,'echo');
  assert.equal(data.mcpServers['zaza-lens'],undefined);
  assert.equal(removeClaude(removedClaude.content).changed,false);
  assert.throws(()=>removeClaude('{"mcpServers":{"zaza-lens":{"command":"evil","args":[]}}}'),/does not appear/);
});

test('local setup and uninstall work without npm or network and back up client configs',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'zazalens-local-test-'));
  try {
    const dry=call(['setup','both','--source','local','--dry-run'],root);
    assert.equal(dry.status,0,dry.stderr);
    assert.match(dry.stdout,/Local MCP self-test: PASS/);
    assert.equal((await readdir(root)).length,0);
    const first=call(['setup','both','--source','local','--yes'],root);
    assert.equal(first.status,0,first.stderr+'\n'+first.stdout);
    const sandbox=tempConfigPaths(root);
    const cd=sandbox.codex;
    const cl=sandbox.claude;
    let codex=await readFile(cd,'utf8');
    let claude=JSON.parse(await readFile(cl,'utf8'));
    assert.ok(codex.includes(JSON.stringify(LOCAL_ENTRY)), 'Codex must contain the TOML-escaped full local MCP path.');
    assert.match(codex,/command = /);
    assert.equal(claude.mcpServers['zaza-lens'].command,process.execPath);
    assert.equal(claude.mcpServers['zaza-lens'].args[0],LOCAL_ENTRY);
    assert.equal(claude.mcpServers['zaza-lens'].env,undefined);
    const removedDry=call(['uninstall','both','--dry-run'],root);
    assert.equal(removedDry.status,0,removedDry.stderr);
    assert.match(removedDry.stdout,/Dry run only/);
    assert.match(await readFile(cd,'utf8'),/mcp_servers.zaza_lens/);
    const removed=call(['uninstall','both','--yes'],root);
    assert.equal(removed.status,0,removed.stderr+'\n'+removed.stdout);
    codex=await readFile(cd,'utf8');
    claude=JSON.parse(await readFile(cl,'utf8'));
    assert.doesNotMatch(codex,/mcp_servers.zaza_lens/);
    assert.equal(claude.mcpServers['zaza-lens'],undefined);
    assert.ok((await readdir(path.dirname(cd))).some(f=>f.includes('backup')));
    assert.ok((await readdir(path.dirname(cl))).some(f=>f.includes('backup')));
  }finally{await rm(root,{recursive:true,force:true});}
});

test('explicit Desktop alias uses the same settings and bare setup needs a terminal',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'zazalens-picker-'));
  try {
    for(const client of ['claude','claude-desktop']){
      const result=call(['setup',client,'--dry-run'],root);
      assert.equal(result.status,0,result.stderr);
      assert.ok(result.stdout.includes(tempConfigPaths(root).claude));
    }
    const bare=call(['setup','--yes'],root);
    assert.equal(bare.status,1);
    assert.match(bare.stderr,/Specify a client/);
    assert.deepEqual(await readdir(root),[]);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('CLI continues with safe assistants when one config is invalid',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'zaza-partial-'));
  try {
    const files=tempConfigPaths(root);
    await mkdir(path.dirname(files.claude),{recursive:true});
    await writeFile(files.claude,'INVALID JSON');
    const result=call(['setup','both','--source','local','--yes'],root);
    assert.equal(result.status,1,result.stdout);
    assert.match(result.stdout,/codex: updated/);
    assert.match(result.stdout,/claude: skipped/);
    assert.match(await readFile(files.codex,'utf8'),/mcp_servers.zaza_lens/);
    assert.equal(await readFile(files.claude,'utf8'),'INVALID JSON');
    const undo=call(['uninstall','both','--yes'],root);
    assert.equal(undo.status,1,undo.stdout);
    assert.match(undo.stdout,/codex: updated/);
    assert.doesNotMatch(await readFile(files.codex,'utf8'),/mcp_servers.zaza_lens/);
    assert.equal(await readFile(files.claude,'utf8'),'INVALID JSON');
  }finally {await rm(root,{recursive:true,force:true});}
});

test('status checks all client settings without executing configured commands or exposing secrets',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'zaza-status-'));
 try {
   const paths=tempConfigPaths(root);
   const initial=call(['status'],root);
   assert.equal(initial.status,0,initial.stderr);
   assert.match(initial.stdout,/claude-code: not-configured/);
   assert.deepEqual(await readdir(root),[]);
   const setup=call(['setup','codex','--source','npm','--yes'],root);
   assert.equal(setup.status,0,setup.stderr);
   const current=call(['status','codex'],root);
   assert.equal(current.status,0,current.stderr);
   assert.match(current.stdout,/codex: current/);
   const secret='PRIVATE_DO_NOT_DISPLAY';
   await mkdir(path.dirname(paths.claude),{recursive:true});
   await writeFile(paths.claude,JSON.stringify({mcpServers:{'zaza-lens':{command:'unknown',args:[secret]}}}));
   const review=call(['status','claude'],root);
   assert.equal(review.status,1);
   assert.match(review.stdout,/needs-review/);
   assert.doesNotMatch(review.stdout, /PRIVATE_DO_NOT_DISPLAY/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('CLI reports the same version as the package', () => {
  for (const flag of ['--version','-v']) {
    const result = spawnSync(process.execPath, [cli,flag], {encoding:'utf8'});
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), manifest.version);
  }
});
