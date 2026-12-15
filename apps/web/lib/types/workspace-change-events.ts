import type { AssistantHoldEventPayload } from "./assistant-hold";
import type { BackendMessage } from "./backend-message";
import type {
  WorkspaceChangeEffectivePayload,
  WorkspaceChangeEventPayload,
} from "./workspace-change";

/** Change journal and assistant hold events, scoped to one workspace. */
export type WorkspaceChangeBackendMessageMap = {
  "workspace.change.applied": BackendMessage<
    "workspace.change.applied",
    WorkspaceChangeEventPayload
  >;
  "workspace.change.undone": BackendMessage<"workspace.change.undone", WorkspaceChangeEventPayload>;
  "workspace.change.effective": BackendMessage<
    "workspace.change.effective",
    WorkspaceChangeEffectivePayload
  >;
  "workspace.change.apply_failed": BackendMessage<
    "workspace.change.apply_failed",
    WorkspaceChangeEffectivePayload
  >;
  "assistant.hold.created": BackendMessage<"assistant.hold.created", AssistantHoldEventPayload>;
  "assistant.hold.updated": BackendMessage<"assistant.hold.updated", AssistantHoldEventPayload>;
};
