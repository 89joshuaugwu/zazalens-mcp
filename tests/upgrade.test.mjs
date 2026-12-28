import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {readExif} from '../public/inspector/exif.js';
import {inspectTextOperation,cleanTextOperation,inspectImageBytes,cleanImageBytes} from '../mcp/operations.mjs';
import {documentFiles} from '../mcp/document-files.mjs';
import {documentTools} from '../mcp/documents.mjs';
import {recognize} from '../mcp/ocr.mjs';
import {prepareSetup} from '../bin/config.mjs';

test('stale text and image selections cannot apply to different inputs',async()=>{
  const id=inspectTextOperation({text:'hello\u200bworld'}).findings[0].id;
  assert.throws(()=>cleanTextOperation({text:'alpha\u200bbeta',finding_ids:[id]}),/Inspect again/);
  const image=await readFile(new URL('../public/inspector/sample-field.png',import.meta.url));
  const [item]=(await inspectImageBytes(image)).findings;
  await assert.rejects(cleanImageBytes(Buffer.concat([image,Buffer.from('different')]),[item.id]),/Inspect again/);
});

test('one approved selection can include multiple pages of text',()=>{
  const text='A\u200b'.repeat(310),ids=[];
  let offset=0;
  do {
    const result=inspectTextOperation({text,offset});
    ids.push(...result.findings.map(f=>f.id));offset=result.next_offset;
  }while(offset!==null);
  assert.equal(cleanTextOperation({text,finding_ids:ids}).cleaned_text,'A'.repeat(310));
});

test('document opt-in is independent, pages beyond 2000 work and files are exclusive',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'zaza-docs-'));
  try{
    assert.deepEqual(documentFiles(documentTools,{ZAZA_MCP_ALLOWED_DIRS:root}),[]);
    const [inspect,clean]=documentFiles(documentTools,{ZAZA_MCP_DOCUMENT_DIRS:root});
    const file=path.join(root,'private.txt');
    const text='A\u200b'.repeat(2105);
    await writeFile(file,text);
    const result=await inspect.run({path:file,offset:2104});
    assert.equal(result.total_findings,2105);
    assert.equal(result.next_offset,null);
    assert.equal(result.text,undefined);
    const args={path:file,finding_ids:[result.findings[0].id]};
    const after=await clean.run(args);
    assert.equal(after.after_total,2104);
    assert.equal(await readFile(file,'utf8'),text);
    assert.equal(await readFile(after.cleaned_path,'utf8'),text.slice(0,-1));
    await assert.rejects(clean.run(args),/EEXIST/);
    await assert.rejects(inspect.run({path:path.resolve('README.md')}),/outside/);
    for(const client of ['codex','claude','claude-code','copilot','gemini','cursor','windsurf']){
      const plan=await prepareSetup(client,{documentDir:root,home:root,env:{APPDATA:root}});
      assert.match(plan.content,/ZAZA_MCP_DOCUMENT_DIRS/);
      assert.doesNotMatch(plan.content,/ZAZA_MCP_ALLOWED_DIRS/);
    }
  }finally{await rm(root,{recursive:true,force:true});}
});

test('GPS pointer and device fields are reported without revealing coordinates',()=>{
  const b=Buffer.alloc(128);b.write('II');b.writeUInt16LE(42,2);b.writeUInt32LE(8,4);b.writeUInt16LE(2,8);
  b.writeUInt16LE(34853,10);b.writeUInt16LE(4,12);b.writeUInt32LE(1,14);b.writeUInt32LE(40,18);
  b.writeUInt16LE(272,22);b.writeUInt16LE(2,24);b.writeUInt32LE(4,26);b.write('ABC',30);
  b.writeUInt16LE(2,40);
  for(const [i,tag] of [[42,2],[54,4]]){
    b.writeUInt16LE(tag,i);b.writeUInt16LE(5,i+2);b.writeUInt32LE(3,i+4);b.writeUInt32LE(72,i+8);
  }
  b.writeUInt32LE(12345,72);
  const fields=readExif(b).join(' ');
  assert.match(fields,/Latitude and longitude/);assert.match(fields,/Model = ABC/);assert.doesNotMatch(fields,/12345/);
  for(let i=0;i<b.length;i++) assert.doesNotThrow(()=>readExif(b.subarray(0,i)));
});

test('local OCR handles the first page and rejects missing pages',async()=>{
  const {PDFDocument}=await import('pdf-lib');
  const doc=await PDFDocument.create();
  doc.addPage([600,150]).drawText('ZAZA LENS 2026',{x:40,y:55,size:45});
  const file_base64=Buffer.from(await doc.save()).toString('base64');
  await assert.rejects(recognize({file_base64,page:2}),/outside/);
  const result=await recognize({file_base64});
  assert.match(result.text,/2026/);
});

test('manual install examples do not pin old releases',async()=>{
  const readme=await readFile(new URL('../README.md',import.meta.url),'utf8');
  assert.doesNotMatch(readme,/zazalens-mcp@\d+\.\d+\.\d+ (setup|serve)/);
});
