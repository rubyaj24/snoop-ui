# Release plan: 0.6.4 to 0.8

Status as of 2026-12-29, after 0.6.3 was published. This plan lists what is
missing against [AGENTS.md](../AGENTS.md) and the [handbook](../handbook.md), and
orders it into releases. Each item names the evidence, the change, and the check
that proves it done.

Item IDs (G = gates, C = compatibility, F = fixes, P = product, H =
housekeeping) are stable, so commits and changesets can reference them.

## Summary

| Release | Theme                               | Items                   | Branch              |
| ------- | ----------------------------------- | ----------------------- | ------------------- |
| 0.6.4   | Gates prove the claims; rule fixes  | G1–G5, C1–C2, F1–F6, H3 | `master`            |
| 0.6.5   | Support policy and Next.js range    | C3–C4, H1               | `master`            |
| 0.7.0   | Baseline, `snoop check`, write-back | P1–P3, H2               | `next` (alpha, pre) |
| 0.8.0   | Isolation hardening (CW-4)          | P4                      | `next`              |
| —       | Owner action, not code              | H4                      | —                   |

0.6.x stays on stable releases. 0.7 uses changesets pre mode on a `next` branch
and publishes alphas under the `next` dist-tag.

## 0.6.4 — gates and correctness

Goal: every gate AGENTS.md §11 lists runs in CI, the supported range is tested
at its endpoints, and the rules that report nothing or the wrong thing are fixed.

Order inside the release: G-items and C1–C2 first, so later fixes land on a CI
that would catch regressions. C1 is the most urgent: it can break `next build`
for users on a version the peer range claims.

### G1. Vite production-build safety

- Evidence: only Next has a production check (`scripts/check-next-production.mjs`).
  Nothing asserts that `vite build` output is free of Snoop code.
- Change: a script that runs `vite build` on `examples/demo-vite` and
  `examples/demo-legacy` and fails on `data-snoop-src`, the agent URL, or
  `@snoopui` code in `dist/`. Wire into `pnpm check` and CI.
- Done when: the check passes, and fails if `apply: 'serve'` is removed from the
  plugin (verified once by hand).

### G2. Performance budget

- Evidence: AGENTS.md §11 requires a 500-component synthetic project with first
  and incremental scan budgets. No such fixture or script exists.
- Change: generate the synthetic project in a temp dir at test time (not
  committed), time a cold scan and a one-file-changed scan, compare against
  recorded budgets. Budgets are set from measured CI values plus headroom.
- Done when: the job runs in CI and records both numbers; exceeding a budget
  fails it.
- Open decision: budget values, chosen after the first CI measurement.

### G3. publint per package

- Evidence: `pnpm check` runs `npx publint` at the workspace root, which lints the
  root manifest; all nine "exports field is ignored" warnings come from that.
- Change: run publint in each public package directory (`pnpm -r --filter` the
  seven public packages) with `--strict` once the real findings are fixed.
- Done when: each public package is linted and clean.

### G4. Wire `attw`

- Evidence: the `attw` script exists but is not in `pnpm check` or CI, which
  AGENTS.md §8 forbids.
- Change: run `attw --profile esm-only` per public package in CI (it packs, so it
  belongs next to `verify:pack`), or remove the script.
- Done when: CI runs it on all seven packages.

### G5. Compatibility leg of the CI matrix

- Evidence: every CI job uses Node 24. AGENTS.md §6 lists Node 22 as the
  compatibility leg.
- Change: a Node 22.18 job running `pnpm build`, `pnpm test`, `verify:pack` and
  the quickstart e2e.
- Done when: the job is green on `master`.

### C1. Next.js 16 production build

- Evidence: Next 16 is in the peer range (`^15.0.0 || ^16.0.0`) and untested.
  Next 16 builds with Turbopack by default, and the 0.6.3 production fix only
  hooks webpack. Not yet reproduced.
- Change: a CI job that installs `next@16` into a copy of `examples/demo-next`
  and runs `next:e2e`, `next:e2e:turbo` and `next:prod-check`. If the build
  fails, give the production path a Turbopack equivalent of the webpack stub.
- Done when: all three pass on Next 16, or Next 16 is removed from the peer range
  (that removal is C3's decision).

### C2. Replace `next lint` in demo-next

- Evidence: `next lint` prints a deprecation notice and is removed in Next 16.
- Change: lint demo-next with the ESLint CLI like the other packages.
- Done when: `pnpm lint` passes on Next 15 and Next 16.

### F1. `render/error` never fires

- Evidence: the rule and its docs exist, but no path delivers render errors to
  it.
- Change: reproduce with a component that throws, find where the agent should
  report the error, and make the rule fire. Positive and negative fixture.
- Done when: a throwing component in demo-vite shows a `render/error` finding in
  Quality.

### F2. `prop/missing-required` gives wrong results

- Change: reproduce against demo usage sites, fix, and add fixtures for
  defaulted props, spread props, and optional props.
- Done when: the demo shows only true missing-required findings.

### F3. `a11y/axe` on Next

- Evidence: axe-core is loaded only by the Vite adapter.
- Change: serve and load axe-core from the Next agent the same way.
- Done when: `/rules/a11y` in demo-next shows an `a11y/axe` finding for the
  selected element.

### F4. "App connected" counts every agent

- Evidence: the canvas preview frame's agent is counted as an app connection.
- Change: count only the app inspector's agent for that status.
- Done when: with only the canvas open, the status does not claim an app is
  connected. Covered by a client unit test.

### F5. `component/extract-candidate` stability

- Evidence: the fingerprint includes an ordinal that shifts when blocks are
  added; the candidate list has no cap; the manifest changes when the rule's
  thresholds change (AGENTS.md §9: manifest output is deterministic and rules
  are separate from it).
- Change: fingerprint on content, not position; cap the reported list; keep
  threshold-dependent filtering in the rule, not in the manifest.
- Done when: adding an unrelated block does not change existing fingerprints,
  and changing thresholds leaves `manifest.json` byte-identical (golden test).

### F6. Unresolved tsconfig `extends` is silent

- Change: emit a scan warning naming the tsconfig and the unresolved `extends`.
- Done when: a fixture with a bad `extends` produces the warning and the scan
  still completes.

### H3. `next-env.d.ts` churn

- Evidence: every Next build rewrites `examples/demo-next/next-env.d.ts`.
- Change: commit the regenerated form, or gitignore it as Next recommends.

### 0.6.4 exit check

`pnpm check` green locally and in CI, including the new G1–G5 and C1–C2 jobs;
changesets for user-facing fixes; root `CHANGELOG.md` updated.

## 0.6.5 — support policy

### C3. Decide the Next.js peer range

- Evidence: the top-level `turbopack` key arrived in Next 15.3, so 15.0–15.2 get
  no source tags under `next dev --turbo`.
- Open decision: `^15.3.0 || ^16.0.0` (if C1 is green) or `^15.3.0`. Narrowing a
  peer range breaks users outside it, so the changelog must say so.

### C4. "Supported versions" doc

- Change: a section in `docs/README.md` with a table of the tested versions
  (Node, React, Vite, Tailwind, Next) and the CI job that tests each. Versions in
  the peer range but not in the table are "expected to work, not tested".

### H1. Dev-dependency advisories

- Evidence: `pnpm audit` (dev included) reports 28 advisories through eslint
  (`cross-spawn`, `minimatch`), `@preact/preset-vite` (`domutils`, `css-what`),
  and `examples/demo-legacy` (Vite 6.3.1).
- Change: update or override the eslint and Preact chains. Keep demo-legacy on
  Vite 6.3.1, since it is the compatibility fixture; document why its advisories
  are accepted.
- Done when: `pnpm audit` shows only the documented demo-legacy entries.

## 0.7.0 — baseline, CLI, write-back

Prerelease line on the `next` branch.

### P1. Baseline

- Evidence: `baseline` is only a reserved config path; nothing reads it, and the
  rule docs now say so.
- Change: read `.snoop/baseline.json` (an array of fingerprints, schema in core),
  hide matching diagnostics in the dashboard and CLI, show a "N known" count.
- Done when: AGENTS.md §11 baseline gate passes: known issues hidden, new issues
  visible, fingerprints stable across line shifts.

### P2. `snoop check` and `--update-baseline`

- Change: `snoop check` exits non-zero when non-baselined diagnostics meet the
  configured severity; `snoop scan --update-baseline` writes the current
  fingerprints. Writes stay under `.snoop/`.

### P3. CW-2 source write-back

- Change: the safety rails from AGENTS.md §3.7 first (preview diff,
  byte-for-byte undo, stale-file refusal, dirty-git warning, dev-only), then
  write-back for static class names and props.
- Done when: each rail has a test that fails without it.
- This is the largest item in the plan; it gets its own design document before
  code.

### H2. Make axe-core optional

- Evidence: axe-core is 654 kB of the install.
- Change: optional peer; `a11y/axe` reports "not installed" with an install hint
  when absent.
- Changes install instructions, so it belongs on the 0.7 line.

## 0.8.0 — isolation hardening (CW-4)

### P4. Providers, fixtures, controls, gates

- Evidence: config has only a `providers` string.
- Change: provider and fixture config, responsive and theme controls on the
  canvas, Vite/Next parity tests for the canvas, and performance and bundle
  gates for the isolated canvas.

## Owner actions

### H4. Revoke `NPM_TOKEN`

Publishing uses OIDC. Delete the `NPM_TOKEN` repository secret and revoke the
token on npmjs.com.
