'use strict';

const fs = require('fs');
const path = require('path');
const { sha256File } = require('./hash');
const { fail } = require('./errors');

const SCHEMA_VERSION = 1;
const REQUIRED_FIELDS = [
  'schemaVersion',
  'repo',
  'pr',
  'baseSha',
  'headSha',
  'mode',
  'command',
  'results',
  'stdoutSha256',
  'stderrSha256',
  'artifacts',
  'timestamp',
  'verdict',
];

function loadManifest(manifestPath) {
  if (!fs.existsSync(manifestPath)) fail(`manifest not found: ${manifestPath}`);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    fail(`manifest is not valid JSON: ${err.message}`);
  }
  for (const field of REQUIRED_FIELDS) {
    if (!(field in data)) fail(`manifest missing field: ${field}`);
  }
  if (data.schemaVersion !== SCHEMA_VERSION) {
    fail(`unsupported schemaVersion ${data.schemaVersion}`);
  }
  if (!Array.isArray(data.artifacts)) fail('manifest artifacts must be an array');
  return data;
}

function artifactPath(manifestPath, artifact) {
  const rel = typeof artifact === 'string' ? artifact : artifact.path;
  if (!rel) fail('artifact is missing path');
  return path.isAbsolute(rel) ? rel : path.join(path.dirname(manifestPath), rel);
}

function verifyArtifacts(manifestPath, manifest) {
  const errors = [];
  for (const artifact of manifest.artifacts) {
    const filePath = artifactPath(manifestPath, artifact);
    const expected = typeof artifact === 'string' ? null : artifact.sha256;
    if (!expected) {
      errors.push(`artifact missing sha256: ${artifact.path || artifact}`);
      continue;
    }
    if (!fs.existsSync(filePath)) {
      errors.push(`artifact missing: ${filePath}`);
      continue;
    }
    const actual = sha256File(filePath);
    if (actual !== expected) {
      errors.push(`artifact hash mismatch: ${artifact.path} expected ${expected} got ${actual}`);
    }
  }
  return errors;
}

function writeManifest(manifestPath, manifest) {
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

module.exports = {
  SCHEMA_VERSION,
  REQUIRED_FIELDS,
  loadManifest,
  artifactPath,
  verifyArtifacts,
  writeManifest,
};
