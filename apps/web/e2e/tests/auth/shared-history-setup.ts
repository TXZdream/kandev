import { expect, type APIResponse, type BrowserContext } from "@playwright/test";
import { acceptInvite, createInviteToken, setupAdmin } from "../../helpers/auth";

export async function createdId(response: APIResponse) {
  expect(response.ok(), await response.text()).toBeTruthy();
  const { id } = (await response.json()) as { id: string };
  expect(id).toBeTruthy();
  return id;
}

export async function sharedHistory(
  owner: BrowserContext,
  memberContext: BrowserContext,
  base: string,
  role: "viewer" | "collaborator",
) {
  const api = base + "/api/v1";
  await setupAdmin(owner, base, {
    email: "owner@history.test",
    password: "history-admin123",
    displayName: "Owner",
  });
  const member = {
    email: "member@history.test",
    password: "history-member123",
    displayName: "Reader",
  };
  await acceptInvite(
    memberContext,
    base,
    await createInviteToken(owner, base, { email: member.email }),
    member,
  );
  const { users } = (await (await owner.request.get(`${api}/users/directory`)).json()) as {
    users: Array<{ id: string; display_name: string }>;
  };
  const memberId = users.find((u) => u.display_name === member.displayName)?.id;
  expect(memberId).toBeTruthy();
  const workspace = await createdId(
    await owner.request.post(`${api}/workspaces`, { data: { name: "Shared history" } }),
  );
  const membership = await owner.request.put(`${api}/workspaces/${workspace}/members/${memberId}`, {
    data: { role },
  });
  expect(membership.ok(), await membership.text()).toBeTruthy();
  const workflow = await createdId(
    await owner.request.post(`${api}/workflows`, {
      data: {
        workspace_id: workspace,
        name: "Delivery",
        workflow_template_id: role === "collaborator" ? "simple" : undefined,
      },
    }),
  );
  return { workspace, workflow, memberId };
}
