"use client";

import { useTranslation } from "react-i18next";

export function UnsavedChangesBadge() {
  const { t } = useTranslation();
  return (
    <span role="status" className="text-xs text-success">
      {t("common:unsavedChanges")}
    </span>
  );
}
