---
status: active
system: tasks
created: 2026-12-10
owners:
  - kandev
---

# AI-Native Command Center Requirements

## Overview

Kandev's primary user directs AI agents to deliver software outcomes and does
not read code inside Kandev. That user wants to know whether a feature is done,
what is waiting on them, and how to start the next piece of work.

Home prioritizes decisions. Users direct agents through the Assistant and
task conversations, then inspect outcomes in Details. Task and workspace
permissions apply at every entry.

## Terminology

- **Workspace Assistant:** The one assistant identity for a workspace. Every
  conversational entry point (Assistant panel, task thread, board) reaches an
  agent with the same tool capability, bounded by the user's own permissions.
- **Change Receipt:** An inline record in a conversation, written when the
  assistant applies a reversible change. It states what changed, from what, to
  what, the scope, and offers `Undo`.
- **Irreversible Action:** An action that cannot be restored from a stored
  snapshot or that has an effect outside Kandev: deleting a task, workflow, or
  repository link; merging, closing, or pushing to a pull request or branch;
  creating or revoking credentials; changing executors or providers; sending
  messages to an external system.
- **Confirmation Card:** An inline card that holds an Irreversible Action until
  the user confirms it.
- **Today Inbox:** The workspace dashboard at Home.
- **Task Thread:** One task with Conversation and Details views.
- **System Setup:** The single remaining settings destination, for rare
  installation-level configuration.

## Requirements

### REQ-TASKS-COMMAND-CENTER-001: One assistant with user-parity capability

**Intent:** The assistant can do everything the signed-in user can do, from
every entry point, and its safety comes from undo and from confirming only
irreversible actions.

**User story:** As a user directing AI work, I want to ask the assistant to
change a workflow from wherever I am, so that I never discover that one entry
point has fewer powers than another.

#### Acceptance criteria

- **AC-TASKS-COMMAND-CENTER-001.1:** When the user sends a message from the
  Assistant panel, a Task Thread, or the board, the receiving agent shall have
  the task-orchestration and workspace-configuration tool sets, limited to
  actions the user's own workspace permissions allow.
- **AC-TASKS-COMMAND-CENTER-001.2:** When the assistant requests an action the
  user is not permitted to perform, the system shall refuse it and the
  assistant shall state the missing permission in plain language, without
  telling the user to go to another page.
- **AC-TASKS-COMMAND-CENTER-001.3:** Apply reversible edits immediately.
  Group recent receipts behind one initially collapsed count; omit empty
  groups, preserve disclosure state on new edits, and show localized plain
  text (`None`) instead of `∅`. Expand to inspect and undo eligible edits.
- **AC-TASKS-COMMAND-CENTER-001.4:** When the user activates `Undo` on a Change
  Receipt and the target has not changed since, the system shall restore the
  prior state and mark the receipt `Undone`.
- **AC-TASKS-COMMAND-CENTER-001.5:** When the user activates `Undo` and the
  target has changed since the receipt, the system shall not overwrite the
  newer state and shall explain which later change blocks the undo.
- **AC-TASKS-COMMAND-CENTER-001.6:** Hold Irreversible Actions in a top-pinned
  Confirmation Card (2px ink outline, summary, affected objects, equal-weight
  `Confirm`/`Cancel`, capped height in Task Thread and Assistant), executing
  the exact previewed action only after `Confirm`.
- **AC-TASKS-COMMAND-CENTER-001.7:** Changes affecting running sessions shall
  take effect without a restart. Show `Applied` only once effective. Stage
  agent or model edits show `Applying` until the current turn ends and take
  effect before the next turn. Keep Restart session for recovery.
- **AC-TASKS-COMMAND-CENTER-001.8:** The system shall list every Change Receipt
  and confirmed Irreversible Action for the workspace in one change history
  reachable from the Today Inbox, newest first, each linking to the
  conversation that produced it.
- **AC-TASKS-COMMAND-CENTER-001.9:** On desktop and phone the assistant
  shall pin only actions awaiting a decision. When an action leaves that
  state, its card shall disappear immediately without reserving space.
  Other pending actions shall remain available. If the decision request
  fails and the action is still pending, retain its controls and error.

### REQ-TASKS-COMMAND-CENTER-002: Today dashboard and on-demand Assistant

**Intent:** Review work first and open chat on demand.

#### Acceptance criteria

- **AC-TASKS-COMMAND-CENTER-002.1:** Today shall open a dashboard without
  chat or composer. Link counts to open decisions, running tasks, 24-hour
  completions and automation failures. Expand decisions first.
- **AC-TASKS-COMMAND-CENTER-002.2:** `Needs you` shall include clarification
  questions, held Confirmation Cards, pull requests ready to merge, failed
  tasks, and tasks blocked on the user, oldest first.
- **AC-TASKS-COMMAND-CENTER-002.3:** When a `Needs you` item has a bounded
  answer (a choice question, a confirmation, a merge), the row shall offer
  that answer inline, and answering shall remove the row without leaving the
  inbox.
- **AC-TASKS-COMMAND-CENTER-002.4:** When the user types a goal into the
  composer, the Workspace Assistant shall resolve repository, workflow, and
  agent from workspace defaults and recent use, create the task, and reply
  with a task card. The agent starts immediately. The workflow chip shall
  allow journaled changes. Repository and agent chips show read-only launch
  choices (user decision, 2026-12-11).
- **AC-TASKS-COMMAND-CENTER-002.5:** When the assistant cannot resolve a
  required choice (for example, several repositories match equally), it shall
  ask one question with the candidates as options instead of creating the
  task.
- **AC-TASKS-COMMAND-CENTER-002.6:** Empty Today shall retain task creation,
  Assistant, Board, Automations, enabled Inbox, defaults and history. Empty
  Assistant setup shall offer starters that fill a blank draft without sending.
- **AC-TASKS-COMMAND-CENTER-002.7:** Open Assistant at half desktop content
  width on the right when no custom width is saved; persist dragged desktop
  width within viewport bounds across reopen. Fullscreen/restore preserve width
  choice, route, scroll, stream, attachments and draft. Single `Escape` closes
  the panel once no inner overlay claims it. Each Send submits once.
- **AC-TASKS-COMMAND-CENTER-002.8:** The board shall remain available as a
  secondary view from the navigation rail and on request to the assistant, and
  it shall reflect tasks created or moved from conversation without a reload.
- **AC-TASKS-COMMAND-CENTER-002.9:** `Done` shall list tasks completed in the
  last 24 hours with a one-sentence outcome each, and older completions shall
  be reachable from the group's `Show earlier` control.
- **AC-TASKS-COMMAND-CENTER-002.10:** Missing choices and errors shall
  appear inline with draft recovery. Navigation and retry shall never
  replay an accepted request. Activity load errors shall allow chat.
- **AC-TASKS-COMMAND-CENTER-002.11:** Keep Task Threads independent; resume
  one assistant per workspace with drafts. Show history in a collapsible left
  sidebar (inline wide/fullscreen, collapsed overlay in narrow split), sorted
  by recency without horizontal tabs or drag-reordering. Persisted rows put
  `Delete` in their menu; setup keeps discard, and `+`/kind switch keeps
  draft/attachments.
- **AC-TASKS-COMMAND-CENTER-002.12:** Phones open a half-height sheet with a
  top drag handle, expand, restore, close, and a history trigger opening a
  bottom drawer of conversations. Expand for keyboard as needed.
- **AC-TASKS-COMMAND-CENTER-002.13:** Link automation results and management.
  Count failures once per automation, failures first. Distinguish loading,
  unavailable, no runs and zero failures.
- **AC-TASKS-COMMAND-CENTER-002.14:** Keep one active control per decision.
  Count panel-owned actions on Today and restore pending controls on close.
  Remove resolved actions immediately.
- **AC-TASKS-COMMAND-CENTER-002.15:** Omit disabled Inbox sources and
  controls. Keep other actions usable. Qualify partial counts and show
  empty only when enabled sources confirm no work remains.

### REQ-TASKS-COMMAND-CENTER-003: Task Thread without an embedded IDE

**Intent:** Reserve the thread for conversation and review code externally.

**User story:** As a task owner I can check project context without losing
my place or draft.

#### Acceptance criteria

- **AC-TASKS-COMMAND-CENTER-003.1:** Open Conversation with a compact title
  and view switch. Move task description, outcome, result summary, workflow
  stage and repository, branch and PR/MR links to Details. Switching shall
  preserve session, streaming, scroll position, draft and attachments.
  Keep the current outcome states (`Working`, `Needs you`, `Ready for review`,
  `Done`, `Failed`, idle) and one-sentence result summary in Details.
- **AC-TASKS-COMMAND-CENTER-003.2:** When the task has open decisions, the
  header shall pin them above the thread with their inline answers, and a
  resolved decision shall leave the pin and remain in the thread history.
- **AC-TASKS-COMMAND-CENTER-003.3:** When the agent produces verification
  results (checks, test results, screenshots, preview URLs, walkthroughs,
  rich outputs), the thread shall show each as a card in conversation order.
- **AC-TASKS-COMMAND-CENTER-003.4:** When the agent runs tools, the thread
  shall show them as one collapsed activity line per agent turn that expands
  on request, so tool chatter never pushes the outcome out of view.
- **AC-TASKS-COMMAND-CENTER-003.5:** The web application shall not render
  embedded code editors, file trees, language-server controls, embedded VS
  Code launchers, integrated terminals, diff viewers, or multi-pane workbench
  layouts on any route. Two terminals are exempt (user decision, 2026-12-11): a CLI-mode
  session's own agent terminal, which is that session's thread body, and the
  agent sign-in terminal in System Setup. Code review happens on the pull
  request; the thread links to it.
- **AC-TASKS-COMMAND-CENTER-003.6:** Removing those surfaces shall not change
  worktree isolation, agent execution, commits, pushes, or pull request
  creation.
- **AC-TASKS-COMMAND-CENTER-003.7:** When a task URL carries legacy workbench
  query parameters (`layout`, `simple`, `mode`, panel identifiers), the system
  shall open the Task Thread without an error.
- **AC-TASKS-COMMAND-CENTER-003.8:** When the code host is unreachable,
  Details shall show the branch name with a `Code host unavailable` note and
  the rest of the Task Thread shall stay usable.

### REQ-TASKS-COMMAND-CENTER-004: Configuration in place, one System Setup

**Intent:** Daily configuration never takes the user away from their context,
and rare installation configuration lives in one place that always returns
them to where they were.

**User story:** As a user directing AI work, I want to adjust a workflow or a
default where I see it, so that I never have to remember my place in a
settings tree.

#### Acceptance criteria

- **AC-TASKS-COMMAND-CENTER-004.1:** Workflow stages, step instructions,
  repository selection, default agent and model, and workspace approval
  preferences shall be editable from the object where the user sees them
  (board column header, task card, task header, inbox menu) in an overlay that
  keeps the underlying route mounted.
- **AC-TASKS-COMMAND-CENTER-004.2:** Each in-place overlay shall state the
  scope of the change (`This task`, `This workspace`, `All workspaces`) next to
  its apply action and shall produce the same Change Receipt and undo as the
  assistant path.
- **AC-TASKS-COMMAND-CENTER-004.3:** Closing an in-place overlay, applied or
  not, shall keep the route, scroll position, selection, and unsent composer
  text.
- **AC-TASKS-COMMAND-CENTER-004.4:** The navigation rail shall contain only the
  Today Inbox, the board, Automations, active tasks, collapsed Integrations
  for provider dashboards and plugin pages (user decision, 2026-12-10),
  and one `System Setup` entry. Preserve explicit custom layouts. Standalone configuration chat, threads,
  canvases, office, and IDE
  preference destinations shall not appear in the rail. This supersedes, for
  the default desktop kanban rail, AC-UI-NAV-HIERARCHY-001.2,
  AC-UI-NAV-HIERARCHY-001.7, AC-OFFICE-AUTOMATION-RUNS-001.1,
  AC-OFFICE-AUTOMATION-RUNS-001.3, AC-OFFICE-AUTOMATION-RUNS-001.9,
  AC-OFFICE-AUTOMATION-RUNS-001.10, AC-OFFICE-AUTOMATION-RUNS-001.19,
  AC-CANVASES-COLLABORATIVE-CANVASES-001.4,
  AC-CANVASES-COLLABORATIVE-CANVASES-009.1, AC-CANVASES-AGENT-WEB-APPS-005.2.
- **AC-TASKS-COMMAND-CENTER-004.5:** System Setup shall group configuration
  that has no in-place home on one page with no nested navigation deeper than
  one level: installation-level configuration (agent providers and
  credentials, code-host and tracker connections, executors, updates, backups)
  first, then Preferences, Workspace, and Administration (user decision,
  2026-12-11).
- **AC-TASKS-COMMAND-CENTER-004.6:** Closing System Setup shall return the user
  to the exact prior route with its unsent composer text.
- **AC-TASKS-COMMAND-CENTER-004.7:** Configuration that moves out of `/settings`
  shall keep working links: an old `/settings/*` URL for moved configuration
  shall open the matching in-place overlay or System Setup section.
- **AC-TASKS-COMMAND-CENTER-004.8:** System Setup shall be the only settings
  navigation. The sidebar Settings takeover and its footer gear, the Settings
  Menu Shape preference, the phone `/settings` index, and the agent-profile
  "Hide disabled profiles from navigation" option shall not exist; bare
  `/settings` shall open System Setup, and settings search shall live on the
  System Setup page. This supersedes REQ-UI-SETTINGS-MENU-DEFAULT-001,
  REQ-AGENTS-HIDE-DISABLED-PROFILES-NAV-001, REQ-AGENTS-PAGE-OPTIONS-001,
  AC-INTEGRATIONS-ENABLE-DISABLE-TOGGLE-001.9, AC-UI-SETTINGS-DISCOVERY-001.1
  through AC-UI-SETTINGS-DISCOVERY-001.3, and the sidebar close action and
  phone index of AC-UI-SETTINGS-RETURN-001.6.
- **AC-TASKS-COMMAND-CENTER-004.9:** A task shall open only as the Task
  Thread. The workbench task top bar and its phone counterpart, layout presets
  and saved layouts, the right-panels toggle, the Open in editor menu, the top
  bar assignee control, and the PR top bar popover shall not exist; task
  actions stay in the Thread header menu and PR status in Details. A task
  that cannot be read shall show the task unavailable state. This supersedes
  REQ-UI-MOBILE-TASK-CHROME-001, REQ-TASKS-OPEN-FOLDER-001, and
  REQ-UI-REMOTE-REPO-TOPBAR-001.
- **AC-TASKS-COMMAND-CENTER-004.10:** The command palette shall offer only
  the Commands and Tasks scopes; workspace file search, workspace content
  search, and their shortcuts shall not exist, because no in-app editor opens
  their results. The Office task page shall show only its simple pane, with no
  advanced workbench mode. This supersedes
  REQ-UI-TASK-WORKSPACE-CONTENT-SEARCH-001 and the advanced task header of
  AC-OFFICE-TASKS-001.10.
- **AC-TASKS-COMMAND-CENTER-004.11:** The workbench layout engine and the
  in-app code editor shall not exist: no docked panels or saved layouts, no
  layout profile settings, no right panel column, and no status bar
  language-server or active-file items. The Sidebar settings page keeps the
  sidebar presentation and navigation controls, and the Task Thread opens its
  plan, plugin, and background-work panels in its side sheet. This supersedes
  REQ-UI-TASK-LAYOUT-PROFILES-001, REQ-UI-RIGHT-PANEL-VISIBILITY-001,
  REQ-PLATFORM-LSP-FILE-INTELLIGENCE-001,
  REQ-PLATFORM-LSP-CONTINUITY-GRADUATION-001, and
  AC-TASKS-TASK-UNREAD-DOT-001.12.
- **AC-TASKS-COMMAND-CENTER-004.12:** The web app shall open no general
  shell: Quick Terminal, its launchers and shortcut entries, task user shells,
  the bottom terminal and its shortcut, and the host shell dialog shall not
  exist. The assistant history list offers only conversations and one new-chat
  control (superseding REQ-UI-QUICK-CHAT-ACTIVE-VISIBILITY-001). Where a CLI or
  MCP server needs a sign-in, the surface
  shall tell the user to sign in from the agent's CLI and retry; the agent
  sign-in terminal and the CLI-mode session terminal remain. This supersedes
  REQ-UI-TERMINAL-CLOSE-FEEDBACK-001, REQ-UI-MOBILE-SHELL-ARROWS-001,
  and the terminal tab criteria of REQ-UI-QUICK-TERMINAL-001 and
  REQ-UI-QUICK-TERMINAL-002.
- **AC-TASKS-COMMAND-CENTER-004.13:** The thread shall summarize agent file
  edits and turn changes as read-only rows (path, kind, line counts) with no
  diff content, no open-file or open-diff action, and no in-app line or file
  comments. File references in messages shall show as text with their
  workspace path. A walkthrough shall appear as its step-list card. A patch
  file the agent explicitly shows stays a rich-output preview. This supersedes
  REQ-UI-DIFF-PRESENTATION-001, REQ-UI-WALKTHROUGH-STEP-FEEDBACK-001 to 003,
  REQ-UI-WALKTHROUGH-NAVIGATION-LAYOUT-001,
  REQ-UI-WALKTHROUGH-EDITOR-REVEAL-001,
  REQ-UI-CHANGES-WALKTHROUGH-TOOLBAR-WIDTH-001,
  REQ-TASKS-WALKTHROUGH-TIME-001, REQ-TASKS-TURN-CHANGES-006, and the
  navigation criteria of REQ-TASKS-TURN-CHANGES-005.
- **AC-TASKS-COMMAND-CENTER-004.14:** Preferences shall offer no code editor
  settings: no file editor choice, Markdown initial-mode preference, external
  or custom editor list, embedded VS Code entry, or language server settings.
  The Terminal preferences page keeps the preferred shell agents run with and
  the CLI terminal font, and the former Terminal & Editors address opens it.
  This supersedes REQ-UI-MARKDOWN-DEFAULT-PREVIEW-001 and
  REQ-UI-EMBEDDED-VSCODE-EXECUTOR-AVAILABILITY-001.
- **AC-TASKS-COMMAND-CENTER-004.15:** The workbench task panels shall not
  exist: no Files tree or file transfer, Changes panel, Review dialog, commit
  details, Browser panel, PR or MR detail panel, docked agent tabs, phone task
  bottom navigation, task shell output, host editor launch, or hosted VS
  Code. Sources are added through `add_workspace_sources_kandev`, and Git
  actions stay available to API clients and the agent's shell. This
  supersedes every requirement document deprecated by this criterion.

### REQ-TASKS-COMMAND-CENTER-005: Replacement visual system and phone parity

**Intent:** The product reads as a calm place to direct work, not a developer
workbench, with the same capabilities on phone and desktop.

#### Acceptance criteria

- **AC-TASKS-COMMAND-CENTER-005.1:** Adopt `DESIGN.md`: cool light gray with
  slips/stamps on Today and shell, and one continuous warm-paper frame across
  conversations (`REQ-UI-ASSISTANT-TIMELINE-002`).
- **AC-TASKS-COMMAND-CENTER-005.2:** `Needs you` states shall use one
  attention treatment reserved for user-owed decisions and used for nothing
  else.
- **AC-TASKS-COMMAND-CENTER-005.3:** Every status indicator and icon control
  shall pair color with an icon and text/accessible name at WCAG AA contrast
  in light and dark themes.
- **AC-TASKS-COMMAND-CENTER-005.4:** Prose shall inherit `--font-sans` at <=72ch;
  monospace stays limited to branch, commit, and PR identifiers.
- **AC-TASKS-COMMAND-CENTER-005.5:** Below 768px and on coarse pointers, keep
  single-column parity, one scroll owner, zero horizontal overflow, safe-area
  clearance, explicit sheet drag handles, and >=44px touch targets.
- **AC-TASKS-COMMAND-CENTER-005.6:** Motion shall be limited to state changes
  (row resolve, receipt stamp, sheet open) and shall be removed under
  `prefers-reduced-motion`.
- **AC-TASKS-COMMAND-CENTER-005.7:** All new or changed user-facing copy shall
  use i18next in every supported locale and contain no Unicode em dashes.

## Out of scope

- Changing worktree isolation, executors, or agent transport protocols.
- An in-app code viewer or code-review tool. Code is inspected on the code
  host.
- Organization administration, billing, and office-mode autonomy features.
- Rewriting the OAuth flows of code-host and tracker integrations.
