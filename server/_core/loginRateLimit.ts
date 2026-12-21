import { createHmac } from "node:crypto";
import type { Request, Response } from "express";
import { TRPCError } from "@trpc/server";
import { ENV } from "./env";

type LoginRateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

type LoginRateLimitBucket = {
  attempts: number;
  windowStartedAt: number;
  blockedUntil: number;
};

const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_BUCKETS = 10_000;
const loginRateLimitBuckets = new Map<string, LoginRateLimitBucket>();

function hashLoginRateLimitKey(value: string): string {
  if (ENV.authSessionSecret.length < 32) {
    throw new Error("AUTH_SESSION_SECRET must contain at least 32 characters");
  }

  return createHmac("sha256", ENV.authSessionSecret)
    .update(value)
    .digest("hex");
}

function bucketExpiresAt(bucket: LoginRateLimitBucket): number {
  return Math.max(
    bucket.windowStartedAt + WINDOW_MS,
    bucket.blockedUntil
  );
}

function pruneExpiredBuckets(now: number): void {
  for (const [key, bucket] of loginRateLimitBuckets) {
    if (bucketExpiresAt(bucket) <= now) {
      loginRateLimitBuckets.delete(key);
    }
  }
}

function getCapacityRetryAfterSeconds(now: number): number {
  let earliestExpiry = Number.POSITIVE_INFINITY;
  for (const bucket of loginRateLimitBuckets.values()) {
    earliestExpiry = Math.min(earliestExpiry, bucketExpiresAt(bucket));
  }

  if (!Number.isFinite(earliestExpiry)) {
    return Math.ceil(WINDOW_MS / 1000);
  }

  return Math.max(1, Math.ceil((earliestExpiry - now) / 1000));
}

function consumeLoginRateLimit(
  keyHash: string,
  maxAttempts: number,
  now = Date.now()
): LoginRateLimitResult {
  let bucket = loginRateLimitBuckets.get(keyHash);

  // A block starts on the final failed attempt, not at the beginning of the
  // original window. Check it before resetting an older window so the caller
  // cannot resume attempts before the complete block duration has elapsed.
  if (bucket && bucket.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((bucket.blockedUntil - now) / 1000),
    };
  }

  if (bucket && now - bucket.windowStartedAt >= WINDOW_MS) {
    loginRateLimitBuckets.delete(keyHash);
    bucket = undefined;
  }

  if (!bucket) {
    if (loginRateLimitBuckets.size >= MAX_TRACKED_BUCKETS) {
      pruneExpiredBuckets(now);
    }

    // Do not evict active buckets: that would let an attacker reset another
    // account's protection by flooding the map with unique usernames/IPs.
    if (loginRateLimitBuckets.size >= MAX_TRACKED_BUCKETS) {
      return {
        allowed: false,
        retryAfterSeconds: getCapacityRetryAfterSeconds(now),
      };
    }

    bucket = {
      attempts: 0,
      windowStartedAt: now,
      blockedUntil: 0,
    };
    loginRateLimitBuckets.set(keyHash, bucket);
  }

  bucket.attempts += 1;
  if (bucket.attempts > maxAttempts) {
    bucket.blockedUntil = now + WINDOW_MS;
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(WINDOW_MS / 1000),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Appwrite Auth enforces provider-side limits. This process-local account/IP
 * guard adds a short-window layer without a separate legacy database rate-limit RPC.
 * Function instances are ephemeral, so this is defense in depth rather than
 * a durable cross-instance limiter. The in-memory bucket count is strictly
 * bounded; when full, new keys fail closed until an existing window expires.
 */
export async function enforceLoginRateLimit(
  req: Request,
  res: Response,
  username: string
): Promise<string> {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  const normalizedUsername = username.trim().toLowerCase();
  const ipKeyHash = hashLoginRateLimitKey(`login:ip:${clientIp}`);
  const accountIpKeyHash = hashLoginRateLimitKey(
    `login:account-ip:${normalizedUsername}:${clientIp}`
  );

  const ipLimit = consumeLoginRateLimit(ipKeyHash, 60);
  const accountIpLimit = consumeLoginRateLimit(accountIpKeyHash, 10);

  if (!ipLimit.allowed || !accountIpLimit.allowed) {
    const retryAfterSeconds = Math.max(
      1,
      ipLimit.allowed ? 0 : ipLimit.retryAfterSeconds,
      accountIpLimit.allowed ? 0 : accountIpLimit.retryAfterSeconds
    );
    res.setHeader("Retry-After", String(retryAfterSeconds));
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "تم تجاوز عدد محاولات تسجيل الدخول. حاول لاحقًا.",
    });
  }

  return accountIpKeyHash;
}

/** Clear only the account/IP bucket after successful authentication. */
export async function clearSuccessfulLoginRateLimit(
  accountIpKeyHash: string
): Promise<void> {
  loginRateLimitBuckets.delete(accountIpKeyHash);
}
