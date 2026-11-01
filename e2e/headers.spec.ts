import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  headerValue,
  parseNetlifyHeaders,
} from "../scripts/lib/netlify-headers";

// The e2e server sends public/_headers (via serve.json), so these run under
// the production Content-Security-Policy.

const rules = parseNetlifyHeaders(
  readFileSync(path.join(process.cwd(), "public", "_headers"), "utf8")
);
const CSP = headerValue(rules, "/*", "Content-Security-Policy")!;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

for (const route of ["/", "/specimen/"]) {
  test(`${route} is served with the production headers and logs no errors under them`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    const response = (await page.goto(route))!;
    expect(response.status()).toBe(200);

    const headers = response.headers();
    expect(headers["content-security-policy"]).toBe(CSP);
    for (const { key, value } of rules.find((r) => r.path === "/*")!.headers) {
      expect(headers[key.toLowerCase()], key).toBe(value);
    }

    await page.evaluate(() => document.fonts.ready);
    expect(errors).toEqual([]);
  });
}

test("WebAssembly may be compiled under the CSP (the meshopt decoder needs it)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  const result = await page.evaluate(async () => {
    // The smallest valid module: "\0asm" magic + version 1.
    const bytes = new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ]);
    try {
      const { instance } = await WebAssembly.instantiate(bytes);
      return { ok: instance instanceof WebAssembly.Instance };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });
  expect(result).toEqual({ ok: true });
  expect(errors).toEqual([]);
});

test("blob: URLs may be fetched under the CSP (decoded model buffers)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  const text = await page.evaluate(async () => {
    const url = URL.createObjectURL(new Blob(["mesh"]));
    try {
      return await (await fetch(url)).text();
    } catch (error) {
      return `blocked: ${String(error)}`;
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  expect(text).toBe("mesh");
  expect(errors).toEqual([]);
});
