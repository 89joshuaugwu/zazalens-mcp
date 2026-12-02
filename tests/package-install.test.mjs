import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm, copyFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const manifest = JSON.parse(await readFile(path.join(repo, 'package.json'), 'utf8'));

test('the packed CLI installs with an empty cache and starts through its npm shim', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'lens package '));
  try {
    const archive = path.join(temp, 'archive');
    const consumer = path.join(temp, 'consumer');
    await Promise.all([mkdir(archive), mkdir(consumer)]);
    const env = { ...process.env, npm_config_cache: path.join(temp, 'cache'), npm_config_offline: 'true', npm_config_audit: 'false' };
    const run = (command, cwd) => execSync(command, { cwd, env, encoding: 'utf8', timeout: 180000 });
    // npm pack accepts "." implicitly. Its destination is relative to the
    // process directory, so pack from the empty directory with an explicit source.
    env.ZAZA_PACK_SOURCE = repo;
    const source = process.platform === 'win32' ? '"%ZAZA_PACK_SOURCE%"' : '"$ZAZA_PACK_SOURCE"';
    const [packed] = JSON.parse(run('npm pack --json ' + source, archive));
    assert.ok(packed.files.some(file => file.path === 'bin/cli.mjs'));
    assert.ok(!packed.files.some(file => file.path === 'zazalens-mcp.cmd'));
    await copyFile(path.join(archive, packed.filename), path.join(consumer, 'candidate.tgz'));
    const result = run('npm exec --yes --package=./candidate.tgz -- zazalens-mcp doctor', consumer);
    assert.match(result, /self-test: PASS/);
    if (process.platform === 'win32') {
      const version = manifest.version;
      assert.match(version, /^\d+\.\d+\.\d+$/);
      const bare = path.join(temp, 'source without launcher');
      await mkdir(bare);
      await writeFile(path.join(bare, 'package.json'), JSON.stringify(manifest));
      assert.throws(() => run('npx -y zazalens-mcp@' + version + ' doctor', bare),
        error => /not recognized/i.test(String(error.stderr)));
      assert.match(run('npx -y zazalens-mcp@' + version + ' doctor', repo), /self-test: PASS/);
    }
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
  }
});
