import { afterEach, describe, expect, it, vi } from "vitest";

const loadRateLimiter = async () => {
  vi.resetModules();
  vi.stubEnv(
    "AUTH_SESSION_SECRET",
    "test-only-session-secret-with-more-than-32-chars"
  );
  return import("./loginRateLimit");
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Appwrite login rate limiter", () => {
  it("blocks the eleventh attempt for the same account and IP", async () => {
    const { enforceLoginRateLimit } = await loadRateLimiter();
    const req = {
      ip: "192.0.2.10",
      socket: { remoteAddress: "192.0.2.10" },
    } as never;
    const res = { setHeader: vi.fn() } as never;

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await expect(
        enforceLoginRateLimit(req, res, "AbuNizar")
      ).resolves.toBeTypeOf("string");
    }

    await expect(
      enforceLoginRateLimit(req, res, "AbuNizar")
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(res.setHeader).toHaveBeenCalledWith("Retry-After", "900");
  });

  it("clears the account/IP bucket after successful authentication", async () => {
    const { clearSuccessfulLoginRateLimit, enforceLoginRateLimit } =
      await loadRateLimiter();
    const req = {
      ip: "192.0.2.11",
      socket: { remoteAddress: "192.0.2.11" },
    } as never;
    const res = { setHeader: vi.fn() } as never;

    let key = "";
    for (let attempt = 0; attempt < 10; attempt += 1) {
      key = await enforceLoginRateLimit(req, res, "AbuNizar");
    }
    await clearSuccessfulLoginRateLimit(key);

    await expect(enforceLoginRateLimit(req, res, "AbuNizar")).resolves.toBe(
      key
    );
  });

  it("bounds tracked account and IP buckets under high-cardinality login traffic", async () => {
    const { enforceLoginRateLimit } = await loadRateLimiter();
    const res = { setHeader: vi.fn() } as never;

    for (let attempt = 0; attempt < 5_000; attempt += 1) {
      const clientIp = `client-${attempt}`;
      const req = {
        ip: clientIp,
        socket: { remoteAddress: clientIp },
      } as never;

      await expect(
        enforceLoginRateLimit(req, res, `user-${attempt}`)
      ).resolves.toBeTypeOf("string");
    }

    const overflowIp = "client-over-capacity";
    const overflowRequest = {
      ip: overflowIp,
      socket: { remoteAddress: overflowIp },
    } as never;

    await expect(
      enforceLoginRateLimit(overflowRequest, res, "overflow-user")
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(res.setHeader).toHaveBeenCalledWith(
      "Retry-After",
      expect.stringMatching(/^\\d+$/)
    );
  });

  it("keeps an account/IP block active for the full delay after the final failed attempt", async () => {
    vi.useFakeTimers();
    try {
      const { enforceLoginRateLimit } = await loadRateLimiter();
      const req = {
        ip: "192.0.2.20",
        socket: { remoteAddress: "192.0.2.20" },
      } as never;
      const res = { setHeader: vi.fn() } as never;

      for (let attempt = 0; attempt < 10; attempt += 1) {
        await expect(
          enforceLoginRateLimit(req, res, "delayed-block-user")
        ).resolves.toBeTypeOf("string");
      }

      vi.advanceTimersByTime(10 * 60 * 1_000);
      await expect(
        enforceLoginRateLimit(req, res, "delayed-block-user")
      ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });

      vi.advanceTimersByTime(5 * 60 * 1_000 + 1);
      await expect(
        enforceLoginRateLimit(req, res, "delayed-block-user")
      ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });

      vi.advanceTimersByTime(10 * 60 * 1_000 - 1);
      await expect(
        enforceLoginRateLimit(req, res, "delayed-block-user")
      ).resolves.toBeTypeOf("string");
    } finally {
      vi.useRealTimers();
    }
  });

  it("enforces the per-IP ceiling across different account names", async () => {
    const { enforceLoginRateLimit } = await loadRateLimiter();
    const req = {
      ip: "192.0.2.12",
      socket: { remoteAddress: "192.0.2.12" },
    } as never;
    const res = { setHeader: vi.fn() } as never;

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await expect(
        enforceLoginRateLimit(req, res, `user-${attempt}`)
      ).resolves.toBeTypeOf("string");
    }

    await expect(
      enforceLoginRateLimit(req, res, "another-user")
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});
