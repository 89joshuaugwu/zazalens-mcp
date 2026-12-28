import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { fileURLToPath } from 'node:url';
import manifest from '../package.json' with { type: 'json' };
import { inspectText, cleanText } from '../public/inspector/text-engine.js';
// Document inspection never renders HTML, follows document links or runs macros.
const maxInput = 25 * 1024 * 1024;
const maxText = 500000;
const maxSections = 30000;
const maxXml = 6 * 1024 * 1024;
const maxProperties = 200;
const mainNamespaces = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main'
]);
const commonNotes = [
  'Document metadata is an editable claim. A tool name or formatting character cannot establish authorship.',
  'Content Credentials, invisible watermarks and statistical text classification were not checked.'
];
const toolPattern = /\b(ChatGPT|GPT-[345](?:\.\d)?|Claude|Gemini|Copilot|OpenAI|Anthropic|Midjourney|ComfyUI|Stable Diffusion|Adobe Firefly)\b/i;

function result(format) {
  return { format, text: '', sections: [], findings: [], notes: [...commonNotes] };
}
function ensureTextSize(length) {
  if (length > maxText) throw new Error('Extracted text exceeds 500,000 characters. Inspect a shorter document.');
}
function section(output, label, text, separator) {
  if (output.sections.length >= maxSections) throw new Error('This document exceeds the limit of 30,000 text sections.');
  const start = output.text.length + separator.length;
  const end = start + text.length;
  ensureTextSize(end);
  output.text += separator + text;
  output.sections.push({label,text,start,end});
}
function addProperty(output, label, raw, source) {
  if (output.findings.length >= maxProperties) return;
  if (typeof raw !== 'string' || !raw.trim()) return;
  const excerpt = raw.slice(0, 2048);
  const match = excerpt.match(toolPattern);
  const note = match ? '\nTool name mentioned: '+match[0]+'. This is a metadata clue.' : '';
  output.findings.push({
    id: 'doc-meta-'+output.findings.length, label, kind: match ? 'ai-clue' : 'metadata', removable: false,
    value: excerpt+(raw.length>excerpt.length ? ' … [excerpt]' : '')+'\n'+source+note
  });
}
function plainText(bytes) {
  let encoding='utf-8';
  if (bytes[0]===0xff && bytes[1]===0xfe) encoding='utf-16le';
  if (bytes[0]===0xfe && bytes[1]===0xff) encoding='utf-16be';
  if (bytes.length>maxText*4+4) throw new Error('This text file exceeds the local inspection limit.');
  let text;
  try { text=new TextDecoder(encoding,{fatal:true, ignoreBOM:true}).decode(bytes); }
  catch { throw new Error('Unsupported text encoding. Save the text as UTF-8 or UTF-16 with a byte-order mark.'); }
  if (encoding==='utf-8' && text.includes('\0')) throw new Error('Binary or unmarked UTF-16 data was found. Save a UTF-8 text copy.');
  ensureTextSize(text.length);
  const output=result('TXT');
  let index=0, line=1;
  for (const match of text.matchAll(/\r\n|\r|\n/g)) {
    const end=match.index+match[0].length;
    section(output,'Line '+line++,text.slice(index,end),'');
    index=end;
  }
  if(index<text.length || index===0) section(output,'Line '+line,text.slice(index),'');
  output.notes.push('Encoding: '+encoding.toUpperCase()+'. Text offsets refer to the decoded file. Cleaned text downloads use UTF-8.');
  return output;
}

function checkZipDirectory(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const min=Math.max(0,bytes.length-65557);
  for(let p=bytes.length-22;p>=min;p--) {
    if(view.getUint32(p,true)!==0x06054b50 || p+22+view.getUint16(p+20,true)!==bytes.length) continue;
    const count=view.getUint16(p+10,true), offset=view.getUint32(p+16,true), size=view.getUint32(p+12,true);
    if(count>4096 || size>2*1024*1024 || offset+size!==p) break;
    let next=offset;
    for(let i=0;i<count;i++) {
      if(next+46>p || view.getUint32(next,true)!==0x02014b50) throw new Error('Damaged DOCX directory.');
      const len=view.getUint16(next+28,true), extra=view.getUint16(next+30,true), comment=view.getUint16(next+32,true);
      next+=46+len+extra+comment;
    }
    if(next===p) return;
    break;
  }
  throw new Error('Unsupported or damaged DOCX package directory.');
}
async function xmlPart(zip, path, limit) {
  const entry=zip.file(path);
  if (!entry) return null;
  // Use a streaming reader rather than expanding the complete archive.
  const bytes=await new Promise((resolve,reject)=>{
    let size=0, failed=false;
    const chunks=[];
    const stream=entry.internalStream('uint8array');
    stream.on('data',chunk=>{
      if(failed) return;
      size+=chunk.length;
      if(size>limit) {
        failed=true;
        stream.pause();
        reject(new Error('Document XML exceeds the local inspection limit. Inspect a smaller document.'));
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error',reject);
    stream.on('end',()=>{
      if(failed) return;
      const output=new Uint8Array(size);
      let offset=0;
      for(const chunk of chunks) {output.set(chunk,offset);offset+=chunk.length;}
      resolve(output);
    });
    stream.resume();
  });
  const utf16le=bytes[0]===0xff && bytes[1]===0xfe || bytes[0]===60 && bytes[1]===0;
  const utf16be=bytes[0]===0xfe && bytes[1]===0xff || bytes[0]===0 && bytes[1]===60;
  const content=new TextDecoder(utf16le?'utf-16le':utf16be?'utf-16be':'utf-8',{fatal:true}).decode(bytes);
  if(/<!\s*(DOCTYPE|ENTITY)\b/i.test(content)) throw new Error('XML documents with custom entities are unsupported.');
  const xml=new DOMParser({onError(level, message) { throw new Error(message); }}).parseFromString(content,'application/xml');
  if(xml.getElementsByTagName('parsererror').length) throw new Error('The DOCX contains invalid XML.');
  return xml;
}
async function openWord(bytes) {
  checkZipDirectory(bytes);
  const jszip=await import('./vendor/jszip/jszip.min.cjs');
  const zip=await (globalThis.JSZip||jszip.default).loadAsync(bytes);
  const main=await xmlPart(zip,'word/document.xml',maxXml);
  if (!main || main.documentElement.localName!=='document' || !mainNamespaces.has(main.documentElement.namespaceURI)) {
    throw new Error('This ZIP does not contain a supported Word document.');
  }
  return {zip,main};
}

function readWordBody(main, onPart) {
  const output=result('DOCX');
  const ns=main.documentElement.namespaceURI;
  const body=main.getElementsByTagNameNS(ns,'body')[0];
  if(!body) throw new Error('The Word document body is missing.');
  const elements=body.getElementsByTagName('*');
  let paragraph=null;
  function flush() {
    if(paragraph===null) return;
    section(output,'Paragraph '+(output.sections.length+1),paragraph.join(''),output.sections.length?'\n':'');
    paragraph=null;
  }
  let node, position=0;
  const special={tab:'\t',br:'\n',cr:'\n',softHyphen:'\u00ad',noBreakHyphen:'\u2011'};
  for(node of Array.from(elements)) {
    if(node.namespaceURI!==ns) continue;
    if(node.localName==='p') {
      flush();
      paragraph=[];
      position=output.text.length+(output.sections.length ? 1 : 0);
      continue;
    }
    if(!paragraph) continue;
    const text=node.localName==='t' ? node.textContent : special[node.localName];
    if(typeof text!=='string') continue;
    onPart?.(node,position,text);
    paragraph.push(text);
    position+=text.length;
  }
  flush();
  return output;
}

async function wordFixEligibility(zip) {
  if(Object.keys(zip.files).some(name=>/(?:^|\/)(?:_xmlsignatures|vbaproject\.bin)(?:\/|$)/i.test(name))) return false;
  const types=await xmlPart(zip,'[Content_Types].xml',256*1024);
  const relationships=await xmlPart(zip,'_rels/.rels',256*1024);
  if(!types || !relationships) return false;
  const contentTypes=Array.from(types.documentElement.children);
  if(!contentTypes.some(node=>node.getAttribute('PartName')==='/word/document.xml' && node.getAttribute('ContentType')==='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml')) return false;
  if(contentTypes.some(node=>/digital-signature|macroenabled|vbaproject/i.test(node.getAttribute('ContentType')||''))) return false;
  return !Array.from(relationships.documentElement.children).some(node=>/digital-signature/i.test(node.getAttribute('Type')||''));
}

const corePart='docProps/core.xml';
const coreTypes=new Map([
  ['http://purl.org/dc/elements/1.1/',new Set(['creator','title','subject','description','identifier','language'])],
  ['http://purl.org/dc/terms/',new Set(['created','modified'])],
  ['http://schemas.openxmlformats.org/package/2006/metadata/core-properties',new Set(['lastModifiedBy','revision','keywords','category','version','lastPrinted','contentStatus'])]
]);
function coreId(node,index) {
  if(node.children.length || !coreTypes.get(node.namespaceURI)?.has(node.localName)) return null;
  return 'word-core-'+index+'-'+node.localName;
}

async function wordDocument(bytes) {
  const {zip,main}=await openWord(bytes);
  const output=readWordBody(main);
  // Optional package declarations can restrict export without blocking body inspection.
  try { output.canCleanDocx=await wordFixEligibility(zip); }
  catch { output.canCleanDocx=false; }
  for(const path of ['docProps/core.xml','docProps/app.xml','docProps/custom.xml']) {
    const xml=await xmlPart(zip,path,256*1024);
    if(!xml) continue;
    for(const [index,item] of Array.from(xml.documentElement.children).entries()) {
      const count=output.findings.length;
      addProperty(output,item.getAttribute('name')||item.localName,item.textContent,path);
      const id=path===corePart && output.canCleanDocx && coreId(item,index);
      if(id && output.findings.length>count) Object.assign(output.findings[count],{id,removable:true});
      if(output.findings.length===maxProperties) break;
    }
  }
  output.notes.push('Text comes from the main Word document body. Paragraph numbers describe extracted order. Headers, footers, footnotes, comments, tracked deletions and embedded objects were excluded.');
  documentNotes(output);
  output.notes.push(output.canCleanDocx ? 'Selected core properties and supported formatting characters can be removed from a separate DOCX copy.' : 'Word export is unavailable for this package. Use extracted plain text for cleanup.');
  return output;
}
function documentNotes(output) {
  output.notes.push('Metadata values show up to 2,048 characters each. Extracted text downloads use plain text.');
  if(output.findings.length===maxProperties) output.notes.push('Metadata review stopped at the first 200 populated fields.');
}
async function pdfDocument(bytes) {
  let pdfjs;
  try { pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs'); }
  catch { throw new Error('PDF text inspection requires the pinned pdfjs-dist package and its native optional dependencies on Node 22.13+ or 24+. From a source checkout run npm install --include=optional.'); }
  // Exact version pin prevents accidental use of the affected PDF.js release.
  if (pdfjs.version !== manifest.optionalDependencies['pdfjs-dist']) {
    throw new Error('Unexpected PDF.js version. Reinstall the official Zaza Lens package with optional dependencies.');
  }
  const vendor=new URL('./',import.meta.resolve('pdfjs-dist/package.json'));
  // PDF.js requires a forward slash at the end of asset paths, including on Windows.
  const assetDirectory = subdir => fileURLToPath(new URL(subdir, vendor)).replaceAll('\\', '/');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('legacy/build/pdf.worker.mjs',vendor).href;
  const task=pdfjs.getDocument({
    // Extraction only: do not construct the PDF viewer or a scripting manager.
    // PDF.js 6 removed the old isEvalSupported option. Explicitly disable XFA.
    verbosity:0, data:new Uint8Array(bytes), enableXfa:false, useSystemFonts:false, useWasm:false,
    cMapUrl:assetDirectory('cmaps/'), cMapPacked:true,
    standardFontDataUrl:assetDirectory('standard_fonts/'), stopAtErrors:true
  });
  const output=result('PDF');
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;task.destroy().catch(()=>{});},45000);
  try {
    const pdf=await task.promise;
    if(pdf.numPages>200) throw new Error('This PDF exceeds the local limit of 200 pages.');
    const blank=[];
    for(let n=1;n<=pdf.numPages;n++) {
      const page=await pdf.getPage(n);
      const reader=page.streamTextContent({disableNormalization:true}).getReader();
      const chunks=[];
      let size=0;
      try {
        while(true) {
          const {done,value}=await reader.read();
          if(done) break;
          for(const item of value.items) {
            if(typeof item.str!=='string') continue;
            const str=item.str+(item.hasEOL?'\n':'');
            size+=str.length;
            ensureTextSize(output.text.length+size);
            chunks.push(str);
          }
        }
      } finally {reader.releaseLock();}
      const text=chunks.join('');
      if(!text.trim()) blank.push(n);
      section(output,'Page '+n,text,n>1?'\n':'');
      page.cleanup();
    }
    const {info,metadata}=await pdf.getMetadata();
    for(const key of ['Title','Author','Subject','Keywords','Creator','Producer','CreationDate','ModDate']) {
      addProperty(output,key,info?.[key],'PDF document information dictionary · /'+key);
    }
    if(metadata) {
      for(const [key,value] of metadata) {
        addProperty(output,key,Array.isArray(value)?value.join(', '):value,'PDF XMP metadata · '+key);
      }
    }
    try {
      const {listPdfProperties}=await import('./pdf-repair.js');
      const fields=await listPdfProperties(bytes);
      for(const field of fields) {
        let item=output.findings.find(f=>f.label===field.label && f.value.includes(field.source));
        if(!item) {
          const previous=output.findings.length;
          addProperty(output,field.label,field.value,field.source);
          if(output.findings.length>previous) item=output.findings.at(-1);
        }
        if(item) {item.id=field.id;item.removable=true;}
      }
      output.canCleanPdf=output.findings.some(f=>f.removable);
      output.notes.push('Selectable properties can be removed from a separate PDF. The PDF fix covers the selected Info and catalog XMP fields. Other embedded data and visible page text remain outside this metadata cleanup. PDF metadata cleanup does not remove scripts or establish that a file is safe to open.');
    } catch(error) {
      output.canCleanPdf=false;
      output.notes.push('PDF properties are read-only for this file. '+(error?.message||'The PDF could not be safely rewritten.'));
    }
    if(blank.length) output.notes.push('No extractable text on '+(blank.length===1?'page ':'pages ')+blank.join(', ')+'. Image-only pages require OCR, which was not performed.');
    output.notes.push('Text follows the PDF text layer in extracted order. Page locations refer to physical pages. Fonts, columns and reading order can affect extraction. Attachments, annotations and rasterized content were excluded.');
    documentNotes(output);
    return output;
  } catch(error) {
    if(timedOut) throw new Error('PDF inspection exceeded 45 seconds. Inspect a shorter document.');
    if(error.name==='PasswordException') throw new Error('This PDF is password-protected. Inspect an unlocked copy.');
    throw error;
  } finally {clearTimeout(timer);await task.destroy().catch(()=>{});}
}
export async function inspectDocument(bytes,filename='') {
  if(!(bytes instanceof Uint8Array)) throw new TypeError('Choose a PDF, DOCX or TXT file.');
  if(bytes.byteLength>maxInput) throw new Error('Documents must be 25 MiB or smaller.');
  const ext=filename.toLowerCase().split('.').pop();
  const header=new TextDecoder('latin1').decode(bytes.subarray(0,1024));
  if(header.includes('%PDF-') && (ext==='pdf'||header.startsWith('%PDF-'))) return pdfDocument(bytes);
  if(bytes[0]===0x50 && bytes[1]===0x4b) return wordDocument(bytes);
  if(ext==='txt') return plainText(bytes);
  throw new Error('Unsupported or damaged document. Choose a PDF, DOCX or TXT file.');
}

/** Edit selected core properties and verified occurrences in Word body runs. */
export async function cleanDocx(bytes, ids) {
  if (!(bytes instanceof Uint8Array) || bytes.length>maxInput) throw new Error('Choose a DOCX file up to 25 MiB.');
  if (!Array.isArray(ids) || !ids.length) throw new Error('Select at least one editable finding.');
  const {zip,main}=await openWord(bytes);
  if (!await wordFixEligibility(zip)) throw new Error('This Word package cannot be exported safely. Download the cleaned text instead.');
  const source=readWordBody(main);
  const selection=new Set(ids);
  if(ids.some(id=>typeof id!=='string')) throw new Error('Invalid finding ID.');
  if(ids.some(id=>id.startsWith('word-core-'))) {
    const core=await xmlPart(zip,corePart,256*1024);
    if(!core) throw new Error('Word core properties are missing.');
    for(const [index,node] of Array.from(core.documentElement.children).entries()) {
      if(selection.delete(coreId(node,index))) node.parentNode.removeChild(node);
    }
    zip.file(corePart,new XMLSerializer().serializeToString(core),{date:zip.file(corePart).date,createFolders:false});
  }
  const edits=inspectText(source.text,{limit:selection.size,selected:selection,compact:true}).findings;
  if(edits.length!==selection.size) throw new Error('The selected occurrences no longer match this document.');
  let index=0;
  // Defer edits until traversal ends so removing an element cannot move the walker.
  const mutations=[];
  readWordBody(main,(node,start,text)=>{
    let cursor=0, replaced='';
    while(index<edits.length && edits[index].offset<start+text.length) {
      const edit=edits[index++], local=edit.offset-start;
      if(local<cursor || local+edit.length>text.length) throw new Error('A selection crosses Word text runs. Use the cleaned text export.');
      replaced+=text.slice(cursor,local);
      cursor=local+edit.length;
    }
    if(!cursor) return;
    if(node.localName==='softHyphen') mutations.push(()=>node.parentNode.removeChild(node));
    else if(node.localName==='t' && node.children.length===0) {
      const value=replaced+text.slice(cursor);
      mutations.push(()=>{
        node.textContent=value;
        if(/^\s|\s$/.test(value)) node.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
      });
    } else throw new Error('This selection has no editable Word text run. Use the cleaned text export.');
  });
  if(index!==edits.length) throw new Error('Could not map every selection to Word text.');
  for(const apply of mutations) apply();
  if(readWordBody(main).text!==cleanText(source.text,[...selection])) throw new Error('Word export did not match the requested changes.');
  const mainEntry=zip.file('word/document.xml');
  if(edits.length) zip.file('word/document.xml',new XMLSerializer().serializeToString(main),{date:mainEntry.date,createFolders:false,compression:'DEFLATE'});
  return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
}

export async function cleanPdf(bytes, ids) {
  const engine=await import('./pdf-repair.js');
  return engine.cleanPdf(bytes, ids);
}
