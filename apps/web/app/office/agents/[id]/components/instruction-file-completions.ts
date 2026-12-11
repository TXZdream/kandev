import type {
  CompletionContext,
  CompletionResult,
  CompletionSource,
} from "@codemirror/autocomplete";
// Resolved when the editor asks for completions, not at import: this is an
// editor callback, not a component, so there is no hook to bind.
import { t } from "@/lib/i18n";

/** Suggests sibling instruction filenames after a relative `./` or `../` prefix. */
export function instructionFileCompletionSource(filenames: string[]): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const typed = context.matchBefore(/\.{1,2}\/[\w.-]*$/);
    if (!typed) return null;
    const prefix = typed.text.startsWith("../") ? "../" : "./";
    return {
      from: typed.from + prefix.length,
      options: filenames.map((name) => ({
        label: name,
        displayLabel: `${prefix}${name}`,
        detail: t("office:instructionFileCompletionDetail"),
        type: "file",
      })),
      validFor: /^[\w.-]*$/,
    };
  };
}
