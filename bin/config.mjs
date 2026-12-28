import manifest from '../package.json' with { type: 'json' };
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {extraConfigPaths,prepareExtraClient,removeExtraClient,EXTRA_CLIENTS} from './extra-clients.mjs';

export const SERVER = 'zaza_lens';
export const CLAUDE_SERVER = 'zaza-lens';
export const GITHUB_SPEC = 'github:89joshuaugwu/zazalens-mcp';
export const NPM_SPEC = manifest.name + '@' + manifest.version;
export const LOCAL_ENTRY = fileURLToPath(new URL('../mcp/stdio.mjs', import.meta.url));

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function packageSpec(source = 'npm', ref = '') {
  if (!['npm', 'github'].includes(source)) throw new Error('Source must be npm or github.');
  if (ref && source !== 'github') throw new Error('--ref is only supported with --source github.');
  if (ref && !/^[a-zA-Z0-9._/-]{1,120}$/.test(ref)) throw new Error('Invalid GitHub reference.');
  return source === 'npm' ? NPM_SPEC : GITHUB_SPEC + (ref ? '#' + ref : '');
}

export function launchSpec({source = 'npm', ref = '', platform = process.platform} = {}) {
  if (source === 'local') {
    if (ref) throw new Error('--ref is not supported with --source local.');
    // This is a permanent clone/extracted folder, not a transient npx cache entry.
    return {command: process.execPath, args: [LOCAL_ENTRY]};
  }
  const args = source === 'github'
    ? ['--allow-git=root', '-y', packageSpec(source, ref), 'serve']
    : ['-y', packageSpec(source, ref), 'serve'];
  return {command: platform === 'win32' ? 'npx.cmd' : 'npx', args};
}

export function configPaths({platform = process.platform, home = os.homedir(), env = process.env, client} = {}) {
  const pm = platform === 'win32' ? path.win32 : path.posix;
  if (!home || !pm.isAbsolute(home)) throw new Error('A valid home directory is required.');
  const claude = platform === 'win32'
    ? pm.join(env.APPDATA || pm.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')
    : platform === 'darwin'
      ? pm.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
      : pm.join(home, '.config', 'Claude', 'claude_desktop_config.json');
  const codeHome=env.CLAUDE_CONFIG_DIR;
  if(client==='claude-code' && codeHome && !pm.isAbsolute(codeHome)) throw new Error('CLAUDE_CONFIG_DIR must be absolute.');
  return {claude, 'claude-code':codeHome?pm.join(codeHome,'.claude.json'):pm.join(home,'.claude.json'), codex: pm.join(home, '.codex', 'config.toml'), ...extraConfigPaths({platform,home,env,client})};
}

export function tomlString(value) {return JSON.stringify(value);}

export function codexBlock(spec, allowedDir = '') {
  const entries = [
    '# Zaza Lens MCP (installed by zazalens-mcp)',
    `[mcp_servers.${SERVER}]`,
    `command = ${tomlString(spec.command)}`,
    `args = [${spec.args.map(tomlString).join(', ')}]`,
  ];
  if (allowedDir || spec.env?.ZAZA_MCP_DOCUMENT_DIRS) {
    entries.push('', `[mcp_servers.${SERVER}.env]`);
    if(spec.env?.ZAZA_MCP_DOCUMENT_DIRS) entries.push(`ZAZA_MCP_DOCUMENT_DIRS = ${tomlString(spec.env.ZAZA_MCP_DOCUMENT_DIRS)}`);
    if(allowedDir) entries.push(`ZAZA_MCP_ALLOWED_DIRS = ${tomlString(allowedDir)}`);
  }
  return entries.join('\n') + '\n';
}

function isOurClaudeEntry(value) {
  if (!isObject(value) || typeof value.command !== 'string' || !Array.isArray(value.args)) return false;
  const joined=[value.command,...value.args].join(' ').replace(/\\/g,'/');
  return /zazalens-mcp|zaza[-_]lens|\/mcp\/stdio\.mjs/i.test(joined);
}

export function prepareCodex(oldContent, spec, allowedDir = '', replace = false) {
  if (typeof oldContent !== 'string') throw new Error('Expected Codex config text.');
  const headers=[...oldContent.matchAll(/^[ \t]*\[([^\]\r\n]+)\][ \t]*(?:#.*)?$/gm)];
  const sections=headers.map((match,index)=>({
    name:match[1].replace(/[\s'"]/g,''),
    start:match.index,
    end:headers[index+1]?.index ?? oldContent.length
  }));
  const owned=sections.filter(item=>item.name === 'mcp_servers.zaza_lens' || item.name === 'mcp_servers.zaza_lens.env');
  const existing=owned.some(item=>item.name === 'mcp_servers.zaza_lens');
  if (existing) {
    const block=codexBlock(spec,allowedDir);
    if (oldContent.endsWith(block)) return {changed:false,content:oldContent,reason:'already configured'};
    if (!replace) throw new Error('Codex already has zaza_lens. Re-run with --replace only after reviewing the old entry.');
    const root=owned.find(item=>item.name === 'mcp_servers.zaza_lens');
    const section=oldContent.slice(root.start,root.end);
    const body=section.slice(section.indexOf('\n')+1);
    if(!/zazalens-mcp|zaza[-_]lens|mcp[\\/]stdio\.mjs/i.test(body)) {
      throw new Error('Existing Codex server does not appear to be Zaza Lens; refusing to replace it.');
    }
    const positions=new Set(owned.map(item=>item.start));
    let cleaned='';let position=0;
    for(const entry of sections){
      if(!positions.has(entry.start)) continue;
      cleaned+=oldContent.slice(position,entry.start);
      position=entry.end;
    }
    cleaned+=oldContent.slice(position);
    oldContent=cleaned.trimEnd() + '\n';
  } else if(owned.length) {
    throw new Error('A Zaza Lens env section exists without the main server entry; edit Codex settings manually.');
  }
  const separator = oldContent && !oldContent.endsWith('\n') ? '\n\n' : oldContent ? '\n' : '';
  return {changed:true,content:oldContent + separator + codexBlock(spec,allowedDir)};
}

export function prepareClaude(oldContent, spec, allowedDir = '', replace = false) {
  let data;
  try {data = oldContent.trim() ? JSON.parse(oldContent) : {};}
  catch {throw new Error('Claude configuration contains invalid JSON; it was not changed.');}
  if (!isObject(data)) throw new Error('Claude configuration must be a JSON object.');
  if (data.mcpServers !== undefined && !isObject(data.mcpServers)) throw new Error('Claude mcpServers must be a JSON object.');
  const previous = data.mcpServers?.[CLAUDE_SERVER];
  const desired = {...spec, ...(allowedDir ? {env:{...spec.env,ZAZA_MCP_ALLOWED_DIRS:allowedDir}} : {})};
  if (previous !== undefined) {
    if (JSON.stringify(previous) === JSON.stringify(desired)) return {changed:false,content:oldContent,reason:'already configured'};
    if (!replace) throw new Error('Claude already has a zaza-lens server. Re-run with --replace only after reviewing it.');
    if (!isOurClaudeEntry(previous)) throw new Error('Existing Claude entry does not appear to be Zaza Lens; refusing to replace it.');
  }
  data.mcpServers = {...(data.mcpServers || {}), [CLAUDE_SERVER]:desired};
  return {changed:true,content:JSON.stringify(data,null,2)+'\n'};
}

export async function getCurrentFile(filePath) {
  try {
    const stat = await fs.lstat(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error('Refusing to modify a non-regular or linked configuration file: ' + filePath);
    const MAX_CONFIG=32*1024*1024;
    if(stat.size>MAX_CONFIG)throw new Error('Configuration is larger than 32 MiB; review manually.');
    const handle=await fs.open(filePath,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
    try {
      const before=await handle.stat();
      if(!before.isFile() || before.nlink!==1 || before.dev!==stat.dev || before.ino!==stat.ino || before.size!==stat.size || before.mtimeMs!==stat.mtimeMs)throw new ConfigConflict();
      const bytes=Buffer.alloc(before.size);
      for(let offset=0;offset<bytes.length;){
        const {bytesRead}=await handle.read(bytes,offset,bytes.length-offset,offset);
        if(!bytesRead)throw new ConfigConflict();
        offset+=bytesRead;
      }
      const after=await handle.stat();
      const named=await fs.lstat(filePath);
      if(!named.isFile()||named.isSymbolicLink()||named.nlink!==1 || named.dev!==after.dev||named.ino!==after.ino||named.size!==after.size||named.mtimeMs!==after.mtimeMs||
        before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||before.mode!==after.mode||before.nlink!==after.nlink)throw new ConfigConflict();
      return {exists:true,content:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),mode:after.mode&0o777,identity:[after.dev,after.ino,after.ctimeMs,after.mtimeMs,after.size].join(':')};
    } finally {await handle.close();}
  } catch(error) {
    if(error.code === 'ENOENT') return {exists:false,content:'',mode:0o600};
    throw error;
  }
}

export class ConfigConflict extends Error {
  constructor() {
    super('Configuration changed since inspection or another installer is writing it. No configuration was overwritten by this attempt. Close the assistant and retry.');
    this.name='ConfigConflict';
    this.code='ZAZA_CONFIG_CONFLICT';
  }
}

async function assertUnchanged(filePath,previous) {
  const current=await getCurrentFile(filePath);
  if(current.exists!==previous.exists || current.content!==previous.content || current.mode!==previous.mode || current.identity!==previous.identity) {
    throw new ConfigConflict();
  }
}

export async function saveConfig(filePath, previous, newContent) {
  await fs.mkdir(path.dirname(filePath),{recursive:true,mode:0o700});
  // Serialize cooperating Zaza Lens installers. Other editors need not honor this lock.
  const lockPath=filePath+'.zazalens-lock';
  let lock;
  try {lock=await fs.open(lockPath,'wx',0o600);}
  catch(error){if(error.code==='EEXIST')throw new ConfigConflict();throw error;}
  try {
    await assertUnchanged(filePath,previous);
    await writeReviewedConfig(filePath,previous,newContent);
  } finally {
    await lock.close();
    await fs.unlink(lockPath).catch(()=>{});
  }
}

async function writeReviewedConfig(filePath,previous,newContent){
  const tmp = filePath + '.zazalens-tmp-' + crypto.randomBytes(6).toString('hex');
  try {
    await fs.writeFile(tmp,newContent,{mode:previous.mode || 0o600,flag:'wx'});
    await assertUnchanged(filePath,previous);
    if (previous.exists) {
      // Save the exact reviewed snapshot, never a newly changed configuration.
      const backup=filePath+'.zazalens-backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.pid+'-'+crypto.randomBytes(4).toString('hex');
      await fs.writeFile(backup,previous.content,{mode:0o600,flag:'wx'});
      await fs.chmod(backup,0o600).catch(()=>{});
      console.log('Backup: '+backup);
      // Best-effort final conflict check; rename is atomic, not a cross-process CAS.
      await assertUnchanged(filePath,previous);
      await fs.rename(tmp,filePath);
    } else {
      // Link publishes the complete temporary file only if the target is absent.
      // Unlike rename, it cannot clobber a file created by another process.
      try { await fs.link(tmp,filePath); }
      catch(error) { if(error.code==='EEXIST') throw new ConfigConflict(); throw error; }
    }
  } finally {await fs.rm(tmp,{force:true}).catch(()=>{});}
}



function codexSections(content) {
  const headers=[...content.matchAll(/^[ \t]*\[([^\]\r\n]+)\][ \t]*(?:#.*)?$/gm)];
  const sections=headers.map((match,index)=>({
    name:match[1].replace(/[\s'"]/g,''),
    start:match.index,
    end:headers[index+1]?.index ?? content.length
  }));
  const owned=sections.filter(item=>item.name === 'mcp_servers.zaza_lens' || item.name === 'mcp_servers.zaza_lens.env');
  return {sections,owned};
}
function stripOwnedCodexSections(content, sections, owned) {
  const positions=new Set(owned.map(item=>item.start));
  let cleaned='',position=0;
  for(const entry of sections) {
    if(!positions.has(entry.start))continue;
    cleaned+=content.slice(position,entry.start);
    position=entry.end;
  }
  cleaned+=content.slice(position);
  return cleaned;
}
function assertOurCodexEntry(content, sections, owned) {
  const entry=owned.find(item=>item.name==='mcp_servers.zaza_lens');
  if(!entry) throw new Error('Orphan Zaza Lens Codex env section; review config manually.');
  const section=content.slice(entry.start,entry.end);
  const body=section.slice(section.indexOf('\n')+1);
  const launchLines=body.split('\n').filter(line=>/^\s*(?:command|args)\s*=/.test(line)).join('\n');
  if(!/zazalens-mcp|zaza[-_]lens|mcp[\\/]stdio\.mjs/i.test(launchLines)) {
    throw new Error('Existing Codex entry does not appear to belong to Zaza Lens; refusing to change it.');
  }
}
export function removeCodex(content) {
  if(typeof content!=='string')throw new Error('Expected Codex config text.');
  const {sections,owned}=codexSections(content);
  if(!owned.length)return {changed:false,content,reason:'not installed'};
  assertOurCodexEntry(content,sections,owned);
  return {changed:true,content:stripOwnedCodexSections(content,sections,owned).trimEnd()+'\n'};
}
export function removeClaude(content) {
  let data;
  try {data=content.trim()?JSON.parse(content):{};}
  catch {throw new Error('Claude configuration contains invalid JSON; it was not changed.');}
  if(!isObject(data))throw new Error('Claude configuration must be a JSON object.');
  if(data.mcpServers!==undefined && !isObject(data.mcpServers))throw new Error('Claude mcpServers must be a JSON object.');
  const existing=data.mcpServers?.[CLAUDE_SERVER];
  if(existing===undefined)return {changed:false,content,reason:'not installed'};
  if(!isOurClaudeEntry(existing))throw new Error('Existing Claude entry does not appear to belong to Zaza Lens; refusing to remove it.');
  delete data.mcpServers[CLAUDE_SERVER];
  return {changed:true,content:JSON.stringify(data,null,2)+'\n'};
}
export async function prepareUninstall(client, {platform=process.platform,home=os.homedir(),env=process.env}={}) {
  const paths=configPaths({platform,home,env,client});
  const filePath=paths[client];
  if(!filePath)throw new Error('Unsupported MCP client: '+client);
  const previous=await getCurrentFile(filePath);
  const result=client==='codex'?removeCodex(previous.content):(client==='claude'||client==='claude-code')?removeClaude(previous.content):removeExtraClient(client,previous.content);
  return {client,filePath,previous,...result};
}

export async function prepareSetup(client, {source='npm',ref='',allowedDir='',documentDir='',replace=false,platform=process.platform,home=os.homedir(),env=process.env} = {}) {
  const paths=configPaths({platform,home,env,client});
  const filePath=paths[client];
  if(!filePath) throw new Error('Unsupported MCP client: '+client);
  const previous=await getCurrentFile(filePath);
  let spec=launchSpec({source,ref,platform});
  if(client==='claude-code' && platform==='win32' && spec.command==='npx.cmd') spec={command:'cmd',args:['/c','npx',...spec.args]};
  if(documentDir) spec.env={ZAZA_MCP_DOCUMENT_DIRS:documentDir};
  const result=client==='codex'?prepareCodex(previous.content,spec,allowedDir,replace):(client==='claude'||client==='claude-code')?prepareClaude(previous.content,spec,allowedDir,replace):prepareExtraClient(client,previous.content,spec,allowedDir,replace);
  return {client,filePath,previous,...result,spec};
}
