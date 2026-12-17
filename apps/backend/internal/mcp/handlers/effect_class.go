package handlers

import (
	"fmt"

	"github.com/kandev/kandev/internal/coordinator"
	ws "github.com/kandev/kandev/pkg/websocket"
)

// EffectClass states what an MCP action does to user state. Irreversible
// actions from an interactive assistant conversation are held until the user
// confirms them.
type EffectClass string

const (
	EffectSettings      EffectClass = "settings"
	EffectPeerMessage   EffectClass = "peer_message"
	EffectPluginTool    EffectClass = "plugin_tool"
	EffectReviewControl EffectClass = "review_control"
	EffectRead          EffectClass = "read"
	EffectReversible    EffectClass = "reversible"
	EffectIrreversible  EffectClass = "irreversible"
)

// irreversibleActions can have effects that Kandev cannot restore.
var irreversibleActions = map[string]string{
	ws.ActionMCPSpawnSession: "Start another session",
	ws.ActionMCPStopTask:     "Stop child task",
	ws.ActionMCPCreateCanvas: "Create canvas", ws.ActionMCPPublishCanvas: "Publish canvas",
	ws.ActionMCPCreateWorkflow:                    "Create workflow",
	ws.ActionMCPImportWorkflow:                    "Import workflows",
	ws.ActionMCPUpdateTaskChangeRequestAutomation: "Update review automation",
	ws.ActionMCPUpdateTaskPRAutomation:            "Update PR automation",
	ws.ActionMCPUpdateTaskMRAutomation:            "Update MR automation",
	ws.ActionMCPLinkColumnAutomation:              "Link manual column action",
	ws.ActionMCPCreateAutomation:                  "Create automation",
	ws.ActionMCPCreateSharedPrompt:                "Create shared prompt",
	ws.ActionMCPUpdateSharedPrompt:                "Update shared prompt",
	ws.ActionMCPLinkTaskPR:                        "Link a review",
	ws.ActionMCPUnlinkTaskPR:                      "Unlink a review",
	ws.ActionMCPReplaceTaskPR:                     "Replace a review link",
	ws.ActionMCPManageTaskChangeRequest:           "Change review links",
	ws.ActionMCPAddBranchToTask:                   "Attach branch worktree",
	ws.ActionMCPAddWorkspaceSources:               "Attach workspace sources",
	ws.ActionMCPTransferTask:                      "Transfer task to another workspace",
	ws.ActionMCPArchiveTask:                       "Archive task",
	ws.ActionMCPDeleteTask:                        "Delete task",
	ws.ActionMCPDeleteWorkflow:                    "Delete workflow",
	ws.ActionMCPDeleteWorkflowStep:                "Delete workflow step",
	ws.ActionMCPDeleteAgentProfile:                "Delete agent profile",
	ws.ActionMCPCreateExecutorProfile:             "Create executor profile",
	ws.ActionMCPUpdateExecutorProfile:             "Update executor profile",
	ws.ActionMCPDeleteExecutorProfile:             "Delete executor profile",
	ws.ActionMCPDeleteWalkthrough:                 "Delete walkthrough",
	ws.ActionTaskWalkthroughDelete:                "Delete walkthrough",
	ws.ActionMCPDeleteTaskPlan:                    "Delete task plan",
}

var readActions = []string{
	ws.ActionMCPListWorkspaces, ws.ActionMCPListPluginTools, ws.ActionMCPListWorkflows,
	ws.ActionMCPListWorkflowSteps, ws.ActionMCPListRepositories, ws.ActionMCPListTasks,
	ws.ActionMCPGetTaskChangeRequests, ws.ActionMCPGetTaskPRAutomation, ws.ActionMCPGetTaskMRAutomation,
	ws.ActionMCPGetTaskConversation, ws.ActionMCPGetTaskMessageOperation, ws.ActionMCPGetTaskMessageStatus,
	ws.ActionMCPListTaskSessions, ws.ActionMCPListPendingAgentPermissions, ws.ActionMCPGetTaskPlan,
	ws.ActionMCPListTaskPlanRevisions, ws.ActionMCPGetTaskPlanRevision, ws.ActionMCPGetWalkthrough,
	ws.ActionTaskWalkthroughGet, ws.ActionMCPGetDiagnosticBundle, ws.ActionMCPListPendingQuestions,
	ws.ActionMCPExportWorkflow, ws.ActionMCPListAgents, ws.ActionMCPListAgentProfiles,
	ws.ActionMCPListExecutors, ws.ActionMCPListExecutorProfiles, ws.ActionMCPGetMcpConfig,
	ws.ActionMCPListRelatedTasks, ws.ActionMCPListTaskDocuments, ws.ActionMCPGetTaskDocument,
	ws.ActionMCPGetSettings, ws.ActionMCPDescribeSetting, ws.ActionMCPSearchSettings,
	ws.ActionMCPListSettingsResources, ws.ActionMCPListSharedPrompts, ws.ActionMCPGetSharedPrompt,
	ws.ActionMCPGetCanvas, ws.ActionMCPGetCanvasState, ws.ActionMCPListCanvases,
	ws.ActionMCPReadCanvasAuthoringSkill, ws.ActionTaskReviewGet,
	coordinator.ActionGetItem, coordinator.ActionListActivity, coordinator.ActionListTurns,
}

var reversibleActions = []string{
	ws.ActionMCPReportPRAutoFixOutcome, ws.ActionMCPReportTaskChangeRequestAutoFixOutcome,
	ws.ActionMCPResolveAgentPermission,
	ws.ActionMCPCreateTask, ws.ActionMCPCreateTaskFromGoal, ws.ActionMCPUpdateTask, ws.ActionMCPSetTaskTitle,
	ws.ActionMCPAddTaskDependency, ws.ActionMCPRemoveTaskDependency,
	ws.ActionMCPUpdateRepositoryBaseBranch, ws.ActionMCPStepComplete,
	ws.ActionMCPSendTaskMessage, ws.ActionMCPStopTaskSession,
	ws.ActionMCPCreateTaskPlan, ws.ActionMCPUpdateTaskPlan, ws.ActionMCPEditTaskPlan,
	ws.ActionMCPRestoreTaskPlanRevision, ws.ActionMCPShowWalkthrough,
	ws.ActionMCPAskUserQuestion, ws.ActionMCPAskParentQuestion,
	ws.ActionMCPClarificationTimeout, ws.ActionMCPCancelNativeClarification, ws.ActionMCPAnswerQuestion,
	ws.ActionMCPUpdateWorkflow,
	ws.ActionMCPCreateWorkflowStep, ws.ActionMCPUpdateWorkflowStep, ws.ActionMCPReorderWorkflowStep,
	ws.ActionMCPWriteTaskDocument, ws.ActionMCPMoveTask,
	ws.ActionMCPUpdateTaskState,
	ws.ActionMCPAuditTaskTransferAttempt, ws.ActionMCPSetCanvasState,
	ws.ActionMCPPublishReviewFindings,
	coordinator.ActionProposeTask, coordinator.ActionProposeResume, coordinator.ActionProposeMessage,
	coordinator.ActionProposeMove, coordinator.ActionProposeImprovement,
}

var actionEffects = buildActionEffects()

func buildActionEffects() map[string]EffectClass {
	effects := make(map[string]EffectClass, len(readActions)+len(reversibleActions)+len(irreversibleActions))
	effects[ws.ActionMCPUpdateSettings] = EffectSettings
	effects[ws.ActionMCPUpdateAgentProfile] = EffectSettings
	effects[ws.ActionMCPUpdateAgent] = EffectSettings
	effects[ws.ActionMCPCreateAgentProfile] = EffectSettings
	effects[ws.ActionMCPUpdateMcpConfig] = EffectSettings
	effects[ws.ActionMCPMessageTask] = EffectPeerMessage
	effects[ws.ActionMCPInvokePluginTool] = EffectPluginTool
	for _, action := range []string{ws.ActionTaskReviewCancel, ws.ActionTaskReviewClear, ws.ActionTaskReviewFindingUpdate, ws.ActionTaskReviewRun} {
		effects[action] = EffectReviewControl
	}
	for _, action := range readActions {
		effects[action] = EffectRead
	}
	for _, action := range reversibleActions {
		effects[action] = EffectReversible
	}
	for action := range irreversibleActions {
		effects[action] = EffectIrreversible
	}
	return effects
}

// actionEffect returns the declared class of an MCP action. An unclassed
// action panics at registration so no tool can bypass the hold.
func actionEffect(action string) EffectClass {
	class, ok := actionEffects[action]
	if !ok {
		panic(fmt.Sprintf("mcp action %q has no effect class", action))
	}
	return class
}
