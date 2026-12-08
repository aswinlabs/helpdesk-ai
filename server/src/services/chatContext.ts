import { MAX_CONVERSATION_TITLE_CHARS } from "../models/Conversation.js";
import { buildSystemPrompt } from "../prompts/systemPrompt.js";
import type { AiMessage } from "./aiProvider.js";

const MAX_HISTORY_MESSAGES = 20;
const MAX_HISTORY_CHARS = 3000;

export interface HistoryMessageLike {
  role: "user" | "assistant";
  content: string;
}

/** Strip a trailing unpaired high surrogate left by UTF-16 slice(). */
export function stripTrailingHighSurrogate(text: string): string {
  return text.replace(/[\uD800-\uDBFF]$/, "");
}

/** Derive a safe conversation title (max 80 chars) from the first user message. */
export function deriveTitle(firstMessage: string): string {
  const normalized = firstMessage.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_CONVERSATION_TITLE_CHARS) {
    return normalized;
  }
  return stripTrailingHighSurrogate(normalized.slice(0, MAX_CONVERSATION_TITLE_CHARS)).trimEnd();
}

/** Build bounded LLM context: system prompt + recent history (<=20 msgs, <=3000 chars) + new message. */
export function buildChatMessages(
  history: readonly HistoryMessageLike[],
  newUserContent: string
): AiMessage[] {
  const recent = history.slice(-MAX_HISTORY_MESSAGES);
  const selected: AiMessage[] = [];
  let charBudget = MAX_HISTORY_CHARS;

  for (let i = recent.length - 1; i >= 0 && charBudget > 0; i--) {
    const item = recent[i];
    if (item.content.length > charBudget) {
      const content = stripTrailingHighSurrogate(item.content.slice(0, charBudget));
      if (content) selected.push({ role: item.role, content });
      charBudget = 0;
      break;
    }
    charBudget -= item.content.length;
    selected.push({ role: item.role, content: item.content });
  }

  selected.reverse();
  return [
    { role: "system", content: buildSystemPrompt(newUserContent) },
    ...selected,
    { role: "user", content: newUserContent },
  ];
}
