'use strict';

const fs = require('fs');
const path = require('path');
const { ghJson, ghApiJson, currentLogin } = require('./gh');
const { parsePrRef, repoSlug } = require('./parse');
const {
  isGitRepo,
  originRemote,
  remotesMatch,
  parseRemoteUrl,
  detectRepoFromCwd,
} = require('./git');
const { fail } = require('./errors');

const FAILING_CONCLUSIONS = new Set([
  'FAILURE',
  'ERROR',
  'TIMED_OUT',
  'STARTUP_FAILURE',
]);

const FILE_PAGE_CAP = 3000;
const TOOLCHAIN_FILES = [
  '.nvmrc',
  '.node-version',
  '.tool-versions',
  '.ruby-version',
  '.python-version',
  'mise.toml',
  '.mise.toml',
  'go.mod',
  'Cargo.toml',
  'pyproject.toml',
  'Gemfile',
  'package.json',
  'Makefile',
  'docker-compose.yml',
  'compose.yml',
  'Dockerfile',
];

function classifyAuthor(author, me) {
  const login = (author && (author.login || author.name)) || '';
  if (me && login && login.toLowerCase() === String(me).toLowerCase()) return 'mine';
  const isBot = Boolean(
    (author && (author.is_bot || author.isBot))
    || (author && author.type === 'Bot')
    || /\[bot\]$/i.test(login)
    || /^(dependabot|renovate|github-actions|cursor|copilot)$/i.test(login)
  );
  if (isBot) return 'bot';
  return 'other';
}

function checkName(check) {
  return check.name || check.context || check.workflowName || 'unknown';
}

function checkConclusion(check) {
  return String(check.conclusion || check.state || check.status || '').toUpperCase();
}

function summarizeChecks(rollup) {
  const checks = Array.isArray(rollup) ? rollup : [];
  const counts = {};
  const failing = [];
  const cancelled = [];
  const actionRequired = [];
  for (const check of checks) {
    const conclusion = checkConclusion(check) || 'UNKNOWN';
    counts[conclusion] = (counts[conclusion] || 0) + 1;
    const name = checkName(check);
    if (FAILING_CONCLUSIONS.has(conclusion)) failing.push({ name, conclusion });
    if (conclusion === 'CANCELLED') cancelled.push(name);
    if (conclusion === 'ACTION_REQUIRED') actionRequired.push(name);
  }
  return {
    counts,
    failing,
    cancelled,
    actionRequired,
    cancelledCount: cancelled.length,
    actionRequiredCount: actionRequired.length,
  };
}

function flattenFilePages(pages) {
  if (!pages) return [];
  if (Array.isArray(pages) && pages.length && Array.isArray(pages[0])) {
    return pages.flat();
  }
  if (Array.isArray(pages)) return pages;
  return [];
}

function fetchPrFiles(owner, repo, number, options = {}) {
  const pages = ghApiJson(`repos/${owner}/${repo}/pulls/${number}/files?per_page=100`, {
    ...options,
    paginate: true,
    slurp: true,
  });
  const files = flattenFilePages(pages).map((file) => ({
    path: file.filename || file.path,
    additions: file.additions || 0,
    deletions: file.deletions || 0,
    status: file.status || '',
  }));
  const truncated = files.length >= FILE_PAGE_CAP;
  return { files, truncated, cap: FILE_PAGE_CAP };
}

function inspectLocalCheckout(owner, repo, cwd) {
  if (!isGitRepo(cwd)) {
    return { present: false, matched: false, reason: 'not a git checkout' };
  }
  const remote = originRemote(cwd);
  if (!remote) {
    return {
      present: true,
      matched: false,
      path: cwd,
      remote: null,
      reason: 'no origin remote',
    };
  }
  const parsed = parseRemoteUrl(remote);
  const matched = remotesMatch(remote, owner, repo);
  if (!matched) {
    const got = parsed ? `${parsed.owner}/${parsed.repo}` : remote;
    return {
      present: true,
      matched: false,
      path: cwd,
      remote,
      parsed,
      reason: `origin ${got} does not match ${owner}/${repo}`,
    };
  }
  return {
    present: true,
    matched: true,
    path: cwd,
    remote,
    parsed,
  };
}

function listToolchain(cwd) {
  return TOOLCHAIN_FILES.filter((name) => fs.existsSync(path.join(cwd, name)));
}

function likelyScripts(cwd) {
  const pkgPath = path.join(cwd, 'package.json');
  if (!fs.existsSync(pkgPath)) return [];
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const scripts = pkg.scripts || {};
    return Object.entries(scripts)
      .filter(([key]) => /^(test|lint|typecheck|build|dev|start|e2e)/.test(key))
      .slice(0, 8)
      .map(([key, value]) => ({ key, value }));
  } catch {
    return [];
  }
}

function latestReviews(reviews) {
  const list = Array.isArray(reviews) ? reviews : [];
  const byAuthor = new Map();
  for (const review of list) {
    const login = review.author && review.author.login ? review.author.login : 'unknown';
    byAuthor.set(login, review.state);
  }
  return [...byAuthor.entries()].map(([login, state]) => `${login}=${state}`);
}

function gatherContext(ref, options = {}) {
  const cwd = options.cwd || process.cwd();
  const fallbackRepo = options.repo
    || (detectRepoFromCwd(cwd) ? repoSlug(detectRepoFromCwd(cwd).owner, detectRepoFromCwd(cwd).repo) : '');
  const parsed = parsePrRef(ref, fallbackRepo);
  const slug = repoSlug(parsed.owner, parsed.repo);
  const pr = ghJson([
    'pr', 'view', String(parsed.number), '-R', slug,
    '--json',
    'title,author,state,isDraft,reviewDecision,reviews,headRefOid,baseRefName,baseRefOid,mergeStateStatus,additions,deletions,changedFiles,statusCheckRollup,url,comments',
  ], options);
  if (!pr) fail(`could not load PR ${slug}#${parsed.number}`);

  const me = currentLogin(options);
  const authorLogin = pr.author && pr.author.login ? pr.author.login : '';
  const classification = classifyAuthor(pr.author || {}, me);
  const checks = summarizeChecks(pr.statusCheckRollup);
  const fileInfo = fetchPrFiles(parsed.owner, parsed.repo, parsed.number, options);
  const checkout = inspectLocalCheckout(parsed.owner, parsed.repo, cwd);

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    slug,
    number: parsed.number,
    url: pr.url,
    title: pr.title,
    state: pr.state,
    isDraft: Boolean(pr.isDraft),
    reviewDecision: pr.reviewDecision || null,
    mergeStateStatus: pr.mergeStateStatus || null,
    additions: pr.additions,
    deletions: pr.deletions,
    headSha: pr.headRefOid,
    baseRef: pr.baseRefName,
    baseSha: pr.baseRefOid || null,
    author: authorLogin,
    authorClassification: classification,
    currentUser: me || null,
    reviews: latestReviews(pr.reviews),
    comments: Array.isArray(pr.comments) ? pr.comments.length : 0,
    checks,
    files: fileInfo.files,
    filesTruncated: fileInfo.truncated,
    filesCap: fileInfo.cap,
    changedFiles: pr.changedFiles != null ? pr.changedFiles : fileInfo.files.length,
    checkout,
    toolchain: checkout.matched ? listToolchain(cwd) : [],
    scripts: checkout.matched ? likelyScripts(cwd) : [],
  };
}

function formatContext(ctx) {
  const lines = [];
  lines.push(`== ${ctx.url}`);
  lines.push(ctx.title);
  lines.push(
    `author ${ctx.author} · classification ${ctx.authorClassification} · ${ctx.state}`
    + `${ctx.isDraft ? ' (draft)' : ''} · decision ${ctx.reviewDecision || 'none'}`
    + ` · merge ${ctx.mergeStateStatus || 'unknown'} · +${ctx.additions}/-${ctx.deletions}`
  );
  lines.push(`head ${(ctx.headSha || '').slice(0, 12)} · base ${ctx.baseRef}`);
  lines.push(`reviews: ${ctx.reviews.length ? ctx.reviews.join(', ') : 'none'}`);
  const countBits = Object.entries(ctx.checks.counts).map(([k, v]) => `${k}×${v}`);
  lines.push(`checks: ${countBits.length ? countBits.join(' ') : 'none'}`);
  if (ctx.checks.failing.length) {
    lines.push(`failing: ${ctx.checks.failing.map((c) => `${c.name} (${c.conclusion})`).join(', ')}`);
  } else {
    lines.push('failing: none');
  }
  lines.push(`cancelled: ${ctx.checks.cancelledCount}${ctx.checks.cancelled.length ? ` (${ctx.checks.cancelled.join(', ')})` : ''}`);
  lines.push(`action_required: ${ctx.checks.actionRequiredCount}${ctx.checks.actionRequired.length ? ` (${ctx.checks.actionRequired.join(', ')})` : ''}`);

  if (ctx.filesTruncated) {
    lines.push(`files (${ctx.files.length}): truncated: GitHub caps pull request file lists at ${ctx.filesCap}`);
  } else {
    lines.push(`files (${ctx.files.length}):`);
  }
  for (const file of ctx.files) {
    lines.push(`  ${file.path} +${file.additions}/-${file.deletions}`);
  }

  lines.push('');
  if (ctx.checkout.matched) {
    lines.push(`local checkout: ${ctx.checkout.path}`);
    lines.push(`toolchain: ${ctx.toolchain.join(' ') || '(none found)'}`);
    if (ctx.scripts.length) {
      lines.push('package.json scripts:');
      for (const script of ctx.scripts) {
        lines.push(`  npm run ${script.key}: ${script.value}`);
      }
    }
  } else if (ctx.checkout.present) {
    lines.push(`local checkout: rejected (${ctx.checkout.reason})`);
  } else {
    lines.push(`local checkout: none (${ctx.checkout.reason})`);
  }
  return `${lines.join('\n')}\n`;
}

function runContext(ref, options = {}) {
  const ctx = gatherContext(ref, options);
  if (options.json) {
    process.stdout.write(`${JSON.stringify(ctx, null, 2)}\n`);
  } else {
    process.stdout.write(formatContext(ctx));
  }
  return ctx;
}

module.exports = {
  FAILING_CONCLUSIONS,
  classifyAuthor,
  summarizeChecks,
  inspectLocalCheckout,
  gatherContext,
  formatContext,
  runContext,
  fetchPrFiles,
};
