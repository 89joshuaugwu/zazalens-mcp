import manifest from '../package.json' with { type: 'json' };
import { definitions, listedTools, INSTRUCTIONS } from './registry.mjs';

export const MODERN_VERSION='2026-07-28';
export const LEGACY_VERSIONS=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
export const SERVER_INFO={name:'zaza-lens',version:manifest.version};
const modernMeta={'io.modelcontextprotocol/serverInfo':SERVER_INFO};
const jsonError=(id,code,message,data)=>({jsonrpc:'2.0',id,error:{code,message,...(data?{data}:{})}});
const jsonOk=(id,result)=>({jsonrpc:'2.0',id,result});
const modern=(params)=>params?._meta?.['io.modelcontextprotocol/protocolVersion']===MODERN_VERSION;
const hasModernTag=(params)=>!!params?._meta?.['io.modelcontextprotocol/protocolVersion'];
function meta(result,modernEra) { return modernEra ? {resultType:'complete',...result,_meta:{...(result._meta||{}),...modernMeta}} : result; }
function validateArgs(schema,args) {
  if (!args || typeof args!=='object' || Array.isArray(args)) throw new Error('Tool arguments must be a JSON object.');
  for (const key of schema.required ?? []) if (!Object.hasOwn(args,key)) throw new Error('Missing required argument: '+key);
  for (const key of Object.keys(args)) if (!Object.hasOwn(schema.properties,key)) throw new Error('Unexpected argument: '+key);
  for (const [key,val] of Object.entries(args)) {
    const def=schema.properties[key];
    if (def.type==='string' && typeof val!=='string') throw new Error(key+' must be a string.');
    if (def.type==='boolean' && typeof val!=='boolean') throw new Error(key+' must be boolean.');
    if (def.type==='array' && !Array.isArray(val)) throw new Error(key+' must be an array.');
  }
}
function bodyResult(value) {
  // Image exports may be substantial: do not duplicate base64 in structuredContent.
  const isLarge=typeof value.cleaned_image_base64==='string' || typeof value.cleaned_file_base64==='string';
  return {
    content:[{type:'text',text:JSON.stringify(value)}],
    ...(isLarge?{}:{structuredContent:value})
  };
}
export async function dispatchRpc(message, options={}) {
  if (!message || typeof message!=='object' || Array.isArray(message) || message.jsonrpc!=='2.0' || typeof message.method!=='string') {
    return jsonError(message?.id??null,-32600,'Invalid JSON-RPC request');
  }
  const isNotification=message.id===undefined;
  if (isNotification) return null;
  if (!(typeof message.id==='string'||typeof message.id==='number')) return jsonError(null,-32600,'Invalid request ID');
  const {id,method}=message;
  const params=message.params===undefined?{}:message.params;
  if (params===null || typeof params!=='object' || Array.isArray(params)) return jsonError(id,-32602,'Request params must be an object');
  const modernEra=modern(params);
  if (hasModernTag(params) && !modernEra) return jsonError(id,-32022,'Unsupported protocol version',{
    supported:[MODERN_VERSION,...LEGACY_VERSIONS],requested:params._meta['io.modelcontextprotocol/protocolVersion']
  });
  if (modernEra && (typeof params._meta['io.modelcontextprotocol/clientCapabilities']!=='object' ||
      !params._meta['io.modelcontextprotocol/clientCapabilities'])) {
    return jsonError(id,-32602,'Missing modern clientCapabilities metadata');
  }
  if (method==='initialize') {
    if (modernEra) return jsonError(id,-32601,'Modern protocol does not use initialize');
    const asked=params.protocolVersion;
    return jsonOk(id,{
      protocolVersion:LEGACY_VERSIONS.includes(asked)?asked:LEGACY_VERSIONS[0],
      capabilities:{tools:{listChanged:false}},serverInfo:SERVER_INFO,instructions:INSTRUCTIONS
    });
  }
  if (method==='server/discover') return jsonOk(id,meta({
    supportedVersions:[MODERN_VERSION],capabilities:{tools:{listChanged:false}},
    instructions:INSTRUCTIONS,ttlMs:60000,cacheScope:'public'
  },true));
  // A modern client must supply a per-request version. Legacy sessions are
  // managed by the host. HTTP also validates protocol and mirrored headers.
  if (method==='ping') return jsonOk(id,meta({},modernEra));
  if (method==='tools/list') {
    const tools=listedTools(options.tools??definitions);
    return jsonOk(id,meta({tools,...(modernEra?{ttlMs:60000,cacheScope:'public'}:{})},modernEra));
  }
  if (method==='tools/call') {
    const name=params?.name;
    const tool=(options.tools??definitions).find(item=>item.name===name);
    if (!tool) return jsonError(id,-32602,'Unknown tool: '+String(name));
    try {
      const args=params?.arguments??{};
      validateArgs(tool.inputSchema,args);
      const value=await tool.run(args);
      return jsonOk(id,meta(bodyResult(value),modernEra));
    } catch(error) {
      // Tool input errors use isError rather than a protocol transport failure.
      const message=error instanceof Error ? error.message:'Tool could not process the content.';
      return jsonOk(id,meta({content:[{type:'text',text:message}],isError:true},modernEra));
    }
  }
  return jsonError(id,-32601,'Method not found');
}
