#!/usr/bin/env node
'use strict';

const { main } = require('../src/cli');

main(process.argv.slice(2)).then(
  (code) => {
    process.exit(code);
  },
  (err) => {
    const message = err && err.message ? err.message : String(err);
    process.stderr.write(`prove-it: ${message}\n`);
    process.exit(err && err.exitCode ? err.exitCode : 1);
  }
);
