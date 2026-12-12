import { describe, expect, it } from "vitest";
import { profileContractField } from "./profile-contract";

describe("profile settings contract adapter", () => {
  it("keeps replacement and sensitive profile fields discoverable", () => {
    expect(profileContractField("agent_profile", "config_options")?.replacement).toBe(true);
    expect(profileContractField("agent_profile", "cli_flags")?.replacement).toBe(true);
    expect(profileContractField("agent_profile", "env_vars")?.sensitive).toBe(true);
    expect(profileContractField("agent_profile_mcp", "servers")?.sensitive).toBe(true);
  });
});
