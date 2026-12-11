import { create } from "zustand";
import { persist } from "zustand/middleware";

export type EditorContext = "code-editor" | "chat-code-block" | "plan-editor";

export type EditorProvider = "codemirror" | "shiki" | "tiptap";

const VALID_PROVIDERS: Record<EditorContext, EditorProvider[]> = {
  "code-editor": ["codemirror"],
  "chat-code-block": ["shiki", "codemirror"],
  "plan-editor": ["tiptap"],
};

const DEFAULT_PROVIDERS: Record<EditorContext, EditorProvider> = {
  "code-editor": "codemirror",
  "chat-code-block": "shiki",
  "plan-editor": "tiptap",
};

type EditorResolverStore = {
  providers: Record<EditorContext, EditorProvider>;
  setProvider: (context: EditorContext, provider: EditorProvider) => void;
  getProvider: (context: EditorContext) => EditorProvider;
  getValidProviders: (context: EditorContext) => EditorProvider[];
};

export const useEditorResolverStore = create<EditorResolverStore>()(
  persist(
    (set, get) => ({
      providers: { ...DEFAULT_PROVIDERS },
      setProvider: (context, provider) => {
        if (!VALID_PROVIDERS[context].includes(provider)) return;
        set((state) => ({
          providers: { ...state.providers, [context]: provider },
        }));
      },
      getProvider: (context) => get().providers[context],
      getValidProviders: (context) => VALID_PROVIDERS[context],
    }),
    {
      name: "kandev-editor-providers",
      version: 6,
      migrate: (persisted) => {
        const state = persisted as { providers?: Partial<Record<string, string>> };
        const chatCodeBlock = state.providers?.["chat-code-block"];
        return {
          providers: {
            ...DEFAULT_PROVIDERS,
            "chat-code-block": chatCodeBlock === "codemirror" ? "codemirror" : "shiki",
          },
        } as EditorResolverStore;
      },
    },
  ),
);
