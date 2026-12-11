export type AssistantHoldStatus = "held" | "executing" | "confirmed" | "failed" | "cancelled";

export type AssistantHoldObject = { kind: string; id: string; name?: string };

/** An irreversible assistant action waiting for the user, as the backend returns it. */
export type AssistantHold = {
  id: string;
  workspace_id: string;
  session_id: string;
  task_id: string;
  action: string;
  summary: string;
  affected: AssistantHoldObject[];
  status: AssistantHoldStatus;
  error?: string;
  resolved_by?: string;
  created_at: string;
  resolved_at?: string;
};

export type AssistantHoldEventPayload = {
  workspace_id: string;
  hold: AssistantHold;
};
