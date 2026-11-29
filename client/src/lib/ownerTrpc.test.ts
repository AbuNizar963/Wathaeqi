import { describe, expect, it } from "vitest";
import { trpc } from "./trpc";
import { ownerTrpc } from "./ownerTrpc";

describe("owner tRPC compatibility client", () => {
  it("uses the same React provider context as the application client", () => {
    expect(ownerTrpc).toBe(trpc);
  });
});
