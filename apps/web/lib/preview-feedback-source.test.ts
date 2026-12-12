import { describe, expect, it } from "vitest";
import { sanitizePreviewPageRoute } from "./preview-feedback-source";

describe("preview feedback source identity", () => {
  it("keeps safe route parameters while dropping secrets and fragments", () => {
    expect(
      sanitizePreviewPageRoute(
        "/checkout?step=shipping&access_token=secret&redirect_uri=%2Faccount#payment",
      ),
    ).toBe("/checkout?step=shipping&redirect_uri=%2Faccount");
  });

  it("drops parameters Kandev adds to the preview URL", () => {
    expect(sanitizePreviewPageRoute("/site/index.html?kandev_preview_version=4&tab=pro")).toBe(
      "/site/index.html?tab=pro",
    );
    expect(sanitizePreviewPageRoute("/site/index.html?kandev_preview_version=5")).toBe(
      "/site/index.html",
    );
  });
});
