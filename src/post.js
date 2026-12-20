'use strict';

const fs = require('fs');
const { fail } = require('./errors');
const { sha256File } = require('./hash');
const { bodiesMatch, normalizeBody } = require('./normalize');
const { assertNoSecrets } = require('./secrets');
const { lintDraft } = require('./lint-draft');
const { loadManifest, verifyArtifacts, artifactPath } = require('./manifest');
const { ghApiJson } = require('./gh');
const { detectRepoFromCwd } = require('./git');
const { repoSlug } = require('./parse');

const REVIEW_TYPES = {
  comment: { kind: 'comment', event: null, state: null },
  approve: { kind: 'review', event: 'APPROVE', state: 'APPROVED' },
  'request-changes': { kind: 'review', event: 'REQUEST_CHANGES', state: 'CHANGES_REQUESTED' },
};

const MARKER = '<!-- prove-it -->';

function resolveRepo(options) {
  if (options.repo) return options.repo;
  const detected = detectRepoFromCwd(options.cwd || process.cwd());
  if (detected) return repoSlug(detected.owner, detected.repo);
  fail('post requires --repo owner/repo or a matching local checkout');
}

function readRequired(filePath, label) {
  if (!filePath) fail(`post requires --${label}`, 2);
  if (!fs.existsSync(filePath)) fail(`${label} not found: ${filePath}`);
  return fs.readFileSync(filePath, 'utf8');
}

function proofTextFromManifest(manifestPath, manifest) {
  const chunks = [];
  for (const artifact of manifest.artifacts || []) {
    const filePath = artifactPath(manifestPath, artifact);
    if (!fs.existsSync(filePath)) continue;
    if (/\.(png|jpg|jpeg|gif|webp)$/i.test(filePath)) continue;
    chunks.push(fs.readFileSync(filePath, 'utf8'));
  }
  return chunks.join('\n');
}

function assertExactDraftMatch(approvedDraft, body) {
  if (!bodiesMatch(approvedDraft, body)) {
    fail('posted body does not exactly match the approved draft (normalized)');
  }
}

function assertManifestBinding(body, manifestPath) {
  const hash = sha256File(manifestPath);
  if (!normalizeBody(body).toLowerCase().includes(hash.toLowerCase())) {
    fail('draft is not bound to the proof.json manifest hash');
  }
  return hash;
}

function parseReviewType(type) {
  if (!type || type === true) fail('post requires explicit --type comment|approve|request-changes', 2);
  const normalized = String(type).trim().toLowerCase().replace(/_/g, '-');
  if (!REVIEW_TYPES[normalized]) {
    fail(`invalid review type: ${type} (expected comment | approve | request-changes)`, 2);
  }
  return normalized;
}

function findExistingComment(repo, pr, options = {}) {
  const comments = ghApiJson(`repos/${repo}/issues/${pr}/comments?per_page=100`, {
    ...options,
    paginate: true,
    slurp: true,
  });
  const flat = Array.isArray(comments) && comments.length && Array.isArray(comments[0])
    ? comments.flat()
    : (comments || []);
  return flat.find((comment) => String(comment.body || '').includes(MARKER)) || null;
}

function postComment(repo, pr, body, options = {}) {
  const existing = findExistingComment(repo, pr, options);
  const payload = JSON.stringify({ body });
  if (existing) {
    return ghApiJson(`repos/${repo}/issues/comments/${existing.id}`, {
      ...options,
      method: 'PATCH',
      input: payload,
    });
  }
  return ghApiJson(`repos/${repo}/issues/${pr}/comments`, {
    ...options,
    method: 'POST',
    input: payload,
  });
}

function postReview(repo, pr, body, event, commitId, options = {}) {
  const payload = JSON.stringify({
    body,
    event,
    commit_id: commitId,
  });
  return ghApiJson(`repos/${repo}/pulls/${pr}/reviews`, {
    ...options,
    method: 'POST',
    input: payload,
  });
}

function readbackComment(repo, commentId, options = {}) {
  return ghApiJson(`repos/${repo}/issues/comments/${commentId}`, options);
}

function readbackReview(repo, pr, reviewId, options = {}) {
  return ghApiJson(`repos/${repo}/pulls/${pr}/reviews/${reviewId}`, options);
}

function verifyReadback(kind, posted, expectedBody, expectedType) {
  if (!posted || !posted.id) fail('post readback failed: GitHub returned no id');
  const body = posted.body;
  if (body == null || normalizeBody(body) === '') {
    fail('post readback failed: empty body');
  }
  if (!bodiesMatch(expectedBody, body)) {
    fail('post readback failed: posted body does not match the approved draft');
  }
  if (kind === 'review') {
    const want = REVIEW_TYPES[expectedType].state;
    if (String(posted.state || '').toUpperCase() !== want) {
      fail(`post readback failed: review type mismatch (wanted ${want}, got ${posted.state})`);
    }
  }
}

function ensureMarkerAndHash(body, manifestHash) {
  let next = body;
  if (!next.includes(MARKER)) next = `${next.replace(/\s*$/, '')}\n\n${MARKER}\n`;
  if (!normalizeBody(next).toLowerCase().includes(manifestHash.toLowerCase())) {
    fail('draft is not bound to the proof.json manifest hash');
  }
  return next;
}

function postProof(options = {}) {
  const type = parseReviewType(options.type);
  const repo = resolveRepo(options);
  const pr = Number(options.pr);
  if (!pr) fail('post requires --pr', 2);

  const draft = readRequired(options.draft, 'draft');
  const bodySource = options.body ? readRequired(options.body, 'body') : draft;
  const manifestPath = options.manifest;
  if (!manifestPath) fail('post requires --manifest', 2);

  if (!normalizeBody(draft)) fail('refusing to post an empty body');
  if (!normalizeBody(bodySource)) fail('refusing to post an empty body');

  assertExactDraftMatch(draft, bodySource);

  const lint = lintDraft(draft, { manifestPath });
  if (!lint.ok) fail(`draft failed lint: ${lint.errors.join('; ')}`);

  const manifest = loadManifest(manifestPath);
  const artifactErrors = verifyArtifacts(manifestPath, manifest);
  if (artifactErrors.length) fail(`manifest failed verification: ${artifactErrors.join('; ')}`);

  const manifestHash = assertManifestBinding(draft, manifestPath);
  const proofText = proofTextFromManifest(manifestPath, manifest);
  try {
    assertNoSecrets(draft, 'draft body');
    assertNoSecrets(bodySource, 'post body');
    assertNoSecrets(proofText, 'proof text');
  } catch (err) {
    fail(err.message);
  }

  const body = ensureMarkerAndHash(draft, manifestHash);

  const spec = REVIEW_TYPES[type];
  let posted;
  if (spec.kind === 'comment') {
    posted = postComment(repo, pr, body, options);
    const read = posted && posted.id ? readbackComment(repo, posted.id, options) : null;
    if (!read) fail('post readback failed: comment missing after post');
    verifyReadback('comment', read, body, type);
    process.stdout.write(`post: comment ${read.id} ${read.html_url || ''}\n`);
    return { type, posted: read, body, manifestHash };
  }

  posted = postReview(repo, pr, body, spec.event, manifest.headSha, options);
  const read = posted && posted.id ? readbackReview(repo, pr, posted.id, options) : null;
  if (!read) fail('post readback failed: review missing after post');
  verifyReadback('review', read, body, type);
  process.stdout.write(`post: review ${read.id} ${read.state}\n`);
  return { type, posted: read, body, manifestHash };
}

function runPost(options = {}) {
  return postProof(options);
}

module.exports = {
  REVIEW_TYPES,
  MARKER,
  parseReviewType,
  assertExactDraftMatch,
  postProof,
  runPost,
  verifyReadback,
};
