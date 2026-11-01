/**
 * Netlify `_headers` -> `serve` config. Production headers live in
 * `public/_headers` (Netlify reads it from the published folder); the local
 * static server (`serve`, used by `npm run e2e`) ignores that file, so e2e
 * would test a site without its CSP. This turns the one source of truth into
 * a `serve.json`, so the two can never drift.
 *
 * Supported `_headers` syntax: `#` comments, blank lines, a path line starting
 * with `/` (exact, or ending in `/*`), then indented `Key: value` lines.
 */

export type Header = { key: string; value: string };
export type HeaderRule = { path: string; headers: Header[] };

/** The subset of serve-handler's config this project uses. */
export type ServeConfig = {
  headers: { source: string; headers: Header[] }[];
};

export function parseNetlifyHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) return;
    const where = `_headers line ${i + 1}`;

    if (!/^\s/.test(line)) {
      if (!line.startsWith("/"))
        throw new Error(`${where}: a path must start with "/"`);
      if (line.includes(":"))
        throw new Error(`${where}: placeholders (":name") are not supported`);
      rules.push({ path: line, headers: [] });
      return;
    }

    const rule = rules.at(-1);
    if (!rule) throw new Error(`${where}: header before any path`);
    const colon = trimmed.indexOf(":");
    if (colon <= 0) throw new Error(`${where}: expected "Key: value"`);
    const key = trimmed.slice(0, colon).trim();
    const value = trimmed.slice(colon + 1).trim();
    if (value === "") throw new Error(`${where}: "${key}" has no value`);
    rule.headers.push({ key, value });
  });
  return rules;
}

/** `/*` -> `**`, `/a/*` -> `a/**`, `/a/b` -> `a/b` (serve-handler globs). */
export function toServeSource(path: string): string {
  if (path === "/*") return "**";
  const bare = path.replace(/^\//, "");
  return bare.endsWith("/*") ? `${bare.slice(0, -2)}/**` : bare;
}

export function toServeConfig(rules: readonly HeaderRule[]): ServeConfig {
  return {
    headers: rules.map((rule) => ({
      source: toServeSource(rule.path),
      headers: rule.headers.map((h) => ({ ...h })),
    })),
  };
}

/** The value of `key` (case-insensitive) in the rule for `path`, if any. */
export function headerValue(
  rules: readonly HeaderRule[],
  path: string,
  key: string
): string | undefined {
  const rule = rules.find((r) => r.path === path);
  return rule?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())
    ?.value;
}

/** `default-src 'self'; img-src 'self' data:` -> { "default-src": ["'self'"], ... } */
export function parseCsp(csp: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of csp.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name.toLowerCase()] = sources;
  }
  return out;
}
