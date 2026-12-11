import { test } from "../../fixtures/test-base";
import {
  exerciseSSHNavigation,
  exerciseSSHFromSystemSetup,
  exerciseSSHBookmark,
  exerciseSSHSearch,
  exerciseSSHPseudo,
} from "../../helpers/ssh-navigation";

// @covers AC-EXECUTORS-SSH-CONNECTIONS-004.6, AC-EXECUTORS-SSH-CONNECTIONS-005.6
for (const width of [767, 768, 1280]) {
  test(`nested SSH navigation and bookmarks at ${width}px`, async ({ backend, testPage }) => {
    const release = await backend.useEnv({ KANDEV_FEATURES_SSH_CONNECTION_MANAGER: "true" });
    try {
      await testPage.setViewportSize({ width, height: 900 });
      await exerciseSSHNavigation(testPage, width < 768);
      await exerciseSSHFromSystemSetup(testPage, width < 768);
      await exerciseSSHBookmark(testPage);
      await exerciseSSHSearch(testPage);
      await exerciseSSHPseudo(testPage);
    } finally {
      await testPage.close();
      await release();
    }
  });
}
