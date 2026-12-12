import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { dispatchRpc, MODERN_VERSION } from '../mcp/jsonrpc.mjs';
import { inspectTextOperation, cleanTextOperation, inspectImageBytes, cleanImageBytes } from '../mcp/operations.mjs';
import { handleMcpHttp } from '../mcp/http.mjs';
import { makeLocalFileDefinitions } from '../mcp/local-files.mjs';
import { definitions } from '../mcp/registry.mjs';

const seed=await readFile(new URL('../public/inspector/sample-field.png',import.meta.url));
function addMetadata(tag,body) {
  const raw=Buffer.concat([Buffer.from(tag),body]);
  const chunk=Buffer.alloc(raw.length+8);
  chunk.writeUInt32BE(body.length);
  raw.copy(chunk,4);
  chunk.writeUInt32BE(crc32(raw),raw.length+4);
  return Buffer.concat([seed.subarray(0,33),chunk,seed.subarray(33)]);
}
const interesting=addMetadata('tEXt',Buffer.from('Software\0ComfyUI'));
function request(id,method,params={}) {return {jsonrpc:'2.0',id,method,params};}
function modernRequest(id,method,params={}) {return request(id,method,{...params,_meta:{'io.modelcontextprotocol/protocolVersion':MODERN_VERSION,'io.modelcontextprotocol/clientCapabilities':{}}});}
function httpRequest(message,headers={},url='https://zaza.example/mcp') {
  return new Request(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...headers},body:JSON.stringify(message)});
}
function modernHeaders(message) {return {'mcp-protocol-version':MODERN_VERSION,'mcp-method':message.method,...(message.method==='tools/call'?{'mcp-name':message.params.name}:{})};}

test('advertises four read/clean tools with complete input schemas',async()=>{
  const response=await dispatchRpc(request(1,'tools/list'));
  assert.equal(response.result.tools.length,4);
  for(const tool of response.result.tools){assert.equal(tool.inputSchema.type,'object');assert.equal(tool.inputSchema.additionalProperties,false);}
  const discover=await dispatchRpc(modernRequest(2,'server/discover'));
  assert.deepEqual(discover.result.supportedVersions,[MODERN_VERSION]);
  assert.equal(discover.result.resultType,'complete');
  assert.equal(discover.result._meta['io.modelcontextprotocol/serverInfo'].name,'zaza-lens');
  const initialized=await dispatchRpc(request(3,'initialize',{protocolVersion:'2025-11-25'}));
  assert.equal(initialized.result.protocolVersion,'2025-11-25');
  assert.equal((await dispatchRpc(modernRequest(4,'tools/list'))).result._meta['io.modelcontextprotocol/serverInfo'].name,'zaza-lens');
  assert.equal((await dispatchRpc(modernRequest(5,'tools/list'))).result.resultType,'complete');
  assert.equal((await dispatchRpc(modernRequest(6,'tools/call',{name:'inspect_text',arguments:{text:'hello'}}))).result.resultType,'complete');
});

test('returns exact character locations and cleans only a selected occurrence',async()=>{
  const source='First\u200b line and 👩\u200d💻\nSecond\u200b line';
  const report=inspectTextOperation({text:source});
  assert.equal(report.total_findings,3);
  const selected=report.findings.filter(f=>f.codePoint==='U+200B')[1];
  assert.equal(selected.line,2);
  const result=cleanTextOperation({text:source,finding_ids:[selected.id]});
  assert.equal(result.cleaned_text,'First\u200b line and 👩\u200d💻\nSecond line');
  assert.equal(result.after_total,2);
  const invalid=await dispatchRpc(request(12,'tools/call',{name:'clean_text',arguments:{text:source,finding_ids:['made-up-id']}}));
  assert.equal(invalid.result.isError,true);
  assert.match(invalid.result.content[0].text,/not present/i);
});

test('metadata inspections report explicit generator clues and export an unchanged-pixel PNG',async()=>{
  const report=await inspectImageBytes(interesting);
  const field=report.findings.find(f=>f.label==='Software');
  assert.equal(field.kind,'ai-clue');
  assert.equal(field.removable,true);
  const output=await cleanImageBytes(interesting,[field.id]);
  assert.deepEqual(Buffer.from(output.bytes),seed);
  assert.equal(output.cleaned_size,seed.length);
  assert.equal((await inspectImageBytes(output.bytes)).findings.length,(await inspectImageBytes(seed)).findings.length);
});

test('unverified C2PA markers are not offered for removal',async()=>{
  const bytes=Buffer.alloc(33);
  bytes.writeUInt32BE(33);bytes.write('jumb',4);bytes.writeUInt32BE(25,8);bytes.write('jumd',12);
  Buffer.from('6332706100110010800000aa00389b71','hex').copy(bytes,16);
  const image=addMetadata('caBX',bytes);
  const report=await inspectImageBytes(image);
  const credential=report.findings.find(f=>f.kind==='credential');
  assert.equal(credential.removable,false);
  await assert.rejects(()=>cleanImageBytes(image,[credential.id]),/cannot be safely removed/);
});

test('HTTP default is disabled, optional token protects access, and modern requests are validated',async()=>{
  const msg=modernRequest(3,'tools/call',{name:'inspect_text',arguments:{text:'Hello\u200b world'}});
  assert.equal((await handleMcpHttp(httpRequest(msg,modernHeaders(msg)),{})).status,503);
  assert.equal((await handleMcpHttp(httpRequest(msg,modernHeaders(msg)),{ZAZA_MCP_PUBLIC:'1'})).status,503);
  assert.equal((await handleMcpHttp(httpRequest(msg,modernHeaders(msg)),{ZAZA_MCP_TOKEN:'secret'})).status,401);
  const headers={...modernHeaders(msg),authorization:'Bearer secret'};
  const ok=await handleMcpHttp(httpRequest(msg,headers),{ZAZA_MCP_TOKEN:'secret'});
  assert.equal(ok.status,200);
  const result=await ok.json();
  assert.equal(result.result.structuredContent.total_findings,1);
  const bad=await handleMcpHttp(httpRequest(msg,{...headers,'mcp-name':'other'}),{ZAZA_MCP_TOKEN:'secret'});
  assert.equal(bad.status,400);
  const otherOrigin=await handleMcpHttp(httpRequest(msg,{...headers,origin:'https://evil.example'}),{ZAZA_MCP_TOKEN:'secret'});
  assert.equal(otherOrigin.status,403);
  const large='x'.repeat(3*1024*1024+100);
  const oversized=await handleMcpHttp(httpRequest(request(4,'tools/call',{name:'inspect_text',arguments:{text:large}}),{authorization:'Bearer secret'}),{ZAZA_MCP_TOKEN:'secret'});
  assert.equal(oversized.status,413);
  const hidden=await handleMcpHttp(httpRequest(msg,{...headers,'mcp-protocol-version':'2025-11-25'}),{ZAZA_MCP_TOKEN:'secret'});
  assert.equal(hidden.status,400);
});

test('local file tools require explicit directories and do not overwrite existing files',async()=>{
  assert.equal(makeLocalFileDefinitions({}).length,0);
  const root=await mkdtemp(path.join(tmpdir(),'zaza-mcp-test-'));
  try {
    const image=path.join(root,'picture.png');
    await writeFile(image,interesting);
    const tools=makeLocalFileDefinitions({ZAZA_MCP_ALLOWED_DIRS:root});
    const inspected=await tools[0].run({path:image});
    const selected=inspected.findings.find(x=>x.label==='Software');
    const out=await tools[1].run({path:image,finding_ids:[selected.id]});
    const saved=await readFile(out.cleaned_path);
    assert.deepEqual(saved,seed);
    assert.equal((await stat(image)).size,interesting.length);
    await assert.rejects(()=>tools[1].run({path:image,finding_ids:[selected.id]}),{code:'EEXIST'});
    await assert.rejects(()=>tools[0].run({path:fileURLToPath(new URL('../public/inspector/sample-field.png',import.meta.url))}),/outside the configured/i);
  } finally {await rm(root,{recursive:true,force:true});}
});

test('a real stdio subprocess handles initialize, tools/list and tools/call with no non-JSON stdout',async()=>{
  const child=spawn(process.execPath,['mcp/stdio.mjs'],{cwd:new URL('..',import.meta.url),stdio:['pipe','pipe','pipe'],env:{...process.env,ZAZA_MCP_ALLOWED_DIRS:''}});
  let stdout='',stderr='';
  child.stdout.on('data',data=>stdout+=data);
  child.stderr.on('data',data=>stderr+=data);
  const msgs=[request(1,'initialize',{protocolVersion:'2025-11-25'}),request(2,'tools/list'),request(3,'tools/call',{name:'inspect_text',arguments:{text:'Hi\u200b there'}})];
  child.stdin.end(msgs.map(x=>JSON.stringify(x)).join('\n')+'\n');
  const code=await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{child.kill();reject(new Error('stdio server did not exit'));},5000);
    child.on('close',code=>{clearTimeout(timeout);resolve(code);});
  });
  assert.equal(code,0,stderr);
  const results=stdout.trim().split('\n').map(x=>JSON.parse(x));
  assert.equal(results.length,3);
  assert.ok(results[1].result.tools.some(tool => tool.name === 'inspect_text'));
  assert.equal(results[2].result.structuredContent.total_findings,1);
});

test('image report separates a generic provenance container from signature checks',async()=>{
  const plain=await inspectImageBytes(seed);
  assert.equal(plain.provenance.marker,'no_supported_marker_found');
  const generic=await inspectImageBytes(addMetadata('caBX',Buffer.from('unidentified container')));
  assert.deepEqual(generic.provenance,{marker:'container_only',signature:'not_checked',signer:'not_checked',asset_binding:'not_checked',watermarks:'not_checked'});
});

test('HTTP parsing errors do not echo submitted data',async()=>{
  const req=new Request('https://zaza.example/mcp',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer secret'},body:'not-json-private-text'});
  const response=await handleMcpHttp(req,{ZAZA_MCP_TOKEN:'secret'});
  assert.equal(response.status,400);
  assert.doesNotMatch(await response.text(),/private-text/);
});

test('summary suppresses snippets and full pages allow precise cleanup past the default display cap', async () => {
  const text = 'private example\u200b' + '\u00a0'.repeat(2001) + '\r\n😀\u200b';
  const call = async options => (await dispatchRpc(request(9, 'tools/call', {
    name: 'inspect_text', arguments: {text, ...options}
  }))).result;
  const summary = await call({detail: 'summary'});
  assert.doesNotMatch(JSON.stringify(summary), /private example/);
  assert.deepEqual(summary.structuredContent.findings, []);
  assert.deepEqual(summary.structuredContent.by_code_point.map(group => group.count), [2, 2001]);
  const first = (await call({})).structuredContent;
  assert.equal(first.next_offset, 150);
  const page = (await call({offset: 2001, limit: 1})).structuredContent;
  assert.equal(page.next_offset, 2002);
  const last = (await call({offset: page.next_offset})).structuredContent;
  assert.equal(last.next_offset, null);
  assert.equal(last.findings[0].line, 2);
  assert.equal(last.findings[0].column, 2);
  const cleaned = cleanTextOperation({text, finding_ids: [last.findings[0].id]});
  assert.equal(cleaned.cleaned_text, text.slice(0, -1));
  for (const invalid of [{detail: 'other'}, {limit: 0}, {offset: -1}, {limit: 151}, {offset: 0.5}]) {
    assert.equal((await call(invalid)).isError, true);
  }
});
