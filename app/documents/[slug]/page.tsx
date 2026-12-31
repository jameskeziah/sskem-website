import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  categoryBySlug,
  documentBySlug,
  documentCategories,
  isHistoricalDocument,
  primaryPublicDocumentVersion,
  publicDocuments,
} from "@/app/data/documents";
import { ComplianceStatus, DocumentArchiveCard } from "@/components/compliance";
import { Alert, EmptyState } from "@/components/content";
import { PageContainer } from "@/components/layout";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

type RouteProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return [...documentCategories.map(({ slug }) => ({ slug })), ...publicDocuments.map(({ slug }) => ({ slug }))];
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { slug } = await params;
  const category = categoryBySlug(slug);
  const document = documentBySlug(slug);
  if (!category && !document) return {};
  const title = category?.name ?? document?.title ?? "Document record";
  return {
    title,
    description: category ? `SSKEMS ${category.name} document records.` : `Public metadata and version status for ${title}.`,
    alternates: { canonical: `/documents/${slug}` },
    robots: { index: false, follow: true },
  };
}

export default async function DocumentOrCategoryPage({ params }: RouteProps) {
  const { slug } = await params;
  const category = categoryBySlug(slug);
  const document = documentBySlug(slug);
  if (!category && !document) notFound();

  if (category) {
    const records = publicDocuments.filter((item) => item.categorySlug === category.slug);
    const register = records.filter((record) => !isHistoricalDocument(record));
    const history = records.filter(isHistoricalDocument);
    return (
      <><SiteHeader /><main id="main-content" tabIndex={-1} className="documents-page inner-compliance-page"><PageContainer>
        <header className="inner-page-heading"><h1>{category.name}</h1></header>
        {register.length ? (
          <section className="archive-results" aria-labelledby="category-register-title">
            <div className="archive-results__heading"><h2 id="category-register-title">Document register</h2></div>
            <div className="archive-card-grid">{register.map((record) => <DocumentArchiveCard document={record} heading="h3" key={record.id} />)}</div>
          </section>
        ) : null}
        {history.length ? (
          <section className="archive-results" aria-labelledby="category-history-title">
            <div className="archive-results__heading"><h2 id="category-history-title">Historical records</h2></div>
            <div className="archive-card-grid">{history.map((record) => <DocumentArchiveCard document={record} heading="h3" key={record.id} />)}</div>
          </section>
        ) : null}
        {records.length === 0 ? <EmptyState title="No records published in this category" description="Browse the document register for other categories." /> : null}
        <Link className="button button--secondary" href="/documents">Return to the document register</Link>
      </PageContainer></main><SiteFooter /></>
    );
  }

  if (!document) notFound();
  const version = primaryPublicDocumentVersion(document);
  const historical = isHistoricalDocument(document);
  const missingValue = document.mandatoryDisclosure ? "Verification required" : "Unspecified";
  return (
    <><SiteHeader /><main id="main-content" tabIndex={-1} className="documents-page inner-compliance-page"><PageContainer>
      <header className="inner-page-heading"><h1>{document.title}</h1></header>
      {document.mandatoryDisclosure && !version?.publicUrl ? (
        <Alert title="Approved public copy required" kind="warning">The public copy requires verification of its authority, dates, self-attestation, privacy and accessibility.</Alert>
      ) : null}
      <div className="document-record-layout">
        <section aria-labelledby="record-metadata-title"><h2 id="record-metadata-title">Document metadata</h2><dl className="document-record-metadata">
          <div><dt>Category</dt><dd><Link href={`/documents/${document.categorySlug}`}>{categoryBySlug(document.categorySlug)?.name ?? document.categorySlug}</Link></dd></div>
          <div><dt>Institution</dt><dd>{document.institution}</dd></div>
          <div><dt>Academic year</dt><dd>{document.academicYear ?? missingValue}</dd></div>
          {document.publicationYear ? <div><dt>Publication year</dt><dd>{document.publicationYear}</dd></div> : null}
          <div><dt>Issuing authority</dt><dd>{document.issuingAuthority ?? missingValue}</dd></div>
          <div><dt>Issue date</dt><dd>{document.issueDate ?? missingValue}</dd></div>
          <div><dt>Expiry date</dt><dd>{document.expiryDate ?? missingValue}</dd></div>
          <div><dt>Language</dt><dd>{document.language}</dd></div>
          <div><dt>Last reviewed</dt><dd>{document.lastReviewed}</dd></div>
          <div><dt>Status</dt><dd><ComplianceStatus status={document.status} /></dd></div>
          <div><dt>Accessibility</dt><dd>{version?.accessibilityStatus ?? "Assessment pending"}</dd></div>
        </dl></section>
        <aside className="record-file-state">
          <p className="eyebrow">{historical ? "Historical PDF" : "Public PDF"}</p>
          <strong>{version?.fileName ?? "No approved PDF published"}</strong>
          <p>{document.publicNote}</p>
          <div className="document-actions">
            {version?.publicUrl ? <><a href={version.publicUrl}>View PDF</a><a href={version.publicUrl} download>Download PDF</a></> : null}
            <Link href={`/documents/${document.slug}/versions`}>Version history</Link>
          </div>
        </aside>
      </div>
      <div className="record-actions"><Link className="button button--secondary" href={historical ? "/documents/archive" : "/documents"}>{historical ? "Return to historical archive" : "Return to document register"}</Link><a className="button button--quiet" href={`mailto:principal@sskemschool.com?subject=Document%20record%20query%20-%20${encodeURIComponent(document.title)}`}>Report a record problem</a></div>
    </PageContainer></main><SiteFooter /></>
  );
}
