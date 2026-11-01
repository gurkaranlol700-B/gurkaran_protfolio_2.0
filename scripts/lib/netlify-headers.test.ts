// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  headerValue,
  parseCsp,
  parseNetlifyHeaders,
  toServeConfig,
  toServeSource,
} from "./netlify-headers";

const SAMPLE = `# Netlify headers
/*
  Content-Security-Policy: default-src 'self'; img-src 'self' data:
  X-Frame-Options: DENY

/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/robots.txt
  X-Robots-Tag: noindex
`;

describe("parseNetlifyHeaders", () => {
  it("reads paths and their indented headers, skipping comments and blanks", () => {
    expect(parseNetlifyHeaders(SAMPLE)).toEqual([
      {
        path: "/*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; img-src 'self' data:",
          },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        path: "/fonts/*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        path: "/robots.txt",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ]);
  });

  it("handles CRLF line endings", () => {
    expect(parseNetlifyHeaders("/*\r\n  X-Frame-Options: DENY\r\n")).toEqual([
      { path: "/*", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
    ]);
  });

  it("rejects what it cannot translate faithfully", () => {
    expect(() => parseNetlifyHeaders("  X-A: b")).toThrow(/before any path/);
    expect(() => parseNetlifyHeaders("/*\n  no colon here")).toThrow(
      /line 2: expected "Key: value"/
    );
    expect(() => parseNetlifyHeaders("/*\n  X-A:")).toThrow(/has no value/);
    expect(() => parseNetlifyHeaders("/blog/:slug\n  X-A: b")).toThrow(
      /placeholders/
    );
    expect(() => parseNetlifyHeaders("*.js\n  X-A: b")).toThrow(
      /must start with "\/"/
    );
  });
});

describe("toServeConfig", () => {
  it("maps Netlify paths to serve-handler globs", () => {
    expect(toServeSource("/*")).toBe("**");
    expect(toServeSource("/fonts/*")).toBe("fonts/**");
    expect(toServeSource("/robots.txt")).toBe("robots.txt");
  });

  it("keeps every header, in order", () => {
    expect(toServeConfig(parseNetlifyHeaders(SAMPLE))).toEqual({
      headers: [
        {
          source: "**",
          headers: [
            {
              key: "Content-Security-Policy",
              value: "default-src 'self'; img-src 'self' data:",
            },
            { key: "X-Frame-Options", value: "DENY" },
          ],
        },
        {
          source: "fonts/**",
          headers: [
            {
              key: "Cache-Control",
              value: "public, max-age=31536000, immutable",
            },
          ],
        },
        {
          source: "robots.txt",
          headers: [{ key: "X-Robots-Tag", value: "noindex" }],
        },
      ],
    });
  });
});

describe("parseCsp", () => {
  it("splits directives into lower-case names and their sources", () => {
    expect(parseCsp("default-src 'self'; Img-Src 'self' data: ;")).toEqual({
      "default-src": ["'self'"],
      "img-src": ["'self'", "data:"],
    });
  });
});

describe("public/_headers (production)", () => {
  const rules = parseNetlifyHeaders(
    readFileSync(
      fileURLToPath(new URL("../../public/_headers", import.meta.url)),
      "utf8"
    )
  );
  const csp = parseCsp(
    headerValue(rules, "/*", "Content-Security-Policy") ?? ""
  );

  it("lets the robot's meshopt decoder compile WebAssembly (and nothing else eval-like)", () => {
    expect(csp["script-src"]).toContain("'wasm-unsafe-eval'");
    expect(csp["script-src"]).not.toContain("'unsafe-eval'");
  });

  it("allows blob: fetches (decoded model buffers), still nothing off-site", () => {
    expect(csp["connect-src"]).toEqual(["'self'", "blob:"]);
  });

  it("drops the obsolete interest-cohort feature from Permissions-Policy", () => {
    const policy = headerValue(rules, "/*", "Permissions-Policy") ?? "";
    expect(policy).not.toBe("");
    expect(policy).not.toMatch(/interest-cohort/);
  });
});
