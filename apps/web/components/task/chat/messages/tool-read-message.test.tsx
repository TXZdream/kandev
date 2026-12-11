import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Message } from "@/lib/types/http";

import { ToolReadMessage } from "./tool-read-message";

function readComment(filePath: string, offset?: number, limit?: number): Message {
  return {
    id: "m1",
    metadata: {
      status: "complete",
      normalized: { read_file: { file_path: filePath, offset, limit } },
    },
  } as unknown as Message;
}

function readCommentWithLines(lineCount?: number): Message {
  return {
    id: "m1",
    metadata: {
      status: "complete",
      normalized: {
        read_file: {
          file_path: "apps/web/lib/read-selector.ts",
          output: { line_count: lineCount },
        },
      },
    },
  } as unknown as Message;
}

describe("ToolReadMessage", () => {
  afterEach(cleanup);

  // The header label used to build its own "s" in a template literal, which no
  // i18n gate could see. It now selects _one/_other; the English must be
  // unchanged, because e2e specs query this card by its accessible name.
  it("uses the singular header label for a one-line read", () => {
    render(<ToolReadMessage comment={readCommentWithLines(1)} />);
    expect(screen.getByText("Read 1 line")).toBeTruthy();
    expect(screen.queryByText("Read 1 lines")).toBeNull();
  });

  it("uses the plural header label for a multi-line read", () => {
    render(<ToolReadMessage comment={readCommentWithLines(137)} />);
    expect(screen.getByText("Read 137 lines")).toBeTruthy();
  });

  it("falls back to the bare 'Read' label when no line count is reported", () => {
    render(<ToolReadMessage comment={readCommentWithLines(undefined)} />);
    expect(screen.getByText("Read")).toBeTruthy();
  });

  it("shows a single-file read path relative to the worktree, without a selector", () => {
    // Legacy / not-yet-normalized reads keep the selector glued to file_path
    // (e.g. "scripts/au/setup-au-sentry-secrets.sh:88-137"); the card shows
    // the bare path followed by its own line range.
    render(
      <ToolReadMessage
        comment={readComment("/workspace/scripts/au/setup-au-sentry-secrets.sh:88-137")}
        worktreePath="/workspace"
      />,
    );

    expect(screen.getByText("scripts/au/setup-au-sentry-secrets.sh")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("splits a comma-joined multi-file read into one path per file", () => {
    render(
      <ToolReadMessage
        comment={readComment(
          "deployments/tailscale-ingress-extras/values.prod.yaml:1-180,deployments/tailscale-ingress-extras/values.staging.yaml:1-180",
        )}
      />,
    );

    expect(screen.getByText("deployments/tailscale-ingress-extras/values.prod.yaml")).toBeTruthy();
    expect(
      screen.getByText("deployments/tailscale-ingress-extras/values.staging.yaml"),
    ).toBeTruthy();
  });
});
