'use strict';

class ProveItError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'ProveItError';
    this.exitCode = exitCode;
  }
}

function fail(message, exitCode = 1) {
  throw new ProveItError(message, exitCode);
}

module.exports = { ProveItError, fail };
