import mongoose, { Schema } from "mongoose";

export const MAX_CONVERSATION_TITLE_CHARS = 80;
export const MAX_USER_MESSAGE_CHARS = 2000;
export const MAX_ASSISTANT_MESSAGE_CHARS = 16000;
export const MAX_CONVERSATION_MESSAGES = 100;

const messageSchema = new Schema(
  {
    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true,
    },
    content: {
      type: String,
      required: true,
      maxlength: MAX_ASSISTANT_MESSAGE_CHARS,
    },
    requestId: {
      type: String,
      required: false,
    },
    category: String,
    // Cards shown with an assistant reply; shapes are in services/catalog.ts.
    ui: {
      type: Schema.Types.Mixed,
      required: false,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: true }
);

const conversationSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: MAX_CONVERSATION_TITLE_CHARS,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  { timestamps: true }
);

conversationSchema.index({ userId: 1, updatedAt: -1 });
conversationSchema.index({ userId: 1, "messages.requestId": 1 });

export const Conversation = mongoose.model("Conversation", conversationSchema);
