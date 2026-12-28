import { readFile } from 'node:fs/promises';
import { availableDocuments } from '../mcp/capabilities.mjs';
import { definitions } from '../mcp/registry.mjs';

export async function diagnose() {
  const docs=await availableDocuments();
  const tools=[...definitions,...docs];
  let limited=false;
  for (const type of ['text','image','txt','docx','pdf']) {
    const inspect=tools.find(t=>t.name==='inspect_'+type);
    if (!inspect) {
      console.log(type.toUpperCase()+': unavailable. Reinstall with npm install --include=optional or check your npm omit settings.');
      limited=true;
      continue;
    }
    try {
      const input={};
      if(type==='text') input.text='Zaza\u200bLens';
      else if(type==='image') input.image_base64=(await readFile(new URL('../public/inspector/sample-field.png',import.meta.url))).toString('base64');
      else {
        let bytes=Buffer.from('Zaza\u200bLens');
        if(type==='docx') bytes=await readFile(new URL('../tests/sample-field.docx',import.meta.url));
        if(type==='pdf') {
          const {PDFDocument}=await import('pdf-lib');
          const pdf=await PDFDocument.create();
          pdf.addPage().drawText('Zaza Lens');
          pdf.setAuthor('Zaza Lens');
          bytes=Buffer.from(await pdf.save());
        }
        input.file_base64=bytes.toString('base64');
      }
      const before=await inspect.run(input);
      const item=before.findings.find(f=>f.removable);
      if(!item) throw Error('No editable test finding');
      const result=await tools.find(t=>t.name==='clean_'+type).run({...input,finding_ids:[item.id]});
      if(!(result.after_total<before.total_findings)) throw Error('Copy verification failed');
      console.log(type.toUpperCase()+': inspection and cleanup PASS');
    } catch(error) {
      console.error(type.toUpperCase()+': FAIL. '+error.message);
      process.exitCode=1;
      limited=true;
    }
  }
  const {ocrTools}=await import('../mcp/ocr.mjs');
  const [ocr]=ocrTools(docs);
  if(!ocr){limited=true;console.log('OCR: unavailable. Check optional dependencies.');}
  else try {
    const {PDFDocument}=await import('pdf-lib');
    const pdf=await PDFDocument.create();
    pdf.addPage([600,150]).drawText('ZAZA LENS 2026',{x:40,y:55,size:45});
    const result=await ocr.run({file_base64:Buffer.from(await pdf.save()).toString('base64')});
    if(!result.text.includes('2026')) throw Error('Unexpected recognition result');
    console.log('OCR: local English reader PASS');
  } catch(error) {console.error('OCR: FAIL. '+error.message);process.exitCode=1;limited=true;}
  console.log(limited?'Limited functionality. See the checks above.':'All five format checks passed.');
  console.log('Image folder: '+(process.env.ZAZA_MCP_ALLOWED_DIRS?'configured':'off')+'. Document folder: '+(process.env.ZAZA_MCP_DOCUMENT_DIRS?'configured':'off')+'.');
}
