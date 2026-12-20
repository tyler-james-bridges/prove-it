'use strict';

const { fail } = require('./errors');

function parsePrRef(ref, fallbackRepo) {
  if (!ref) fail('missing PR reference', 2);
  const value = String(ref).trim();
  let match = value.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/i);
  if (match) return { owner: match[1], repo: match[2].replace(/\.git$/, ''), number: Number(match[3]) };
  match = value.match(/^([^/]+)\/([^/#]+)#(\d+)$/);
  if (match) return { owner: match[1], repo: match[2], number: Number(match[3]) };
  match = value.match(/^#?(\d+)$/);
  if (match && fallbackRepo) {
    const [owner, repo] = fallbackRepo.split('/');
    if (!owner || !repo) fail(`invalid repo ${fallbackRepo}`, 2);
    return { owner, repo, number: Number(match[1]) };
  }
  fail(`can't parse PR reference: ${value}`, 2);
}

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  const rest = [];
  let i = 0;
  let sawDashDash = false;
  while (i < argv.length) {
    const arg = argv[i];
    if (sawDashDash) {
      rest.push(arg);
      i += 1;
      continue;
    }
    if (arg === '--') {
      sawDashDash = true;
      i += 1;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
        i += 1;
        continue;
      }
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next != null && !next.startsWith('-')) {
        flags[key] = next;
        i += 2;
        continue;
      }
      flags[key] = true;
      i += 1;
      continue;
    }
    positional.push(arg);
    i += 1;
  }
  return { flags, positional, rest, sawDashDash };
}

function repoSlug(owner, repo) {
  return `${owner}/${repo}`;
}

module.exports = { parsePrRef, parseArgs, repoSlug };
