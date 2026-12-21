'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('./exec');
const { fail } = require('./errors');
const { sha256, sha256File } = require('./hash');
const { renderTerminalPng } = require('./png');
const { writeManifest, SCHEMA_VERSION } = require('./manifest');
const {
  git,
  isGitRepo,
  currentHead,
  revParse,
  mergeBase,
  detectRepoFromCwd,
  addWorktree,
  removeWorktree,
  ensureCommit,
} = require('./git');
const { repoSlug } = require('./parse');

const MODES = new Set(['head-passes', 'base-fails-head-passes']);

function commandToString(command) {
  if (Array.isArray(command)) return command.map(shellQuote).join(' ');
  return String(command);
}

function shellQuote(value) {
  const s = String(value);
  if (/^[A-Za-z0-9_./:=+-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

function runProofCommand(command, options = {}) {
  const argv = Array.isArray(command) ? command : null;
  const started = Date.now();
  let result;
  if (argv && argv.length) {
    result = run(argv[0], argv.slice(1), {
      cwd: options.cwd,
      timeout: options.timeout,
      env: options.env || process.env,
    });
  } else {
    result = run(String(command), [], {
      cwd: options.cwd,
      timeout: options.timeout,
      env: options.env || process.env,
      shell: true,
    });
  }
  return {
    exitCode: result.status,
    stdout: String(result.stdout || ''),
    stderr: String(result.stderr || ''),
    timedOut: Boolean(result.timedOut),
    durationMs: Date.now() - started,
  };
}

function verdictFor(mode, results) {
  const headOk = results.head && results.head.exitCode === 0;
  if (mode === 'head-passes') return headOk ? 'pass' : 'fail';
  const baseFailed = results.base && results.base.exitCode !== 0;
  return baseFailed && headOk ? 'pass' : 'fail';
}

function defaultBaseRef(cwd) {
  const candidates = ['origin/main', 'origin/master', 'main', 'master'];
  for (const ref of candidates) {
    const parsed = git(['rev-parse', '--verify', ref], { cwd });
    if (parsed.status === 0) return ref;
  }
  fail('could not resolve a base ref; pass --base');
}

function resolveRepo(options, cwd) {
  if (options.repo) return options.repo;
  const detected = detectRepoFromCwd(cwd);
  if (detected) return repoSlug(detected.owner, detected.repo);
  return 'local/unknown';
}

function transcriptFor(manifestLike) {
  const lines = [];
  lines.push('prove-it proof');
  lines.push(`repo ${manifestLike.repo}  pr ${manifestLike.pr == null ? '-' : manifestLike.pr}`);
  lines.push(`head ${manifestLike.headSha}`);
  lines.push(`base ${manifestLike.baseSha}`);
  lines.push(`mode ${manifestLike.mode}`);
  lines.push(`command: ${manifestLike.command}`);
  lines.push('');
  for (const side of ['base', 'head']) {
    const result = manifestLike.results[side];
    if (!result) continue;
    lines.push(`--- ${side} (exit ${result.exitCode}) ---`);
    if (result.stdout) lines.push(result.stdout.replace(/\n$/, ''));
    if (result.stderr) {
      lines.push(`[stderr]`);
      lines.push(result.stderr.replace(/\n$/, ''));
    }
    lines.push('');
  }
  lines.push(`verdict: ${manifestLike.verdict}`);
  return `${lines.join('\n')}\n`;
}

function runProof(options = {}) {
  const cwd = options.cwd || process.cwd();
  if (!isGitRepo(cwd)) fail('prove-it run requires a git checkout');
  const mode = options.mode || 'head-passes';
  if (!MODES.has(mode)) fail(`unsupported mode: ${mode}`, 2);
  const command = options.command;
  if (!command || (Array.isArray(command) && command.length === 0)) {
    fail('prove-it run requires a command after --', 2);
  }

  const headSha = options.head ? revParse(options.head, cwd) : currentHead(cwd);
  ensureCommit(headSha, cwd);
  const baseRef = options.base || defaultBaseRef(cwd);
  const baseSha = mergeBase(baseRef, headSha, cwd);
  ensureCommit(baseSha, cwd);

  const outDir = path.resolve(cwd, options.out || '.prove-it');
  fs.mkdirSync(outDir, { recursive: true });

  const results = {};
  const timeout = options.timeout ? Number(options.timeout) : undefined;
  const repo = resolveRepo(options, cwd);
  const pr = options.pr != null && options.pr !== true ? Number(options.pr) : null;

  const headCwdNeeded = currentHead(cwd) !== headSha;
  let headWorktree = null;
  let baseWorktree = null;

  try {
    let headCwd = cwd;
    if (headCwdNeeded) {
      headWorktree = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-head-'));
      fs.rmdirSync(headWorktree);
      addWorktree(headWorktree, headSha, cwd);
      headCwd = headWorktree;
    }
    results.head = runProofCommand(command, { cwd: headCwd, timeout });

    if (mode === 'base-fails-head-passes') {
      baseWorktree = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-base-'));
      fs.rmdirSync(baseWorktree);
      addWorktree(baseWorktree, baseSha, cwd);
      results.base = runProofCommand(command, { cwd: baseWorktree, timeout });
    }
  } finally {
    if (headWorktree) removeWorktree(headWorktree, cwd);
    if (baseWorktree) removeWorktree(baseWorktree, cwd);
  }

  const verdict = verdictFor(mode, results);
  const commandString = commandToString(command);

  const headStdoutPath = path.join(outDir, 'head.stdout.txt');
  const headStderrPath = path.join(outDir, 'head.stderr.txt');
  fs.writeFileSync(headStdoutPath, results.head.stdout);
  fs.writeFileSync(headStderrPath, results.head.stderr);
  if (results.base) {
    fs.writeFileSync(path.join(outDir, 'base.stdout.txt'), results.base.stdout);
    fs.writeFileSync(path.join(outDir, 'base.stderr.txt'), results.base.stderr);
  }

  const draftManifest = {
    repo,
    pr,
    baseSha,
    headSha,
    mode,
    command: commandString,
    results: {
      head: {
        exitCode: results.head.exitCode,
        stdoutSha256: sha256(results.head.stdout),
        stderrSha256: sha256(results.head.stderr),
        timedOut: results.head.timedOut,
      },
    },
    verdict,
  };
  if (results.base) {
    draftManifest.results.base = {
      exitCode: results.base.exitCode,
      stdoutSha256: sha256(results.base.stdout),
      stderrSha256: sha256(results.base.stderr),
      timedOut: results.base.timedOut,
    };
  }

  const transcript = transcriptFor({
    ...draftManifest,
    results,
  });
  const transcriptPath = path.join(outDir, 'transcript.txt');
  fs.writeFileSync(transcriptPath, transcript);

  const rendered = renderTerminalPng(transcript);
  const pngPath = path.join(outDir, 'proof.png');
  fs.writeFileSync(pngPath, rendered.png);

  const artifactFiles = [
    'proof.png',
    'transcript.txt',
    'head.stdout.txt',
    'head.stderr.txt',
  ];
  if (results.base) artifactFiles.push('base.stdout.txt', 'base.stderr.txt');

  const artifacts = artifactFiles.map((name) => ({
    path: name,
    sha256: sha256File(path.join(outDir, name)),
  }));

  const combinedStdout = results.base
    ? `${results.base.stdout}\n${results.head.stdout}`
    : results.head.stdout;
  const combinedStderr = results.base
    ? `${results.base.stderr}\n${results.head.stderr}`
    : results.head.stderr;

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    repo,
    pr,
    baseSha,
    headSha,
    mode,
    command: commandString,
    results: draftManifest.results,
    stdoutSha256: sha256(combinedStdout),
    stderrSha256: sha256(combinedStderr),
    artifacts,
    timestamp: new Date().toISOString(),
    verdict,
  };

  const manifestPath = path.join(outDir, 'proof.json');
  writeManifest(manifestPath, manifest);

  return {
    manifest,
    manifestPath,
    pngPath,
    outDir,
    transcript,
  };
}

function runRun(options = {}) {
  const result = runProof(options);
  process.stdout.write(
    `run: ${result.manifest.verdict} head=${result.manifest.headSha.slice(0, 12)} manifest=${result.manifestPath} png=${result.pngPath}\n`
  );
  if (result.manifest.verdict !== 'pass' && options.strict !== false) {
    fail(`proof verdict is ${result.manifest.verdict}`);
  }
  return result;
}

module.exports = {
  MODES,
  runProof,
  runRun,
  runProofCommand,
  verdictFor,
  transcriptFor,
  commandToString,
};
