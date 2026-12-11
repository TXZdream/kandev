"use client";

import { memo } from "react";
import { cn, toRelativePath } from "@/lib/utils";

type FilePathTextProps = {
  filePath: string;
  worktreePath?: string;
  variant?: "badge" | "list-item" | "link";
  className?: string;
};

const variantStyles = {
  badge:
    "text-xs text-muted-foreground/60 truncate font-mono bg-muted/30 px-1.5 py-0.5 rounded block w-full",
  "list-item": "px-2 py-1 font-mono text-muted-foreground truncate block w-full",
  link: "text-xs font-mono text-muted-foreground/60 truncate block w-full",
};

/** Shows a tool-call file path relative to the session worktree. */
export const FilePathText = memo(function FilePathText({
  filePath,
  worktreePath,
  variant = "badge",
  className = "",
}: FilePathTextProps) {
  return (
    <span className={cn(variantStyles[variant], className)} title={filePath}>
      {toRelativePath(filePath, worktreePath)}
    </span>
  );
});
