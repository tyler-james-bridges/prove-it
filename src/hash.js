'use strict';

const crypto = require('crypto');
const fs = require('fs');

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function sha256File(filePath) {
  return sha256(fs.readFileSync(filePath));
}

module.exports = { sha256, sha256File };
