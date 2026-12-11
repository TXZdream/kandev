import { fileViewerExtension } from "@/lib/plugins/file-viewer-selection";
import Link from "@/components/routing/app-link";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
export function FindFileViewer({ path }: { path: string }) {
  const extension = fileViewerExtension(path);
  const { t } = useTranslation();
  const query = new URLSearchParams({ tab: "browse" });
  if (extension) query.set("extension", extension);
  return (
    <Button className="max-md:min-h-11 [@media(pointer:coarse)]:min-h-11" asChild variant="outline">
      <Link href={`/settings/plugins?${query}`}>{t("plugins:viewerFindPlugin")}</Link>
    </Button>
  );
}
