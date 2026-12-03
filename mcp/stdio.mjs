#!/usr/bin/env node
// Dependency-free STDIO entrypoint for Claude Desktop, Codex CLI and compatible MCP clients.
// stdout is reserved solely for JSON-RPC. All diagnostics go to stderr.
import { createRequire } from 'node:module';
import { once } from 'node:events';
import readline from 'node:readline';
import { dispatchRpc } from './jsonrpc.mjs';
import { definitions } from './registry.mjs';
import { makeLocalFileDefinitions } from './local-files.mjs';

// Third-party parser warnings (including missing native PDF dependencies) may use
// console.log/info/debug. Keep all of them off the JSON-RPC channel.
for (const level of ['log','info','debug']) console[level]=console.error.bind(console);

// A bare source checkout retains its original no-install tools. npm bundles core document support; PDF.js is optional.
let hasPdf = true;
try { createRequire(import.meta.url).resolve('@xmldom/xmldom'); }
catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; hasPdf = false; }
const documentTools = hasPdf ? (await import('./documents.mjs')).documentTools : [];
let tools;
try { tools=[...definitions,...documentTools,...makeLocalFileDefinitions()]; }
catch(error) { console.error('Zaza Lens MCP could not start:',error.message); process.exit(1); }
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
async function send(response) {
  if (!process.stdout.write(JSON.stringify(response) + '\n')) await once(process.stdout, 'drain');
}
for await (const line of rl) {
  let message;
  try { message = JSON.parse(line); }
  catch {
    await send({jsonrpc:'2.0', id:null, error:{code:-32700, message:'Parse error'}});
    continue;
  }
  try {
    const response = await dispatchRpc(message, {tools});
    if (response) await send(response);
  } catch (error) {
    console.error('Zaza Lens MCP request failed:', error.message);
  }
}
