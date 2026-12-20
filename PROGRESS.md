# PROGRESS — HopProof (earn-bnb-privacy-hopproof)

- **Selected Track**: Nym — Network Privacy (`$10,000`)
- **Linear**: NEO-165 (Parent: NEO-25)
- **Orca Item**: #348
- **Working Branch**: `breakneo/phase2-hopproof-nym-live`
- **Deadline**: 2027-01-15 23:59 UTC (2027-01-16 07:59 BJT)

## Milestones
- [x] Pre-dev prep pack, live GraphQL track audit & competitor scan (2026-12-20)
- [x] Repo created & private GitHub backup initialized (2026-12-20)
- [x] **Phase 1**: PRD, routing policy spec, shared `@hopproof/core` library + unit tests, `@hopproof/cli`, static `apps/web` interactive audit console MVP, live baseline + fail-closed audit report, and Playwright smoke screenshots (2026-12-20)
- [x] **Phase 2**: Root-caused & fixed `@nymproject/mix-fetch@3.1.2` gateway handshake (`wss://:9001` vs `ws://:9000` + timeout tuning), built `gatewayPicker` + CLI `--preferred-gateway` / `--preferred-ipr` / `--tls-mode` / `gateways` subcommand + web gateway picker/retry controls, captured live verified `LIVE_MIXNET` exit IP separation (`56.10.150.108` → `194.29.186.186`) & 7/7 BNB ecosystem Mixnet vs Clearnet P50/P95 benchmarks (`100%` success, `0` leaks), added static `_headers` + deployment/diagnostics/HackQuest submission docs, expanded Vitest suite (`19/19`), and ran muted Playwright smoke + screenshot refresh (2026-12-20)
- [ ] Phase 1.5 / Phase 3: HackQuest registration (`bot:Trinity`) & `bot:Oracle` UX gate review & fixes
- [ ] Phase 4: Static deployment, 3-min English demo video, X post & HackQuest submission via `bot:Trinity`

## Phase 2 Completed Deliverables
- **Root-Cause Resolution (`docs/NYM_LIVE_DIAGNOSTICS.md`)**:
  - Instrumented `WebSocket` + `openssl s_client` against all `156` active Nym mainnet entry gateways: `0/156` completed TLS on `wss://<hostname>:9001/` (`close(1002)` / `SSL unexpected eof while reading`), whereas `wss://ws.postman-echo.com/raw` (port `443`) succeeded (`2263 ms`) and `8/8` (`100%`) probed active Nym entry gateways on `ws://<ip|hostname>:9000/` returned valid Nym protocol v6 handshakes (`{"type":"supportedProtocol","version":6}`) in `948 ms – 1282 ms`.
  - Cold `smolmix` tunnel registration + IPR auto-discovery across `642` v1.46+ candidates took `~17.8s` (exceeding Phase 1's `12s` timeout).
  - Built `@hopproof/core` `gatewayPicker.ts` (probes `wss://:9001` first, automatically falls back to live `ws://:9000` in Node CLI / non-HTTPS local runtimes while maintaining 100% Sphinx onion encryption + in-tunnel DoH + smoltcp TLS 1.3; strictly fails closed on `https://` Mixed Content or unreachable gateways).
- **Verified Live `LIVE_MIXNET` Audit Report (`docs/sample-audit-report.json` / `.md` + `apps/web/src/data/sampleAuditReport.json`)**:
  - **SHA-256**: `dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739` (`hopproof verify-report` exit code `0`)
  - **Nym Entry Gateway**: `CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x` (`ws-9000`, tunnel ready in `17,809 ms`)
  - **Echo IP Separation (`ipSeparated: true`)**: Direct `56.10.150.108` (`825 ms`, `CLEARNET_BASELINE`) vs Nym Mixnet Exit `194.29.186.186` (`8,942 ms`, `LIVE_MIXNET`)
  - **7/7 BNB Ecosystem Flows (`100%` success across all 14 rows, 3 samples/flow)**:
    - `bsc-eth-get-balance`: Clearnet P50 `180ms` / P95 `1055ms` vs **Mixnet P50 `935ms` / P95 `16022ms`**
    - `bsc-eth-get-logs`: Clearnet P50 `187ms` / P95 `1226ms` vs **Mixnet P50 `1027ms` / P95 `1362ms`**
    - `bsc-eth-gas-price`: Clearnet P50 `181ms` / P95 `182ms` vs **Mixnet P50 `919ms` / P95 `987ms`**
    - `bsc-eth-get-tx-receipt`: Clearnet P50 `206ms` / P95 `286ms` vs **Mixnet P50 `899ms` / P95 `1042ms`**
    - `opbnb-eth-block-and-balance`: Clearnet P50 `194ms` / P95 `850ms` vs **Mixnet P50 `1569ms` / P95 `8136ms`**
    - `greenfield-storage-params`: Clearnet P50 `331ms` / P95 `1499ms` vs **Mixnet P50 `1021ms` / P95 `8472ms`**
    - `greenfield-sp-metadata`: Clearnet P50 `354ms` / P95 `1602ms` vs **Mixnet P50 `1117ms` / P95 `9642ms`**
  - **Fail-Closed Chaos Drills**: `4/4` `FAIL_CLOSED_BLOCKED` -> `CIRCUIT_OPEN_FAIL_CLOSED`, **`0` clearnet leaks**.
- **CLI, Web Console, Static Hosting & Submission Kit**:
  - `@hopproof/cli`: Added `hopproof gateways`, `--preferred-gateway`, `--preferred-ipr`, `--tls-mode <auto|wss|ws>`, `--no-auto-pick-gateway`, `--request-timeout-ms`, `--debug-nym`.
  - `apps/web`: Added collapsible Nym gateway picker, IPR pinning, TLS mode selector, live "Probe Nym gateways" & "Retry Mixnet tunnel" controls, plus `apps/web/public/_headers` (verified zero `SharedArrayBuffer` usage in `smolmix-wasm`, omitting `COEP: require-corp` so BNB RPC CORS remains 100% functional).
  - Docs: Added `docs/NYM_LIVE_DIAGNOSTICS.md`, `docs/DEPLOYMENT.md`, `docs/HACKQUEST_SUBMISSION.md` (4 `<= 300`-char copy drafts + MIT license + 3-min English video storyboard).
  - Tests & Verification: `19/19` Vitest tests (`npm test` exit `0`), `npm run build` (`0`), `hopproof verify-report` (`0`), muted Playwright smoke + screenshots refreshed in `docs/screenshots/`.
