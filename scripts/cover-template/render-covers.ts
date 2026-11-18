/**
 * Draws the covers that are not photographs, into media-src/<slug>/cover.png:
 *   - every `kind: "type"` project (typographic card from cover.html);
 *   - cambrian-quill (three real book fronts composed on paper).
 * Then run `npx tsx scripts/media.ts` to turn them into public/media.
 *
 *   npx tsx scripts/cover-template/render-covers.ts [slug ...]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MEDIA_PROJECTS, MEDIA_SLUGS } from "../lib/media/project-meta";
import { launch, renderThree, renderTypeCover } from "../lib/media/render";

const SRC = path.join(process.cwd(), "media-src");
const TRAVERSE_IMG =
  process.env.TRAVERSE_IMG ?? "C:/Users/Intel/Desktop/claude/traverse-site/img";

// The three fronts used for cambrian-quill (left, centre, right).
const CAMBRIAN = [
  "04-summit-front.jpg",
  "q03-the-light-front.jpg",
  "03-ridges-front.jpg",
];

async function main() {
  const wanted = process.argv.slice(2);
  for (const s of wanted) {
    if (!MEDIA_SLUGS.includes(s)) throw new Error(`unknown media slug "${s}"`);
  }
  const want = (slug: string) => wanted.length === 0 || wanted.includes(slug);

  const browser = await launch();
  try {
    for (const p of MEDIA_PROJECTS) {
      if (!want(p.slug)) continue;
      let png: Buffer | undefined;
      if (p.kind === "type") {
        png = await renderTypeCover(browser, p.slug);
      } else if (p.slug === "cambrian-quill") {
        const files = CAMBRIAN.map((f) =>
          readFileSync(path.join(TRAVERSE_IMG, f))
        );
        png = await renderThree(browser, files as [Buffer, Buffer, Buffer]);
      }
      if (!png) continue;
      const dir = path.join(SRC, p.slug);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "cover.png"), png);
      console.log(`rendered media-src/${p.slug}/cover.png`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
