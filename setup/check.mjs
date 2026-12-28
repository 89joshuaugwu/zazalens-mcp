#!/usr/bin/env node
// Dependency-free local protocol smoke test for a freshly downloaded GitHub copy.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const child=spawn(process.execPath,[path.join(root,'mcp','stdio.mjs')],{cwd:root,stdio:['pipe','pipe','pipe'],env:{...process.env,ZAZA_MCP_ALLOWED_DIRS:'',ZAZA_MCP_DOCUMENT_DIRS:''}});
const metadata={'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{},'io.modelcontextprotocol/clientInfo':{name:'zaza-lens-check',version:'1.0.0'}};
const requests=[
 {jsonrpc:'2.0',id:1,method:'server/discover',params:{_meta:metadata}},
 {jsonrpc:'2.0',id:2,method:'tools/list',params:{_meta:metadata}},
 {jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'inspect_text',arguments:{text:'Zaza\u200bLens'},_meta:metadata}},
 {jsonrpc:'2.0',id:4,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'zaza-lens-check',version:'1.0.0'}}}
];
let stdout='',stderr='';
child.stdout.on('data',d=>{stdout+=d;});
child.stderr.on('data',d=>{stderr+=d;});
const timeout=setTimeout(()=>{console.error('FAIL: Local MCP server did not finish.');child.kill();process.exitCode=1;},8000);
child.stdin.end(requests.map(r=>JSON.stringify(r)).join('\n')+'\n');
try {
 const exitCode=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
 clearTimeout(timeout);
 const responses=stdout.trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));
 if(exitCode!==0||responses.length!==4) throw new Error(`Unexpected MCP exit or response count: ${exitCode}, ${responses.length}`);
 if(responses[0].result?.resultType!=='complete'||responses[0].result?.supportedVersions?.[0]!=='2026-07-28') throw new Error('Modern discovery did not respond correctly.');
 if(!responses[1].result?.tools?.some(x=>x.name==='inspect_text')) throw new Error('Text tool is missing.');
 if(responses[2].result?.structuredContent?.total_findings!==1) throw new Error('Text scan did not identify the test character.');
 if(!responses[3].result?.capabilities?.tools) throw new Error('Legacy initialization did not respond.');
 console.log('PASS: Zaza Lens MCP runs locally, lists its tools and inspects text.');
 console.log('No npm install or paid API key is required.');
} catch(error) {
 clearTimeout(timeout); console.error('FAIL:',error.message);
 if(stderr) console.error('Server:',stderr.slice(0,1000));
 process.exitCode=1;
}
