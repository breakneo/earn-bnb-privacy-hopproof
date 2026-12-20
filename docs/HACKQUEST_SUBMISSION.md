# HopProof — HackQuest Submission Kit (BNB Privacy Hackathon)

> **Track**: Nym — Network Privacy (`$10,000`)  
> **License**: MIT (`LICENSE`)  
> **Repository**: `https://github.com/breakneo/earn-bnb-privacy-hopproof`  
> **Status**: Phase 2 Live Mixnet verified (`LIVE_CONNECTED`, `ipSeparated: true`, `7/7` BNB flows `100%` over Nym Mixnet, `0` clearnet leaks)

---

## 1. Submission Copy Fields (Strictly <= 300 Characters Each)

### 1.1 Project Tagline / Short Description (`190 chars`)
```text
Fail-closed Nym Mixnet privacy shield & verifiable routing auditor for BSC Testnet, opBNB, and BNB Greenfield. Proves live exit IP separation, 0-leak bypass drills & SHA-256 latency reports.
```

### 1.2 Live Demo Summary (`223 chars`)
```text
Zero-wallet audit workbench & CLI: inspect 11 BNB ecosystem flows, probe live Nym gateways, compare real Mixnet vs Clearnet P50/P95 latency across BSC/opBNB/Greenfield, trigger 4 fail-closed drills & verify SHA-256 reports.
```

### 1.3 Demo Video Description (`242 chars`)
```text
3-min HopProof demo: real @nymproject/mix-fetch exit IP separation (56.10.150.108 -> 194.29.186.186), 7-flow BSC/opBNB/Greenfield Mixnet vs Clearnet benchmarks, 4/4 zero-leak fail-closed chaos drills & offline SHA-256 report CLI verification.
```

### 1.4 X / Twitter Launch Post Draft (`265 chars`)
```text
Built HopProof for the BNB Privacy Hackathon (Nym track): a fail-closed Nym Mixnet guard & verifiable routing auditor for BSC Testnet, opBNB & Greenfield. Live exit IP separation verified, 7/7 BNB flows over Mixnet, 0 clearnet leaks, SHA-256 reports. #BNBChain #Nym
```

---

## 2. Open-Source License & Reproducibility Declaration

- **License**: **MIT License** (see root `LICENSE` file). All source packages (`@hopproof/core`, `@hopproof/cli`, `@hopproof/web`), tests, and documentation are open-source and free to audit or fork.
- **Zero-Cost Reproducibility**: Runs entirely against free public BNB Chain testnets (BSC Testnet `97`, opBNB Testnet `5611`, BNB Greenfield Testnet) and public Nym Mainnet gateways via `@nymproject/mix-fetch@3.1.2` with zero paid API keys or mainnet gas required.
- **Judge Quickstart (Offline SHA-256 Verification + Live Audit)**:
  ```sh
  npm ci && npm run build && npm test
  node packages/cli/dist/cli.js verify-report docs/sample-audit-report.json
  node packages/cli/dist/cli.js gateways
  node packages/cli/dist/cli.js audit --live-nym --samples 3
  ```

---

## 3. Verified Live Evidence Snapshot (For Judges)

- **Report SHA-256**: `dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739`
- **Nym Entry Gateway**: `CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x` (`@nymproject/mix-fetch@3.1.2`)
- **Echo IP Separation (`YES`)**: Direct `56.10.150.108` (`825 ms`) vs Nym Mixnet Exit `194.29.186.186` (`8,942 ms`)
- **Fail-Closed Chaos Drills**: `4/4` hard-blocked (`gateway_down`, `timeout`, `dns_leak_attempt`, `invalid_exit_ip`), **`0` clearnet leaks**
- **Real Multi-Flow Benchmarks (`100%` success across all 7 flows, 3 samples/flow)**:
  - BSC `eth_getBalance`: Clearnet P50 `180 ms` vs Mixnet P50 `935 ms`
  - BSC `eth_getLogs`: Clearnet P50 `187 ms` vs Mixnet P50 `1,027 ms`
  - BSC `eth_gasPrice`: Clearnet P50 `181 ms` vs Mixnet P50 `919 ms`
  - BSC `eth_getTransactionReceipt`: Clearnet P50 `206 ms` vs Mixnet P50 `899 ms`
  - opBNB `eth_getBalance`: Clearnet P50 `194 ms` vs Mixnet P50 `1,569 ms`
  - Greenfield `/storage/params`: Clearnet P50 `331 ms` vs Mixnet P50 `1,021 ms`
  - Greenfield SP `/status`: Clearnet P50 `354 ms` vs Mixnet P50 `1,117 ms`

---

## 4. Three-Minute English Demo Video Storyboard

| Time | Segment | On-Screen Visual | Key Spoken Proof Points |
|---|---|---|---|
| `0:00–0:20` | **Problem & Hook** | Split screen: standard BSC RPC exposing client IP vs HopProof console top view. | Public BNB RPC & Greenfield calls leak your real IP; naive wrappers silently fall back to clearnet on gateway errors. HopProof enforces strict fail-closed Nym Mixnet routing with verifiable SHA-256 evidence. |
| `0:20–0:55` | **Traffic Coverage (30%)** | Scroll Topology SVG + 11-flow Policy Matrix filtering `BSC`, `opBNB`, `Greenfield`. | Every outbound flow is classified (`9 MIXNET_REQUIRED`, `1 CLEARNET_BASELINE_AUDIT_ONLY`, `1 BLOCKED_BY_POLICY`), with `eth_sendRawTransaction` never allowed on clearnet. |
| `0:55–1:40` | **Live Nym Mixnet & Echo IP (25%)** | Show Echo IP proof (`56.10.150.108` vs `194.29.186.186`), open "Nym gateway picker, IPR pinning & retry controls", click "Probe Nym gateways". | Demonstrate HopProof's real `@nymproject/mix-fetch` integration, live Nym directory health probing, separated exit IP, and honest provenance labels (`LIVE_MIXNET` / `CLEARNET_BASELINE` / `MIXNET_UNAVAILABLE`). |
| `1:40–2:15` | **Fail-Closed Chaos Lab** | Click "Run all 4 drills" (`gateway_down`, `timeout`, `dns_leak_attempt`, `invalid_exit_ip`). | Watch the 3-state circuit breaker trip to `CIRCUIT_OPEN_FAIL_CLOSED`, blocking every sensitive request with `0` clearnet leaks and immutable audit events. |
| `2:15–2:45` | **Multi-Flow Latency & CLI Verification (25%)** | Scroll 14-row P50/P95 chart (BSC + opBNB + Greenfield), switch to terminal and run `hopproof verify-report docs/sample-audit-report.json`. | Show real Mixnet vs Clearnet overhead (~900–1,569 ms P50 vs ~180–354 ms P50) and verify the report's SHA-256 digest offline with exit code `0`. |
| `2:45–3:00` | **BNB Inspector & Close (20%)** | Query live BSC Testnet & opBNB Testnet in Zero-Wallet Inspector; show MIT GitHub repo. | Works out of the box with zero wallet setup across BSC, opBNB, and Greenfield — 100% open-source MIT. |
