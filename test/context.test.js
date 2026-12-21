'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { initRepo, runCli, write, tmpDir } = require('./helpers');

function fixtureMockSource() {
  return `'use strict';
const fs = require('fs');
module.exports = function ghImpl(args) {
  const fixture = JSON.parse(fs.readFileSync(process.env.PROVE_IT_GH_FIXTURE, 'utf8'));
  const joined = args.join(' ');
  const ok = (obj) => ({ status: 0, stdout: typeof obj === 'string' ? obj : JSON.stringify(obj), stderr: '' });
  if (args[0] === 'pr' && args[1] === 'view') return ok(fixture.pr);
  if (args[0] === 'api' && args.includes('user')) return { status: 0, stdout: String(fixture.login || 'reviewer'), stderr: '' };
  if (joined.includes('/pulls/') && joined.includes('/files')) return ok([fixture.files]);
  return { status: 1, stdout: '', stderr: 'unexpected gh ' + joined };
};
`;
}

function basePr(overrides = {}) {
  return {
    title: 'Add proof harness',
    author: { login: 'someone', is_bot: false },
    state: 'OPEN',
    isDraft: false,
    reviewDecision: null,
    reviews: [],
    headRefOid: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    baseRefName: 'main',
    baseRefOid: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    mergeStateStatus: 'CLEAN',
    additions: 10,
    deletions: 1,
    changedFiles: 2,
    statusCheckRollup: [
      { name: 'lint', conclusion: 'SUCCESS', status: 'COMPLETED' },
    ],
    url: 'https://github.com/tyler-james-bridges/prove-it/pull/7',
    comments: [],
    ...overrides,
  };
}

describe('prove-it context', () => {
  it('lists more than 40 files without silent truncation', () => {
    const repo = initRepo({
      remote: 'https://github.com/tyler-james-bridges/prove-it.git',
    });
    const dir = tmpDir();
    const files = Array.from({ length: 45 }, (_, i) => ({
      filename: `src/file-${String(i + 1).padStart(2, '0')}.js`,
      additions: 1,
      deletions: 0,
    }));
    const fixture = {
      login: 'reviewer',
      pr: basePr({ changedFiles: 45 }),
      files,
    };
    const fixturePath = path.join(dir, 'fixture.json');
    write(fixturePath, JSON.stringify(fixture));
    const mock = path.join(dir, 'gh-mock.js');
    write(mock, fixtureMockSource());
    const cli = runCli(['context', 'tyler-james-bridges/prove-it#7'], {
      cwd: repo.dir,
      env: { PROVE_IT_GH_MODULE: mock, PROVE_IT_GH_FIXTURE: fixturePath },
    });
    assert.equal(cli.status, 0, cli.stderr + cli.stdout);
    assert.match(cli.stdout, /files \(45\):/);
    assert.match(cli.stdout, /src\/file-41\.js/);
    assert.match(cli.stdout, /src\/file-45\.js/);
    assert.doesNotMatch(cli.stdout, /truncated/);
  });

  it('surfaces STARTUP_FAILURE and counts CANCELLED / ACTION_REQUIRED', () => {
    const repo = initRepo({
      remote: 'https://github.com/tyler-james-bridges/prove-it.git',
    });
    const dir = tmpDir();
    const fixture = {
      login: 'reviewer',
      pr: basePr({
        statusCheckRollup: [
          { name: 'unit', conclusion: 'SUCCESS' },
          { name: 'boot', conclusion: 'STARTUP_FAILURE' },
          { name: 'old', conclusion: 'CANCELLED' },
          { name: 'deploy', conclusion: 'ACTION_REQUIRED' },
          { name: 'lint', conclusion: 'FAILURE' },
        ],
      }),
      files: [{ filename: 'README.md', additions: 1, deletions: 0 }],
    };
    const fixturePath = path.join(dir, 'fixture.json');
    write(fixturePath, JSON.stringify(fixture));
    const mock = path.join(dir, 'gh-mock.js');
    write(mock, fixtureMockSource());
    const cli = runCli(['context', 'https://github.com/tyler-james-bridges/prove-it/pull/7'], {
      cwd: repo.dir,
      env: { PROVE_IT_GH_MODULE: mock, PROVE_IT_GH_FIXTURE: fixturePath },
    });
    assert.equal(cli.status, 0, cli.stderr + cli.stdout);
    assert.match(cli.stdout, /failing: .*boot \(STARTUP_FAILURE\)/);
    assert.match(cli.stdout, /failing: .*lint \(FAILURE\)/);
    assert.match(cli.stdout, /cancelled: 1/);
    assert.match(cli.stdout, /action_required: 1/);
    assert.match(cli.stdout, /classification other/);
  });

  it('rejects a local checkout whose origin owner does not match the PR', () => {
    const repo = initRepo({
      remote: 'https://github.com/wrong-owner/prove-it.git',
    });
    const dir = tmpDir();
    const fixture = {
      login: 'reviewer',
      pr: basePr(),
      files: [{ filename: 'README.md', additions: 1, deletions: 0 }],
    };
    const fixturePath = path.join(dir, 'fixture.json');
    write(fixturePath, JSON.stringify(fixture));
    const mock = path.join(dir, 'gh-mock.js');
    write(mock, fixtureMockSource());
    const cli = runCli(['context', 'tyler-james-bridges/prove-it#7'], {
      cwd: repo.dir,
      env: { PROVE_IT_GH_MODULE: mock, PROVE_IT_GH_FIXTURE: fixturePath },
    });
    assert.equal(cli.status, 0, cli.stderr + cli.stdout);
    assert.match(cli.stdout, /local checkout: rejected/);
    assert.match(cli.stdout, /wrong-owner\/prove-it does not match tyler-james-bridges\/prove-it/);
    assert.doesNotMatch(cli.stdout, /local checkout: \/.*prove-it-repo/);
  });

  it('classifies bot authors', () => {
    const repo = initRepo({
      remote: 'https://github.com/tyler-james-bridges/prove-it.git',
    });
    const dir = tmpDir();
    const fixture = {
      login: 'reviewer',
      pr: basePr({ author: { login: 'dependabot[bot]', is_bot: true } }),
      files: [{ filename: 'README.md', additions: 1, deletions: 0 }],
    };
    const fixturePath = path.join(dir, 'fixture.json');
    write(fixturePath, JSON.stringify(fixture));
    const mock = path.join(dir, 'gh-mock.js');
    write(mock, fixtureMockSource());
    const cli = runCli(['context', 'tyler-james-bridges/prove-it#7', '--json'], {
      cwd: repo.dir,
      env: { PROVE_IT_GH_MODULE: mock, PROVE_IT_GH_FIXTURE: fixturePath },
    });
    assert.equal(cli.status, 0, cli.stderr + cli.stdout);
    const json = JSON.parse(cli.stdout);
    assert.equal(json.authorClassification, 'bot');
    assert.equal(json.checkout.matched, true);
  });
});
