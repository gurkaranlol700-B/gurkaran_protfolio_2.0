import { describe, expect, it } from "vitest";
import { UsageError, parseArgs } from "./args";

const base = ["--from", "C:/x/snake-game", "--code", "game"];

describe("parseArgs", () => {
  it("reads every option, in both --flag value and --flag=value form", () => {
    const o = parseArgs([
      "--from",
      "C:/x/snake-game",
      "--slug=classic-snake",
      "--code",
      "game",
      "--visibility=public",
      "--date",
      "2026-07",
      "--featured",
      "3",
      "--flagship",
      "--summary",
      "The classic snake game.",
      "--cover",
      "shot.png",
      "--alt",
      "The board mid-game",
      "--title",
      "Classic Snake",
      "--kind",
      "school",
      "--status",
      "live",
      "--live",
      "https://example.com/snake",
      "--body",
      "body.md",
      "--stack",
      " HTML5 Canvas, CSS ,JavaScript, ",
      "--dry-run",
    ]);
    expect(o).toMatchObject({
      mode: "add",
      from: "C:/x/snake-game",
      slug: "classic-snake",
      code: "game",
      visibility: "public",
      date: "2026-07",
      featured: 3,
      flagship: true,
      summary: "The classic snake game.",
      cover: "shot.png",
      alt: "The board mid-game",
      title: "Classic Snake",
      kind: "school",
      status: "live",
      live: "https://example.com/snake",
      body: "body.md",
      stack: ["HTML5 Canvas", "CSS", "JavaScript"],
      dryRun: true,
    });
  });

  it("defaults to no-link, not featured, not a flagship, a real run", () => {
    const o = parseArgs(base);
    expect(o.visibility).toBe("no-link");
    expect(o.flagship).toBe(false);
    expect(o.featured).toBeUndefined();
    expect(o.dryRun).toBe(false);
    expect(o.slug).toBeUndefined();
  });

  it("needs --from, and --code unless it is a dry run", () => {
    expect(() => parseArgs(["--code", "game"])).toThrow(/--from/);
    expect(() => parseArgs(["--from", "x"])).toThrow(/--code is required/);
    expect(parseArgs(["--from", "x", "--dry-run"]).code).toBeUndefined();
  });

  const cases: [string[], RegExp][] = [
    [[...base, "--nope"], /unknown flag --nope/],
    [[...base, "--slug"], /--slug needs a value/],
    [[...base, "--slug", "--flagship"], /--slug needs a value/],
    [[...base, "stray"], /unexpected argument/],
    [["--from", "x", "--code", "games"], /--code must be one of/],
    [[...base, "--visibility", "private"], /--visibility must be one of/],
    [[...base, "--date", "2026-13"], /YYYY-MM/],
    [[...base, "--date", "2026-7"], /YYYY-MM/],
    [[...base, "--featured", "0"], /whole number/],
    [[...base, "--featured", "1.5"], /whole number/],
    [[...base, "--featured", "two"], /whole number/],
    [[...base, "--slug", "Classic_Snake"], /kebab-case/],
    [[...base, "--summary", "x".repeat(141)], /141 characters/],
    [[...base, "--kind", "hobby"], /--kind must be one of/],
    [[...base, "--status", "done"], /--status must be one of/],
    [[...base, "--live", "ftp://x"], /http\(s\)/],
    [[...base, "--stack", " , "], /at least one/],
    [[...base, "--flagship=yes"], /takes no value/],
    [[...base, "--slug", "a", "--slug", "b"], /given twice/],
  ];
  it.each(cases)("rejects %j", (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(UsageError);
    expect(() => parseArgs(argv)).toThrow(message);
  });

  it("never lets a non-public project carry a live link", () => {
    expect(() => parseArgs([...base, "--live", "https://example.com"])).toThrow(
      /only for public/
    );
    expect(() =>
      parseArgs([
        ...base,
        "--visibility",
        "hidden",
        "--live",
        "https://example.com",
      ])
    ).toThrow(/only for public/);
  });

  it("refuses featured, flagship and a cover for hidden projects", () => {
    const hidden = [...base, "--visibility", "hidden"];
    expect(() => parseArgs([...hidden, "--featured", "2"])).toThrow(
      /--featured cannot be used with --visibility hidden/
    );
    expect(() => parseArgs([...hidden, "--flagship"])).toThrow(/--flagship/);
    expect(() => parseArgs([...hidden, "--cover", "a.png"])).toThrow(/--cover/);
    expect(parseArgs(hidden).visibility).toBe("hidden");
  });

  it("needs --cover for --alt", () => {
    expect(() => parseArgs([...base, "--alt", "a board"])).toThrow(
      /pass --cover too/
    );
  });

  it("has a recheck mode that takes only a slug", () => {
    expect(parseArgs(["--recheck", "classic-snake"])).toMatchObject({
      mode: "recheck",
      slug: "classic-snake",
    });
    expect(() =>
      parseArgs(["--recheck", "classic-snake", "--dry-run"])
    ).toThrow(/takes no other flags/);
    expect(() => parseArgs(["--recheck", "Not Kebab"])).toThrow(/kebab/);
  });

  it("returns early for --help", () => {
    expect(parseArgs(["--help"]).help).toBe(true);
  });
});
