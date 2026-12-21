# Releasing dshell

Eleven packages, one version, carried together. A stable release is three
separate acts — the version on npm, the git tag `dshell-v<version>`, and the
GitHub Release page — and the workflow below performs the last two after
publishing. Prereleases only publish to npm's `alpha` dist-tag.

## The release workflow

Pushing a `dshell-v<version>` tag on a commit that is already on `main` runs
`.github/workflows/release.yml`. It repeats the gates from `ci.yml`, publishes
the eleven packages through npm trusted publishing (OIDC — no npm token is
stored in the repository), and creates the GitHub Release. Each step is
verifiable on its own; skipping one produces a release that exists somewhere
and not everywhere.

1. **Bump.** All eleven `packages/dshell/*/package.json` move to the same
   version. Land it through a PR like any other change — the version a user
   installs and the version `main` records have to agree. The root manifest is
   not published; the bump PR normally moves it and its `@nexus-aethra/dshell-*`
   ranges too so a GitHub install names the release version.
2. **Release notes.** Add `release-notes-<version>.md` at the repository root
   with the six-section body below. A stable release fails before building if
   the file is missing or empty. A prerelease does not need one.
3. **Tag.** After the PR merges, push `dshell-v<version>` on the merge commit:
   `git tag dshell-v<version> && git push origin dshell-v<version>`.
4. **The workflow publishes and releases.** It validates that every manifest
   carries the tag's version and that the version is not already on npm, runs
   the full CI gate, packs each package with `pnpm pack` and publishes with
   `npm publish` in dependency order (`std` first, `bundle` last), then runs
   `gh release create dshell-v<version> --notes-file release-notes-<version>.md
   --latest`. A version with a prerelease suffix (`-alpha.1`, `-rc.1`) goes to
   the `alpha` dist-tag and skips the GitHub Release.
5. **Verify the published artifact.** Install from the registry into a clean
   directory rather than trusting the local build, and boot it once on the dsh
   version the release claims to support.

### npm trusted publisher (one-time, per package)

The workflow uses npm trusted publishing, which needs npm CLI 11.5.1 or later
and Node 22.14 or later; the job uses Node 24 and publishes the tarballs with
that npm (`pnpm 9.15`'s `publish` does not speak OIDC). There is no `NPM_TOKEN`
secret. Every one of the eleven packages needs a trusted publisher pointing at
this repository and this workflow file, with direct `npm publish` allowed:

| Field | Value |
|---|---|
| Provider | GitHub Actions |
| Organization or user | `Nexus-Aethra` |
| Repository | `Nexus-Terminal` |
| Workflow filename | `release.yml` |
| Allowed actions | `npm publish` (not stage-only) |

Either add it under each package's **Settings → Trusted publishing** on
npmjs.com, or run this once while logged in to npm (`npm login`, with 2FA):

```sh
for pkg in std storage buffer conversation terminal-bridge commands ssh wsl files mode bundle; do
  npm trust github "@nexus-aethra/dshell-$pkg" \
    --repo Nexus-Aethra/Nexus-Terminal --file release.yml --allow-publish
done
```

A new trusted publisher configuration has to complete its first successful
publish within two days, so configure it right before cutting the first
automated release. The package `repository.url` fields already point at this
repository.

To rehearse locally (after `pnpm build`, with the manifests already at the
target version), `node scripts/publish.mjs --version <version> --tag <dist-tag>
--dry-run` packs every tarball and runs `npm publish --dry-run` without
uploading. `--check` only validates the manifests and the registry state.

## The release body

Six sections, in Chinese, matching `0.1.15` onward. The heading line is
`<version> — <one thing this release is about>`, then a short paragraph naming
the dsh version the release needs.

| Section | What it holds |
|---|---|
| `## 一句话` | The release in one sentence, for someone deciding whether to upgrade |
| `## 新能力` | What a user can newly do, phrased as the act, not the implementation |
| `## 修好的问题` | What was broken, how it presented, and why it happened — this is the part users quote back |
| `## 兼容与升级` | Breaking changes, the dsh window, and the exact upgrade commands |
| `## 30 秒自检` | Three steps a reader can run to believe the release |
| `## 已知边界` | What this release deliberately does not do |

Write the failure, not the fix. "表头点了没反应" tells a reader whether they were
hitting it; "修复了表头排序" does not.

## The dsh window is part of the release

dshell declares every `@deepseek-ai/dsh-*` peer as a **window** rather than a
list (`>=0.2.1-rc.2 <0.2.3-0 || >=0.3.0-rc.1 <0.3.1-0` alongside the older
exact versions today), and dsh checks every declared peer against
its own version, skipping the whole bundle on a mismatch. So:

- widening the window is a reason to cut a release, not a follow-up;
- the window belongs in `## 兼容与升级`, because a user on a newer dsh needs to
  know whether this release installs at all;
- `node scripts/sync-host-range.mjs --check` must pass before publishing — a
  package carrying an older range silently disables its row in a profile.

## Never republish a version

npm refuses it, and deprecating is the only way to withdraw one. A release with
a defect gets a new version; `npm deprecate` is for telling users why they
should move off the old one.

## Checking for gaps

The Releases page is the only place a user looks for "what is the latest", so it
drifts silently. List what exists and compare:

```sh
git tag --list 'dshell-v*'        # what was cut
gh release list --limit 30        # what has a page
npm view @nexus-aethra/dshell-bundle dist-tags   # what users install
```

Any tag without a release is a gap to backfill; any `latest` on npm newer than
the newest release means the newest release was never written.
