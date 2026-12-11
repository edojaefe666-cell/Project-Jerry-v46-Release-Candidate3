export const GSC_SOCIAL_PLATFORMS = [
  'instagram', 'tiktok', 'youtube_shorts', 'linkedin', 'facebook', 'x', 'pinterest'
] as const;

export type GscSocialPlatform = typeof GSC_SOCIAL_PLATFORMS[number];

export interface GscSocialFact {
  claim: string;
  sourceUrl: string;
  observedAt: string;
}

export interface GscSocialContentRequest {
  brandName: string;
  offerName: string;
  audience: string;
  customerProblem: string;
  valueProposition: string;
  callToAction: string;
  platforms: readonly GscSocialPlatform[];
  facts: readonly GscSocialFact[];
}

export interface GscSocialDraft {
  platform: GscSocialPlatform;
  format: string;
  hook: string;
  body: string;
  callToAction: string;
  hashtags: readonly string[];
  sourceReferences: readonly string[];
  status: 'draft';
  publishingAuthorized: false;
}

export interface GscSocialContentPlan {
  generatedAt: string;
  drafts: readonly GscSocialDraft[];
  approvalRequiredBeforePublishing: true;
  publishingAuthorized: false;
  published: false;
  disclaimer: string;
}

const PLATFORM_SET = new Set<string>(GSC_SOCIAL_PLATFORMS);

function safeHttps(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`${label} must be non-empty text of at most ${max} characters.`);
  }
  return value.trim();
}

export function validateGscSocialContentRequest(request: GscSocialContentRequest, now = Date.now()): void {
  if (!request || typeof request !== 'object') throw new Error('A social content request is required.');
  requiredText(request.brandName, 'Brand name', 120);
  requiredText(request.offerName, 'Offer name', 160);
  requiredText(request.audience, 'Audience', 240);
  requiredText(request.customerProblem, 'Customer problem', 500);
  requiredText(request.valueProposition, 'Value proposition', 500);
  requiredText(request.callToAction, 'Call to action', 180);
  if (!Array.isArray(request.platforms) || request.platforms.length < 1 ||
      request.platforms.length > GSC_SOCIAL_PLATFORMS.length ||
      request.platforms.some(platform => !PLATFORM_SET.has(platform)) ||
      new Set(request.platforms).size !== request.platforms.length) {
    throw new Error('Choose one or more supported social platforms without duplicates.');
  }
  if (!Array.isArray(request.facts) || request.facts.length < 1 || request.facts.length > 12) {
    throw new Error('Provide between 1 and 12 sourced facts for claim discipline.');
  }
  for (const fact of request.facts) {
    requiredText(fact.claim, 'Sourced fact', 300);
    if (!safeHttps(fact.sourceUrl)) throw new Error('Fact references must use credential-free HTTPS URLs.');
    const observedAt = Date.parse(fact.observedAt);
    if (!Number.isFinite(observedAt) || observedAt > now) {
      throw new Error('Fact observation timestamps must be valid and not in the future.');
    }
  }
  if (!Number.isFinite(now)) throw new Error('Content plan time must be valid.');
}

/**
 * Creates platform-shaped drafts from owner-supplied business context and cited facts.
 * It never publishes, schedules, messages users or invents performance guarantees.
 */
export function buildGscSocialContentPlan(
  request: GscSocialContentRequest,
  now = Date.now()
): GscSocialContentPlan {
  validateGscSocialContentRequest(request, now);
  const brand = request.brandName.trim();
  const offer = request.offerName.trim();
  const audience = request.audience.trim();
  const problem = request.customerProblem.trim();
  const value = request.valueProposition.trim();
  const cta = request.callToAction.trim();
  const facts = request.facts.map(fact => fact.claim.trim());
  const references = [...new Set(request.facts.map(fact => fact.sourceUrl))];
  const proof = facts.map(fact => `• ${fact}`).join('\n');

  const drafts: GscSocialDraft[] = request.platforms.map(platform => {
    let format = '';
    let hook = '';
    let body = '';

    switch (platform) {
      case 'instagram':
        format = 'Caption + carousel/reel brief';
        hook = `A simpler way to approach ${problem.toLocaleLowerCase('en-US')}.`;
        body = `${brand} is exploring ${offer} for ${audience}.\n\n${value}\n\nWhat we can currently support with sources:\n${proof}\n\nSave this for your next workflow review.`;
        break;
      case 'tiktok':
        format = '30-second vertical video script';
        hook = `Still dealing with ${problem.toLocaleLowerCase('en-US')}?`;
        body = `Scene 1 (0–5s): State the problem: ${problem}.\nScene 2 (5–18s): Introduce ${offer} and explain: ${value}.\nScene 3 (18–25s): Show a practical example for ${audience}.\nOn-screen source notes: ${proof}\nFinal scene: ${cta}`;
        break;
      case 'youtube_shorts':
        format = 'Short-form video title + script';
        hook = `Can ${audience} make ${problem.toLocaleLowerCase('en-US')} easier?`;
        body = `Title: ${offer}: a practical starting point\nHook: ${hook}\nExplain: ${value}\nShow: one concrete workflow example.\nSource notes to verify before recording:\n${proof}\nClose: ${cta}`;
        break;
      case 'linkedin':
        format = 'Professional insight post';
        hook = `A practical question for ${audience}: how are you handling ${problem.toLocaleLowerCase('en-US')}?`;
        body = `${hook}\n\nAt ${brand}, we are developing ${offer}. The approach: ${value}\n\nCurrent sourced context:\n${proof}\n\nWhat has worked in your workflow? Share an example or challenge below.`;
        break;
      case 'facebook':
        format = 'Community discussion post';
        hook = `Let's talk about ${problem.toLocaleLowerCase('en-US')}.`;
        body = `If you are part of ${audience}, what is the hardest part of this process? ${brand} is working on ${offer}: ${value}\n\nContext we can currently source:\n${proof}\n\nTell us what you would improve first.`;
        break;
      case 'x':
        format = 'Short post';
        hook = `For ${audience}: ${problem}`;
        body = `${offer} is being developed around this idea: ${value} Sourced context: ${facts[0]} ${cta}`;
        if (body.length > 280) body = body.slice(0, 277).trimEnd() + '...';
        break;
      case 'pinterest':
        format = 'Idea pin title + description';
        hook = `${offer}: workflow ideas for ${audience}`;
        body = `Problem: ${problem}\nApproach: ${value}\nSource notes:\n${proof}\nSave this idea and explore the workflow when it is ready.`;
        break;
    }

    return {
      platform,
      format,
      hook,
      body,
      callToAction: cta,
      hashtags: [brand, offer, audience, 'WorkflowTips'].map(value =>
        `#${value.replace(/[^a-zA-Z0-9]/g, '')}`
      ),
      sourceReferences: references,
      status: 'draft',
      publishingAuthorized: false
    };
  });

  return {
    generatedAt: new Date(now).toISOString(),
    drafts,
    approvalRequiredBeforePublishing: true,
    publishingAuthorized: false,
    published: false,
    disclaimer: 'Drafts use owner-supplied context and cited facts. Review claims, brand voice, rights and platform rules before publishing. No reach, sales or ranking outcome is guaranteed.'
  };
}
