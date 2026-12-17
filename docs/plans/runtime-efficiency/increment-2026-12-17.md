# Incremental rollout on 2026-12-17

The deployed build is v0.107.0-224-gc7d10901b1-eff.b336d041. It uses base revision c7d10901b1f7b35edf2d5848399b403092444e27 plus an uncommitted application patch with SHA-256 b336d04135d5336392ca4156ceb23f56ce1930e42563f96bb16279a1f0e7e4c6. The runtime archive SHA-256 is c221bb57e99e25a6254b86e272b08a62db551a3587b29d119fe3ba0816d4f7e1.

## Diagnostic results

The local runner measured repeated selector lookups on immutable inputs and the latest-author SQL statement in an isolated SQLite database. Each cell used 1,000 timed observations in one process. Builds ran concurrently. These observations exclude cache construction, active mutation, network, queueing, status projection and rendering. They cannot establish journey performance.

| 10,000 records, P95 in microseconds | Baseline | Unchanged repeat | Candidate |
| --- | ---: | ---: | ---: |
| Sidebar agent count | 242.329 | 203.700 | 0.720 |
| Latest task session | 139.560 | 120.490 | 0.400 |
| Tool count | 33.250 | 23.470 | 0.510 |
| Latest-author SQL, skewed | 3518.308 | 3754.888 | 18.250 |
| Latest-author SQL, alternating | 15.980 | 26.800 | 23.270 |

The alternating case overlaps control variation. Small inputs missed the target. An isolated alternating 10,000-row SQLite insertion batch took a median 54.06 ms before and 87.62 ms after the added index over eight runs per side. Allocated pages grew from 589,824 to 839,680 bytes. Production had zero task comments during deployment. Recheck with mixed traffic before extending this tradeoff. No source reduction percentage has been verified.

## Checks and recovery

- Two focused Vitest runs passed 61 and 69 cases. Web lint passed 9,525 files. Classic TypeScript passed with no emit. Native tsrs failed to load against the installed glibc.
- Office repository and agentchat tests, the isolated PostgreSQL first-send and replay test, SQL guard and changed Go lint passed. Full race and store conformance remain open.
- After rebuilding stale artifacts and using Git 2.56.1, Chromium and mobile Chrome each passed the canonical stream test. No authenticated production mutation was performed.
- The first cutover restored the old runtime when the root page was still unavailable. The next attempt observed HTTP 503 during startup, then three consecutive healthy version, root 200 and protected 401 checks. The host loaded the JS bundle. The database passed quick_check and retained all nine task and nine session IDs.
- The VM retains the old runtime, service unit, verified SQLite snapshot and candidate archive under the restricted backup directory for this increment. Runtime rollback preserves new writes. The extra index remains compatible with the prior binary. Any database restoration requires separate reconciliation of subsequent writes.
