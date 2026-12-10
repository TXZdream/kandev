import { describe, expect, it } from "vitest";
import { isBuiltinMCPManifest } from "./builtin-mcp-validation";

describe("kanban task MCP manifest", () => {
  const manifest = {
    version: 1,
    catalog_version: 1,
    workspace_id: "workspace",
    task_id: "task",
    surface: "kanban-task",
    workspace_revision: 0,
    task_revision: 0,
    packages: ["core", "configuration", "rich-output"],
    origins: { core: "required", configuration: "required", "rich-output": "workspace" },
  };

  it("accepts Configuration as a required package on regular tasks", () => {
    expect(isBuiltinMCPManifest(manifest)).toBe(true);
  });

  it("keeps persisted task opt-ins valid and rejects workspace defaults", () => {
    const legacy = { ...manifest.origins, configuration: "task" };
    expect(isBuiltinMCPManifest({ ...manifest, origins: legacy })).toBe(true);
    const workspace = { ...manifest.origins, configuration: "workspace" };
    expect(isBuiltinMCPManifest({ ...manifest, origins: workspace })).toBe(false);
  });
});
