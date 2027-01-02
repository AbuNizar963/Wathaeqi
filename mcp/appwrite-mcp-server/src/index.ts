import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  Client,
  Databases,
  ExecutionMethod,
  Functions,
  ID,
  Query,
  Storage,
  Users,
} from "node-appwrite";
import { z } from "zod";

/**
 * Wathaeqi Appwrite MCP connector (stdio).
 *
 * Configuration comes ONLY from environment variables:
 *   APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY
 * Optional: APPWRITE_READ_ONLY=1/true, APPWRITE_DATABASE_ID, APPWRITE_BUCKET_ID.
 * No secret is ever hard-coded, logged, or returned to the MCP client.
 */

const endpoint = process.env.APPWRITE_ENDPOINT?.trim();
const projectId = process.env.APPWRITE_PROJECT_ID?.trim();
const apiKey = process.env.APPWRITE_API_KEY?.trim();
const readOnly = /^(1|true|yes)$/i.test(
  process.env.APPWRITE_READ_ONLY?.trim() ?? ""
);
const defaultDatabaseId = process.env.APPWRITE_DATABASE_ID?.trim() || undefined;
const defaultBucketId = process.env.APPWRITE_BUCKET_ID?.trim() || undefined;

if (!endpoint || !projectId || !apiKey) {
  console.error(
    "Missing required environment variables: APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY"
  );
  process.exit(1);
}

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(projectId)
  .setKey(apiKey);

const databases = new Databases(client);
const users = new Users(client);
const storage = new Storage(client);
const functions = new Functions(client);

const server = new McpServer({ name: "wathaeqi-appwrite", version: "1.0.0" });

type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function ok(value: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
  };
}

function fail(error: unknown): ToolResult {
  const message =
    error instanceof Error ? error.message : "Unknown Appwrite error";
  // Never echo credentials back to the MCP client.
  const safe = message
    .split(apiKey ?? "")
    .join("[redacted]")
    .slice(0, 1000);
  return {
    content: [{ type: "text", text: `Appwrite error: ${safe}` }],
    isError: true,
  };
}

function assertWritable(): void {
  if (readOnly) {
    throw new Error(
      "Server is in read-only mode (APPWRITE_READ_ONLY). Write tools are disabled."
    );
  }
}

const idSchema = z
  .string()
  .min(1)
  .max(36)
  .regex(/^[A-Za-z0-9._-]+$/, "Invalid Appwrite ID");

const paginationSchema = {
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).max(10000).optional(),
};

function buildQueries(limit?: number, offset?: number): string[] {
  const queries: string[] = [];
  if (limit !== undefined) queries.push(Query.limit(limit));
  if (offset !== undefined) queries.push(Query.offset(offset));
  return queries;
}

function resolveDatabaseId(input?: string): string {
  const value = input?.trim() || defaultDatabaseId;
  if (!value)
    throw new Error("databaseId is required (or set APPWRITE_DATABASE_ID)");
  return value;
}

function resolveBucketId(input?: string): string {
  const value = input?.trim() || defaultBucketId;
  if (!value)
    throw new Error("bucketId is required (or set APPWRITE_BUCKET_ID)");
  return value;
}

/* ------------------------------- Databases ------------------------------ */

server.registerTool(
  "appwrite_list_databases",
  {
    description: "List Appwrite databases (Databases.list).",
    inputSchema: paginationSchema,
  },
  async ({ limit, offset }) => {
    try {
      return ok(await databases.list(buildQueries(limit, offset)));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_list_collections",
  {
    description: "List collections in a database.",
    inputSchema: {
      databaseId: idSchema.optional(),
      ...paginationSchema,
    },
  },
  async ({ databaseId, limit, offset }) => {
    try {
      return ok(
        await databases.listCollections(
          resolveDatabaseId(databaseId),
          buildQueries(limit, offset)
        )
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_list_attributes",
  {
    description: "List attributes of a collection.",
    inputSchema: {
      databaseId: idSchema.optional(),
      collectionId: idSchema,
      ...paginationSchema,
    },
  },
  async ({ databaseId, collectionId, limit, offset }) => {
    try {
      return ok(
        await databases.listAttributes(
          resolveDatabaseId(databaseId),
          collectionId,
          buildQueries(limit, offset)
        )
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_list_documents",
  {
    description:
      "List documents in a collection. Optional filters: equal field/value pairs, search term, and ordering.",
    inputSchema: {
      databaseId: idSchema.optional(),
      collectionId: idSchema,
      equalField: z.string().min(1).max(255).optional(),
      equalValues: z
        .array(z.union([z.string(), z.number(), z.boolean()]))
        .max(100)
        .optional(),
      search: z.string().min(1).max(255).optional(),
      orderField: z.string().min(1).max(255).optional(),
      orderDirection: z.enum(["asc", "desc"]).optional(),
      ...paginationSchema,
    },
  },
  async ({
    databaseId,
    collectionId,
    equalField,
    equalValues,
    search,
    orderField,
    orderDirection,
    limit,
    offset,
  }) => {
    try {
      const queries = buildQueries(limit, offset);
      if (equalField && equalValues && equalValues.length > 0) {
        queries.push(Query.equal(equalField, equalValues));
      }
      if (search) queries.push(Query.search("fulltext", search));
      if (orderField) {
        queries.push(
          orderDirection === "asc"
            ? Query.orderAsc(orderField)
            : Query.orderDesc(orderField)
        );
      }
      return ok(
        await databases.listDocuments(
          resolveDatabaseId(databaseId),
          collectionId,
          queries
        )
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_get_document",
  {
    description: "Get a single document by ID.",
    inputSchema: {
      databaseId: idSchema.optional(),
      collectionId: idSchema,
      documentId: idSchema,
    },
  },
  async ({ databaseId, collectionId, documentId }) => {
    try {
      return ok(
        await databases.getDocument(
          resolveDatabaseId(databaseId),
          collectionId,
          documentId
        )
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_create_document",
  {
    description:
      "Create a document. documentId defaults to a generated unique ID when omitted or 'unique'.",
    inputSchema: {
      databaseId: idSchema.optional(),
      collectionId: idSchema,
      documentId: z.string().min(1).max(36).optional(),
      data: z.record(z.string(), z.unknown()),
      permissions: z.array(z.string().max(255)).max(100).optional(),
    },
  },
  async ({ databaseId, collectionId, documentId, data, permissions }) => {
    try {
      assertWritable();
      const resolvedId =
        !documentId || documentId === "unique" ? ID.unique() : documentId;
      return ok(
        await databases.createDocument(
          resolveDatabaseId(databaseId),
          collectionId,
          resolvedId,
          data,
          permissions
        )
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_update_document",
  {
    description: "Update (patch) a document's data.",
    inputSchema: {
      databaseId: idSchema.optional(),
      collectionId: idSchema,
      documentId: idSchema,
      data: z.record(z.string(), z.unknown()),
      permissions: z.array(z.string().max(255)).max(100).optional(),
    },
  },
  async ({ databaseId, collectionId, documentId, data, permissions }) => {
    try {
      assertWritable();
      return ok(
        await databases.updateDocument(
          resolveDatabaseId(databaseId),
          collectionId,
          documentId,
          data,
          permissions
        )
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_delete_document",
  {
    description: "Delete a document by ID.",
    inputSchema: {
      databaseId: idSchema.optional(),
      collectionId: idSchema,
      documentId: idSchema,
    },
  },
  async ({ databaseId, collectionId, documentId }) => {
    try {
      assertWritable();
      await databases.deleteDocument(
        resolveDatabaseId(databaseId),
        collectionId,
        documentId
      );
      return ok({ deleted: true, documentId });
    } catch (error) {
      return fail(error);
    }
  }
);

/* --------------------------------- Users -------------------------------- */

server.registerTool(
  "appwrite_list_users",
  {
    description: "List users (Users.list).",
    inputSchema: paginationSchema,
  },
  async ({ limit, offset }) => {
    try {
      return ok(await users.list(buildQueries(limit, offset)));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_get_user",
  {
    description: "Get a single user by ID.",
    inputSchema: { userId: idSchema },
  },
  async ({ userId }) => {
    try {
      return ok(await users.get(userId));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_create_user",
  {
    description:
      "Create a user with email + password. The password is sent only to Appwrite and never returned.",
    inputSchema: {
      userId: z.string().min(1).max(36).optional(),
      email: z.string().email().max(254),
      password: z.string().min(8).max(256),
      name: z.string().min(1).max(128).optional(),
    },
  },
  async ({ userId, email, password, name }) => {
    try {
      assertWritable();
      const resolvedId = !userId || userId === "unique" ? ID.unique() : userId;
      return ok(await users.create(resolvedId, email, password, name));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_delete_user",
  {
    description: "Delete a user by ID.",
    inputSchema: { userId: idSchema },
  },
  async ({ userId }) => {
    try {
      assertWritable();
      await users.delete(userId);
      return ok({ deleted: true, userId });
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_list_user_sessions",
  {
    description: "List sessions for a user.",
    inputSchema: { userId: idSchema },
  },
  async ({ userId }) => {
    try {
      // node-appwrite 31 listSessions accepts only { userId, total? }.
      return ok(await users.listSessions({ userId }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_delete_user_sessions",
  {
    description: "Delete (revoke) all sessions for a user.",
    inputSchema: { userId: idSchema },
  },
  async ({ userId }) => {
    try {
      assertWritable();
      await users.deleteSessions(userId);
      return ok({ sessionsDeleted: true, userId });
    } catch (error) {
      return fail(error);
    }
  }
);

/* -------------------------------- Storage ------------------------------- */

server.registerTool(
  "appwrite_list_buckets",
  {
    description: "List storage buckets.",
    inputSchema: paginationSchema,
  },
  async ({ limit, offset }) => {
    try {
      return ok(await storage.listBuckets(buildQueries(limit, offset)));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_get_bucket",
  {
    description: "Get a single bucket by ID.",
    inputSchema: { bucketId: idSchema.optional() },
  },
  async ({ bucketId }) => {
    try {
      return ok(await storage.getBucket(resolveBucketId(bucketId)));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_list_files",
  {
    description: "List files in a bucket.",
    inputSchema: {
      bucketId: idSchema.optional(),
      ...paginationSchema,
    },
  },
  async ({ bucketId, limit, offset }) => {
    try {
      return ok(
        await storage.listFiles(
          resolveBucketId(bucketId),
          buildQueries(limit, offset)
        )
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_get_file",
  {
    description: "Get file metadata by ID.",
    inputSchema: {
      bucketId: idSchema.optional(),
      fileId: idSchema,
    },
  },
  async ({ bucketId, fileId }) => {
    try {
      return ok(await storage.getFile(resolveBucketId(bucketId), fileId));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_get_file_download_url",
  {
    description:
      "Return the authenticated download URL for a file (metadata only; the URL embeds project credentials server-side and must be handled carefully).",
    inputSchema: {
      bucketId: idSchema.optional(),
      fileId: idSchema,
    },
  },
  async ({ bucketId, fileId }) => {
    try {
      const url = await storage.getFileDownload(
        resolveBucketId(bucketId),
        fileId
      );
      return ok({ fileId, downloadUrl: String(url) });
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_delete_file",
  {
    description: "Delete a file by ID.",
    inputSchema: {
      bucketId: idSchema.optional(),
      fileId: idSchema,
    },
  },
  async ({ bucketId, fileId }) => {
    try {
      assertWritable();
      await storage.deleteFile(resolveBucketId(bucketId), fileId);
      return ok({ deleted: true, fileId });
    } catch (error) {
      return fail(error);
    }
  }
);

/* ------------------------------- Functions ------------------------------ */

server.registerTool(
  "appwrite_list_functions",
  {
    description: "List Appwrite functions.",
    inputSchema: paginationSchema,
  },
  async ({ limit, offset }) => {
    try {
      return ok(await functions.list(buildQueries(limit, offset)));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_get_function",
  {
    description: "Get a single function by ID.",
    inputSchema: { functionId: idSchema },
  },
  async ({ functionId }) => {
    try {
      return ok(await functions.get(functionId));
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_list_executions",
  {
    description: "List executions for a function.",
    inputSchema: {
      functionId: idSchema,
      ...paginationSchema,
    },
  },
  async ({ functionId, limit, offset }) => {
    try {
      return ok(
        await functions.listExecutions({
          functionId,
          queries: buildQueries(limit, offset),
        })
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_create_execution",
  {
    description:
      "Create (run) an execution. body is sent as-is; method defaults to POST.",
    inputSchema: {
      functionId: idSchema,
      executionId: z.string().min(1).max(36).optional(),
      body: z.string().max(100000).optional(),
      async: z.boolean().optional(),
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
      headers: z.record(z.string(), z.string()).optional(),
    },
  },
  async ({
    functionId,
    executionId,
    body,
    async: asyncFlag,
    method,
    headers,
  }) => {
    try {
      assertWritable();
      const resolvedId =
        !executionId || executionId === "unique" ? ID.unique() : executionId;
      return ok(
        await functions.createExecution({
          functionId,
          body: body ?? "",
          async: asyncFlag ?? false,
          xpath: resolvedId === "/" ? undefined : resolvedId,
          method: ExecutionMethod[method ?? "POST"],
          headers,
        })
      );
    } catch (error) {
      return fail(error);
    }
  }
);

server.registerTool(
  "appwrite_get_execution",
  {
    description: "Get a single execution by ID.",
    inputSchema: {
      functionId: idSchema,
      executionId: idSchema,
    },
  },
  async ({ functionId, executionId }) => {
    try {
      return ok(await functions.getExecution(functionId, executionId));
    } catch (error) {
      return fail(error);
    }
  }
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(error => {
  console.error(
    "Fatal MCP server error:",
    error instanceof Error ? error.message : error
  );
  process.exit(1);
});
