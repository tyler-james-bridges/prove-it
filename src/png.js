'use strict';

const zlib = require('zlib');
const { FONT8X8 } = require('./font8x8');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const dest = y * (stride + 1);
    raw[dest] = 0;
    rgba.copy(raw, dest + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    PNG_SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function stripAnsi(text) {
  return String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');
}

function wrapLines(text, cols) {
  const lines = [];
  for (const raw of stripAnsi(text).split('\n')) {
    if (raw.length === 0) {
      lines.push('');
      continue;
    }
    for (let i = 0; i < raw.length; i += cols) {
      lines.push(raw.slice(i, i + cols));
    }
  }
  if (lines.length === 0) lines.push('');
  return lines;
}

function glyph(code) {
  if (code >= 0 && code < FONT8X8.length) return FONT8X8[code];
  return FONT8X8[0x3f];
}

function setPixel(rgba, width, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= width) return;
  const i = (y * width + x) * 4;
  if (i < 0 || i + 3 >= rgba.length) return;
  rgba[i] = r;
  rgba[i + 1] = g;
  rgba[i + 2] = b;
  rgba[i + 3] = a;
}

function drawGlyph(rgba, width, x0, y0, code, scale, color) {
  const bits = glyph(code);
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      if (((bits[row] >> col) & 1) === 0) continue;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          setPixel(rgba, width, x0 + col * scale + dx, y0 + row * scale + dy, color[0], color[1], color[2]);
        }
      }
    }
  }
}

function renderTerminalPng(text, options = {}) {
  const scale = options.scale || 2;
  const pad = options.pad == null ? 16 : options.pad;
  const cols = options.cols || 100;
  const maxRows = options.maxRows || 80;
  const bg = options.bg || [18, 18, 20];
  const fg = options.fg || [220, 222, 226];
  let lines = wrapLines(text, cols);
  let truncated = false;
  if (lines.length > maxRows) {
    lines = lines.slice(0, maxRows - 1);
    lines.push('… truncated …');
    truncated = true;
  }
  const cell = 8 * scale;
  const width = pad * 2 + cols * cell;
  const height = pad * 2 + lines.length * cell;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = bg[0];
    rgba[i * 4 + 1] = bg[1];
    rgba[i * 4 + 2] = bg[2];
    rgba[i * 4 + 3] = 255;
  }
  for (let row = 0; row < lines.length; row += 1) {
    const line = lines[row];
    for (let col = 0; col < line.length; col += 1) {
      drawGlyph(rgba, width, pad + col * cell, pad + row * cell, line.charCodeAt(col), scale, fg);
    }
  }
  const png = encodePng(width, height, rgba);
  return { png, width, height, truncated, lineCount: lines.length };
}

function isPng(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 24 && buf.subarray(0, 8).equals(PNG_SIG);
}

function readPngSize(buf) {
  if (!isPng(buf)) return null;
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

module.exports = {
  encodePng,
  renderTerminalPng,
  isPng,
  readPngSize,
  stripAnsi,
  PNG_SIG,
};
