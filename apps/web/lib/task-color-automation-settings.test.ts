import { describe, expect, it } from "vitest";
import {
  parseSidebarTaskColorAutomation,
  type SidebarTaskColorAutomation,
} from "./task-color-automation-settings";

const fixedRule = {
  id: "blocked",
  enabled: true,
  condition: { dimension: "task_state", value: "BLOCKED", label: "Blocked" },
  output: { kind: "fixed", color: "red" },
} as const;

describe("parseSidebarTaskColorAutomation", () => {
  it("preserves disabled incomplete rules and complete replacement order", () => {
    const value: SidebarTaskColorAutomation = {
      enabled: true,
      rules: [
        fixedRule,
        {
          id: "unfinished",
          enabled: false,
          condition: { dimension: "repository", value: null, label: "Missing repository" },
          output: { kind: "fixed", color: "cyan" },
        },
      ],
    };
    expect(parseSidebarTaskColorAutomation(value)).toEqual(value);
  });
});
