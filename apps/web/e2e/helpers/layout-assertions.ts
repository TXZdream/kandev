import { expect, type Locator } from "@playwright/test";

/** Standard task sessions have no embedded development workspace. */
export async function assertThreadWithoutWorkbench(thread: Locator) {
  await expect(
    thread.locator(
      [
        ".dockview-theme-dark",
        ".dockview-theme-light",
        ".dv-dockview",
        ".monaco-editor",
        ".xterm",
        '[data-testid="file-tree"]',
        '[data-testid="diff-viewer"]',
        '[data-testid="quick-terminal"]',
        '[data-testid="open-in-editor"]',
        'iframe[src*="vscode"]',
      ].join(","),
    ),
  ).toHaveCount(0);
}

export type ElementBox = { x: number; y: number; width: number; height: number };

export async function requireBox(locator: Locator, label: string): Promise<ElementBox> {
  const box = await locator.boundingBox();
  expect(box, `${label}: locator has no bounding box`).not.toBeNull();
  if (!box) throw new Error(`${label}: locator has no bounding box`);
  return box;
}

export async function assertVerticalCentersAligned(
  first: Locator,
  second: Locator,
  label: string,
): Promise<void> {
  const [firstBox, secondBox] = await Promise.all([
    requireBox(first, `${label} first element`),
    requireBox(second, `${label} second element`),
  ]);
  const firstCenter = firstBox.y + firstBox.height / 2;
  const secondCenter = secondBox.y + secondBox.height / 2;
  expect(
    Math.abs(firstCenter - secondCenter),
    `${label}: vertical centers differ by more than 1 CSS pixel`,
  ).toBeLessThanOrEqual(1);
}

// Shared layout assertions for mobile / responsive specs. Extracted because
// both onboarding mobile specs need the same overflow + padding checks and
// duplicating the DOM walk caused review churn.

/**
 * Asserts that no visible descendant of `root` has a right edge past `root`'s
 * right edge. DOM bounds that are clipped inside a nested scroll container do
 * not constitute a visual overflow. `label` shows up in the failure message
 * so the offending step is identifiable.
 */
export async function assertNoDescendantOverflowsRight(
  root: Locator,
  label = "container",
): Promise<void> {
  const rootBox = await root.boundingBox();
  expect(rootBox, `${label}: root has no bounding box`).not.toBeNull();
  if (!rootBox) return;
  const rootRight = rootBox.x + rootBox.width;

  // One round-trip to keep this cheap on a deep DOM.
  const overflowing: { tag: string; text: string; right: number }[] = await root.evaluate(
    (node, rightArg) => {
      const limit = rightArg as number;
      const results: { tag: string; text: string; right: number }[] = [];
      // SVG elements in HTML documents report `tagName` lowercase (per the
      // SVG namespace) while HTML elements report uppercase, so normalize.
      const skip = new Set(["svg", "path", "circle", "rect", "line", "g"]);
      const clippingOverflow = new Set(["auto", "clip", "hidden", "scroll"]);
      const isClippedBeforeLimit = (element: Element): boolean => {
        for (
          let parent = element.parentElement;
          parent && parent !== node;
          parent = parent.parentElement
        ) {
          const overflowX = getComputedStyle(parent).overflowX;
          if (!clippingOverflow.has(overflowX)) continue;
          if (parent.getBoundingClientRect().right <= limit + 1) return true;
        }
        return false;
      };
      const all = node.querySelectorAll("*");
      for (const el of all) {
        if (skip.has(el.tagName.toLowerCase())) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.right > limit + 1 && !isClippedBeforeLimit(el)) {
          results.push({
            tag: el.tagName.toLowerCase(),
            text: (el.textContent ?? "").trim().slice(0, 80),
            right: rect.right,
          });
        }
      }
      return results;
    },
    rootRight,
  );

  expect(
    overflowing,
    `${label}: ${overflowing.length} element(s) overflow the right edge (${rootRight.toFixed(
      1,
    )}). First few:\n${overflowing
      .slice(0, 8)
      .map((o) => `  <${o.tag}> right=${o.right.toFixed(1)} text="${o.text}"`)
      .join("\n")}`,
  ).toHaveLength(0);
}

/**
 * Asserts that the document scrollWidth does not exceed clientWidth — i.e.
 * the page is not horizontally scrollable.
 */
export async function assertNoDocumentHorizontalOverflow(
  page: { evaluate: <T>(fn: () => T) => Promise<T> },
  label = "document",
): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    widths.scroll,
    `${label}: scrollWidth (${widths.scroll}) exceeds clientWidth (${widths.client})`,
  ).toBeLessThanOrEqual(widths.client + 1);
}

/**
 * Asserts that an element's rendered contents do not exceed its own horizontal
 * content box. Unlike bounding-box checks, this catches overflowing text glyphs.
 */
export async function assertNoElementHorizontalOverflow(
  locator: Locator,
  label = "element",
): Promise<void> {
  const widths = await locator.evaluate((node) => ({
    scroll: node.scrollWidth,
    client: node.clientWidth,
  }));
  expect(
    widths.scroll,
    `${label}: scrollWidth (${widths.scroll}) exceeds clientWidth (${widths.client})`,
  ).toBeLessThanOrEqual(widths.client + 1);
}

export async function expectElementsNotToIntersect(first: Locator, second: Locator): Promise<void> {
  const [firstBox, secondBox] = await Promise.all([first.boundingBox(), second.boundingBox()]);
  expect(firstBox).not.toBeNull();
  expect(secondBox).not.toBeNull();
  const intersects =
    firstBox!.x < secondBox!.x + secondBox!.width &&
    firstBox!.x + firstBox!.width > secondBox!.x &&
    firstBox!.y < secondBox!.y + secondBox!.height &&
    firstBox!.y + firstBox!.height > secondBox!.y;
  expect(intersects).toBe(false);
}
