'use strict';

const HELP = {
  main: `prove-it — CI-native PR proof harness

Usage:
  prove-it <command> [options]

Commands:
  context <pr>         Triage a PR: author class, checks, files, local checkout
  run                  Run a proof command on head (and optionally base)
  verify <manifest>    Verify artifact hashes and optional head SHA freshness
  post                 Post or update a verified PR comment/review
  lint-draft <file>    Mechanically check a review/proof draft

Run prove-it <command> --help for command options.
`,
  context: `prove-it context — gather PR triage info

Usage:
  prove-it context <pr-url | owner/repo#N | N> [--repo owner/repo] [--json] [--cwd DIR]

Prints review state, author classification (mine | bot | other), every failing
check including STARTUP_FAILURE, CANCELLED / ACTION_REQUIRED counts, the full
changed-file list (or an explicit truncation line), and the local checkout only
when its origin remote matches both the PR owner and repo.
`,
  run: `prove-it run — execute a proof command and write a commit-bound manifest

Usage:
  prove-it run [options] -- <command> [args...]

Options:
  --mode head-passes|base-fails-head-passes
  --base <ref>         Base ref (default: merge-base with origin default / --base)
  --head <ref>         Head ref (default: HEAD)
  --pr <n>             PR number recorded in the manifest
  --repo owner/repo    Repo slug recorded in the manifest
  --out <dir>          Output directory (default: .prove-it)
  --cwd <dir>          Git checkout to run in
  --timeout <ms>       Per-side command timeout

Writes proof.json, captured stdout/stderr, and a headless proof.png rendering
of the terminal transcript. Does not require a display, Ghostty, or Swift.
`,
  verify: `prove-it verify — check a proof manifest

Usage:
  prove-it verify <proof.json> [--pr N] [--ref REF] [--repo owner/repo] [--cwd DIR]

Recomputes SHA-256 hashes for every artifact listed in the manifest. When --pr
or --ref is given, also fails if proof.json headSha no longer matches that head.
`,
  post: `prove-it post — post or update a PR comment/review via gh api

Usage:
  prove-it post --pr N --draft FILE --manifest FILE --type comment|approve|request-changes
                [--body FILE] [--repo owner/repo] [--cwd DIR]

Refuses empty bodies, draft/body mismatches (exact normalized equality), missing
manifest-hash binding, invalid review types, and secret-like material. After
posting, reads the comment/review back through gh api and fails if it did not land.
`,
  'lint-draft': `prove-it lint-draft — mechanical draft checks

Usage:
  prove-it lint-draft <file> [--manifest FILE]

Rejects empty drafts, bare LGTM/approval with no proof reference, and drafts
that omit a proof.json / PNG / manifest-hash reference. When --manifest is set,
the draft must contain that file's SHA-256.
`,
};

function printHelp(topic) {
  const text = HELP[topic] || HELP.main;
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
}

module.exports = { printHelp, HELP };
