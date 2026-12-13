import { assessSeoContentQuality } from './seoContentQuality.ts';
import type { SearchIntent } from './seoKeywordResearch.ts';
import type { SeoClaimEvidenceRecord } from './seoClaimEvidence.ts';
export type ProductionPlatform = 'linkedin' | 'x' | 'facebook' | 'instagram';
export interface ProductionInput {
  topic: { id: string; title: string; primaryKeyword: string; intent: SearchIntent; platform: 'website' | ProductionPlatform };
  brief: { supportingKeywords: string[]; outline: string[]; audience: string; market: string; suggestedMetaDescription: string };
  context: string;
  platforms: ProductionPlatform[];
  internalPages: Array<{ url: string; label: string; topic: string }>;
  sources?: SeoClaimEvidenceRecord[];
}
export interface SeoContentDraft {
  topicId: string;
  primaryKeyword: string;
  status: 'draft' | 'awaiting_owner_review' | 'approved_for_publishing' | 'publication_authorized';
  article: { title: string; h1: string; slug: string; metaTitle: string; metaDescription: string; markdown: string };
  socialVariants: Array<{ platform: ProductionPlatform; copy: string; suggestedHashtags: string[] }>;
  internalLinks: Array<{ url: string; label: string; reason: string }>;
  evidenceLedger: SeoClaimEvidenceRecord[];
  qualityChecks: string[];
  limitations: string[];
  qualityAssessment: import('./seoContentQuality.ts').SeoContentQualityAssessment;
  policy: { approved: false; published: false; scheduledExternally: false; ownerReviewRequired: true };
}
const slugify = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72) || 'article';
const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
/** Produces a transparent, evidence-aware first draft. It never invents research findings or publishes. */
export function produceSeoContentDraft(input: ProductionInput): SeoContentDraft {
  const keyword = clean(input.topic.primaryKeyword);
  const title = clean(input.topic.title).slice(0, 180);
  const sections = input.brief.outline.slice(0, 8);
  const context = clean(input.context);
  const intro = context
    ? `This draft addresses ${keyword} for ${input.brief.audience || 'the intended audience'} in ${input.brief.market || 'the selected market'}. Use the supplied business context below as the factual basis, and verify each claim before publication.\n\n> Supplied context: ${context}\n`
    : `This draft is a starting structure for ${keyword}. Add first-hand expertise, current evidence and audience-specific examples before publication.\n`;
  const markdown = [
    `# ${title}`,
    intro,
    ...sections.map((heading) => `## ${heading}\n\n[Author: add a concise, original explanation. Support factual statements with dated, reliable sources. Do not publish this placeholder.]\n`),
    '## Key takeaways\n\n[Summarize only points substantiated in the completed article.]',
    '## Frequently asked questions\n\n[Add questions observed from real audience research and answer with verified information.]',
    '## Sources and verification\n\n[Add source name, URL, publication date and the specific claim each source supports.]',
  ].join('\n\n');
  const socialVariants = input.platforms.map(platform => {
    const lead = platform === 'x' ? `Working on ${keyword}? ` : `A practical look at ${keyword}. `;
    const body = platform === 'linkedin'
      ? `${lead}This resource is being prepared for ${input.brief.audience || 'the intended audience'}. It will focus on useful guidance, transparent trade-offs and verifiable evidence.`
      : platform === 'instagram'
        ? `${lead}Save this topic for a clearer, evidence-led breakdown. More details after the draft is reviewed.`
        : platform === 'facebook'
          ? `${lead}What is the biggest question you want answered? We are shaping this resource around useful, verified information.`
          : `${lead}A useful guide is in progress. The final version will distinguish verified facts from assumptions.`;
    return { platform, copy: body, suggestedHashtags: ['#' + slugify(keyword).replace(/-/g, '').slice(0, 24)] };
  });
  const keywords = new Set([keyword, ...input.brief.supportingKeywords].map(v => clean(v).toLowerCase()));
  const internalLinks = input.internalPages
    .filter(page => [page.label, page.topic].some(value => [...keywords].some(term => term.length > 2 && value.toLowerCase().includes(term))))
    .slice(0, 5)
    .map(page => ({ url: page.url, label: page.label, reason: 'Owner-supplied page has a topic overlap; verify the link is relevant in context.' }));
  const draft: Omit<SeoContentDraft, 'qualityAssessment'> = {
    topicId: input.topic.id,
    primaryKeyword: keyword,
    status: 'draft',
    article: { title, h1: title, slug: slugify(title), metaTitle: title.slice(0, 60), metaDescription: clean(input.brief.suggestedMetaDescription || `A practical, evidence-led resource about ${keyword}.`).slice(0, 160), markdown },
    socialVariants, internalLinks,
    evidenceLedger: input.sources ?? [],
    qualityChecks: [
      'Review the claim evidence ledger and confirm each source is current, authoritative and directly supports its claim.',
      'Verify every factual, legal, pricing, product and performance claim against current primary sources.',
      'Add original expertise, examples and evidence; remove every author placeholder.',
      'Check search intent, originality, accessibility, grammar and readability.',
      'Confirm internal links resolve and genuinely help the reader.',
      'Review brand voice, market language, currency, privacy and applicable advertising rules.',
      'Obtain explicit owner approval before any scheduling or publication.',
    ],
    limitations: [
      'Draft structure and copy are generated only from supplied topic, brief and context; no live research or source verification was performed.',
      'No search-volume, ranking, traffic, conversion or revenue outcome is predicted.',
      'Internal-link suggestions use only owner-supplied page records.',
      'Evidence ledger references are owner-supplied only; URLs were not opened and claims were not independently verified.',
    ],
    policy: { approved: false, published: false, scheduledExternally: false, ownerReviewRequired: true },
  };
  return { ...draft, qualityAssessment: assessSeoContentQuality(draft) };
}
