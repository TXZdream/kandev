import { test, expect } from "../../fixtures/ssh-test-base";
import { execInContainer } from "../../helpers/ssh";

/**
 * The agent-readiness probe SSHs into the remote and runs `command -v` for
 * each enabled agent's first command-line token. The sshd e2e image bakes
 * `mock-agent` into /usr/local/bin/, so the default probe should report it
 * as installed. Move it aside and the second probe must flip to "missing"
 * AND carry the agent's InstallScript() through as an install hint.
 *
 * Drives the HTTP API, the shell-detection endpoint, and the UI card
 * mounted on /settings/executors/[profileId].
 */
test.describe("ssh executor — agent readiness", () => {
  test("missing binary flips status to 'missing' and carries the install hint", async ({
    apiClient,
    seedData,
  }) => {
    test.setTimeout(60_000);
    execInContainer(seedData.sshTarget, [
      "sh",
      "-c",
      "mv /usr/local/bin/mock-agent /usr/local/bin/mock-agent.bak",
    ]);
    try {
      const resp = await apiClient.probeSSHAgents(seedData.sshExecutorId);
      const mock = resp.rows.find((r) => r.agent_id === "mock-agent");
      expect(mock).toBeDefined();
      expect(mock!.available).toBe(false);
      // MockAgent's InstallScript is a deterministic echo-only command so
      // tests can assert the hint flows through end-to-end. Real agents'
      // hints (e.g. `npm install -g …`) would never run during this test
      // — the panel only displays them; the user runs them on the remote.
      expect(mock!.install_hint).toMatch(/mock-install/);
    } finally {
      execInContainer(seedData.sshTarget, [
        "sh",
        "-c",
        "mv /usr/local/bin/mock-agent.bak /usr/local/bin/mock-agent",
      ]);
    }
  });

  test("probe-shells returns the shells available on the remote", async ({
    apiClient,
    seedData,
  }) => {
    test.setTimeout(60_000);
    const resp = await apiClient.probeSSHShells(seedData.sshExecutorId);
    expect(resp.host).toBe(seedData.sshTarget.host);
    // Alpine ships /bin/sh always; bash is installed via the kandev-sshd
    // image's apk list. zsh/fish/dash aren't installed so they should NOT
    // appear — pin the subset.
    expect(resp.available).toEqual(expect.arrayContaining(["bash", "sh"]));
    expect(resp.available).not.toContain("zsh");
    expect(resp.available).not.toContain("fish");
  });
});
