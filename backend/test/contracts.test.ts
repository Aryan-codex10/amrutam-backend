import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const root = new URL("../../", import.meta.url);
test("PostgreSQL schema and migration retain required defaults and constraints", async () => {
  const schema = await readFile(new URL("database/schema.sql", root), "utf8"),
    migration = await readFile(
      new URL("backend/scripts/migrate-existing-demo-db.ts", root),
      "utf8",
    );
  assert.match(schema, /UNIQUE\(patient_id, idempotency_key\)/i);
  assert.match(schema, /slot_id varchar\(36\) not null unique/i);
  assert.match(schema, /CREATE TABLE audit_logs/i);
  assert.match(schema, /created_at timestamptz not null default now\(\)/i);
  for (const [table, column] of [
    ["users", "created_at"],
    ["consultations", "created_at"],
    ["prescriptions", "created_at"],
    ["payments", "created_at"],
    ["audit_logs", "occurred_at"],
  ])
    assert.ok(
      migration.includes(`["${table}", "${column}"]`),
      `migration must restore ${table}.${column} default`,
    );
});
test("OpenAPI contract and reviewer demo cues remain present", async () => {
  const api = await readFile(new URL("api/openapi.yaml", root), "utf8"),
    demo = await readFile(new URL("docs/demo-script.md", root), "utf8");
  assert.equal((api.match(/requestBody:/g) || []).length, 8);
  assert.match(
    api,
    /\/api\/v1\/doctors\/\{doctor_id\}\/availability:\s+parameters:\s+- \{in: path, name: doctor_id, required: true/,
  );
  assert.match(
    api,
    /\/api\/v1\/consultations\/\{consultation_id\}\/status:\s+parameters:\s+- \{in: path, name: consultation_id, required: true/,
  );
  assert.match(
    api,
    /\/api\/v1\/consultations\/\{consultation_id\}\/prescriptions:\s+parameters:\s+- \{in: path, name: consultation_id, required: true/,
  );
  for (const route of [
    "/api/v1/auth/register",
    "/api/v1/consultations",
    "/api/v1/admin/analytics",
    "/metrics",
  ])
    assert.ok(api.includes(route), `missing ${route}`);
  for (const cue of ["0:00", "1:10", "2:20", "3:15", "4:05"])
    assert.ok(demo.includes(cue), `missing ${cue}`);
});
