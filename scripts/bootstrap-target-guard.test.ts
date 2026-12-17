import assert from "node:assert/strict";
import test from "node:test";
import { validateBootstrapAdminTarget } from "./bootstrap-target-guard.ts";

const safe = {
  NODE_ENV: "test",
  PGHOST: "127.0.0.1",
  PGPORT: "5432",
  PGUSER: "jerry_test_admin",
  PGPASSWORD: "local-only-test-secret",
  PGDATABASE: "postgres",
};

test("accepts a complete loopback-only bootstrap administrator target", () => {
  assert.doesNotThrow(() => validateBootstrapAdminTarget(safe));
});

test("rejects bootstrap execution outside test mode", () => {
  assert.throws(() => validateBootstrapAdminTarget({ ...safe, NODE_ENV: "production" }), /NODE_ENV=test/);
});

test("rejects remote bootstrap administrator hosts before connection", () => {
  assert.throws(() => validateBootstrapAdminTarget({ ...safe, PGHOST: "db.example.com" }), /loopback host/);
});

test("rejects empty and malformed hosts", () => {
  assert.throws(() => validateBootstrapAdminTarget({ ...safe, PGHOST: "" }), /loopback host/);
  assert.throws(() => validateBootstrapAdminTarget({ ...safe, PGHOST: "127.0.0.1.evil.example" }), /loopback host/);
});

test("accepts IPv6 loopback", () => {
  assert.doesNotThrow(() => validateBootstrapAdminTarget({ ...safe, PGHOST: "::1" }));
});

test("rejects invalid ports", () => {
  for (const PGPORT of ["0", "65536", "-1", "not-a-port", "5432.5"]) {
    assert.throws(() => validateBootstrapAdminTarget({ ...safe, PGPORT }), /valid TCP port/);
  }
});

test("requires all administrative credentials and the declared database", () => {
  for (const key of ["PGUSER", "PGPASSWORD", "PGDATABASE"] as const) {
    const env = { ...safe, [key]: "" };
    assert.throws(() => validateBootstrapAdminTarget(env), /are required/);
  }
});

test("rejects a non-maintenance administrative database", () => {
  assert.throws(() => validateBootstrapAdminTarget({ ...safe, PGDATABASE: "jerry_production" }), /maintenance database/);
});
