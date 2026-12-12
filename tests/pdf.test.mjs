import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { PDFDocument, PDFString } from 'pdf-lib';

test('stdio inspects and selectively cleans a PDF copy', async t => {
  const doc = await PDFDocument.create();
  doc.addPage().drawText('Visible CV text');
  doc.setTitle('Keep this title');
  doc.setAuthor('Remove this author');
  const bytes = await doc.save();
  const file_base64 = Buffer.from(bytes).toString('base64');
  const child = spawn(process.execPath, ['mcp/stdio.mjs'], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  async function rpc(method, params) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const { value } = await lines.next();
    const reply = JSON.parse(value);
    assert.equal(reply.id, id);
    return reply.result;
  }
  function call(name, args) { return rpc('tools/call', { name, arguments: args }); }
  await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  assert.ok((await rpc('tools/list', {})).tools.some(tool => tool.name === 'clean_pdf'));
  const inspect = await call('inspect_pdf', { file_base64 });
  assert.ok(!inspect.isError, inspect.content[0].text);
  const author = inspect.structuredContent.findings.find(f => f.label === 'Author');
  const args = { file_base64, finding_ids: [author.id] };
  const cleaned = await call('clean_pdf', args);
  assert.equal(cleaned.structuredContent, undefined);
  const result = JSON.parse(cleaned.content[0].text);
  const copy = await PDFDocument.load(Buffer.from(result.cleaned_file_base64, 'base64'), { updateMetadata: false });
  assert.equal(copy.getAuthor(), undefined);
  assert.equal(copy.getTitle(), doc.getTitle());
  assert.equal(copy.getPageCount(), 1);
  const streams = pdf => pdf.getPages()[0].node.Contents().asArray().map(ref => Buffer.from(pdf.context.lookup(ref).getContents()));
  assert.deepEqual(streams(copy), streams(doc));
  assert.equal(doc.getAuthor(), 'Remove this author');
  assert.equal((await call('clean_pdf', { ...args, file_base64: result.cleaned_file_base64 })).isError, true);
  assert.equal((await call('clean_pdf', { ...args, finding_ids: [author.id, author.id] })).isError, true);
  doc.context.register(doc.context.obj({ Type: 'Sig', Contents: PDFString.of('sample') }));
  const marked = Buffer.from(await doc.save()).toString('base64');
  const signedReport = (await call('inspect_pdf', { file_base64: marked })).structuredContent;
  assert.ok(signedReport.notes.some(note => /signature/.test(note)));
  assert.ok(signedReport.findings.every(f => !f.removable));
  assert.equal((await call('clean_pdf', { file_base64: marked, finding_ids: [signedReport.findings[0].id] })).isError, true);
  assert.equal((await call('inspect_pdf', { file_base64: 'oops' })).isError, true);
  child.stdin.end();
});

test('DOCX and TXT exports preserve unselected text', async () => {
  const { documentTools } = await import('../mcp/documents.mjs');
  const { readFile } = await import('node:fs/promises');
  const fixture = await readFile(new URL('./sample-field.docx', import.meta.url));
  for (const [format, bytes] of [['docx',fixture], ['txt',Buffer.from('\ufeffC\u200bV\r\n','utf16le')]]) {
    const inspect = documentTools.find(t => t.name === 'inspect_' + format);
    const clean = documentTools.find(t => t.name === 'clean_' + format);
    const args = {file_base64: bytes.toString('base64')};
    const before = await inspect.run(args);
    const finding = before.findings.find(f => f.codePoint === 'U+200B');
    const after = await clean.run({...args, finding_ids:[finding.id]});
    const copy = await inspect.run({file_base64:after.cleaned_file_base64});
    assert.equal(copy.text, before.text.slice(0,finding.offset) + before.text.slice(finding.offset+finding.length));
  }
});

// A harmless embedded document action must not run during text-only inspection.
test('patched PDF.js extracts without invoking embedded JavaScript', async () => {
  const { inspectDocument } = await import('../mcp/document-engine.js');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const manifest = (await import('../package.json', { with: { type: 'json' } })).default;
  assert.equal(pdfjs.version, '6.2.108');
  assert.equal(pdfjs.version, manifest.optionalDependencies['pdfjs-dist']);
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Harmless extraction probe');
  pdf.setAuthor('Fixture author');
  pdf.addJavaScript('zaza-regression', 'globalThis.__zazaPdfScriptRan = true;');
  delete globalThis.__zazaPdfScriptRan;
  const bytes = await pdf.save();
  const original = bytes.slice();
  const report = await inspectDocument(bytes, 'probe.pdf');
  assert.match(report.text, /Harmless extraction probe/);
  assert.ok(report.findings.some(f => f.label === 'Author'));
  assert.equal(globalThis.__zazaPdfScriptRan, undefined);
  assert.deepEqual(bytes, original);
});

test('Word core metadata can be removed independently or alongside text, with source-bound IDs', async () => {
  const { documentTools } = await import('../mcp/documents.mjs');
  const { readFile } = await import('node:fs/promises');
  const { default: JSZip } = await import('../mcp/vendor/jszip/jszip.min.cjs');
  const fixture = await readFile(new URL('./sample-field.docx', import.meta.url));
  const inspect = documentTools.find(tool => tool.name === 'inspect_docx').run;
  const clean = documentTools.find(tool => tool.name === 'clean_docx').run;
  const input = {file_base64: fixture.toString('base64')};
  const summary = await inspect({...input, detail: 'summary'});
  assert.equal(summary.property_count, 2);
  assert.doesNotMatch(JSON.stringify(summary), /Buildwithzaza|Field notes|context|sections/);
  const full = await inspect(input);
  const author = full.findings.find(f => f.label === 'creator');
  const space = full.findings.find(f => f.codePoint === 'U+200B');
  assert.ok(author.removable);
  const copy = await clean({...input, finding_ids: [author.id]});
  const updated = {file_base64: copy.cleaned_file_base64};
  const after = await inspect(updated);
  assert.equal(after.text, full.text);
  assert.ok(after.findings.some(f => f.label === 'title'));
  assert.ok(!after.findings.some(f => f.label === 'creator'));
  const body = async bytes => (await JSZip.loadAsync(bytes)).file('word/document.xml').async('string');
  assert.equal(await body(Buffer.from(copy.cleaned_file_base64, 'base64')), await body(fixture));
  await assert.rejects(clean({...updated, finding_ids: [space.id]}), /stale/);
  const both = await clean({...input, finding_ids: [author.id, space.id]});
  assert.equal((await inspect({file_base64: both.cleaned_file_base64})).total_findings, full.total_findings - 2);
  const zip = await JSZip.loadAsync(fixture);
  zip.file('_xmlsignatures/sig1.xml', '<Signature/>');
  const signed = {file_base64: await zip.generateAsync({type: 'base64'})};
  const locked = await inspect(signed);
  assert.ok(locked.findings.every(f => !f.removable));
  await assert.rejects(clean({...signed, finding_ids:[locked.findings[0].id]}), /read-only/);
});
