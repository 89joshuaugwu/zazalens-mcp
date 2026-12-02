import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {summarizeVerification,verifyLocalImage} from '../mcp/verify-local.mjs';
const file=fileURLToPath(new URL('../public/inspector/sample-field.png',import.meta.url));
const report={active_manifest:'active',manifests:{active:{}},validation_state:'Valid',
  validation_results:{activeManifest:{success:[{code:'claimSignature.validated'}],failure:[{code:'signingCredential.untrusted'}]}}};
test('verifier output distinguishes valid, trusted and indeterminate',()=>{
  assert.equal(summarizeVerification(report).signer_trust,'not_established');
  assert.equal(summarizeVerification({...report,validation_state:'Trusted'}).signer_trust,'trusted_by_verifier');
  assert.equal(summarizeVerification({}).status,'indeterminate');
  assert.equal(summarizeVerification({...report,validation_state:'FutureState'}).status,'indeterminate');
});
test('absent local verifier never upgrades a result',async()=>{
  assert.equal((await verifyLocalImage(file,{binary:''})).status,'unavailable');
  assert.equal((await verifyLocalImage(file,{binary:path.resolve('absent-binary')})).status,'unavailable');
});
test('adapter uses isolated input and explicit offline settings',{skip:process.platform==='win32'},async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'zaza-verifier-test-'));
  try {
    const binary=path.join(dir,'fixture-tool');
    await writeFile(binary,'#!'+process.execPath+'\n'+
      `const fs=require('node:fs');const [input,flag,settings]=process.argv.slice(2);
      if(input===${JSON.stringify(file)} || flag!=='--settings' || !fs.existsSync(input) ||
      !fs.readFileSync(settings,'utf8').includes('remote_manifest_fetch = false')) process.exit(1);
      console.log(${JSON.stringify(JSON.stringify(report))});`,{mode:0o700});
    assert.equal((await verifyLocalImage(file,{binary})).validation_state,'Valid');
  } finally {await rm(dir,{recursive:true,force:true});}
});
