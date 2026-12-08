import mongoose, { Schema } from "mongoose";

export const MIN_ORDER_NUMBER_CHARS = 3;
export const MAX_ORDER_NUMBER_CHARS = 40;
export const MAX_TICKET_DESCRIPTION_CHARS = 500;

/** A refund help request. It is only stored: nothing sends it to a support team. */
const ticketSchema = new Schema(
  {
    ticketId: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    messageId: { type: Schema.Types.ObjectId, required: true },
    orderNumber: { type: String, required: true, maxlength: MAX_ORDER_NUMBER_CHARS },
    description: { type: String, required: true, maxlength: MAX_TICKET_DESCRIPTION_CHARS },
  },
  { timestamps: true }
);

// One ticket per refund card, however often it is submitted.
ticketSchema.index({ userId: 1, messageId: 1 }, { unique: true });
ticketSchema.index({ userId: 1, conversationId: 1 });

export const Ticket = mongoose.model("Ticket", ticketSchema);
