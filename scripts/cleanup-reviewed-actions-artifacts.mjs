#!/usr/bin/env node
/**
 * Safely remove obsolete GitHub Actions debug APK artifacts.
 *
 * Default: dry run only.
 * Apply: node scripts/cleanup-reviewed-actions-artifacts.mjs --apply --confirm-count 896
 *
 * Scope is intentionally narrow:
 * - exact repository
 * - exact historical branch
 * - jerry-debug-apk-* artifacts only
 * - artifacts created before 2026-11-28 UTC
 * - retain the two newest eligible artifacts and any artifact for current branch HEAD
 *
 * Does not delete Android candidate bundles, release archives, workflow runs,
 * source code, branches, or any other repository artifacts.
 */
import { execFileSync } from "node:child_process";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";

const REPO = "edojaefe666-cell/Project-Jerry-v46-Release-Candidate3";
const BRANCH = "reconcile/jerry-owner-only-auth";
const CUTOFF = Date.parse("2026-11-28T00:00:00Z");
const KEEP_NEWEST = 2;

function gh(args) {
  return execFileSync("gh", ["api", ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 32 * 1024 * 1024,
  });
}

function listArtifacts() {
  const raw = gh(["--paginate", "--slurp", `repos/${REPO}/actions/artifacts?per_page=100`]);
  const pages = JSON.parse(raw);
  return pages.flatMap((page) => page.artifacts ?? []);
}

function eligibleArtifacts(artifacts, currentHeadSha) {
  return artifacts
    .filter((artifact) =>
      !artifact.expired &&
      artifact.name?.startsWith("jerry-debug-apk-") &&
      artifact.workflow_run?.head_branch === BRANCH &&
      Date.parse(artifact.created_at) < CUTOFF
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function formatGiB(bytes) {
  return (bytes / (1024 ** 3)).toFixed(2);
}

async function main() {
  if (!process.argv.includes("--apply") && process.argv.some((arg) => arg.startsWith("--confirm-count"))) {
    throw new Error("--confirm-count is valid only together with --apply.");
  }

  execFileSync("gh", ["auth", "status"], { stdio: "inherit" });
  const branch = JSON.parse(gh([`repos/${REPO}/branches/${encodeURIComponent(BRANCH)}`]));
  const currentHeadSha = branch.commit.sha;
  const artifacts = listArtifacts();
  const eligible = eligibleArtifacts(artifacts, currentHeadSha);
  const newest = eligible.slice(0, KEEP_NEWEST);
  const currentHead = eligible.filter((artifact) => artifact.workflow_run?.head_sha === currentHeadSha);
  const preserveIds = new Set([...newest, ...currentHead].map((artifact) => artifact.id));
  const deletions = eligible.filter((artifact) => !preserveIds.has(artifact.id));
  const bytes = deletions.reduce((sum, artifact) => sum + artifact.size_in_bytes, 0);

  console.log(`Repository: ${REPO}`);
  console.log(`Branch: ${BRANCH}`);
  console.log(`Current branch HEAD: ${currentHeadSha}`);
  console.log(`Eligible old debug APKs: ${eligible.length}`);
  console.log(`Preserved newest artifacts: ${preserveIds.size}`);
  console.log(`Deletion candidates: ${deletions.length} (${bytes.toLocaleString()} bytes / ${formatGiB(bytes)} GiB)`);
  console.log("Preserving all Android candidate bundles and release archive artifacts.");
  console.log("Sample deletion candidates:");
  for (const artifact of deletions.slice(0, 12)) {
    console.log(`  ${artifact.id}  ${artifact.created_at}  ${artifact.name}  ${artifact.size_in_bytes} bytes`);
  }

  if (!process.argv.includes("--apply")) {
    console.log("\nDRY RUN ONLY. Nothing was deleted.");
    console.log(`To apply this exact reviewed scope: node scripts/cleanup-reviewed-actions-artifacts.mjs --apply --confirm-count ${deletions.length}`);
    return;
  }

  const confirmIndex = process.argv.indexOf("--confirm-count");
  const expectedCount = confirmIndex >= 0 ? Number(process.argv[confirmIndex + 1]) : NaN;
  if (!Number.isInteger(expectedCount) || expectedCount !== deletions.length) {
    throw new Error(`Confirmation count mismatch. Current candidate count is ${deletions.length}; no deletion performed.`);
  }

  const rl = readline.createInterface({ input: stdin, output: stdout });
  const answer = await rl.question(`Type DELETE ${deletions.length} to remove only these obsolete debug APK artifacts: `);
  rl.close();
  if (answer.trim() !== `DELETE ${deletions.length}`) {
    throw new Error("Confirmation did not match; no deletion performed.");
  }

  let deleted = 0;
  for (const artifact of deletions) {
    gh(["--method", "DELETE", `repos/${REPO}/actions/artifacts/${artifact.id}`]);
    deleted += 1;
    if (deleted % 50 === 0 || deleted === deletions.length) {
      console.log(`Deleted ${deleted}/${deletions.length}`);
    }
  }

  const remaining = eligibleArtifacts(listArtifacts(), currentHeadSha);
  const remainingIds = new Set(remaining.map((artifact) => artifact.id));
  const stillPresent = deletions.filter((artifact) => remainingIds.has(artifact.id)).length;
  console.log(`Deletion requests completed: ${deleted}`);
  console.log(`Deletion candidates still listed: ${stillPresent}`);
  if (stillPresent !== 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
