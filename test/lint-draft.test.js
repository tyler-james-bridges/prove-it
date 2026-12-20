'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { lintDraft } = require('../src/lint-draft');
const { tmpDir, write, runCli } = require('./helpers');

describe('lint-draft', () => {
  it('rejects an empty draft', () => {
    const result = lintDraft('   \n');
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => /empty/.test(e)));
  });

  it('rejects bare LGTM without proof', () => {
    const result = lintDraft('lgtm');
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => /bare LGTM|proof reference/.test(e)));
  });

  it('accepts a draft that references proof', () => {
    const result = lintDraft('ran the probe against base vs head. lgtm\nproof.json sha256: ' + 'a'.repeat(64));
    assert.equal(result.ok, true);
  });

  it('CLI exits non-zero for a bare approval', () => {
    const dir = tmpDir();
    const file = path.join(dir, 'draft.md');
    write(file, 'LGTM\n');
    const cli = runCli(['lint-draft', file]);
    assert.notEqual(cli.status, 0);
  });
});
