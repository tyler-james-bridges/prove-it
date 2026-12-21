---
name: prove-it
description: Prove a PR by running the change, comparing base vs head, and drafting a short human review. Use when asked to review, approve, or show proof for a PR or local branch.
---

Run `prove-it --help` (and `<command> --help`) before using a command. Help and code are the source of truth for flags.

Whose PR: `prove-it context` prints `classification mine | bot | other`. Own PR: no approval; put proof in the PR body. Bot or other: treat as someone else's.

Nothing posts without an explicit "send it" for that comment. Findings (bugs, nits, failing checks, stale tickets) stay in chat unless the user asks to include one short clause. Fake credentials only.

## Pick the proof

The proof is the behavior nobody has shown yet. Rerunning unit tests, lint, or typecheck is not proof. Repeating the author's demo is not proof. Prefer a skipped or optional test step from the PR.

Compare head against the merge-base, not the tip of main. If the branch is behind, also check the merge result.

| Change | Proof |
|---|---|
| UI | Before/after of the changed page; recording if the change is an interaction |
| API | Changed response on base vs head |
| CLI / library / harness | Same real inputs through base and head |
| CI / workflow | A real run of the thing the change is for |
| Docs with a number | The claim checked against the live data |

If that proof is out of reach, step down and stop at the first that works:

1. A stand-in for the missing piece, with the changed code still running for real
2. An environment the PR already has (staging, preview, device farm)
3. The CI run, linked
4. The code path, traced by hand
5. Nothing to run

For a behavior change, 3–5 are not proof. Say what you tried and why it fell short. The user decides whether that is enough.

## Run

Use the repo's toolchain and lockfile. Do not trust a dev `.env` or a database that may point at production.

A timing claim needs a fair race: alternate order, wait on the app's done signal, drop cold or contended runs. Four clean runs a side is enough when ranges do not overlap.

If both sides fail the same way, that is the environment. If base never ran, there is nothing to compare.

Read the PNG before attaching it. No secrets, no stray errors.

## Draft

One short clause: what you tried, what happened on base vs head, then the sign-off, then the proof. Lowercase, no em dashes, no bullet lists. Do not restate numbers the screenshot already shows. Do not echo the PR description.

Bare approval is never the draft. If it ran, the proof goes with it. If it did not, the draft says so.

Default sign-off: `lgtm`. Change requests: one reason per item, no softening.

Already approved by someone else is not a skip. Add only a proof or callout nobody has posted. If there is nothing new, skip.

Draft PRs, and PRs already owned by another reviewer in an active change-request loop: skip unless the user named that PR.

Failing checks: tell the user before drafting. Never approve over red without their call.
