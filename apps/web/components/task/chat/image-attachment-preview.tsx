"use client";

import { memo } from "react";
import { IconX } from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

export type ImageAttachment = {
  id: string;
  data: string; // Base64-encoded image data (without data: prefix)
  mimeType: string; // "image/png", "image/jpeg", "image/gif", "image/webp"
  preview: string; // Data URL for preview display
  size: number; // File size in bytes
  width: number; // Image width in pixels
  height: number; // Image height in pixels
};

// Supported image types
export const SUPPORTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

// Size limits
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB per image
export const MAX_TOTAL_SIZE = 20 * 1024 * 1024;

type ImageAttachmentPreviewProps = {
  attachments: ImageAttachment[];
  onRemove: (id: string) => void;
  disabled?: boolean;
};

export const ImageAttachmentPreview = memo(function ImageAttachmentPreview({
  attachments,
  onRemove,
  disabled = false,
}: ImageAttachmentPreviewProps) {
  const { t } = useTranslation();
  if (attachments.length === 0) return null;

  return (
    <div className="flex gap-1.5 px-3 pt-2 flex-wrap">
      {attachments.map((attachment) => (
        <div
          key={attachment.id}
          className={cn(
            "relative group rounded-md overflow-hidden border border-border bg-muted/30",
            disabled && "opacity-50",
          )}
        >
          <img
            src={attachment.preview}
            alt={t("task:attachmentPreview")}
            className="h-10 w-10 object-cover"
          />

          {/* Remove button - inside the image bounds */}
          {!disabled && (
            <button
              type="button"
              onClick={() => onRemove(attachment.id)}
              className={cn(
                "absolute top-0.5 right-0.5 p-0.5 rounded-full",
                "bg-black/70 text-white",
                "opacity-0 group-hover:opacity-100 transition-opacity",
                "hover:bg-black/90 cursor-pointer",
                "focus:outline-none focus:ring-1 focus:ring-white/50",
              )}
              aria-label={t("task:removeImage")}
            >
              <IconX className="h-2.5 w-2.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
});
