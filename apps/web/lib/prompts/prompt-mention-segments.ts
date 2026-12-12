export type PromptMentionSegment =
  | { kind: "text"; value: string }
  | { kind: "prompt"; value: string; name: string };

export { buildPromptMentionNames } from "./prompt-mention-parser";
