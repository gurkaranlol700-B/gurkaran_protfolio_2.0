# gurkaran-portfolio

Personal portfolio for Gurkaran: AI, automation, games, web, design and 3D.
A Next.js 16 site exported as plain static files (no server needed).

## Scripts

| Command                 | What it does                                                    |
| ----------------------- | --------------------------------------------------------------- |
| `npm run dev`           | Start the dev server with hot reload on http://localhost:3200   |
| `npm run build`         | Build the site into the static folder `out/`                    |
| `npm run serve`         | Serve `out/` on http://localhost:3200 (like production would)   |
| `npm run lint`          | Check code style problems with ESLint                           |
| `npm run typecheck`     | Check TypeScript types without producing files                  |
| `npm test`              | Run unit tests once (Vitest)                                    |
| `npm run test:watch`    | Run unit tests and re-run on every save                         |
| `npm run e2e`           | Run browser tests (Playwright) against the served `out/` folder |
| `npm run check:content` | Validate the content files (script arrives in a later task)     |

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
   `npm run build` first. Playwright starts `npm run serve` for you if it is not
   already running.

A git hook (Husky) runs formatting, related tests and a type check before each
commit, so broken code is caught before it is saved to history.
