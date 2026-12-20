# HopProof — Network Routing Policy & Fail-Closed Specification

> Version: `1.0.0` (Phase 1 MVP)
> Applies to: `@hopproof/core`, `@hopproof/cli`, and `apps/web`

---

## 1. Policy Classes

Every outbound network call in HopProof must reference a registered `FlowId` in `packages/core/src/flowRegistry.ts`. Unregistered URLs or ad-hoc `fetch()` calls are rejected by `FailClosedGuard`.

| Policy Class | Meaning | Clearnet Allowed? | Fallback on Mixnet Failure |
|---|---|---:|---|
| `MIXNET_REQUIRED` | Production privacy-sensitive RPC, broadcast, and storage metadata traffic. Must traverse Nym Mixnet (`@nymproject/mix-fetch`). | **Never** | Hard block (`FAIL_CLOSED_BLOCKED`). Zero fallback. |
| `CLEARNET_BASELINE_AUDIT_ONLY` | Control-group measurement calls (Echo IP direct baseline or benchmark baseline comparison). Carries no private keys or user-identifying transaction payloads. | **Audit baseline mode only** | N/A (explicitly tagged `CLEARNET_BASELINE`). |
| `BLOCKED_BY_POLICY` | High-risk or out-of-scope traffic (unencrypted telemetry, unauthorized DNS prefetch, bulk raw clearnet leaks). | **Never** | Hard block (`POLICY_DENIED`). |

---

## 2. Complete Flow Classification Matrix (BNB Ecosystem + Verification)

| Flow ID | Network / Domain | Operation / Method | Endpoint | Sensitivity | Production Policy | Audit Baseline Exception |
|---|---|---|---|---|---|---|
| `echo-ip-direct` | Verification | `GET` Echo IP baseline | `https://api.ipify.org?format=json` | Low (Audit control) | `CLEARNET_BASELINE_AUDIT_ONLY` | Required to measure real source IP for Echo IP delta comparison. |
| `echo-ip-mixnet` | Verification | `GET` Echo IP via Mixnet | `https://api.ipify.org?format=json` | High (Exit verification) | `MIXNET_REQUIRED` | None. Must fail closed if exit IP equals direct IP or mixnet is down. |
| `bsc-eth-get-balance` | BSC Testnet (`97`) | JSON-RPC `eth_getBalance` | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` | High (Links IP to address) | `MIXNET_REQUIRED` | Public zero-wallet canary address permitted in baseline latency benchmark only. |
| `bsc-eth-get-logs` | BSC Testnet (`97`) | JSON-RPC `eth_getLogs` | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` | High (Reveals watched contracts) | `MIXNET_REQUIRED` | Public recent-block range permitted in baseline latency benchmark only. |
| `bsc-eth-gas-price` | BSC Testnet (`97`) | JSON-RPC `eth_gasPrice` | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` | Medium (Pre-tx timing fingerprint) | `MIXNET_REQUIRED` | Public network fee query permitted in baseline latency benchmark only. |
| `bsc-eth-get-tx-receipt` | BSC Testnet (`97`) | JSON-RPC `eth_getTransactionReceipt` | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` | High (Links IP to tx hash) | `MIXNET_REQUIRED` | Public canary query permitted in baseline latency benchmark only. |
| `bsc-eth-send-raw-tx` | BSC Testnet (`97`) | JSON-RPC `eth_sendRawTransaction` | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` | Critical (Direct tx origin leak) | `MIXNET_REQUIRED` | **No exception.** Never permitted on clearnet baseline. |
| `opbnb-eth-block-and-balance` | opBNB Testnet (`5611`) | JSON-RPC `eth_blockNumber` / `eth_getBalance` | `https://opbnb-testnet-rpc.bnbchain.org` | High (Cross-chain IP correlation) | `MIXNET_REQUIRED` | Public canary query permitted in baseline latency benchmark only. |
| `greenfield-storage-params` | BNB Greenfield Testnet | REST `GET /greenfield/storage/params` | `https://gnfd-testnet-fullnode-tendermint-us.bnbchain.org/greenfield/storage/params` | Medium (Greenfield usage fingerprint) | `MIXNET_REQUIRED` | Public chain parameter metadata permitted in baseline latency benchmark only. |
| `greenfield-sp-metadata` | BNB Greenfield Testnet SP | REST `GET /status` | `https://gnfd-testnet-sp1.bnbchain.org/status` | High (Storage Provider IP tracking) | `MIXNET_REQUIRED` | Public SP health/metadata probe permitted in baseline latency benchmark only. |
| `blocked-telemetry-leak` | Policy Enforcement | `POST` Unapproved clearnet telemetry | `https://telemetry.invalid.local/collect` | Critical (Leak trap) | `BLOCKED_BY_POLICY` | **No exception.** Always blocked before transport layer. |

---

## 3. Fail-Closed Circuit Breaker State Machine

HopProof enforces fail-closed network guarantees via a deterministic 3-state machine inside `FailClosedGuard`:

```
                  +-------------------------+
                  |     MIXNET_HEALTHY      |
                  |  All MIXNET_REQUIRED    |
                  |  flows pass via Nym     |
                  +-----------+-------------+
                              |
                1st transient failure / timeout
                              v
                  +-------------------------+
                  |   DEGRADED_RETRYING     |
                  |  Bounded retry via Nym  |
                  |  (NO clearnet fallback) |
                  +----+---------------+----+
                       |               |
       Retry succeeds  |               | Threshold reached OR
                       |               | critical security fault
                       v               | (dns_leak / invalid_exit_ip)
              [ MIXNET_HEALTHY ]       v
                  +-------------------------+
                  | CIRCUIT_OPEN_FAIL_CLOSED|
                  |  All MIXNET_REQUIRED    |
                  |  flows hard-blocked     |
                  |  (FAIL_CLOSED_BLOCKED)  |
                  +-----------+-------------+
                              |
              Explicit operator reset / health probe pass
                              v
                  +-------------------------+
                  |     MIXNET_HEALTHY      |
                  +-------------------------+
```

### Invariants Verified by Unit Tests & Chaos Drills
1. **Zero Silent Downgrade**: Under every fault injection mode (`gateway_down`, `timeout`, `dns_leak_attempt`, `invalid_exit_ip`), `DirectBaselineTransport` is invoked **0 times** for `MIXNET_REQUIRED` flows (`clearnetLeaks === 0`).
2. **Immediate Trip on Security Faults**: `dns_leak_attempt` (attempting to bypass mixnet DNS/transport) and `invalid_exit_ip` (exit IP matches observed direct clearnet IP) immediately open the circuit breaker (`CIRCUIT_OPEN_FAIL_CLOSED`) without retrying.
3. **Structured Audit Evidence**: Every blocked call emits an immutable `AuditEvent` containing `timestamp`, `flowId`, `faultScenario`, `circuitState`, `blockedReason`, and `clearnetFallbackAttempted: false`.

---

## 4. Evidence Provenance Labels (Anti-Fabrication Rule)

Every measurement in UI badges and exported JSON/Markdown reports carries an explicit provenance tag:
- `LIVE_MIXNET`: Real HTTP response executed over `@nymproject/mix-fetch` Nym Mixnet gateway.
- `CLEARNET_BASELINE`: Real HTTP response executed over direct HTTPS solely for benchmark control or Echo IP baseline comparison.
- `SIMULATED_FAULT_DRILL`: Deterministic fault injected into `FailClosedGuard` to verify fail-closed blocking behavior.
- `MIXNET_UNAVAILABLE`: Real attempt to initialize or invoke `@nymproject/mix-fetch` failed due to environment, WASM/WebSocket, or public gateway connectivity limits; request was safely blocked with zero clearnet fallback.
