import mongoose from "mongoose";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../lib/AppError.js";
import {
  Conversation,
  MAX_ASSISTANT_MESSAGE_CHARS,
  MAX_CONVERSATION_MESSAGES,
} from "../models/Conversation.js";
import type { AiProvider } from "./aiProvider.js";
import { buildChatMessages, deriveTitle, stripTrailingHighSurrogate, type HistoryMessageLike } from "./chatContext.js";
import { releaseQuota, reserveQuota } from "./quota.js";

interface SendChatInput {
  userId: string;
  message: string;
  conversationId?: string;
  requestId: string;
  config: AppConfig;
  aiProvider: AiProvider;
  checkRateLimit: () => Promise<void>;
}

interface SendChatResult {
  conversation: { _id: mongoose.Types.ObjectId; title: string };
  pair: readonly unknown[];
}

const activeSends = new Map<string, { fingerprint: string; promise: Promise<SendChatResult> }>();

function conversationFullError(): AppError {
  return new AppError(409, "CONVERSATION_FULL", "Conversation has reached the 100-message limit. Start a new chat.");
}

/** Orchestrate POST /chat/send: ownership, idempotency, AI config, capacity, quota, provider, and atomic save. */
export async function sendChatMessage(input: SendChatInput): Promise<SendChatResult> {
  const { userId, message, conversationId, requestId, checkRateLimit } = input;
  // 1. Verify conversation ownership when conversationId is supplied
  const existingConv = conversationId
    ? await Conversation.findOne({ _id: conversationId, userId }).lean()
    : null;
  if (conversationId && !existingConv) {
    throw new AppError(404, "NOT_FOUND", "Conversation not found");
  }

  const key = `${userId}:${requestId}`;
  const fingerprint = JSON.stringify([message, existingConv?._id.toString() ?? "new"]);
  const active = activeSends.get(key);
  if (active) {
    if (active.fingerprint !== fingerprint) {
      throw new AppError(409, "REQUEST_CONFLICT", "requestId already used with different message content or conversation");
    }
    await checkRateLimit();
    return active.promise;
  }

  // Queue the work so the entry is visible before the saved-reply lookup starts.
  const promise = Promise.resolve()
    .then(() => completeSend(input, existingConv))
    .finally(() => activeSends.delete(key));
  activeSends.set(key, { fingerprint, promise });
  return promise;
}

async function completeSend(
  { userId, message, requestId, config, aiProvider, checkRateLimit }: SendChatInput,
  existingConv: { _id: mongoose.Types.ObjectId; messages: readonly HistoryMessageLike[] } | null
): Promise<SendChatResult> {
  // 2. Idempotency check by requestId
  const duplicateConv = await Conversation.findOne({
    userId,
    "messages.requestId": requestId,
  }).lean();

  if (duplicateConv) {
    if (existingConv && !duplicateConv._id.equals(existingConv._id)) {
      throw new AppError(409, "REQUEST_CONFLICT", "requestId already used in another conversation");
    }
    const msgIndex = duplicateConv.messages.findIndex((m) => m.requestId === requestId);
    if (!existingConv && msgIndex > 0) {
      throw new AppError(409, "REQUEST_CONFLICT", "requestId already used in an existing conversation");
    }
    const savedUserMsg = duplicateConv.messages[msgIndex];
    const savedAssistantMsg = duplicateConv.messages[msgIndex + 1];

    if (savedUserMsg.content !== message || !savedAssistantMsg) {
      throw new AppError(409, "REQUEST_CONFLICT", "requestId already used with different message content");
    }

    return {
      conversation: duplicateConv,
      pair: [savedUserMsg, savedAssistantMsg],
    };
  }

  // 3. Soft-fail if AI provider is not configured
  if (!aiProvider.isConfigured()) {
    throw new AppError(
      503,
      "AI_NOT_CONFIGURED",
      "AI isn't configured on this server. Set AI_API_KEY and restart."
    );
  }

  // 4. Capacity pre-check matching atomic filter (98 or fewer in -> ok; 99 or 100 -> 409)
  if (existingConv && existingConv.messages.length >= MAX_CONVERSATION_MESSAGES - 1) {
    throw conversationFullError();
  }

  // 5. Enforce the per-minute limit after replay, key and capacity checks
  await checkRateLimit();

  // 6. Build bounded context
  const contextMessages = buildChatMessages(
    (existingConv?.messages ?? []).map((m) => ({ role: m.role, content: m.content })),
    message
  );

  // 7. Reserve user + global daily quota
  const reservedAt = new Date();
  await reserveQuota(userId, config.USER_DAILY_LIMIT, config.GLOBAL_DAILY_LIMIT, reservedAt);

  // 8. Call AI provider (release quota on 429 BUSY; keep quota on other failures)
  let replyContent: string;
  try {
    const result = await aiProvider.generateReply({ messages: contextMessages });
    const capped = result.content.slice(0, MAX_ASSISTANT_MESSAGE_CHARS);
    replyContent = (capped.length === MAX_ASSISTANT_MESSAGE_CHARS
      ? stripTrailingHighSurrogate(capped)
      : capped).toWellFormed();
  } catch (err) {
    if (err instanceof AppError && err.code === "BUSY") {
      await releaseQuota(userId, reservedAt);
    }
    throw err;
  }
  if (!replyContent.trim()) {
    throw new AppError(502, "AI_PROVIDER_ERROR", "AI service returned an incomplete response");
  }

  // 9. Atomically persist [userMsg, assistantMsg] with timestamps
  const now = new Date();
  const userMsg = {
    role: "user" as const,
    content: message,
    requestId,
    createdAt: now,
  };
  const assistantMsg = {
    role: "assistant" as const,
    content: replyContent,
    createdAt: new Date(now.getTime() + 1),
  };

  if (existingConv) {
    const updated = await Conversation.findOneAndUpdate(
      {
        _id: existingConv._id,
        userId,
        "messages.98": mongoose.trusted({ $exists: false }),
      },
      {
        $push: { messages: { $each: [userMsg, assistantMsg] } },
      },
      { returnDocument: "after" }
    ).lean();

    if (!updated) {
      const stillExists = await Conversation.findOne({ _id: existingConv._id, userId })
        .select("_id")
        .lean();
      if (!stillExists) {
        throw new AppError(404, "NOT_FOUND", "Conversation not found");
      }
      throw conversationFullError();
    }

    return {
      conversation: updated,
      pair: updated.messages.slice(-2),
    };
  }

  const created = await Conversation.create({
    userId,
    title: deriveTitle(userMsg.content),
    messages: [userMsg, assistantMsg],
  });

  return {
    conversation: created,
    pair: created.messages.slice(-2),
  };
}
