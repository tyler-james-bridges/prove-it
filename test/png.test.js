'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { renderTerminalPng, isPng, readPngSize } = require('../src/png');
const { tmpDir } = require('./helpers');

describe('headless PNG generation', () => {
  it('renders terminal output to a valid non-empty PNG without a display', () => {
    const { png, width, height } = renderTerminalPng('prove-it proof\nhead abc\nverdict: pass\n');
    assert.equal(isPng(png), true);
    assert.ok(png.length > 100, `png too small: ${png.length}`);
    const size = readPngSize(png);
    assert.ok(size.width > 0 && size.height > 0);
    assert.equal(size.width, width);
    assert.equal(size.height, height);

    const out = path.join(tmpDir(), 'proof.png');
    fs.writeFileSync(out, png);
    const disk = fs.readFileSync(out);
    assert.equal(isPng(disk), true);
    assert.ok(disk.length > 0);
  });

  it('draws glyphs in left-to-right bit order', () => {
    const { png, width } = renderTerminalPng('L', { scale: 1, pad: 0, cols: 1 });
    assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
    const idatStart = png.indexOf(Buffer.from('IDAT')) + 4;
    const idatEnd = png.indexOf(Buffer.from('IEND')) - 4;
    const raw = zlib.inflateSync(png.subarray(idatStart, idatEnd));
    const stride = width * 4 + 1;
    // font8x8 'L' first row is 0x0F with bit 0 as the leftmost pixel.
    const left = raw[1];
    const right = raw[1 + 7 * 4];
    assert.ok(left > 100, `left pixel should be ink, got ${left}`);
    assert.ok(right < 40, `right pixel should be background, got ${right}`);
  });
});
