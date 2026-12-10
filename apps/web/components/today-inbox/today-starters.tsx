"use client";

import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";

const EMPTY_REPOSITORIES: never[] = [];

/** Starting points for an empty workspace, named after its first repository. */
export function TodayStarters({
  workspaceId,
  onPick,
}: {
  workspaceId: string;
  onPick: (prompt: string) => void;
}) {
  const { t } = useTranslation();
  const repositories = useAppStore(
    (state) => state.repositories.itemsByWorkspaceId[workspaceId] ?? EMPTY_REPOSITORIES,
  );
  const repo = repositories[0]?.name;
  const prompts = repo
    ? [
        t("today:starterHealthCheck", { repo }),
        t("today:starterFlakyTest", { repo }),
        t("today:starterReadme", { repo }),
      ]
    : [t("today:starterConnectRepo"), t("today:starterWorkflow"), t("today:starterIdea")];

  return (
    <section className="space-y-3" data-testid="today-starters">
      <p className="text-sm text-muted-foreground">{t("today:startersIntro")}</p>
      <ul className="flex flex-col gap-2">
        {prompts.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              onClick={() => onPick(prompt)}
              className="w-full cursor-pointer rounded-lg border border-border bg-card px-4 py-2.5 text-left text-sm transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
              data-testid="today-starter"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
