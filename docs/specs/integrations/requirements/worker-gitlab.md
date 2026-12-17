---
status: draft
system: integrations
created: 2026-12-17
owners:
  - kandev
---

# GitLab through a registered worker

## Overview

A developer operates a cloud Kandev workspace against a private GitLab using
a paired machine. Integrations owns the connection, access policy and GitLab
results. This extends [GitLab integration](gitlab-integration.md) with a
credential location and routing choice. Executors retain runtime ownership.

## Terminology

A connector is a local GitLab origin, credential reference and project policy
on one registered worker. A binding selects that connector for one workspace.
An allocation grants one running task access to its attached projects.

## Requirements

### REQ-INTEGRATIONS-WORKER-GITLAB-001: Workspace connection

**Intent:** Pair a private GitLab without exposing a new inbound service.

#### Acceptance criteria

- **AC-INTEGRATIONS-WORKER-GITLAB-001.1:** An authorized workspace administrator can test and save a paired worker from GitLab settings on desktop and phone. The worker supplies the verified origin, account and permissions before any task exists. No cloud token input is required.
- **AC-INTEGRATIONS-WORKER-GITLAB-001.2:** The local operator controls the origin, project list and separate push and MR creation permissions. Both writes default off. A missing project list grants nothing. Requests from another workspace, installation or device and stale bindings fail.
- **AC-INTEGRATIONS-WORKER-GITLAB-001.3:** GitLab credentials stay outside browser, host, relay, task processes, command lines, URLs and logs. Settings disclose which metadata and task content can reach the cloud. Existing direct connections continue to work.
- **AC-INTEGRATIONS-WORKER-GITLAB-001.4:** Offline, revoked, incompatible and authentication failures have distinct actionable states. A failed test leaves the saved binding intact. Disconnect or replacement invalidates old access and ignores late results.

### REQ-INTEGRATIONS-WORKER-GITLAB-002: Private repository tasks

**Intent:** Select an internal project and run work beside GitLab.

#### Acceptance criteria

- **AC-INTEGRATIONS-WORKER-GITLAB-002.1:** Repository settings and task creation can search allowed projects, verify a pasted locator and list branches through the worker, including while busy. Preserve nested groups, default branch, explicit selection and native GitLab identity. No host checkout or direct host GitLab access occurs.
- **AC-INTEGRATIONS-WORKER-GITLAB-002.2:** Only the matching registered worker may prepare or resume the task. Clone and fetch use the selected project and branch locally. Missing refs, incompatible placement and unavailable authorization fail before agent start without fallback. Reconnect preserves existing edits.
- **AC-INTEGRATIONS-WORKER-GITLAB-002.3:** An authorized push stays local and uses the bound project. Denied pushes and attempts to use a different project fail. Once detached or revoked, a task cannot initiate further authenticated Git transfers.

### REQ-INTEGRATIONS-WORKER-GITLAB-003: GitLab collaboration

**Intent:** Use issue and merge request workflows without direct connectivity from the backend.

#### Acceptance criteria

- **AC-INTEGRATIONS-WORKER-GITLAB-003.1:** Users can browse and link issues and merge requests, launch tasks from those rows, and view MR and pipeline status for approved projects. A disconnect preserves existing results as stale and never advances watch cursors. Reconnect resumes without duplicate imports.
- **AC-INTEGRATIONS-WORKER-GITLAB-003.2:** Explicit MR creation requires local permission and a verified source branch. A successful or already existing MR links to the task. A lost response triggers reconciliation before any retry. No automatic duplicate write occurs.
- **AC-INTEGRATIONS-WORKER-GITLAB-003.3:** Desktop and phone explain unavailable actions, including unsupported mutations. An offline or unsupported request never retries through cloud credentials, a public provider, another device or a raw network proxy.

## Out of scope

Local directory discovery, reuse of personal worktrees, cross-device migration,
GitLab administration, direct SSH key forwarding, new webhook ingress,
automatic merge, pipeline execution, issue mutations and general API forwarding.
No promise that text, diffs or terminal output remain local.
