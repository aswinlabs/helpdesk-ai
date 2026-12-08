/// <reference lib="es2024.string" />

import { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../lib/AppError.js";
import { requireAuth } from "../middleware/auth.js";
import { Conversation, MAX_USER_MESSAGE_CHARS } from "../models/Conversation.js";
import { Ticket } from "../models/Ticket.js";
import type { AiProvider } from "../services/aiProvider.js";
import { categoryMessage, getCatalog } from "../services/catalog.js";
import { sendChatMessage } from "../services/chatSend.js";

const CHAT_RATE_WINDOW_MS = 60 * 1000;
const HISTORY_LIST_LIMIT = 20;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const sendBodySchema = z
  .object({
    message: z.preprocess(
      (val, ctx) => {
        if (typeof val !== "string") return val;
        if (!val.isWellFormed()) {
          ctx.addIssue({ code: "custom", message: "Message must contain well-formed Unicode" });
          return z.NEVER;
        }
        return val.replace(CONTROL_CHARS_RE, "");
      },
      z
        .string({ error: "Message is required" })
        .trim()
        .min(1, "Message is required")
        .max(MAX_USER_MESSAGE_CHARS, `Message must be at most ${MAX_USER_MESSAGE_CHARS} characters`)
    ),
    conversationId: z.string().optional(),
    requestId: z.string().uuid("requestId must be a valid UUID").toLowerCase(),
    /** A tapped category: answered from the KB without an AI call. */
    category: z.string().optional(),
  })
  .strict()
  .refine(
    ({ category, message }) =>
      category === undefined || (getCatalog().has(category) && message === categoryMessage(category)),
    "Unknown category"
  );

interface MessageLike {
  _id?: mongoose.Types.ObjectId;
  role: "user" | "assistant";
  content: string;
  ui?: unknown;
  requestId?: string | null;
  createdAt: Date;
}

function serializeMessage(msg: MessageLike) {
  return {
    id: msg._id ? msg._id.toString() : undefined,
    role: msg.role,
    content: msg.content,
    ...(msg.ui ? { ui: msg.ui } : {}),
    ...(msg.requestId ? { requestId: msg.requestId } : {}),
    createdAt: msg.createdAt,
  };
}

function assertConversationId(id: unknown): void {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, "INVALID_ID", "Invalid conversation ID");
  }
}

/** Serialize messages, adding the saved ticket to any refund card that has one. */
async function serializeMessages(
  userId: string,
  conversationId: mongoose.Types.ObjectId,
  messages: readonly unknown[]
) {
  const serialized = messages.map((m) => serializeMessage(m as MessageLike));
  const isOffer = (ui: unknown) => (ui as { type?: unknown } | undefined)?.type === "refund_help";
  if (!serialized.some((m) => isOffer(m.ui))) return serialized;

  const tickets = await Ticket.find({ userId, conversationId }).lean();
  const byMessage = new Map(tickets.map((t) => [String(t.messageId), t]));
  return serialized.map((m) => {
    const ticket = byMessage.get(m.id ?? "");
    if (!ticket || !isOffer(m.ui)) return m;
    return { ...m, ui: { type: "refund_help", ticket: { id: ticket.ticketId, createdAt: ticket.createdAt } } };
  });
}

async function sendPair(
  res: Response,
  userId: string,
  conv: { _id: mongoose.Types.ObjectId; title: string },
  pair: readonly unknown[]
): Promise<void> {
  res.status(200).json({
    conversationId: conv._id.toString(),
    title: conv.title,
    messages: await serializeMessages(userId, conv._id, pair),
  });
}

/** Chat routes: /chat/send, /chat/history, /chat/history/:id (all requireAuth). */
export function createChatRouter(config: AppConfig, aiProvider: AiProvider): Router {
  const router = Router();
  const isTest = config.NODE_ENV === "test";
  const userLimiter = rateLimit({
    windowMs: CHAT_RATE_WINDOW_MS,
    limit: isTest ? 100 : 4,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.userId!,
    // Without an AI key the handler answers AI_NOT_CONFIGURED (or a replay), never BUSY.
    skip: () => !aiProvider.isConfigured(),
    handler: (_req, _res, next) => {
      next(new AppError(429, "BUSY", "AI service is busy, please try again shortly"));
    },
  });

  // Category taps cost no AI call, so they do not share the AI minute limit.
  const categoryLimiter = rateLimit({
    windowMs: CHAT_RATE_WINDOW_MS,
    limit: isTest ? 100 : 20,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.userId!,
    handler: (_req, _res, next) => {
      next(new AppError(429, "BUSY", "Too many requests, please try again shortly"));
    },
  });

  router.use(requireAuth(config.JWT_SECRET));

  router.get("/history", async (req, res, next) => {
    try {
      const userId = req.userId!;
      const docs = await Conversation.find({ userId })
        .select("_id title updatedAt")
        .sort({ updatedAt: -1 })
        .limit(HISTORY_LIST_LIMIT)
        .lean();

      res.status(200).json({
        conversations: docs.map((doc) => ({
          id: doc._id.toString(),
          title: doc.title,
          updatedAt: doc.updatedAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/history/:id", async (req, res, next) => {
    try {
      const id = req.params.id;
      assertConversationId(id);

      const conv = await Conversation.findOne({ _id: id, userId: req.userId! }).lean();
      if (!conv) {
        throw new AppError(404, "NOT_FOUND", "Conversation not found");
      }

      res.status(200).json({
        conversation: {
          id: conv._id.toString(),
          title: conv.title,
          updatedAt: conv.updatedAt,
          messages: await serializeMessages(req.userId!, conv._id, conv.messages),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/send", async (req, res, next) => {
    try {
      const userId = req.userId!;
      const { message, conversationId, requestId, category } = sendBodySchema.parse(req.body);
      if (conversationId !== undefined) assertConversationId(conversationId);

      const checkRateLimit = () =>
        new Promise<void>((resolve, reject) => {
          const limiter = category === undefined ? userLimiter : categoryLimiter;
          limiter(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
        });

      const result = await sendChatMessage({
        userId,
        message,
        conversationId,
        requestId,
        category,
        config,
        aiProvider,
        checkRateLimit,
      });

      await sendPair(res, userId, result.conversation, result.pair);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
