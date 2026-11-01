// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ALLOWED_EMAIL,
  denylistRegex,
  parseDenylist,
  scanText,
  unescapeJsonWhitespace,
} from "./pii";

const reasons = (text: string, opts?: Parameters<typeof scanText>[1]) =>
  scanText(text, opts).map((f) => f.reason);

describe("IPv4", () => {
  it("flags addresses with the right line number", () => {
    const f = scanText("ok\nserver at 192.168.1.20 here\nok");
    expect(f).toEqual([{ line: 2, reason: "IPv4 address" }]);
    expect(scanText("8.8.8.8")).toHaveLength(1);
    expect(scanText("(10.0.0.1)")).toHaveLength(1);
    expect(scanText("ends with 10.0.0.1.")).toHaveLength(1);
  });

  it("does not flag version-like strings", () => {
    for (const s of [
      "1.2.3",
      "v1.2.3.4",
      "1.2.3.4.5",
      "react@19.3.0",
      "C++17 and 2026.10.31",
      "256.1.1.1",
      "1.2.3.456",
    ]) {
      expect(scanText(s), s).toEqual([]);
    }
  });

  it("does not echo the matched value", () => {
    expect(JSON.stringify(scanText("host 203.0.113.9"))).not.toContain("203");
  });
});

describe("IPv6", () => {
  it("flags full and compressed addresses", () => {
    for (const s of [
      "2001:0db8:85a3:0000:0000:8a2e:0370:7334",
      "2001:db8::1",
      "fe80::1",
      "::1",
      "addr: fe80::abcd:1234:5678.",
      "ip:2001:db8::1",
      "IPv6:fe80::1",
    ]) {
      expect(reasons(s), s).toContain("IPv6 address");
    }
  });

  it("does not flag code paths or times", () => {
    for (const s of [
      "std::string",
      "Foo::bar()",
      "Add::Bad",
      "at 12:30:45",
      "key: value",
      "a::b::c",
    ]) {
      expect(reasons(s), s).not.toContain("IPv6 address");
    }
  });
});

describe("MAC", () => {
  it("flags colon and dash forms", () => {
    expect(reasons("nic 00:1A:2b:3C:4d:5E")).toContain("MAC address");
    expect(reasons("nic 00-1a-2b-3c-4d-5e")).toContain("MAC address");
    expect(reasons("mac:00:1a:2b:3c:4d:5e")).toContain("MAC address");
    expect(reasons("mac=00-1a-2b-3c-4d-5e")).toContain("MAC address");
  });

  it("does not flag shorter or mixed-separator hex runs", () => {
    expect(reasons("00:1a:2b:3c:4d")).not.toContain("MAC address");
    expect(reasons("00:1a-2b:3c-4d:5e")).not.toContain("MAC address");
  });
});

describe("email", () => {
  it("flags addresses when none are allowlisted", () => {
    expect(scanText("mail me: someone@example.com")).toHaveLength(1);
    expect(scanText(`mail ${ALLOWED_EMAIL}`)).toHaveLength(1); // not allowed in project files
  });

  it("respects the allowlist case-insensitively, and only for that address", () => {
    const allowed = { allowedEmails: [ALLOWED_EMAIL] };
    expect(scanText(`mail ${ALLOWED_EMAIL.toUpperCase()}`, allowed)).toEqual(
      []
    );
    expect(scanText("mail other@example.com", allowed)).toHaveLength(1);
    expect(
      scanText(`${ALLOWED_EMAIL} and other@example.com`, allowed)
    ).toHaveLength(1);
  });

  it("does not flag npm-style specifiers or scopes", () => {
    for (const s of [
      "react@19.3.0",
      "install @types/node",
      "pkg@latest",
      "next@16.4.2",
    ]) {
      expect(scanText(s), s).toEqual([]);
    }
  });
});

describe("Steam64", () => {
  it("flags 17-digit Steam IDs only", () => {
    expect(reasons("id 76561198000000000")).toEqual(["Steam64 ID"]);
    expect(scanText("76561198000000000123")).toEqual([]); // longer number
    expect(scanText("1234567890123456789")).toEqual([]);
    expect(scanText("7656119800000000")).toEqual([]); // too short
  });
});

describe("denylist", () => {
  const denylist = ["Zorblat", "Mary Jane"];

  it("is whole-word and case-insensitive", () => {
    expect(scanText("met Zorblat today", { denylist })).toHaveLength(1);
    expect(scanText("met ZORBLAT today", { denylist })).toHaveLength(1);
    expect(scanText("zorblat's idea", { denylist })).toHaveLength(1);
    expect(scanText("(zorblat)", { denylist })).toHaveLength(1);
  });

  it("does not match inside a longer word", () => {
    // the fragment "rkar" must not match inside "Gurkaran", only on its own
    expect(scanText("Gurkaran built this", { denylist: ["rkar"] })).toEqual([]);
    expect(scanText("rkar built this", { denylist: ["rkar"] })).toHaveLength(1);
    expect(scanText("Zorblatov", { denylist })).toEqual([]);
    expect(scanText("preZorblat", { denylist })).toEqual([]);
    expect(scanText("Zorblat_2", { denylist })).toEqual([]);
  });

  it("handles multi-word entries and non-ASCII names", () => {
    expect(scanText("with mary   jane at lunch", { denylist })).toHaveLength(1);
    expect(scanText("Zoë's notes", { denylist: ["Zoë"] })).toHaveLength(1);
    expect(scanText("Zoëlle", { denylist: ["Zoë"] })).toEqual([]);
  });

  it("escapes regex metacharacters in entries", () => {
    expect(denylistRegex("a.b").test("axb")).toBe(false);
    expect(denylistRegex("a.b").test("a.b")).toBe(true);
  });

  it("never prints the name", () => {
    const out = JSON.stringify(scanText("met Zorblat", { denylist }));
    expect(out).not.toMatch(/zorblat/i);
  });

  it("parses the file format: comments, blanks, BOM, CRLF", () => {
    expect(parseDenylist("﻿# comment\r\nAlice\r\n\r\n  Bob Smith  \n")).toEqual(
      ["Alice", "Bob Smith"]
    );
  });
});

describe("unescapeJsonWhitespace", () => {
  it("stops a JSON-escaped newline from gluing onto the next word", () => {
    const raw = JSON.stringify({ readmeExcerpt: "line one\nZorblat said hi" });
    expect(scanText(raw, { denylist: ["Zorblat"] })).toEqual([]); // glued as "nZorblat"
    expect(
      scanText(unescapeJsonWhitespace(raw), { denylist: ["Zorblat"] })
    ).toHaveLength(1);
  });
});

describe("clean text", () => {
  it("does not flag colour codes, dates, versions or OS build numbers", () => {
    for (const t of [
      "#ff00aa",
      "2026-10-31",
      "v1.2.3",
      "10.0.19041.1",
      "colour #1a2b3c;",
    ]) {
      expect(scanText(t), t).toEqual([]);
    }
  });

  it("produces no findings", () => {
    expect(
      scanText(
        "Skybound runs at a fixed 60 Hz, 204 KB, C++17, v1.2.3, see game-engine/README.md."
      )
    ).toEqual([]);
  });
});
