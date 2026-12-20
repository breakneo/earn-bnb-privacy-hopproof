# PROGRESS — HopProof (earn-bnb-privacy-hopproof)

- **Selected Track**: Nym — Network Privacy (`$10,000`)
- **Linear**: NEO-165 (Parent: NEO-25)
- **Orca Item**: #348
- **Working Branch**: `breakneo/phase1-hopproof-mvp`
- **Deadline**: 2027-01-15 23:59 UTC (2027-01-16 07:59 BJT)

## Milestones
- [x] Pre-dev prep pack, live GraphQL track audit & competitor scan (2026-12-20)
- [x] Repo created & private GitHub backup initialized (2026-12-20)
- [x] **Phase 1**: PRD, routing policy spec, shared `@hopproof/core` library + unit tests, `@hopproof/cli`, static `apps/web` interactive audit console MVP, live baseline + fail-closed audit report, and Playwright smoke screenshots (2026-12-20)
- [ ] Phase 1.5: HackQuest registration (`bot:Trinity`) & live Nym public gateway / preferred-gateway `LIVE_MIXNET` exit IP verification
- [ ] Phase 2: Real `LIVE_MIXNET` vs `CLEARNET_BASELINE` multi-flow P50/P95 comparison report (with verified separated Nym exit IP), optional signed testnet tx broadcast demo via Mixnet, and static hosting setup
- [ ] Phase 3: `bot:Oracle` UX gate review & fixes
- [ ] Phase 4: Static deployment, 3-min English demo video, X post & HackQuest submission via `bot:Trinity`

## Phase 1 Completed Deliverables
- **Docs**:
  - `docs/PRD.md`: Nym 4-axis rubric mapping, threat model & honest residual risks, non-goals, 3-min English demo storyboard, <=300-char submission drafts.
  - `docs/ROUTING_POLICY.md`: 11-flow classification matrix (`MIXNET_REQUIRED`: 9, `CLEARNET_BASELINE_AUDIT_ONLY`: 1, `BLOCKED_BY_POLICY`: 1) & 3-state Fail-Closed FSM spec.
  - `docs/sample-audit-report.md` & `docs/sample-audit-report.json`: Live CLI-generated SHA-256 report (`4775cef92f6b3920d822b68302ab840e9d79cfd2a65315c36b93fb9941e733fb`), verified via `hopproof verify-report`.
  - `docs/screenshots/`: `desktop-top.png`, `desktop-chaos.png`, `desktop-report.png`, `desktop-inspector.png`, `mobile-top.png`.
- **Packages**:
  - `packages/core` (`@hopproof/core`): `flowRegistry.ts`, `failClosedGuard.ts`, `transport.ts`, `nymAdapter.ts` (`@nymproject/mix-fetch@3.1.2`), `reportBuilder.ts`, `bnbInspector.ts`, `auditRunner.ts`, plus 13 Vitest unit tests (`npm test` exit code `0`).
  - `packages/cli` (`@hopproof/cli`): `flows`, `audit`, and `verify-report` subcommands.
  - `apps/web` (`@hopproof/web`): Vite + React + TypeScript audit console (Live Flow Topology & Policy Matrix, One-Click Routing Audit Runner, 4-Scenario Fail-Closed Chaos Drill Lab, Multi-Flow Latency Bar Chart + Tabbed SHA-256 Report Exporter, Zero-Wallet BNB Testnet/opBNB Live RPC Inspector).

## Live Network & `@nymproject/mix-fetch` Integration Status
- **BNB Ecosystem Public Endpoints (100% live 200 OK with CORS `*`)**:
  - BSC Testnet (`97`, `https://data-seed-prebsc-1-s1.bnbchain.org:8545`): `eth_getBalance` P50 `295ms` / P95 `1310ms`; `eth_getLogs` P50 `339ms` / P95 `361ms`; `eth_gasPrice` P50 `300ms` / P95 `312ms`; `eth_getTransactionReceipt` P50 `329ms` / P95 `369ms`.
  - opBNB Testnet (`5611`, `https://opbnb-testnet-rpc.bnbchain.org`): P50 `298ms` / P95 `1539ms`.
  - BNB Greenfield Testnet LCD (`https://gnfd-testnet-fullnode-tendermint-us.bnbchain.org/greenfield/storage/params`): P50 `527ms` / P95 `2093ms`.
  - BNB Greenfield Testnet SP Gateway (`https://gnfd-testnet-sp1.bnbchain.org/status`): P50 `391ms` / P95 `1795ms`.
  - Echo IP Baseline (`https://api.ipify.org?format=json`): `56.10.150.108` (`1011ms`).
- **`@nymproject/mix-fetch@3.1.2` (`@nymproject/mix-tunnel@0.3.7`) Live Probe Findings**:
  - Pure WASM + WebWorker SDK installs cleanly with zero native C++ build; Vite cleanly lazy-splits the WASM bundle (`apps/web` initial JS is `86.56 kB` gzipped).
  - During live Node CLI testing, `smolmix` successfully discovered Nym gateways and opened real WebSockets (`wss://node-11.privacymeow.fyi:9001/`, `wss://nym-exit.m-nemo.org:9001/`, `wss://nym-exit.usa-3.silentriver.foo:9001/`), then closed during gateway selection (`Connection closed normally`) under this network environment.
  - Per HopProof's zero-fabrication and fail-closed guarantee, the guard reported `UNAVAILABLE_FAIL_CLOSED` / `MIXNET_UNAVAILABLE`, refused to fabricate an exit IP, and recorded **0 clearnet leaks**.

## Known Limitations & Phase 2 Recommendations
1. **Live Nym Gateway Pinning / Network Probe**: Investigate why `smolmix` WebSocket gateway handshakes closed on this host (likely proxy/TLS/gateway selection or `preferredGateway` / `preferredIpr` tuning in `SetupMixTunnelOpts`), add a CLI `--preferred-gateway` flag and Nym directory health-picker so Phase 2 captures verified `LIVE_MIXNET` exit IP + real Mixnet latency rows alongside `CLEARNET_BASELINE`.
2. **Browser Cross-Origin Isolation / Worker Headers**: When deploying `apps/web` statically (GitHub Pages / Cloudflare Pages / Vercel), test `@nymproject/mix-fetch` WASM worker initialization in a clean browser with live gateway reachability and document any required `COOP`/`COEP` or static asset headers.
3. **Optional Testnet Broadcast Verification**: Add an opt-in faucet-funded BSC Testnet `eth_sendRawTransaction` demo flow (gated strictly on `LIVE_MIXNET` connection) to demonstrate full end-to-end private transaction submission on chainId `97`.
