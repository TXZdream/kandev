"use client";

import { useMemo } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { vscodeDark, vscodeLight } from "@uiw/codemirror-theme-vscode";
import { autocompletion, type CompletionSource } from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import { Prec, type Extension } from "@codemirror/state";
import { useTheme } from "@/components/theme/app-theme";
import { getCodeMirrorExtension } from "@/lib/languages";
import { EDITOR_FONT_FAMILY, EDITOR_FONT_SIZE } from "@/lib/theme/editor-theme";
import type { PromptReference } from "@/lib/prompts/expand-prompt-references";
import {
  placeholderCompletionSource,
  promptMentionCompletionSource,
  type ScriptPlaceholder,
} from "./script-editor-completions";

/** Compute editor height from content lines (min 80px, max 400px). */
export function computeEditorHeight(value: string, minLines = 3): string {
  const lineCount = Math.max((value || "").split("\n").length, minLines);
  const lineHeight = 19;
  const padding = 16;
  const height = Math.min(Math.max(lineCount * lineHeight + padding, 80), 400);
  return `${height}px`;
}

type ScriptEditorProps = {
  value: string;
  onChange: (value: string) => void;
  language?: string;
  height?: string | number;
  placeholders?: ScriptPlaceholder[];
  executorType?: string;
  /** Custom completions; take precedence over `placeholders`. */
  completionSource?: CompletionSource;
  /** Saved custom prompts suggested as `@name` mentions alongside other completions. */
  mentionPrompts?: PromptReference[];
  readOnly?: boolean;
  lineNumbers?: "on" | "off";
  /** When true, Tab moves focus instead of indenting. */
  tabFocusMode?: boolean;
  ariaLabel?: string;
  testId?: string;
};

function resolveCompletionSources(
  props: Pick<
    ScriptEditorProps,
    "completionSource" | "placeholders" | "executorType" | "mentionPrompts"
  >,
): CompletionSource[] {
  const sources: CompletionSource[] = [];
  if (props.completionSource) sources.push(props.completionSource);
  else if (props.placeholders && props.placeholders.length > 0) {
    sources.push(placeholderCompletionSource(props.placeholders, props.executorType));
  }
  if (props.mentionPrompts && props.mentionPrompts.length > 0) {
    sources.push(promptMentionCompletionSource(props.mentionPrompts));
  }
  return sources;
}

const BASE_THEME = EditorView.theme({
  "&": { fontSize: `${EDITOR_FONT_SIZE}px` },
  ".cm-scroller": { fontFamily: EDITOR_FONT_FAMILY },
  ".cm-content": { padding: "8px 0" },
  "&.cm-focused": { outline: "none" },
});

// Read-only editors sit one step off the theme's editor background, keeping its text contrast.
// Highest precedence so the surface wins over the editor theme's own background.
const READ_ONLY_THEMES = {
  dark: Prec.highest(EditorView.theme({ "&": { backgroundColor: "#2a2a2a" } }, { dark: true })),
  light: Prec.highest(EditorView.theme({ "&": { backgroundColor: "#f3f3f3" } })),
};

function useScriptEditorExtensions({
  language,
  completionSource,
  placeholders,
  executorType,
  mentionPrompts,
  ariaLabel,
}: Pick<
  ScriptEditorProps,
  "completionSource" | "placeholders" | "executorType" | "mentionPrompts" | "ariaLabel"
> & { language: string }): Extension[] {
  return useMemo(() => {
    const sources = resolveCompletionSources({
      completionSource,
      placeholders,
      executorType,
      mentionPrompts,
    });
    const extensions: Extension[] = [BASE_THEME, EditorView.lineWrapping];
    const languageExtension = getCodeMirrorExtension(language);
    if (languageExtension) extensions.push(languageExtension);
    if (sources.length > 0) extensions.push(autocompletion({ override: sources }));
    if (ariaLabel) extensions.push(EditorView.contentAttributes.of({ "aria-label": ariaLabel }));
    return extensions;
  }, [language, completionSource, placeholders, executorType, mentionPrompts, ariaLabel]);
}

export function ScriptEditor({
  value,
  onChange,
  language = "shell",
  height = "300px",
  placeholders,
  executorType,
  completionSource,
  mentionPrompts,
  readOnly = false,
  lineNumbers = "on",
  tabFocusMode = false,
  ariaLabel,
  testId,
}: ScriptEditorProps) {
  const { theme, systemTheme } = useTheme();
  const effectiveTheme = theme === "system" ? systemTheme : theme;
  const baseExtensions = useScriptEditorExtensions({
    language,
    completionSource,
    placeholders,
    executorType,
    mentionPrompts,
    ariaLabel,
  });
  const extensions = useMemo(
    () =>
      readOnly
        ? [...baseExtensions, READ_ONLY_THEMES[effectiveTheme === "dark" ? "dark" : "light"]]
        : baseExtensions,
    [baseExtensions, readOnly, effectiveTheme],
  );
  return (
    <div data-testid={testId} className="h-full w-full">
      <CodeMirror
        value={value}
        onChange={onChange}
        height={typeof height === "number" ? `${height}px` : height}
        theme={effectiveTheme === "dark" ? vscodeDark : vscodeLight}
        extensions={extensions}
        readOnly={readOnly}
        editable={!readOnly}
        indentWithTab={!tabFocusMode}
        basicSetup={{
          lineNumbers: lineNumbers === "on",
          foldGutter: false,
          highlightActiveLine: false,
          highlightActiveLineGutter: false,
          autocompletion: false,
        }}
      />
    </div>
  );
}
