import process from "node:process";
import { pathToFileURL } from "node:url";

const DEFAULT_ENDPOINT = "https://fra.cloud.appwrite.io/v1";
const DEFAULT_PROJECT_ID = "wathaeqi";
const DEFAULT_SITE_ID = "6afe175b001ec2bc89f0";
const BACKUP_COUNT = 4;
const PAGE_SIZE = 100;

function required(value, name) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function newestFirst(a, b) {
  return Date.parse(b.$createdAt) - Date.parse(a.$createdAt);
}

export function selectRetentionSet(deployments, activeDeploymentId) {
  if (!activeDeploymentId)
    throw new Error("The Appwrite site has no active deployment ID.");
  const activeMatches = deployments.filter(
    deployment => deployment.$id === activeDeploymentId
  );
  if (activeMatches.length !== 1 || activeMatches[0].activate !== true) {
    throw new Error(
      "Could not prove the active deployment from the site and deployment list."
    );
  }
  if (activeMatches[0].status !== "ready") {
    throw new Error(
      "The active deployment is not in ready state; refusing cleanup."
    );
  }

  const backups = deployments
    .filter(
      deployment =>
        deployment.$id !== activeDeploymentId &&
        deployment.status === "ready" &&
        deployment.activate === false
    )
    .sort(newestFirst);

  const retainedBackupIds = new Set(
    backups.slice(0, BACKUP_COUNT).map(deployment => deployment.$id)
  );
  const retainedIds = new Set([activeDeploymentId, ...retainedBackupIds]);
  const deletions = backups.slice(BACKUP_COUNT).sort(newestFirst);

  return {
    retainedIds,
    deletions,
    retainedBackupCount: retainedBackupIds.size,
  };
}

async function main() {
  const apiKey = required(process.env.APPWRITE_API_KEY, "APPWRITE_API_KEY");
  const endpoint = (process.env.APPWRITE_ENDPOINT || DEFAULT_ENDPOINT).replace(
    /\/$/,
    ""
  );
  const projectId = process.env.APPWRITE_PROJECT_ID || DEFAULT_PROJECT_ID;
  const siteId = process.env.APPWRITE_SITE_ID || DEFAULT_SITE_ID;
  const dryRun = process.env.DRY_RUN === "true";

  async function request(path, options = {}) {
    const response = await fetch(`${endpoint}${path}`, {
      ...options,
      headers: {
        "X-Appwrite-Project": projectId,
        "X-Appwrite-Key": apiKey,
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `Appwrite API ${response.status} for ${path}: ${detail.slice(0, 500)}`
      );
    }
    if (response.status === 204) return null;
    return response.json();
  }

  const sitePath = `/sites/${encodeURIComponent(siteId)}`;
  const site = await request(sitePath);
  if (site.$id !== siteId)
    throw new Error("Appwrite returned an unexpected site ID.");

  async function listAllDeployments() {
    const all = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const query = new URLSearchParams();
      query.append(
        "queries[]",
        JSON.stringify({ method: "limit", values: [PAGE_SIZE] })
      );
      query.append(
        "queries[]",
        JSON.stringify({ method: "offset", values: [offset] })
      );
      const page = await request(`${sitePath}/deployments?${query.toString()}`);
      if (!Array.isArray(page.deployments)) {
        throw new Error(
          "Appwrite deployment list response is missing deployments."
        );
      }
      all.push(...page.deployments);
      if (page.deployments.length < PAGE_SIZE || all.length >= page.total)
        break;
    }
    return all;
  }

  const before = await listAllDeployments();
  const activeId = site.deploymentId;
  const plan = selectRetentionSet(before, activeId);
  const candidates = plan.deletions;

  console.log(`Site: ${siteId}; active deployment: ${activeId}`);
  console.log(
    `Deployments found: ${before.length}; ready backups retained: ${plan.retainedBackupCount}`
  );
  console.log(`Eligible old ready deployments: ${candidates.length}`);
  console.log(
    `Deployment bytes before: ${before.reduce((sum, item) => sum + (item.totalSize || 0), 0)}`
  );

  if (dryRun) {
    console.log("DRY_RUN enabled: no deployments were deleted.");
    return;
  }

  for (const candidate of candidates) {
    if (plan.retainedIds.has(candidate.$id) || candidate.$id === activeId) {
      throw new Error(
        `Safety check blocked deletion of protected deployment ${candidate.$id}.`
      );
    }

    const freshSite = await request(sitePath);
    if (freshSite.deploymentId !== activeId) {
      throw new Error(
        "The active deployment changed during cleanup; stopping immediately."
      );
    }

    const fresh = await request(
      `${sitePath}/deployments/${encodeURIComponent(candidate.$id)}`
    );
    if (
      fresh.$id !== candidate.$id ||
      fresh.activate !== false ||
      fresh.status !== "ready" ||
      fresh.resourceId !== siteId ||
      plan.retainedIds.has(fresh.$id)
    ) {
      throw new Error(
        `Deployment ${candidate.$id} no longer meets safe-deletion conditions.`
      );
    }

    await request(
      `${sitePath}/deployments/${encodeURIComponent(candidate.$id)}`,
      { method: "DELETE" }
    );
    console.log(`Deleted old inactive deployment: ${candidate.$id}`);
  }

  const [siteAfter, after] = await Promise.all([
    request(sitePath),
    listAllDeployments(),
  ]);
  if (siteAfter.deploymentId !== activeId) {
    throw new Error(
      "Post-cleanup verification failed: the active deployment ID changed."
    );
  }
  const activeAfter = after.find(deployment => deployment.$id === activeId);
  if (
    !activeAfter ||
    activeAfter.activate !== true ||
    activeAfter.status !== "ready"
  ) {
    throw new Error(
      "Post-cleanup verification failed: production deployment is not active and ready."
    );
  }

  const readyBackupsAfter = after.filter(
    deployment =>
      deployment.$id !== activeId &&
      deployment.status === "ready" &&
      deployment.activate === false
  );
  const expectedBackupIds = [...plan.retainedIds].filter(id => id !== activeId);
  if (
    readyBackupsAfter.length < expectedBackupIds.length ||
    expectedBackupIds.some(
      id => !readyBackupsAfter.some(deployment => deployment.$id === id)
    )
  ) {
    throw new Error(
      "Post-cleanup verification failed: one or more retained backups are missing."
    );
  }

  console.log(`Deployments remaining: ${after.length}`);
  console.log(`Ready backups verified: ${expectedBackupIds.length}`);
  console.log(
    `Deployment bytes after: ${after.reduce((sum, item) => sum + (item.totalSize || 0), 0)}`
  );
  console.log(
    `Cleanup completed. Deleted: ${candidates.length}. User documents and databases were not accessed.`
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch(error => {
    console.error(`Cleanup failed safely: ${error.message}`);
    process.exitCode = 1;
  });
}
