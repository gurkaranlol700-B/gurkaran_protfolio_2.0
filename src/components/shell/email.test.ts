import { describe, expect, it } from "vitest";

import { joinEmail, mailtoHref, splitEmail, spokenEmail } from "./email";

// A stand-in address: the real one lives only in content/site.ts.
const ADDRESS = ["ada.l", "mail.example.org"].join("@");

describe("email obfuscation", () => {
  it("splits at the last @ and joins back to the same address", () => {
    const parts = splitEmail(ADDRESS);
    expect(parts).toEqual({ user: "ada.l", domain: "mail.example.org" });
    expect(joinEmail(parts)).toBe(ADDRESS);
    expect(splitEmail(`"odd@user"@example.org`)).toEqual({
      user: `"odd@user"`,
      domain: "example.org",
    });
  });

  it("neither part holds the whole address", () => {
    const { user, domain } = splitEmail(ADDRESS);
    expect(user).not.toContain("@");
    expect(domain).not.toContain("@");
    expect(`${user}${domain}`).not.toContain(ADDRESS);
  });

  it("rejects anything that is not user@domain", () => {
    for (const bad of ["", "nobody", "@example.org", "ada@"]) {
      expect(() => splitEmail(bad), bad).toThrow("not an email address");
    }
  });

  it("builds the mailto: link only from the parts", () => {
    expect(mailtoHref(splitEmail(ADDRESS))).toBe(`mailto:${ADDRESS}`);
  });

  it("spells the address out for the no-JavaScript fallback", () => {
    expect(spokenEmail(splitEmail(ADDRESS))).toBe(
      "ada.l at mail dot example dot org"
    );
  });
});
