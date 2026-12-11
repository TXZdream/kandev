"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import {
  isAgentMcpRecoveryBusyError,
  retryAgentMcpConnection,
} from "@/lib/api/domains/session-api";
import { isAgentMcpAuthWarning } from "@/lib/prepare/agent-mcp-warning";
import {
  normalizeNativeMcpDiagnostic,
  type NativeMCPDiagnostic,
  type NativeMCPDiagnosticOperation,
  type NativeMCPDiagnosticStage,
} from "@/lib/prepare/native-mcp-diagnostic";
import { cn } from "@/lib/utils";
import type { PrepareStepInfo } from "@/lib/state/slices/session-runtime/types";

const FAILURE_LABEL_KEYS: Record<string, string> = {
  authentication_required: "task:agentMcpAuthenticationSignInThenRetry",
  session_busy: "task:agentMcpSessionBusy",
  approval_failed: "task:agentMcpApprovalFailed",
  connection_failed: "task:agentMcpConnectionFailed",
  unavailable: "task:agentMcpUnavailable",
  session_reload_unsupported: "task:agentMcpSessionReloadUnsupported",
  canceled: "task:agentMcpPreparationCanceled",
  stale: "task:agentMcpSelectionChanged",
};

const OPERATION_LABEL_KEYS: Record<NativeMCPDiagnosticOperation, string> = {
  enable: "task:agentMcpDiagnosticOperationApproval",
  list_tools: "task:agentMcpDiagnosticOperationListTools",
};

const STAGE_LABEL_KEYS: Record<NativeMCPDiagnosticStage, string> = {
  resolve: "task:agentMcpDiagnosticStageResolve",
  start: "task:agentMcpDiagnosticStageStart",
  wait: "task:agentMcpDiagnosticStageWait",
  cleanup: "task:agentMcpDiagnosticStageCleanup",
  output: "task:agentMcpDiagnosticStageOutput",
};

function diagnosticOperationFailureLabelKey(diagnostic?: NativeMCPDiagnostic): string | undefined {
  if (diagnostic?.operation === "enable") return "task:agentMcpApprovalCommandFailed";
  if (diagnostic?.operation === "list_tools") return "task:agentMcpVerificationCommandFailed";
  return undefined;
}

export function agentMcpFailureLabelKey(
  failureCode?: string,
  diagnostic?: NativeMCPDiagnostic,
): string {
  if (failureCode !== "authentication_required") {
    const commandFailureKey = diagnosticOperationFailureLabelKey(diagnostic);
    if (commandFailureKey) return commandFailureKey;
  }
  return FAILURE_LABEL_KEYS[failureCode ?? ""] ?? "task:agentMcpConnectionFailed";
}

function NativeMcpDiagnosticDetails({ diagnostic }: { diagnostic: NativeMCPDiagnostic }) {
  const { t } = useTranslation();
  return (
    <section
      className="min-w-0 max-w-full space-y-1 rounded bg-muted/40 p-2"
      data-testid="agent-mcp-diagnostic"
    >
      <p className="font-medium">{t("task:agentMcpErrorDetails")}</p>
      <dl className="min-w-0 space-y-1">
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2">
          <dt className="text-muted-foreground">{t("task:agentMcpDiagnosticOperation")}</dt>
          <dd className="min-w-0 break-words">{t(OPERATION_LABEL_KEYS[diagnostic.operation])}</dd>
        </div>
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2">
          <dt className="text-muted-foreground">{t("task:agentMcpDiagnosticStage")}</dt>
          <dd className="min-w-0 break-words">{t(STAGE_LABEL_KEYS[diagnostic.stage])}</dd>
        </div>
        {diagnostic.exitCode !== undefined && (
          <div>
            <dt className="sr-only">{t("task:agentMcpDiagnosticExitStatus")}</dt>
            <dd>{t("task:agentMcpDiagnosticExitStatusValue", { code: diagnostic.exitCode })}</dd>
          </div>
        )}
      </dl>
      <p
        className="min-w-0 max-w-full whitespace-pre-wrap break-words select-text"
        data-testid="agent-mcp-diagnostic-message"
      >
        {diagnostic.message}
      </p>
      {diagnostic.cleanupMessage && (
        <p className="min-w-0 max-w-full whitespace-pre-wrap break-words select-text">
          <span className="text-muted-foreground">{t("task:agentMcpDiagnosticCleanupError")} </span>
          {diagnostic.cleanupMessage}
        </p>
      )}
    </section>
  );
}

async function runAgentMcpRetry(
  sessionId: string,
  serverId: string,
): Promise<{
  ready: boolean;
  diagnostic?: NativeMCPDiagnostic;
  feedbackKey: string;
}> {
  try {
    const result = await retryAgentMcpConnection(sessionId, serverId);
    const diagnostic = normalizeNativeMcpDiagnostic(result.mcp_diagnostic);
    return {
      ready: result.status === "ready",
      diagnostic,
      feedbackKey:
        result.status === "ready"
          ? "task:agentMcpConnectionReady"
          : agentMcpFailureLabelKey(result.reason_code ?? result.status, diagnostic),
    };
  } catch (error) {
    return {
      ready: false,
      feedbackKey: isAgentMcpRecoveryBusyError(error)
        ? agentMcpFailureLabelKey("session_busy")
        : "task:agentMcpRecoveryFailed",
    };
  }
}

function RecoveryActionControls({
  pending,
  feedback,
  isFinePointer,
  buttonSize,
  onRetry,
}: {
  pending: boolean;
  feedback: string;
  isFinePointer: boolean;
  buttonSize: string;
  onRetry: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const statusMessage = pending ? t("task:checkingAgentMcpConnection") : feedback;

  return (
    <>
      <div className={`flex ${isFinePointer ? "flex-row" : "flex-col"} gap-2`}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={`cursor-pointer ${buttonSize}`}
          disabled={pending}
          onClick={() => void onRetry()}
          data-testid="agent-mcp-retry"
        >
          {t("task:retryAgentMcpConnection")}
        </Button>
      </div>
      <p className="min-h-4 text-xs text-muted-foreground" role="status" aria-live="polite">
        {statusMessage}
      </p>
    </>
  );
}

export function AgentMcpPrepareActions({
  step,
  sessionId,
}: {
  step: PrepareStepInfo;
  sessionId: string;
}) {
  const { t } = useTranslation();
  const { isFinePointer, isMobile } = useResponsiveBreakpoint();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [retryDiagnosticOverride, setRetryDiagnosticOverride] = useState<{
    source: PrepareStepInfo;
    diagnostic?: NativeMCPDiagnostic;
  } | null>(null);
  const serverId = step.mcpServerId;
  const failed = step.status === "failed";
  const currentDiagnostic =
    retryDiagnosticOverride?.source === step
      ? retryDiagnosticOverride.diagnostic
      : step.mcpDiagnostic;
  const buttonSize = isFinePointer && !isMobile ? "min-h-7" : "min-h-11 w-full";

  const retry = async () => {
    if (!serverId || pending) return;
    setPending(true);
    setFeedback("");
    try {
      const result = await runAgentMcpRetry(sessionId, serverId);
      setRetryDiagnosticOverride({
        source: step,
        diagnostic: result.ready ? undefined : (result.diagnostic ?? currentDiagnostic),
      });
      setFeedback(t(result.feedbackKey));
    } finally {
      setPending(false);
    }
  };

  if (!failed || !serverId) return null;
  const isAuthWarning = isAgentMcpAuthWarning(step);

  return (
    <div
      className="mt-2 min-w-0 max-w-full space-y-2"
      data-testid="agent-mcp-recovery-actions"
      data-mcp-server-id={serverId}
    >
      <p
        role="status"
        aria-live="polite"
        className={cn(
          "text-xs",
          isAuthWarning ? "text-amber-700 dark:text-amber-400" : "text-destructive",
        )}
      >
        {t(agentMcpFailureLabelKey(step.failureCode, currentDiagnostic))}
      </p>
      {currentDiagnostic && <NativeMcpDiagnosticDetails diagnostic={currentDiagnostic} />}
      <RecoveryActionControls
        pending={pending}
        feedback={feedback}
        isFinePointer={isFinePointer}
        buttonSize={buttonSize}
        onRetry={retry}
      />
    </div>
  );
}
