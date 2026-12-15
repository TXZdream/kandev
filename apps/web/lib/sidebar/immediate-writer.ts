import type { SidebarLayout } from "./layout-types";
export type SidebarMutation = (layout: SidebarLayout) => SidebarLayout;
export function createSidebarWriter({
  read,
  write,
}: {
  read: (workspaceId: string, fullMenu: boolean) => SidebarLayout;
  write: (workspaceId: string, layout: SidebarLayout) => Promise<void>;
}) {
  let tail: Promise<void> = Promise.resolve();
  return (workspaceId: string, mutation: SidebarMutation, fullMenu = false): Promise<void> => {
    const job = tail
      .catch(() => undefined)
      .then(async () => {
        const current = read(workspaceId, fullMenu);
        const next = mutation(current);
        if (next !== current) await write(workspaceId, next);
      });
    tail = job;
    return job;
  };
}
