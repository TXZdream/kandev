import { type Locator, type Page, expect } from "@playwright/test";

type PromptEditorOptions = {
  touch?: boolean;
};

type CompletionOptions = {
  keyboard?: boolean;
  touch?: boolean;
};

/** Return the CodeMirror host inside a SettingsPromptEditor wrapper. */
export function promptEditorSurface(editor: Locator): Locator {
  return editor.locator(".cm-editor");
}

/** Focus the editor's contenteditable surface. */
export async function focusPromptEditor(
  editor: Locator,
  { touch = false }: PromptEditorOptions = {},
): Promise<Locator> {
  const surface = promptEditorSurface(editor);
  const content = surface.locator(".cm-content");
  await expect(content).toBeVisible({ timeout: 10_000 });
  if (touch) await content.tap();
  else await content.click();
  await expect(content).toBeFocused({ timeout: 5_000 });
  return surface;
}

export async function replacePromptEditor(
  page: Page,
  editor: Locator,
  value: string,
  options?: PromptEditorOptions,
): Promise<Locator> {
  const surface = await focusPromptEditor(editor, options);
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(value);
  return surface;
}

export async function waitForPromptInStore(page: Page, promptName: string): Promise<void> {
  await page.waitForFunction(
    (name) => {
      const store = (
        window as Window & {
          __KANDEV_E2E_STORE__?: {
            getState: () => {
              prompts: {
                loaded: boolean;
                items: Array<{ name: string }>;
              };
            };
          };
        }
      ).__KANDEV_E2E_STORE__;
      const prompts = store?.getState().prompts;
      return prompts?.loaded === true && prompts.items.some((prompt) => prompt.name === name);
    },
    promptName,
    {
      timeout: 10_000,
      message: `saved prompt ${promptName} was not loaded into the settings store`,
    },
  );
}

export async function acceptPromptCompletion(
  page: Page,
  label: string,
  { keyboard = false, touch = false }: CompletionOptions = {},
): Promise<void> {
  const list = page.locator(".cm-tooltip-autocomplete:visible").last();
  await expect(list).toBeVisible({ timeout: 5_000 });
  const options = list.getByRole("option");
  const suggestion = options.filter({ hasText: label }).first();
  await expect(suggestion).toBeVisible({ timeout: 5_000 });
  if (!keyboard) {
    if (touch) await suggestion.tap();
    else await suggestion.click();
    return;
  }

  const labels = await options.allTextContents();
  const index = Math.max(
    labels.findIndex((text) => text.includes(label)),
    0,
  );
  for (let step = 0; step < index; step += 1) {
    await page.keyboard.press("ArrowDown");
  }
  await page.keyboard.press("Enter");
}

export function promptEditorText(editor: Locator): Locator {
  return promptEditorSurface(editor).locator(".cm-content");
}
