export type StageText = { name: string; prompt: string };

/** Only the fields the user changed, so an edit never rewrites the rest of the stage. */
export function changedStageFields(stored: StageText, draft: StageText): Partial<StageText> {
  return {
    ...(draft.name !== stored.name ? { name: draft.name } : {}),
    ...(draft.prompt !== stored.prompt ? { prompt: draft.prompt } : {}),
  };
}
