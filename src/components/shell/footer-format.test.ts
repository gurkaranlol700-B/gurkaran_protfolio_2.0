import { describe, expect, it } from "vitest";

import { formatSyncedDate, legalItems } from "./footer-format";

describe("formatSyncedDate", () => {
  it("formats getLastSynced's YYYY-MM-DD as DD MON YYYY", () => {
    expect(formatSyncedDate("2026-10-31")).toBe("31 OCT 2026");
    expect(formatSyncedDate("2026-01-05")).toBe("05 JAN 2026");
    expect(formatSyncedDate("2027-12-01")).toBe("01 DEC 2027");
    expect(formatSyncedDate("2028-02-29")).toBe("29 FEB 2028");
  });

  it("names every month", () => {
    const months = Array.from({ length: 12 }, (_, i) =>
      formatSyncedDate(`2026-${String(i + 1).padStart(2, "0")}-15`)!.slice(3, 6)
    );
    expect(months.join(" ")).toBe(
      "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC"
    );
  });

  it("does not depend on the machine's time zone or locale", () => {
    // midnight UTC on the 1st is still the 1st everywhere in this output
    expect(formatSyncedDate("2026-11-01")).toBe("01 NOV 2026");
  });

  it("is null for null and for anything that is not a real day", () => {
    expect(formatSyncedDate(null)).toBeNull();
    for (const bad of [
      "",
      "2026-13-01",
      "2026-02-30",
      "2027-02-29",
      "2026-1-5",
      "31 OCT 2026",
      "2026-10-31T00:00:00Z",
    ]) {
      expect(formatSyncedDate(bad), bad).toBeNull();
    }
  });
});

describe("legalItems", () => {
  const base = { year: 2026, name: "Gurkaran", studio: "Boost Channel" };

  it("ends with the last-synced date when there is one", () => {
    expect(legalItems({ ...base, lastSynced: "2026-10-31" })).toEqual([
      "© 2026 Gurkaran",
      "Boost Channel",
      "last synced 31 OCT 2026",
    ]);
  });

  it("omits the last-synced fragment entirely when the date is null or bad", () => {
    expect(legalItems({ ...base, lastSynced: null })).toEqual([
      "© 2026 Gurkaran",
      "Boost Channel",
    ]);
    expect(legalItems({ ...base, lastSynced: "soon" })).toHaveLength(2);
  });
});
