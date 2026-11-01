/**
 * Pure PII scanner. Reports `{ line, reason }` only. It never echoes the
 * matched text, so neither real addresses nor denylisted names land in
 * terminal logs or CI output.
 */
import { isIPv6 } from "node:net";

export type PiiFinding = { line: number; reason: string };

export type PiiOptions = {
  /** Lower/any-case emails that are permitted in this file. */
  allowedEmails?: readonly string[];
  /** Names (already parsed) to reject, whole-word and case-insensitive. */
  denylist?: readonly string[];
};

/** The one address that may appear, and only in `content/site.ts`. */
export const ALLOWED_EMAIL = "gurkaranlol900@gmail.com";

const OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
// Four dotted octets, not glued to other digits/words/dots, so `1.2.3`
// (three parts), `v1.2.3.4` and `1.2.3.4.5` (versions) are not flagged.
const IPV4 = new RegExp(`(?<![\\w.])${OCTET}(?:\\.${OCTET}){3}(?!\\d|\\.\\d)`);
// A preceding ":" is fine (labels like "ip:2001:db8::1"); a preceding
// alphanumeric or "." means the hex run is part of some longer word/number.
const IPV6_CANDIDATE = /(?<![0-9A-Za-z.])[0-9A-Fa-f:]{2,}(?![0-9A-Za-z:])/g;
const MAC =
  // ":" before is fine ("mac:00:1a:..."); alnum or "-" before is not.
  /(?<![0-9A-Za-z-])[0-9A-Fa-f]{2}([:-])(?:[0-9A-Fa-f]{2}\1){4}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/;
// TLD must be alphabetic so `pkg@1.2.3` / `react@19.3.0` are not emails.
const EMAIL =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const STEAM64 = /(?<!\d)7656119\d{10}(?!\d)/;

function looksLikeIpv6(token: string): boolean {
  const colons = token.split(":").length - 1;
  if (colons < 2) return false;
  const candidates = [token];
  if (token.endsWith(":") && !token.endsWith("::"))
    candidates.push(token.slice(0, -1));
  return candidates.some((c) => {
    if (!isIPv6(c)) return false;
    // `Add::Bad`-style letters-only pairs are almost always C++/Rust paths.
    // Real addresses of that shape are vanishingly rare in prose.
    if (c.includes("::") && colons === 2 && !/\d/.test(c)) return false;
    return true;
  });
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** One name per line; blank lines and `#` comments ignored. */
export function parseDenylist(text: string): string[] {
  return text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));
}

/**
 * Whole-word, case-insensitive, Unicode-aware: an entry "rkar" must not match
 * inside "Gurkaran"; an entry "Zorblat" matches "zorblat", "ZORBLAT",
 * "Zorblat's". Spaces in an entry match any whitespace run.
 */
export function denylistRegex(name: string): RegExp {
  const body = name.split(/\s+/).map(escapeRe).join("\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`, "iu");
}

/** Scan text; line numbers are 1-based. */
export function scanText(text: string, opts: PiiOptions = {}): PiiFinding[] {
  const allowed = new Set(
    (opts.allowedEmails ?? []).map((e) => e.toLowerCase())
  );
  const deny = (opts.denylist ?? []).map((name, i) => ({
    re: denylistRegex(name),
    i,
  }));
  const findings: PiiFinding[] = [];

  text.split(/\r?\n/).forEach((lineText, idx) => {
    const line = idx + 1;
    const add = (reason: string) => findings.push({ line, reason });

    if (IPV4.test(lineText)) add("IPv4 address");

    for (const m of lineText.matchAll(IPV6_CANDIDATE)) {
      if (looksLikeIpv6(m[0])) {
        add("IPv6 address");
        break;
      }
    }

    if (MAC.test(lineText)) add("MAC address");

    for (const m of lineText.matchAll(EMAIL)) {
      if (!allowed.has(m[0].toLowerCase())) {
        add(
          "email address (only the allowlisted one, and only in content/site.ts)"
        );
      }
    }

    if (STEAM64.test(lineText)) add("Steam64 ID");

    for (const { re, i } of deny) {
      if (re.test(lineText))
        add(`denylisted name (entry #${i + 1} of .pii-denylist)`);
    }
  });

  return findings;
}

/**
 * JSON text with escaped whitespace (`\n`, `\t`, `\r`) turned into spaces so
 * a decoded line break doesn't glue a word to the previous letter ("\nKaran").
 */
export function unescapeJsonWhitespace(json: string): string {
  return json.replace(/\\[nrt]/g, "  ");
}
