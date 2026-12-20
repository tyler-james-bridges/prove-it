'use strict';

const { run, runOk } = require('./exec');
const { fail } = require('./errors');

function git(args, options = {}) {
  return run('git', args, options);
}

function gitOk(args, options = {}) {
  return runOk('git', args, options);
}

function isGitRepo(cwd) {
  const result = git(['rev-parse', '--is-inside-work-tree'], { cwd });
  return result.status === 0 && String(result.stdout).trim() === 'true';
}

function revParse(ref, cwd) {
  return String(gitOk(['rev-parse', ref], { cwd }).stdout).trim();
}

function currentHead(cwd) {
  return revParse('HEAD', cwd);
}

function parseRemoteUrl(url) {
  if (!url) return null;
  const trimmed = String(url).trim().replace(/\.git$/, '');
  const https = trimmed.match(/github\.com[:/]([^/]+)\/([^/]+)$/i);
  if (https) return { owner: https[1], repo: https[2] };
  const ssh = trimmed.match(/:([^/]+)\/([^/]+)$/);
  if (ssh && trimmed.includes('@')) return { owner: ssh[1], repo: ssh[2] };
  return null;
}

function originRemote(cwd) {
  const result = git(['remote', 'get-url', 'origin'], { cwd });
  if (result.status !== 0) return null;
  return String(result.stdout).trim();
}

function remotesMatch(remote, owner, repo) {
  const parsed = parseRemoteUrl(remote);
  if (!parsed) return false;
  return parsed.owner.toLowerCase() === String(owner).toLowerCase()
    && parsed.repo.toLowerCase() === String(repo).toLowerCase();
}

function detectRepoFromCwd(cwd) {
  if (!isGitRepo(cwd)) return null;
  const remote = originRemote(cwd);
  return parseRemoteUrl(remote);
}

function mergeBase(base, head, cwd) {
  const result = git(['merge-base', base, head], { cwd });
  if (result.status !== 0) return revParse(base, cwd);
  return String(result.stdout).trim();
}

function addWorktree(dir, sha, cwd) {
  gitOk(['worktree', 'add', '--detach', dir, sha], { cwd });
}

function removeWorktree(dir, cwd) {
  git(['worktree', 'remove', '--force', dir], { cwd });
  git(['worktree', 'prune'], { cwd });
}

function ensureCommit(sha, cwd) {
  const result = git(['cat-file', '-e', `${sha}^{commit}`], { cwd });
  if (result.status !== 0) fail(`git commit not found: ${sha}`);
}

module.exports = {
  git,
  gitOk,
  isGitRepo,
  revParse,
  currentHead,
  parseRemoteUrl,
  originRemote,
  remotesMatch,
  detectRepoFromCwd,
  mergeBase,
  addWorktree,
  removeWorktree,
  ensureCommit,
};
