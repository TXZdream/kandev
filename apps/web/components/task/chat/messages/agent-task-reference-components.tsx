"use client";

import type { ComponentProps } from "react";
import type { ExtraProps } from "react-markdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@kandev/ui/tooltip";
import { cacheableMarkdownComponents } from "@/components/shared/memoized-markdown";
import { markdownComponents } from "@/components/shared/markdown-components";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { agentTaskReferenceId, agentTaskReferenceLabel } from "@/lib/tasks/agent-task-reference";
import type { TaskMentionReference } from "@/lib/tasks/task-mention-references";
import { AgentTaskReferenceDetails } from "./agent-task-reference-details";
import { TaskMentionChip } from "./task-mention-components";

function AgentTaskReference({ reference }: { reference: TaskMentionReference }) {
  const { isMobile, isFinePointer } = useResponsiveBreakpoint();
  const chip = <TaskMentionChip reference={reference} prefix="" />;
  if (isMobile || !isFinePointer) return chip;
  return (
    <Tooltip delayDuration={200}>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent className="w-[22rem] max-w-[calc(100vw-2rem)] p-3 shadow-md motion-reduce:animate-none">
        <AgentTaskReferenceDetails reference={reference} />
      </TooltipContent>
    </Tooltip>
  );
}

function AgentReferenceAnchor(props: ComponentProps<"a"> & ExtraProps) {
  const taskId = agentTaskReferenceId(props.href);
  const title = props.node ? agentTaskReferenceLabel(props.node.children) : null;
  if (taskId && title) return <AgentTaskReference reference={{ taskId, title }} />;
  return <markdownComponents.a {...props} />;
}

/** A standalone web link is an agent preview. Keep inline citations and rich labels intact. */
function AgentParagraph({ node, children, ...props }: ComponentProps<"p"> & ExtraProps) {
  const link = node?.children.length === 1 ? node.children[0] : undefined;
  if (link?.type === "element" && link.tagName === "a" && agentTaskReferenceLabel(link.children)) {
    const href = link.properties.href;
    if (typeof href === "string" && /^https?:\/\//i.test(href) && URL.canParse(href)) {
      const url = new URL(href);
      if (!url.username && !url.password) {
        return (
          <p
            {...props}
            data-preview-card=""
            className="w-fit max-w-full rounded-lg border border-border bg-card px-3 py-2 [overflow-wrap:anywhere]"
          >
            {children}
            <span className="block text-xs text-muted-foreground" dir="ltr">
              {url.host}
            </span>
          </p>
        );
      }
    }
  }
  return <p {...props}>{children}</p>;
}

export const agentTaskReferenceComponents = cacheableMarkdownComponents({
  ...markdownComponents,
  a: AgentReferenceAnchor,
  p: AgentParagraph,
});
