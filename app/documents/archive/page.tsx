import type { Metadata } from "next";
import Link from "next/link";

import { documentCategories, isHistoricalDocument, publicDocuments } from "@/app/data/documents";
import { DocumentArchiveCard } from "@/components/compliance";
import { EmptyState } from "@/components/content";
import { PageContainer } from "@/components/layout";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Historical Document Archive",
  description: "Historical, expired and superseded SSKEMS public document records.",
  alternates: { canonical: "/documents/archive" },
  robots: { index: false, follow: true },
};

export default function HistoricalArchivePage() {
  const historical = publicDocuments.filter(isHistoricalDocument);
  const groups = documentCategories.map((category) => ({
    ...category,
    records: historical.filter((document) => document.categorySlug === category.slug),
  })).filter((category) => category.records.length);
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="documents-page inner-compliance-page">
        <PageContainer>
          <header className="inner-page-heading"><h1>Historical document archive</h1><p className="lead">Find public documents from previous years, including expired and superseded records.</p></header>
          {groups.length ? groups.map((group) => (
            <section className="archive-results" aria-labelledby={`archive-${group.slug}`} key={group.slug}>
              <div className="archive-results__heading"><h2 id={`archive-${group.slug}`}>{group.name}</h2></div>
              <div className="archive-card-grid">{group.records.map((document) => <DocumentArchiveCard document={document} heading="h3" key={document.id} />)}</div>
            </section>
          )) : <EmptyState title="No historical records published" description="Published historical documents will appear here." />}
          <Link className="button button--secondary" href="/documents">Return to the document register</Link>
        </PageContainer>
      </main>
      <SiteFooter />
    </>
  );
}
