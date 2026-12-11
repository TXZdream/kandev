import type {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
} from "@codemirror/autocomplete";
import type { PromptReference } from "@/lib/prompts/expand-prompt-references";

export type ScriptPlaceholder = {
  key: string;
  description: string;
  example: string;
  executor_types: string[];
};

function rank(index: number): number {
  return -index;
}

/** Suggests `{{placeholder}}` keys after `{{`, filtered by executor type. */
export function placeholderCompletionSource(
  placeholders: ScriptPlaceholder[],
  executorType?: string,
): CompletionSource {
  const available = executorType
    ? placeholders.filter(
        (p) => p.executor_types.length === 0 || p.executor_types.includes(executorType),
      )
    : placeholders;
  return (context: CompletionContext): CompletionResult | null => {
    const typed = context.matchBefore(/\{\{[\w.]*$/);
    if (!typed) return null;
    const from = typed.from + 2;
    const line = context.state.doc.lineAt(context.pos);
    const after = line.text.slice(context.pos - line.from);
    const closedSuffix = after.match(/^([\w.]*)\}\}/);
    const to = context.pos + (closedSuffix?.[1].length ?? 0);
    const options: Completion[] = available.map((p, i) => ({
      label: `{{${p.key}}}`,
      displayLabel: `{{${p.key}}}`,
      detail: p.description,
      info: p.example ? `Example: ${p.example}` : undefined,
      type: "variable",
      apply: closedSuffix ? p.key : `${p.key}}}`,
      boost: rank(i),
    }));
    return { from, to, options, filter: false };
  };
}

function isMentionStart(text: string, atIndex: number): boolean {
  if (atIndex === 0) return true;
  const charBefore = text[atIndex - 1];
  return charBefore === " " || charBefore === "\t" || charBefore === "\r";
}

function previewContent(content: string): string {
  const firstLine = content.split("\n")[0]?.trim() ?? "";
  return firstLine.length > 80 ? `${firstLine.slice(0, 80)}…` : firstLine;
}

/**
 * Suggests saved custom prompts as `@name` mentions, only where a mention may
 * start: line start or after whitespace, matching `matchPromptMention`.
 */
export function promptMentionCompletionSource(prompts: PromptReference[]): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const typed = context.matchBefore(/@[^@]*$/);
    if (!typed) return null;
    const line = context.state.doc.lineAt(typed.from);
    if (!isMentionStart(line.text, typed.from - line.from)) return null;
    const options: Completion[] = prompts.map((prompt, i) => ({
      label: prompt.name,
      displayLabel: `@${prompt.name}`,
      detail: previewContent(prompt.content),
      type: "text",
      boost: rank(i),
    }));
    return { from: typed.from + 1, options, validFor: /^[^@]*$/ };
  };
}
