import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
// Edits are confined to the Info dictionary and the catalog's XMP packet.
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRef, PDFStream, PDFRawStream, PDFString, PDFHexString } from 'pdf-lib';

const key = PDFName.of;
const standard = ['Title','Author','Subject','Keywords','Creator','Producer','CreationDate','ModDate'];
const rdf = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const xmlLimit = 2 * 1024 * 1024;

function graph(doc, roots, checkSignatures) {
  const pending = [...roots], visited = new Set();
  while (pending.length) {
    const item = pending.pop();
    if (!item || visited.has(item)) continue;
    visited.add(item);
    if (visited.size > 500000) throw Error('This PDF is too complex for metadata repair.');
    if (item instanceof PDFRef) pending.push(doc.context.lookup(item));
    else if (item instanceof PDFStream) pending.push(item.dict);
    else if (item instanceof PDFArray) {
      for (let i=0;i<item.size();i++) pending.push(item.get(i));
    } else if (item instanceof PDFDict) {
      if (checkSignatures && (item.get(key('Type')) === key('Sig') || item.get(key('Type')) === key('DocTimeStamp') || item.get(key('FT')) === key('Sig') || item.has(key('ByteRange')) || item.has(key('Perms')))) {
        throw Error('This PDF contains a signature or signature field. Metadata repair is unavailable.');
      }
      for (const [,v] of item.entries()) pending.push(v);
    }
  }
  return visited;
}

async function readPacket(stream) {
  if (!(stream instanceof PDFRawStream)) return null;
  let data = stream.getContents();
  if (data.length > xmlLimit) return null;
  let filter = stream.dict.lookup(key('Filter'));
  if (filter instanceof PDFArray && filter.size() === 1) filter = filter.lookup(0);
  if (filter) {
    if (filter !== key('FlateDecode') || stream.dict.has(key('DecodeParms'))) return null;
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    const chunks = []; let length = 0;
    try {
      for (;;) {
        const {value,done} = await reader.read();
        if (done) break;
        length += value.length;
        if (length > xmlLimit) { await reader.cancel(); return null; }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    data = new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  const encoding = data[0]===0xff && data[1]===0xfe ? 'utf-16le' : data[0]===0xfe && data[1]===0xff ? 'utf-16be' : 'utf-8';
  const source = new TextDecoder(encoding,{fatal:true}).decode(data);
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(source)) return null;
  const xml = new DOMParser().parseFromString(source,'application/xml');
  return xml.getElementsByTagName('parsererror').length ? null : xml;
}

async function model(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > 25*1024*1024) throw Error('Choose a PDF up to 25 MiB.');
  const doc = await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
  if (doc.isEncrypted || doc.context.trailerInfo.Encrypt) throw Error('Encrypted PDFs are read-only.');
  const all = doc.context.enumerateIndirectObjects();
  graph(doc,all.map(([,obj])=>obj),true);
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  const fields = new Map();
  if (info instanceof PDFDict) for (const label of standard) {
    const obj = info.lookup(key(label));
    if (obj instanceof PDFString || obj instanceof PDFHexString) {
      fields.set('pdf-info:'+label,{label,value:obj.decodeText(),source:'PDF document information dictionary · /'+label,remove:()=>info.delete(key(label))});
    }
  }
  const original = doc.catalog.lookup(key('Metadata'));
  let xml;
  try {xml = await readPacket(original);} catch {xml = null;}
  if (xml) {
    const grouped = new Map();
    function collect(node,label,value,remove) {
      const id = 'pdf-xmp:'+encodeURIComponent(node.namespaceURI||'')+':'+encodeURIComponent(node.localName);
      if (!grouped.has(id)) grouped.set(id,{label:label.toLowerCase(),values:[],actions:[]});
      const group=grouped.get(id); group.values.push(value); group.actions.push(remove);
    }
    for (const desc of xml.getElementsByTagNameNS(rdf,'Description')) {
      if (desc.parentNode?.namespaceURI!==rdf || desc.parentNode.localName!=='RDF') continue;
      for(const child of Array.from(desc.children)) collect(child,child.nodeName,child.textContent.trim(),()=>desc.removeChild(child));
      for(const attr of Array.from(desc.attributes)) {
        if (!attr.namespaceURI || [rdf,'http://www.w3.org/2000/xmlns/','http://www.w3.org/XML/1998/namespace'].includes(attr.namespaceURI)) continue;
        collect(attr,attr.name,attr.value,()=>desc.removeAttributeNode(attr));
      }
    }
    for(const [id,g] of grouped) fields.set(id,{label:g.label,value:g.values.join(', '),source:'PDF XMP metadata · '+g.label,remove:()=>g.actions.forEach(fn=>fn())});
  }
  return {doc,fields,xml,original};
}

export async function listPdfProperties(bytes) {
  const {fields}=await model(bytes);
  return Array.from(fields,([id,{label,value,source}])=>({id,label,value,source}));
}

export async function cleanPdf(bytes,ids) {
  if (!Array.isArray(ids)||!ids.length) throw Error('Choose at least one PDF metadata field.');
  const {doc,fields,xml,original}=await model(bytes);
  for(const id of new Set(ids)) {
    if (!fields.has(id)) throw Error('A selection does not match this PDF. Inspect it again.');
    fields.get(id).remove();
  }
  const changedPacket=ids.some(id=>id.startsWith('pdf-xmp:'));
  if(changedPacket) {
    const content=new TextEncoder().encode(new XMLSerializer().serializeToString(xml));
    const stream=doc.context.stream(content,{Type:'Metadata',Subtype:'XML'});
    doc.catalog.set(key('Metadata'),doc.context.register(stream));
  }
  const reachable=graph(doc,Object.values(doc.context.trailerInfo),false);
  if(changedPacket && reachable.has(original)) throw Error('The XMP packet is shared with other PDF content. A separate copy could not be safely produced.');
  // pdf-lib serializes every registered object. Prune unreachable legacy streams
  // and indirect Info values so the output does not carry previous revisions.
  for(const [ref] of doc.context.enumerateIndirectObjects()) if(!reachable.has(ref)) doc.context.delete(ref);
  return doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
}
