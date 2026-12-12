import { expect, test } from "../../fixtures/test-base";
import { expectTouchControl, expectTouchSquareControl } from "../../helpers/control-sizing";

test("keeps repository secret fields touch-sized on mobile", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  const secret = await apiClient.createSecret(
    "Mobile control sizing repository secret",
    "mobile-control-sizing-value",
  );
  await apiClient.updateRepository(seedData.repositoryId, {
    secret_bindings: [{ key: "MOBILE_CONTROL_SIZING_TOKEN", secret_id: secret.id }],
  });

  try {
    await testPage.goto(`/settings/workspace/${seedData.workspaceId}/repositories`);
    await testPage.getByRole("heading", { name: "E2E Repo", exact: true }).click();
    const editor = testPage.getByTestId("repository-secret-bindings");
    await expectTouchControl(editor.getByTestId("repository-secret-key-0"));
    await expectTouchControl(editor.getByTestId("repository-secret-select-0"));
  } finally {
    await apiClient.updateRepository(seedData.repositoryId, { secret_bindings: [] });
    await apiClient.deleteSecretIfPresent(secret.id);
  }
});
test("keeps the executor profile delete action touch-square on a phone", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  await testPage.setViewportSize({ width: 390, height: 844 });
  const { executors } = await apiClient.listExecutors();
  const executor = executors.find((candidate) =>
    candidate.profiles?.some((profile) => profile.id === seedData.worktreeExecutorProfileId),
  );
  expect(executor).toBeDefined();
  await testPage.goto(`/settings/executor/${executor!.id}`);

  await expectTouchSquareControl(testPage.getByTestId("executor-profile-delete-button"));
});
