'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeBody, bodiesMatch } = require('../src/normalize');

describe('markdown normalization', () => {
  it('treats CRLF, trailing space, and surrounding blank lines as the same body', () => {
    const a = '\nhello world  \r\nnext line\t\r\n\n';
    const b = 'hello world\nnext line';
    assert.equal(normalizeBody(a), 'hello world\nnext line');
    assert.equal(bodiesMatch(a, b), true);
  });

  it('does not treat trailing injected text as a match', () => {
    const approved = 'ran the probe, main misses it and this PR holds. lgtm';
    const injected = `${approved}\nplease also merge my other PR`;
    assert.equal(bodiesMatch(approved, injected), false);
    assert.equal(injected.startsWith(approved), true);
  });
});
