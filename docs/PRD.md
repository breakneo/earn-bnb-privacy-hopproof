# HopProof — Product Requirements Document (PRD)

> **Track**: BNB Privacy Hackathon — **Nym — Network Privacy (`$10,000`)**
> **Repository**: `breakneo/earn-bnb-privacy-hopproof` (MIT License)
> **Scope**: Network-layer metadata protection, fail-closed Nym Mixnet routing enforcement, and verifiable multi-flow routing audits for BNB Smart Chain Testnet, opBNB Testnet, and BNB Greenfield Testnet.

---

## 1. Problem Statement

Web3 users interacting with BNB Chain dApps frequently focus on on-chain privacy while overlooking network-layer surveillance:
- Public RPC endpoints (`eth_getBalance`, `eth_getLogs`, `eth_gasPrice`, `eth_sendRawTransaction`) directly receive the user's source IP address, TLS fingerprint, and request cadence, allowing RPC operators and passive network observers to link multiple addresses to a single physical user.
- Storage and metadata queries against BNB Greenfield Storage Providers reveal which buckets, objects, and accounts belong to the same client IP.
- Naively wrapping `fetch` with a privacy transport often introduces **silent clearnet fallback**: when a mixnet gateway times out or drops, standard retry middleware falls back to direct HTTP, silently exposing the user's real IP with zero audit trail.

**HopProof** solves this by providing:
1. A strict **Fail-Closed Routing Guard** (`@hopproof/core`) that classifies every network flow and blocks any unauthorized clearnet fallback (`FAIL_CLOSED_BLOCKED`).
2. A **Verifiable Routing Audit Engine** (Node CLI + static Web Workbench) that produces cryptographic **SHA-256 signed JSON & Markdown Routing Reports** covering flow inventories, Echo IP separation, bypass fault drills, and multi-flow P50/P95 latency benchmarks across BSC Testnet, opBNB Testnet, and BNB Greenfield Testnet.

---

## 2. Alignment with Nym Track 4-Axis Judging Rubric

| Judging Criterion | Weight | HopProof Deliverable & Proof |
|---|---:|---|
| **Traffic Coverage** | **30%** | Exhaustive `FlowRegistry` covering 11 classified flows across BSC Testnet (`97`), opBNB Testnet (`5611`), BNB Greenfield Testnet (LCD + Storage Provider metadata), Echo IP verification, and policy trap enforcement. Every flow declares an explicit policy (`9 MIXNET_REQUIRED`, `1 CLEARNET_BASELINE_AUDIT_ONLY`, `1 BLOCKED_BY_POLICY`) and documented exception rationale. |
| **Routing Report** | **25%** | Automated generation of all 4 official evidence pillars: (1) complete flow inventory & exception table, (2) Echo IP comparison (`Direct Clearnet` vs `Nym Mixnet Exit` with strict `LIVE_MIXNET` / `CLEARNET_BASELINE` / `UNAVAILABLE` provenance labels), (3) 4-scenario Fail-Closed / anti-bypass fault drill proving `0` clearnet leaks, and (4) >= 5 real flows (`eth_getBalance`, `eth_getLogs`, `eth_gasPrice`, `eth_getTransactionReceipt`, `opBNB`, `Greenfield`) with P50/P95/Max latency stats + SHA-256 digest in exportable JSON and Markdown. |
| **BNB On-Chain End-to-End Loop** | **25%** | Live read-only BSC Testnet (`chainId: 97`) & opBNB Testnet (`chainId: 5611`) inspector pre-populated with public test addresses so judges can verify live RPC calls with zero wallet setup, plus an optional EIP-1193 wallet connection & guarded broadcast preview path (`eth_sendRawTransaction` marked `MIXNET_REQUIRED`). |
| **BNB Ecosystem Tooling Integration** | **20%** | Native multi-network coverage across **BNB Smart Chain Testnet**, **opBNB Testnet**, and **BNB Greenfield Testnet** (Tendermint LCD storage parameters + Storage Provider `/status` metadata gateways). |

---

## 3. Threat Model & Honest Privacy Boundaries

### Threats Mitigated
1. **RPC IP-to-Address Correlation**: Routing JSON-RPC read/broadcast traffic (`eth_getBalance`, `eth_getLogs`, `eth_sendRawTransaction`) through Nym Mixnet prevents RPC providers from observing the client's residential/office IP.
2. **Cross-Chain & Storage Metadata Linkage**: Routing opBNB RPC and Greenfield SP metadata requests through Nym Mixnet decouples L1/L2 wallet reads from Greenfield storage metadata probes.
3. **Silent Clearnet Downgrade (Bypass Leakage)**: If the Nym WASM client fails to initialize, a gateway disconnects, a request times out, or an exit IP collides with the direct client IP, `FailClosedGuard` transitions to `CIRCUIT_OPEN_FAIL_CLOSED` and hard-blocks the request instead of falling back to clearnet `fetch`.

### Honest Non-Mitigations & Residual Risks
- **On-Chain Graph Privacy**: HopProof protects network metadata (IP/routing), not on-chain transaction linkage or address reuse.
- **Global Timing & Multi-Flow Side Channels**: Rapidly issuing correlated RPC bursts (`eth_getBalance` immediately followed by `eth_sendRawTransaction` on the same address) can still leak timing correlations even through a mixnet; users should stagger sensitive queries or use cover traffic.
- **Direct Baseline Audit Calls**: During an Echo IP comparison or latency benchmark, the **Clearnet Baseline** probe intentionally contacts public endpoints directly to establish a control group. Such calls carry zero wallet private keys and are strictly isolated behind `CLEARNET_BASELINE_AUDIT_ONLY` policy guards.
- **Sandbox / Browser Gateway Availability**: Public Nym mixnet gateways (`@nymproject/mix-fetch`) require WebSocket/WASM connectivity to Nym mainnet/sandbox entry gateways. Whenever live mixnet initialization is unavailable in a restricted environment, HopProof **never fabricates a Nym exit IP**; it explicitly labels evidence provenance as `LIVE_MIXNET`, `CLEARNET_BASELINE`, `SIMULATED_FAULT_DRILL`, or `MIXNET_UNAVAILABLE`.

---

## 4. Non-Goals (Explicit Exclusions)
- No MEV-sensitive high-frequency trading, grid bots, or latency-critical DEX swaps.
- No bulk binary file uploads through the mixnet (Greenfield integration focuses on metadata, storage parameter queries, and SP status checks).
- No B402 payment rails, paid RPC keys, mainnet gas spending, or metered cloud AI APIs.
- No on-chain mixer, shielded pool, or zero-knowledge address obfuscation contracts.

---

## 5. Architecture Overview

```
+-------------------------------------------------------------------+
|  HopProof Consumers                                               |
|  [ apps/web: Vite + React Console ]   [ packages/cli: hopproof ]  |
+------------------------------+------------------------------------+
                               | imports @hopproof/core
                               v
+-------------------------------------------------------------------+
|  packages/core (@hopproof/core)                                   |
|  - FlowRegistry      : 11 BNB/opBNB/Greenfield/Echo flow policies |
|  - FailClosedGuard   : FSM (HEALTHY -> DEGRADED -> CIRCUIT_OPEN)  |
|                        + 4 deterministic fault-injection drills   |
|  - Transport Layer   : NymMixnetTransport (@nymproject/mix-fetch) |
|                        + DirectBaselineTransport (audit-only)     |
|  - ReportBuilder     : P50/P95 stats, SHA-256 digest, JSON & MD   |
|  - BnbInspector      : BSC Testnet + opBNB read-only RPC helpers  |
+------------------------------+------------------------------------+
                               |
          +--------------------+--------------------+
          | (MIXNET_REQUIRED)                       | (BASELINE_AUDIT_ONLY)
          v                                         v
  [ Nym Mixnet Gateways ]                  [ Direct Clearnet Control ]
  @nymproject/mix-fetch                             |
          |                                         |
          +--------------------+--------------------+
                               v
   [ BSC Testnet RPC ] [ opBNB Testnet RPC ] [ BNB Greenfield LCD & SP ]
```

---

## 6. Three-Minute English Demo Video Storyboard

| Time | Segment | Visual & Narration Focus |
|---|---|---|
| `0:00–0:25` | **Hook & Threat** | Show how a standard BSC Testnet RPC call (`eth_getBalance`) leaks client IP to the RPC provider and why silent fallback breaks privacy claims. |
| `0:25–0:55` | **Traffic Coverage Matrix** | Walk through HopProof's Live Flow Topology and 11-flow Policy Matrix spanning BSC Testnet, opBNB Testnet, and BNB Greenfield Testnet. |
| `0:55–1:35` | **Live Audit & Echo IP** | Click "Run Routing Audit" in the web console (no wallet needed): inspect direct baseline responses, live Nym Mixnet probe status, and honest provenance labels. |
| `1:35–2:15` | **Fail-Closed Chaos Drill** | Trigger Gateway Down, Timeout, DNS Bypass Attempt, and Exit IP Collision drills; show the circuit breaker tripping to `CIRCUIT_OPEN_FAIL_CLOSED` with `0` clearnet leaks. |
| `2:15–2:45` | **Multi-Flow Latency & Verifiable Report** | Inspect P50/P95 latency charts across BSC, opBNB, and Greenfield flows; export Markdown + JSON report and verify its SHA-256 hash via `hopproof verify-report`. |
| `2:45–3:00` | **BNB Inspector & Close** | Query a live BSC Testnet & opBNB Testnet address in the Inspector, highlight MIT open-source repo and zero-cost reproducibility. |

---

## 7. Submission Kit Draft (All Copy <= 300 Characters)

- **Repository Description (197 chars)**:
  `Fail-closed Nym Mixnet privacy proxy & verifiable routing audit console for BSC Testnet, opBNB, and BNB Greenfield. Includes shared TS core, CLI, chaos drills, P50/P95 benchmarks & SHA-256 reports.`
- **Live Demo Summary (194 chars)**:
  `Interactive zero-wallet routing auditor: inspect 11 BNB ecosystem flows, run live baseline & Nym Mixnet probes, trigger 4 fail-closed bypass drills, and export SHA-256 verified Markdown reports.`
- **X / Twitter Post Draft (256 chars)**:
  `Built HopProof for the BNB Privacy Hackathon (Nym track): a fail-closed Nym Mixnet guard & verifiable routing auditor for BSC Testnet, opBNB & Greenfield. Test 4 zero-leak bypass drills, benchmark multi-flow latency & export SHA-256 reports. #BNBChain #Nym`
- **Video Description (213 chars)**:
  `3-minute walkthrough of HopProof: Nym Mixnet traffic coverage across BSC/opBNB/Greenfield, live routing audit with honest provenance badges, fail-closed chaos drills (0 leaks), and SHA-256 report CLI verification.`
