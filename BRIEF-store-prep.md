# BRIEF — wave 1b / T8: community store preparation (submission itself is GATED)

You are a solo worker on the Obsidian "Unread Changes" plugin. Your job is to get it **ready** to
submit to the Obsidian community plugin store, and to document exactly what submitting would
involve. You do NOT submit.

Worktree (your ONLY writable area): `/home/anombyte/Hermes/current-projects/ocp-1b-store-prep`
Branch: `wave1b/store-prep` (already checked out, based on `wave1/changelog-v2-core`).

## WORKER CONTRACT (verbatim, non-negotiable)

- Work SOLO. Do not spawn, launch, or delegate to any other agent or session. Do not kill any session.
- Never run `tmux send-keys` at any session.
- Write ONLY inside your worktree. Reading files elsewhere is fine; writing outside it is a failure.
- Touch ONLY the files under "Files you own".
- If you need a tool, MCP, or credential you do not have, STOP and write `BLOCKED-store-prep.md`
  stating exactly what is missing. Do not improvise around it.
- No secrets, tokens or credentials in any file or commit.
- Australian English, no em dashes.
- Signal completion by committing (`git add -A`, including `DONE-store-prep.md`) then stop.

## 🔴 HARD GATE — the one thing you must never do

**Do NOT open, create, or push a pull request to `obsidianmd/obsidian-releases`. Do NOT create a
GitHub release or a git tag. Do NOT run `gh pr create` or `gh release create` anywhere.**

Submitting is an outward-facing action that only Hayden authorises, in his own words, later. Your
deliverable is everything that makes submission a single reviewed step, and nothing that performs
it. If you think a step requires submitting, write it down instead of doing it.

## FIRST STEP

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1b-store-prep
npm ci
npm test        # 50/50 green baseline
```

## Files you own

| File | State |
|---|---|
| `docs/STORE-SUBMISSION.md` | NEW |
| `README.md` | edit |
| `manifest.json` | edit if the audit finds a fault |
| `versions.json` | edit if the audit finds a fault |
| `.github/workflows/release.yml` | edit if the audit finds a fault |
| `.github/workflows/ci.yml` | edit if the audit finds a fault |
| `DONE-store-prep.md` | NEW, committed |

**You must NOT touch** anything under `src/`, `tests/`, `styles.css`, or `package.json`. If your
audit finds a code-level problem, that is a FINDING you write down — a sibling worker owns those
files right now and your edit would collide.

## 1. Audit against the store requirements

Check each item, record PASS or FAIL with the evidence (the actual line or file you looked at):

**manifest.json**
- `id` is unique, lowercase, hyphenated, and contains neither "obsidian" nor "plugin"
- `name` does not contain "Obsidian" and does not end in "Plugin"
- `version` is plain semver (no leading `v`) and matches the newest key in `versions.json`
- `minAppVersion` is a real released Obsidian version
- `description` is under 250 characters, plain English, ends with a full stop, does not start
  with "This plugin" and does not repeat the plugin name
- `author`, `authorUrl` present; `authorUrl` is not a funding link
- `isDesktopOnly` is accurate for what the code actually does

**versions.json** — every released version maps to the minimum app version that supports it, and
the manifest's current version has an entry.

**Release artefacts** — the release workflow must attach `main.js`, `manifest.json` and
`styles.css` as INDIVIDUAL assets on a GitHub release whose tag is the exact version string with
no `v` prefix. Read `.github/workflows/release.yml` and confirm it does; fix it if it does not.
Also confirm `main.js` is built from source in CI rather than committed by hand.

**Repo hygiene** — LICENSE present and named in the README; no secrets in the repo; CI runs
tests and build on pull requests.

**Code review items (audit only, DO NOT fix — record as findings):** any assignment to
`innerHTML`/`outerHTML`, direct use of `app.workspace.activeLeaf`, detaching leaves in
`onunload`, hard-coded styling that should live in `styles.css`, and use of `any` casts around
Obsidian internals. Grep for them and list what you find with file and line.

## 2. `docs/STORE-SUBMISSION.md`

Three sections, no placeholders anywhere:

1. **Readiness checklist** — every audit item above with PASS/FAIL and its evidence, and a clear
   verdict line: ready to submit, or blocked on exactly these items.
2. **The submission step** — the precise JSON object to add to `community-plugins.json` in
   `obsidianmd/obsidian-releases` (filled with this plugin's real values), the exact `gh` command
   that would open the PR, and the PR body text. Prefix the whole section with a bold line saying
   this fires only on Hayden's explicit instruction and has not been run.
3. **Release runbook** — the ordered commands to cut a release (version bump, tag, workflow),
   what to verify on the resulting GitHub release, and how to roll back a bad one.

## 3. `README.md`

Bring it up to date with what the plugin actually does **on this branch** — including the
reversible read controls (Mark unread, Mark all as read, folder dots) that landed on main. Do not
document the sectioned inbox or urgency colours as shipped features: they are being built right
now by a sibling worker and are not on your branch. A short "In development" line naming them is
fine and accurate.

Store readers decide in ten seconds: lead with what it does for the user, then a screenshot slot,
then install and settings. Plain English, no internal vocabulary.

## GATE (run them yourself before committing)

```bash
cd /home/anombyte/Hermes/current-projects/ocp-1b-store-prep
npm test && npm run build && npm run lint
python3 -c "
import json
m=json.load(open('manifest.json')); v=json.load(open('versions.json'))
assert m['version'] in v, 'manifest version missing from versions.json'
assert not m['version'].startswith('v'), 'version must not start with v'
assert len(m['description'])<250, 'description too long'
print('manifest/versions OK', m['version'])
"
grep -rniE "TODO|TBD|PLACEHOLDER|<fill" docs/STORE-SUBMISSION.md && echo "FAIL: placeholders left" || echo "no placeholders"
git log --oneline -1    # confirm you have NOT created any tag or release
```

## DONE

Write `DONE-store-prep.md` with: the verdict (ready / blocked on what), every finding you
recorded but did not fix, the gate output, and an explicit line confirming you opened no PR,
created no release and created no tag. Then `git add -A && git commit` and stop.
