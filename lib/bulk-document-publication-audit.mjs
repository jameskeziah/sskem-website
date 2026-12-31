import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { bulkDocumentDirectory, bulkDocumentPublication, bulkDocumentUrl } from "./bulk-document-publication.ts";
import config from "../content/document-ingestion-pipeline.json" with { type: "json" };

const root = fileURLToPath(new URL("../public/", import.meta.url));
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const sourceIdPattern = /^D\d{3,}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const recordKeys = new Set([
  "id", "sourceId", "batchId", "slug", "title", "categorySlug", "status", "academicYear",
  "publicationYear", "issueDate", "expiresOn", "language", "issuingAuthority", "publishedOn",
  "summary", "accessibilityStatus", "filename", "bytes", "sha256", "existingAsset",
]);
const batchKeys = new Set(["id", "authorizedOn", "scannedOn", "scanner", "sourceCount", "withheldCount"]);
const existingSha = "61e106852a9ab9f6ba8f19bf30206741c095e68c121aa6a0c3024c90ad8b5d12";
const displayText = (value, maxLength) =>
  typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= maxLength
  && !/[\x00-\x1f<>]/u.test(value);
const validDate = (value) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const matches = (value, pattern) => typeof value === "string" && pattern.test(value);
const knownKeys = (value, allowed) =>
  value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => allowed.has(key));

export async function auditBulkDocumentPublication({
  publication = bulkDocumentPublication,
  publicRoot = root,
  categorySlugs,
  reservedSlugs = new Set(["archive"]),
  reservedIds = new Set(),
} = {}) {
  const issues = [];
  if (!publication || publication.schemaVersion !== 1 || !Array.isArray(publication.batches)
      || !Array.isArray(publication.documents)
      || Object.keys(publication).some((key) => !["schemaVersion", "batches", "documents"].includes(key))) {
    return ["Invalid bulk publication manifest."];
  }

  const batches = new Map();
  const sourceIds = new Set();
  const ids = new Set();
  const slugs = new Set();
  const filenames = new Set();
  const assetChecks = [];
  let existingAssetUsed = false;

  for (const batch of publication.batches) {
    if (!knownKeys(batch, batchKeys) || !matches(batch.id, slugPattern) || batches.has(batch.id)
        || !validDate(batch.authorizedOn) || !validDate(batch.scannedOn) || batch.scannedOn < batch.authorizedOn
        || !displayText(batch.scanner, 120)
        || !Number.isInteger(batch.sourceCount) || batch.sourceCount < 1
        || !Number.isInteger(batch.withheldCount) || batch.withheldCount < 0 || batch.withheldCount > batch.sourceCount) {
      issues.push("Invalid or duplicate bulk authorization batch.");
      continue;
    }
    batches.set(batch.id, { ...batch, listed: 0 });
  }

  for (const item of publication.documents) {
    const batch = batches.get(item?.batchId);
    const sourceKey = `${item?.batchId}/${item?.sourceId}`;
    if (!knownKeys(item, recordKeys) || !batch || !matches(item.sourceId, sourceIdPattern) || sourceIds.has(sourceKey)
        || !matches(item.id, slugPattern) || ids.has(item.id) || reservedIds.has(item.id)
        || !matches(item.slug, slugPattern) || slugs.has(item.slug) || reservedSlugs.has(item.slug)
        || !matches(item.categorySlug, slugPattern) || (categorySlugs && !categorySlugs.has(item.categorySlug))
        || !displayText(item.title, 160) || !displayText(item.summary, 450)
        || !["current", "historical", "reference"].includes(item.status)
        || !["English", "Marathi", "English and Marathi"].includes(item.language)
        || (item.academicYear !== null && !matches(item.academicYear, /^\d{4}[–-]\d{2}$/u))
        || (item.publicationYear !== null && !matches(item.publicationYear, /^\d{4}$/))
        || (item.issuingAuthority !== null && !displayText(item.issuingAuthority, 140))
        || (item.issueDate !== null && !validDate(item.issueDate))
        || (item.expiresOn !== null && !validDate(item.expiresOn))
        || (item.issueDate && item.expiresOn && item.issueDate > item.expiresOn)
        || item.publishedOn !== batch.scannedOn
        || !["Text-readable", "Scanned but partially readable"].includes(item.accessibilityStatus)
        || !Number.isInteger(item.bytes) || item.bytes < 8 || item.bytes > config.maximumInputBytes
        || !matches(item.sha256, digestPattern) || (item.existingAsset !== undefined && item.existingAsset !== true)) {
      issues.push(`Invalid or duplicate bulk document record ${matches(item?.sourceId, sourceIdPattern) ? item.sourceId : ""}.`.trim());
      continue;
    }

    if (item.existingAsset) {
      if (existingAssetUsed || item.sourceId !== "D095" || item.sha256 !== existingSha
          || item.filename !== "saras7-appendix-ix-2026.pdf") {
        issues.push("Only the exact pre-existing SARAS copy may reuse its original public URL.");
        continue;
      }
      existingAssetUsed = true;
    } else {
      const expectedFilename = `${item.slug}-${item.sha256.slice(0, 12)}.pdf`;
      if (item.filename !== expectedFilename || filenames.has(item.filename)) {
        issues.push(`${item.sourceId} has an invalid or duplicate PDF filename.`);
        continue;
      }
      filenames.add(item.filename);
    }

    sourceIds.add(sourceKey);
    ids.add(item.id);
    slugs.add(item.slug);
    batch.listed++;
    assetChecks.push(item);
  }

  for (const batch of batches.values()) {
    if (batch.listed + batch.withheldCount !== batch.sourceCount) {
      issues.push(`Bulk source counts do not reconcile for ${batch.id}.`);
    }
  }
  const bulkRoot = path.join(publicRoot, bulkDocumentDirectory);
  const directory = await lstat(bulkRoot).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (directory && !directory.isDirectory()) {
    issues.push("The public bulk PDF directory must be a regular directory.");
    return issues;
  }
  const entries = directory ? await readdir(bulkRoot, { withFileTypes: true }) : [];
  if (entries.some((entry) => !entry.isFile() || !filenames.has(entry.name))) {
    issues.push("The public bulk PDF directory contains an unbound file or non-file entry.");
  }

  const perFile = await Promise.all(assetChecks.map(async (item) => {
    const file = path.join(publicRoot, bulkDocumentUrl(item).slice(1));
    const info = await lstat(file).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!info?.isFile() || info.size !== item.bytes) return `${item.sourceId} is missing or has a different byte count.`;
    const bytes = await readFile(file);
    if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))
        || createHash("sha256").update(bytes).digest("hex") !== item.sha256) {
      return `${item.sourceId} does not match the scanned PDF digest.`;
    }
    return null;
  }));
  return issues.concat(perFile.filter(Boolean));
}
