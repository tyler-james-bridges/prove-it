'use strict';

/**
 * Canonical markdown/text form used for draft matching and post readback.
 * Exact equality after this transform is required; prefix checks are not used.
 */
function normalizeBody(text) {
  if (text == null) return '';
  return String(text)
    .normalize('NFC')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '');
}

function bodiesMatch(a, b) {
  return normalizeBody(a) === normalizeBody(b);
}

module.exports = { normalizeBody, bodiesMatch };
