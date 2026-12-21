'use strict';

const PATTERNS = [
  { name: 'github-token', re: /\b(gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'aws-secret-key', re: /\baws(.{0,20})?(secret|access).{0,20}['\"][A-Za-z0-9/+=]{40}['\"]/i },
  { name: 'private-key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { name: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'openai-key', re: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { name: 'generic-bearer', re: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/ },
  { name: 'google-api-key', re: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
];

function findSecrets(text) {
  const source = String(text || '');
  const hits = [];
  for (const pattern of PATTERNS) {
    if (pattern.re.test(source)) hits.push(pattern.name);
  }
  return hits;
}

function assertNoSecrets(text, label) {
  const hits = findSecrets(text);
  if (hits.length) {
    const err = new Error(`${label} contains secret-like material (${hits.join(', ')}); refusing`);
    err.exitCode = 1;
    throw err;
  }
}

module.exports = { findSecrets, assertNoSecrets, PATTERNS };
