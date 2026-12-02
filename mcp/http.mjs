// A self-contained, stateless Streamable HTTP MCP handler for the Next.js App Router.
// Deliberately disabled until a deployer sets a bearer token or explicitly opts into public use.
import { timingSafeEqual } from 'node:crypto';
import { dispatchRpc, MODERN_VERSION } from './jsonrpc.mjs';

const MAX_HTTP_BODY=3*1024*1024;
class PayloadTooLarge extends Error {}
const bodyError=(code,message,status=400)=>new Response(JSON.stringify({jsonrpc:'2.0',id:null,error:{code,message}}),{
  status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
});
function output(response,status=200) {
  return new Response(JSON.stringify(response),{status,headers:{
    'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'
  }});
}
async function readLimited(request) {
  const length=Number(request.headers.get('content-length')||0);
  if(length>MAX_HTTP_BODY) throw new PayloadTooLarge('Payload exceeds 3 MiB.');
  const reader=request.body?.getReader();
  if(!reader) throw new Error('A JSON request body is required.');
  const parts=[]; let size=0;
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>MAX_HTTP_BODY) {
        void reader.cancel().catch(()=>{});
        throw new PayloadTooLarge('Payload exceeds 3 MiB.');
      }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const out=new Uint8Array(size);
  let offset=0;
  for(const part of parts){out.set(part,offset);offset+=part.length;}
  return new TextDecoder('utf-8',{fatal:true}).decode(out);
}
function acceptedOrigin(request) {
  const origin=request.headers.get('origin');
  if(!origin)return true; // MCP non-browser clients typically omit Origin.
  try {
    const url=new URL(request.url);
    const sender=new URL(origin);
    return sender.origin===url.origin && sender.protocol==='https:' ||
      sender.origin===url.origin && sender.hostname==='localhost' ||
      sender.origin===url.origin && sender.hostname==='127.0.0.1';
  } catch { return false; }
}
export async function handleMcpHttp(request,env=process.env) {
  if(request.method!=='POST')return new Response('MCP uses POST requests.',{status:405,headers:{allow:'POST','cache-control':'no-store'}});
  if(!acceptedOrigin(request)) return bodyError(-32000,'Cross-origin MCP requests are disabled.',403);
  if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return bodyError(-32600,'Content-Type must be application/json.',415);
  const token=env.ZAZA_MCP_TOKEN;
  if (token) {
    const incoming=request.headers.get('authorization')||'';
    const expected='Bearer '+token;
    const left=Buffer.from(incoming),right=Buffer.from(expected);
    if(left.length!==right.length || !timingSafeEqual(left,right)){
      return new Response('Unauthorized',{status:401,headers:{'www-authenticate':'Bearer realm="Zaza Lens MCP"','cache-control':'no-store'}});
    }
  } else if(env.ZAZA_MCP_PUBLIC!=='1') {
    return new Response('MCP is disabled until ZAZA_MCP_TOKEN is configured, or ZAZA_MCP_PUBLIC=1 is set explicitly.',{status:503,headers:{'cache-control':'no-store'}});
  }
  let message;
  try {message=JSON.parse(await readLimited(request));}
  catch(error){
    if(error instanceof PayloadTooLarge) return bodyError(-32600,'Payload exceeds 3 MiB.',413);
    // Runtime parse errors may quote the user's request, including private data.
    return bodyError(-32700,'Invalid UTF-8 or JSON request body.');
  }
  if (!message || typeof message!=='object' || Array.isArray(message)) return bodyError(-32600,'Expected one JSON-RPC object.');
  const claimed=message?.params?._meta?.['io.modelcontextprotocol/protocolVersion'];
  if (claimed) {
    const headers=request.headers;
    if(headers.get('mcp-protocol-version')!==claimed || headers.get('mcp-method')!==message.method ||
      (message.method==='tools/call' && headers.get('mcp-name')!==message.params?.name)) {
      return bodyError(-32020,'MCP metadata headers must match the request body.');
    }
  }
  const accept=request.headers.get('accept')||'';
  if(claimed===MODERN_VERSION && (!accept.includes('application/json') || !accept.includes('text/event-stream'))) {
    return bodyError(-32600,'Accept must include application/json and text/event-stream.');
  }
  if(message.id===undefined) return new Response(null,{status:202,headers:{'cache-control':'no-store'}});
  const response=await dispatchRpc(message);
  return output(response);
}
