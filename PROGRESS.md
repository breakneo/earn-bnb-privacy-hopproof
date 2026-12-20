# PROGRESS — HopProof (`earn-bnb-privacy-hopproof`)

- **Track**: BNB Privacy Hackathon — Nym Network Privacy (`$10,000`)
- **License**: MIT (`LICENSE`)
- **Submission Deadline**: 2027-01-15 23:59 UTC

## Milestones
- [x] Pre-dev architecture design, Nym track rubric mapping & competitor survey (2026-12-20)
- [x] Monorepo initialized (`@hopproof/core`, `@hopproof/cli`, `@hopproof/web`) (2026-12-20)
- [x] **Phase 1**: PRD, routing policy spec, shared `@hopproof/core` fail-closed guard + unit tests, `@hopproof/cli`, static `apps/web` audit console MVP, and initial Playwright verification (2026-12-20)
- [x] **Phase 2**: Resolved `@nymproject/mix-fetch@3.1.2` entry gateway handshake (`wss://:9001` vs `ws://:9000` + timeout tuning), built `gatewayPicker` + CLI `gateways` & pinning flags, captured verified live `LIVE_MIXNET` exit IP separation (`56.10.150.108` → `194.29.186.186`, runner node egress IP) & 7/7 BNB ecosystem Mixnet vs Clearnet P50/P95 benchmarks (`100%` success, `0` leaks), added static `_headers` & deployment/submission docs (2026-12-20)
- [x] **UX Hardening (R1 → R2)**: Resolved all 4 P1 blockers, 6 P2 polish items, mobile touch targets (`>=44px`), and CLI missing-file error handling while preserving the verified SHA-256 sample report (`dc15834ad274...`) (2026-12-20)
- [ ] **Release Prep**: Static deployment (Cloudflare Pages / GitHub Pages), 3-min English demo video, and HackQuest submission

## R1 → R2 UX Hardening Summary

| ID | Priority | Area | Resolution |
|---|---|---|---|
| `BUG-01` | P1 | Chaos Drill Lab | Replaced pseudo-toggle switches with explicit `Run drill` / `Re-run drill` buttons; separated read-only CLI snapshot evidence (`4/4 passed`) from live session state & single-source-of-truth `guard.getStats().blockedCount` counter; read `guard.getCircuitState()` in `Run all 4 drills`; synced `Reset circuit` to clear active drill badges cleanly. |
| `BUG-02` | P1 | Topology & Snapshot Restore | Split topology visuals into 3 honest states (`LIVE_CONNECTED (browser)`, `Snapshot verified (CLI · ws-9000)`, `Fail-closed standby`), removing misleading initial green `LIVE_MIXNET ready`; added explicit `Viewing verified CLI snapshot (node · ws-9000)` badge and one-click `Restore verified CLI snapshot` button after live browser runs. |
| `BUG-03` | P1 | Mobile `390×844` Layout & Nav | Added responsive vertical mobile topology flow (`<=768px`) showing all 5 nodes & audit control lane with zero clipping; switched mobile topbar navigation to wrapped full-visibility layout with `>=44px` touch targets (`UX-02`). |
| `BUG-04` | P1 | BNB Inspector Mixnet UX | Added `AbortController` support through `FailClosedGuard` & transports, live stage progress text + elapsed second timer + `Cancel` button, honest browser `wss://:9001` fail-closed note, and dimmed `Stale (previous route)` banner whenever route/network changes or a new query is in flight. |
| `BUG-05` | P2 | Latency Chart | Added `Log scale` (default) / `Linear scale` toggle, removed distorted `4%` minimum bar clamp, added legend + aligned X-axis ticks + `Cold DoH+TLS` outlier callout. |
| `BUG-06` | P2 | PRD Consistency | Updated `docs/PRD.md` from `9 flows` to `11 flows` and aligned all 4 Section 7 submission draft character counts (`197 / 194 / 256 / 213`). |
| `BUG-07` | P2 | Gateway Picker Notices | Deduplicated `gateway-probe-results` diagnostic note from adjacent `notice-bar`; added clear single-line confirmation when auto-filling or pinning a gateway. |
| `BUG-08` | P2 | Inspector Formatting & Errors | Extended `formatWeiToGwei` for sub-0.01 Gwei L2 gas (opBNB), added thousand separators for balances (`56,879.194575 tBNB`), and cleared stale success cards on validation/RPC error. |
| `BUG-09` | P2 | Desktop Typography & Controls | Widened desktop Policy Matrix `Flow ID` column (`>=230px` nowrap), fixed Markdown preview horizontal scrolling (`white-space: pre; overflow-x: auto`), and constrained segmented transport selector width (`align-items: flex-start`). |
| `BUG-10` | P2 | Open-Source Hygiene & Redaction | Removed internal tracking identifiers from `PROGRESS.md`; documented audit runner public egress IP in `docs/DEPLOYMENT.md` & `README.md` without breaking SHA-256 `dc15834ad274...`; added `--redact-direct-ip` CLI/core option. |
| `UX-03` | UX | CLI Error Handling | Caught `ENOENT`, `EISDIR`, and malformed JSON in `hopproof verify-report` with clean single-line errors and exit code `1` (no stack trace). |

## Verified Live `LIVE_MIXNET` Snapshot Evidence
- **SHA-256**: `dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739` (`hopproof verify-report` exit `0`)
- **Nym Entry Gateway**: `CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x` (`ws-9000`, tunnel ready in `17,809 ms`)
- **Echo IP Separation (`ipSeparated: true`)**: Direct runner node `56.10.150.108` (`825 ms`, `CLEARNET_BASELINE`) vs Nym Mixnet Exit `194.29.186.186` (`8,942 ms`, `LIVE_MIXNET`)
- **7/7 BNB Ecosystem Flows (`100%` success across 14 rows, 3 samples/flow)** + **4/4 Fail-Closed Chaos Drills (`0` clearnet leaks)**.
