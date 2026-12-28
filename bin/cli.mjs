#!/usr/bin/env node
// The setup command modifies only Zaza Lens entries in explicitly named client configs.
import manifest from '../package.json' with { type: 'json' };
import {stat} from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {prepareSetup,prepareUninstall,saveConfig,NPM_SPEC} from './config.mjs';
import {planBatch,applyBatch} from './batch.mjs';

const SUPPORTED_CLIENTS=['codex','claude','claude-code','gemini','cursor','copilot','windsurf'];
function expandTarget(target){
  if(target==='claude-desktop') return ['claude'];
  if(target==='both') return ['codex','claude'];
  if(target==='all') return [...SUPPORTED_CLIENTS];
  if(SUPPORTED_CLIENTS.includes(target)) return [target];
  throw new Error('Choose codex, claude-desktop (alias: claude), claude-code, gemini, cursor, copilot, windsurf, both, or all.');
}

function help() {
  console.log(`Zaza Lens MCP: inspect evidence, preserve originals.

Commands:
  zazalens-mcp serve                  Start the local MCP server over stdio
  zazalens-mcp --version              Show the installed package version
  zazalens-mcp doctor                 Verify the local package
  zazalens-mcp status [client|all]    Read-only connection configuration check
  zazalens-mcp verify <absolute-image-path>  Experimental local C2PA report (requires trusted c2patool)
  zazalens-mcp setup codex            Connect to Codex CLI or IDE extension
  zazalens-mcp setup                  Choose assistants in a terminal
  zazalens-mcp setup claude-desktop   Connect to Claude Desktop (alias: claude)
  zazalens-mcp setup claude-code      Connect to Claude Code
  zazalens-mcp setup both             Connect to Codex and Claude Desktop (unchanged)
  zazalens-mcp setup gemini           Connect to Gemini CLI
  zazalens-mcp setup cursor           Connect to Cursor (global)
  zazalens-mcp setup copilot          Connect to GitHub Copilot CLI
  zazalens-mcp setup windsurf         Connect to Windsurf Cascade
  zazalens-mcp setup all              Choose any combination in a terminal
  zazalens-mcp uninstall both         Remove Zaza Lens from Codex and Claude
  zazalens-mcp uninstall all          Remove Zaza Lens from all supported apps

Setup options:
  --source local                      Run from a permanent Git clone, no npm download
  --source github                     Explicitly allow Git for this command on npm 12 (advanced)
  --source npm                        Use the published, version-pinned npm package (default)
  --ref <git-tag-or-commit>           Pin a GitHub release (github source only)
  --allow-images <existing-folder>    Opt into local image-file tools for one folder
  --allow-documents <folder>          Opt into local PDF, Word and TXT file tools
  --dry-run                           Preview planned changes without modifying files
  --replace                           Upgrade a reviewed, existing Zaza Lens entry
  --yes                               Accept the configuration change without prompting

First install from GitHub (Node.js 22.13+):
  git clone https://github.com/89joshuaugwu/zazalens-mcp.git
  cd zazalens-mcp
  node bin/cli.mjs setup both --source local

Published package setup commands (run outside the source checkout):
  npx -y ${NPM_SPEC} setup gemini
  npx -y ${NPM_SPEC} setup cursor
  npx -y ${NPM_SPEC} setup copilot
  npx -y ${NPM_SPEC} setup windsurf

Local file access is OFF unless --allow-images or --allow-documents is supplied.
`);
}

function parseOptions(args) {
  const options={source:'npm',ref:'',allowedDir:'',documentDir:'',dryRun:false,yes:false,replace:false};
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(arg==='--source') options.source=args[++i];
    else if(arg==='--ref') options.ref=args[++i];
    else if(arg==='--allow-images') options.allowedDir=args[++i];
    else if(arg==='--allow-documents') options.documentDir=args[++i];
    else if(arg==='--dry-run') options.dryRun=true;
    else if(arg==='--yes') options.yes=true;
    else if(arg==='--replace') options.replace=true;
    else throw new Error('Unknown setup option: '+arg);
  }
  if(!['npm','github','local'].includes(options.source)) throw new Error('--source must be npm, github or local.');
  if(options.ref && options.source!=='github') throw new Error('--ref requires --source github.');
  if(options.documentDir===undefined || options.allowedDir===undefined || options.source===undefined || options.ref===undefined) throw new Error('Missing option value.');
  return options;
}

function selfTest(){
  const [major,minor]=process.versions.node.split('.').map(Number);
  if(major<22||(major===22&&minor<13)) throw new Error('Node.js 22.13 or newer is required.');
  const check=path.resolve(import.meta.dirname,'..','setup','check.mjs');
  const result=spawnSync(process.execPath,[check],{encoding:'utf8',timeout:15000,env:{...process.env,ZAZA_MCP_ALLOWED_DIRS:''}});
  if(result.status!==0) throw new Error('Local MCP self-test failed:\n'+(result.stderr || result.stdout || result.error?.message || 'unknown error'));
  console.log('Local MCP self-test: PASS');
}

async function askConsent(){
  if(!process.stdin.isTTY) throw new Error('Interactive confirmation needs a terminal. Re-run with --yes only if you reviewed the planned changes.');
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try {return (await rl.question('Type yes to update the listed config files: ')).trim().toLowerCase()==='yes';}
  finally {rl.close();}
}

async function install(target,args){
  const options=parseOptions(args);
  const interactive=process.stdin.isTTY && process.stdout.isTTY;
  if(!target && !interactive) throw new Error('Specify a client for noninteractive setup, e.g. setup codex.');
  let targets=expandTarget(target ?? 'all');
  if(target==='all' && !interactive) {
    if(!options.yes && !options.dryRun) throw new Error('Open a terminal to select assistants.');
    targets=targets.filter(client=>client!=='claude-code'); // Preserve the six original noninteractive targets.
  } else if(!target || target==='all') {
    const {default:checkbox}=await import('@inquirer/checkbox');
    const names=['Codex','Claude Desktop','Claude Code','Gemini CLI','Cursor','GitHub Copilot CLI','Windsurf (Cascade)'];
    targets=await checkbox({message:'Choose the assistants to connect',required:true,
      instructions:' ↑/↓ move · Space toggle · A toggle all · Enter review',
      choices:targets.map((value,i)=>({value,name:names[i]}))});
  }
  selfTest();
  for(const key of ['allowedDir','documentDir']) {
    if(!options[key]) continue;
    if(options[key].includes(path.delimiter)||options[key].trim()!==options[key]||options[key].startsWith('--')) throw Error('Choose one folder without path list delimiters or surrounding spaces.');
    const chosen=path.resolve(options[key]);
    if(!(await stat(chosen)).isDirectory()) throw Error('Choose an existing directory.');
    options[key]=chosen;
  }
  const plans=await planBatch(targets,client=>prepareSetup(client,options));
  console.log('');
  console.log('Zaza Lens MCP setup');
  for(const plan of plans){
    if(plan.error){console.log('  '+plan.client+': skipped ('+plan.error+')');continue;}
    console.log('  '+plan.client+': '+plan.filePath+' ('+(plan.changed?'will update':'already configured')+')');
    console.log('    command: '+plan.spec.command+' '+plan.spec.args.join(' '));
  }
  console.log('  local image folder: '+(options.allowedDir || 'OFF (default)'));
  console.log('  local document folder: '+(options.documentDir || 'OFF (default)'));
  console.log('  HTTP server: not enabled');
  if(options.dryRun) {console.log('Dry run only. No changes made.');if(plans.some(p=>p.error))process.exitCode=1;return;}
  if(plans.some(p=>p.changed) && !options.yes && !await askConsent()) {console.log('Cancelled. No files changed.');return;}
  const results=await applyBatch(plans,saveConfig);
  if(results.every(r=>r.status==='unchanged')) console.log('Already configured. No changes made.');
  reportBatch(results,'setup');

}


async function uninstall(target,args){
  const targets=expandTarget(target);
  let dryRun=false,yes=false;
  for(const arg of args){
    if(arg==='--dry-run')dryRun=true;
    else if(arg==='--yes')yes=true;
    else throw new Error('Unknown uninstall option: '+arg);
  }
  const plans=await planBatch(targets,client=>prepareUninstall(client));
  console.log('Zaza Lens MCP uninstall (configuration only)');
  for(const plan of plans)console.log('  '+plan.client+': '+(plan.error?'skipped ('+plan.error+')':plan.filePath+' ('+(plan.changed?'remove entry':'not installed')+')'));
  console.log('  Other MCP servers and local source files will be kept.');
  if(dryRun){console.log('Dry run only. No changes made.');if(plans.some(p=>p.error))process.exitCode=1;return;}
  if(plans.some(p=>p.changed) && !yes && !await askConsent()) {console.log('Cancelled. No files changed.');return;}
  reportBatch(await applyBatch(plans,saveConfig),'uninstall');
}

function reportBatch(results,action){
  console.log('\nZaza Lens '+action+' summary');
  for(const result of results){
    console.log('  '+result.client+': '+result.status+(result.reason?' ('+result.reason+')':''));
    if(!['updated','unchanged'].includes(result.status)) {
      const command=action==='setup'?'setup '+result.client+' --replace':'uninstall '+result.client;
      console.log('    Review settings, close the affected assistant, then retry '+command+' using the same install source and file-access options.');
    }
  }
  const unsuccessful=results.filter(r=>!['updated','unchanged'].includes(r.status));
  if(unsuccessful.length){
    console.error('Partial '+action+': '+unsuccessful.length+' assistant(s) need attention. Successful changes were retained.');
    process.exitCode=1;
  } else console.log('Done. Restart your assistant and check its connected MCP tools.');
}

async function main(){
  const [command,...args]=process.argv.slice(2);
  if(!command || command==='--help' || command==='help' || command==='-h'){help();return;}
  if(command==='--version' || command==='-v'){
    console.log(manifest.version);
    return;
  }
  if(command==='serve'){
    if(args.length) throw new Error('serve takes no arguments.');
    await import('../mcp/stdio.mjs');return;
  }
  if(command==='doctor'){
    if(args.length) throw new Error('doctor takes no arguments.');
    selfTest();
    const {diagnose}=await import('./doctor.mjs');
    await diagnose();return;
  }
  if(command==='status'){
    if(args.length>1)throw new Error('Usage: zazalens-mcp status [client|all]');
    let target=args[0]??'all';
    if(target==='claude-desktop')target='claude';
    if(target!=='all'&&!SUPPORTED_CLIENTS.includes(target))throw new Error('Choose a supported assistant or all.');
    const {checkClients}=await import('./status.mjs');
    const results=await checkClients(target==='all'?SUPPORTED_CLIENTS:[target]);
    console.log('Zaza Lens connection configuration status ('+NPM_SPEC+')');
    for(const item of results)console.log('  '+item.client+': '+item.status+(item.reason?' ('+item.reason+')':''));
    console.log('Read-only. No configured commands executed. Restart your app and request inspect_text to test actual interoperability.');
    if(results.some(item=>item.status==='needs-review'))process.exitCode=1;
    return;
  }
  if(command==='verify'){
    if(args.length!==1) throw new Error('Usage: zazalens-mcp verify <absolute-image-path>');
    const {verifyLocalImage}=await import('../mcp/verify-local.mjs');
    const result=await verifyLocalImage(args[0]);
    console.log(JSON.stringify(result,null,2));
    if(result.status!=='verifier_report'||result.validation_state==='Invalid')process.exitCode=1;
    return;
  }
  if(command==='setup'){
    const hasTarget=args.length > 0 && !args[0].startsWith('-');
    await install(hasTarget ? args[0] : undefined,hasTarget ? args.slice(1) : args);return;
  }
  if(command==='uninstall'){
    await uninstall(args[0],args.slice(1));return;
  }
  throw new Error('Unknown command: '+command+'. Run zazalens-mcp --help.');
}

main().catch(error=>{console.error('Zaza Lens setup error: '+error.message);process.exitCode=1;});
