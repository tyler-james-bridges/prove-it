'use strict';

const { parseArgs } = require('./parse');
const { printHelp } = require('./help');
const { fail } = require('./errors');
const { runContext } = require('./context');
const { runRun } = require('./run');
const { runVerify } = require('./verify');
const { runPost } = require('./post');
const { runLintDraft } = require('./lint-draft');

async function main(argv) {
  if (!argv.length || argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    printHelp('main');
    return 0;
  }

  const command = argv[0];
  const parsed = parseArgs(argv.slice(1));
  const { flags, positional, rest } = parsed;

  if (flags.help || flags.h) {
    printHelp(command);
    return 0;
  }

  switch (command) {
    case 'context': {
      const ref = positional[0];
      if (!ref) fail('context requires a PR reference', 2);
      runContext(ref, {
        repo: flags.repo,
        json: Boolean(flags.json),
        cwd: flags.cwd || process.cwd(),
      });
      return 0;
    }
    case 'run': {
      const commandArgv = rest.length ? rest : positional;
      runRun({
        mode: flags.mode || 'head-passes',
        base: flags.base,
        head: flags.head,
        pr: flags.pr,
        repo: flags.repo,
        out: flags.out,
        cwd: flags.cwd || process.cwd(),
        timeout: flags.timeout,
        command: commandArgv,
      });
      return 0;
    }
    case 'verify': {
      const manifest = positional[0] || flags.manifest;
      runVerify(manifest, {
        pr: flags.pr,
        ref: flags.ref,
        repo: flags.repo,
        cwd: flags.cwd || process.cwd(),
      });
      return 0;
    }
    case 'post': {
      runPost({
        pr: flags.pr,
        draft: flags.draft,
        body: flags.body,
        manifest: flags.manifest,
        type: flags.type,
        repo: flags.repo,
        cwd: flags.cwd || process.cwd(),
      });
      return 0;
    }
    case 'lint-draft': {
      const file = positional[0] || flags.draft;
      runLintDraft(file, { manifestPath: flags.manifest });
      return 0;
    }
    default:
      fail(`unknown command: ${command}`, 2);
  }
}

module.exports = { main };
