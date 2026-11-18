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
