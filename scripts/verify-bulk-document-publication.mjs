import { createHash } from "node:crypto";

import { bulkDocumentPublication, bulkDocumentUrl } from "../lib/bulk-document-publication.ts";

const origin = new URL(process.argv[2] ?? "https://www.sskemschool.com");
if (!["https:", "http:"].includes(origin.protocol) || origin.username || origin.password
    || origin.pathname !== "/" || origin.search || origin.hash || !bulkDocumentPublication.documents.length) {
  throw new Error("Provide a site origin and a nonempty bulk document registry.");
}

async function verify(record) {
  const url = new URL(bulkDocumentUrl(record), origin);
  let outcome;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(35_000) });
      const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (response.status !== 200 || contentType !== "application/pdf") {
        await response.body?.cancel();
        outcome = { status: response.status, contentType, error: "Expected HTTP 200 and application/pdf." };
      } else {
        const bytes = Buffer.from(await response.arrayBuffer());
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        const matches = bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))
          && bytes.length === record.bytes && sha256 === record.sha256;
        outcome = { status: 200, contentType, bytes: bytes.length, sha256 };
        if (matches) break;
        outcome.error = "The body differs from the published PDF digest or byte count.";
      }
      if (response.status < 429) break;
    } catch (error) {
      outcome = { error: error.message };
    }
  }
  return { sourceId: record.sourceId, url: url.href, ...outcome };
}

async function checkListings() {
  const pages = await Promise.all(["/documents", "/documents/archive"].map(async (page) => {
    const response = await fetch(new URL(page, origin), { signal: AbortSignal.timeout(35_000) });
    if (!response.ok) throw new Error(`Listing ${page} returned HTTP ${response.status}.`);
    return response.text();
  }));
  const [register, archive] = pages;
  const today = new Date().toISOString().slice(0, 10);
  const issues = [];
  for (const record of bulkDocumentPublication.documents) {
    const historical = record.status === "historical"
      || (record.status === "current" && record.expiresOn && record.expiresOn < today);
    const [expected, other] = historical ? [archive, register] : [register, archive];
    const href = `href="${bulkDocumentUrl(record)}"`;
    const detail = `href="/documents/${record.slug}"`;
    if (!expected.includes(href) || !expected.includes(detail) || other.includes(href)) {
      issues.push(`${record.sourceId} is missing its expected listing or also appears in the other register.`);
    }
  }
  return { verified: bulkDocumentPublication.documents.length - issues.length, issues };
}

const documents = [...bulkDocumentPublication.documents];
const results = [];
await Promise.all(Array.from({ length: Math.min(8, documents.length) }, async () => {
  while (documents.length) results.push(await verify(documents.shift()));
}));
results.sort((left, right) => left.sourceId.localeCompare(right.sourceId));

const verified = results.filter((result) => !result.error).length;
const listings = await checkListings().catch((error) => ({ verified: 0, issues: [error.message] }));
console.log(JSON.stringify({ origin: origin.origin, verified, total: results.length, listings, results }, null, 2));
if (verified !== results.length || listings.issues.length) process.exitCode = 1;
