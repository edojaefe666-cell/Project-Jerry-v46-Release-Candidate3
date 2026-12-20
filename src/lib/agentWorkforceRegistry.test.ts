import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKFORCE_CAPABILITIES,
  WORKFORCE_DOMAINS,
  agentsForWorkforceCapability,
  getWorkforceCapability,
  searchWorkforceCapabilities,
  workforceRegistrySummary
} from "./agentWorkforceRegistry.ts";
import type { WorkforceAgentProjection } from "./agentWorkforceRegistry.ts";

test("workforce registry contains all 190 catalogue capabilities across 15 domains", () => {
  const summary = workforceRegistrySummary();
  assert.equal(summary.domainCount, 15);
  assert.equal(summary.capabilityCount, 190);
  assert.equal(WORKFORCE_CAPABILITIES.length, 190);
  assert.equal(WORKFORCE_DOMAINS.length, 15);
  assert.deepEqual(summary.byDomain.map(item => item.capabilityCount), [
    15, 15, 15, 15, 10, 14, 16, 15, 12, 10, 10, 8, 9, 10, 16
  ]);
});

test("capability identifiers are unique and every capability maps to a known domain", () => {
  const ids = WORKFORCE_CAPABILITIES.map(capability => capability.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const capability of WORKFORCE_CAPABILITIES) {
    assert.ok(WORKFORCE_DOMAINS.some(domain => domain.id === capability.domainId));
    assert.ok(capability.requiredTags.includes(capability.domainId));
    assert.ok(capability.ordinal >= 1 && capability.ordinal <= 190);
  }
});

test("only the first implemented research capability is pending verification; all others remain planned", () => {
  assert.equal(WORKFORCE_CAPABILITIES.filter(capability => capability.status === "implemented_pending_verification").length, 1);
  assert.ok(WORKFORCE_CAPABILITIES.filter(capability => capability.id !== "research_intelligence.01").every(capability => capability.status === "planned"));
  const capability = getWorkforceCapability("business_intelligence.01");
  assert.ok(capability);
  const candidate = {
    id: "registry-agent-01",
    status: "available",
    capabilityTags: ["business_intelligence"],
    executionMode: "preauthorized"
  } as WorkforceAgentProjection;
  assert.deepEqual(agentsForWorkforceCapability(capability.id, [candidate]), []);
});

test("capability search supports names, domains and identifiers", () => {
  assert.equal(searchWorkforceCapabilities("business_intelligence.01").length, 1);
  assert.ok(searchWorkforceCapabilities("cybersecurity").length > 0);
  assert.ok(searchWorkforceCapabilities("customer").length > 0);
  assert.equal(searchWorkforceCapabilities("   ").length, 190);
  assert.deepEqual(searchWorkforceCapabilities("term-with-no-match"), []);
});

test("unknown capabilities never produce agent assignments", () => {
  const candidate = {
    id: "00000000-0000-4000-8000-000000000001",
    status: "available",
    capabilityTags: ["business_intelligence"],
    executionMode: "advisory"
  } as WorkforceAgentProjection;
  assert.deepEqual(agentsForWorkforceCapability("unknown.99", [candidate]), []);
});


test("only a current verification record for the exact agent and capability enables eligibility", () => {
  const capability = getWorkforceCapability("research_intelligence.01");
  assert.ok(capability);
  const candidate = {
    id: "registry-agent-research-01",
    status: "available",
    capabilityTags: ["research_intelligence"],
    executionMode: "advisory",
  } as WorkforceAgentProjection;
  const verified = new Set([`${candidate.id}:research_intelligence.01`]);
  assert.deepEqual(agentsForWorkforceCapability(capability.id, [candidate]), []);
  assert.deepEqual(agentsForWorkforceCapability(capability.id, [candidate], "advisory", verified), [candidate]);
  assert.deepEqual(agentsForWorkforceCapability(capability.id, [candidate], "advisory",
    new Set(["another-agent:research_intelligence.01"])), []);
});
