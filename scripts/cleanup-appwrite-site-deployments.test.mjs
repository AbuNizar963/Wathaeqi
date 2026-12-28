import test from "node:test";
import assert from "node:assert/strict";
import { selectRetentionSet } from "./cleanup-appwrite-site-deployments.mjs";

const deployment = (id, date, options = {}) => ({
  $id: id,
  $createdAt: date,
  activate: options.activate ?? false,
  status: options.status ?? "ready",
});

test("retains the active deployment and the four newest ready backups", () => {
  const rows = [
    deployment("active", "2026-12-28T12:00:00Z", { activate: true }),
    ...Array.from({ length: 6 }, (_, index) =>
      deployment(
        `backup-${index}`,
        `2026-12-${String(27 - index).padStart(2, "0")}T12:00:00Z`
      )
    ),
  ];
  const plan = selectRetentionSet(rows, "active");
  assert.equal(plan.retainedIds.size, 5);
  assert.deepEqual(
    plan.deletions.map(item => item.$id),
    ["backup-4", "backup-5"]
  );
});

test("does not count failed or in-progress builds as backups", () => {
  const rows = [
    deployment("active", "2026-12-28T12:00:00Z", { activate: true }),
    deployment("backup", "2026-12-27T12:00:00Z"),
    deployment("failed", "2026-12-26T12:00:00Z", { status: "failed" }),
    deployment("building", "2026-12-25T12:00:00Z", { status: "building" }),
  ];
  const plan = selectRetentionSet(rows, "active");
  assert.equal(plan.retainedBackupCount, 1);
  assert.deepEqual(plan.deletions, []);
});

test("fails closed if active deployment cannot be proven", () => {
  assert.throws(
    () =>
      selectRetentionSet(
        [deployment("candidate", "2026-12-28T12:00:00Z")],
        "missing"
      ),
    /active deployment/
  );
});

test("fails closed if active deployment is not ready", () => {
  assert.throws(
    () =>
      selectRetentionSet(
        [
          deployment("active", "2026-12-28T12:00:00Z", {
            activate: true,
            status: "building",
          }),
        ],
        "active"
      ),
    /not in ready state/
  );
});
