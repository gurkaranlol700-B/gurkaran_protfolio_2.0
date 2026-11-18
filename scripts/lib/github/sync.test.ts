// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GithubGenerated } from "../../../src/lib/schema";
import { fetchReadmeBase64, listOwnedRepos } from "./api";
import {
  EXCERPT_MAX,
  buildRepo,
  filterPortfolioRepos,
  imageFileName,
  readmeExcerpt,
  sameDocument,
  scanDocument,
  serialize,
  sha256,
  sortRepos,
  toDocument,
  type RawRepo,
} from "./sync";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = <T>(name: string): T =>
  JSON.parse(readFileSync(path.join(dir, name), "utf8")) as T;
const raws = fixture<RawRepo[]>("repos.json");
const readmes = fixture<Record<string, string>>("readmes.json");
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

function build(raw: RawRepo, readme: string | null = null) {
  return buildRepo({
    raw,
    readmeBase64: readme === null ? null : b64(readme),
    socialImage: null,
  });
}

describe("filterPortfolioRepos", () => {
  it("keeps only public repos with the portfolio topic, any case", () => {
    const names = filterPortfolioRepos(raws).map((r) => r.name);
    expect(names).toEqual(["zeta-tool", "Alpha-Game", "bot"]);
  });

  it("treats a missing topics field as no topics", () => {
    expect(
      filterPortfolioRepos([{ name: "x", owner: { login: "o" } }])
    ).toEqual([]);
  });
});

describe("readmeExcerpt", () => {
  it("returns the first real paragraph as plain text", () => {
    expect(readmeExcerpt(readmes.typical)).toBe(
      "Zeta is a tiny tool that turns markdown notes into flash cards. It runs fully offline."
    );
  });

  it("handles CRLF line endings", () => {
    expect(readmeExcerpt(readmes.crlf)).toBe(
      "First paragraph spans two lines."
    );
  });

  it("drops a heading glued to the text below it", () => {
    expect(readmeExcerpt(readmes.headingGluedToText)).toBe(
      "The text right under a heading."
    );
  });

  it("skips comments and code fences", () => {
    expect(readmeExcerpt(readmes.commentAndFence)).toBe(
      "The real description comes after the noise."
    );
  });

  it("returns null when there is only a title, badges, a table or code", () => {
    expect(readmeExcerpt(readmes.empty)).toBeNull();
    expect(readmeExcerpt(readmes.onlyBadgesAndTable)).toBeNull();
    expect(readmeExcerpt("")).toBeNull();
  });

  it("caps at 400 characters on a word boundary with an ellipsis", () => {
    const out = readmeExcerpt(readmes.long);
    expect(out).not.toBeNull();
    expect(out!.length).toBeLessThanOrEqual(EXCERPT_MAX);
    expect(out!.endsWith("…")).toBe(true);
    expect(readmes.long.startsWith(out!.slice(0, -1))).toBe(true);
    expect(out!.slice(0, -1).endsWith(" ")).toBe(false);
  });

  it("leaves text of exactly the cap untouched", () => {
    const exact = "a".repeat(EXCERPT_MAX);
    expect(readmeExcerpt(exact)).toBe(exact);
  });
});

describe("buildRepo", () => {
  const [zeta, alpha, , , bot] = raws;

  it("normalises fields to the GithubRepo shape", () => {
    expect(build(zeta, readmes.crlf)).toEqual({
      owner: "gurkaranlol800-oss",
      name: "zeta-tool",
      description: "A small tool",
      homepage: "https://zeta.example.dev",
      language: "TypeScript",
      pushedAt: "2026-03-04T10:20:30.000Z",
      topics: ["ai", "portfolio", "web"],
      readmeExcerpt: "First paragraph spans two lines.",
      socialImage: null,
    });
  });

  it("keeps homepage only for http(s) URLs", () => {
    expect(build(alpha).homepage).toBeNull(); // ftp://
    expect(build(bot).homepage).toBeNull(); // not a url
    expect(build({ ...zeta, homepage: "http://x.dev" }).homepage).toBe(
      "http://x.dev"
    );
    expect(build({ ...zeta, homepage: "javascript:alert(1)" }).homepage).toBe(
      null
    );
  });

  it("uses null for a missing description, language and README", () => {
    const r = build(alpha);
    expect(r.description).toBeNull();
    expect(r.language).toBeNull();
    expect(r.readmeExcerpt).toBeNull();
  });

  it("refuses a repo without a valid pushed_at", () => {
    expect(() => build({ ...zeta, pushed_at: null })).toThrow(/pushed_at/);
    expect(() => build({ ...zeta, pushed_at: "yesterday" })).toThrow(
      /pushed_at/
    );
  });
});

describe("document", () => {
  const kept = filterPortfolioRepos(raws);
  const repos = kept.map((r) => build(r, readmes.typical));

  it("validates against the shared zod schema", () => {
    expect(() => GithubGenerated.parse(toDocument(repos))).not.toThrow();
  });

  it("sorts by owner then name, case-insensitively, whatever the input order", () => {
    const a = sortRepos(repos).map((r) => `${r.owner}/${r.name}`);
    const b = sortRepos([...repos].reverse()).map(
      (r) => `${r.owner}/${r.name}`
    );
    expect(a).toEqual([
      "gurkaranlol700-B/bot",
      "gurkaranlol800-oss/Alpha-Game",
      "gurkaranlol800-oss/zeta-tool",
    ]);
    expect(b).toEqual(a);
  });

  it("is byte-for-byte deterministic and has no volatile fields", () => {
    const one = serialize(toDocument(repos));
    const two = serialize(toDocument([...repos].reverse()));
    expect(one).toBe(two);
    expect(Object.keys(JSON.parse(one) as object)).toEqual(["repos"]);
    expect(one).not.toMatch(/generatedAt|fetchedAt|timestamp/i);
  });

  it("sameDocument ignores nothing real", () => {
    const doc = toDocument(repos);
    expect(sameDocument(JSON.parse(serialize(doc)), doc)).toBe(true);
    expect(sameDocument({ repos: [] }, doc)).toBe(false);
    expect(sameDocument({ repos: [] }, toDocument([]))).toBe(true);
  });
});

describe("PII refusal", () => {
  const withReadme = (md: string) => toDocument([build(raws[0], md)]);

  it("passes clean excerpts", () => {
    expect(scanDocument(withReadme(readmes.typical), [])).toEqual([]);
  });

  it("flags an IP address, an email and a denylisted name by line and reason only", () => {
    const ip = scanDocument(withReadme("Runs on 192.168.1.20 at home."), []);
    expect(ip.map((f) => f.reason)).toEqual(["IPv4 address"]);

    const mail = scanDocument(
      withReadme("Mail me at someone@example.com."),
      []
    );
    expect(mail).toHaveLength(1);

    const name = scanDocument(withReadme("Built with Zorblat Quux."), [
      "Zorblat Quux",
    ]);
    expect(name).toHaveLength(1);
    expect(JSON.stringify(name)).not.toMatch(/Zorblat/);
  });

  it("flags a description too, not just the README", () => {
    const doc = toDocument([
      build({ ...raws[0], description: "see 10.0.0.1" }, readmes.typical),
    ]);
    expect(scanDocument(doc, [])).toHaveLength(1);
  });
});

describe("images", () => {
  it("builds safe file names and stable hashes", () => {
    expect(imageFileName("gurkaranlol800-oss", "my repo/x")).toBe(
      "gurkaranlol800-oss-my_repo_x.png"
    );
    expect(sha256(new Uint8Array([1, 2, 3]))).toBe(
      sha256(new Uint8Array([1, 2, 3]))
    );
    expect(sha256(new Uint8Array([1, 2, 3]))).not.toBe(
      sha256(new Uint8Array([1, 2, 4]))
    );
  });
});

describe("api layer (fake fetch, no network)", () => {
  const json = (body: unknown, status = 200, h: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...h },
    });

  it("sends the token as a Bearer header only when given", async () => {
    const seen: (string | null)[] = [];
    const fake = (async (_url: unknown, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get("authorization"));
      return json([]);
    }) as typeof fetch;
    await listOwnedRepos("u", undefined, fake);
    await listOwnedRepos("u", "tok", fake);
    expect(seen).toEqual([null, "Bearer tok"]);
  });

  it("asks for 100 per page, owner type, and follows full pages", async () => {
    const urls: string[] = [];
    const page = Array.from({ length: 100 }, (_, i) => ({
      name: `r${i}`,
      owner: { login: "u" },
    }));
    const fake = (async (url: unknown) => {
      urls.push(String(url));
      return json(urls.length === 1 ? page : [page[0]]);
    }) as typeof fetch;
    const all = await listOwnedRepos("u", undefined, fake);
    expect(all).toHaveLength(101);
    expect(urls[0]).toContain("per_page=100&type=owner&page=1");
    expect(urls[1]).toContain("page=2");
  });

  it("reports a rate limit clearly and treats a missing README as null", async () => {
    const limited = (async () =>
      json({}, 403, { "x-ratelimit-remaining": "0" })) as typeof fetch;
    await expect(listOwnedRepos("u", undefined, limited)).rejects.toThrow(
      /rate limit/
    );
    const missing = (async () => json({}, 404)) as typeof fetch;
    expect(await fetchReadmeBase64("o", "r", undefined, missing)).toBeNull();
  });
});
