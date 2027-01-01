# Contributing to Snoop UI

Thank you for contributing! Snoop is a local-first, no-AI inspector for React apps.

## Developer Certificate of Origin (DCO)

We use the **Developer Certificate of Origin (DCO)** for all contributions. By submitting a pull request, you certify that you have the right to submit the work under the MIT License.

### DCO Sign-off

Add a `Signed-off-by` line to every commit:

```bash
git commit -s -m "your commit message"
```

This adds:

```
Signed-off-by: Your Name <your.email@example.com>
```

### What the DCO Means

By signing off, you certify that:

1. **You created the contribution** and have the right to submit it under the MIT License; OR
2. **The contribution is based on previous work** covered under an appropriate open source license and you have the right to submit it under the MIT License; OR
3. **The contribution was provided to you** by someone who certified (1) or (2) and you have not modified it.

The full DCO text: https://developercertificate.org/

## Code Standards

- **TypeScript strict** — no `any` without explanation
- **Prettier** — `pnpm format` before committing
- **ESLint** — `pnpm lint` must pass
- **Tests** — add tests for new behavior; `pnpm test` must pass
- **Bundle budgets** — `pnpm bundle:size` (raw and gzip): runtime and Next agents ≤40 KB, dashboard JS ≤160 KB raw / ≤50 KB gzip on first load and ≤200 KB raw / ≤70 KB gzip in total (lazy chunks count toward the total), dashboard CSS ≤60 KB. Raise a budget only in the change that needs it, with the measured sizes in the PR description

## Pull Request Process

1. Fork the repo and create a branch. Work for the next minor release goes on `next`, so branch from `next` and open the PR into `next`. Fixes for the published release branch from `master` and go into `master`. CI runs on pushes to both branches and on pull requests into both
2. Make your changes with signed commits (`git commit -s`)
3. Run `pnpm check` locally — all gates must pass
4. Open a PR with a clear description of the change
5. Address review feedback; maintainers will merge when ready

## Commit Message Convention

```
feat:     new feature
fix:      bug fix
docs:     documentation only
style:    formatting, missing semicolons, etc.
refactor: code change that neither fixes a bug nor adds a feature
test:     adding missing tests
chore:    maintenance, build, deps
```

Example: `feat: add CSS Modules provenance to style index`

## Development Setup

```bash
pnpm install
pnpm dev          # watch mode for core
pnpm test         # run tests
pnpm check        # full CI gate (run before PR)
```

Run the whole gate with one command: `pnpm check`. Add a changeset with `pnpm changeset` for user-facing changes; `CHANGELOG.md` files are generated from changesets, so do not edit them by hand.

## Releases

`master` publishes stable versions under the npm dist-tag `latest`. `next` publishes `X.Y.Z-alpha.N` versions under `alpha`, using changesets pre mode (`.changeset/pre.json`). `scripts/publish-guard.mjs` enforces this in `publish.yml` and in the CI publish dry run: any other branch, a version that does not match the branch, or a missing pre file fails before anything is published. Private packages are never published.

Publish an alpha from `next` (after `pnpm check` is green):

```bash
pnpm changeset version && git commit -am "chore: version 0.7.0-alpha.N" && git push
```

Then publish a GitHub release targeting `next` with tag `v0.7.0-alpha.N`, or run the Publish workflow on `next`. Users install it with `npm install -D snoop-ui@alpha`.

To ship the stable release, run `pnpm changeset pre exit`, then `pnpm changeset version`, and merge `next` into `master`. Publish from `master`.

## Downloads chart

The daily downloads chart in the README is an SVG that `.github/workflows/downloads-chart.yml` renders every day with `scripts/downloads-chart.mjs` and commits to the `stats` branch as `downloads.svg`. The workflow never touches `master` or `next`. Scheduled workflows only run from the default branch, so the workflow file must be on `master`.

The script validates the npm response with zod (resolved from `packages/core`), so the workflow runs `pnpm install --frozen-lockfile` first.

To refresh it now, run `gh workflow run downloads-chart.yml` or use "Run workflow" on the Actions tab. To render it locally: `node scripts/downloads-chart.mjs --out .tmp/downloads.svg`.

## License

By contributing, you agree that your contributions will be licensed under the **MIT License** (see [LICENSE](LICENSE)).
