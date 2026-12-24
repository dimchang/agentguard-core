import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getRules } from '../src/rules/catalog.mjs';
import { scanRepository } from '../src/scanner/engine.mjs';

const CORE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Open-Core physically strips Pro rules and retains 10 core rules', () => {
  const proRules = getRules({ edition: 'pro' });
  const coreRules = getRules({ edition: 'core' });
  assert.equal(coreRules.length, 10);
  assert.equal(proRules.length, 10);
});

test('Open-Core scans a sample repo and degrades gracefully on --format html', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-core-'));
  try {
    const fakeKey = ['sk', '-proj-', 'abcdefghijklmnopqrstuv1234'].join('');
    fs.writeFileSync(path.join(tmp, 'app.js'), `const k = "${fakeKey}";\n`, 'utf8');
    const report = scanRepository(tmp, { edition: 'core' });
    assert.ok(report.findings.some((f) => f.ruleId === 'SEC-001'));

    const res = spawnSync(process.execPath, ['src/cli.mjs', 'scan', tmp, '--format', 'html'], {
      cwd: CORE_ROOT,
      encoding: 'utf8'
    });
    assert.equal(res.status, 2);
    assert.match(res.stderr, /AgentGuard Pro/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
