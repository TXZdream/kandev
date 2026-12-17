---
status: current
system: ui
requirements:
  - REQ-UI-QUICK-TERMINAL-003
  - REQ-UI-QUICK-CHAT-IDLE-DOT-001
created: 2026-09-13
owners:
  - kandev
---

# Quick Chat Selection System Design

## Purpose and boundaries

This design extends the shared [Quick Chat tab contract](quick-terminal.md).
It owns generic launch priority, reading preferences and unseen results. Task services own membership and agent lifecycle.

## Requirement mapping

| Requirement | Design sections |
| --- | --- |
| `REQ-UI-QUICK-TERMINAL-003` | Ownership and persistence; selection and restoration; responsive behavior and verification |
| `REQ-UI-QUICK-CHAT-IDLE-DOT-001` | Foreground acknowledgement |

## Ownership and persistence

UI owns the reading preference. Task services still own conversation membership,
and the existing session-resumption hook owns runtime recovery.
This section is the proposed design for `REQ-UI-QUICK-TERMINAL-003`.

Add a typed selection map to `QuickChatState`, separate from the visible
`activeSessionId` and terminal-selection fields. Key it by workspace and conversation
kind (`chat` or `config`). Values identify persisted session IDs, never titles.
Track in-memory setup selection separately from the persisted choice.

Use a small browser-storage module under `apps/web/lib/quick-chat/`.
Store a versioned map in `localStorage`, scoped by authenticated user ID.
Use a distinct local identity only when authentication is disabled. Anonymous
authentication-enabled pages must not read or write another identity's preference.
Validate parsed shapes and entries. Retain at most 200 workspace entries per identity,
ordered by the latest explicit selection. Catch unavailable storage and quota failures.
On identity change, clear the old in-memory map before loading the new identity.
Store only identifiers; never store conversation content or credentials.

Selection belongs to the local reading context, unlike portable tab order.
Backend user settings would couple independent devices and add a write for every
selection. Browser storage provides restart recovery without that coupling.
Do not subscribe to storage events to change an open dialog. Each mounted client
keeps its own selection; a fresh client reads stored preferences without promoting idle history.
No backend schema, endpoint, or preference migration is needed.

## Selection and restoration

Centralize remembered-choice updates for explicit `openQuickChat`,
`setActiveQuickChatSession`, and successful new-conversation activation.
`activateQuickTerminal` must not erase either conversation-kind preference.
Background upserts and hydration fallbacks must not write a new remembered choice.
Keep storage side effects outside Immer recipes. The root store integration must
cover direct action callers, including configuration launchers and new-chat flows.

For ordinary Assistant opens, route both `useQuickChatLauncher` and the delayed
`resolvePendingOpen` action through one pure selector. Pass the accepted workspace
membership and current store evidence together, including items supplied by the
reconciling snapshot. Read before any marker is consumed. Use the existing
`restoreQuickChatSession` remembered-order branch only for configuration.
Do not consult the last clicked ID, active history row or tab order for ordinary opens.

Filter by identity, workspace, ordinary kind and non-tombstoned persisted membership.
Rank each ID once using its highest qualifying signal.

1. Unresolved permission, clarification or actionable decision bound to that session.
   Reuse session pending-input predicates and open holds. A generic waiting state,
   a dismissed error or another session's task-wide action is insufficient.
2. Live work from `selectQuickChatSessionIsWorking`, including preparation.
3. Session membership in the owning summary's unread IDs or the workspace unseen
   completion map. A seen idle conversation is ineligible.

Reuse `sortQuickChatHistory` for ordering within a rank, including its stable tie rule.
Use activity timestamps, never local selection time. If the top candidate disappears
before activation, resolve against current membership. Fall back to the existing ordinary
setup ID without clearing local drafts or starting a runtime. Preserve chronological
history order and explicit selection while visible.

Add per-workspace list readiness to the existing hydration/resync path. An accepted
boot snapshot or successful `syncQuickChatSessions` marks that workspace ready.
An initial empty state, failed request, or discarded stale response does not.
An open request before readiness displays the existing loading presentation without
mounting another persisted session view. A pending request carries workspace,
kind, and a selection revision. Dismissal, a workspace change, or explicit selection
invalidates it. Resolve it once after an accepted snapshot; never poll separately.
Existing resync error handling remains authoritative. A failed load preserves the
remembered ID and leaves the surface dismissible.

`restoreQuickChatSelection`, `reconcileQuickChatSessions`, and deletion paths must
distinguish missing-before-readiness from authoritative removal. After removal,
clear only the matching workspace/kind entry. Preserve existing adjacent-tab
behavior when closing the visible tab; record its replacement only for that kind.
Never prune unrelated workspace preferences from a partial workspace snapshot.

## Foreground acknowledgement

For AC-UI-QUICK-CHAT-IDLE-DOT-001.3 through .9, consume only the
[verified reply projection](../../tasks/system-design/task-unread-dot.md#unread-predicate).
Use the existing workspace and session mapping for Assistant tasks. Ensure those
tasks receive the same reply evidence even when absent from ordinary lists.
A transition to idle or a bare turn completion in quick-chat-unseen.ts or turns.ts
cannot set a marker. Both may trigger reconciliation. Dedupe by session and
answer identity, preserving the existing foreground and workspace guards.
Running remains a launch selector and history spinner only. Keep the closed
entry and history indicators consistent. Suppress a read result until its
cursor update reaches the summary, retaining later replies and sibling sessions.

A hidden document, loading shell, setup, list preview or inactive conversation consumes nothing.
Distinguish the closed entry bubble from the marker set. No extra polling or transcript fetch.

## Responsive behavior and verification

Use the existing Assistant split panel and phone sheet. Keep history in the sidebar
or phone drawer. Test competing ranks, late membership, focus return, close and reopen,
manual overrides, unread siblings and draft isolation. Use existing diagnostics only.
Original package: [Quick Chat selection](../../../plans/quick-chat-selection/plan.md).
