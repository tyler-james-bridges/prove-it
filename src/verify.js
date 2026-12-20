'use strict';

const { ghJson } = require('./gh');
const { currentHead, revParse, detectRepoFromCwd } = require('./git');
const { loadManifest, verifyArtifacts } = require('./manifest');
const { fail } = require('./errors');
const { repoSlug } = require('./parse');

function currentPrHead(repo, pr, options = {}) {
  const data = ghJson(['pr', 'view', String(pr), '-R', repo, '--json', 'headRefOid'], options);
  if (!data || !data.headRefOid) fail(`could not read head SHA for ${repo}#${pr}`);
  return data.headRefOid;
}

function verifyManifest(manifestPath, options = {}) {
  const manifest = loadManifest(manifestPath);
  const errors = verifyArtifacts(manifestPath, manifest);

  if (options.pr) {
    const repo = options.repo || manifest.repo;
    if (!repo) fail('verify --pr requires a repo slug');
    const liveHead = currentPrHead(repo, options.pr, options);
    if (liveHead !== manifest.headSha) {
      errors.push(`stale head: manifest ${manifest.headSha} != PR head ${liveHead}`);
    }
  }

  if (options.ref) {
    const cwd = options.cwd || process.cwd();
    const liveHead = options.ref === 'HEAD' ? currentHead(cwd) : revParse(options.ref, cwd);
    if (liveHead !== manifest.headSha) {
      errors.push(`stale head: manifest ${manifest.headSha} != ${options.ref} ${liveHead}`);
    }
  }

  return { ok: errors.length === 0, errors, manifest };
}

function runVerify(manifestPath, options = {}) {
  if (!manifestPath) fail('verify requires a manifest path', 2);
  const cwd = options.cwd || process.cwd();
  let repo = options.repo;
  if (!repo) {
    const detected = detectRepoFromCwd(cwd);
    if (detected) repo = repoSlug(detected.owner, detected.repo);
  }
  const result = verifyManifest(manifestPath, { ...options, repo, cwd });
  if (!result.ok) {
    for (const error of result.errors) process.stderr.write(`verify: ${error}\n`);
    fail('proof verification failed');
  }
  process.stdout.write(`verify: ok ${result.manifest.headSha} ${result.manifest.verdict}\n`);
  return result;
}

module.exports = { verifyManifest, runVerify, currentPrHead };
