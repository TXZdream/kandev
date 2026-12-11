import { test, expect } from "../../fixtures/test-base";

test.describe("Workspace defaults in place", () => {
  test("sets the default agent from Today and undoes it from the receipt", async ({
    testPage,
    backend,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      await testPage.goto("/");
      await testPage.getByTestId("today-workspace-defaults").click();
      const overlay = testPage.getByTestId("workspace-defaults-overlay");
      const trigger = overlay.getByTestId("workspace-default-agent");
      const original = await trigger.innerText();

      await trigger.click();
      const choice = testPage.getByRole("option").filter({ hasNotText: original }).first();
      const chosen = (await choice.innerText()).trim();
      await choice.click();
      await overlay.getByTestId("workspace-defaults-apply").click();

      const receipt = overlay.getByTestId("change-receipt");
      await expect(receipt).toHaveAttribute("data-status", "applied");
      await expect(trigger).toContainText(chosen);
      await receipt.getByRole("button").click();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      await expect(trigger).toHaveText(original);
    } finally {
      await release();
    }
  });
});
