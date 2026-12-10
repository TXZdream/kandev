# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The desktop app is a Tauri shell around the same web UI. Phones get full capability parity with desktop, using native mobile interaction patterns rather than a compressed desktop layout.

## Users

**Primary:** people who direct AI agents to build and change software but rarely read code themselves. They state goals, answer the agent's questions, and judge results by whether the feature works. Their recurring questions are "is my feature done?" and "what needs me to decide or confirm?". They should never have to remember operating context or hunt through settings to get work moving.

**Secondary:** developers who want to inspect diffs, terminals, branches, and worktrees. Those capabilities stay available, in a secondary position; they never set the default experience.

## Product Purpose

Kandev turns plain-language goals into finished software work carried out by AI agents across tasks, sessions, repositories, and integrations. The conversation is the primary interface. Screens exist to show state and results, not to be the main way of operating the product.

Success means a primary user can:

- open Kandev and see at once what needs them, what finished, and what is running;
- start new work by typing one sentence;
- ask the assistant for anything they could do themselves in the UI, from any entry point;
- trust that the assistant's changes can be undone, and that nothing irreversible happens without their confirmation.

## Positioning

An AI-native command center: one assistant with the same authority as the user, everywhere in the product. Reversible changes apply immediately and can be undone; irreversible ones wait for the user's confirmation. Work is reported as outcomes and decisions, not as code or IDE state.

## Operating Context

- Each task is a single conversation thread with its agent.
- Agents run locally or remotely, against GitHub/GitLab repositories, with Jira and Linear integrations reporting state.
- Pull requests, reviews, and clarification questions come back to the user as decisions to make.
- System-wide configuration lives in one System Setup entry. Everything else is changed in place or through the conversation.

## Capabilities and Constraints

- The assistant's tools match what the user can do in the UI and the HTTP API, with the same authorization.
- Changes are recorded in a workspace change journal with per-change undo. Irreversible actions (currently deletes) are held until the user confirms them.
- Developer surfaces (diffs, terminals, editors, worktree controls) remain in the product as secondary capabilities.
- All user-facing copy is localized through i18next in every supported locale (en, zh-cn, zh-hk, zh-tw, ja, ko, pt-pt).

## Brand Commitments

Composed, trustworthy, plain-spoken.

Kandev reports like a dependable assistant: conclusion first, in plain language without jargon, and calm when something goes wrong. It avoids performative futurism and "AI magic" framing.

## Anti-references

- Generic SaaS dashboards with decorative metrics and inflated spacing.
- Decorative AI gradients, glowing blobs, and "magic" visual language.
- IDE-style chrome that puts code and tooling ahead of outcomes.
- Settings sprawl that forces users to leave their context to get something done.
- Novelty terminal cosplay, fake hacker styling, and retro effects used as decoration.

## Product Principles

### Conversation first, screens show state

Starting, steering, and configuring work happens by talking to the assistant. Screens summarize state and results and offer direct actions where they are faster, but they are never the only way to do something.

### What needs me comes first

Every entry point leads with the decisions waiting on the user, then what finished, then what is running. Detail is one step away, not up front.

### Act directly, undo freely, confirm only the irreversible

Reversible changes apply immediately with a visible receipt and an undo. Only actions Kandev cannot restore ask for confirmation, and the confirmation states exactly what will happen.

### Keep the user in context

The user never has to remember where a setting lives or carry context between pages. Changes happen where the user already is.

### Outcomes over code

Report whether the work is done and what to decide, in plain language. Code, diffs, and execution details stay available for those who want them, without crowding the default view.

## Accessibility & Inclusion

Target WCAG AA. Interaction must remain reachable by keyboard, with visible focus states and screen-reader labels for icon-only controls. Status must not depend on color alone; pair color with labels, icons, or text. Support reduced motion by avoiding nonessential animation and keeping state transitions short.
