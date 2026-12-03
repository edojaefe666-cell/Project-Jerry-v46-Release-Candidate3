import type { SeoContentBrief } from './seoKeywordResearch.ts';

export type CalendarStatus = 'draft' | 'awaiting_owner_approval' | 'approved_for_publishing' | 'published';
export type ContentPlatform = 'website' | 'linkedin' | 'x' | 'facebook' | 'instagram';
export interface ContentCalendarInput {
  briefs: SeoContentBrief[];
  startDate: string;
  weeks: 2 | 4;
  postsPerWeek: number;
  platforms: ContentPlatform[];
}
export interface CalendarItem {
  id: string;
  date: string;
  week: number;
  platform: ContentPlatform;
  contentType: 'article' | 'social_post';
  primaryKeyword: string;
  intent: SeoContentBrief['intent'];
  title: string;
  objective: string;
  callToAction: string;
  status: CalendarStatus;
  overlapWarning: string | null;
}
export interface ContentCalendarResult {
  items: CalendarItem[];
  warnings: string[];
  policy: { scheduledExternally: false; published: false; approvalRequired: true };
}
const dayMs = 86_400_000;
function isoDate(date: Date) { return date.toISOString().slice(0, 10); }
/** Deterministic planning only. Dates are proposals, never provider schedules. */
export function generateSeoContentCalendar(input: ContentCalendarInput): ContentCalendarResult {
  const briefs = input.briefs;
  const platforms = input.platforms.length ? input.platforms : ['website'];
  const items: CalendarItem[] = [];
  const seen = new Map<string, string>();
  const start = new Date(input.startDate + 'T12:00:00.000Z');
  const total = input.weeks * input.postsPerWeek;
  for (let index = 0; index < total; index++) {
    const brief = briefs[index % briefs.length];
    const week = Math.floor(index / input.postsPerWeek) + 1;
    const platform = platforms[index % platforms.length];
    const key = brief.primaryKeyword.toLocaleLowerCase().trim();
    const overlapWarning = seen.has(key)
      ? 'Repeated primary keyword in this calendar; review for keyword cannibalization.'
      : null;
    if (!seen.has(key)) seen.set(key, String(index + 1));
    const isWebsite = platform === 'website';
    items.push({
      id: 'content-' + (index + 1),
      date: isoDate(new Date(start.getTime() + Math.floor(index / input.postsPerWeek) * 7 * dayMs + (index % input.postsPerWeek) * Math.floor(7 / input.postsPerWeek) * dayMs)),
      week, platform, contentType: isWebsite ? 'article' : 'social_post',
      primaryKeyword: brief.primaryKeyword, intent: brief.intent,
      title: brief.suggestedTitle,
      objective: brief.intent === 'transactional' ? 'Help a qualified visitor take an informed next step' : brief.intent === 'commercial' ? 'Support evaluation with transparent comparisons' : 'Answer the audience question with useful, trustworthy information',
      callToAction: brief.intent === 'transactional' ? 'Review the offer and contact the business after owner approval' : 'Read the related resource',
      status: 'draft', overlapWarning,
    });
  }
  return {
    items,
    warnings: [
      ...(items.some(item => item.overlapWarning) ? ['Repeated keyword targets may compete with one another; consolidate or differentiate pages before production.'] : []),
      'Calendar dates are planning proposals in UTC, not scheduled posts.',
      'No content has been approved, sent to a platform, or published.',
    ],
    policy: { scheduledExternally: false, published: false, approvalRequired: true },
  };
}
