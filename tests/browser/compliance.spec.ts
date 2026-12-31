import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import type { BulkDocumentPublication } from "../../lib/bulk-document-publication";

const publication = JSON.parse(readFileSync(new URL("../../content/bulk-document-publication.json", import.meta.url), "utf8")) as BulkDocumentPublication;

test("archive filters submit through a normal GET request", async ({ page }) => {
  await page.goto("/documents");
  await page.getByLabel("Document category").selectOption("safety-certificates");
  await page.getByRole("button", { name: "Apply filters" }).click();

  await expect(page).toHaveURL(/category=safety-certificates/);
  await expect(page.locator(".archive-card").filter({ hasText: "Compliance action required" })).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "Valid building-safety certificate", exact: true })).toBeVisible();
});

test.describe("bulk document publication", () => {
  test.use({ javaScriptEnabled: false });

  test("historical and current PDFs use their category and register links", async ({ page, request }) => {
    const historical = publication.documents.find((document) => document.status === "historical" && !document.existingAsset);
    const current = publication.documents.find((document) => document.status === "current" && !document.existingAsset);
    test.skip(!publication.documents.length, "The bulk publication registry is empty.");
    expect(historical).toBeDefined();
    expect(current).toBeDefined();
    if (!historical || !current) throw new Error("Expected history and current records in the bulk publication.");

    const today = new Date().toISOString().slice(0, 10);
    const historyLinks = new Set<string>();
    const registerLinks = new Set<string>();
    for (const document of publication.documents) {
      const expired = document.status === "current" && document.expiresOn && document.expiresOn < today;
      const expectedLinks = document.status === "historical" || expired ? historyLinks : registerLinks;
      expectedLinks.add(`/documents/${document.slug}`);
    }

    const listHrefs = () => page.locator("main .archive-card__title a").evaluateAll(
      (links) => links.map((link) => link.getAttribute("href") ?? ""),
    );
    await page.goto("/documents");
    const registerHrefs = await listHrefs();
    expect(registerHrefs).toEqual(expect.arrayContaining([...registerLinks]));
    expect(registerHrefs.filter((href) => historyLinks.has(href))).toHaveLength(0);

    await page.goto("/documents/archive");
    const archiveHrefs = await listHrefs();
    expect(archiveHrefs).toEqual(expect.arrayContaining([...historyLinks]));
    expect(archiveHrefs.filter((href) => registerLinks.has(href))).toHaveLength(0);

    for (const document of [current, historical]) {
      const recordLink = `/documents/${document.slug}`;
      const pdfLink = `/documents/bulk/${document.filename}`;
      await page.goto(`/documents/${document.categorySlug}`);
      const card = page.locator(".archive-card").filter({ has: page.locator(`.archive-card__title a[href="${recordLink}"]`) });
      await expect(card.getByRole("link", { name: /^Download PDF/ })).toHaveAttribute("href", pdfLink);
      await page.goto(recordLink);
      await expect(page.locator(".record-file-state").getByRole("link", { name: "Download PDF" })).toHaveAttribute("href", pdfLink);
      await page.getByRole("link", { name: "Version history" }).click();
      await expect(page.getByRole("link", { name: "Open PDF" })).toHaveAttribute("href", pdfLink);
      const response = await request.get(pdfLink);
      expect(response.ok()).toBe(true);
      expect(response.headers()["content-type"]).toMatch(/^application\/pdf\b/);
      const bytes = await response.body();
      expect(bytes.length).toBe(document.bytes);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(document.sha256);
    }
  });
});

test("missing mandatory files expose records without fake downloads", async ({ page }) => {
  await page.goto("/mandatory-public-disclosure");

  await expect(page.getByText("Compliance action required").first()).toBeVisible();
  await expect(page.getByText("Approved public PDF pending").first()).toBeVisible();
  await expect(page.locator('a[href*="wp-content/uploads"]')).toHaveCount(0);
  await expect(page.locator('a[href="#"]')).toHaveCount(0);
  await expect(page.locator('main a[href^="/documents/bulk/"]')).toHaveCount(0);

  const disclosureRows = [
    { sourceId: "D116", section: "#section-b", title: "Affiliation/upgradation letter and latest extension" },
    { sourceId: "D124", section: "#section-b", title: "RTE recognition certificate and renewal" },
    { sourceId: "D036", section: "#section-b", title: "Valid building-safety certificate" },
    { sourceId: "D068", section: "#section-b", title: "Valid fire-safety certificate" },
    { sourceId: "D151", section: "#section-b", title: "Drinking-water, health, sanitation and water-testing documents" },
    { sourceId: "D153", section: "#section-c", title: "2026–27 school fee structure" },
    { sourceId: "D152", section: "#section-c", title: "2026–27 school academic calendar" },
    { sourceId: "D083", section: "#section-c", title: "Three-year aggregate board results" },
  ];
  for (const { sourceId, section, title } of disclosureRows) {
    const document = publication.documents.find((record) => record.sourceId === sourceId);
    if (!document) continue;
    const link = page.locator(`${section} a[href="/documents/${document.slug}"]`);
    await expect(link).toBeVisible();
    if (section === "#section-b") await expect(link.locator("xpath=ancestor::tr")).toContainText(title);
    else await expect(link).toHaveText(title);
  }
});

test("print mode preserves disclosure content and removes site controls", async ({ page }) => {
  await page.goto("/mandatory-public-disclosure");
  await page.emulateMedia({ media: "print" });

  await expect(page.getByRole("heading", { name: "Mandatory Public Disclosure", level: 1 })).toBeVisible();
  await expect(page.locator("#section-a")).toBeVisible();
  // The official name must survive print even when responsive site chrome collapses.
  await expect(page.locator("#section-a")).toContainText("Shree Samarth Krupa English Medium School");
  await expect(page.locator(".desktop-navigation")).toBeHidden();
  // The school identity is verified in the printed Appendix IX section itself.
  await expect(page.locator(".site-footer nav:visible")).toHaveCount(0);
  await expect(page.locator(".print-action")).toBeHidden();
});

test("mobile disclosure tables retain labelled reading order", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/mandatory-public-disclosure#section-b");

  const firstRow = page.locator(".compliance-table--documents tbody tr").first();
  await expect(firstRow).toBeVisible();
  await expect(firstRow.getByText("Affiliation/upgradation letter and latest extension")).toBeVisible();
  await expect(firstRow.locator('td[data-label="Document metadata"]')).toBeVisible();
});
