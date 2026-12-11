import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "../../fixtures/test-base";

/**
 * Resolve the code-server install directory. Checks the default kandev install
 * path at ~/.kandev/tools/code-server/ (real HOME, not e2e temp HOME).
 */
function findCodeServerInstall(): string | null {
  const home = os.homedir();
  const installDir = path.join(home, ".kandev", "tools", "code-server");
  if (!fs.existsSync(installDir)) return null;

  const entries = fs.readdirSync(installDir);
  for (const entry of entries) {
    const binPath = path.join(installDir, entry, "bin", "code-server");
    if (fs.existsSync(binPath)) return installDir;
  }
  return null;
}

test.describe("VS Code open file", () => {
  test.describe.configure({ retries: 1 });

  const codeServerDir = findCodeServerInstall();

  test.beforeEach(async ({ backend }) => {
    if (!codeServerDir) {
      test.skip(true, "code-server not installed — skipping VS Code e2e tests");
      return;
    }

    // Symlink the real code-server install into the e2e backend's HOME so
    // ResolveBinary finds the pre-installed binary without re-downloading.
    const targetDir = path.join(backend.tmpDir, ".kandev", "tools", "code-server");
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(path.dirname(targetDir), { recursive: true });
      fs.symlinkSync(codeServerDir, targetDir);
    }
  });

  /**
   * Full UI-driven flow:
   *   1. Create a file in the workspace
   *   2. Click the file in the file tree → opens in built-in editor
   *   3. Click "Open with..." → "VS Code (Embedded)" in the editor toolbar
   *   4. Assert VS Code panel opens, code-server starts, and iframe loads
   */
});
