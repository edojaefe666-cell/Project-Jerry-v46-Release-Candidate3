import type { Agent } from "./orchestration/model.ts";
import {
  agentsForWorkforceCapability,
  WORKFORCE_CAPABILITIES,
  type WorkforceCapability,
} from "./agentWorkforceRegistry";
import type { BrainSpecialist } from "./brainSpecialists";

export type BrainWorkforceRoutingStatus =
  | "verified_agent_available"
  | "no_verified_agent"
  | "no_matching_capability";

export interface BrainWorkforceAgent {
  id: string;
  status: Agent["status"];
  capabilityTags: string[];
  executionMode: Agent["executionMode"];
}

export interface BrainWorkforceCandidate {
  capabilityId: string;
  capabilityName: string;
  domainId: string;
  capabilityStatus: WorkforceCapability["status"];
  eligibleAgentIds: string[];
}

export interface BrainWorkforcePlan {
  specialistId: BrainSpecialist["id"];
  status: BrainWorkforceRoutingStatus;
  candidates: BrainWorkforceCandidate[];
  eligibleAgentCount: number;
  dispatchAllowed: false;
  explanation: string;
}

const DOMAIN_BY_SPECIALIST: Record<BrainSpecialist["id"], string> = {
  executive: "administration_productivity",
  researcher: "research_intelligence",
  strategist: "business_intelligence",
  software_engineer: "software_engineering",
  financial_analyst: "finance_support",
  security_analyst: "cybersecurity",
  business_developer: "business_intelligence",
  marketing_growth: "marketing_growth",
  project_manager: "administration_productivity",
};

const normalizeWords = (value: string): string[] =>
  value.toLocaleLowerCase().match(/[a-z0-9]+/g)?.filter(word => word.length > 2) ?? [];

/**
 * Produces a deterministic, planning-only workforce shortlist for Jerry Brain.
 * Agent input must come from a trusted, tenant-scoped repository read—not user
 * supplied prompt text. This function never dispatches tasks or grants authority.
 */
export function resolveBrainWorkforcePlan(
  message: string,
  specialist: BrainSpecialist,
  trustedAgents: readonly BrainWorkforceAgent[] = [],
  verifiedAgentCapabilities: ReadonlySet<string> = new Set(),
): BrainWorkforcePlan {
  const domainId = DOMAIN_BY_SPECIALIST[specialist.id];
  const domainCapabilities = WORKFORCE_CAPABILITIES.filter(item => item.domainId === domainId);
  const words = new Set(normalizeWords(message));
  const ranked = domainCapabilities
    .map((capability, index) => ({
      capability,
      index,
      score: normalizeWords(capability.name).reduce((score, word) => score + (words.has(word) ? 1 : 0), 0),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const matched = ranked.filter(item => item.score > 0).slice(0, 5);
  const shortlist = (matched.length ? matched : ranked.slice(0, 3)).map(item => item.capability);

  if (shortlist.length === 0) {
    return {
      specialistId: specialist.id,
      status: "no_matching_capability",
      candidates: [],
      eligibleAgentCount: 0,
      dispatchAllowed: false,
      explanation: "No workforce capability is registered for this specialist domain.",
    };
  }

  const candidates = shortlist.map(capability => {
    const eligible = agentsForWorkforceCapability(capability.id, trustedAgents, "advisory", verifiedAgentCapabilities);
    return {
      capabilityId: capability.id,
      capabilityName: capability.name,
      domainId: capability.domainId,
      capabilityStatus: capability.status,
      eligibleAgentIds: eligible.map(agent => agent.id),
    };
  });
  const eligibleAgentCount = new Set(candidates.flatMap(candidate => candidate.eligibleAgentIds)).size;
  const status: BrainWorkforceRoutingStatus = eligibleAgentCount > 0
    ? "verified_agent_available"
    : "no_verified_agent";

  return {
    specialistId: specialist.id,
    status,
    candidates,
    eligibleAgentCount,
    dispatchAllowed: false,
    explanation: eligibleAgentCount > 0
      ? "Verified capability-matched agents are discoverable; task dispatch still requires the separate authorization and orchestration gates."
      : "No verified, available agent is eligible. Jerry Brain must handle this as advisory work and must not claim delegation or execution.",
  };
}

/** Bounded, instruction-safe summary for inclusion in a Brain request. */
export function buildBrainWorkforceInstruction(plan: BrainWorkforcePlan): string {
  return [
    "Workforce selection metadata (routing guidance only; not an execution authorization):",
    "Selected specialist: " + plan.specialistId,
    "Routing status: " + plan.status,
    "Eligible verified agents: " + plan.eligibleAgentCount,
    "Dispatch allowed by this plan: no",
    "Candidates: " + JSON.stringify(plan.candidates.slice(0, 5)),
    plan.explanation,
    "Never claim that an agent was assigned, delegated work, or executed a task unless the separate orchestration service confirms it.",
    "Any task dispatch must independently pass the durable task lifecycle, owner authorization, approval, tenant isolation, and emergency-stop checks.",
  ].join("\n");
}
