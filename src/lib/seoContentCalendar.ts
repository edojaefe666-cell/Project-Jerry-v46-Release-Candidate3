import type { SeoContentBrief } from './seoKeywordResearch.ts';

export type CalendarStatus = 'draft' | 'awaiting_owner_approval' | 'approved_for_publishing' | 'published';
export type ContentPlatform = 'website' | 'linkedin' | 'x' | 'facebook' | 'instagram';
export interface ContentCalendarInput {
  briefs: readonly SeoContentBrief[];
  startDate: string;
  weeks: 2 | 4;
  postsPerWeek: number;
  platforms: readonly ContentPlatform[];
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
  if (!Array.isArray(input.briefs) || input.briefs.length < 1 || input.briefs.length > 30) throw new Error('Calendar requires 1–30 keyword briefs.');
  if (input.weeks !== 2 && input.weeks !== 4) throw new Error('Calendar duration must be 2 or 4 weeks.');
  if (!Number.isInteger(input.postsPerWeek) || input.postsPerWeek < 1 || input.postsPerWeek > 7) throw new Error('Calendar cadence must be 1–7 posts per week.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !Number.isFinite(Date.parse(input.startDate + 'T00:00:00.000Z')) || new Date(input.startDate + 'T00:00:00.000Z').toISOString().slice(0, 10) !== input.startDate) throw new Error('Calendar start date is invalid.');
  if (!Array.isArray(input.platforms) || input.platforms.length < 1 || input.platforms.length > 5 || new Set(input.platforms).size !== input.platforms.length || input.platforms.some(platform => !['website', 'linkedin', 'x', 'facebook', 'instagram'].includes(platform))) throw new Error('Calendar platforms are invalid.');
  const briefs = input.briefs;
  const platforms = input.platforms;
  const items: CalendarItem[] = [];
  const seen = new Map<string, string>();
  const start = new Date(input.startDate + 'T12:00:00.000Z');
  const total = input.weeks * input.postsPerWeek;
  for (let index = 0; index < total; index++) {
    const brief = briefs[index % briefs.length];
    const week = Math.floor(index / input.postsPerWeek) + 1;
    const platform = platforms[index % platforms.length];
    const key = brief.primaryKeyword.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const overlapWarning = seen.has(key)
      ? 'Repeated primary keyword in this calendar; review for keyword cannibalization.'
      : null;
    if (!seen.has(key)) seen.set(key, String(index + 1));
    const isWebsite = platform === 'website';
    items.push({
      id: 'content-' + (index + 1),
      date: isoDate(new Date(start.getTime() + Math.floor(index / input.postsPerWeek) * 7 * dayMs + Math.floor((index % input.postsPerWeek) * 7 / input.postsPerWeek) * dayMs)),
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
