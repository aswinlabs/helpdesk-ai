import { randomBytes } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../lib/AppError.js";
import { assertNoSensitiveData } from "../lib/guardSensitiveData.js";
import { isDuplicateKeyError } from "../lib/isDuplicateKeyError.js";
import { hasUnsafeTextControls, hasVisibleText } from "../lib/textControls.js";
import { requireAuth } from "../middleware/auth.js";
import { Conversation } from "../models/Conversation.js";
import {
  MAX_ORDER_NUMBER_CHARS,
  MAX_TICKET_DESCRIPTION_CHARS,
  MIN_ORDER_NUMBER_CHARS,
  Ticket,
} from "../models/Ticket.js";

const TICKET_RATE_WINDOW_MS = 15 * 60 * 1000;

const objectId = z.string().refine((value) => mongoose.isObjectIdOrHexString(value), "Invalid ID");

const ticketBodySchema = z
  .object({
    conversationId: objectId,
    messageId: objectId,
    orderNumber: z
      .string({ error: "Order number is required" })
      .trim()
      .min(MIN_ORDER_NUMBER_CHARS, "Enter your order number")
      .max(MAX_ORDER_NUMBER_CHARS, `Order number must be at most ${MAX_ORDER_NUMBER_CHARS} characters`)
      .refine((value) => value.isWellFormed() && hasVisibleText(value) &&
        !hasUnsafeTextControls(value) && !/[\t\r\n\p{Zl}\p{Zp}]/u.test(value), "Enter a valid order number"),
    description: z
      .string({ error: "Description is required" })
      .trim()
      .min(1, "Describe the problem")
      .max(MAX_TICKET_DESCRIPTION_CHARS, `Description must be at most ${MAX_TICKET_DESCRIPTION_CHARS} characters`)
      .refine((value) => value.isWellFormed() && hasVisibleText(value) &&
        !hasUnsafeTextControls(value), "Enter a valid description"),
  })
  .strict();

function ticketResponse(ticket: { ticketId: string; createdAt: Date }, created: boolean) {
  return { ticket: { id: ticket.ticketId, createdAt: ticket.createdAt }, created };
}

/** POST /chat/tickets (requireAuth). */
export function createTicketRouter(config: AppConfig): Router {
  const router = Router();
  const limiter = rateLimit({
    windowMs: TICKET_RATE_WINDOW_MS,
    limit: config.NODE_ENV === "test" ? 100 : 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.userId!,
    handler: (_req, _res, next) => {
      next(new AppError(429, "RATE_LIMITED", "Too many requests, please try again later"));
    },
  });

  router.post("/", requireAuth(config.JWT_SECRET), async (req, res, next) => {
    try {
      const userId = req.userId!;
      const { orderNumber, description } = req.body ?? {};
      if (typeof orderNumber === "string") assertNoSensitiveData(orderNumber, config);
      if (typeof description === "string") assertNoSensitiveData(description, config);
      const body = ticketBodySchema.parse(req.body);
      const { conversationId, messageId } = body;
      const card = { userId, conversationId, messageId };

      // A resubmission gets its ticket back without using the limit.
      const existing = await Ticket.findOne(card).lean();
      if (existing) {
        res.status(200).json(ticketResponse(existing, false));
        return;
      }

      await new Promise<void>((resolve, reject) => {
        limiter(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });

      const conversation = await Conversation.findOne({ _id: conversationId, userId }).select("messages").lean();
      const message = conversation?.messages.find((m) => String(m._id) === messageId.toLowerCase());
      if (message?.role !== "assistant" || (message.ui as { type?: unknown } | undefined)?.type !== "refund_help") {
        throw new AppError(404, "NOT_FOUND", "Refund request not found");
      }

      try {
        const ticket = await Ticket.create({
          ...body,
          userId,
          ticketId: `RF-${randomBytes(8).toString("hex").toUpperCase()}`,
        });
        res.status(201).json(ticketResponse(ticket, true));
      } catch (err) {
        // Two submissions at once: the unique index keeps the first.
        const winner = isDuplicateKeyError(err) ? await Ticket.findOne(card).lean() : null;
        if (!winner) throw err;
        res.status(200).json(ticketResponse(winner, false));
      }
    } catch (err) {
      next(err);
    }
  });

  return router;
}
