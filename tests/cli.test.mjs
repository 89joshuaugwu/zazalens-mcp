import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, writeFile, readdir, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync, spawn} from 'node:child_process';
import {configPaths,packageSpec,launchSpec,prepareCodex,prepareClaude,codexBlock,SERVER} from '../bin/config.mjs';

const cli=new URL('../bin/cli.mjs',import.meta.url).pathname;

function call(args,root){
  return spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:20000,env:{...process.env,HOME:root,APPDATA:path.join(root,'AppData','Roaming'),ZAZA_MCP_ALLOWED_DIRS:''}});
}

test('GitHub and future npm launcher use a single executable and pin refs safely',()=>{
  assert.equal(packageSpec('github'),'github:89joshuaugwu/zazalens-mcp');
  assert.equal(packageSpec('github','v1.3.0'),'github:89joshuaugwu/zazalens-mcp#v1.3.0');
  assert.equal(packageSpec('npm'),'zazalens-mcp');
  assert.throws(()=>packageSpec('github','bad\ncommand'));
  assert.throws(()=>packageSpec('npm','v1.3.0'));
  assert.equal(launchSpec({platform:'win32'}).command,'npx.cmd');
  assert.equal(launchSpec({platform:'linux',source:'github'}).args[2],'serve');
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
  assert.equal(JSON.parse(first.content).mcpServers['zaza-lens'].args[1],'github:89joshuaugwu/zazalens-mcp');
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
    const cd=path.join(root,'.codex');
    const cl=path.join(root,'.config','Claude');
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
    const folder=path.join(root,'.config','Claude');
    await mkdir(folder,{recursive:true});
    const file=path.join(folder,'claude_desktop_config.json');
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
