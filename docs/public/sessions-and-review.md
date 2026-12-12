---
title: "Sessions and Review"
description: "Run named parallel agent sessions, answer questions, see what changed, and follow pull or merge requests."
---

# Sessions and Review

A session is one agent conversation on a task. Use it to direct work, see what changed, and give precise feedback before you merge or ship. Concurrent sessions share the same task environment, so give each writer explicit file ownership.

## Quick path

1. Start a session with a scoped prompt.
2. Watch chat and tool activity; answer clarification or permission requests.
3. Check the pull request's checks and review the code on the pull request; send focused feedback until the change is ready.

When you reopen a task, its previous conversation may appear while Kandev checks
for new messages. **Updating conversation…** stays visible during a slow refresh.
If the refresh fails, select **Retry** in the conversation pane.

## Find pull requests that need attention

> [!EXPERIMENTAL]
> The production profile disables Inbox by default. To enable it, see [runtime feature toggles](configuration.md#runtime-feature-toggles).

If `features.needsYouInbox` is enabled, open **Inbox > Needs you** to see **Questions** and **Pull requests** for the active workspace.
Kandev groups pull requests by task. Select a PR reference to open GitHub, or **Open task** to return to its conversation.

An open, non-draft linked PR can appear when no agent session on its task is starting or running. Reasons include requested or required review, requested changes, unresolved threads, failed checks, merge conflicts, workflow approval, merge-queue recovery, and awaiting manual merge. A PR that is only waiting for CI, a merge queue, or automatic merge does not add attention. Reading its task does not clear outstanding work. Closing, merging, or unlinking the PR clears its contribution; other actionable PRs on the task remain.

If a new commit cannot yet be checked, earlier actionable context stays visible as stale with its commit ID and a current-status-unknown label. It does not mean the new commit is ready.

The Inbox badge combines question bundles and tasks with actionable PRs. Multiple PRs on one task count once. A task with both a question and actionable PR work contributes to both sections.

If GitHub is disconnected or status cannot be retrieved, **Status incomplete** distinguishes unavailable information from an empty list. Previously observed applicable reasons are labeled **(last known)**. Open **Details** to read the status, follow **Settings** when available, or select **Retry**. Rate limits can delay retry. A successful retry request alone does not establish recovery.

Select **Hide** to hide the explanation for this browser-tab session. The compact status marker remains; select **Details** to reopen it. Questions remain usable while PR status is unavailable.

## Answer clarification questions

After Copilot resumes a session with an interrupted tool call, Kandev adds a
status row to the transcript. Select **Details** to read Copilot's warning.
If the call was the pending Kandev question, skip it and send a prompt. For
another or uncertain call, check its effects before retrying.

Questions support links, bold, italic, strikethrough, inline code, paragraphs, and simple lists.
Select an HTTP or HTTPS reference in question text to open it in another tab.
Links inside answer choices select the choice.

To read an older question, open **Inbox > History** and expand its row.
The expanded question supports the same formatting and reference links.
Selecting a reference label in the collapsed summary expands the row.
Opening a reference does not answer the question or change its status.

Select **Open task** on an Inbox row for an available Assistant to open that
conversation. Close Assistant to return to the same Inbox tab.

Pending shared context supports paragraphs, line breaks, links, bold, italic,
strikethrough, inline code, simple lists, and tables. Table overflow stays
inside the table area. HTTP and HTTPS references open in another tab. Resolved
context in History, permission requests, and custom answers remain literal text.
Clarification questions do not display embedded HTML, images, headings,
blockquotes, or code panels. Tables are supported only in pending shared context.
File references remain labels rather than opening workspace files.

Long context starts at its content height, up to an initial limit. Select
**Expand** to fill the available space. Select **Restore** to return to the
previous height, including a height you set by dragging the panel's top edge.
Drag the panel's top edge to resize it, or double-click the drag handle to
return to content sizing. The panel keeps space for the chat input and, in
Threads, a minimum transcript area.

### Attach files to an answer

Use the paperclip beside the custom answer, or in the question header when
custom text is disabled, to add screenshots or other evidence. You can also
paste an image directly into the custom answer. A bundle accepts up to 10 files
and 100 MiB in total. Each file is limited to 100 MiB.

Selecting an option records a draft. For one question, select **Send** to submit
the answer. For several questions, select **Submit answers** after answering
each question. An image-only paste keeps the selected option, typed text, and
focus. Ordinary text paste behaves as before.

The paperclip badge shows the file count, upload progress, or failure. Open the
paperclip to view, retry, or remove files without losing the answer. A submission
waits while a file is uploading or has failed. If delivery fails, Kandev keeps
the answer and its files for a retry.

Kandev delivers each file as a readable path in the agent's execution. It does
not add a native image block to the tool result, so the agent inspects images
with its file-reading tools. If an upload or the runtime cannot deliver a file,
the answer fails visibly instead of reaching the agent with a missing file.

## Start a parallel session

You need a task with an environment and at least one agent profile compatible with that environment's executor.

On desktop:

1. Open the task.
2. Select **+** in a non-sidebar panel group.
3. Select **Agents > New Agent**.
4. Choose a compatible profile and enter the initial prompt.
5. Choose its starting context.
6. Select **Start Agent**. Kandev opens the new agent tab.

The New Session dialog does not accept a session name. Rename the session from its tab menu after it is created.

The empty-panel watermark has the same **New Agent** action. On mobile, open the **Sessions** picker and select **New session**.

To add MCP servers before launch, expand **Advanced settings** below the prompt.
Select the count beside **MCP servers** to open the picker. On phones and touch
tablets, the picker opens as a bottom sheet. The count includes only your session
additions. Servers inherited from the profile, repositories, and task remain
included. Closing the picker or collapsing Advanced settings preserves the draft.
Handoff uses the same controls.

If simultaneous starts are still preparing the shared workspace, the later
start waits for that preparation and tries to attach once. Failed or unfinished
preparation leaves the start retryable without creating another workspace.
Later sessions preserve the existing primary session and its initial settings.

The profile picker shows only profiles compatible with the task executor. If none are available, use the link in the dialog to configure an executor or agent profile. See [Agents and profiles](agents-and-profiles.md).

### Choose starting context

| Option                  | What the new session receives                                                                  | When to use it                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Blank**               | Only the prompt you enter                                                                      | Independent work that needs no earlier discussion                                                                     |
| **Copy initial prompt** | Copies the first user message from the currently active session into the editable prompt field | A parallel approach; it is not guaranteed to be the task's original description, so inspect and edit it before launch |
| **Summarize a session** | Inserts a utility-agent summary of the selected conversation into the editable prompt field    | Continue or branch from work already discussed                                                                        |

**Handoff** from an existing session opens the same dialog with Blank context and an empty prompt. Select a session summary when you need earlier discussion. Summarization requires a working `summarize-session` utility agent. Review generated summaries: they can omit constraints or decisions.

Prompts support pasted, dropped, or selected attachments. A prompt can contain at most 10 files, with a limit of 10 MiB per file and 20 MiB in total. The prompt itself is required.

When you start a prepared session with an explicit brief, Kandev keeps that brief in the first stored message and in the agent input. A destination step prompt without `{{task_prompt}}` runs before the brief instead of replacing it; a step that uses the placeholder inserts the brief where the placeholder sits. The brief is instruction text, not a permission mode. Use the profile, executor, and workflow controls to restrict what the agent can change.

## Manage session state

Right-click an agent tab on desktop to manage it. On phones, open **Sessions**, then select the session row's **Session actions** button. Available actions depend on the session's current state.

| Action              | Effect                                                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rename**          | Desktop: changes the session's display name, up to 120 Unicode code points                                                                                                 |
| **Set as Primary**  | Makes a stoppable session the task's primary target                                                                                                                        |
| **Stop**            | Cancels the active agent turn for this session                                                                                                                             |
| **Restart session** | Stops and resumes the same active session. Keeps its history and workspace without sending a prompt.                                                                       |
| **Resume**          | Attempts to continue a completed, failed, or cancelled session                                                                                                             |
| **Delete**          | Permanently removes the conversation; if it was primary, another session is promoted when possible. The task workspace and its files are kept; a later session reuses them |
| **Share**           | Opens the publishing preview for an eligible session                                                                                                                       |
| **Handoff**         | Opens the launch dialog with Blank context. Select a summary when you want to include this conversation                                                                    |
| **Close Others**    | Closes other visible agent panels without deleting their sessions                                                                                                          |

Deleting a conversation preserves its accepted token and cost accounting.
Workspace or organization deletion has separate [accounting erasure rules](usage-history.md#retained-accounting).

Restart is available while a session is starting, running, or waiting for input. Stopping the primary session can make another active session primary, as with a normal Stop. If Stop fails, Kandev does not attempt Resume. If Resume fails, the conversation remains available for recovery. A lost connection between the two actions can leave the session stopped.

Copilot can fail to refresh plugins that your organization requires. When that
non-blocking refresh fails, the session shows one muted status row that says
Copilot continues with its current plugin setup. Copilot can retry the refresh,
but the row appears only once and stays in the same place after reconnect or
reload. The warning does not create a turn, an unread marker, or a notification.
Normal replies and later prompts continue in the same conversation.

If Restart's Resume returns a history-continuation action, the selected
session's recovery card keeps that action available after the menu closes.
Select **Continue from saved history** to start a new native conversation
from Kandev history. The interrupted prompt's outcome remains unknown, and
Restart never starts this continuation automatically. A failed continuation
keeps the action available for the same recovery incident.

Restart keeps the selected conversation open throughout the attempt. If you select another conversation
while restart is pending, Kandev keeps your later selection.

While a session restarts, you can edit its draft, but you cannot send it.
**Restarting session...** appears above the composer until the restart requests
finish. Other sessions remain usable. Sending becomes available under the normal
readiness rules. If restart requires recovery, use the recovery actions first.

Stopping a session is not deletion. Resume needs the executor's session record. A removed worktree, expired remote environment, restarted executor, removed profile, or missing runtime record can require a fresh session.

If the runtime is already gone, stopping a session that is waiting for input or
has finished closes its stale open turn and preserves its session state. A
session that is still launching can return a stop error; retry after the launch
has settled.

When a turn, startup, or resume fails:

- When an ACP agent returns a prompt error in an interactive task session with a concrete agent profile, Kandev records a failed turn and keeps the same process, connection, and native conversation available when it can confirm that runtime is still usable. This covers generic internal, database, authentication, quota, and invalid-model errors, not only classified capacity, overload, or rate-limit failures. Kandev does not replay the failed prompt. Automatic retries still apply only to existing supported classifications. For model capacity, confirmed tool results do not stop automatic continuation, but a pending permission, a pending or uncertain tool outcome, or a non-command tool failure does. A confirmed nonzero terminal command exit on a supported Codex conversation stays failed in history and does not stop continuation by itself. Other failures require your next message. You can send another message or choose a supported model in the same session, and retry feedback reports only attempts that started. Office and automation tasks, dynamic routes, utility sessions, and passthrough sessions keep their existing failure handling.
- When startup or resume fails, or Kandev detects an unusable runtime, it adds one recovery entry to the selected session's chat. Select **Resume** to restore the saved conversation, or expand **Technical details** to inspect the failure.
- After a backend restart, Kandev restores eligible interrupted sessions in the background when it can verify the saved workspace owner, native conversation, and delivery journal. The transcript gets one informational message and the normal composer returns. The interrupted prompt keeps its unknown outcome and is never sent again. If identity or delivery proof is missing, or another recovery block remains open, use the recovery controls shown for that session.
- When the agent process exits before initialization completes, the recovery card reports the observed exit status. If mise refused the workspace configuration, the card says **Agent startup blocked by mise** and asks you to review the configuration on the execution host. Kandev never trusts a repository or runs `mise trust` for you. If you trust the configuration, run `mise trust` on that host before retrying. Other ordinary exits show the status without guessing a toolchain cause.
- If the first task launch fails before the provider accepts the submitted prompt, select **Start fresh session** to retry that prompt in the same task session. Kandev restores the original text and available file-backed attachments after the provider is ready, and records one user message. The retry also receives the task's current workflow and step instructions. It does not replay an accepted prompt or earlier conversation. If an original attachment is unavailable, Kandev leaves the failed session and warning in place; reattach the file in Chat before you continue.
- When **Start fresh session** replaces an existing conversation, it opens a new native conversation and delivery stream. Unresolved work from the previous conversation stays in history and is not sent to the provider again.
- **Restore read-only workspace** does not send the pending prompt or dismiss its startup warning. The warning is resolved only after the provider confirms readiness for the matching recovery attempt.
- For failures that require manual startup or runtime recovery, the current unresolved failure replaces the blocked message composer with one recovery card. Automatic resume and workspace-restore failures appear in that card, with separate causes in Technical details, rather than a second session banner. Every error entry keeps its summary and expandable technical details in the chat history, even while the recovery card is visible. Recovery buttons appear only on the current card.
- In Kanban preview, selecting Plan keeps the recovery card below the Plan content, in the composer area.
- Repeated delivery of the same failure does not add another entry.
- A failed interactive turn also adds a durable error badge to the task row. Focusing, reading, or opening the task does not clear it. For the current retained-turn error, when ordinary manual input is available, select **Dismiss and continue** in the error alert to send one visible `continue` message to that same conversation and acknowledge the observed failure after acceptance. The action keeps your composer draft and attachments and is unavailable while another turn or automatic recovery owns the session. Select **Dismiss turn error** to dismiss without sending, use the task menu dismissal, or send a new prompt after the error appears. A newer failure restores the badge. A runtime recovery error shown at the same time keeps its own separate control.
- History loading and new messages keep the normal chat scroll behavior.

For eligible failed Auggie ACP task sessions, the recovery card explains that
**Resume** keeps the same conversation and skips saved mode and model overrides
for that attempt. A success notice reports the provider-confirmed model name or
ID when available. If the provider does not confirm a model, the notice makes no
model claim. The notice confirms that the previous conversation was preserved,
that saved selections remain unchanged for future launches, and that the
restored permission mode may differ. A recovered failure remains in chat history
with a **Resolved** label. A manually dismissed failure is labeled **Dismissed**
and does not report a successful recovery. The matching failure remains
**Resolved** even when a separate success notice is missing from the loaded chat.
A later failure keeps its own recovery controls.

<a id="experimental-interruption-continuation"></a>

### Background workload cleanup

Kandev marks open background workloads as **Ended** once it confirms that their
owning agent process is gone. This also cleans up stale entries after a backend
restart. Ended means that the process stopped without a reported outcome; it does
not mean the work succeeded.

A live process, failed liveness probe, or unresolved retained-agent recovery keeps
work open. A terminal session state alone does not prove that teardown finished.
If a delayed provider completion arrives, Kandev retains its actual outcome.

### Interruption continuation

Interrupted conversation continuation is supported by default for eligible
transient Cursor ACP failures. It can continue the unfinished request in the
same saved conversation after output or completed foreground tools. Kandev sends
a hidden internal continue instruction, preserves the transcript, and keeps
previous results. It does not resend the original request or create a replacement
conversation automatically.

Recovery shares the existing five-attempt budget and paced backoff. One notice
shows waiting, reconnecting, or continuing, with a **Cancel** action. Once actual
output or attributable foreground tool activity confirms that the agent resumed,
the notice and its Cancel action are dismissed. The normal running indicator and
the composer's **Cancel agent** control then cover the continued turn. Desktop and
phone Chat apply the same rule after reload and in another viewer. Dismissal does
not extend or reset the attempt budget. Cancelling the continued turn returns
control to Chat without advancing the workflow when the ACP runtime is still
usable; normal recovery actions remain available if it is not. If a later
interruption enters recovery, its own warning appears. An exhaustion message reports attempts that actually started; a
refused recovery does not claim retries ran.
Pending, unknown, failed, cancelled, malformed, or conflicting tool outcomes
prevent automatic continuation. So do subagents, background work, unresolved,
denied or cancelled permissions, and overlapping work after a turn handoff. If the
runtime remains usable, send a follow-up in the same conversation. If it is
unavailable, use the manual recovery actions. Missing saved identity and
unsupported agents also require manual recovery. New human work takes priority.
Backend restart retires the old automatic notice without launching a
continuation or interrupting adopted live work.

No exactly-once execution guarantee is implied.

**Restore read-only workspace** makes the existing files available for inspection without claiming that the agent resumed. The session entry remains visible until the session resumes successfully. Kandev uses stacked touch-sized actions on phones. A failure in another session remains in that session's history.

If automatic resume restores the workspace in read-only mode, select **Resume session** in the notice to continue the saved conversation. The action stays visible while **Recovery details** is collapsed. Resume does not resend an interrupted instruction; send your next instruction after recovery succeeds. If a recovery card is already shown in Chat, use its Resume action.

The recovery card places the recommended action first and shows every available alternative as an individual button, including **Restore read-only workspace** and **Start fresh session** when eligible. Buttons wrap on desktop and stack at touch size on phones. Runtime installation failures offer **Retry**; provider quota failures show reset guidance, while Archive and Delete remain in the task menu. Restoring the workspace does not restart the agent. Expand **Technical details** for wrapped, bounded diagnostics; **Copy details** copies the same redacted text you see. When a workspace pane can identify the same failure and its visible recovery entry, **View recovery** opens Chat and focuses the recovery card. Independent workspace failures retain their own retry.

Failures during task or workspace preparation appear as one task error strip below the task header and above the session and Plan tabs. The strip remains visible when you switch sessions or tabs and disappears only after task recovery succeeds. Select **Show details** to open the available guarded actions in a desktop dialog or phone drawer.

If Kandev cannot prove that the native conversation is available, it keeps the
session blocked and shows **Continue from saved context** when that action is
safe. This action starts a new native conversation from bounded Kandev history.
It does not restore private harness state, running tools, or old provider paths.
This option applies to other recovery paths. Automatic restart recovery does
not replace missing or unverified native state with a new conversation.
Kandev does not resend a prompt when its outcome is uncertain. Resolve the
recovery notice before sending new work.

When a compatible agentctl process survives a backend restart, Kandev first
checks its delivery identity and durable cursor, then replays committed events
before it accepts new work. This delivery recovery is automatic and separate
from the executor setting that controls whether the agent process survives.
If the delivery evidence is missing or inconsistent, Kandev keeps the session
blocked and preserves Stop and the available recovery action.

After a restart, confirmed evidence that the exact Remote Docker or Sprites
instance is absent ends attachment so the existing recovery actions can check
the saved state. An unreachable host or control endpoint does not prove that
the instance stopped, so Kandev keeps that owner protected. Missing native
conversation or delivery evidence can still block Resume. Kandev does not resend
an instruction whose outcome is uncertain.

If Kandev can prove that a request failed before it was sent, it records a failed
submission without creating an uncertain-delivery block. A lost reply does not
prove non-delivery. Resolve any unknown-outcome recovery notice before sending
new work; blocked messages do not create another delivery submission.

If delivery is interrupted and the prompt outcome is uncertain, the recovery
card shows **Retry connection** and **Stop**. Retry connection reconnects the
original stream and replays committed output from its durable cursor. It does
not resend the prompt or start a replacement conversation. Legacy streams use
bounded intake and can show the same uncertain state when their missing output
cannot be replayed.

Kandev prepares large tool output before it enters the delivery stream. A tool
result that is too large for direct display keeps its category, status, and
identity, together with a bounded preview and an explicit truncation notice. A
failed delivery write causes Kandev to request cancellation of the current turn.
Kandev keeps reading, commits the real terminal when storage permits, and
otherwise preserves the uncertain outcome. Delivery health is checked in the background,
so the recovery card can appear promptly even when the agent is quiet or the
browser is closed. A live agent process does not prove that output delivery
still works.

An older session can already have its conversation loaded while a delivery block
still prevents new messages. For an empty historical delivery block, the card
also offers **Resume**. Resume checks and reconciles the saved delivery against
the same native conversation without resending the old prompt. **Retry connection**
and **Stop** remain available. A successful load alone cannot replace missing
proof about the original process, so automatic recovery may leave this action
to you. If Resume cannot verify the saved evidence, it keeps the session blocked
and reports the cause. If the saved delivery already has a fully recorded
terminal result, Kandev reconciles the matching stale block when the idle native
conversation is restored. This also applies when shutdown interrupted final
bookkeeping after the result was saved. The old result remains unchanged, and
no previous prompt is sent again.

Some older sessions saved a completion label before the matching terminal event
was retained. Kandev can still recover the saved conversation when it verifies
that the original process stopped and every delivery record stays consistent.
Resume keeps the historical label and payload, clears only the matching recovery
notice, and does not resend the instruction. A live owner, a later terminal, or
an unverified record keeps the session blocked with the cause. Do not edit the
database to bypass this check.

A resumed runtime checks delivery recovery before enabling new work. If the saved
evidence needs explicit recovery, the Resume controls appear before you send a
new instruction. An existing draft is retained while recovery runs; send it once
after the conversation is ready.

After a backend restart, Kandev uses durable evidence to verify the saved owner
and native conversation. If they match, Kandev restores the same task session
when its agentctl process has terminated. It does not send another prompt, add
a user message, or create a new turn. Send your next message when the composer
is ready. If queued messages remain, restoration turns **Auto-run** off and
keeps those messages. You can turn **Auto-run** on when you want them to run.

If the saved prompt record is missing, **Retry connection** checks the retained
delivery record. Kandev restores it only when one saved user message matches one
retained record. The original message stays in the conversation with a blocked
delivery label. Retry does not send that message again, and the prompt outcome
stays unknown. If the original agent process cannot be verified, Kandev keeps
the session blocked and shows the reason. Record repair alone does not allow
continuation.

Automatic restoration stays blocked when Kandev cannot verify the saved owner,
native conversation, generation, or journal. A missing native conversation,
unknown or changed owner, or locked or corrupt journal does not start a
replacement conversation. The session keeps its safe recovery controls, such
as **Stop**, while other eligible sessions can recover independently.

**Stop** remains available while Retry is pending. The card reports a failed
Stop request or an unconfirmed cancellation. Retry reconnects and reconciles
the saved delivery state; it does not create a new instruction.

Agentctl saves output in a journal on the executor's disk until the backend
confirms that it saved the output. The journal also operates while the backend
is connected. During a disconnect, the journal grows as the agent produces
output. After reconnection, Kandev replays the output and acknowledges saved
records, including when the agent has no new output.

The journal has no default 256 MiB stream limit or 2 GiB total limit.
Unacknowledged output does not expire after a week or another fixed interval.
The agent can continue independent work while usable disk space remains.
Requests that need the Kandev backend, such as backend tools, can wait or fail
during the outage.

Memory buffers and replay batches remain bounded. Agentctl reserves disk space
for control and recovery records. If usable space approaches that reserve,
agentctl blocks new prompts and requests cancellation of the affected turn.
Committed output remains available for replay. A failed cancellation does not
prove that the agent stopped. The journal never discards unacknowledged output
to make room.

Backend delivery cleanup preserves saved conversation output on desktop and phones.
It removes redundant transport payloads after safe projection and settlement.
If an ACK was lost after cleanup, **Retry connection** uses the persisted cursor without resending the prompt.
Uncertain work remains protected. **Stop** and the existing recovery actions remain available.
See [delivery retention operations](operations.md#backend-delivery-retention) for expiry, deletion, and rollback limits.

Kandev can replace the local agent runtime while the backend and browser
connection stay active. This restores runtime service only. A session with an
uncertain prompt outcome remains blocked until a safe recovery action or the
next backend restart restores it. Runtime replacement does not resend that
prompt or resolve its external effects.

If the session limit delays your message, chat shows a yellow warning above the queue count. The warning includes the current session limit when available. Your message is saved. With **Auto-run** on, it can run when capacity becomes available. With **Auto-run** off, open the queue and turn it on to resume automatic delivery.

Stopping a turn does not itself run the next queued message. If pending rows remain, Kandev sets their session's **Auto-run** switch to OFF. Expand the queue and turn Auto-run ON when you want FIFO processing to continue.

The expanded queue also lets you pause or discard stale work. Its compact header places **Auto-run** and **Auto-merge** pills beside the queue count. **Remove** is available for every visible pending row, including messages from users, peer agents, workflows, and server actions; **Clear all** removes all visible pending rows in that session. Only user-origin rows remain editable. A message already reserved for delivery is hidden from the queue and cannot be cancelled with these controls.

Use **Auto-run** for queue processing:

| Setting | Queue behavior                                         |
| ------- | ------------------------------------------------------ |
| **On**  | Runs one eligible row per turn in FIFO order.          |
| **Off** | Lets the current response finish and holds later rows. |

- The setting belongs to the session and survives an empty queue, reload, and backend restart.
- A pending clarification or another lifecycle guard can hold the queue while Auto-run is on.

**Auto-merge** combines compatible adjacent messages and folds agent sub-task messages into their sender task's latest queued entry, even across other ordinary messages. User messages never move. It follows the install-wide setting, ON by default, until you change the session's pill; that change creates an override for the session's lifetime.

Turning a session's Auto-merge from OFF to ON immediately compacts pending rows using both rules. OFF disables automatic folds without splitting prior content. Auto-run is unchanged, and global changes affect later messages only, never compacting the backlog. See [queue grouping rules](coordination.md#coordinate-with-targeted-messages).

### Recover from low disk space

Kandev reads capacity from the executor that runs the agent. A warning row
appears above the chat composer at 90% disk usage and clears below 85%. Work
continues while the warning is shown. Open **Details** for measurements, or
**Storage** for a local session. A remote warning names the executor and does
not link to local cleanup.

Select **Dismiss** (the × button) to hide the Storage row for this task until
the browser tab session ends. The dismissal survives reloads and task switching.
Later storage observations do not show the row again in that tab session.
Dismissal does not stop monitoring, clear a storage problem, or remove session
recovery controls.

Capacity and delivery pressure keep separate observation times. A fresh disk
measurement does not make an old delivery failure current. If no delivery
status arrives for 90 seconds, the headline changes to **Last reported** and
**Details** shows the pressure and capacity observation times separately. A
healthy delivery status clears the blocked-output headline without another
prompt. A disk warning can remain after that headline clears. An older backend
that does not report pressure freshness continues to show **Last reported**
instead of treating capacity time as pressure time.

Delivery pressure shows the cause when the runtime reports one. **Details**
gives guidance for that cause. If the cause is unknown, the row says **Delivery
is blocked**. Open **Details** for guidance to inspect runtime logs or use
session recovery. The pressure headline shows disk usage only for a low-space
guard. When the delivery cause is not a low-space guard, storage health is in
the warning state, and a usage value is available, **Details** labels that
usage as a separate high-usage sample. It can appear below 90%, such as at 88%,
while the warning remains active. Its free and total values come from the
capacity sample, not the failed write.

A session that stops because storage is full shows **Session interrupted by low
disk space**. Free space on the executor filesystem, then use **Resume
session**. Do not delete delivery data or start a fresh conversation to fix
physical capacity. A journal limit, delivery limit, or oversized output uses its
own cause and guidance, and technical details stay collapsed.

After a cancelled turn settles, Kandev can also correct a stale running
indication from the saved terminal record. The conversation, the interruption
history, and the saved terminal identity remain unchanged. The correction does
not resend the cancelled instruction or start a replacement turn. An
independent recovery block, a live successor prompt, or a foreground tool keeps
the session state unchanged until that work settles.

These controls do not clean up storage automatically. Cleanup policy remains in
**Settings > System > Storage**.

### Send while a session resumes

You can write and send the next prompt while an existing session is starting or resuming when its queue identity is ready. Kandev stores the prompt in the session queue, clears the composer after admission, and shows the normal queued-message indicator. The prompt runs when the session becomes ready and Auto-run is ON.

If Auto-run is OFF, the prompt remains pending until you turn Auto-run ON in the queue controls. If resume fails, the accepted prompt stays in the queue with the session and is available after a later successful recovery. Environment preparation without a usable session queue does not enable Send.

When you queue a prompt, Kandev records a submission identity before it reports success. The browser waits up to 10 seconds for a prompt without attachments and 30 seconds when attachments are included. If the connection result is uncertain, it checks the queue and recent conversation, then retries the same submission once. The server uses the identity to prevent duplicate entries.

A full queue, invalid content or attachment, identity conflict, or unavailable session shows a **Message not sent** error and keeps the draft and attachments. If delivery remains uncertain, Kandev shows **Message send status unknown** and keeps them for inspection. A confirmed admission clears only the submitted draft; a failed queue refresh does not turn an accepted admission into a failure.

Every row has **Send Now** for priority delivery:

- It sends the row immediately when the session can accept a prompt.
- For an active turn, it waits for backend cancellation acknowledgement. A handoff already in progress cannot be replaced; a conflict leaves the rows pending for retry.
- After a successful send, Auto-run turns on. Kandev sends that row first, then drains the remaining rows as separate FIFO turns.
- The toolbar's **Cancel** stops the active turn and sends no queued prompt. It turns Auto-run off for the backlog and can complete the workflow step or move the task to review.

A CLI-passthrough profile displays the agent's native terminal interface in a PTY. It still belongs to the task, but it does not provide Kandev's structured chat messages and tool-call presentation.

## View active conversations in Threads

Use **Threads** to read active task conversations side by side without opening each task. Open it from the workspace view control or navigation, or go to **`/threads`**.

Threads shows one conversation tile for each task with an active primary agent session. The tile header shows the task status, workflow context, and any explicit permission or question that needs your attention. A normal waiting state does not mean that the agent asked a question.

On desktop, use the session tabs in a tile to switch between any existing session for that task. On a phone, tap the session control and choose a session from the bottom sheet. You can reply in the selected conversation without leaving Threads.

### Choose a layout and composer visibility

1. Open **View settings** beside the saved view name. On a phone or touch
   tablet, tap the view name first, then **View settings**.
2. Under **Display**, choose **Columns** for full-height chats or **Grid** for
   two rows. Layout choices are kept inside View settings.
3. Optionally enable **Auto-hide composer** and adjust **Maximum chats**.
4. Changes preview immediately. Use **Save** to update the view, **Save as**
   to create another view, or **Discard** to restore its saved settings.

Save or discard changes in **View settings** before switching saved views.
The view picker keeps your draft intact until you choose one of those actions.

Defaults are Columns, auto-hide off, and five total chats. Grid uses that same
chat limit across both rows; increase Maximum chats if you want more chats.
Each conversation scrolls independently, and the deck scrolls sideways when
needed. Short windows temporarily show Columns with an explanation in Display; Grid
returns when there is enough height, without changing the saved choice.

### Keep chosen tasks in a fixed order

1. In **View settings**, set **Task scope** to **Selected tasks**.
2. Under **Sort**, choose **Selection order**.
3. Open **Choose tasks** and select the tasks in the order you want the
   columns. Each selected task shows its position.
4. Select **Save**.

The deck keeps that order after a reload and while the agents work. A selected
task that only becomes active while the page is open joins at the end; reload or
select **Reapply sort** to move it into its selected position. To move a task to
the end, clear it and select it again. **Select all** adds the visible
tasks in list order. Use the direction button to reverse the order. Selection
order is available only for selected tasks; switching the scope to **All
eligible tasks** changes the sort to **Attention**.

With auto-hide enabled on a mouse or trackpad, the whole composer and its
controls hide when idle. Only the existing CI popover remains, when available.
Hover over a chat or focus its tile with the keyboard to reveal the composer.
The composer slides and fades in or out; reduced-motion settings make the
change immediate. CI stays available throughout.
The normal **Cancel** control remains available in the composer while an agent runs.

Typing, attachments, focused menus, and pending send/upload/cancellation
operations keep the composer open. Questions, permissions, and recovery
actions remain visible without hovering. **Hide composer** preserves an
unsent draft and returns focus to the tile; press **Enter** or move the pointer
out and back in to reopen it. Hiding does not cancel plugin operations.

### Navigate on a phone

Phones show one conversation at a time, even when Grid is saved. On phones
and touch tablets, the composer stays visible; the saved auto-hide preference
still applies when you return to a mouse or trackpad layout.

On a phone, each conversation fills the screen width. The topbar shows your
position beside the view name; small decks also show page dots. Position follows
your swipe, even while the next conversation is loading. Swipe sideways,
or tap the task title to choose a thread
from a bottom sheet. The picker also shows task status, workflow, and step.
Tap the view name below **Threads** at the top to change views. Use the separate
topbar menu button for the Assistant and system status.

If a warning appears beside the view name on a phone, open the view picker to
retry the failed saved-view update or dismiss the warning.

### Open or manage a task

Select **Open task** in a tile to open the task's thread. To link directly to a task and session, use a Threads URL with `taskId` and `sessionId` query parameters.

To manage the task without leaving Threads, select **Task actions** (the three
dots beside **Open task**). On desktop, you can also right-click the task
header; conversation text and editors keep their normal context menus.
The menu offers **Priority**, **Move to**, supported **Link** choices,
**Archive**, and **Delete**, according to availability. **Move to** contains
**Workflow step**, **Different workflow...**, and
[**Different workspace...**](tasks-and-workflows.md#move-a-task-to-another-workspace).

Choose **Move to** > **Different workflow...** to select a workflow and destination step, review
the entry preview, and optionally map fixed workflow profiles for this task.
On a phone, the form uses a full-height sheet with a scrollable body. Actions
apply to the task whose menu you opened, even if its selected session changes.
Canceling a form or confirmation leaves the task unchanged. See
[archive and deletion behavior](tasks-and-workflows.md#archive-unarchive-and-delete)
for confirmation preferences and cleanup consequences.

Once you confirm **Archive**, its conversation disappears immediately while
cleanup continues. With archive confirmation disabled, choosing **Archive** is
enough. If the request fails, the task returns when your current filters and
chat limit allow, without taking focus from the thread you are using.

If an action or view filter removes your current thread, Threads selects the
next remaining thread, otherwise the previous one. If neither survives from
the previous view, it selects the first thread in the new view. The empty view
appears only when no threads remain. Your workspace and view settings stay in place.

<details>
<summary>Let agents coordinate sessions</summary>

## Let agents coordinate sessions

Task MCP gives an agent three session-coordination operations:

- `spawn_session_kandev` starts another session on the current task by default. It can select a profile and name, and can target another task in the same workspace. The new session shares the target task's environment; its supplied prompt is its initial context.
- `message_task_kandev` sends work to a task's primary session or to an explicit session ID. A same-task sibling must be addressed by session ID, and a session cannot message itself.
- `stop_task_kandev` asks the current task to halt all live sessions on one same-workspace direct child. It sends no prompt and has no session-specific option. A stopped session is `CANCELLED` and cannot be resumed, so `spawn_session_kandev` is how the task is put back to work.

Delivery follows the target state:

- a running or starting session receives the message after its current turn;
- a waiting, idle, or completed session starts a new turn immediately;
- a created session starts with the message as its first prompt;
- a failed or cancelled session rejects the message.

Without an explicit session ID the message goes to the primary session, and falls back to the newest session that can still take a message when the primary is cancelled or failed. A session named explicitly is never redirected. When every session is terminal the call fails and names `spawn_session_kandev`.

The default pending-message limit is 10 per session. An admin can change it live under **Settings > Preferences > Task Behavior > Runtime**; `0` removes the cap. A valid `KANDEV_QUEUE_MAX_PER_SESSION` value takes precedence and makes only the capacity field read-only; changing the environment still requires a restart. Malformed environment values are logged and ignored, so the saved setting or default applies instead. Lowering the saved limit does not delete entries already waiting. An eligible direct automatic fold may still succeed at or above capacity because it does not add a row; other admissions are rejected, and staged attachments are rejected before any fold or claim.

The same card enables **Automatically merge queued messages** by default. Untouched sessions inherit this value and later changes to it. Changing a session's **Auto-merge** pill creates an override for that session's lifetime. Compatible adjacent messages from the same strict source fold into the earlier pending entry; agent messages also try their sender task's latest queued entry across ordinary intervening rows. Incompatible messages remain separate when capacity permits. Turning session Auto-merge from OFF to ON immediately compacts pending rows, while global changes affect later messages only. The target's ID survives. Automatic folding remains independent from manual **Enable queued message merging**. Interrupt delivery is restricted to a direct parent task messaging its child. Other senders always queue, and only user-origin rows may be edited or manually merged.

For urgent replacement work, the parent should use `message_task_kandev` with `delivery_mode: "interrupt"`; this cancels the current approach and immediately tries to dispatch the new prompt, with a safe queued fallback. Use `stop_task_kandev` only for halt-only intent. A successful stop marks every accepted live child session `CANCELLED` and schedules graceful teardown asynchronously. Kandev then attempts to move an eligible unarchived, non-Office task from `IN_PROGRESS` or `SCHEDULING` to `REVIEW`; other task states remain unchanged. A child with no live execution returns idempotent `not_running`, and its worktrees, environment, commits, task record, descendants, and queued messages are preserved. See [Coordination](coordination.md) for the complete authority and lifecycle contract.

Messages show peer attribution, and Kandev gives the receiving agent hidden reply instructions. The receiver can still decline the request. A full task UUID is sufficient for cross-workspace messaging, so treat task IDs as sensitive routing identifiers when untrusted agents share one deployment. See [Coordination](coordination.md) and [Automation and MCP](automation-and-mcp.md).

</details>

## Follow the task

A task opens as its [Task Thread](today-and-task-thread.md#follow-a-task-in-its-thread): the task's state, decisions waiting on you, and the conversation with the agent in one column. Select **Panels** to open the plan, background work, or a plugin's task panel in a side sheet.

In the **Plan** panel, select **Download** to save the current draft as
`plan.md`, including edits that have not yet been saved. Download is disabled
when the draft is empty.

In multi-select view filters, selected options appear first when search is empty. Workflow-step options keep their workflow headings. Typing a search filters and ranks the matching options as usual.

The phone menu groups plugin controls in one **Plugins** section. When both workspace and task controls are available, **Workspace** and **Task** labels distinguish them. Optional **System metrics** appear after navigation, before Utilities, when the app status bar is disabled.

Open **Settings > Preferences > Keyboard Shortcuts** to customize these bindings.
In **Chat Input**, enable **Escape pauses the agent** to pause a running agent
by pressing Escape while the chat input has focus. This option is off by default.
Use **Search shortcuts** to filter core and integration actions by name. Clear
the search to restore the full list; unsaved shortcut changes remain in the draft.

In the **Integrations** group, click **Unbound** beside an integration, press a
key combination, then select **Save changes**. The shortcut opens its Kandev
dashboard from any app page; Sentry opens its connection settings. Active
plugin links in the Integrations navigation group also appear here. These
personal shortcuts start unassigned and follow your user settings across devices.
Use the row's **Reset** action and save to remove a binding. Conflict indicators
identify combinations shared with other actions; existing Kandev shortcuts take
precedence. On a phone, recording a combination requires an attached keyboard.
Tab and Shift+Tab remain available for moving keyboard focus, including while
recording an integration shortcut. Ctrl/Cmd+Shift+P remains reserved for the
command panel.

Canvases use your saved Kandev shortcuts for actions available in the current
view. The default **Cmd+K** or **Ctrl+K** opens the Command Panel while you
type in a canvas. Printable and editing keys require Ctrl, Cmd, or Alt to
trigger a shortcut while a canvas field has focus. Terminal shortcuts apply
when the terminal has focus. A phone with a
hardware keyboard supports the shortcuts available in the phone UI.

![Settings > Preferences > Keyboard Shortcuts showing chat input and command panel bindings.](../screenshots/settings-keyboard-shortcuts.png)

When an agent creates a linked Git worktree inside the task workspace, Kandev attaches it as a repository root within about 30 seconds, or immediately when the agent reports it with `add_branch_to_task_kandev` and `worktree_path`.

Structured shell-command activity keeps the command, working directory, status, and output size in the chat row. Expand **Output** to fetch the transcript; Kandev continues refreshing an open, running command and stops when it reaches a terminal state. The disclosure separates standard output and errors, reports truncation and the exit code when known, and offers **Retry** when the transcript request fails. Historical command transcripts are loaded only when opened, which keeps long conversations responsive without discarding the stored output.

Large generic tool arguments or results can be shortened in Kandev history.
Their JSON includes `truncated: true` and a bounded `preview`; the agent still
receives its original tool result and continues running. Kandev does not retain
the omitted data for download.

For foreground ACP commands, consecutive output-only updates are grouped into
periodic snapshots, normally no more frequently than once every 250 ms while
delivery is available. Ordered boundaries can flush sooner.
The first output and final result remain immediate. With delivery protocol v2,
Kandev saves incremental changes and bounded checkpoints instead of repeatedly
saving the accumulated tail. This also bounds repeated output writes for slow,
hours-long commands after the retained tail fills. Each supported output field
keeps up to 256 KiB of UTF-8 text; truncation and authoritative final results keep
their existing meaning. Command state changes, conversation text and committed
replay records keep their normal ordering.

An already-running v1 runtime remains supported and continues saving full
snapshots until it is safely replaced through normal session handling. Its
storage cost does not gain the v2 bound merely because the backend was upgraded.
See [incremental shell delivery](operations.md#incremental-shell-delivery) for
upgrade and recovery limits.

The ring in the chat-input toolbar shows the active session's context-window use
when the agent reports a trustworthy window size. Open it to see used and total
tokens; it focuses on the active session's context window. The hover also shows
a session compaction count inferred from drops in used tokens. Copilot ACP
sessions, which can mix parent and subagent usage, are excluded from that
inference. On a supported Copilot runtime, new increments instead use successful
parent compaction events with an explicit applied outcome. Child and subagent
events do not add to the parent total. Older runtimes and retained agentctl
processes without this collection show **Unavailable** and keep their previous
totals. A zero count on an unavailable runtime does not prove that no compaction
occurred. If evidence was omitted or lost, the row shows **Partial** for the rest
of the session. Later events do not repair the missing history. Historical
estimated increments remain in the total, and Kandev does not relabel them as
confirmed native events or backfill old compactions. Missing samples or provider
resets can make eligible inferred counts approximate. Existing sessions keep
their previously inferred totals because Kandev cannot attribute old increments.
For account-wide
provider usage, install the [Provider Usage
plugin](https://github.com/kdlbs/kandev-plugin-provider-usage), which adds a
provider pill to the session top bar and can add a compact display to the global
status surface. That surface is off by default and follows the portable **Show
status bar** preference under **Settings > Preferences > Appearance > Status Bar**;
saving applies without a restart. The session top-bar pill remains available on
its own when the preference is off. When it is on, the plugin can also appear in
the desktop/tablet bottom bar or phone Status drawer. Configure the plugin under **Settings > Plugins >
Provider Usage**. Kandev hides the context ring rather than presenting
impossible data when reported use exceeds the reported window.

For workspace token and cost totals, open **Stats > Token Usage**.
Its [retained accounting](usage-history.md) combines accepted native usage and external collector observations.
Task archive, task or session deletion, and transcript or payload cleanup preserve that accounting.

Usage details distinguish model provider, agent client, token and cost sources, and captured user attribution.
Unknown and mixed users remain explicit after a conversation disappears.
The guide explains source coverage, reported or estimated costs, calendar limits, and saved values during a rebuild.

## Render math in Markdown

Shared Markdown reading surfaces render common LaTeX formulas with KaTeX. Use
single dollar signs for inline math and double dollar signs for a display
formula:

```markdown
Energy: $E = mc^2$

$$
\frac{a}{b}
$$
```

A standalone display can also use one line, such as `$$a^2 + b^2 = c^2$$`.
Escape a dollar sign when you need literal currency text, such as `\$100`.
Text such as `$100 and $200` remains plain text.

Formulas use the existing chat or file-preview reading area. Wide display
formulas scroll inside their own region on a phone, so the page keeps its
normal width. This rendering applies to agent chat, Markdown file previews,
task documents and plans, comments, pull-request and work-item descriptions,
release notes, changelog entries, walkthroughs, findings, and queued messages.

## Control chat animations

Open **Settings > Preferences > Appearance** and change **Chat animations**.
The setting is on by default and controls incoming text, new chat items, and
smooth scrolling on this device. Choose **Save changes** to keep the choice
across reloads, or **Reset** to discard the preview.

Your device's reduced-motion preference disables these effects even when the
switch is on. Turning chat animations off keeps content visible immediately
and leaves the session's auto-scroll preference unchanged. Scroll up to read
history without being pulled back by incoming content. Rich-output chart
animations have their own Appearance setting.

The device preference also makes Kandev's grid, rotating, and pulsing status
indicators static. Their labels and status updates remain visible. Changes to
the preference apply while the page is open; no reload is needed.

Select **Jump to latest** above the composer to return to the newest message,
including agent replies. The action appears only when newer content is below
the transcript. It does not change the session's auto-scroll preference.

## See what changed

The thread summarizes the agent's work as read-only evidence:

- each file edit shows its path and added and removed line counts;
- each turn that changed files shows a card headed with the number of changed files, a folder tree, and line counts;
- a walkthrough the agent publishes with `show_walkthrough_kandev` appears as a card listing its steps;
- a `.diff` or `.patch` file the agent shows appears as a rich-output preview.

File references in messages show their workspace path; they do not open an editor. Review the code itself on the pull request or merge request, where line comments, suggestions, and approvals live.

## Commit and open a change request

Ask the agent to commit, push, and open the pull request or merge request, or add a workflow stage whose instructions do it. The agent uses the task environment's Git and provider tools, so the GitHub CLI (`gh`) or GitLab CLI (`glab`) must be installed and authenticated there. History-changing Git commands can lose work; see [Git operations](git-operations.md) for the trust boundary.

Kandev links the change request to the task when it detects the push, or when the agent calls `link_task_pr_kandev`. Once linked, a chip in the thread header (and in the chat status bar) shows the change request's state. A linked change request also shows a status badge on the task's board card.

For GitHub pull requests, hover the chip (tap it on a phone) to see:

- checks grouped by result, with **Add to chat context** for failed checks, reviews, and comments;
- review and comment status, mergeability, and conflicts;
- **Open PR**, which opens the pull request on GitHub;
- **Merge PR**, enabled only when required checks, review state, and mergeability are ready;
- the automation controls described below.

When several pull requests are linked, the popover shows one tab per pull request. **Remove from task** on a tab detaches only that association; it does not close or change the pull request, its branch, or its commits. Explicitly linking it again restores the association. GitHub permissions and repository policy remain authoritative.

For GitLab merge requests, the chip's popover shows the pipeline pass rate, approval status, unresolved-discussion count, and the automation controls below. Approve, merge, reply to discussions, and change reviewers on GitLab. See [Integrations](integrations.md#gitlab) for linking and watch limits.

<details>
<summary>GitHub pull-request automation</summary>

### GitHub PR automation

The pull request chip's popover has two automation controls:

- **Auto-fix CI and address comments** waits for a check run to finish, then sends newly failed checks or review comments to the agent. It refreshes about once a minute, coalesces queued updates, and stops after 10 repair rounds for that PR. Disable and re-enable it after manual review to reset the limit.
- **Auto-merge when ready** merges only after CI, required reviews, and mergeability are all ready.

Auto-fix also sends one repair round for an ordinary merge conflict or an actionable merge-queue removal after the PR checks settle. It snapshots each feedback state, so the same conflict, check, comment, or removal does not create duplicate rounds. A resolved conflict clears its checkpoint without using a round, while an unknown mergeability state keeps the prior checkpoint. A retained queue removal starts repair only when durable evidence from an attempted or adopted queue entry matches the current pull-request head. If that provenance is unavailable, Kandev fails closed without using a round. Updating an already queued message does not use another round, and the 10-round limit still applies.

Kandev keeps a queued or running auto-fix attempt separate from its feedback checkpoint. If a turn ends without a recorded outcome, Kandev can send the same settled snapshot again, and that retry uses another round. After an `action_taken` outcome, Kandev waits for provider progress before retrying. A `non_actionable` or `blocked` outcome acknowledges unchanged feedback and does not retry it.

Open **PR events** for three notification controls:

- **Your review is requested** wakes the agent for any new request, including re-review after changes.
- **PR merged** and **PR closed without merging** independently wake the agent when review work ends.

Lifecycle messages only report the observed event and canonical PR URL; the task workflow and agent context decide what to do next. The repair prompt comes from the built-in `ci-auto-fix` saved prompt and can be overridden for the task. These controls currently operate on GitHub-linked PRs, require the GitHub integration and repository permissions, and do not bypass provider policy. Azure PR creation returns a URL but does not supply the same linked checks, review, or automation panel. See [Integrations](integrations.md).

When a task has more than one linked PR, each PR's tab in the automation popover controls that PR only. Enabling auto-fix or a review notification for one linked PR does not turn it on for the task's other linked PRs. The saved auto-fix prompt override is the one exception: it applies to every linked PR.

</details>

### GitLab MR automation

The merge request chip's popover has an **Automation** group with the same two controls as GitHub's:

- **Auto-fix CI and address comments** sends the agent a new or changed failing pipeline job or unresolved discussion note once the pipeline settles, and stops after 10 repair rounds for that MR. Disable and re-enable it to reset the limit.
- **Auto-merge when ready** merges only after the pipeline passes, unresolved discussions are cleared, and GitLab's own merge-readiness check agrees.

Below that, open **Review follow-up** for the same three notification switches GitHub uses. Every switch above belongs to one merge request: a task with several linked MRs shows an **Automation** group per MR, each labelled with its MR number, and turning a switch on for one leaves the others alone.

- **Your review is requested** wakes the agent when the workspace's connected GitLab account is newly added as a reviewer on the MR. Staying assigned across MR updates does not re-fire it; being removed and re-added (for example, for a re-review after changes) does.
- **MR merged** and **MR closed without merging** independently wake the agent when review work ends.

Lifecycle messages only report the observed event and canonical MR URL, and Kandev delivers them through the same task-session queue as GitHub's. The repair prompt comes from the built-in `mr-auto-fix` saved prompt and can be overridden for the task. A linked MR also shows a status badge on the task's board card, next to any linked pull-request badge. See [Integrations](integrations.md#gitlab).

> **Confidentiality:** redaction is heuristic, a secret Gist is accessible to anyone with its URL, and the snapshot is rendered through a third-party service. Inspect the preview and do not share material that must remain private.

<details>
<summary>Share a session externally</summary>

## Share a session

For an eligible structured-chat session, right-click its tab and select **Share**. Sharing is disabled only while the session is `CREATED` or `STARTING`; `RUNNING`, `IDLE`, `WAITING_FOR_INPUT`, `COMPLETED`, `FAILED`, and `CANCELLED` sessions can be shared. A running snapshot can become stale immediately.

Kandev creates a preview, applies heuristic redaction, and publishes the snapshot as a secret GitHub Gist after you confirm. GitHub authentication with Gist permission is required. The maximum snapshot size is 10 MiB. The returned viewing URL uses `gist.githack.com` to render the Gist through a third-party, Cloudflare-backed CDN and shows an anti-phishing interstitial on first visit. Publishing therefore exposes the snapshot not only to anyone with the unlisted URL but also to that rendering service.

Inspect the full preview before publishing. Redaction covers common API-key patterns, environment-style secrets, command arguments, and absolute workspace paths, including matching values in the task title and session agent, model, and executor metadata. It cannot recognize every credential or proprietary value. Published snapshots remain frozen; later redaction changes apply only to new previews and publications. A secret Gist is unlisted, not access-controlled: anyone with the URL can view it. Do not share material that must remain confidential.

Use the same dialog to revoke a share. Revocation deletes the Gist and records it as revoked in Kandev.

</details>

## Completion checklist

Before moving a task to done:

1. Review the pull or merge request's files for every repository, including new files.
2. Confirm the branch and target branch on the change request.
3. Run the repository's required tests, lint, build, or validation commands in the task environment.
4. Resolve or explicitly defer review comments and stale files.
5. Review generated commit, PR, summary, and walkthrough text.
6. Check linked CI and provider review requirements.
7. Keep required human approval outside the agent loop.

## Troubleshooting

- **New Agent has no profiles:** create a profile compatible with the task executor. A profile for another executor is intentionally hidden.
- **Summary or generated text fails:** configure the corresponding utility agent with an enabled ACP profile in **Settings > Utility Agents**. Repair any stale or disabled profile binding before retrying.
- **Resume fails:** start fresh when the executor no longer has resumable session state, then supply a summary or copy the relevant context.
- **Delivery outcome is uncertain:** use **Retry connection** on the session card. It reconnects to the accepted work and does not send the prompt again. A Stop request can remain unconfirmed while the original process is unreachable, so wait for Kandev to receive terminal evidence before sending the same work again.
- **A peer message never arrives:** check the target session state and ID. Running sessions queue messages; failed or cancelled sessions reject them. Expand the queue chip and check Auto-run: turn it ON for normal FIFO processing, use a row's Send Now for targeted priority, or remove stale work. For a full queue, remove or clear pending rows before retrying; an admin can also review the install-wide limit under **Settings > Preferences > Task Behavior > Runtime**.
- **No changed-files card appears:** confirm the agent wrote inside the materialized task path and that the turn finished.
- **Walkthrough does not appear:** confirm an active task-MCP session exists so the agent can call `show_walkthrough_kandev`.
- **The agent cannot open a PR:** fix push authentication in the task environment, install or authenticate `gh` or `glab` there, and verify the remote host is supported.
- **No PR chip appears after a push:** ask the agent to call `link_task_pr_kandev`, or check that the GitHub or GitLab connection can see the repository.
- **GitHub automation does nothing:** confirm the PR is linked, automation is enabled, a session is available, checks have finished, and the 10-round cap has not been reached.
- **Share is unavailable:** wait until the session leaves `CREATED`/`STARTING` and configure GitHub Gist access. CLI-passthrough conversations do not have the structured snapshot used by this feature.

Related: [Use Kandev](use-kandev.md), [Tasks and workflows](tasks-and-workflows.md), [Coordination](coordination.md), and [Developer tools](developer-tools.md).

## Resume cannot stop the previous runtime

If Resume says the previous runtime could not be stopped, check the task executor's connectivity, then retry **Resume** in the same session. Kandev keeps the runtime registration until it can confirm cleanup, so this error does not mean another session started or that the previous runtime is definitely stopped.

The recovery card shows the cause and keeps technical details collapsed. The explanation remains after reloading. **Start fresh** is not a connectivity repair and can encounter the same unavailable executor.
