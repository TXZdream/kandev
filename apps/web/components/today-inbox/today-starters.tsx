"use client";

import {
  IconActivityHeartbeat,
  IconBug,
  IconBook,
  IconGitBranch,
  IconListCheck,
  IconBulb,
} from "@tabler/icons-react";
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
  const icons = repo
    ? [IconActivityHeartbeat, IconBug, IconBook]
    : [IconGitBranch, IconListCheck, IconBulb];
  const prompts = repo
    ? [
        t("today:starterHealthCheck", { repo }),
        t("today:starterFlakyTest", { repo }),
        t("today:starterReadme", { repo }),
      ]
    : [t("today:starterConnectRepo"), t("today:starterWorkflow"), t("today:starterIdea")];

  return (
    <section className="w-full space-y-5" data-testid="today-starters">
      <p className="text-sm text-muted-foreground">{t("today:startersIntro")}</p>
      <ul className="grid gap-3 @min-[36rem]:grid-cols-3">
        {prompts.map((prompt, i) => {
          const Icon = icons[i];
          return (
            <li className="min-w-0" key={prompt}>
              <button
                type="button"
                onClick={() => onPick(prompt)}
                className="flex h-full w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-card p-4 text-left text-sm leading-relaxed [overflow-wrap:anywhere] transition-colors hover:bg-accent/60 motion-reduce:transition-none @min-[36rem]:flex-col @min-[36rem]:items-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                data-testid="today-starter"
              >
                <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                {prompt}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
