import mongoose from "mongoose";
import { AppError } from "../lib/AppError.js";
import { isDuplicateKeyError } from "../lib/isDuplicateKeyError.js";
import { Usage } from "../models/Usage.js";

const DAILY_LIMIT_MESSAGE = "Demo daily limit reached; it resets at 00:00 UTC, 05:30 IST";

function getUtcDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function getNextUtcMidnight(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0));
}

export function getQuotaKeys(userId: string, now = new Date()): {
  userKey: string;
  globalKey: string;
  expiresAt: Date;
} {
  const dateKey = getUtcDateKey(now);
  return {
    userKey: `user:${userId}:${dateKey}`,
    globalKey: `global:${dateKey}`,
    expiresAt: getNextUtcMidnight(now),
  };
}

async function reserveUnit(key: string, limit: number, expiresAt: Date): Promise<void> {
  const increment = () =>
    Usage.findOneAndUpdate(
      { _id: key, count: mongoose.trusted({ $lt: limit }) },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: "after" }
    );

  try {
    // A concurrent first insert also raises a duplicate key, so try once more:
    // the document now exists and only a real limit can fail again.
    await increment().catch((err: unknown) => {
      if (!isDuplicateKeyError(err)) throw err;
      return increment();
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(429, "DAILY_LIMIT", DAILY_LIMIT_MESSAGE);
    }
    throw err;
  }
}

async function releaseUnit(key: string): Promise<void> {
  try {
    await Usage.updateOne(
      { _id: key, count: mongoose.trusted({ $gt: 0 }) },
      { $inc: { count: -1 } }
    );
  } catch (err) {
    console.warn("Quota compensation failed:", err instanceof Error ? err.name : "UnknownError");
  }
}

/** Atomically reserve 1 user unit then 1 global unit; releases user unit if global fails. */
export async function reserveQuota(
  userId: string,
  userLimit: number,
  globalLimit: number,
  now: Date
): Promise<void> {
  const { userKey, globalKey, expiresAt } = getQuotaKeys(userId, now);
  await reserveUnit(userKey, userLimit, expiresAt);

  try {
    await reserveUnit(globalKey, globalLimit, expiresAt);
  } catch (err) {
    await releaseUnit(userKey);
    throw err;
  }
}

/** Release both user and global quota units (e.g. when provider returns 429 BUSY). */
export async function releaseQuota(userId: string, reservedAt: Date): Promise<void> {
  const { userKey, globalKey } = getQuotaKeys(userId, reservedAt);
  await Promise.all([releaseUnit(userKey), releaseUnit(globalKey)]);
}
