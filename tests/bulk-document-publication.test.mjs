import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { auditBulkDocumentPublication } from "../lib/bulk-document-publication-audit.mjs";

const bytes = Buffer.from("%PDF-1.4\n%%EOF\n");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const filename = `historical-school-notice-${sha256.slice(0, 12)}.pdf`;

function manifest() {
  return {
    schemaVersion: 1,
    batches: [{
      id: "bulk-test", authorizedOn: "2026-12-31", scannedOn: "2026-12-31",
      scanner: "Test fixture", sourceCount: 2, withheldCount: 1,
    }],
    documents: [{
      id: "test-d001", sourceId: "D001", batchId: "bulk-test", slug: "historical-school-notice",
      title: "Historical school notice", categorySlug: "circulars-and-notices", status: "historical",
      academicYear: "2023–24", publicationYear: "2023", issueDate: "2023-09-01", expiresOn: null,
      language: "English", issuingAuthority: null, publishedOn: "2026-12-31", summary: "Historical reference.",
      accessibilityStatus: "Text-readable", filename, bytes: bytes.length, sha256,
    }],
  };
}

test("bulk publication binds the exact served file and reconciles all source dispositions", async (t) => {
  const publicRoot = await mkdtemp(path.join(os.tmpdir(), "sskem-bulk-audit-"));
  t.after(() => rm(publicRoot, { recursive: true, force: true }));
  const location = path.join(publicRoot, "documents", "bulk");
  await mkdir(location, { recursive: true });
  const target = path.join(location, filename);
  await writeFile(target, bytes);
  const publication = manifest();
  const check = () => auditBulkDocumentPublication({
    publication, publicRoot, categorySlugs: new Set(["circulars-and-notices"]),
  });

  assert.deepEqual(await check(), []);

  publication.batches[0].withheldCount = 0;
  assert.match((await check()).join("\n"), /source counts do not reconcile/);
  publication.batches[0].withheldCount = 1;

  await writeFile(target, bytes.toString().replace("1.4", "1.7"));
  assert.match((await check()).join("\n"), /does not match the scanned PDF digest/);
  await writeFile(target, bytes);

  await writeFile(path.join(location, "unreviewed.pdf"), bytes);
  assert.match((await check()).join("\n"), /unbound file/);

  publication.documents[0].filename = "../unreviewed.pdf";
  assert.match((await check()).join("\n"), /invalid or duplicate PDF filename/);
});

test("bulk publication rejects private metadata and unrecognized categories", async () => {
  const publication = manifest();
  publication.documents[0].sourcePath = "private";
  const check = () => auditBulkDocumentPublication({ publication, categorySlugs: new Set(["safety-certificates"]) });
  assert.match((await check()).join("\n"), /Invalid or duplicate bulk document record D001/);
  delete publication.documents[0].sourcePath;
  assert.match((await check()).join("\n"), /Invalid or duplicate bulk document record D001/);
});
