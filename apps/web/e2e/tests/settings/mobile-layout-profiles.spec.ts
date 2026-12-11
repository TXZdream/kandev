import { test, expect } from "../../fixtures/test-base";
import {
  assertNoDescendantOverflowsRight,
  assertNoDocumentHorizontalOverflow,
} from "../../helpers/layout-assertions";
import { LayoutSettingsPage } from "../../pages/layout-settings-page";

function minimalLayout() {
  return {
    columns: [
      {
        id: "center",
        groups: [
          {
            id: "group-center",
            panels: [{ id: "chat", component: "chat", title: "Agent" }],
            activePanel: "chat",
          },
        ],
      },
    ],
  };
}

test.describe("Mobile layout profiles", () => {
  test("opens custom profile deletion in a touch-sized sheet", async ({ testPage, apiClient }) => {
    await apiClient.saveUserSettings({
      saved_layouts: [
        {
          id: "mobile-layout-to-delete",
          name: "Mobile layout to delete",
          is_default: true,
          layout: minimalLayout(),
          created_at: new Date().toISOString(),
        },
      ],
    });

    const layouts = new LayoutSettingsPage(testPage);
    await layouts.openFromSettingsIndex();
    const deleteButton = testPage.getByTestId("layout-profile-delete");
    await expect(deleteButton).toBeVisible();
    await deleteButton.tap();

    const inline = testPage.getByRole("dialog", { name: "Delete Mobile layout to delete?" });
    await expect(inline).toBeVisible();
    await expect(testPage.getByRole("alertdialog")).toHaveCount(0);
    for (const action of await inline.getByRole("button").all()) {
      const box = await action.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }

    await inline.getByRole("button", { name: "Cancel" }).tap();
    expect((await apiClient.getUserSettings()).settings.saved_layouts).toHaveLength(1);

    await deleteButton.tap();
    await testPage
      .getByRole("dialog", { name: "Delete Mobile layout to delete?" })
      .getByTestId("layout-profile-delete-confirm")
      .tap();
    await expect(deleteButton).toHaveCount(0);
    await layouts.save();
    await expect
      .poll(async () => (await apiClient.getUserSettings()).settings.saved_layouts)
      .toEqual([]);

    await assertNoDocumentHorizontalOverflow(testPage, "mobile layout profile deletion");
    await assertNoDescendantOverflowsRight(layouts.root, "mobile layout profile confirmation");
  });
});
