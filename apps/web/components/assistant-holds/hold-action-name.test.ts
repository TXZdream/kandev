import { expect, it } from "vitest";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import { holdActionName, holdAffectedNames } from "./hold-action-name";

it("localizes executor changes while keeping names and plugin IDs as data", () => {
  const hold = {
    action: "mcp.update_executor_profile",
    affected: [
      { kind: "executor_profile", id: "p", name: "Builder" },
      { kind: "executor_field", id: "prepare_script" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdActionUpdateExecutorProfile");
  expect(holdAffectedNames(hold, t)).toBe("Builder, executors:prepareScript");
  const settings = { ...hold, action: "mcp.update_settings" };
  expect(holdActionName(settings, t)).toBe("chat:holdActionUpdateExecutorProfile");
  const executor = {
    ...settings,
    affected: [
      { kind: "executor", id: "e1", name: "Local" },
      { kind: "executor_field", id: "owner_user_id" },
    ],
  };
  expect(holdActionName(executor, t)).toBe("chat:holdActionUpdateExecutor");
  expect(holdAffectedNames(executor, t)).toBe("Local, executors:ownershipExecutor");
  const plugin = {
    ...hold,
    action: "mcp.invoke_plugin_tool",
    affected: [{ kind: "plugin_tool", id: "deploy/publish" }],
  };
  expect(holdActionName(plugin, t)).toBe("chat:holdActionRunPluginTool");
  expect(holdAffectedNames(plugin, t)).toBe("deploy/publish");
});
