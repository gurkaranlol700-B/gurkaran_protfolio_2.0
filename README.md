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
