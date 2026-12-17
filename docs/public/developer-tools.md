---
title: "Developer Tools"
description: "Use the Assistant, utility agents, saved prompts, voice input, notifications, and the CLI-mode terminal."
---

# Developer Tools

Kandev includes short-lived chat, reusable AI helpers, dictation, notifications, and the terminal for CLI-mode agents. Some tools run in a task environment; others run on the Kandev backend host or in the browser. That boundary determines which files, executables, credentials, and network services they can reach.

## Quick path

1. Use **Assistant** for disposable questions.
2. Use a task session for work that needs files, review, or workflow state.
3. Add utility agents or saved prompts only when their host boundary is acceptable.

## Configure Apprise notifications

To detect Apprise after you install it, open **Settings > Preferences > Notifications** and select
**Rescan Apprise** under **External Providers**. Kandev checks for the `apprise` executable in the
environment of the running Kandev backend. When it is found, **Add Apprise Provider** becomes
available. Rescanning does not save notification drafts or send a notification.

If Kandev does not detect Apprise, check the `PATH` used by the backend process. If you install
Apprise in a directory already in that `PATH`, rescan. If you install it elsewhere or change `PATH`
after Kandev starts, restart Kandev so the running backend receives the new environment, then rescan.

Each provider save applies its name, enabled state, settings, and selected events together.
If validation fails or saving is rolled back, the provider's previously saved configuration remains intact.
An aborted creation leaves no partially configured provider. If the connection fails while saving,
reload the settings to confirm the saved state before retrying, especially when adding a provider.
Saves for separate providers are independent.

## Configure webhook notifications

Open **Settings > Preferences > Notifications** and select **Add Webhook Provider**.
Enter an HTTP or HTTPS endpoint. Add request headers or a secret when the endpoint
needs them. Select the events that the provider must receive, then save the
settings.

Kandev sends a `POST` request with a versioned JSON body. For example:

```json
{
  "version": "1.0",
  "event": "session.turn_finished",
  "title": "Agent turn finished",
  "message": "The agent finished a turn.",
  "type": "info",
  "fields": {
    "task_id": "task-123",
    "task_session_id": "session-456",
    "occurrence_id": "turn-789"
  }
}
```

The `fields` object contains the IDs that are available for the event. Kandev
omits an ID when it is empty. A configured `Authorization` header takes
precedence over the secret. If there is no such header, Kandev sends a non-empty
secret as `Authorization: Bearer <secret>`.

Save the settings before you select **Test**. The test sends the saved
configuration.

By default, Kandev rejects destinations that resolve to loopback, private,
link-local, multicast, or other reserved addresses. Kandev also refuses
cross-origin redirects, so credential headers do not reach another origin.
Private or local destinations need an operator opt-in. Set
`notifications.webhookAllowPrivateNetworks: true` in `config.yaml`, or set
`KANDEV_WEBHOOK_ALLOW_PRIVATE_NETWORKS=true` in the backend environment. This
setting applies to the whole backend process. Kandev reads it at startup, so
restart the backend after you change it.

## Use CLI passthrough on a phone

Open a task running in CLI passthrough mode. Its connected terminal shows a
row of navigation keys: **Esc**, arrows, **Enter**, and
**Tab**, followed by **Ctrl**, **Shift**, **^C**, **^D**, and other terminal
keys. A horizontal swipe icon shows that the row scrolls. Swipe the row to reach
more keys.

Tap **Ctrl** once to modify the next input, twice to keep it enabled, and again
to turn it off. **Shift** followed by **Tab** sends reverse Tab. Keys go directly
to the visible agent terminal and do not create a chat message.

The row reserves space below terminal output and stays above the software
keyboard. Opening **Chat** or **Comments** hides the row and clears modifiers.
It returns when those panels close and the terminal is connected. Switching
away from the terminal also clears modifiers. Desktop input remains unchanged.

## Assistant

The Assistant is an agent conversation outside the board. Use it for repository orientation, experiments, and disposable questions that do not need workflow state, review gates, dependencies, or a delivery record.

### Comment on an agent reply

In Task Chat or Assistant, select text from a settled agent prose reply, then select the comment button that appears beside the selection. On a phone or tablet, the comment button joins the row of icons above the composer instead, so your device's own selection menu cannot cover it. The same applies in Office threads. The editor works like plan comments: enter feedback and choose **Add** to keep it as pending context, or **Run** to send it immediately. Pending selections use the same inline highlight and comment badge as plans; select either one to update or delete the feedback. Pending message comments are kept for the current browser tab, appear as composer context chips, and are included in the next prompt as Markdown. If the agent is busy, **Run** queues the feedback for its next turn.

To include a file with feedback on an agent reply, open the paperclip and choose **Add files**. Wait for each file to finish uploading before you add or run the comment. The agent receives a readable file path with that comment. If an upload fails, retry it or remove the file to continue.

Inline comments are available only on ordinary settled prose. Streaming replies, tool/thinking/status output, plans, rich-block content, raw views, and user messages do not accept inline comments.

### Reference tasks and work items

In Task Chat or an ordinary structured Assistant conversation, type `#` at the start of a line or after whitespace, then enter part of a title or key. Kandev searches the active workspace's tasks and connected Jira, Linear, GitHub, GitLab, and Sentry sources, plus plugin reference sources. Results stay grouped by provider and type; a disconnected or slow provider does not hide results from another source.

Use the arrow keys and **Tab** or **Enter**, or select a row with pointer or touch. Selection inserts a chip without sending. The chip survives draft reloads and becomes a clickable reference after explicit send; messages queued while an agent is busy keep the same reference metadata. CLI-passthrough chat leaves `#` as literal text and does not search.

Use `@` for files, saved prompts, and the current plan. New task lookup is under `#`; existing saved or sent `@task` references remain readable and sendable.

Select **Assistant** beside **New Task** in the expanded sidebar, or select its standalone row in the collapsed sidebar. The Assistant opens in a panel on the right side of the window, so the page beside it stays usable, and the panel stays open while you move between pages. Drag the panel's left edge to resize it; Kandev remembers the width. On a phone, the panel opens as an expandable bottom sheet.

On a phone, open the hamburger app menu from a listing, task, or shared page,
then select **Assistant**. The menu closes before the panel opens. The topbar
menu button shows a green dot when a completed reply is waiting to be read.
Open Conversations to see which agents are running.

### Start a chat

1. Enter a non-empty opening prompt. Add files when they help explain the request. Wait for each
   file to finish uploading before selecting **Send**. Retry or remove a failed upload first.
2. Choose an enabled agent profile. The Assistant uses the workspace default when available.
3. For an ordinary Assistant conversation, select **+** beside Attach to choose a workspace repository.
   Each selected repository appears as a removable chip inside the prompt box.
4. Choose a branch for each repository. Do not add the same repository twice.
5. To inspect or change Kandev settings, workflows, agent profiles, or MCP configuration,
   select the settings icon beside Attach. Hover or focus the icon to read its description.
   On phones, the icon opens a sheet with that description and the **Configuration chat** switch.
   This option is hidden when the workspace already has a configuration conversation.
6. Select **Send**. The Assistant creates the conversation and delivers the opening prompt.

The Assistant keeps the prompt, files, profile, and repositories in the setup after a creation error. Correct the problem and select **Send** again. After a conversation exists, a delivery error keeps the opening prompt in that chat for an explicit retry.

Without a repository, Assistant uses the workspace's default executor. When that executor comes from a plugin, Assistant uses the only executor profile you can access for it. If no profile or more than one profile applies, setup stops before creating the chat. Add a profile in **Settings → Executors** when none is available, or use **New Task** to choose a profile when several are available. Selecting a repository switches Assistant to the built-in Worktree executor on the Kandev host, even when the workspace default is a plugin.

If Kandev recognizes a terminal rate-limit error that it can retry safely, Assistant retries the accepted message up to five times. A status card shows progress and lets you cancel.

Configuration Chat does not use repository selections. Its existing workspace permissions and Settings entry point remain in effect.

Each selected repository gets an isolated worktree from the chosen branch. Uncommitted changes in your original checkout are not copied. Without a repository, Kandev creates an ephemeral working directory under `<KANDEV_HOME_DIR>/quick-chat/` (by default `~/.kandev/quick-chat/`).

Assistant supports multiple tabs, tab renaming, and **+** to open another ordinary-chat setup. When you switch conversations or terminals, the selected tab is brought into view; you can scroll the tab row to browse others. Structured profiles show ACP chat; CLI-passthrough profiles show their PTY interface. The desktop window is resizable, while mobile uses a full-screen view.

Your chats and their names are shared by every browser and device signed in to the same Kandev instance. Starting, renaming, or closing a chat on one device updates the others, and a device that was offline catches up when it reconnects.

When **Settings > Preferences > Task Behavior > Tasks > Agent-generated task titles** is enabled, an ordinary
The Assistant starts with its normal provisional label and its owner agent can replace that label with a
short title based on your first request. Structured and CLI-passthrough chats receive the title
instruction through their existing first-turn path. The new title appears on every connected device
and survives reload. Configuration Chat is excluded. If you disable the setting,
or rename the chat first, the provisional or user-selected title remains authoritative.

Closing a real chat tab permanently deletes its conversation and hidden backing task data. By default, it also removes the associated worktree. If the worktree has local changes, select **Permanently discard tracked and untracked changes** to remove it, or select **Keep workspace files** to retain the files. There is no undo for the conversation or task.

Assistant conversations remain available until you explicitly delete them or their workspace. Stopping an agent preserves its tab and conversation.

If **Send** stays disabled, complete these steps:

- Enter a prompt.
- Select an enabled profile.
- Complete every repository and branch row.
- Wait for each attached file to finish uploading. Retry or remove a failed upload.

If a repository is missing, make sure that it belongs to the current workspace. Then refresh the repository configuration. Use a normal task when the result must remain visible on a board or become a reviewed PR.

### Agent continuation goals

Some ACP agents keep an explicit goal after a reply. When the selected task or Assistant session
reports an active goal, Kandev shows a **Goal Active** chip above the composer. Select the chip, or
focus it with the keyboard, to read the goal and its status. The details explain that the agent may
continue automatically between replies. They do not provide a wakeup time or change the agent's
goal.

The chip remains visible while the provider reports the goal as active, including while the session
is idle. Completion, clearing, pausing, blocking, or a usage limit removes it. On a phone, select
the chip to open the details in a drawer. The drawer keeps long goal text inside its own scroll
area.

<details>
<summary>Utility agents and configuration chat</summary>

## Utility agents

Open **Settings > Utility Agents** (`/settings/utility-agents`). Utility agents are one-shot ACP calls used to generate small pieces of text; they do not create a durable task conversation.

The built-in actions are:

- `commit-message`
- `commit-description`
- `branch-name`
- `pr-title`
- `pr-description`
- `enhance-prompt`
- `summarize-session`

Set a global **Default utility agent profile** by choosing an enabled, global, ACP inference profile. Each built-in action can inherit that profile or select another profile, and its prompt template is editable. The profile owns the agent, model, mode, launch flags, environment, and permission policy.

You can also create a custom utility. Name, prompt, and profile are required; description is optional. Prompt fields offer autocomplete for supported `{{...}}` template variables. A stale, disabled, deleted, workspace-scoped, passthrough-only, or unconfigured profile fails closed. Repair the binding in Settings before running the utility again.

Disabling a custom utility blocks new calls until it is re-enabled; calls already admitted continue.

Utility calls run as ephemeral processes on the Kandev backend host. Kandev resolves one profile snapshot at call start, records its profile ID with the call, and applies its permissions without asking for interactive approval. If the profile does not auto-approve a permission request, the call is rejected promptly. Profile edits affect the next call; an in-flight call keeps its snapshot.

### Prompt suggestions

Turn on **Suggest next prompt** in **Settings > Task behavior > Conversation** to see the reply you are most likely to send next as dimmed text in the empty chat composer of a task or Assistant. Press **Tab** (or tap **Use reply** on a phone) to fill it in for editing, press your submit shortcut to send it as is, or press **Escape** to dismiss it. Typing hides the suggestion; clearing the composer shows it again until the next turn.

Suggestions come only from agents whose adapter establishes native support. Today the only implemented source is Claude Code. Claude Code's suggestion arrives about two seconds after the turn ends and reuses the conversation's prompt cache.

Kandev recognizes the official Claude ACP bridge it pins (`@agentclientprotocol/claude-agent-acp` versions 0.81.2 and 0.100.0) when it reports the expected package identity and metadata shape. This includes a custom Kandev agent definition that launches that bridge. A bridge with any other name or version qualifies only when it explicitly declares the vendor extension `agentCapabilities._meta.claudeCode.promptSuggestions: true` and implements the matching suggestion options and raw-message forwarding. That declaration is a Kandev opt-in contract, not a standard ACP capability, and upstream bridges do not advertise it yet.

The model does not matter: OpenCode or Codex running an Anthropic model have no suggestions. Turning the setting on or off affects a supported session from its next start or resume. Claude stays silent when the next step is not obvious, early in a conversation, after an error, or in plan mode.

Kandev never generates a suggestion of its own. For agents without native support, and for turns where Claude Code stays silent, the composer works as usual.

### Configuration Chat

The same settings page configures the **Configuration Chat Agent** for each workspace. Choose a profile, choose **No default**, or rely on the workspace default profile. Kandev remembers the first explicit selection as that workspace's configuration-chat default.

Open Configuration Chat with the **Configuration chat** button in the Settings page header, turn on **Configuration chat** while creating an Assistant conversation, or run **Configuration Chat** from the `Cmd/Ctrl+K` command menu. A workspace currently has one configuration conversation, and every entry opens that same conversation in the Assistant panel.

Configuration Chat uses a repository-less ephemeral task. Its configuration-mode MCP can inspect and change workflows, agent profiles, and MCP configuration, and can read, create, and update saved prompts by exact name. Every custom prompt is editable through these authorized tools; built-in prompts reject agent writes. The assistant should change a prompt only when the operator explicitly requests or agrees to the change, then read back the saved result. The selected profile's model, credentials, permissions, and external MCP settings apply. Review requested configuration mutations before approving them.

Closing the panel preserves the conversation. To delete it, close its tab and confirm deletion. The conversation remains available until you delete it or its workspace.

If the session is broken, choose **Restart session** in the bar above the conversation and confirm. Kandev stops the current agent, deletes the conversation and unsent prompts, and starts a blank session with the same agent profile and executor. Configuration changes already made are kept. On phones, confirmation opens in a bottom drawer. If the connection drops during restart, use **Refresh status** in the conversation to recover the result before starting again. If a worktree has uncommitted changes, commit them before restarting.

</details>

## Saved prompts

<details>
<summary>Saved prompt details</summary>

Open **Settings > Prompts** (`/settings/prompts`) to add, edit, or delete reusable prompts. A saved prompt needs a unique name and non-empty content. Use search to find prompts by name or saved content.

Shared prompt reads and reference use are available to org members. Creating,
editing, or deleting prompts requires `org.config.manage` permission.

The configuration assistant should update a custom prompt only when you
explicitly request or agree to the change. The backend does not verify that
request or agreement. Authorized tools can update any custom prompt. There is no
per-prompt agent-edit control, including for previously protected prompts.
Built-in prompts always reject agent writes, while remaining editable by an
operator. Changes affect every future reference to that prompt. See the
[MCP write contract](automation-and-mcp.md#create-or-update-a-saved-prompt).

Type `@` in the task chat composer and select a prompt. The visible message keeps the `@name`; Kandev expands the prompt content into hidden system context for the agent. References are recognized only at the start of the text or after whitespace and must match the stored name. Prompt content can reference other saved prompts. Expansion stops at a depth of eight, skips cycles, and includes each prompt only once.

In the new task form, the same completion inserts an editable `@name` chip.
Select the chip to preview the saved prompt, or use its remove action to delete
that occurrence. Task creation submits the visible alias text, so later prompt
updates apply when the task launches. Unknown names and aliases in code spans or
link destinations remain ordinary text.

Kandev always seeds an editable built-in prompt named `create-canvas`. When
canvases are enabled, the workspace canvas setup form references it as
`@create-canvas`, so the task description stays short while the agent receives
the canvas authoring workflow at launch. Editing the prompt changes later
canvas tasks; a user prompt with the same name keeps its own content.

Initial task and Assistant launches also expand known references when no workflow step is configured. The stored message and the prompt sent to the agent keep the same saved-prompt context.

Workflow-step launches, profile switches, context resets, and replacement
launches keep one matching saved-prompt expansion in the stored message and
agent prompt. A queued workflow prompt resolves references when it drains, and
its recovery launch uses that same definition.

Skill content can reference saved prompts too, so shared rules live in one
saved prompt instead of being copied into every skill. When Kandev delivers a
skill to an agent as `SKILL.md`, the file keeps your text, including each
`@name`, and appends the current content of each referenced prompt in a block
at the end. This applies to Office and Kanban launches on every executor.
Editing the saved prompt changes what the next launch delivers. The stored
skill, the skill editor, and config export keep only the `@name` text.

The Settings prompt editor also offers the same `@name` completion when you edit a saved prompt, a workflow prompt, a workflow step, an automation instruction, a quick action, or a provider watch. The prompt being edited is excluded from its own completion list, so selecting a reference cannot create a direct self-reference by accident. The same `@name` reference works in a workflow step's Prompt field and in a GitHub Review Watch's prompt; see [Saved prompt references in step prompts](workflow-tips.md#saved-prompt-references-in-step-prompts).

Kandev seeds these built-ins:

- `create-canvas`
- `code-review`
- `open-pr`
- `merge-base`
- `ci-auto-fix`
- `changes-walkthrough`

Built-ins are marked in the UI but remain editable. Editing `ci-auto-fix` or `changes-walkthrough` changes the corresponding PR repair or walkthrough action. Seed insertion does not overwrite edits. If you delete a built-in, it stays absent for the current backend run and is seeded again on the next service start. There is no reset-to-default button.

Kandev upgrades exact, untouched legacy revisions of the built-in `ci-auto-fix` prompt when the backend starts. It preserves edited and unrecognized prompt content. Kandev also adds the PR auto-fix outcome instructions outside the saved prompt, so editing the prompt cannot remove the required outcome report.

A saved prompt is an instruction, not an authorization or policy boundary. Executor permissions, human gates, tests, and provider protections still control what can happen.

</details>

Utility-agent prompt templates use a separate template engine. Type `{{` to select the utility variables shown by the editor, but do not use `@name` saved-prompt references there. Utility calls are sessionless and do not resolve saved prompts at runtime. Put reusable nested instructions in a saved prompt used by a task, workflow, automation, or integration prompt instead.

## Voice Mode

<details>
<summary>Voice details</summary>

Voice Mode is no longer built into Kandev. It ships as the
[Voice Mode plugin](https://github.com/kdlbs/kandev-plugin-voice), installed like any other plugin
from **Settings > Plugins**. Nothing in a Kandev install downloads a speech model, records audio, or
holds a transcription key until you install it.

Once installed, a microphone button appears beside the existing controls in task chat, Assistant,
task creation and new-session creation, on desktop and on a phone. Dictating inserts the transcript
at your cursor; Kandev's own composer still owns the draft and the send.

The plugin offers three engines, chosen per user under **Settings > Plugins > Voice Mode**:

| Engine                   | Where recognition happens              | Requirements and data flow                                                                                                                      |
| ------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Browser speech**       | The browser's own recognizer           | No audio reaches your Kandev server. Chromium only, and the browser vendor's own handling applies.                                              |
| **In-browser Whisper**   | On the device                          | Downloads and caches an ONNX model from Hugging Face (about 40 MB, 75 MB or 240 MB), then runs locally in a worker. No audio leaves the device. |
| **Server transcription** | Your Kandev server, relaying to OpenAI | Requires an operator to save an OpenAI key in the plugin's settings. The key stays on the server; the request requires a signed-in Kandev user. |

`Automatic` picks the first engine the browser can run, in that order. Engine choice is capability
selection, not runtime failover: once recognition starts, an error does not retry through the next
engine.

Microphone capture requires browser permission and normally HTTPS or localhost. If recording fails,
check site permission, input device, secure context, model download and cache, and network access.
Switching task or session cancels an in-flight recording and discards its transcript.

Kandev no longer reads `KANDEV_VOICE_OPENAI_API_KEY` and no longer serves `/api/v1/transcribe`. An
operator upgrading from an older release re-enters the key in the plugin's settings, and each user
re-picks their engine and language: preferences are not carried over.

</details>

## Terminals

The web app has no general-purpose shell. Two terminals remain, each owned by an agent:

- **CLI-mode session:** a task whose session runs in CLI passthrough mode shows the agent's own terminal in place of the conversation. See [Use CLI passthrough on a phone](#use-cli-passthrough-on-a-phone) for the touch key row.
- **Agent sign-in:** **Sign in** on an installed agent in **Settings > Agents** runs that CLI's login on the Kandev host. See [Agents and profiles](agents-and-profiles.md).

When a CLI or MCP server needs a sign-in during a task, Kandev tells you to sign in from the agent's CLI and retry; it does not open a shell for you. To run your own commands, use a terminal on the machine or executor that hosts the task.

![Settings > Preferences > Terminal showing preferred shell, terminal font, and font size settings.](../screenshots/settings-terminal.png)

Open **Settings > Preferences > Terminal** (`/settings/preferences/terminal`) to configure:

- preferred shell, which defaults to the system shell; the built-in choices are zsh, bash, and sh on macOS/Linux, and PowerShell (`pwsh`), Windows PowerShell, and cmd on Windows, plus a custom executable. Kandev passes it to agents started on local executors;
- terminal font, with a default Menlo/Monaco-style stack;
- font size, default 13 px and allowed range 8–24 px.

Font settings apply to the CLI-mode and sign-in terminals and render only when the font is available to the browser. The old `/settings/preferences/terminal-editors` address opens the same page.

## Choose the right surface

| Need                                             | Use                        |
| ------------------------------------------------ | -------------------------- |
| Disposable question or experiment                | Assistant                  |
| Board history, branch, review, dependency, or PR | A normal task and workflow |
| Small generated title, summary, or description   | Utility agent              |
| Reusable task-chat instructions                  | Saved prompt               |
| Dictate into chat                                | Voice Mode                 |
| Drive a CLI agent through its own interface      | CLI-mode session           |

Related: [Use Kandev](use-kandev.md), [Sessions and review](sessions-and-review.md), [Agents and profiles](agents-and-profiles.md), and [Integrations](integrations.md).
