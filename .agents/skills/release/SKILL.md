---
name: release
description: Cut and publish a release of the Personal Finance Dashboard Obsidian plugin — bump the version, build and test, commit, tag, push, and verify the GitHub Actions release. Use when asked to release, publish, ship, cut a version, bump the version, or tag this plugin.
---

# Release

Releasing is a tag push: `.github/workflows/release.yml` builds on GitHub Actions and attaches
`main.js`, `manifest.json`, `styles.css` and a zip. There is no manual packaging step. What goes
wrong is almost always the version: **Obsidian reads `manifest.json`'s `version`**, so a tag that
does not match it ships a release the plugin never offers as an update.

## Preconditions

- Clean working tree on `main` (`git status --short` empty) and `main` in sync with `origin/main`.
- `npm test` green and `npm run build` succeeds — the release workflow builds exactly what is
  committed.
- Know the next version. It is semver and must be greater than the latest tag
  (`git tag --sort=-v:refname | head -1`). Patch for fixes, minor for features.

## Steps

1. **Bump both version fields in one commit.** `manifest.json` `version` and `package.json`
   `version` must be identical and equal to the version in the tag you are about to push.
   Optionally keep a `versions.json` mapping (`"1.0.13": "0.15.0"`) if the minimum Obsidian version
   changes — Obsidian uses it to serve older app versions a compatible release.
2. **Verify the release content.**
   ```bash
   npm test
   npm run build
   git status --short          # only the version bump should appear
   ```
   `npm run build` copies `main.js` / `manifest.json` / `styles.css` into `dist/`, which the workflow
   zips. `main.js` and `dist/` are gitignored — never commit them.
3. **Commit** with a release-style Conventional Commit, e.g. `chore(release): v1.0.13`.
4. **Tag and push** (do this only when the user asked to publish; pushing the tag publishes):
   ```bash
   git tag v1.0.13
   git push origin main
   git push origin v1.0.13
   ```
5. **Verify** the workflow run and the draft-free release:
   ```bash
   gh run list --workflow release.yml --limit 1
   gh release view v1.0.13
   ```
   The release should contain the four assets and `manifest.json` inside it should show the new
   version.
6. **Update the fixture vault** if you are testing locally: `npm run setup-fixture` re-points the
   vault's plugin files at the repo-root build output; reload with Cmd/Ctrl+R.

## Do not

- Do not push a tag whose version differs from `manifest.json` (the historical failure mode here:
  tags at `v1.0.12` while `manifest.json` still said `1.0.0`).
- Do not create the GitHub release by hand, edit assets on the release page, or run `npm run build`
  from CI artifacts — the workflow owns that.
- Do not tag from a dirty tree or from a branch other than `main`.
