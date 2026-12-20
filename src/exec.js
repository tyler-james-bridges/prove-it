'use strict';

const { spawnSync } = require('child_process');
const { fail } = require('./errors');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: options.encoding === null ? null : 'utf8',
    cwd: options.cwd,
    env: options.env || process.env,
    input: options.input,
    timeout: options.timeout,
    maxBuffer: options.maxBuffer || 20 * 1024 * 1024,
    shell: Boolean(options.shell),
  });
  if (result.error && result.error.code !== 'ETIMEDOUT') {
    fail(`${command} failed to start: ${result.error.message}`);
  }
  const timedOut = Boolean(result.error && result.error.code === 'ETIMEDOUT');
  return {
    status: timedOut ? 124 : (result.status == null ? 1 : result.status),
    stdout: result.stdout == null ? (options.encoding === null ? Buffer.alloc(0) : '') : result.stdout,
    stderr: result.stderr == null ? (options.encoding === null ? Buffer.alloc(0) : '') : result.stderr,
    signal: result.signal,
    timedOut,
  };
}

function runOk(command, args, options = {}) {
  const result = run(command, args, options);
  if (result.status !== 0) {
    const errText = String(result.stderr || result.stdout || '').trim();
    fail(`${command} ${args.join(' ')} failed (${result.status})${errText ? `: ${errText}` : ''}`);
  }
  return result;
}

module.exports = { run, runOk };
