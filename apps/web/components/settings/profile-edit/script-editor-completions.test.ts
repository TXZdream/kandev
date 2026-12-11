import { describe, expect, it } from "vitest";
import {
  CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import {
  placeholderCompletionSource,
  promptMentionCompletionSource,
  type ScriptPlaceholder,
} from "./script-editor-completions";
import { instructionFileCompletionSource } from "@/app/office/agents/[id]/components/instruction-file-completions";
import type { PromptReference } from "@/lib/prompts/expand-prompt-references";

/** Runs a source with the cursor at `|` in `text`. */
function complete(source: CompletionSource, text: string) {
  const pos = text.indexOf("|");
  const doc = text.replace("|", "");
  const state = EditorState.create({ doc });
  return source(new CompletionContext(state, pos, true)) as CompletionResult | null;
}

const prompts: PromptReference[] = [
  { id: "1", name: "review", content: "Review this code carefully for bugs." },
  { id: "2", name: "release notes", content: "Write release notes." },
];

describe("promptMentionCompletionSource", () => {
  const source = promptMentionCompletionSource(prompts);

  it("suggests prompts at line start and after whitespace", () => {
    expect(complete(source, "@|")?.options.map((o) => o.label)).toEqual([
      "review",
      "release notes",
    ]);
    expect(complete(source, "run @re|")?.from).toBe(5);
  });

  it("does not suggest mid-word or without an @", () => {
    expect(complete(source, "mail@re|")).toBeNull();
    expect(complete(source, "review|")).toBeNull();
  });

  it("keeps matching across a multi-word prompt name", () => {
    expect(complete(source, "@release no|")?.from).toBe(1);
  });
});

describe("placeholderCompletionSource", () => {
  const placeholders: ScriptPlaceholder[] = [
    { key: "repo.path", description: "Repository", example: "/src", executor_types: [] },
    { key: "docker.image", description: "Image", example: "", executor_types: ["docker"] },
  ];

  it("filters placeholders by executor type", () => {
    const local = complete(placeholderCompletionSource(placeholders, "local"), "{{|");
    expect(local?.options.map((o) => o.label)).toEqual(["{{repo.path}}"]);
  });

  it("adds one closing pair for an unfinished token", () => {
    const result = complete(placeholderCompletionSource(placeholders), "{{re|");
    expect(result?.from).toBe(2);
    expect(result?.options[0].apply).toBe("repo.path}}");
  });

  it("replaces the remaining partial name before existing braces", () => {
    const result = complete(placeholderCompletionSource(placeholders), "{{re|po}}");
    expect(result?.to).toBe(6);
    expect(result?.options[0].apply).toBe("repo.path");
  });
});

describe("instructionFileCompletionSource", () => {
  it("suggests sibling files after a relative prefix", () => {
    const source = instructionFileCompletionSource(["AGENTS.md", "style.md"]);
    const result = complete(source, "see ../st|");
    expect(result?.from).toBe(7);
    expect(result?.options.map((o) => o.label)).toEqual(["AGENTS.md", "style.md"]);
    expect(complete(source, "plain|")).toBeNull();
  });
});
