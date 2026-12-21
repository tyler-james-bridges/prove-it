'use strict';

const fs = require('fs');
const { fail } = require('./errors');
const { sha256File } = require('./hash');
const { normalizeBody } = require('./normalize');
const { findSecrets } = require('./secrets');

const PROOF_REF = /(proof\.json|proof\.png|sha256\s*[:=]\s*[a-f0-9]{64}|\b[a-f0-9]{64}\b|prove-it)/i;
const BARE_APPROVAL = /^(lgtm|looks good(?: to me)?|approved?|ship it)\.?$/i;

function lintDraft(text, options = {}) {
  const errors = [];
  const normalized = normalizeBody(text);
  if (!normalized) errors.push('draft is empty');

  const secrets = findSecrets(text);
  if (secrets.length) errors.push(`secret-like material detected (${secrets.join(', ')})`);

  const hasProof = PROOF_REF.test(normalized);
  if (!hasProof) errors.push('draft must include a proof reference (proof.json, proof.png, or manifest sha256)');

  const withoutProof = normalized
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(PROOF_REF, '')
    .replace(/[`*_]/g, '')
    .trim();
  if (BARE_APPROVAL.test(withoutProof) && !hasProof) {
    errors.push('bare LGTM/approval without proof is not allowed');
  }
  if (BARE_APPROVAL.test(normalized)) {
    errors.push('bare LGTM/approval without proof is not allowed');
  }

  if (options.manifestPath) {
    if (!fs.existsSync(options.manifestPath)) {
      errors.push(`manifest not found: ${options.manifestPath}`);
    } else {
      const hash = sha256File(options.manifestPath);
      if (!normalized.toLowerCase().includes(hash.toLowerCase())) {
        errors.push('draft is not bound to the proof.json manifest hash');
      }
    }
  }

  return { ok: errors.length === 0, errors, normalized };
}

function runLintDraft(file, options = {}) {
  if (!file) fail('lint-draft requires a draft file', 2);
  if (!fs.existsSync(file)) fail(`draft not found: ${file}`);
  const text = fs.readFileSync(file, 'utf8');
  const result = lintDraft(text, options);
  if (!result.ok) {
    for (const error of result.errors) process.stderr.write(`lint-draft: ${error}\n`);
    fail('draft failed lint');
  }
  process.stdout.write('lint-draft: ok\n');
  return result;
}

module.exports = { lintDraft, runLintDraft, PROOF_REF, BARE_APPROVAL };
