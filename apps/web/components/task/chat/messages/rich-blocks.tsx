"use client";

import { IconBrain, IconExternalLink, IconPhoto } from "@tabler/icons-react";
import type { Message } from "@/lib/types/http";
import type { ContentBlock, RichMetadata } from "@/components/task/chat/types";
import { TodoMessage } from "@/components/task/chat/messages/todo-message";
import { ImagePreviewDialog } from "@/components/task/chat/image-preview-dialog";
import { useTranslation } from "react-i18next";

export function RichBlocks({ comment }: { comment: Message }) {
  const { t } = useTranslation();
  const metadata = comment.metadata as RichMetadata | undefined;
  if (!metadata) return null;

  const hasTodos = (metadata.todos ?? []).length > 0;
  const contentBlocks = (metadata.content_blocks ?? []).filter(
    (b) => b.type === "image" || b.type === "resource_link",
  );

  return (
    <>
      {metadata.thinking && (
        <div className="mt-3 rounded-md border border-border/50 bg-background/60 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground mb-1 uppercase tracking-wide">
            <IconBrain className="h-3.5 w-3.5" />
            <span>{t("task:thinking")}</span>
          </div>
          <div className="whitespace-pre-wrap text-foreground/80">{metadata.thinking}</div>
        </div>
      )}
      {hasTodos && <TodoMessage comment={comment} />}
      {contentBlocks.length > 0 &&
        contentBlocks.map((block, i) => <ContentBlockView key={i} block={block} />)}
    </>
  );
}

function ContentBlockView({ block }: { block: ContentBlock }) {
  const { t } = useTranslation();
  switch (block.type) {
    case "image":
      return (
        <div className="mt-3 rounded-md border border-border/50 bg-background/60 p-2">
          <div className="flex items-center gap-2 text-muted-foreground mb-1 text-xs uppercase tracking-wide">
            <IconPhoto className="h-3.5 w-3.5" />
            <span>{t("task:image")}</span>
          </div>
          {block.data && (
            <ImagePreviewDialog
              src={block.uri || `data:${block.mime_type || "image/png"};base64,${block.data}`}
              alt={t("task:agentImage")}
              thumbnailClassName="max-h-96 max-w-full rounded transition-opacity hover:opacity-90"
            />
          )}
          {block.uri && !block.data && (
            <ImagePreviewDialog
              src={block.uri}
              alt={t("task:agentImage")}
              thumbnailClassName="max-h-96 max-w-full rounded transition-opacity hover:opacity-90"
            />
          )}
        </div>
      );
    case "resource_link":
      return (
        <a
          href={block.uri}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center gap-2 rounded-md border border-border/50 bg-background/60 px-3 py-2 text-xs hover:bg-muted/50 transition-colors cursor-pointer"
        >
          <IconExternalLink className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <div className="min-w-0">
            <div className="font-medium text-foreground truncate">
              {block.title || block.name || block.uri}
            </div>
            {block.description && (
              <div className="text-muted-foreground truncate">{block.description}</div>
            )}
          </div>
        </a>
      );
    default:
      return null;
  }
}
