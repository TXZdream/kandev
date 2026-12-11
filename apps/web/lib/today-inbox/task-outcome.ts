import type { Message } from "@/lib/types/http";

const OUTCOME_MAX_CHARS = 160;
const AGENT_TEXT_TYPES = new Set(["message", "content"]);

/** Strips the markdown that would read as noise in a one-line summary. */
function plainLine(text: string): string {
  return text
    .replace(/`{3}[\s\S]*?`{3}/g, " ")
    .split("\n")
    .map((line) => line.replace(/^\s*(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/(\*\*|__|\*|_|`)(.+?)\1/g, "$2")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function firstSentence(text: string): string {
  const match = text.match(/^.*?(?:[.!?](?:\s|$)|[。！？])/);
  const sentence = (match ? match[0] : text).trim();
  return sentence.length > OUTCOME_MAX_CHARS
    ? `${sentence.slice(0, OUTCOME_MAX_CHARS - 1).trimEnd()}…`
    : sentence;
}

/**
 * The task's outcome in one sentence: the start of the agent's newest text
 * reply. Messages may arrive in any order; tool output and status lines never
 * count as the outcome.
 */
export function outcomeFromMessages(messages: Message[]): string | undefined {
  const replies = messages
    .filter((m) => m.author_type === "agent" && AGENT_TEXT_TYPES.has(m.type) && m.content.trim())
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const reply of replies) {
    const line = plainLine(reply.content);
    if (line) return firstSentence(line);
  }
  return undefined;
}
