import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';

export const EXTRA_CLIENTS = Object.freeze(['gemini','cursor','copilot','windsurf']);
const ENTRY = 'zaza-lens';

function plain(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function extraConfigPaths({platform,home,env={},client}) {
  const pm=platform==='win32' ? path.win32 : path.posix;
  const geminiHome=env.GEMINI_CLI_HOME || home;
  if((!client || client === 'gemini') && !pm.isAbsolute(geminiHome)) {
    throw new Error('GEMINI_CLI_HOME must be an absolute directory when set.');
  }
  const copilotBase=env.COPILOT_HOME || pm.join(home,'.copilot');
  if((!client || client === 'copilot') && !pm.isAbsolute(copilotBase)) {
    throw new Error('COPILOT_HOME must be an absolute directory when set.');
  }
  return {
    gemini:pm.join(geminiHome,'.gemini','settings.json'),
    cursor:pm.join(home,'.cursor','mcp.json'),
    copilot:pm.join(copilotBase,'mcp-config.json'),
    windsurf:pm.join(home,'.codeium','windsurf','mcp_config.json')
  };
}

function validateClient(client) {
  if(!EXTRA_CLIENTS.includes(client)) throw new Error('Unknown MCP client: '+client);
}

function parseConfig(client,oldContent) {
  if(typeof oldContent!=='string') throw new Error('Expected JSON settings text.');
  let data;
  try {data=oldContent.trim()?JSON.parse(oldContent):{};}
  catch {throw new Error(client+' configuration contains invalid JSON; it was not changed.');}
  if(!plain(data)) throw new Error(client+' settings must be a JSON object.');
  if(data.mcpServers!==undefined && !plain(data.mcpServers)) {
    throw new Error(client+' mcpServers must be a JSON object.');
  }
  return data;
}

function ours(value) {
  if(!plain(value) || typeof value.command!=='string' || !Array.isArray(value.args)) return false;
  if(!value.args.every(part=>typeof part==='string'))return false;
  const joined=[value.command,...value.args].join(' ').replace(/\\/g,'/');
  return /zazalens-mcp|zaza[-_]lens|\/mcp\/stdio\.mjs/i.test(joined);
}

function wanted(client,spec,allowedDir) {
  const configured = {
    ...(client==='cursor'||client==='copilot'?{type:'stdio'}:{}),
    command:spec.command,
    args:[...spec.args],
    ...(client==='copilot'?{tools:['*']}:{})
  };
  if(allowedDir || spec.env) configured.env={...spec.env,...(allowedDir?{ZAZA_MCP_ALLOWED_DIRS:allowedDir}:{})};
  return configured;
}

export function prepareExtraClient(client,oldContent,spec,allowedDir='',replace=false) {
  validateClient(client);
  const data=parseConfig(client,oldContent);
  const desired=wanted(client,spec,allowedDir);
  const current=data.mcpServers?.[ENTRY];
  if(current!==undefined) {
    if(isDeepStrictEqual(current,desired)) return {changed:false,content:oldContent,reason:'already configured'};
    if(!replace) throw new Error(client+' already has zaza-lens. Re-run with --replace only after reviewing that entry.');
    if(!ours(current)) throw new Error('Existing '+client+' entry does not appear to belong to Zaza Lens; refusing to replace it.');
  }
  data.mcpServers={...(data.mcpServers||{}),[ENTRY]:desired};
  return {changed:true,content:JSON.stringify(data,null,2)+'\n'};
}

export function removeExtraClient(client,oldContent) {
  validateClient(client);
  const data=parseConfig(client,oldContent);
  const current=data.mcpServers?.[ENTRY];
  if(current===undefined) return {changed:false,content:oldContent,reason:'not installed'};
  if(!ours(current)) throw new Error('Existing '+client+' entry does not appear to belong to Zaza Lens; refusing to remove it.');
  delete data.mcpServers[ENTRY];
  return {changed:true,content:JSON.stringify(data,null,2)+'\n'};
}
