import { describe, expect, it } from "vitest";
import { cleanInline, cleanText, hostnameFromUrl, splitParagraphs } from "./format";
import {
  CATEGORY_LABELS,
  ELIGIBILITY_LABELS,
  STATUS_LABELS,
  closingTone,
  formatBytes,
  formatCompensationDisplay,
  formatDate,
  formatLocation,
  initials,
  relativeDeadline,
} from "./format";
import { CATEGORY_ROUTES, MODULE_LINKS, categoryRoute } from "./categories";

describe("opportunity format helpers", () => {
  it("exposes all twelve category routes with unique paths and labels", () => {
    expect(CATEGORY_ROUTES).toHaveLength(12);
    expect(new Set(CATEGORY_ROUTES.map((entry) => entry.route)).size).toBe(12);
    expect(new Set(CATEGORY_ROUTES.map((entry) => entry.category)).size).toBe(12);
    for (const entry of CATEGORY_ROUTES) {
      expect(entry.route.startsWith("/opportunities/")).toBe(true);
      expect(CATEGORY_LABELS[entry.category]).toBeTruthy();
    }
    expect(categoryRoute("EMPLOYMENT")?.route).toBe("/opportunities/jobs");
    expect(categoryRoute("UNKNOWN")).toBeUndefined();
  });

  it("lists module navigation links including every required page", () => {
    const hrefs = MODULE_LINKS.map((link) => link.href);
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/opportunities",
        "/opportunities/explore",
        "/opportunities/recommended",
        "/opportunities/saved",
        "/opportunities/applications",
        "/opportunities/profile",
        "/opportunities/documents",
        "/opportunities/calendar",
      ])
    );
  });

  it("formats dates safely", () => {
    expect(formatDate("2027-03-31T23:59:59.000Z")).toMatch(/2027/);
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });

  it("describes deadlines relative to now", () => {
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 + 60_000).toISOString();
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    expect(relativeDeadline(future)).toBe("3 days left");
    expect(relativeDeadline(past)).toBe("Closed");
    expect(relativeDeadline(null)).toBe("No deadline");
    expect(closingTone(past)).toBe("loss");
    expect(closingTone(future)).toBe("pending");
    expect(closingTone(new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString())).toBe("live");
  });

  it("formats compensation and funding labels", () => {
    expect(
      formatCompensationDisplay({
        compensation: {
          type: "SALARY",
          minimum: "120000",
          maximum: "150000",
          currency: "USD",
          period: "YEAR",
          isPaid: true,
          display: "USD 120,000 – USD 150,000 / year",
        },
        fundingType: null,
      })
    ).toBe("USD 120,000 – USD 150,000 / year");
    expect(
      formatCompensationDisplay({
        compensation: {
          type: "TUITION_WAIVER",
          minimum: null,
          maximum: null,
          currency: null,
          period: null,
          isPaid: true,
          display: "Not specified",
        },
        fundingType: "FULLY_FUNDED",
      })
    ).toBe("Fully funded");
  });

  it("formats location, bytes and initials", () => {
    expect(
      formatLocation({ location: { city: "Lagos", country: "Nigeria", mode: "HYBRID" } })
    ).toBe("Lagos, Nigeria");
    expect(formatLocation({ location: { city: null, country: null, mode: "REMOTE" } })).toBe(
      "Remote"
    );
    expect(formatBytes(512 * 1024)).toBe("512 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
    expect(initials("Ada Lovelace")).toBe("AL");
  });

  it("has labels for every eligibility and application status", () => {
    for (const status of ["ELIGIBLE", "LIKELY_ELIGIBLE", "INELIGIBLE", "UNKNOWN"]) {
      expect(ELIGIBILITY_LABELS[status]).toBeTruthy();
    }
    for (const status of [
      "SAVED",
      "DRAFT",
      "AWAITING_APPROVAL",
      "SUBMITTING",
      "SUBMITTED",
      "SUBMISSION_UNCONFIRMED",
      "UNDER_REVIEW",
      "SHORTLISTED",
      "INTERVIEW",
      "ACCEPTED",
      "REJECTED",
      "WITHDRAWN",
      "FAILED",
    ]) {
      expect(STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it("strips raw and double-encoded HTML from opportunity text", () => {
    const encoded =
      '&lt;div class="content-intro"&gt;&lt;p&gt;&lt;strong&gt;We are hiring&lt;/strong&gt; &amp;amp; growing&lt;/p&gt;&lt;/div&gt;';
    expect(cleanText(encoded)).toBe("We are hiring & growing");
    expect(cleanText("<p>Hello&nbsp;<b>world</b></p>")).toBe("Hello world");
    expect(cleanInline("  Senior   Engineer <br/> ")).toBe("Senior Engineer");
    expect(splitParagraphs("<p>First paragraph.</p><p>Second paragraph.</p>")).toEqual([
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(cleanText(null)).toBe("");
    expect(cleanText("<div …")).toBe("");
    expect(cleanText('Useful text <span class="x"')).toBe("Useful text");
    expect(hostnameFromUrl("https://www.example.com/jobs/1")).toBe("example.com");
    expect(hostnameFromUrl("not a url")).toBeNull();
  });
});
