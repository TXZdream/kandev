import { describe, expect, it } from "vitest";
import { mapAvailableCommandToSlashCommand } from "./slash-command-types";

describe("mapAvailableCommandToSlashCommand", () => {
  it("uses a fallback description only when the provider description is empty", () => {
    expect(
      mapAvailableCommandToSlashCommand({ name: "goal" }, undefined, "Fallback description")
        .description,
    ).toBe("Fallback description");
    expect(
      mapAvailableCommandToSlashCommand(
        { name: "goal", description: "Provider description" },
        undefined,
        "Fallback description",
      ).description,
    ).toBe("Provider description");
  });

  it("accepts only the normalized Codex plan action and derives confirmed state", () => {
    const action = {
      kind: "set_config_option",
      config_id: "collaboration_mode",
      value: "plan",
      reset_value: "default",
    };
    const command = mapAvailableCommandToSlashCommand(
      { name: "plan", action },
      { collaboration_mode: "plan" },
    );
    const defaultCommand = mapAvailableCommandToSlashCommand(
      { name: "plan", action },
      { collaboration_mode: "default" },
    );
    const unknownCommand = mapAvailableCommandToSlashCommand({ name: "plan", action });
    const unsupported = mapAvailableCommandToSlashCommand({
      name: "plan",
      action: { ...action, config_id: "approval_policy" },
    });

    expect(command.modeState).toBe("active");
    expect(defaultCommand.modeState).toBe("default");
    expect(unknownCommand.modeState).toBe("unknown");
    expect(unsupported.modeAction).toBeUndefined();
    expect(unsupported.modeState).toBeUndefined();
  });
});
