import mongoose from "mongoose";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../lib/AppError.js";
import { assertNoSensitiveData, hasServerSensitiveData } from "../lib/guardSensitiveData.js";
import {
  Conversation,
  MAX_ASSISTANT_MESSAGE_CHARS,
  MAX_CONVERSATION_MESSAGES,
} from "../models/Conversation.js";
import { NO_INFO_LINE } from "../prompts/systemPrompt.js";
import type { AiProvider } from "./aiProvider.js";
import { productsReply, type Reply } from "./catalog.js";
import { buildChatMessages, deriveTitle, type HistoryMessageLike } from "./chatContext.js";
import { getLocalChatReply, getTicketConsentReply, renderGroundedReply } from "./groundedReply.js";
import { releaseQuota, reserveQuota } from "./quota.js";

interface SendChatInput {
  userId: string;
  message: string;
  conversationId?: string;
  requestId: string;
  category?: string;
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
  assertNoSensitiveData(message, input.config);
  // 1. Verify conversation ownership when conversationId is supplied
  const existingConv = conversationId
    ? await Conversation.findOne({ _id: conversationId, userId }).lean()
    : null;
  if (conversationId && !existingConv) {
    throw new AppError(404, "NOT_FOUND", "Conversation not found");
  }

  const key = `${userId}:${requestId}`;
  const fingerprint = JSON.stringify([message, existingConv?._id.toString() ?? "new", input.category ?? null]);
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

/** Build bounded context, reserve quota and call the provider. */
async function generateAiReply(
  { userId, message, config, aiProvider }: SendChatInput,
  history: readonly HistoryMessageLike[]
): Promise<Reply> {
  const contextMessages = buildChatMessages(history, message);

  // Reserve user + global daily quota
  const reservedAt = new Date();
  await reserveQuota(userId, config.USER_DAILY_LIMIT, config.GLOBAL_DAILY_LIMIT, reservedAt);

  // Release quota on 429 BUSY; keep it on other failures
  try {
    const result = await aiProvider.generateReply({ messages: contextMessages });
    if (!result.content.slice(0, MAX_ASSISTANT_MESSAGE_CHARS).trim()) {
      throw new AppError(502, "AI_PROVIDER_ERROR", "AI service returned an incomplete response");
    }
    if (hasServerSensitiveData(result.content, config)) return { content: NO_INFO_LINE };
    return renderGroundedReply(result.content);
  } catch (err) {
    if (err instanceof AppError && err.code === "BUSY") {
      await releaseQuota(userId, reservedAt);
    }
    throw err;
  }
}

async function completeSend(
  input: SendChatInput,
  existingConv: { _id: mongoose.Types.ObjectId; messages: readonly HistoryMessageLike[] } | null
): Promise<SendChatResult> {
  const { userId, message, requestId, category, config, aiProvider, checkRateLimit } = input;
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

    if (savedUserMsg?.content !== message || savedUserMsg.category !== category || !savedAssistantMsg) {
      throw new AppError(409, "REQUEST_CONFLICT", "requestId already used with different message content or category");
    }

    return {
      conversation: duplicateConv,
      pair: [savedUserMsg, savedAssistantMsg],
    };
  }

  const ticketConsent = category === undefined ? getTicketConsentReply(message, existingConv?.messages.at(-1)) : null;

  // 3. Soft-fail if AI provider is not configured
  if (category === undefined && !ticketConsent && !aiProvider.isConfigured()) {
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

  // 6-8. Use a local reply when possible, otherwise call the provider.
  const localReply = category === undefined ? getLocalChatReply(message) : null;
  const categoryReply = category === undefined ? undefined : productsReply(category);
  if (category !== undefined && !categoryReply) {
    throw new AppError(400, "VALIDATION_ERROR", "Unknown category");
  }
  const reply = categoryReply ?? ticketConsent ?? (
    localReply ? { content: localReply } : await generateAiReply(input, existingConv?.messages ?? [])
  );

  // 9. Atomically persist [userMsg, assistantMsg] with timestamps
  const now = new Date();
  const userMsg = {
    role: "user" as const,
    content: message,
    requestId,
    ...(category === undefined ? {} : { category }),
    createdAt: now,
  };
  const assistantMsg = {
    role: "assistant" as const,
    content: reply.content,
    ...(reply.ui ? { ui: reply.ui } : {}),
    createdAt: new Date(now.getTime() + 1),
  };

  if (existingConv) {
    const updated = await Conversation.findOneAndUpdate(
      {
        _id: existingConv._id,
        userId,
        "messages.98": mongoose.trusted({ $exists: false }),
        // Consent applies only while the offer is still the last saved message.
        ...(ticketConsent && { [`messages.${existingConv.messages.length}`]: mongoose.trusted({ $exists: false }) }),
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
      if (ticketConsent) {
        throw new AppError(409, "CONVERSATION_UPDATED", "This chat changed. Reload it and check the latest message.");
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
