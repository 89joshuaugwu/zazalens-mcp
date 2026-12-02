import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import * as images from '../public/inspector/image-engine.js';
import { inspectText, cleanText } from '../public/inspector/text-engine.js';

const sample = readFileSync(new URL('../public/inspector/sample-field.png', import.meta.url));
function chunk(tag, data) {
  const input = Buffer.concat([Buffer.from(tag), Buffer.from(data)]);
  const result = Buffer.alloc(input.length + 8);
  result.writeUInt32BE(input.length - 4);
  input.copy(result, 4);
  result.writeUInt32BE(crc32(input), result.length - 4);
  return result;
}
function withChunk(tag, data) {
  // Place the metadata after IHDR in the existing PNG fixture.
  return Buffer.concat([sample.subarray(0, 33), chunk(tag, data), sample.subarray(33)]);
}

test('selecting a PNG field removes only its exact bytes and preserves the original', () => {
  const input = withChunk('tEXt', Buffer.from('License\0CC0'));
  const source = Buffer.from(input);
  const report = images.inspectImage(input);
  const field = report.findings.find(item => item.label === 'License');
  assert.match(field.value, /CC0/);
  assert.deepEqual(Buffer.from(images.cleanImage(input, [field.id])), sample);
  assert.deepEqual(input, source);
});

test('rejects unknown formats, incomplete PNGs and invalid block lengths', () => {
  assert.throws(() => images.inspectImage(Buffer.from('Hello')), /unsupported/i);
  assert.throws(() => images.inspectImage(sample.subarray(0, 90)));
  const invalid = Buffer.from(sample);
  invalid.writeUInt32BE(0xffffffff, 33);
  assert.throws(() => images.inspectImage(invalid));
});

test('recognizes an unverified manifest store distinctly from a generic container', () => {
  const data = Buffer.alloc(33);
  data.writeUInt32BE(33);
  data.write('jumb', 4);
  data.writeUInt32BE(25, 8);
  data.write('jumd', 12);
  Buffer.from('6332706100110010800000aa00389b71', 'hex').copy(data, 16);
  const source = withChunk('caBX', data);
  const field = images.inspectImage(source).findings.find(item => item.kind === 'credential');
  assert.match(field.value, /signature not verified/i);
  assert.equal(field.removable, false);
  assert.deepEqual(Buffer.from(images.cleanImage(source, [field.id])), source);
  data[16] = 0;
  const generic = images.inspectImage(withChunk('caBX', data)).findings.find(item => item.kind === 'credential');
  assert.notEqual(field.label, generic.label);
});

test('ordinary writing and plain multilingual characters produce zero findings', () => {
  const text = 'Joshua wrote this.\r\nÀ bientôt! مرحبا 世界 👋';
  assert.equal(inspectText(text).total, 0);
  assert.equal(cleanText(text, []), text);
});

test('removing a selected occurrence preserves emoji, language and its identical sibling', () => {
  const text = '👩‍💻\r\nمی‌روم a\u200bb\u200bc';
  const findings = inspectText(text).findings;
  const spaces = findings.filter(item => item.codePoint === 'U+200B');
  assert.equal(spaces.length, 2);
  assert.equal(spaces[1].line, 2);
  assert.equal(cleanText(text, [spaces[1].id]), '👩‍💻\r\nمی‌روم a\u200bbc');
});

test('compressed PNG text is read locally and removed without touching other blocks', async () => {
  const payload = Buffer.concat([Buffer.from('Software\0\0'), deflateSync('ComfyUI')]);
  const input = withChunk('zTXt', payload);
  const report = await images.inspectImageDetailed(input);
  const field = report.findings.find(item => item.value.includes('zTXt'));
  assert.equal(field.kind, 'ai-clue');
  assert.match(field.value, /ComfyUI/);
  assert.deepEqual(Buffer.from(images.cleanImage(input, [field.id])), sample);
});


test('provider coverage reads explicit metadata names without claiming watermark detection', () => {
  const names = ['Gemini', 'Imagen 3', 'Nano Banana Pro', 'GPT-Image-1', 'Adobe Firefly',
    'Microsoft Designer', 'Midjourney', 'Ideogram', 'Leonardo AI', 'Recraft',
    'Runway Gen-4', 'Grok Imagine', 'Flux.1', 'ComfyUI', 'Stable Diffusion XL'];
  for (const name of names) {
    const image = withChunk('tEXt', Buffer.from('Software\0'+name));
    const report = images.inspectImage(image);
    const clue = report.findings.find(f => f.label === 'Software');
    assert.equal(clue?.kind, 'ai-clue', name);
    assert.match(clue.value, /mention alone does not establish|Tool name mentioned/i);
  }
  const plain = images.inspectImage(withChunk('tEXt', Buffer.from('Comment\0Google is a search engine')));
  assert.equal(plain.findings.find(f => f.label === 'Comment').kind, 'metadata');
});

test('Gemini-like images with only an unverified C2PA container have no removable metadata', () => {
  const data = Buffer.alloc(33);
  data.writeUInt32BE(33);
  data.write('jumb', 4);
  data.writeUInt32BE(25, 8);
  data.write('jumd', 12);
  Buffer.from('6332706100110010800000aa00389b71', 'hex').copy(data, 16);
  const baseFields = images.inspectImage(sample).findings.filter(f => f.removable).map(f => f.id);
  const plainPixels = images.cleanImage(sample, baseFields);
  const source = Buffer.concat([plainPixels.subarray(0, 33), chunk('caBX', data), plainPixels.subarray(33)]);
  const findings = images.inspectImage(source).findings;
  assert.equal(findings.some(f => f.removable), false);
  assert.ok(findings.some(f => f.kind === 'credential'));
  assert.deepEqual(Buffer.from(images.cleanImage(source, findings.map(f => f.id))), source);
});

test('retains unlisted generator declarations and distinguishes a software field', async () => {
  const unknown = images.inspectImage(withChunk('tEXt',Buffer.from('Generator\0Studio Example 7')));
  const declared = unknown.findings.find(f=>f.label==='Generator');
  assert.equal(declared.kind,'ai-clue');
  assert.deepEqual(declared.declaration,{type:'declared_generator',value:'Studio Example 7',status:'self_reported'});
  const software = images.inspectImage(withChunk('tEXt',Buffer.from('Software\0Ordinary Editor')));
  const editor = software.findings.find(f=>f.declaration?.value==='Ordinary Editor');
  assert.equal(editor.kind,'metadata');
  assert.equal(editor.declaration.type,'declared_software');
  const source=withChunk('zTXt',Buffer.concat([Buffer.from('Generator\0\0'),deflateSync('New Studio')]));
  assert.equal(images.inspectImage(source).findings.find(f=>f.label==='Generator').declaration,undefined);
  assert.equal((await images.inspectImageDetailed(source)).findings.find(f=>f.label==='Generator').declaration.value,'New Studio');
});
