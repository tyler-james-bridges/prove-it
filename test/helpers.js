'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'prove-it.js');

function tmpDir(prefix = 'prove-it-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function write(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
};

function git(cwd, args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: GIT_ENV });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

function initRepo(options = {}) {
  const dir = tmpDir('prove-it-repo-');
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', 'prove-it@example.test']);
  git(dir, ['config', 'user.name', 'Prove It']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  write(path.join(dir, 'README.md'), options.readme || 'base\n');
  if (options.script) write(path.join(dir, 'probe.sh'), options.script);
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'base']);
  const baseSha = git(dir, ['rev-parse', 'HEAD']);
  if (options.remote) git(dir, ['remote', 'add', 'origin', options.remote]);
  if (options.headReadme || options.headScript) {
    if (options.headReadme) write(path.join(dir, 'README.md'), options.headReadme);
    if (options.headScript) write(path.join(dir, 'probe.sh'), options.headScript);
    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'head']);
  }
  const headSha = git(dir, ['rev-parse', 'HEAD']);
  return { dir, baseSha, headSha };
}

function runCli(args, options = {}) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: options.cwd || ROOT,
    encoding: 'utf8',
    env: { ...GIT_ENV, ...(options.env || {}) },
    timeout: options.timeout || 15000,
  });
  if (result.error && result.error.code === 'ETIMEDOUT') {
    throw new Error(`CLI timed out: prove-it ${args.join(' ')}\n${result.stderr || ''}`);
  }
  return {
    status: result.status == null ? 1 : result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

function writeGhMock(dir, implSource) {
  const file = path.join(dir, 'gh-mock.js');
  write(file, implSource);
  return file;
}

module.exports = { ROOT, CLI, tmpDir, write, git, initRepo, runCli, writeGhMock };
