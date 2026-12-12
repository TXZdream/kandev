import type { Locator, Page } from "@playwright/test";

export class GitLabPage {
  readonly mobileFiltersButton: Locator;
  readonly mobileSidebar: Locator;

  constructor(private readonly page: Page) {
    this.mobileFiltersButton = page.getByTestId("gitlab-mobile-menu-button");
    this.mobileSidebar = page.getByTestId("gitlab-mobile-sidebar");
  }

  async goto() {
    await this.page.goto("/gitlab");
    await this.page.getByTestId("gitlab-list-toolbar-title").waitFor();
  }

  issueRow(iid: number): Locator {
    return this.page.locator(`[data-testid="issue-row"][data-issue-iid="${iid}"]`);
  }
}
