'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { initRepo, runCli, git } = require('./helpers');
const { isPng, readPngSize } = require('../src/png');
const { verifyManifest } = require('../src/verify');

describe('prove-it run + verify', () => {
  it('writes a commit-bound proof.json and a valid PNG, then verifies', () => {
    const repo = initRepo({
      remote: 'https://github.com/tyler-james-bridges/prove-it.git',
      headReadme: 'head\n',
    });
    const out = path.join(repo.dir, '.prove-it');
    const run = runCli([
      'run', '--mode', 'head-passes', '--out', out, '--repo', 'tyler-james-bridges/prove-it',
      '--', process.execPath, '-e', 'process.stdout.write("head-ok\\n")',
    ], { cwd: repo.dir });
    assert.equal(run.status, 0, run.stderr + run.stdout);

    const manifestPath = path.join(out, 'proof.json');
    const pngPath = path.join(out, 'proof.png');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.repo, 'tyler-james-bridges/prove-it');
    assert.equal(manifest.headSha, repo.headSha);
    assert.equal(manifest.mode, 'head-passes');
    assert.equal(manifest.verdict, 'pass');
    assert.ok(manifest.stdoutSha256);
    assert.ok(manifest.stderrSha256);
    assert.ok(Array.isArray(manifest.artifacts) && manifest.artifacts.length >= 2);
    for (const artifact of manifest.artifacts) {
      assert.match(artifact.sha256, /^[a-f0-9]{64}$/);
    }

    const png = fs.readFileSync(pngPath);
    assert.equal(isPng(png), true);
    assert.ok(png.length > 100);
    const size = readPngSize(png);
    assert.ok(size.width > 0 && size.height > 0);

    const verify = runCli(['verify', manifestPath, '--ref', 'HEAD'], { cwd: repo.dir });
    assert.equal(verify.status, 0, verify.stderr + verify.stdout);
  });

  it('supports base-fails-head-passes', () => {
    const repo = initRepo({
      script: '#!/bin/sh\necho base-fail\nexit 1\n',
      headScript: '#!/bin/sh\necho head-pass\nexit 0\n',
    });
    fs.chmodSync(path.join(repo.dir, 'probe.sh'), 0o755);
    const out = path.join(repo.dir, '.prove-it');
    const run = runCli([
      'run', '--mode', 'base-fails-head-passes', '--base', repo.baseSha, '--out', out,
      '--', 'sh', './probe.sh',
    ], { cwd: repo.dir });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    const manifest = JSON.parse(fs.readFileSync(path.join(out, 'proof.json'), 'utf8'));
    assert.equal(manifest.mode, 'base-fails-head-passes');
    assert.equal(manifest.results.base.exitCode, 1);
    assert.equal(manifest.results.head.exitCode, 0);
    assert.equal(manifest.verdict, 'pass');
  });

  it('detects artifact tampering', () => {
    const repo = initRepo({ headReadme: 'head\n' });
    const out = path.join(repo.dir, '.prove-it');
    const run = runCli([
      'run', '--out', out, '--', process.execPath, '-e', 'process.stdout.write("ok\\n")',
    ], { cwd: repo.dir });
    assert.equal(run.status, 0, run.stderr);
    const pngPath = path.join(out, 'proof.png');
    fs.appendFileSync(pngPath, 'tamper');
    const verify = runCli(['verify', path.join(out, 'proof.json')], { cwd: repo.dir });
    assert.notEqual(verify.status, 0);
    assert.match(verify.stderr, /hash mismatch|verification failed/);
  });

  it('detects a stale head SHA', () => {
    const repo = initRepo({ headReadme: 'head\n' });
    const out = path.join(repo.dir, '.prove-it');
    const run = runCli([
      'run', '--out', out, '--', process.execPath, '-e', 'process.stdout.write("ok\\n")',
    ], { cwd: repo.dir });
    assert.equal(run.status, 0, run.stderr);
    fs.writeFileSync(path.join(repo.dir, 'README.md'), 'newer\n');
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'move head']);
    const result = verifyManifest(path.join(out, 'proof.json'), { ref: 'HEAD', cwd: repo.dir });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => /stale head/.test(e)));
    const verify = runCli(['verify', path.join(out, 'proof.json'), '--ref', 'HEAD'], { cwd: repo.dir });
    assert.notEqual(verify.status, 0);
  });
});
