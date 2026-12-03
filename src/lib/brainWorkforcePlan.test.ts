import test from "node:test";
import assert from "node:assert/strict";
import { resolveBrainWorkforcePlan, buildBrainWorkforceInstruction } from "./brainWorkforcePlan";
import { selectBrainSpecialist } from "./brainSpecialists";
import { inferBrainTask } from "./brainTaskRouter";
import type { Agent } from "./orchestration/model.ts";

const specialistFor = (message: string) =>
  selectBrainSpecialist(message, inferBrainTask(message));

test("maps SEO and social growth requests to the marketing growth workforce", () => {
  const message = "Build an SEO and social media growth engine";
  const plan = resolveBrainWorkforcePlan(message, specialistFor(message));
  assert.equal(plan.specialistId, "marketing_growth");
  assert.ok(plan.candidates.length > 0);
  assert.ok(plan.candidates.every(item => item.domainId === "marketing_growth"));
  assert.equal(plan.dispatchAllowed, false);
});

test("maps Jerry Brain business requests to the business intelligence workforce", () => {
  const plan = resolveBrainWorkforcePlan(
    "Find business opportunities and research markets",
    specialistFor("Find business opportunities and research markets"),
  );
  assert.equal(plan.specialistId, "business_developer");
  assert.ok(plan.candidates.length > 0);
  assert.ok(plan.candidates.every(item => item.domainId === "business_intelligence"));
  assert.equal(plan.dispatchAllowed, false);
});

test("planned capabilities fail closed even when an agent advertises the domain tag", () => {
  const agent = {
    id: "agent-1",
    status: "available",
    capabilityTags: ["business_intelligence"],
    executionMode: "advisory",
  } as unknown as Agent;
  const message = "Find a business opportunity";
  const plan = resolveBrainWorkforcePlan(message, specialistFor(message), [agent]);
  assert.equal(plan.status, "no_verified_agent");
  assert.equal(plan.eligibleAgentCount, 0);
  assert.ok(plan.candidates.every(item => item.eligibleAgentIds.length === 0));
});

test("does not treat busy, paused, or disabled agents as eligible", () => {
  const states = ["busy", "paused", "disabled"] as const;
  for (const status of states) {
    const agent = {
      id: "agent-" + status,
      status,
      capabilityTags: ["software_engineering"],
      executionMode: "advisory",
    } as unknown as Agent;
    const message = "Implement and test a software feature";
    const plan = resolveBrainWorkforcePlan(message, specialistFor(message), [agent]);
    assert.equal(plan.eligibleAgentCount, 0);
  }
});

test("workforce instruction explicitly denies dispatch authority", () => {
  const message = "Review security threats and privacy risks";
  const plan = resolveBrainWorkforcePlan(message, specialistFor(message));
  const instruction = buildBrainWorkforceInstruction(plan);
  assert.match(instruction, /Dispatch allowed by this plan: no/);
  assert.match(instruction, /must not claim delegation or execution/i);
  assert.match(instruction, /emergency-stop checks/i);
});

test("returns a bounded shortlist and never more than five capability candidates", () => {
  const message = "Research markets customers competitors suppliers and business models";
  const plan = resolveBrainWorkforcePlan(message, specialistFor(message));
  assert.ok(plan.candidates.length <= 5);
  assert.equal(plan.dispatchAllowed, false);
});


test("selects a research agent only when its exact capability has current verification evidence", () => {
  const agentId = "00000000-0000-4000-8000-000000000011";
  const agent = {
    id: agentId,
    status: "available",
    capabilityTags: ["research_intelligence"],
    executionMode: "advisory",
  } as unknown as Agent;
  const message = "Search approved Internet sources";
  const plan = resolveBrainWorkforcePlan(
    message,
    specialistFor(message),
    [agent],
    new Set([`${agentId}:research_intelligence.01`]),
  );
  assert.equal(plan.status, "verified_agent_available");
  assert.equal(plan.eligibleAgentCount, 1);
  assert.equal(plan.dispatchAllowed, false);
  assert.ok(plan.candidates.some(candidate =>
    candidate.capabilityId === "research_intelligence.01" &&
    candidate.capabilityStatus === "implemented_pending_verification" &&
    candidate.eligibleAgentIds.includes(agentId)));
});
