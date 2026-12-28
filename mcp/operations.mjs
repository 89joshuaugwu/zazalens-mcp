// Zaza Lens MCP operations. Reuse the exact rules of the Next.js browser inspector.
// No external services, stored uploads, machine-learning predictions, or paid APIs.
import { inspectText, cleanText } from '../public/inspector/text-engine.js';
import { inspectImageDetailed, cleanImage } from '../public/inspector/image-engine.js';

import { createHash } from 'node:crypto';
const fingerprint = source => createHash('sha256').update(source,typeof source==='string'?'utf16le':undefined).digest('hex');
function bind(report,source) {
  const hash=fingerprint(source);
  return {...report,source_sha256:hash,findings:report.findings.map(f=>({...f,id:hash+':'+f.id}))};
}
function unbind(ids,source,max) {
  const prefix=fingerprint(source)+':';
  return readIds(ids,max).map(id=>{
    if (!id.startsWith(prefix)) throw Error('Finding IDs are not present on this source. Inspect again.');
    return id.slice(prefix.length);
  });
}

export const MAX_TEXT_UNITS = 120_000;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_LOCAL_IMAGE_BYTES = 8 * 1024 * 1024;
export const DISPLAY_FINDINGS = 150;

function requireRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Provide a JSON object of arguments.');
  return value;
}
function readText(value) {
  if (typeof value !== 'string') throw new Error('The text argument must be a string.');
  if (value.length > MAX_TEXT_UNITS) throw new Error('Text exceeds 120,000 UTF-16 code units. Split into smaller sections.');
  return value;
}
function readIds(value,max=1000) {
  if (!Array.isArray(value) || !value.length || value.length > max || !value.every(x => typeof x === 'string' && x.length <= 100)) {
    throw new Error('Provide between 1 and '+max+' finding_ids from the inspection report.');
  }
  if (new Set(value).size !== value.length) throw new Error('The selected finding IDs contain duplicates.');
  return value;
}
function readBase64(value, maxBytes = MAX_IMAGE_BYTES) {
  if (typeof value !== 'string' || !value || value.length > Math.ceil(maxBytes / 3) * 4 || value.length % 4 !== 0) {
    throw new Error('Provide a valid base64 PNG, JPEG or WebP image within the size limit.');
  }
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length > maxBytes || bytes.toString('base64') !== value) {
    throw new Error('Image data is invalid or exceeds the configured size limit.');
  }
  return bytes;
}
function imageMime(format) {
  return ({ PNG:'image/png', JPEG:'image/jpeg', WebP:'image/webp' })[format];
}
function summarizedReport(report, options = {}) {
  return {
    format:report.format,
    total_findings: report.total ?? report.findings.length,
    shown_findings: report.findings.length,
    findings:report.findings,
    notes:report.notes,
    ...options,
    limitations:[
      'Findings are metadata or character evidence, not a determination of AI authorship.',
      'Invisible image watermarks and credential signatures were not checked.',
      'A clean scan cannot prove that content is human-created.'
    ]
  };
}
export function inspectTextOperation(args) {
  const {text, detail = 'full', offset = 0, limit = DISPLAY_FINDINGS} = requireRecord(args);
  const source = readText(text);
  if (!['summary', 'full'].includes(detail)) throw new Error('Choose summary or full detail.');
  if (!Number.isInteger(offset) || offset < 0 || offset > MAX_TEXT_UNITS) {
    throw new Error('Offset must be an integer from 0 to 120000.');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > DISPLAY_FINDINGS) {
    throw new Error('Limit must be an integer from 1 to 150.');
  }
  const summary = detail === 'summary';
  const report = inspectText(source, {skip: offset, limit: summary ? 0 : limit});
  const end = offset + report.findings.length;
  return summarizedReport(bind(report,source), {
    text_length: source.length, changes_made: false, detail,
    by_code_point: report.by_code_point,
    next_offset: !summary && end < report.total ? end : null
  });
}
export function cleanTextOperation(args) {
  const {text,finding_ids} = requireRecord(args);
  const source = readText(text), ids = unbind(finding_ids,source,MAX_TEXT_UNITS);
  const report = inspectText(source, {selected: new Set(ids), limit: ids.length, compact: true});
  const allowed = new Map(report.findings.map(f => [f.id, f]));
  if (allowed.size !== ids.length) {
    throw new Error('One or more finding IDs are not present. Inspect the original text again.');
  }
  const cleaned = cleanText(source, ids);
  const remaining = inspectText(cleaned, {limit: 0});
  return {
    format:'Text', original_length:source.length, cleaned_length:cleaned.length,
    removed:ids.map((id,index)=>({id:finding_ids[index],label:allowed.get(id).label,code_point:allowed.get(id).codePoint,location:`Line ${allowed.get(id).line}, column ${allowed.get(id).column}`})),
    before_total:report.total, after_total:remaining.total,
    cleaned_text:cleaned, changes_made: cleaned !== source,
    notes:['Only the selected character occurrences were removed; other formatting remains untouched.',
      'Some invisible characters are necessary for languages, mathematics and emoji; inspect the result before use.',
      'No claim is made about whether the author was human or AI.']
  };
}
export async function inspectImageBytes(bytes) {
  const image = new Uint8Array(bytes);
  const report = await inspectImageDetailed(image);
  const markers = report.findings.filter(f => f.credential);
  const marker = markers.some(f => f.credential.marker === 'c2pa_manifest_store_uuid')
    ? 'c2pa_manifest_store_uuid' : markers.length ? 'container_only' : 'no_supported_marker_found';
  return summarizedReport(bind(report,image), {
    mime_type:imageMime(report.format), bytes:image.byteLength, changes_made:false,
    provenance:{marker,signature:'not_checked',signer:'not_checked',asset_binding:'not_checked',watermarks:'not_checked'}
  });
}
export async function cleanImageBytes(bytes, ids) {
  const selection = unbind(ids,bytes,1000);
  const image = new Uint8Array(bytes);
  const report = await inspectImageDetailed(image);
  const byId = new Map(report.findings.map(f=>[f.id,f]));
  for (const id of selection) {
    const finding = byId.get(id);
    if (!finding) throw new Error('A selected finding ID is missing; inspect the original image again.');
    if (!finding.removable) throw new Error('The selected metadata cannot be safely removed: '+finding.label);
  }
  const cleaned = cleanImage(image, selection);
  // Rescan the output, and never modify the caller's original image.
  const after = await inspectImageDetailed(cleaned);
  return {
    bytes:cleaned, format:report.format, mime_type:imageMime(report.format),
    original_size:image.length, cleaned_size:cleaned.length,
    removed:selection.map((id,index)=>({id:ids[index],label:byId.get(id).label})),
    after_total:after.findings.length,
    notes:['Selected removable metadata blocks were omitted from a new file. Image pixels were not re-encoded.',
      'Removing metadata does not remove or detect invisible watermarks.',
      'Metadata edits can invalidate provenance credentials. Embedded credential blocks are not offered for removal.',
      'This output does not establish whether the content was generated by AI.']
  };
}
export async function inspectImageOperation(args) {
  const {image_base64} = requireRecord(args);
  return inspectImageBytes(readBase64(image_base64));
}
export async function cleanImageOperation(args) {
  const {image_base64,finding_ids} = requireRecord(args);
  const output = await cleanImageBytes(readBase64(image_base64),finding_ids);
  const {bytes,...rest} = output;
  return {...rest, cleaned_image_base64:Buffer.from(bytes).toString('base64')};
}

export function validatedImageBase64(value,maxBytes) { return readBase64(value,maxBytes); }
export function validatedFindingIds(value) { return readIds(value); }
