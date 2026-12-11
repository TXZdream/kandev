"use client";

import { memo } from "react";
import {
  DiffViewer as PierreDiffViewer,
  DiffViewInline as PierreDiffViewInline,
} from "./diff-viewer";
import type { FileDiffData, DiffComment, DiffCommentUpdate } from "@/lib/diff/types";
import type { RevertBlockInfo } from "./diff-viewer";
export type { RevertBlockInfo };

interface DiffViewerResolverProps {
  data: FileDiffData;
  enableComments?: boolean;
  sessionId?: string;
  onCommentAdd?: (comment: DiffComment) => void;
  onCommentDelete?: (commentId: string) => void;
  onCommentUpdate?: (commentId: string, updates: DiffCommentUpdate) => void;
  onCommentRun?: (comment: DiffComment) => void;
  comments?: DiffComment[];
  className?: string;
  compact?: boolean;
  hideHeader?: boolean;
  onOpenFile?: (filePath: string, repo?: string) => void;
  onPreviewMarkdown?: (filePath: string) => void;
  onRevert?: (filePath: string) => void;
  enableAcceptReject?: boolean;
  /** Render and navigate to the active task walkthrough. */
  enableWalkthroughAnnotations?: boolean;
  onRevertBlock?: (filePath: string, info: RevertBlockInfo) => void;
  wordWrap?: boolean;
  editable?: boolean;
  onModifiedContentChange?: (filePath: string, content: string) => void;
  /** Enable diff expansion. */
  enableExpansion?: boolean;
  /** Base git ref for fetching old content */
  baseRef?: string;
  /** Controlled expand-unchanged state */
  expandUnchanged?: boolean;
  /** Callback when expand-unchanged is toggled */
  onToggleExpandUnchanged?: () => void;
  /** Multi-repo subpath for the file (e.g. "kandev"); empty for single-repo. */
  repo?: string;
  taskId?: string | null;
  repositoryId?: string | null;
  status?: string | null;
  previousPath?: string | null;
  publishedBranch?: string | null;
  externalBaseBranch?: string | null;
}

export const DiffViewerResolved = memo(function DiffViewerResolved(props: DiffViewerResolverProps) {
  return <PierreDiffViewer {...props} />;
});

export function DiffViewInlineResolved({
  data,
  className,
}: {
  data: FileDiffData;
  className?: string;
}) {
  return <PierreDiffViewInline data={data} className={className} />;
}
