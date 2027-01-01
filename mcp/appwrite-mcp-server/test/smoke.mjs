/**
 * Real stdio smoke test for the Wathaeqi Appwrite MCP server.
 *
 * Spawns the server with fake (non-secret) env values, performs an MCP
 * `initialize`, `tools/list`, and — when APPWRITE_LIVE_TEST=1 is set with
 * real APPWRITE_* values — a real read tool call. By default it verifies
 * the protocol handshake and that a read call fails gracefully (isError)
 * instead of crashing when the endpoint is unreachable.
 */
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const serverEntry = resolve(here, "..", "src", "index.ts");

const live = process.env.APPWRITE_LIVE_TEST === "1";

const child = spawn("node", ["--import", "tsx", serverEntry], {
  cwd: resolve(here, ".."),
  env: {
    ...process.env,
    APPWRITE_ENDPOINT:
      process.env.APPWRITE_ENDPOINT ?? "http://127.0.0.1:9/v1",
    APPWRITE_PROJECT_ID: process.env.APPWRITE_PROJECT_ID ?? "smoke-project",
    APPWRITE_API_KEY: process.env.APPWRITE_API_KEY ?? "smoke-key-not-real",
  },
  stdio: ["pipe", "pipe", "pipe"],
});

let buffer = "";
const pending = new Map();
let nextId = 1;
const stderrChunks = [];

child.stderr.on("data", chunk => stderrChunks.push(String(chunk)));
child.stdout.on("data", chunk => {
  buffer += String(chunk);
  for (;;) {
    const idx = buffer.indexOf("\n");
    if (idx < 0) break;
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    if (msg.id !== undefined && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});

function send(method, params) {
  const id = nextId++;
  const payload = { jsonrpc: "2.0", id, method, params };
  child.stdin.write(JSON.stringify(payload) + "\n");
  return new Promise((res, rej) => {
    pending.set(id, res);
    setTimeout(() => rej(new Error(`timeout waiting for ${method}`)), 30000);
  });
}

function notify(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}

const expectedTools = [
  "appwrite_list_databases",
  "appwrite_list_collections",
  "appwrite_list_documents",
  "appwrite_get_document",
  "appwrite_create_document",
  "appwrite_update_document",
  "appwrite_delete_document",
  "appwrite_list_users",
  "appwrite_get_user",
  "appwrite_create_user",
  "appwrite_delete_user",
  "appwrite_list_user_sessions",
  "appwrite_delete_user_sessions",
  "appwrite_list_buckets",
  "appwrite_list_files",
  "appwrite_get_file",
  "appwrite_delete_file",
  "appwrite_list_functions",
  "appwrite_get_function",
  "appwrite_list_executions",
  "appwrite_create_execution",
  "appwrite_get_execution",
];

try {
  const init = await send("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "wathaeqi-mcp-smoke", version: "1.0.0" },
  });
  if (!init.result?.serverInfo?.name?.includes("appwrite")) {
    throw new Error(`unexpected initialize result: ${JSON.stringify(init)}`);
  }
  console.log("initialize OK:", init.result.serverInfo);

  notify("notifications/initialized", {});

  const toolsRes = await send("tools/list", {});
  const names = (toolsRes.result?.tools ?? []).map(t => t.name);
  console.log(`tools/list OK (${names.length} tools)`);
  const missing = expectedTools.filter(name => !names.includes(name));
  if (missing.length) {
    throw new Error(`missing tools: ${missing.join(", ")}`);
  }

  const callRes = await send("tools/call", {
    name: "appwrite_list_databases",
    arguments: { limit: 1 },
  });
  const result = callRes.result;
  if (!result) throw new Error(`no result from tools/call: ${JSON.stringify(callRes)}`);
  if (live) {
    if (result.isError) {
      throw new Error(`live call failed: ${result.content?.[0]?.text}`);
    }
    console.log("live tools/call OK (real Appwrite read)");
  } else {
    // With a fake endpoint the call must fail gracefully, never crash/hang,
    // and must never leak the API key.
    const text = result.content?.[0]?.text ?? "";
    if (text.includes("smoke-key-not-real")) {
      throw new Error("API key leaked into tool result");
    }
    console.log("offline tools/call handled gracefully, isError =", Boolean(result.isError));
  }

  console.log("MCP SMOKE TEST PASSED");
} finally {
  child.kill();
}

if (stderrChunks.join("").includes("smoke-key-not-real")) {
  console.error("FAIL: API key leaked to stderr");
  process.exit(1);
}
