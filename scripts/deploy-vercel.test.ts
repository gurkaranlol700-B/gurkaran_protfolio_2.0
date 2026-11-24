// @vitest-environment node
import { describe, expect, it } from "vitest";
import { toVercelConfig, toVercelSource } from "./deploy-vercel";

describe("toVercelSource", () => {
  it("maps the Netlify catch-all to Vercel's regex form", () => {
    expect(toVercelSource("/*")).toBe("/(.*)");
  });

  it("maps a nested wildcard", () => {
    expect(toVercelSource("/media/*")).toBe("/media/(.*)");
  });
});

describe("toVercelConfig", () => {
  it("keeps every header and turns on trailing slashes", () => {
    const config = toVercelConfig([
      {
        path: "/*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "default-src 'self'" },
        ],
      },
    ]);
    expect(config.trailingSlash).toBe(true);
    expect(config.headers).toEqual([
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "default-src 'self'" },
        ],
      },
    ]);
  });
});
