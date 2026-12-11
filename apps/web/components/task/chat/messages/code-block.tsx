"use client";

import type { ReactNode } from "react";
import { useEditorProvider } from "@/hooks/use-editor-resolver";
import { CodeMirrorCodeBlock } from "@/components/editors/codemirror/codemirror-code-block";
import { ShikiCodeBlock } from "@/components/editors/shiki/shiki-code-block";

type CodeBlockProps = {
  children: ReactNode;
  className?: string;
};

export function CodeBlock(props: CodeBlockProps) {
  const provider = useEditorProvider("chat-code-block");
  if (provider === "codemirror") return <CodeMirrorCodeBlock {...props} />;
  return <ShikiCodeBlock {...props} />;
}
