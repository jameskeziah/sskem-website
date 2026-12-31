import { documentCategories, publicDocuments } from "../app/data/documents.ts";
import { auditBulkDocumentPublication } from "../lib/bulk-document-publication-audit.mjs";
import { bulkDocumentPublication } from "../lib/bulk-document-publication.ts";

const disclosureRecords = publicDocuments.filter(({ mandatoryDisclosure }) => mandatoryDisclosure);
const categorySlugs = new Set(documentCategories.map(({ slug }) => slug));
const issues = await auditBulkDocumentPublication({
  categorySlugs,
  reservedSlugs: new Set(["archive", ...categorySlugs, ...disclosureRecords.map(({ slug }) => slug)]),
  reservedIds: new Set(disclosureRecords.map(({ id }) => id)),
});

if (issues.length) {
  for (const issue of issues) console.error(issue);
  process.exitCode = 1;
} else {
  console.log(`Bulk document publication: ${bulkDocumentPublication.documents.length} bound PDF(s) verified.`);
}
