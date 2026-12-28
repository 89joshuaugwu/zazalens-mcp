import { readFile, writeFile, realpath, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
// Use native canonicalization for allowed roots: fs.promises.realpath() uses
// native semantics too. On Windows, non-native realpathSync() may retain a
// short 8.3 directory alias while realpath() expands it, falsely rejecting
// legitimate files within the explicitly allowed folder.
import path from 'node:path';
import { inspectImageBytes, cleanImageBytes, MAX_LOCAL_IMAGE_BYTES } from './operations.mjs';

function within(file,root) {
  const relative=path.relative(root,file);
  return relative==='' || (!relative.startsWith('..'+path.sep) && relative!=='..' && !path.isAbsolute(relative));
}
function validPath(p) {
  if (typeof p!=='string' || !path.isAbsolute(p) || p.length>4096 || p.includes('\0')) {
    throw new Error('Provide an absolute file path inside a directory explicitly allowed by ZAZA_MCP_ALLOWED_DIRS.');
  }
  return path.resolve(p);
}
export function makeLocalFileDefinitions(env=process.env) {
  const roots=(env.ZAZA_MCP_ALLOWED_DIRS??'').split(path.delimiter).map(s=>s.trim()).filter(Boolean).map(s=>realpathSync.native(validPath(s)));
  if(!roots.length) return [];
  async function checkedExisting(file) {
    const full=await realpath(validPath(file));
    if (!roots.some(root=>within(full,root))) throw new Error('That path is outside the configured allowed directories.');
    const info=await stat(full);
    if(!info.isFile() || info.size>MAX_LOCAL_IMAGE_BYTES) throw new Error('Choose an image file no larger than 8 MiB.');
    return full;
  }
  async function checkedOutput(file) {
    const full=validPath(file);
    const parent=await realpath(path.dirname(full));
    if (!roots.some(root=>within(parent,root))) throw new Error('Output directory is outside the configured allowed directories.');
    return path.join(parent,path.basename(full));
  }
  return [
    {
      name:'inspect_image_file',
      description:'Inspect a local PNG/JPEG/WebP (8 MiB max) inside the server\'s explicitly allowed directories. Read-only. Local file data stays on the computer.',
      inputSchema:{type:'object',additionalProperties:false,properties:{path:{type:'string',description:'Absolute path inside ZAZA_MCP_ALLOWED_DIRS.'}},required:['path']},
      annotations:{title:'Inspect a local image file',readOnlyHint:true,destructiveHint:false,openWorldHint:false},
      async run({path:file}) {
        const location=await checkedExisting(file);
        return {...(await inspectImageBytes(await readFile(location))), file_path:location};
      }
    },
    {
      name:'clean_image_file',
      description:'Export a new copy of a local image with explicitly selected metadata removed, using a new filename. Never overwrites source or existing output. The user must approve finding IDs first.',
      inputSchema:{type:'object',additionalProperties:false,properties:{path:{type:'string'},finding_ids:{type:'array',minItems:1,maxItems:1000,items:{type:'string'}},output_path:{type:'string',description:'Optional absolute destination path in an allowed directory. Defaults to [name].zazalens-cleaned.[ext]. Must not exist.'}},required:['path','finding_ids']},
      annotations:{title:'Save a cleaned local image copy',readOnlyHint:false,destructiveHint:false,openWorldHint:false},
      async run({path:file,finding_ids,output_path}) {
        const location=await checkedExisting(file);
        const parsed=path.parse(location);
        const output=await checkedOutput(output_path??path.join(parsed.dir,parsed.name+'.zazalens-cleaned'+parsed.ext));
        if (output===location) throw new Error('The original image must not be overwritten.');
        const cleaned=await cleanImageBytes(await readFile(location),finding_ids);
        await writeFile(output,cleaned.bytes,{flag:'wx',mode:0o600});
        const {bytes,...summary}=cleaned;
        return {...summary,original_path:location,cleaned_path:output};
      }
    }
  ];
}
