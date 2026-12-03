export type ContentReadiness = 'needs_work' | 'reviewable';
export interface SeoContentQualityAssessment {
  readiness: ContentReadiness;
  wordCount: number;
  findings: string[];
  checks: { metadataLengthsValid: boolean; singleH1: boolean; placeholdersRemoved: boolean; sourcesAdded: boolean; evidenceLedgerPresent: boolean; targetKeywordPresent: boolean; minimumBodyLengthMet: boolean };
}
/** Editorial QA only. It is not a search-engine ranking score or factual verification. */
export function assessSeoContentQuality(draft: { primaryKeyword: string; evidenceLedger?: Array<{ claim: string; sourceTitle: string; sourceUrl: string; publishedAt: string; verification?: string }>; article: { markdown: string; metaTitle: string; metaDescription: string } }): SeoContentQualityAssessment {
  const markdown = draft.article.markdown;
  const body = markdown.replace(/^#{1,6}\s.*$/gm, ' ').replace(/^>.*$/gm, ' ').trim();
  const words = body.match(/[\p{L}\p{N}]+/gu) ?? [];
  const h1Count = (markdown.match(/^#\s+.+$/gm) ?? []).length;
  const placeholder = /\[(?:author:|add |summarize|add source|add questions|add first-hand)/i.test(markdown);
  const sourcesAdded = /https?:\/\/|\[[^\]]+\]\(https?:\/\//i.test(markdown);
  const keywordPresent = markdown.toLocaleLowerCase().includes(draft.primaryKeyword.toLocaleLowerCase());
  const metadataLengthsValid = draft.article.metaTitle.length >= 20 && draft.article.metaTitle.length <= 60 &&
    draft.article.metaDescription.length >= 70 && draft.article.metaDescription.length <= 160;
  const checks = {
    metadataLengthsValid,
    singleH1: h1Count === 1,
    placeholdersRemoved: !placeholder,
    sourcesAdded,
    evidenceLedgerPresent: (draft.evidenceLedger ?? []).length > 0,
    targetKeywordPresent: keywordPresent,
    minimumBodyLengthMet: words.length >= 300,
  };
  const findings: string[] = [];
  if (!checks.metadataLengthsValid) findings.push('Adjust metadata to a useful title (20–60 characters) and description (70–160 characters).');
  if (!checks.singleH1) findings.push('Use exactly one descriptive H1 heading.');
  if (!checks.placeholdersRemoved) findings.push('Replace all author placeholders with complete, original content.');
  if (!checks.sourcesAdded) findings.push('Add reliable, dated sources and link them to the claims they support.');\n  if (!checks.evidenceLedgerPresent) findings.push('Add a claim-by-claim evidence ledger with source title, URL and publication date.');\n  if ((draft.evidenceLedger ?? []).some(entry => entry.verification !== 'verified')) findings.push('Evidence ledger entries are references only; an owner must independently confirm each source and claim match.');
  if (!checks.targetKeywordPresent) findings.push('Use the target keyword naturally in the article body or headings.');
  if (!checks.minimumBodyLengthMet) findings.push('Expand the article with useful, non-repetitive detail; current body is below 300 words.');
  return { readiness: findings.length === 0 ? 'reviewable' : 'needs_work', wordCount: words.length, findings, checks };
}
