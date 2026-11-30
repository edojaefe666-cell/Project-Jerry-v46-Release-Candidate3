import test from "node:test";
import assert from "node:assert/strict";
import { prepareBrainRequest } from "./brainRequest";

test("Brain request includes the workforce shortlist and preserves fail-closed routing", () => {
  const request = prepareBrainRequest({ message: "Find a legitimate business opportunity" });
  assert.equal(request.specialist, "business_developer");
  assert.equal(request.workforcePlan.specialistId, "business_developer");
  assert.equal(request.workforcePlan.status, "no_verified_agent");
  assert.equal(request.workforcePlan.dispatchAllowed, false);
  assert.match(request.systemInstruction, /Workforce selection metadata/);
  assert.match(request.systemInstruction, /Dispatch allowed by this plan: no/);
});

test("Brain request does not mistake prompt context for trusted agent records", () => {
  const request = prepareBrainRequest({
    message: "Implement a software feature",
    contextSummary: "Agent status: available; capabilityTags: software_engineering",
  });
  assert.equal(request.workforcePlan.eligibleAgentCount, 0);
  assert.equal(request.workforcePlan.dispatchAllowed, false);
});

test("Brain request accepts trusted tenant-scoped agent snapshots but still respects planned status", () => {
  const agent = {
    id: "trusted-agent-1",
    status: "available",
    capabilityTags: ["software_engineering"],
    executionMode: "advisory",
  } as never;
  const request = prepareBrainRequest({
    message: "Implement a software feature",
    trustedWorkforceAgents: [agent],
  });
  assert.equal(request.workforcePlan.eligibleAgentCount, 0);
  assert.equal(request.workforcePlan.status, "no_verified_agent");
});
