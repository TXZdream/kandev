# Runtime measurement and remaining gaps

## Local diagnostics

Run `python3 scripts/runtime-efficiency.py self-test` to validate result accounting.
Use `capture --label NAME` on each revision with the same runner, Node binary, SQLite version and dependencies.
The runner writes under the Git metadata directory and refuses to overwrite a label.
Use `compare BASE REPEAT --control` to check source identity and display variation.
Use `compare BASE CANDIDATE --strict` to fail on any sample group below 100x.
Each group has five process runs of 200 timed calls. The summary reports median run P95 in nanoseconds, ratio of medians and minimum paired ratio.
The pairs are matched by run ordinal. This is a screening test. Release certification still needs interleaved controlled trials, confidence intervals and the full journey matrix.

## Local evidence from 2026-12-17

The base was c7d10901b1. The second application snapshot was derived from 5b1f619bba with only the efficiency changes. Warm reads use unchanged immutable objects. The fresh input includes copying a session dictionary and selecting a single task. The SQLite measurement runs the latest-author query against an in-memory database. Builds shared the host during these runs.

| 10,000 records | Base P95 (µs) | First increment (µs) | Second increment (µs) |
| --- | ---: | ---: | ---: |
| New session snapshot | 475.576 | 18233.809 | 643.148 |
| Cached task lookup | 311.529 | 0.330 | 0.300 |
| Cached agent count | 438.078 | 0.720 | 0.480 |
| Cached command count | 66.200 | 0.510 | 0.390 |
| Alternating authors | 294.089 | 15.680 | 16.150 |
| Skewed authors | 7023.701 | 17.510 | 15.800 |

The first increment column refers to the pre-correction selector implementation. SQL uses the same compound index in both increments. See the earlier [write cost](increment-2026-12-17.md). Small input ratios, balanced SQL and the fresh snapshot miss the objective. Four of eighteen probe groups reached the target in every run. The control itself varied substantially. A warmed lookup does not measure the frame users see.

The 40-page history test observed 1,639 message ID reads before the change. It limits reads to fewer than 400 after the change and verifies the cursor and resulting length. A burst of three invalidations now needs two requests including the initial one, down from four. A canonical run key needed ten allocations per resolution and now needs zero in the focused Go test. These are regression guards in the owning test suites.

## Source accounting

Initial discovery used Knip 6.31.0, the repository Go deadcode target, Go lint and jscpd 4.0.5 with a 150-token minimum. Host-only Go reachability returned 1,150 candidates. Knip returned 540 file and 766 export candidates including tooling and fixtures. The exploratory clone scan covered 11,289 files and found 105 pairs with 34,963 reported duplicate tokens. It includes embedded scripts and can count overlapping ranges. Neither candidates nor raw clone totals are verified source budgets.

Reconcile supported platforms, consumers and overlapping ranges before assigning source totals. For example, Git worktree directory access has test callers and platform-specific implementations. The Quick Chat tab visibility requirement is active. Keep that component and its reveal tests while the feature owner resolves the mismatch. Session dropdown lifecycle tests, Threads navigation and auto-scroll tests remain in scope. A static import scan alone cannot supersede those contracts.

The audit command reads two independently reviewed JSON inventories. Set `BASE_INVENTORY` and `CANDIDATE_INVENTORY` to their paths. Each object needs nonempty `revision` and identical `policy` identifiers, plus `web` and `backend` sections. Each section contains `complete` (boolean), `unresolved` (integer), `dead` and `duplicate` arrays of [repository path, first token, exclusive end token], and `complexity` as qualified function identities. For duplicates include only excess occurrences. Incomplete reports fail. The comparator unions overlapping ranges and applies the integer threshold separately to each side and metric. The CI self-test checks the accounting logic. Reviews, scanner coverage and evidence production remain separate prerequisites.

No reviewed pair or full end-to-end latency matrix exists yet. None of the six work orders has final acceptance.
