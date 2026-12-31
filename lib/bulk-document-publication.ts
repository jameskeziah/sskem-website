import manifest from "../content/bulk-document-publication.json" with { type: "json" };

export type BulkDocumentRecord = {
  id: string;
  sourceId: string;
  batchId: string;
  slug: string;
  title: string;
  categorySlug: string;
  status: "current" | "historical" | "reference";
  academicYear: string | null;
  publicationYear: string | null;
  issueDate: string | null;
  expiresOn: string | null;
  language: "English" | "Marathi" | "English and Marathi";
  issuingAuthority: string | null;
  publishedOn: string;
  summary: string;
  accessibilityStatus: "Text-readable" | "Scanned but partially readable";
  filename: string;
  bytes: number;
  sha256: string;
  existingAsset?: boolean;
};

type PublicationBatch = {
  id: string;
  authorizedOn: string;
  scannedOn: string;
  scanner: string;
  sourceCount: number;
  withheldCount: number;
};

export type BulkDocumentPublication = {
  schemaVersion: 1;
  batches: PublicationBatch[];
  documents: BulkDocumentRecord[];
};

export const bulkDocumentPublication = manifest as BulkDocumentPublication;

export const bulkDocumentDirectory = "documents/bulk";

export function bulkDocumentUrl(record: BulkDocumentRecord) {
  return record.existingAsset
    ? "/documents/saras7-appendix-ix-2026.pdf"
    : `/${bulkDocumentDirectory}/${record.filename}`;
}
