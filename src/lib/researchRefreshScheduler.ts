import { createHash } from 'node:crypto';
import type { MemoryEntry } from './types.ts';

type Assessment = 'corroborated' | 'conflicted' | 'insufficient';
type ReviewSnapshot = { topic: string; reviewedAt: string; claims: Array<{ assessment: Assessment }> };

export interface ResearchRefreshScheduleItem {
  reviewId: string;
  topic: string;
  reviewedAt: string;
  dueAt: string;
  ageDays: number;
  freshnessWindowDays: number;
  priority: 'critical' | 'high' | 'normal';
  idempotencyKey: string;
  reason: string;
}

export interface ResearchRefreshScheduleResult {
  asOf: string;
  due: ResearchRefreshScheduleItem[];
  skipped: Array<{ reviewId: string; reason: string }>;
  deferred: Array<{ reviewId: string; reason: string }>;
  limits: { maxItems: number; selected: number };
}

const FRESHNESS_DAYS: Record<Assessment, number> = {
  conflicted: 7,
  insufficient: 14,
  corroborated: 30,
};

function readSnapshot(entry: MemoryEntry): ReviewSnapshot | null {
  if (!entry || entry.category !== 'lesson' || entry.area !== 'knowledge_experience' ||
      !Array.isArray(entry.tags) || !entry.tags.includes('research') ||
      !entry.tags.includes('evidence-review')) return null;
  try {
    const value = JSON.parse(entry.content) as Record<string, unknown>;
    if (value.recordType !== 'research_evidence_review' ||
        typeof value.topic !== 'string' || !value.topic.trim() ||
        typeof value.reviewedAt !== 'string' || Number.isNaN(Date.parse(value.reviewedAt)) ||
        !Array.isArray(value.claims) || value.claims.length < 1 || value.claims.length > 50) return null;
    const claims = value.claims.map((claim) => {
      if (!claim || typeof claim !== 'object' ||
          !['corroborated', 'conflicted', 'insufficient'].includes(String((claim as Record<string, unknown>).assessment))) {
        throw new Error('invalid claim assessment');
      }
      return { assessment: (claim as { assessment: Assessment }).assessment };
    });
    return { topic: value.topic, reviewedAt: value.reviewedAt, claims };
  } catch {
    return null;
  }
}

function normalizeTopic(topic: string): string {
  return topic.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Pure scheduling planner. It never retrieves research, calls a model, spends
 * provider credits, or writes a queue. A separately authorized worker must
 * execute selected items through the normal owner-scoped refresh safety gates.
 */
export function planResearchRefreshSchedule(input: {
  entries: MemoryEntry[];
  asOf: string;
  maxItems?: number;
  inFlightReviewIds?: string[];
}): ResearchRefreshScheduleResult {
  const now = new Date(input.asOf);
  if (Number.isNaN(now.getTime())) throw new Error('Schedule reference time is invalid.');
  const maxItems = input.maxItems ?? 10;
  if (!Number.isSafeInteger(maxItems) || maxItems < 1 || maxItems > 50) {
    throw new Error('Schedule batch limit must be an integer from 1 to 50.');
  }
  if (!Array.isArray(input.entries)) throw new Error('Research memory entries are required.');
  const inFlight = new Set(input.inFlightReviewIds ?? []);
  const skipped: ResearchRefreshScheduleResult['skipped'] = [];
  const deferred: ResearchRefreshScheduleResult['deferred'] = [];
  const latestByTopic = new Map<string, { entry: MemoryEntry; snapshot: ReviewSnapshot }>();

  for (const entry of input.entries) {
    const snapshot = readSnapshot(entry);
    if (!snapshot) {
      skipped.push({ reviewId: entry?.id ?? 'unknown', reason: 'Not a valid stored research evidence review.' });
      continue;
    }
    const key = normalizeTopic(snapshot.topic);
    const prior = latestByTopic.get(key);
    if (!prior || Date.parse(snapshot.reviewedAt) > Date.parse(prior.snapshot.reviewedAt) ||
        (snapshot.reviewedAt === prior.snapshot.reviewedAt && entry.id.localeCompare(prior.entry.id) > 0)) {
      latestByTopic.set(key, { entry, snapshot });
    }
  }

  const candidates: ResearchRefreshScheduleItem[] = [];
  for (const { entry, snapshot } of latestByTopic.values()) {
    if (inFlight.has(entry.id)) {
      deferred.push({ reviewId: entry.id, reason: 'A refresh for this review is already in flight.' });
      continue;
    }
    const reviewedAt = new Date(snapshot.reviewedAt);
    const ageMs = now.getTime() - reviewedAt.getTime();
    if (ageMs < 0) {
      skipped.push({ reviewId: entry.id, reason: 'Review timestamp is in the future.' });
      continue;
    }
    const assessments = snapshot.claims.map(claim => claim.assessment);
    const freshnessWindowDays = assessments.includes('conflicted') ? FRESHNESS_DAYS.conflicted
      : assessments.includes('insufficient') ? FRESHNESS_DAYS.insufficient
      : FRESHNESS_DAYS.corroborated;
    const ageDays = Math.floor(ageMs / 86400000);
    if (ageMs < freshnessWindowDays * 86400000) continue;
    const priority = assessments.includes('conflicted') ? 'critical'
      : assessments.includes('insufficient') ? 'high' : 'normal';
    const dueAt = new Date(reviewedAt.getTime() + freshnessWindowDays * 86400000).toISOString();
    const idempotencyKey = 'research-refresh-' + createHash('sha256')
      .update(entry.id + ':' + snapshot.reviewedAt).digest('hex');
    candidates.push({
      reviewId: entry.id, topic: snapshot.topic, reviewedAt: reviewedAt.toISOString(),
      dueAt, ageDays, freshnessWindowDays, priority, idempotencyKey,
      reason: priority === 'critical' ? 'Conflicting evidence requires an earlier re-check.'
        : priority === 'high' ? 'Insufficient evidence should be revisited.'
        : 'Routine freshness review is due.',
    });
  }

  const priorityRank = { critical: 0, high: 1, normal: 2 };
  candidates.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority] ||
    (b.ageDays - b.freshnessWindowDays) - (a.ageDays - a.freshnessWindowDays) ||
    a.reviewId.localeCompare(b.reviewId));
  const due = candidates.slice(0, maxItems);
  for (const item of candidates.slice(maxItems)) {
    deferred.push({ reviewId: item.reviewId, reason: 'Daily refresh batch limit reached.' });
  }
  return {
    asOf: now.toISOString(), due, skipped: skipped.sort((a, b) => a.reviewId.localeCompare(b.reviewId)),
    deferred: deferred.sort((a, b) => a.reviewId.localeCompare(b.reviewId)),
    limits: { maxItems, selected: due.length },
  };
}
