---
id: task-02-irreversible-holds-and-live-apply
title: Irreversible action holds and live application of changes
status: in_progress
wave: 2
depends_on:
  - task-01-assistant-parity-and-change-journal
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.6
  - AC-TASKS-COMMAND-CENTER-001.7
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 02: Irreversible action holds and live application of changes

## Summary

Every MCP tool declares an effect class. Irreversible calls are held until the
user confirms them. Changes reach running sessions without a manual restart.

## Scope

- Effect class (`read` / `reversible` / `irreversible`) on every tool in
  `apps/backend/internal/mcp/server/builtin_registration.go`; startup fails for
  an unclassed tool. Mutating tools with no journal restorer are
  `irreversible`.
- `assistant_holds` migration; hold creation in the tool dispatch path;
  `POST .../holds/:id/confirm` and `.../cancel` (idempotent, authz re-checked,
  stored arguments executed exactly); result delivery to the waiting turn.
  Reuse the shape of `coordinator_propose.go` where it fits.
- Session refresh on `workspace.change.applied` via the MCP profile recovery
  path; refresh acknowledgement event; receipt `Applying` to `Applied`.
- Remove `config-chat-restart-confirmation.tsx`, `config-chat-restart-status.tsx`,
  `use-config-chat-restart.ts` and their call sites.
- `ConfirmationCard` web component in the existing transcript.

## ASCII UI preview

See [plan.md UI-04](plan.md#ui-04-receipt-and-hold-states-inline-in-any-conversation).

```text
+---------------------------+
| CONFIRM  Merge PR #412    |
| Billing CSV into main.    |
| Can't be undone here.     |
| [Cancel]       [Confirm]  |
+---------------------------+
```

## Exclusions

- Showing holds in the Today Inbox (work order 04).

## Implementation acceptance conditions

1. A merge or delete requested by the assistant does nothing until confirmed;
   double confirm executes once; cancel delivers a cancellation to the agent.
2. A model default change made in one session takes effect in an idle second
   session without a restart, and the receipt reads `Applied` only after the
   acknowledgement.

## Verification commands

```bash
make -C apps/backend test
make -C apps/backend lint
cd apps && pnpm --filter @kandev/web test -- confirmation-card
cd apps && pnpm --filter @kandev/web e2e -- irreversible-hold.spec.ts
```

## Likely files and dependencies

- `apps/backend/internal/mcp/server/builtin_registration.go`
- `apps/backend/internal/mcp/handlers/coordinator_propose.go` (reference)
- `apps/backend/internal/agent/runtime/lifecycle/mcp_profile_recovery.go`
- `apps/web/components/config-chat/` (restart flow removal)

## Results

Slice 1 (backend holds) is done: effect classes on every guarded MCP action
with a startup panic for unclassed actions, `assistant_holds` in the workflow
store, hold creation for attended conversations, list/confirm/cancel routes,
exactly-once execution through the guarded dispatcher, outcome delivery as a
queued session message, and hold events. Verified with
`go test -trimpath ./internal/mcp/... ./internal/workflow/...
./internal/gateway/websocket/ ./internal/persistence/requiredstores/
./internal/persistence/storeconformance/`.

Slice 2 (web): `ConfirmationCard` renders a held action with its localized
action name, the affected objects, Cancel, and Confirm, then the outcome. Open
holds load from `GET /workspaces/:id/holds?status=held` and stay live through
`assistant.hold.created` and `assistant.hold.updated`; a resolved hold never
reopens from a late event. Cards appear under the receipts in the assistant
conversation that held them and in the Today Inbox `Needs you` list.

Remaining: live application of changes to running sessions, removal of the
restart confirmation UI, and the `irreversible-hold.spec.ts` E2E.
