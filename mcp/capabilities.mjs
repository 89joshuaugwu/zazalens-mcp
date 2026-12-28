import { createRequire } from 'node:module';
import pkg from '../package.json' with { type:'json' };

export async function availableDocuments() {
  const require=createRequire(import.meta.url);
  try { require.resolve('@xmldom/xmldom'); require.resolve('pdf-lib'); }
  catch { return []; }
  const {documentTools}=await import('./documents.mjs');
  try {
    const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
    if (pdf.version===pkg.optionalDependencies['pdfjs-dist']) return documentTools;
  } catch { /* Optional PDF runtime unavailable. Keep Word and text working. */ }
  return documentTools.filter(t=>!t.name.endsWith('_pdf'));
}
