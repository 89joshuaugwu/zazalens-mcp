#!/usr/bin/env node
// Dependency-free STDIO entrypoint for Claude Desktop, Codex CLI and compatible MCP clients.
// stdout is reserved solely for JSON-RPC. All diagnostics go to stderr.
import readline from 'node:readline';
import { dispatchRpc } from './jsonrpc.mjs';
import { definitions } from './registry.mjs';
import { makeLocalFileDefinitions } from './local-files.mjs';

let tools;
try { tools=[...definitions,...makeLocalFileDefinitions()]; }
catch(error) { console.error('Zaza Lens MCP could not start:',error.message); process.exit(1); }
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
let pending=Promise.resolve();
for await (const line of rl) {
  // Queue calls so a cleanup cannot race an inspection in a single MCP connection.
  pending=pending.then(async()=>{
    let value;
    try { value=JSON.parse(line); }
    catch { process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})+'\n');return; }
    const response=await dispatchRpc(value,{tools});
    if(response) process.stdout.write(JSON.stringify(response)+'\n');
  }).catch(error=>console.error('Zaza Lens MCP request failed:',error.message));
}
await pending;
