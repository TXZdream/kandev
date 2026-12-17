---
title: "Today and the Task Thread"
description: "Direct agents from the Today inbox, follow each task in its thread, undo assistant changes, and change setup in place."
---

# Today and the Task Thread

This guide is for anyone who directs agents rather than reading their code. It shows where work that needs you appears, how to start a task from a goal, how to follow one task, and how to change setup without leaving what you are doing.

## Quick path

1. Open **Today** (the first rail entry, at `/`) and answer anything under **Needs you**.
2. Open **Assistant**, type a goal and send it to the **Assistant**, which creates the task.
3. Open the task from **Running** or **Done** to follow it in its thread.
4. Review the finished change on its pull request or merge request.

## Work from Today

Today shows the current workspace at a glance. Select a count to jump to its section. Select **Failed automations** to see automations whose latest run failed. Open a row to investigate its runs, or select **Show all automations** to clear the filter.

- **Needs you:** clarification questions, actions waiting for your confirmation, blocked tasks, permission requests, failed tasks, and pull requests that need attention. It is one list, oldest first, so the longest wait is at the top. Answering a question or resolving an action removes its row in place.
- **Done:** tasks finished in the last 24 hours, with a summary from the latest agent reply when available. Otherwise the row shows the start of the task description. Select **Show earlier** for older ones.
- **Running:** tasks with an agent at work.

The number beside **Today** follows **Needs you** while you work on the board or in a task. A blocked task with a pending question counts once for that question. Use the inbox icon in the Today header for the full **Inbox**, including the Failed tab.

On desktop, **Automations** appears after **Board** by default. Right-click a navigation item to show **Inbox**, **Coordinators** or **Canvases** in the rail. **Integrations** starts collapsed. Your saved choices take precedence over these defaults. The phone menu keeps the full set of available tools until you customize it.

**Board** in the rail opens the workflow board when you want to see every task by stage. Links that select a board item open the board.

Open a task from Today, Tasks, the sidebar or Board to read and reply beside the list. On a phone, drag the sheet handle to expand the conversation. Close the conversation to return to your place or choose **Open full page** for a dedicated task page.

## Start a task from a goal

Open **Assistant** on Today or Board. The conversation takes the right half of the work area on desktop (and remembers your dragged width across reopens) and opens as a bottom sheet on phones. Select **Full screen** to expand it or **Restore** to return to the previous size. On phones, drag the top sheet handle up or down to resize or dismiss the sheet. Pressing **Escape** closes any open overlay or dialog first, then closes the Assistant panel in one keypress. Closing the panel keeps your draft. When you reopen the Assistant, it first looks for a conversation waiting for your input, then one running, then one with an unread result. It picks the most recent in that group. If none qualify, you get a new composer. Choose an older conversation from history to resume it.

Switch between conversations from the collapsible left **Conversations** sidebar on desktop (open beside the conversation when the panel is wide or full screen, or toggled as an overlay in a narrow split) or from the **Conversations** bottom drawer on phones. Conversations stay sorted by most recent activity. Use the row menu (`...`) or desktop right-click to rename or delete a saved conversation, or use the plus button to start a new one.

Choose an agent if prompted. Type a goal or select a starter to fill the draft, then send it. Follow up in the same conversation or start another from the history list. Opening a task card takes you to that task's thread.

A confirmation appears pinned at the top of the active conversation and under **Needs you**. Once resolved, it disappears. Open **Change history** to check recorded changes and available undo actions.

The Assistant creates the task from your words. It chooses:

- **Repository:** the one you named, otherwise the one this workspace used most recently, otherwise the only one. If the repository you named is unavailable, the Assistant asks before using another one. It also asks when several repositories qualify and none was used recently.
- **Workflow:** the most recently used one, otherwise the first.
- **Agent:** the workspace default agent.

The new task appears as a card in the conversation with a link and its repository, workflow, and agent. The agent starts immediately, so the repository and agent are fixed. Select the workflow chip to move the task to another workflow; the move can be undone like any other assistant change.

If the workspace has no repository or workflow yet, the Assistant says so and creates nothing.

## Undo assistant changes

When the Assistant edits a task or its configuration, the conversation shows a collapsed **Recent changes** disclosure with the count of recorded edits. Expand it to inspect each receipt and select **Undo** beside a change. Receipts cover task titles, descriptions, priorities and states, moves between stages or workflows, stage additions, edits and reordering, and workspace settings. A single workspace edit can change the name, description, default task agent, configuration agent, executor and environment. Undo restores those changes together. A later edit to any of the changed fields blocks the whole undo.

If the Assistant changes the starting stage, **Undo** restores the previous starting stage and keeps later edits to its name and instructions. If someone removed the previous stage or selected a different starting stage, review the current workflow before trying again.

You can undo the creation of an unused stage, including a new starting stage. If a task is in the stage or queued for it, a participant has been added, or another stage refers to it, **Undo** leaves the workflow intact. Review those dependencies before removing the stage.

If the Assistant moves a task while its agent is working, the move waits until the turn ends. The receipt appears in the conversation that requested the move once it takes effect. A later move blocks **Undo**, even if the task returns to the same stage.

While a task waits for its dependencies, you can ask the Assistant to update its launch prompt. The receipt hides the prompt text. If you also changed the title in the same request, **Undo** restores both together. Once the task starts or the pending launch changes, the old receipt can no longer restore the prompt.

If your workspace uses canvases, the Assistant asks before creating source files or publishing a release. Check the version and permissions before publishing. A release can run immediately. If the source changes while you decide, ask for a fresh preview.

A canvas data change receipt shows the canvas title. **Undo** restores the previous value or removes a newly added value. You can still undo after someone edits a different value. A later save to the same value, a new active release or changed access can prevent restoration.

When the Assistant publishes review findings, the receipt shows the task title and finding count. **Undo** removes that review and brings back any open findings it replaced. If someone has since resolved or dismissed a finding or published another review, the old receipt cannot overwrite their work.

You can undo a plan, walkthrough or handoff document written by the Assistant. Undo removes a newly created item or restores the previous content of an existing one. Plan and document history keep the restoration as a separate revision. The shared receipt shows the title and hides the body. If someone edits the item or adds plan feedback, review the latest version before making another change.

A stage model change can be saved while a session is still replying. The receipt shows **Applying** until the session finishes its turn. It shows **Applied** when Kandev confirms the change for all affected sessions. Reopening the conversation keeps that confirmation visible until you undo the change. If Kandev cannot confirm the change, check the affected tasks. A session that failed to switch tries the current settings again when it becomes ready. If you undo the change, the Assistant restores the earlier model and options and keeps any selections you changed afterward. A stopped session stays stopped. If you undo the change before starting it again, it uses the restored settings.

The Assistant can still read preferences saved for the old workbench, such as panel layouts. Task Thread ignores those values. If a request includes an old preference, nothing in that request changes. Remove the old preference and try again. You can still change the font for CLI sessions.

When you change personal preferences through the Assistant, the change takes effect immediately. Only your account can undo it. The shared receipt omits preference values. A later edit to the same setting blocks undo. For a collection, such as saved views, a change to another item in that collection can also block undo.

You can undo a utility agent name or description, an editor name or the name of your notification provider. The shared history hides notification names. If the same request changes how a command runs or where notifications go, review the entire request before it takes effect.

Runtime overrides can affect everyone on the installation. Check whether a restart is required. Before confirming scheduled maintenance, check the retention limits. You can include registered temporary files that have been inactive for at least 24 hours. Allowing Go cache cleanup while tasks are running can interrupt active builds and permanently remove cache data. Confirming a policy edit saves the schedule without starting a cleanup run.

You can undo changes to the default Jira project, the default Linear team, a Sentry instance name or GitHub presets. The GitHub preset receipt hides query contents. When a request also changes GitHub repository scope or task credentials, review the entire request before confirming. Repository scope affects which issues and pull requests watches discover. Credential mode controls how new tasks authenticate.

When the Assistant edits a workflow, its receipt shows the old and new values of the changed fields. You can undo the name, description, workflow prompt or default agent profile. For example, undoing a rename leaves a later prompt edit intact.

When the task agent adds or removes a dependency, the receipt names both tasks. **Undo** affects only that dependency. If restoring it would create a cycle, Kandev leaves the tasks unchanged.

From Today or a task conversation, ask the Assistant to change the comparison base for a specific task repository. The receipt shows the previous and new bases. **Undo** restores the original branch and any linked comparison target, provided the selection still matches the receipt. This changes how Kandev compares your work. The pull request on the code host keeps its own target branch.

For an agent profile, a receipt shows the previous and new values of the preferences it covers. These include the profile name, model, fallback settings, availability and automatic approval. Undo applies only to the fields shown. It leaves later edits to other fields intact. You need permission to manage agent settings to undo a profile edit.

If you ask the Assistant to turn MCP on or off for an agent profile, use **Undo** to restore the previous switch value. The server list stays intact.

- Reopening the conversation restores its three most recent receipts. You can also undo changes from the Task Thread.
- Undo restores only the fields that changed. For example, if the Assistant renamed a task and you later changed its priority, undoing the rename keeps your new priority.
- If the same thing changed again afterwards, Undo is refused. Undo the newer change first.
- Undone changes stay listed and are marked **Undone**.

Select **Change history** in the Today header to see workspace changes, newest first. Select **Load more history** for earlier changes. If loading fails, retry without losing the rows already shown. You can undo a reversible change directly from its row, even after it leaves the three most recent receipts. For changes made in a conversation, select **Open conversation** to return to that session.

## Confirm actions that cannot be undone

Deleting a task, workflow, workflow step, agent profile, executor profile, task plan, or walkthrough cannot be undone. When the Assistant wants to do one of these, it stops and shows a card marked **Needs confirmation**. For a plan or walkthrough, check the task and item titles. If someone changes the item or adds a plan comment before you confirm, the deletion fails. Review the latest version before asking again.

Before stopping a child task, check the task and the list of active sessions. If another session starts or the work changes, ask for a fresh confirmation. Stopping a child task leaves the parent running.

A normal message waits for a busy child to finish its turn. **Interrupt child task** asks to send a message that can end the current turn early. Check the task and session before confirming. Cancelling the request leaves the message out of the queue. If the child has moved on to another turn, ask for a new request.

Before starting another session, check the target task, agent profile and optional session name. The confirmation card leaves out the prompt. If the agent profile changes, review a new request before starting the session.

Before deleting a task, check what happens to its files. The card shows whether to keep them, remove a clean worktree or discard local changes. Deleting when changes cannot be checked carries a separate warning. Cancel if you need to inspect or save the files first.

When the Assistant requests a move to another workspace, check the task title and both locations on the confirmation card. The task keeps its conversation and history, which people with access in the destination may be able to read. Choose **Cancel** to leave it in place. If the task or destination changes while you decide, ask for a fresh preview.

Archiving a task can stop its sessions and remove a managed workspace. Restoring the task cannot bring back that work. In a conversation, the Assistant asks before archiving the named task. Its subtasks stay where they are.

The Assistant also asks before changing an executor or creating or updating an executor profile, including changes made through general settings. Check the executor or profile name and the list of settings involved. If access changes, check whether the request makes the resource private or shared. A shared profile on a private executor still requires access to that executor. The card hides scripts and environment values. The Assistant preserves administrator-only container settings when you edit a profile. If the executor or profile has changed since the request, ask the Assistant to prepare a fresh change.

The Assistant asks before creating or importing workflows. An import card lists the workflows to add and the duplicate names it will skip. Check the source document before confirming. Imported stages can run instructions when tasks reach them. If someone changes which workflows already exist while the card is open, request a fresh preview. If every name already exists, the Assistant skips the import.

When the Assistant links, unlinks or replaces a pull request or merge request, check the task, repository and review number. A replacement shows the current and proposed links. Confirming changes the task association without merging or closing the review. If a replacement fails, check the task header before retrying. Both links can remain if the code host cannot finish the change or roll it back.

When the Assistant changes review automation, check the linked PRs or MRs and each switch. Auto-merge can merge eligible changes without asking again. Auto-fix and notifications can start agent work. A custom auto-fix prompt applies to the task on the named provider. Its text stays off the card. If confirmation fails, check each provider before retrying. Changes on one provider can succeed even if the other fails.

Repository settings can change future checkouts, run scripts or expose stored secrets to tasks. The card shows the repository and affected settings. Check the proposed changes with the Assistant before confirming. Keep secret values out of the conversation. Checking whether a remote URL is valid requires no confirmation. Saving it does.

Before editing an issue or review watch, check the provider, watch ID, and any change to its enabled state or cleanup policy. Watches can create tasks and cleanup can delete them. The card hides prompts and queries. If someone edits the watch before you confirm, request a fresh preview.

For Jira, Linear and Sentry issue watches and GitLab issue and review watches, you can ask the Assistant to bind a repository in the workspace and choose a base branch for new tasks. If you specify a branch without a repository, the entire edit is rejected. Clearing the branch selects the repository default. Removing the repository clears the branch too. Ask to remove the concurrent task limit to let the watch create tasks without a cap.

For a custom script, check the parent repository and script name. Review the command with the Assistant before confirming. Environment changes can affect other workspaces. The card hides commands, paths, Dockerfiles and build values.

Repository set name and description edits apply immediately with **Undo**. When you change membership or reorder repositories, check the order and each saved base branch before confirming. **Task default** clears the saved branch for that repository. If the card warns that all saved branches will reset, ask the Assistant to include the branches you want to keep.

Before the Assistant attaches a folder, repository or branch worktree, check the task, paths and branches on the confirmation card. The agent can read attached files. Removing access later cannot take back what it read or clean up branches and worktrees. Cancel if the location is unfamiliar. Changing the comparison base of an existing repository still supports **Undo**.

Before you confirm an automation change, check which triggers will be active. They can start work immediately. Disabling the automation stops active runs and cancels retries. The card hides instructions and trigger configuration. You can reveal the webhook secret in the automation editor.

When you ask the Assistant to change retries, check whether the automation will stop after a fixed number of retries or keep trying until it succeeds. If it reuses one task per pull request, check what happens on merge and on close without merging. **Delete task** removes the conversation and files. Choose **Archive task** to keep them.

Shared prompts can affect future work in other workspaces. To edit a synced prompt locally, switch it to **Local** in **Settings > Prompts** and save it first. Check the name and review the proposed wording in the conversation before confirming. The card hides the prompt text. A later edit invalidates the request.

Creating an agent profile requires confirmation. Check the agent, the new profile name and the automatic approval choice before confirming. You can also cancel to keep the existing profiles.

You can undo a change to an agent’s MCP support switch. Setting or clearing the agent’s MCP configuration path requires confirmation, including any switch change in the same request. The card hides the local path.

If a profile edit includes a command prefix, CLI flags, environment variables, dynamic routing or other settings without Undo, the Assistant waits for you to approve the whole request. For example, if you ask for a new name and a command prefix together, the name stays unchanged until you confirm. The card shows the affected fields and hides their values. Cancel and ask for a separate change if you only want part of the request.

Replacing the MCP server list requires confirmation. The card shows the profile, any change to the MCP switch, and the names of servers to set or remove. The Assistant can list server names, types and modes. It cannot reuse this summary as a complete configuration. Commands, environment variables and headers stay hidden. To keep the current servers, ask the Assistant to change only the MCP switch. If the configuration changed after the request, ask the Assistant to prepare a new one.

In task conversations, plugin tools that can write data or have no read-only declaration also wait for confirmation. Check the plugin and tool names. The card hides tool arguments. If the intended destination or changes are unclear, cancel and ask for details. Changing the plugin installation or its policy invalidates a pending confirmation.

- Select **Confirm** to run the action, or **Cancel** to leave everything unchanged. Both choices require permission to message the conversation. If you only have view access, the request stays open for someone who can respond.
- Open cards also appear under **Needs you** and pinned at the top of the affected task's thread.
- A confirmed action appears in **Change history** as confirmed by you and cannot be undone.

## Follow a task in its thread

Opening a task shows its thread: a compact header, any decisions waiting on you pinned at the top, the conversation transcript, and a focused composer.

The single-row header keeps the task title, state badge, **Conversation | Details** switch, session picker, and task actions visible while leaving the viewport for the conversation. Select **Details** to inspect or act on:

- the one-sentence outcome from the agent's latest reply;
- links to pull requests and merge requests, with check and review status on hover or tap;
- a branch link for a single repository when Kandev can match the branch to its upstream on GitHub or GitLab;
- **Code host unavailable** with the branch name when the task's GitHub or GitLab repository has no signed-in connection;
- the workflow stage bar with **Edit stages**, plus repository, agent, and task metadata.

Switching between **Conversation** and **Details** keeps your scroll position, active stream, draft text, and attachments intact.

On a touch screen, open **Details** and tap the current stage to see all stages in a bottom sheet. Select **Move here** beside an available destination to move the task. Tap a review status in Details to open its details and follow the link to GitHub or GitLab.

Questions and confirmations that need your answer stay pinned above the conversation. You can collapse a question while you read the thread. On desktop, drag the lower edge of the question down to give it more space. After you answer, the thread keeps a record of your reply.

The composer keeps four controls visible by default: attach, model, **Options** (opening session mode, effort, context usage, and related controls in a popover on desktop or a bottom drawer on phones), and send or stop.

The conversation folds each agent turn's tool calls into one expandable summary. File edits and per-turn changed files appear as read-only rows with their paths and line counts. Each message keeps copy, a compact timestamp, and a **More** menu for favorite, raw text, details, and fork. Review the code itself on the pull request or merge request.

Ask the agent to put a preview link on its own line, separated from other text by blank lines. The thread shows the link and its destination host in a card. Open the link to inspect the preview.

Select **Panels** to open the task plan, background work, or a plugin panel beside the conversation. On phones the panel covers the thread until you close it. Your unsent message stays in place. Linked canvases open on their own page.

A task whose session runs in CLI mode shows the agent's own terminal in place of the conversation.

Older task links that carry `layout`, `mode`, or `simple` parameters still open the thread; those parameters are ignored.

## Change setup in place

Some setup can be changed where you see it, with the same receipt and **Undo** as an assistant change:

- **Edit stages** in a board column header, beside the phone column switcher, or in the task's stage bar opens the workflow's stages. Add a stage, or select one to edit its name and instructions.
- **Workspace defaults** in the Today header sets the workspace default agent.

Each change applies to the current workspace, shown as **Scope: This workspace** beside **Apply**.

## Find everything else in System Setup

The rail's **System Setup** entry lists every other setting by area: agents and credentials, connections and integrations, executors, updates and backups, preferences, workspaces, and administration. Search at the top finds a setting by name. Each row opens the existing settings page, and its back link returns to System Setup.

`/settings` opens System Setup. Settings pages keep their `/settings/...` addresses, so saved links still work.

## Related pages

- [Sessions and Review](sessions-and-review.md) for parallel sessions, clarification answers, and pull request automation.
- [Tasks and Workflows](tasks-and-workflows.md) for workflow stages, moves, archive, and deletion.
- [Developer Tools](developer-tools.md) for the CLI-mode terminal and agent sign-in.
