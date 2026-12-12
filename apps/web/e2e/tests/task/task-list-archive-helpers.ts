import { expect, type Page } from "@playwright/test";
import { waitForHttp } from "../../helpers/causal-waits";

export function waitForTaskList(page: Page, mode: "active" | "archived" | "all", query = "") {
  return waitForHttp(page, "GET", /\/api\/v1\/workspaces\/[^/]+\/tasks$/, {
    predicate: (response) => {
      const params = new URL(response.url()).searchParams;
      let archive = "active";
      if (params.get("only_archived") === "true") archive = "archived";
      else if (params.get("include_archived") === "true") archive = "all";
      return archive === mode && (params.get("query") ?? "") === query;
    },
  });
}

export async function selectTaskListFilter(
  page: Page,
  field: "workflow" | "repository",
  name: string,
  touch = false,
) {
  const trigger = page.getByTestId(`tasks-list-${field}-filter`);
  if (touch) await trigger.tap();
  else await trigger.click();
  const option = page.getByRole("listbox").getByRole("option", { name, exact: true });
  if (touch) await option.tap();
  else await option.click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}
