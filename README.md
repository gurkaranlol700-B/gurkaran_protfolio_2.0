# gurkaran-portfolio

Personal portfolio for Gurkaran: AI, automation, games, web, design and 3D.
A Next.js 16 site exported as plain static files (no server needed).

## Scripts

| Command                 | What it does                                                                  |
| ----------------------- | ----------------------------------------------------------------------------- |
| `npm run dev`           | Start the dev server with hot reload on http://localhost:3200                 |
| `npm run build`         | Build the site into the static folder `out/`                                  |
| `npm run serve`         | Serve `out/` on http://localhost:3200 to look at it (no production headers)   |
| `npm run lint`          | Check code style problems with ESLint                                         |
| `npm run typecheck`     | Check TypeScript types without producing files                                |
| `npm test`              | Run unit tests once (Vitest)                                                  |
| `npm run test:watch`    | Run unit tests and re-run on every save                                       |
| `npm run e2e`           | Run browser tests (Playwright) against the served `out/` folder               |
| `npm run check:content` | Validate the content and check it, and every committed file, for private data |

## How to run it

You need Node.js 20 or newer (22 recommended) and npm.

1. **Install dependencies** (downloads everything in `package.json` into `node_modules/`):
   `npm install`
2. **Install the test browsers** (one time; Playwright downloads Chromium and WebKit):
   `npx playwright install chromium webkit`
3. **Develop:** `npm run dev`, then open http://localhost:3200. Edits show up instantly.
4. **Build the real site:** `npm run build`. This writes the finished static files to `out/`.
5. **Look at the built site:** `npm run serve`, then open http://localhost:3200.
6. **Run the browser tests:** `npm run e2e`. They test the built site, so run
   `npm run build` first. Playwright starts its own server for you (see below).

### Browser tests: headers and ports

- **Same headers as production.** Netlify reads `public/_headers` (the CSP and
  the other security headers); the local `serve` program ignores that file.
  So before each e2e run, `scripts/write-serve-json.ts` turns `public/_headers`
  into `serve.json` (git-ignored), and Playwright starts
  `serve out -l <port> -c ../serve.json`. Edit `public/_headers` only; the
  e2e copy can never drift from it. `npm run serve` sends no headers, so it is
  for looking at the site, not for e2e.
- **One port setting.** `PW_PORT` picks the port for both the server and the
  tests (default 3200). Each git worktree should use its own, for example
  `PW_PORT=3208 npm run e2e` in Git Bash, or `$env:PW_PORT=3208; npm run e2e`
  in PowerShell. If something is already listening on that port, Playwright
  reuses it (outside CI), but `e2e/global-setup.ts` first checks that it
  serves this checkout's `out/` and stops the run if it does not, so a
  worktree can never test another checkout's build by accident.

### Content check and the name denylist

`npm run check:content` validates `content/projects/*.md`, `content/site.ts`
and `content/github.generated.json`, looks in them for private data (emails
other than the contact one, IP and MAC addresses, Steam IDs), and checks them
and **every file git would commit** against `.pii-denylist`: names that must
never ship, one per line. That file is git-ignored and lives only in the main
checkout's root, so it is never committed. A worktree points at it with
`PII_DENYLIST`, for example from `portfolio-wt/<name>`:
`PII_DENYLIST=../../portfolio/.pii-denylist npm run check:content`. The names
are never printed: a hit reads `file:line — denylisted name (entry #2 of
.pii-denylist)`. `npx tsx scripts/check-pii-tracked.ts` runs only the
committed-file part. Fonts, images, models, media and `package-lock.json`
are skipped.

`next dev` writes an `AGENTS.md` (notes for coding agents) into the project
root; it is git-ignored, so it never ends up in a commit.

A git hook (Husky) runs formatting, related tests and a type check before each
commit, so broken code is caught before it is saved to history.

## Adding a project

Each project on the site is one Markdown file, `content/projects/<slug>.md`.
A **slug** is the project's short web name (`classic-snake`), used in its
page address. The file has two parts. The **frontmatter** sits between the
`---` lines: title, date, stack, cover and so on, checked against
`src/lib/schema.ts`. Below it is the **body**: four short sections (What it
is, What I built, The hard part, Result).

### The easy way: ask Claude

Open the project's own folder in Claude Code and say **"add this to my
portfolio"** (or type `/portfolio-add`). The skill lives in your user folder,
`~/.claude/skills/portfolio-add/`, so it works from any project. It asks you
four things (category code, visibility, start month, featured/flagship),
writes the text from the project's real files, makes a cover, runs the
script below and shows you the result. Nothing is committed or pushed until
you say yes.

### What the script does

`scripts/add-project.ts` does the actual work, in this order:

1. **Checks the portfolio is clean** (no uncommitted changes) and runs
   `git pull --ff-only` so you start from the latest version. It skips the
   pull while the repo has no GitHub remote yet.
2. **Reads the project**: its README, `package.json` / `pyproject.toml` /
   `requirements.txt`, the file types, its git remote and its memory note.
   From those it proposes a title, a one-line summary, a stack and the
   GitHub repo. It removes "from scratch" and "by hand" from README text,
   and leaves out any README line that trips the privacy check.
3. **Writes `content/projects/<slug>.md`.** The body is either a file you
   pass with `--body`, or a skeleton made of the README's facts plus lines
   starting `TODO(portfolio-add)` where words are still needed. It never
   makes facts up.
4. **Makes the cover.** It adds the slug to the media pipeline's list
   (`scripts/lib/media/project-meta.ts`), puts your screenshot (`--cover`)
   or a drawn typographic card in `media-src/<slug>/`, and runs
   `scripts/media.ts` to produce `public/media/<slug>/`.
5. **Runs `check:content`** with the real name denylist, then the build.
6. **Prints the diff and the exact paths to stage.** It never commits.

If step 4 or 5 fails, it undoes everything it wrote, so you can fix the
problem and run it again.

### Run it yourself

Run these from the portfolio folder. `PII_DENYLIST` points at your private
name list, so names are checked (the script refuses to write without it):

```bash
# 1. look first: shows everything it would do, writes nothing
PII_DENYLIST=.pii-denylist npx tsx scripts/add-project.ts \
  --from ../snake-game --code game --visibility public --dry-run

# 2. the real run (with your finished body text and a screenshot)
PII_DENYLIST=.pii-denylist npx tsx scripts/add-project.ts \
  --from ../snake-game --code game --visibility public \
  --body draft.md --cover shot.png --alt "The board mid-game"

# 3. after editing the entry by hand, check it again
PII_DENYLIST=.pii-denylist npx tsx scripts/add-project.ts --recheck classic-snake
```

(In PowerShell, set the variable first: `$env:PII_DENYLIST=".pii-denylist"`.)
`npx tsx scripts/add-project.ts --help` lists every option.

**Visibility** decides what the site shows:

- `public`: the card, the page, and links to the repo and the live site.
- `no-link`: the card and the page, but no links. The script also refuses
  copy that names a URL or the repo. This is the default.
- `hidden`: never on the site, and it gets no cover. Anyone who can read
  the repo can still read the file, so keep it short.

Whatever the visibility, the file keeps the GitHub repo's name in a `repo:`
line when there is one. The site never shows it. It is how the site knows
the repo already has an entry, so the nightly GitHub sync never adds a
second, automatic card for it.

**How it ends:**

- `READY`: every check passed.
- `NOT READY` (exit code 3): the entry was written but needs more work.
  Either TODO lines are left, or a line says the project was made "from
  scratch" or "by hand", or that an AI tool helped write it (lines marked
  `STOP`). Fix each one, then run `--recheck`. Lines marked `!` are
  warnings, such as an em dash or a price. They don't block the run, but
  look at each one before you commit.
- `REFUSED` (exit code 2): nothing was touched, for example because the slug
  is already taken or the portfolio has uncommitted changes.
- `FAILED` (exit code 1): a step went wrong, and everything the run wrote
  has been undone.

**If a run is interrupted** (Ctrl+C, or the window closes), the automatic
undo never runs. The next run will refuse because the portfolio has
uncommitted changes. To clean up by hand, from the portfolio folder:

1. `git status` lists what the run left behind.
2. Delete the new files: `content/projects/<slug>.md` and the folder
   `public/media/<slug>/`.
3. Put the two shared files back as they were committed:
   `git checkout -- scripts/lib/media/project-meta.ts public/media/covers.json`.
4. In `media-src/<slug>/` (not tracked by git), delete the copied cover. If
   you had put your own cover there, the script kept it as
   `cover.<ext>.bak`: rename it back to `cover.<ext>`.
5. Run `git status` again. It should say the working tree is clean.

To commit, stage only the paths it printed, then commit and push:
`git add -- content/projects/<slug>.md public/media/<slug> public/media/covers.json scripts/lib/media/project-meta.ts`,
then `git commit -m "feat(content): add <slug> project"`. Once the repo is
connected to Netlify, a push redeploys the site.

## Automation

Two things run by themselves once the repo is on GitHub and Netlify: a nightly
job that pulls your GitHub repos onto the site, and a deploy whenever the
code changes. Nothing here is switched on until you connect the accounts.

### Show a GitHub repo on the site (the `portfolio` topic)

A **topic** is a small label on a GitHub repo. The sync only looks at repos
that carry the topic `portfolio`, in the accounts `gurkaranlol800-oss` and
`gurkaranlol700-B`. To tag one:

1. Open the repo's page on github.com.
2. On the right side of the **Code** tab, next to **About**, click the gear
   (settings) icon.
3. In the **Topics** box type `portfolio` and press Enter.
4. Click **Save changes**.

To take a repo off the site, remove the topic the same way. The card text
comes from the repo itself: its description, its language, the first
paragraph of its README, and its website link if it has an http(s) one. Fix
those on GitHub, not here. A custom social preview image (repo **Settings**,
then **Social preview**) is picked up too, but only by the nightly job, never
by a run on your own computer without a token.

Try it on your own machine any time: `npx tsx scripts/sync-github.ts`. With
no token it uses GitHub's anonymous API (60 requests an hour, plenty for two
accounts) and rewrites `content/github.generated.json` only if something
really changed. `--print` also prints the result.

### What the nightly job does

`.github/workflows/sync.yml` is a GitHub Action. It runs at 03:00 IST every
night (cron `30 21 * * *`, which is UTC) and you can start it by hand from the
repo's **Actions** tab, then **sync**, then **Run workflow**. Each run:

1. installs the project (`npm ci`),
2. runs the sync script, which writes `content/github.generated.json` and any
   new social images into `public/media/gh/`,
3. runs `npm run check:content` and `npm run build`, so a bad README (or a
   private-looking detail in one) stops the job before anything is saved,
4. if those files changed, commits them as `chore(sync): github repos <date>`
   and pushes. If nothing changed, it does nothing.

The sync refuses to write (and the job fails, so GitHub emails you) if a README
or description contains something the privacy check dislikes: an email, an IP
address, or a name from your denylist.

**Keepalive.** GitHub turns scheduled workflows off after 60 days with no
activity in the repo, and this job only commits when something changed. So on
the 1st of each month the last step re-enables the workflow through GitHub's
API, which resets the 60-day timer. If you ever see the Actions tab saying the
workflow was disabled, click **Enable workflow**.

### Add the denylist secret

The name denylist (`.pii-denylist`) is private and git-ignored, so the
nightly job cannot see it. Give it the contents through a **secret**, a value
GitHub stores encrypted and never shows again:

1. On github.com open the repo, then **Settings**, then **Secrets and
   variables**, then **Actions**.
2. Click **New repository secret**.
3. Name: `PII_DENYLIST_CONTENT` (exactly).
4. Secret: open your local `.pii-denylist` in a text editor, select all, copy,
   paste it here. Click **Add secret**.

The job writes it to a temporary file while it runs and deletes it with the
machine afterwards. Without the secret the job still works, but prints a
warning and skips the name check (the email, IP and MAC checks still run).

### How deploys happen

The site is hosted on Netlify. `netlify.toml` tells it to run
`npm run check:content && npm run build` and publish the `out/` folder. Once
you create a Netlify site and connect it to this GitHub repo (a one-time step
you do yourself in Netlify's dashboard), every push to the main branch
deploys automatically. That includes the nightly sync commit, so a newly
tagged repo shows up on the live site the next morning. Pull requests get
their own preview links.

Security headers (the CSP and friends) live in `public/_headers`. Next copies
everything in `public/` into `out/` when it exports, and Netlify reads
`_headers` from the published folder, so no extra setting is needed in
`netlify.toml`.
