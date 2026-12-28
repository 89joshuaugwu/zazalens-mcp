import { open, realpath, lstat, writeFile } from 'node:fs/promises';
import { realpathSync, constants } from 'node:fs';
import path from 'node:path';

function within(root,file) {
  const part=path.relative(root,file);
  return !!part && !path.isAbsolute(part) && part!=='..' && !part.startsWith('..'+path.sep);
}
function requirePath(file) {
  if(typeof file!=='string'||!path.isAbsolute(file)||file.length>4096||file.includes('\0')||
     (process.platform==='win32' && file.slice(2).includes(':'))) throw Error('Provide an absolute document path.');
}
async function readDocument(file,roots) {
  requirePath(file);
  const source=await realpath(file);
  if(!roots.some(root=>within(root,source))) throw Error('Document is outside the allowed folder.');
  const info=await lstat(source);
  const max=25*1024*1024;
  if(!info.isFile()||info.nlink!==1||info.size>max) throw Error('Choose a regular, unlinked document up to 25 MiB.');
  const fd=await open(source,constants.O_RDONLY | (constants.O_NOFOLLOW??0));
  try {
    const current=await fd.stat();
    if(current.dev!==info.dev||current.ino!==info.ino||current.size!==info.size||current.nlink!==1) throw Error('Document changed. Inspect again.');
    const bytes=Buffer.alloc(info.size);
    let offset=0;
    while(offset<bytes.length){
      const {bytesRead}=await fd.read(bytes,offset,bytes.length-offset,offset);
      if(!bytesRead) throw Error('Document changed. Inspect again.');
      offset+=bytesRead;
    }
    const after=await fd.stat();
    if(after.size!==info.size||after.mtimeMs!==info.mtimeMs) throw Error('Document changed. Inspect again.');
    return {bytes,source};
  } finally { await fd.close(); }
}

export function documentFiles(tools,env=process.env) {
  const dirs=(env.ZAZA_MCP_DOCUMENT_DIRS??'').split(path.delimiter).filter(Boolean);
  if (!dirs.length||!tools.length) return [];
  const roots=dirs.map(dir=>{requirePath(dir);return realpathSync.native(dir);});
  return [false,true].map(clean=>{
    const action=clean?'clean':'inspect';
    const {file_base64,...options}=tools.find(t=>t.name===action+'_txt').inputSchema.properties;
    return {
      name:action+'_document_file',
      description:clean?'Save a new verified copy in the same allowed directory using approved IDs from the original. Never overwrite.':
        'Inspect an allowed local PDF (when available), DOCX or TXT up to 25 MiB. Returns findings without full text by default. For private counts use summary.',
      annotations:{title:clean?'Save a cleaned document copy':'Inspect a local document',readOnlyHint:!clean,destructiveHint:false,openWorldHint:false},
      inputSchema:{type:'object',additionalProperties:false,properties:{path:{type:'string'},...options},required:clean?['path','finding_ids']:['path']},
      async run({path:file,...args}) {
        const {source,bytes}=await readDocument(file,roots);
        const {dir,name,ext}=path.parse(source);
        const format=ext.slice(1).toLowerCase();
        const tool=tools.find(t=>t.name===action+'_'+format);
        if (!tool) throw Error('Unsupported document or missing PDF support. Check doctor.');
        const result=await tool.run({...(!clean?{include_text:false}:{}),...args,file_base64:bytes.toString('base64')});
        if(!clean) return result;
        const {cleaned_file_base64,...report}=result;
        const output=path.join(dir,name+'.zazalens-cleaned'+ext);
        if(await realpath(dir)!==dir) throw Error('The destination folder changed.');
        await writeFile(output,Buffer.from(cleaned_file_base64,'base64'),{flag:'wx',mode:0o600});
        return {...report,cleaned_path:output};
      }
    };
  });
}
