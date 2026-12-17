"use client";

import { useTranslation } from "react-i18next";

/** In-flow badge marking a task with unread messages; fixed size keeps row height. */
export function TaskUnreadDot({
  status = false,
  messages = true,
}: {
  status?: boolean;
  messages?: boolean;
}) {
  const { t } = useTranslation();
  const statusLabel = messages ? t("task:taskHasBothUpdates") : t("task:taskStatusChanged");
  const label = status ? statusLabel : t("task:taskHasUnreadMessages");
  return (
    <span
      role="img"
      data-testid="task-unread-dot"
      aria-label={label}
      title={label}
      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center"
    >
      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary" />
    </span>
  );
}
