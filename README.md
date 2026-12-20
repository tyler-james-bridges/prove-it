# prove-it

CI-native PR proof harness: commit-bound `proof.json` manifests, headless terminal PNGs, verified `gh api` posting, and a harness-neutral agent skill.

Linux and macOS. Runtime needs Node 18+, `git`, and `gh`. No Ghostty, Swift, display server, or Chrome CDP.

## CLI

```sh
npm install -g .
prove-it --help
```

```sh
prove-it context owner/repo#123
prove-it run --mode base-fails-head-passes --base origin/main -- ./probe.sh
prove-it verify .prove-it/proof.json --ref HEAD
prove-it lint-draft draft.md --manifest .prove-it/proof.json
prove-it post --pr 123 --draft draft.md --manifest .prove-it/proof.json --type comment
```

`context` prints author classification (`mine | bot | other`), every failing check including `STARTUP_FAILURE`, `CANCELLED` / `ACTION_REQUIRED` counts, and the full file list (or an explicit truncation line). A local checkout is reported only when `origin` matches both the PR owner and repo.

`run` executes the command on head and, in `base-fails-head-passes` mode, on the merge-base. It writes `.prove-it/proof.json`, captured stdout/stderr, `transcript.txt`, and `proof.png`.

`verify` recomputes artifact SHA-256 hashes and, with `--pr` or `--ref`, fails if `headSha` is stale.

`post` refuses an empty body, a body that is not an exact normalized match of the approved draft, a draft that is not bound to the `proof.json` hash, a missing `--type`, and secret-like material. After `gh api` posts or updates, it reads the comment or review back and exits non-zero if the body or review type did not land.

`lint-draft` rejects empty drafts, bare LGTM without proof, and drafts with no proof reference.

## proof.json

```json
{
  "schemaVersion": 1,
  "repo": "owner/repo",
  "pr": 123,
  "baseSha": "…",
  "headSha": "…",
  "mode": "head-passes",
  "command": "./probe.sh",
  "results": {
    "head": { "exitCode": 0, "stdoutSha256": "…", "stderrSha256": "…" }
  },
  "stdoutSha256": "…",
  "stderrSha256": "…",
  "artifacts": [{ "path": "proof.png", "sha256": "…" }],
  "timestamp": "2026-12-20T00:00:00.000Z",
  "verdict": "pass"
}
```

`mode` is `head-passes` or `base-fails-head-passes`. Artifact paths are relative to the manifest directory.

## GitHub Action

```yaml
- uses: tyler-james-bridges/prove-it@v1
  with:
    command: ./probe.sh
    mode: head-passes
```

The Action runs on Linux, uploads `proof.json` and `proof.png`, and posts or updates a commit-bound status comment. It does not approve the PR. Check out the pull request head SHA (`github.event.pull_request.head.sha`), not the merge commit; the Action also fetches that head and refuses to post if `proof.json` is bound to a different SHA.

This repo's `.github/workflows/ci.yml` runs the test suite and dogfoods `prove-it run` + `prove-it verify`.

## Skill

Copy `SKILL.md` into the harness skill directory:

| Harness | Path |
|---|---|
| Cursor | `.cursor/skills/prove-it/SKILL.md` |
| Claude Code | `.claude/skills/prove-it/SKILL.md` |
| OpenCode | `.opencode/skills/prove-it/SKILL.md` |

The skill keeps judgment calls only: what to prove, the fallback ladder (levels 3–5 are not proof), fair timing, novelty vs existing comments, and review voice. Command syntax lives in `prove-it --help`.

## Tests

```sh
npm test
```
