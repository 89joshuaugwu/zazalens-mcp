// Experimental, standalone local verifier. Never registered as an MCP tool.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { pathToFileURL } from 'node:url';
const exec = promisify(execFile);
const MAX_FILE = 8 * 1024 * 1024;

export function summarizeVerification(report) {
  const state = report?.validation_state;
  const label = report?.active_manifest;
  if (!['Valid','Trusted','Invalid'].includes(state) || typeof label !== 'string' ||
      !Object.hasOwn(report?.manifests ?? {},label) || !report?.validation_results?.activeManifest) {
    return {status:'indeterminate',reason:'The verifier returned an unsupported report shape or validation state.'};
  }
  const results=report.validation_results.activeManifest;
  const codes = group => Array.isArray(results[group])
    ? results[group].slice(0,100).map(item=>item?.code).filter(code=>typeof code==='string').map(code=>code.slice(0,160))
    : [];
  return {
    status:'verifier_report',validation_state:state,
    signer_trust:state==='Trusted'?'trusted_by_verifier':'not_established',
    active_manifest:label.slice(0,512),
    active_manifest_codes:{success:codes('success'),informational:codes('informational'),failure:codes('failure')},
    limitations:['Trust reflects the verifier configuration and locally available anchors. No trust list was downloaded.',
      'Remote manifests and live OCSP lookups were disabled. The report does not identify an AI model or validate the depicted scene.']
  };
}

export async function verifyLocalImage(filename,{binary=process.env.ZAZA_C2PATOOL}={}) {
  if(!binary) return {status:'unavailable',reason:'Set ZAZA_C2PATOOL to the absolute path of an installed official c2patool binary.'};
  if(!path.isAbsolute(binary)) throw new Error('ZAZA_C2PATOOL must contain an absolute executable path.');
  if(typeof filename!=='string'||!path.isAbsolute(filename)) throw new Error('Use an absolute path to a local PNG, JPEG or WebP.');
  const extension=path.extname(filename).toLowerCase();
  if(!['.jpeg','.jpg','.png','.webp'].includes(extension)) throw new Error('Choose a PNG, JPEG or WebP file.');
  const handle=await open(filename,constants.O_RDONLY | (constants.O_NONBLOCK??0));
  let bytes;
  try {
    const stats=await handle.stat();
    if(!stats.isFile()||!stats.size||stats.size>MAX_FILE) throw new Error('Choose a regular image file of at most 8 MiB.');
    bytes=Buffer.alloc(stats.size);
    for(let offset=0;offset<bytes.length;) {
      const {bytesRead}=await handle.read(bytes,offset,bytes.length-offset,offset);
      if(!bytesRead) throw new Error('The source file changed during verification.');
      offset+=bytesRead;
    }
  } finally {await handle.close();}
  const dir=await mkdtemp(path.join(tmpdir(),'zaza-verify-'));
  try {
    const input=path.join(dir,'input'+extension), config=path.join(dir,'settings.toml');
    await writeFile(input,bytes,{mode:0o600});
    await writeFile(config,'[verify]\nverify_after_reading = true\nverify_trust = true\nverify_timestamp_trust = true\nremote_manifest_fetch = false\nocsp_fetch = false\n',{mode:0o600});
    const env = {};
    for(const key of ['SystemRoot','WINDIR','TEMP','TMP','TMPDIR']) if(process.env[key]) env[key]=process.env[key];
    let stdout;
    try {
      ({stdout}=await exec(binary,[input,'--settings',config],{cwd:dir,env,timeout:12000,maxBuffer:2*1024*1024,killSignal:'SIGKILL',windowsHide:true}));
    } catch(error) {
      return error.code==='ENOENT' ? {status:'unavailable',reason:'The configured verifier executable was not found.'}
        : {status:'indeterminate',reason:'The verifier failed, timed out, or exceeded its output limit. No successful verification result was obtained.'};
    }
    try {return summarizeVerification(JSON.parse(stdout));}
    catch {return {status:'indeterminate',reason:'The verifier returned unreadable JSON.'};}
  } finally {await rm(dir,{recursive:true,force:true});}
}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    if(process.argv.length!==3) throw new Error('Usage: node mcp/verify-local.mjs /absolute/path/to/image');
    const output=await verifyLocalImage(process.argv[2]);
    console.log(JSON.stringify(output,null,2));
    if(output.status!=='verifier_report'||output.validation_state==='Invalid') process.exitCode=1;
  } catch(error){console.error(error.message);process.exitCode=1;}
}
