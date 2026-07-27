# Store submission

## Status: ALREADY SUBMITTED AND LISTED (verified 2026-07-27)

This plugin is already in the Obsidian community store. Verified against upstream
`obsidianmd/obsidian-releases@master`: `community-plugins.json` index 5535 carries

```json
{ "id": "unread-changes", "name": "Unread Changes", "author": "Hayden / Atlas-AI", "repo": "anombyte93/obsidian-unread-changes" }
```

and `community-plugin-stats.json` reports 35 downloads. **There is no submission PR to open.**
The rest of this document was written as though the plugin were unsubmitted; it is retained
for the readiness criteria, which remain a useful pre-release checklist, but the submission
section below is superseded by this note.

**To ship an update, cut a release.** The store serves whatever the repo's latest GitHub
release contains, so a tagged release with the three assets is the entire delivery path.
See the release runbook at the end of this document.

## Readiness checklist

Verdict: ready to submit (assessed at 0.1.2; the criteria still hold at 0.2.0).

### `manifest.json`

- PASS, unique ID: `manifest.json:2` is `unread-changes`, a lowercase hyphenated ID containing neither `obsidian` nor `plugin`. The current `community-plugins.json` audit also has only the single `unread-changes` entry for this repository.
- PASS, name: `manifest.json:3` is `Unread Changes`; it does not contain `Obsidian` and does not end in `Plugin`.
- PASS, version: `manifest.json:4` is plain semver `0.1.2`, with no leading `v`, and `versions.json:4` has the matching key.
- PASS, minimum app version: `manifest.json:5` requires `1.11.0`, which is a released Obsidian version. The Obsidian releases history records the 1.11 release line, including 1.11.7.
- PASS, description: `manifest.json:6` is plain English, 130 characters, ends with a full stop, does not start with `This plugin`, and does not repeat the name `Unread Changes`.
- PASS, author: `manifest.json:7` contains `Hayden / Atlas-AI`.
- PASS, author URL: `manifest.json:8` contains `https://atlas-ai.au`; it is an organisation site, not a funding link.
- PASS, desktop support: `manifest.json:9` sets `isDesktopOnly` to `false`. The code uses Obsidian vault, workspace, UI, and browser APIs only; it has no Node or filesystem dependency in the plugin runtime. `main.ts:1-279` and `package.json:22-33` support this assessment.

### `versions.json`

- PASS: `versions.json:2-4` maps every released version, `0.1.0`, `0.1.1`, and `0.1.2`, to the minimum app version `1.11.0`.
- PASS: the current manifest version `0.1.2` is present at `versions.json:4`.

### Release artefacts

- PASS: `.github/workflows/release.yml:3-6` runs on tag pushes; `:29-35` rejects any tag that is not exactly the manifest version, so a `v` prefix cannot pass.
- PASS: `.github/workflows/release.yml:23-27` runs `npm ci`, tests, and `npm run build`, so `main.js` is built from source in CI.
- PASS: `.github/workflows/release.yml:45-52` calls `gh release create` with `main.js`, `manifest.json`, and `styles.css` as three individual assets.

### Repository hygiene

- PASS: `LICENSE:1` is the MIT licence, and `README.md` names it in the development section.
- PASS: the tracked-file secret audit found no credentials or secrets. The only token-shaped match is the expected GitHub Actions reference at `.github/workflows/release.yml:47`, `${{ secrets.GITHUB_TOKEN }}`.
- PASS: `.github/workflows/ci.yml:7-22` includes pull requests and runs both `npm test` and `npm run build`.

### Additional non-blocking notes

- `npm ci` reported 13 high-severity dependency advisories. `package.json` and `package-lock.json` are outside this worker's ownership, so this is recorded for the owning worker rather than changed here.
- `npm run lint` completed with one warning at `src/settings.ts:39`: the settings tab does not implement `getSettingDefinitions()`, so its settings will not appear in Obsidian's settings search on 1.13.0 or later. This is a code-level finding for the owning worker and was not changed here.

### Code review findings, audit only

- PASS, no `innerHTML` or `outerHTML` assignments found in `src/`.
- PASS, no direct `app.workspace.activeLeaf` use found in `src/`; the code uses supported active-view queries, for example `src/main.ts:124-126`.
- PASS, `src/main.ts:273-278` does not detach leaves in `onunload`; it clears a timer, destroys managers, and flushes state.
- PASS, no hard-coded styling requiring migration to `styles.css` was found in `src/`; UI styling is applied through classes and attributes, with styles in `styles.css`.
- PASS, no `any` casts around Obsidian internals found in `src/`. The internal API adapters use narrower `unknown` casts, for example `src/main.ts:106-107` and `src/ui/badges.ts:88-92`.

## The submission step — SUPERSEDED, see the status note at the top

This section is kept only so the record shows what was planned. It is **not** a live
procedure: the entry below is already present upstream, and the `gh pr create` command that
followed it was wrong. It used `--head anombyte93:wave1b/store-prep`, a branch of the PLUGIN
repo. A submission PR's head must be a branch on a fork of `obsidianmd/obsidian-releases`
containing the edited `community-plugins.json`. Running the old command would have opened a
pull request from the wrong repository entirely.

The entry that is already live upstream:

```json
{
  "id": "unread-changes",
  "name": "Unread Changes",
  "author": "Hayden / Atlas-AI",
  "description": "Unread-message awareness for human+AI co-edited vaults: unread badges, synced read-state, changelog links, attribution, and diffs.",
  "repo": "anombyte93/obsidian-unread-changes"
}
```

The command that used to sit here named the wrong `--head` and must not be run. If a
resubmission is ever genuinely needed, the shape is: fork `obsidianmd/obsidian-releases`,
branch from `upstream/master`, append the entry to `community-plugins.json`, push to the
FORK, then `gh pr create --repo obsidianmd/obsidian-releases --base master --head
<you>:<branch>`. The original, kept only as a record of the mistake:

```bash
gh pr create --repo obsidianmd/obsidian-releases --base master --head anombyte93:wave1b/store-prep --title "Add Unread Changes" --body "## Plugin submission

- Plugin: Unread Changes
- Repository: anombyte93/obsidian-unread-changes
- Manifest version: 0.1.2
- Minimum Obsidian version: 1.11.0
- Release assets: main.js, manifest.json, styles.css

The repository contains the manifest, README, MIT licence, tests, build, and release workflow. The release workflow builds main.js from source and publishes the three required individual assets under the exact version tag."
```

## Release runbook

For the next release from the current `0.1.2` state:

1. Review the change set and choose the next plain-semver version. For the next patch release, run:

   ```bash
   npm_package_version=0.1.3 node version-bump.mjs
   ```

   Confirm that `manifest.json` and `versions.json` now contain `0.1.3`, then run `npm test && npm run build && npm run lint`.

2. Commit the manifest and version-map changes, then create the exact version tag:

   ```bash
   git add manifest.json versions.json
   git commit -m "chore: release 0.1.3"
   git tag 0.1.3
   git push origin HEAD
   git push origin 0.1.3
   ```

3. The `Release plugin` workflow in `.github/workflows/release.yml` runs on the tag, installs dependencies, tests, builds `main.js`, checks the tag against the manifest, attests the build, and creates the GitHub release.

4. Verify the resulting GitHub release is named `0.1.3`, uses tag `0.1.3` with no `v` prefix, and contains `main.js`, `manifest.json`, and `styles.css` as separate assets. Download each asset and confirm the manifest version is `0.1.3`.

5. If the release is bad, stop distribution first. Delete the bad GitHub release and its tag through the repository's reviewed release process, fix the source and version map, cut a new higher version, and never reuse the bad version. If the bad release has already been installed, publish the corrected version and record the issue in the release notes.
