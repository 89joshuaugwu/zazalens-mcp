// All offsets refer to the original file. Unselected blocks and encoded pixels
// are copied verbatim. RIFF length and VP8X metadata flags are updated on export.
const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10];
const storeUuid = [0x63,0x32,0x70,0x61,0,0x11,0,0x10,0x80,0,0,0xaa,0,0x38,0x9b,0x71];
// Names are evidence only when a file actually contains them. Never use a
// provider name, or a lack of provider names, as proof of authorship.
// Explicit product names reduce false positives from words like "Google", "AI",
// "Claude", "Meta", or "Microsoft" that occur in ordinary descriptions.
const knownTools = /\b(?:stable[ -]?diffusion(?:[ -]?xl)?|stablediffusion|comfyui|invokeai|automatic1111|a1111|midjourney|dall[· -]?e(?:[ -]?[23])?|gpt[ -]?image(?:[ -]?\d+(?:\.\d+)?)?|chatgpt|openai|adobe[ -]?firefly|gemini|imagen(?:[ -]?[234])?|nano[ -]?banana(?:[ -]?(?:pro|2))?|google[ -]?ai[ -]?studio|vertex[ -]?ai|microsoft[ -]?designer|bing[ -]?image[ -]?creator|copilot[ -]?designer|ideogram|leonardo[ -]?ai|recraft|runway(?:[ -]?(?:gen[ -]?\d+|ml))?|grok[ -]?imagine|xai[ -]?grok|krea[ -]?ai|dreamstudio|novelai|nai[ -]?diffusion|swarmui|fooocus|flux[ .-]?[12](?:\.\d+)?|black[ -]?forest[ -]?labs|nightcafe|pika[ -]?labs|luma[ -]?dream[ -]?machine)\b/i;
const utf8 = new TextDecoder();
function ascii(b, i, n) { return String.fromCharCode(...b.subarray(i, i+n)); }
function matches(b, offset, sequence) { return sequence.every((v,i) => b[offset+i] === v); }
function fail(message) { throw new Error(message); }
function preview(b, unicode = false) {
  const sample = b.subarray(0, 2048);
  return (unicode ? utf8.decode(sample) : ascii(sample,0,sample.length)).replace(/\0+$/, '') + (b.length > sample.length ? ' … [excerpt]' : '');
}
function exifSummary(data) {
  const base = ascii(data,0,6) === 'Exif\0\0' ? 6 : 0;
  if (data.length < base+8) return '';
  const endian = ascii(data,base,2);
  if (!['II','MM'].includes(endian)) return '';
  const le = endian === 'II';
  const view = new DataView(data.buffer, data.byteOffset+base, data.length-base);
  if (view.getUint16(2,le) !== 42) return '';
  const tags = new Map([[0x010e,'Description'],[0x010f,'Make'],[0x0110,'Model'],[0x0131,'Software'],[0x0132,'Date'],[0x013b,'Artist'],[0x8298,'Copyright']]);
  const at = view.getUint32(4,le);
  if (at+2 > view.byteLength) return '';
  const count = Math.min(512, view.getUint16(at,le)), fields = [];
  for (let i=0; i<count; i++) {
    const p = at+2+i*12;
    if (p+12 > view.byteLength) break;
    const key = tags.get(view.getUint16(p,le));
    if (!key || view.getUint16(p+2,le) !== 2) continue;
    const n = view.getUint32(p+4,le), start = n<=4 ? p+8 : view.getUint32(p+8,le);
    if (n && start+n <= view.byteLength) fields.push(key+' = '+preview(data.subarray(base+start,base+start+n)));
  }
  return fields.join('\n');
}
function classifyField(label,value) {
    // Field names can declare a generator even when the product is unfamiliar.
    // Retain the exact editable claim without turning it into verified attribution.
    const role = /^(?:generator|generator[ _-]?name|ai[ _-]?generator|generation[ _-]?tool)$/i.test(label)
      ? 'declared_generator' : /^(?:software|creator[ _-]?tool)$/i.test(label) ? 'declared_software' : null;
    const match = value.match(knownTools);
    let reason = match ? 'Tool name mentioned: '+match[0]+'. A mention alone does not establish how the image was created.' : '';
    if (!reason && /^parameters$/i.test(label) && /\bSteps:\s*\d+/i.test(value) &&
        /\bSampler:\s*[^,\n]+/i.test(value) && /\b(?:CFG scale|Seed):\s*[\d.-]+/i.test(value)) {
      reason = 'The parameters field contains a steps count, a sampler and a seed or CFG scale, matching a diffusion generation recipe.';
    }
    if (!reason && /^(prompt|workflow)$/i.test(label) && /"class_type"\s*:\s*"(KSampler(?:Advanced)?|CheckpointLoaderSimple|CLIPTextEncode)"/.test(value)) {
      reason = 'The field includes a named ComfyUI generation node.';
    }
    if (!reason && /(?:http:\/\/|https:\/\/)cv\.iptc\.org\/newscodes\/digitalsourcetype\/(?:trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)\b/.test(value)) {
      reason = 'The field contains an IPTC digital source type associated with generative AI.';
    }
    if (!reason && role==='declared_generator' && value.trim()) {
      reason = 'The file names a generator in an editable metadata field.';
    }
    const detail = reason ? value+'\n'+reason : value || '(empty field)';
    return {detail,kind:reason ? 'ai-clue' : 'metadata', declaration:role && value.trim()
      ? {type:role, value, status:'self_reported'} : null};
}
function scan(bytes) {
  if (!(bytes instanceof Uint8Array)) fail('Choose an image file to inspect.');
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const findings = [], blocks = [], notes = [];
  let format, iterations = 0;
  function step() { if (++iterations > 200000) fail('This image has too many blocks to inspect locally.'); }
  function add(start,end,tag,label,evidence,kind='metadata',removable=true) {
    if (findings.length >= 1000) fail('This file exceeds the limit of 1,000 metadata records per scan.');
    const id = 'img-'+start;
    findings.push({id,label,value:evidence+'\n'+tag+' · byte '+start+' · '+(end-start)+' bytes',kind,removable});
    blocks.push({start,end,id,tag,removable});
  }
  function metadata(start,end,tag,label,value,removable=true) {
    const {detail,kind,declaration} = classifyField(label,value);
    add(start,end,tag,label,detail,kind,removable);
    if(declaration) findings[findings.length-1].declaration=declaration;
  }
  function credential(start,end,tag,body) {
    // In the first superbox, the description box names the content type.
    const identified = ascii(body,4,4)==='jumb' && ascii(body,12,4)==='jumd' && matches(body,16,storeUuid);
    add(start,end,tag,identified ? 'Content Credentials marker' : 'Provenance container marker',
      identified ? 'C2PA manifest-store UUID 63327061-0011-0010-8000-00aa00389b71. Signature not verified.' :
      'A provenance-capable container is present. Manifest contents and signature were not verified.', 'credential',false);
    findings[findings.length-1].credential = {
      marker:identified ? 'c2pa_manifest_store_uuid' : 'container_only',
      signature:'not_checked', signer:'not_checked', asset_binding:'not_checked'
    };
  }
  function exif(start,end,tag,data) {
    const summary = exifSummary(data);
    metadata(start,end,tag,'EXIF metadata', (summary ? summary+'\n' : '')+'EXIF block retained to preserve orientation and display settings.',false);
  }
  if (matches(bytes,0,pngMagic)) {
    format='PNG';
    let p=8, done=false, hasPixels=false;
    while (p+12<=bytes.length) {
      step();
      const n=view.getUint32(p), tag=ascii(bytes,p+4,4), end=p+12+n;
      if (end>bytes.length || (p===8 && (tag!=='IHDR'||n!==13))) fail('Invalid PNG chunk structure.');
      const data=bytes.subarray(p+8,end-4);
      if (tag==='IDAT') hasPixels=true;
      if (['tEXt','iTXt','zTXt'].includes(tag)) {
        const sep=data.indexOf(0);
        if (sep<1 || sep>79) fail('A PNG text field has an invalid keyword.');
        const key=ascii(data,0,sep);
        let body=sep+1, compressed=tag==='zTXt';
        if (tag==='iTXt') {
          compressed=data[body]===1;
          if (body+2>n || data[body]>1 || data[body+1]!==0) fail('Invalid international PNG text header.');
          body+=2;
          for (let j=0;j<2;j++) {
            const split=data.indexOf(0,body);
            if (split<0) fail('Invalid international PNG text header.');
            body=split+1;
          }
        } else if (compressed) {
          if (data[body]!==0) fail('Invalid PNG text compression method.');
          body++;
        }
        if (compressed) add(p,end,tag,key,'Compressed text field ('+(n-body)+' stored bytes). Value was not decoded.');
        else metadata(p,end,tag,key,preview(data.subarray(body),tag==='iTXt'));
        if (compressed) blocks[blocks.length-1].compressed = {offset:p+8+body,length:n-body,unicode:tag==='iTXt'};
      } else if (tag==='caBX') credential(p,end,tag,data);
      else if (tag==='eXIf') exif(p,end,tag,data);
      if (tag==='IEND') {done=n===0;break;}
      p=end;
    }
    if (!done || !hasPixels) fail('This PNG is incomplete.');
  } else if (matches(bytes,0,[0xff,0xd8])) {
    format='JPEG';
    let p=2, scanned=false;
    while(p+1<bytes.length) {
      step();
      if(bytes[p]!==0xff) fail('Invalid JPEG segment boundary.');
      while(bytes[p+1]===0xff) p++;
      const marker=bytes[p+1], start=p;
      p+=2;
      if(marker===0xd9) break;
      if(marker===0x01 || (marker>=0xd0 && marker<=0xd7)) continue;
      if(p+2>bytes.length) fail('Incomplete JPEG segment.');
      const n=view.getUint16(p), end=p+n;
      if(n<2 || end>bytes.length) fail('Incomplete JPEG segment.');
      const data=bytes.subarray(p+2,end);
      if(marker===0xda) {scanned=true;break;}
      if(marker===0xfe) metadata(start,end,'JPEG COM','Image comment',preview(data));
      if(marker===0xe1 && ascii(data,0,6)==='Exif\0\0') exif(start,end,'JPEG APP1',data);
      const prefix='http://ns.adobe.com/xap/1.0/\0';
      if(marker===0xe1 && ascii(data,0,prefix.length)===prefix) metadata(start,end,'JPEG APP1 XMP','XMP metadata packet',preview(data.subarray(prefix.length),true));
      if(marker===0xeb && ascii(data,0,2)==='JP' && ascii(data,12,4)==='jumb' && ascii(data,20,4)==='jumd' && matches(data,24,storeUuid)) credential(start,end,'JPEG APP11',data.subarray(8));
      p=end;
    }
    if (!scanned) fail('This JPEG has no readable image scan.');
    notes.push('JPEG inspection covers supported metadata segments before the first image scan.');
  } else if(ascii(bytes,0,4)==='RIFF' && ascii(bytes,8,4)==='WEBP') {
    format='WebP';
    if (view.getUint32(4,true)!==bytes.length-8) fail('Invalid WebP container length.');
    let p=12, hasPixels=false;
    while(p<bytes.length) {
      step();
      if(p+8>bytes.length) fail('Incomplete WebP chunk header.');
      const tag=ascii(bytes,p,4), n=view.getUint32(p+4,true), end=p+8+n+(n%2);
      if(end>bytes.length) fail('Incomplete WebP chunk.');
      const data=bytes.subarray(p+8,p+8+n);
      if(['VP8 ','VP8L','ANMF'].includes(tag)) hasPixels=true;
      if(tag==='XMP ') metadata(p,end,tag,'XMP metadata packet',preview(data,true));
      if(tag==='EXIF') exif(p,end,tag,data);
      if(tag==='C2PA') credential(p,end,tag,data);
      p=end;
    }
    if(!hasPixels) fail('This WebP has no image data.');
  } else fail('Unsupported file format. Choose a PNG, JPEG or WebP image.');
  if (findings.some(f=>f.value.includes('… [excerpt]'))) notes.push('Long metadata values show the first 2,048 bytes of each field. Later content was not checked.');
  if (findings.some(f=>f.kind==='credential')) notes.push('Editing any metadata can invalidate a credential signature.');
  notes.push('Invisible watermarks were not checked. Credential signatures were not verified.');
  return {format,findings,notes,blocks};
}
export function inspectImage(bytes) {
  const {format,findings,notes}=scan(bytes);
  return {format,findings,notes};
}
export function cleanImage(bytes,ids=[]) {
  const {format,blocks}=scan(bytes);
  const selected=new Set(ids);
  const remove=blocks.filter(b=>b.removable && selected.has(b.id));
  const result=new Uint8Array(bytes.length-remove.reduce((n,b)=>n+b.end-b.start,0));
  let source=0, dest=0;
  for(const b of remove) {
    result.set(bytes.subarray(source,b.start),dest);
    dest+=b.start-source;
    source=b.end;
  }
  result.set(bytes.subarray(source),dest);
  if(format==='WebP' && remove.length) {
    const view=new DataView(result.buffer);
    view.setUint32(4,result.length-8,true);
    if (!blocks.some(b=>b.tag==='XMP ' && !selected.has(b.id))) {
      for(let p=12;p+8<=result.length;) {
        const n=view.getUint32(p+4,true);
        if(ascii(result,p,4)==='VP8X' && n>=10) result[p+8]&=~0x04;
        p+=8+n+(n%2);
      }
    }
  }
  return result;
}

// Decode a short evidence excerpt. Small input slices keep inflation bounded
// even when a tiny zlib stream represents many megabytes of repeated text.
async function inflateExcerpt(input,limit) {
  let offset=0;
  const source=new ReadableStream({
    pull(controller) {
      if (offset===input.length) {controller.close();return;}
      const end=Math.min(offset+1024,input.length);
      controller.enqueue(input.subarray(offset,end));
      offset=end;
    }
  });
  const reader=source.pipeThrough(new DecompressionStream('deflate')).getReader();
  const bytes=new Uint8Array(limit);
  let written=0;
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done) return {bytes:bytes.subarray(0,written),partial:false};
      const count=Math.min(limit-written,value.length);
      bytes.set(value.subarray(0,count),written);
      written+=count;
      if(count<value.length) return {bytes,partial:true};
    }
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
export async function inspectImageDetailed(bytes) {
  const {format,findings,notes,blocks}=scan(bytes);
  let records=0, consumed=0, skipped=0, partial=0, invalid=0;
  for (let i=0;i<blocks.length;i++) {
    const block=blocks[i], compressed=block.compressed;
    if(!compressed) continue;
    if(typeof DecompressionStream==='undefined' || records>=64 ||
        compressed.length>1024*1024 || consumed+compressed.length>4*1024*1024) {
      skipped++;
      continue;
    }
    records++;
    consumed+=compressed.length;
    try {
      const inflated=await inflateExcerpt(bytes.subarray(compressed.offset,compressed.offset+compressed.length),2048);
      const value=preview(inflated.bytes,compressed.unicode)+(inflated.partial ? ' … [excerpt]' : '');
      const evidence=classifyField(findings[i].label,value);
      findings[i].kind=evidence.kind;
      if(evidence.declaration) findings[i].declaration=evidence.declaration;
      findings[i].value=evidence.detail+'\n'+block.tag+' · byte '+block.start+' · '+(block.end-block.start)+' bytes';
      if(inflated.partial) partial++;
    } catch {invalid++;}
  }
  if(skipped) notes.push(skipped+' compressed field(s) were left unread because of browser capability or scan limits.');
  if(partial) notes.push('Long compressed fields show the first 2,048 decoded bytes. Later content was not checked.');
  if(invalid) notes.push(invalid+' compressed field(s) could not be decoded.');
  return {format,findings,notes};
}
