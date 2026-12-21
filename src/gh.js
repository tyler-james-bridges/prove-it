'use strict';

const { run } = require('./exec');
const { fail } = require('./errors');

// Optional test double. Loaded at module init so CLI subprocess tests can inject gh.
const GH_IMPL = process.env.PROVE_IT_GH_MODULE
  ? require(process.env.PROVE_IT_GH_MODULE)
  : null;

function gh(args, options = {}) {
  const impl = options.ghImpl || GH_IMPL;
  if (typeof impl === 'function') {
    return impl(args, options);
  }
  const result = run('gh', args, {
    cwd: options.cwd,
    env: options.env,
    input: options.input,
  });
  if (result.status !== 0 && !options.allowFail) {
    const errText = String(result.stderr || result.stdout || '').trim();
    fail(`gh ${args.join(' ')} failed (${result.status})${errText ? `: ${errText}` : ''}`);
  }
  return result;
}

function ghJson(args, options = {}) {
  const result = gh(args, options);
  const text = String(result.stdout || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    fail(`gh ${args.join(' ')} returned invalid JSON: ${err.message}`);
  }
}

function ghApi(path, options = {}) {
  const args = ['api'];
  if (options.method) args.push('--method', options.method);
  if (options.paginate) args.push('--paginate');
  if (options.slurp) args.push('--slurp');
  args.push(path);
  if (options.input != null) {
    args.push('--input', '-');
  }
  if (options.fields) {
    for (const [key, value] of Object.entries(options.fields)) {
      args.push('-f', `${key}=${value}`);
    }
  }
  return gh(args, { ...options, input: options.input != null ? options.input : options.ghInput });
}

function ghApiJson(path, options = {}) {
  const result = ghApi(path, options);
  const text = String(result.stdout || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    fail(`gh api ${path} returned invalid JSON: ${err.message}`);
  }
}

function currentLogin(options = {}) {
  const result = gh(['api', 'user', '--jq', '.login'], { ...options, allowFail: true });
  if (result.status === 0) {
    const login = String(result.stdout || '').trim();
    if (login) return login;
  }
  return process.env.GITHUB_ACTOR || process.env.GH_USER || '';
}

module.exports = { gh, ghJson, ghApi, ghApiJson, currentLogin };
