"use client";

import { useState, memo } from "react";
import { IconCheck, IconX, IconEdit, IconFilePlus, IconCopy } from "@tabler/icons-react";
import { GridSpinner } from "@/components/grid-spinner";
import { LineStat } from "@/components/diff-stat";
import { transformPathsInText } from "@/lib/utils";
import { copyToClipboard } from "@/lib/utils/copy-to-clipboard";
import type { Message } from "@/lib/types/http";
import { ExpandableRow } from "./expandable-row";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

type FileMutation = {
  type?: string;
  content?: string;
  diff?: string;
};

type ToolEditMetadata = {
  status?: "pending" | "running" | "complete" | "error";
  normalized?: { modify_file?: { file_path?: string; mutations?: FileMutation[] } };
};

type ToolEditMessageProps = {
  comment: Message;
  worktreePath?: string;
};

type LineCounts = { added: number; removed: number };

const NO_TOGGLE = () => undefined;

// EditStatusIcon renders the status glyph (complete/error/running) for an edit card.
function EditStatusIcon({ status }: { status: string | undefined }) {
  if (status === "complete") return <IconCheck className="h-3.5 w-3.5 text-green-500" />;
  if (status === "error") return <IconX className="h-3.5 w-3.5 text-red-500" />;
  if (status === "running") return <GridSpinner className="text-muted-foreground" />;
  return null;
}

// countDiffLines counts added and removed lines in a unified diff, skipping file headers.
function countDiffLines(diff: string): LineCounts {
  let added = 0;
  let removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) added += 1;
    else if (line.startsWith("-")) removed += 1;
  }
  return { added, removed };
}

// mutationLineCounts returns the line counts of an edit, or null when they are unknown.
function mutationLineCounts(mutation: FileMutation | undefined): LineCounts | null {
  if (mutation?.diff) return countDiffLines(mutation.diff);
  return null;
}

// getEditSummary returns the short header label for an edit/write card.
function getEditSummary(
  t: TFunction,
  content: string,
  worktreePath: string | undefined,
  writeLineCount: number,
): string {
  const baseSummary = transformPathsInText(content, worktreePath);
  if (writeLineCount > 0) {
    return t("task:editSummaryLines", { summary: baseSummary, count: writeLineCount });
  }
  return baseSummary;
}

// CopyPathButton copies the edited file's path.
function CopyPathButton({ filePath }: { filePath: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void copyToClipboard(filePath).then((success) => {
      if (!success) return;
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      className="opacity-0 group-hover/expandable:opacity-100 focus-visible:opacity-100 transition-opacity text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
      title={copied ? t("task:copied") : t("task:copyPath")}
      aria-label={copied ? t("task:copied") : t("task:copyPath")}
    >
      {copied ? (
        <IconCheck className="h-3.5 w-3.5 text-green-500" />
      ) : (
        <IconCopy className="h-3.5 w-3.5" />
      )}
    </button>
  );
}

// parseEditMetadata pulls the status, file path, and line counts out of a tool_edit message.
function parseEditMetadata(comment: Message) {
  const metadata = comment.metadata as ToolEditMetadata | undefined;
  const modifyFile = metadata?.normalized?.modify_file;
  const mutation = modifyFile?.mutations?.[0];
  const isWriteOperation = mutation?.type === "create";
  const writeLineCount =
    isWriteOperation && mutation?.content ? mutation.content.split("\n").length : 0;
  return {
    status: metadata?.status,
    filePath: modifyFile?.file_path,
    isWriteOperation,
    writeLineCount,
    lineCounts: isWriteOperation ? null : mutationLineCounts(mutation),
  };
}

// ToolEditMessage renders an edit/write tool call as one summary row. The code
// itself is reviewed on the pull request, so the row carries no diff.
export const ToolEditMessage = memo(function ToolEditMessage({
  comment,
  worktreePath,
}: ToolEditMessageProps) {
  const { t } = useTranslation();
  const { status, filePath, isWriteOperation, writeLineCount, lineCounts } =
    parseEditMetadata(comment);
  const Icon = isWriteOperation ? IconFilePlus : IconEdit;
  const summary = getEditSummary(t, comment.content, worktreePath, writeLineCount);

  return (
    <ExpandableRow
      message={comment}
      icon={<Icon className="h-4 w-4 text-muted-foreground" />}
      header={
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
            <span className="step-action font-mono text-xs text-muted-foreground">{summary}</span>
            {status !== "complete" && <EditStatusIcon status={status} />}
          </span>
          {lineCounts && (
            <LineStat
              added={lineCounts.added}
              removed={lineCounts.removed}
              className="font-mono font-normal"
            />
          )}
          {filePath && <CopyPathButton filePath={filePath} />}
        </div>
      }
      hasExpandableContent={false}
      isExpanded={false}
      onToggle={NO_TOGGLE}
    />
  );
});
