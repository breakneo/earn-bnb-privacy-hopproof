# HopProof Verifiable Routing Audit Report

- **Generated At**: `2026-12-20T13:53:26.046Z`
- **Runtime**: `node`
- **Nym SDK**: `@nymproject/mix-fetch@3.1.2`
- **Nym Mixnet Status**: `UNAVAILABLE_FAIL_CLOSED` (Mixnet gateway unavailable (tunnel error: gateway selection error: experienced an issue with internal client components: gateway client error (4NhRRh8dR9eBbwoEx5Quj8U8NBSjHvtYAv9NbZ5zCcCX): There was a network error: Connection closed normally); fail-closed active with 0 clearnet fallback.)
- **Report Integrity (SHA-256)**: `4775cef92f6b3920d822b68302ab840e9d79cfd2a65315c36b93fb9941e733fb`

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
| Direct Clearnet Baseline | `56.10.150.108` | 1011 | `CLEARNET_BASELINE` |
| Nym Mixnet Exit | `UNAVAILABLE (FAIL-CLOSED)` | N/A | `MIXNET_UNAVAILABLE` |

- **IP Separation Verified**: `UNVERIFIED (MIXNET UNAVAILABLE, ZERO CLEARNET FALLBACK)`
- **Evidence Note**: Live Nym Mixnet unavailable (Mixnet gateway unavailable (tunnel error: gateway selection error: experienced an issue with internal client components: gateway client error (4NhRRh8dR9eBbwoEx5Quj8U8NBSjHvtYAv9NbZ5zCcCX): There was a network error: Connection closed normally); fail-closed active with 0 clearnet fallback.). Fail-closed guard blocked echo-ip-mixnet with 0 clearnet fallback; no exit IP was fabricated.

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
| `bsc-eth-get-balance` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 295 | 1310 | 1310 |
| `bsc-eth-get-logs` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 339 | 361 | 361 |
| `bsc-eth-gas-price` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 300 | 312 | 312 |
| `bsc-eth-get-tx-receipt` | `bsc-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 329 | 369 | 369 |
| `opbnb-eth-block-and-balance` | `opbnb-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 298 | 1539 | 1539 |
| `greenfield-storage-params` | `greenfield-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 527 | 2093 | 2093 |
| `greenfield-sp-metadata` | `greenfield-testnet` | `baseline_audit` | `CLEARNET_BASELINE` | 3 | 100% | 391 | 1795 | 1795 |

## 5. Cryptographic Integrity

- **Algorithm**: `SHA-256`
- **Canonical Payload Bytes**: `10669`
- **SHA-256 Digest**: `4775cef92f6b3920d822b68302ab840e9d79cfd2a65315c36b93fb9941e733fb`
- **Verify Locally**: `hopproof verify-report <report.json>`
