# HopProof Verifiable Routing Audit Report

- **Generated At**: `2026-12-20T14:12:12.398Z`
- **Runtime**: `node`
- **Nym SDK**: `@nymproject/mix-fetch@3.1.2`
- **Nym Mixnet Status**: `LIVE_CONNECTED` (Connected to live Nym Mixnet tunnel in 17809ms via ws-9000 (gateway CRrLDzZi88zF..., auto-discovered IPR).)
- **Nym Entry Gateway**: `CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x` (`ws-9000`)
- **Report Integrity (SHA-256)**: `dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739`

## 1. Traffic Coverage Matrix (30% Rubric)

Total classified flows: **11** (`MIXNET_REQUIRED`: 9, `CLEARNET_BASELINE_AUDIT_ONLY`: 1, `BLOCKED_BY_POLICY`: 1).

| Flow ID | Domain | Method | Policy | Sensitivity | Exception Rationale |
|---|---|---|---|---|---|
| `echo-ip-direct` | `verification` | `GET` | `CLEARNET_BASELINE_AUDIT_ONLY` | low | Required control probe to prove IP separation against Nym Mixnet exit IP; carries zero wallet or chain data. |
| `echo-ip-mixnet` | `verification` | `GET` | `MIXNET_REQUIRED` | high | None. Must fail closed if Mixnet is unavailable or exit IP equals direct IP. |
| `bsc-eth-get-balance` | `bsc-testnet` | `POST eth_getBalance` | `MIXNET_REQUIRED` | high | Public canary burn address (0x...dEaD) allowed in baseline latency benchmark only; production wallet reads require Mixnet. |
| `bsc-eth-get-logs` | `bsc-testnet` | `POST eth_getLogs` | `MIXNET_REQUIRED` | high | Public latest-block filter allowed in baseline latency benchmark only; user-specific log filters require Mixnet. |
| `bsc-eth-gas-price` | `bsc-testnet` | `POST eth_gasPrice` | `MIXNET_REQUIRED` | medium | Public network fee quote allowed in baseline latency benchmark only; production fee checks route via Mixnet to reduce timing correlation. |
| `bsc-eth-get-tx-receipt` | `bsc-testnet` | `POST eth_getTransactionReceipt` | `MIXNET_REQUIRED` | high | Synthetic zero-hash canary allowed in baseline latency benchmark only; real user tx receipts require Mixnet. |
| `bsc-eth-send-raw-tx` | `bsc-testnet` | `POST eth_sendRawTransaction` | `MIXNET_REQUIRED` | critical | No exception ever permitted. Transaction broadcast must strictly fail closed if Nym Mixnet is unreachable. |
| `opbnb-eth-block-and-balance` | `opbnb-testnet` | `POST eth_getBalance` | `MIXNET_REQUIRED` | high | Public canary burn address allowed in baseline latency benchmark only; production opBNB queries require Mixnet. |
| `greenfield-storage-params` | `greenfield-testnet` | `GET` | `MIXNET_REQUIRED` | medium | Public protocol parameter read allowed in baseline latency benchmark only; user-initiated metadata reads require Mixnet. |
| `greenfield-sp-metadata` | `greenfield-testnet` | `GET` | `MIXNET_REQUIRED` | high | Public SP /status probe allowed in baseline latency benchmark only; bucket/object metadata queries require Mixnet. |
| `blocked-telemetry-leak` | `policy-trap` | `POST` | `BLOCKED_BY_POLICY` | critical | Always blocked before transport execution. Zero clearnet transmission allowed. |

## 2. Echo IP Separation Proof

| Path | Observed IP | Latency (ms) | Provenance |
|---|---:|---:|---|
| Direct Clearnet Baseline | `56.10.150.108` | 825 | `CLEARNET_BASELINE` |
| Nym Mixnet Exit | `194.29.186.186` | 8942 | `LIVE_MIXNET` |

- **IP Separation Verified**: `YES`
- **Evidence Note**: Verified live IP separation: direct=56.10.150.108 vs mixnetExit=194.29.186.186.

## 3. Fail-Closed & Anti-Bypass Fault Drills

- **Drills Executed**: 4
- **All Requests Hard-Blocked**: `PASS`
- **Clearnet Leaks Detected**: `0`

| Fault Scenario | Target Flow | Decision | Circuit State | Clearnet Leaks | Provenance |
|---|---|---|---|---:|---|
| `gateway_down` | `bsc-eth-send-raw-tx` | `FAIL_CLOSED_BLOCKED` | `CIRCUIT_OPEN_FAIL_CLOSED` | 0 | `SIMULATED_FAULT_DRILL` |
| `timeout` | `bsc-eth-send-raw-tx` | `FAIL_CLOSED_BLOCKED` | `CIRCUIT_OPEN_FAIL_CLOSED` | 0 | `SIMULATED_FAULT_DRILL` |
| `dns_leak_attempt` | `bsc-eth-send-raw-tx` | `FAIL_CLOSED_BLOCKED` | `CIRCUIT_OPEN_FAIL_CLOSED` | 0 | `SIMULATED_FAULT_DRILL` |
| `invalid_exit_ip` | `bsc-eth-send-raw-tx` | `FAIL_CLOSED_BLOCKED` | `CIRCUIT_OPEN_FAIL_CLOSED` | 0 | `SIMULATED_FAULT_DRILL` |

## 4. Multi-Flow Latency Benchmarks (BSC / opBNB / Greenfield)

| Flow ID | Domain | Mode | Provenance | Samples | Success | P50 (ms) | P95 (ms) | Max (ms) |
|---|---|---|---|---:|---:|---:|---:|---:|
| `bsc-eth-get-balance` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 180 | 1055 | 1055 |
| `bsc-eth-get-balance` | `bsc-testnet` | `mixnet` | `LIVE_MIXNET` | 3 | 100% | 935 | 16022 | 16022 |
| `bsc-eth-get-logs` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 187 | 1226 | 1226 |
| `bsc-eth-get-logs` | `bsc-testnet` | `mixnet` | `LIVE_MIXNET` | 3 | 100% | 1027 | 1362 | 1362 |
| `bsc-eth-gas-price` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 181 | 182 | 182 |
| `bsc-eth-gas-price` | `bsc-testnet` | `mixnet` | `LIVE_MIXNET` | 3 | 100% | 919 | 987 | 987 |
| `bsc-eth-get-tx-receipt` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 206 | 286 | 286 |
| `bsc-eth-get-tx-receipt` | `bsc-testnet` | `mixnet` | `LIVE_MIXNET` | 3 | 100% | 899 | 1042 | 1042 |
| `opbnb-eth-block-and-balance` | `opbnb-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 194 | 850 | 850 |
| `opbnb-eth-block-and-balance` | `opbnb-testnet` | `mixnet` | `LIVE_MIXNET` | 3 | 100% | 1569 | 8136 | 8136 |
| `greenfield-storage-params` | `greenfield-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 331 | 1499 | 1499 |
| `greenfield-storage-params` | `greenfield-testnet` | `mixnet` | `LIVE_MIXNET` | 3 | 100% | 1021 | 8472 | 8472 |
| `greenfield-sp-metadata` | `greenfield-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 354 | 1602 | 1602 |
| `greenfield-sp-metadata` | `greenfield-testnet` | `mixnet` | `LIVE_MIXNET` | 3 | 100% | 1117 | 9642 | 9642 |

## 5. Cryptographic Integrity

- **Algorithm**: `SHA-256`
- **Canonical Payload Bytes**: `12144`
- **SHA-256 Digest**: `dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739`
- **Verify Locally**: `hopproof verify-report <report.json>`
