# HopProof — Live Nym Mixnet Diagnostics & Root-Cause Analysis

> **SDK**: `@nymproject/mix-fetch@3.1.2` (`@nymproject/mix-tunnel@0.3.7`, `smolmix-wasm`)  
> **Runtime**: Node.js `v24.1.0` & Headless Chromium WebWorker WASM  
> **Date**: 2026-12-20  
> **Outcome**: **Root cause resolved** — verified live `LIVE_MIXNET` IP separation (`56.10.150.108` → `194.29.186.186`) and 7/7 real BNB Chain / opBNB / Greenfield Mixnet vs Clearnet benchmarks (`100%` success rate, `0` clearnet leaks).

---

## 1. Phase 1 Symptom

During Phase 1, calling `setupMixTunnel({ connectTimeoutMs: 12000 })` printed optimistic WebSocket open messages for three public Nym gateways (`wss://node-11.privacymeow.fyi:9001/`, `wss://nym-exit.m-nemo.org:9001/`, `wss://nym-exit.usa-3.silentriver.foo:9001/`), then failed inside gateway selection:

```text
Error: tunnel error: gateway selection error: experienced an issue with internal client components:
gateway client error (...): There was a network error: Connection closed normally
```

Because HopProof strictly enforces fail-closed invariants, Phase 1 refused to fabricate an exit IP and blocked all `MIXNET_REQUIRED` calls with `0` clearnet leaks.

---

## 2. Root-Cause Investigation (Packet & WebSocket Instrumentation)

### Finding A: `forceTls: true` Default Targets Unreachable `wss://<hostname>:9001/`
Instrumenting `globalThis.WebSocket`, `globalThis.fetch`, and `openssl s_client` exposed the exact failure sequence:

1. `smolmix-wasm` defaults to `forceTls: true`, forcing entry gateway WebSocket connections onto `wss://<hostname>:9001/`.
2. `gloo-net` / `nym-gateway-client` logs `Websocket to "wss://..." is now open!` before the underlying handshake finishes.
3. On port `9001`, every probed active Nym entry gateway terminated immediately after TCP accept with a TLS EOF:
   - **WebSocket event**: `close(1002, Received network error or non-101 status code.)`
   - **`openssl s_client -connect 195.58.137.160:9001 -servername exit6.nym.works`**:
     `error:0A000126:SSL routines::unexpected eof while reading` (`SSL handshake has read 0 bytes and written 1585 bytes`)
   - **Full Active Directory Scan**:
     - `https://validator.nymtech.net/api/v2/unstable/nym-nodes/skimmed/entry-gateways?page=0` returned **649 nodes** (`80 EntryGateway`, `100 ExitGateway`, `469 Inactive`; `156` active nodes advertising `wss_port: 9001`).
     - **`wss://<hostname>:9001/`**: **`0 / 156`** active gateways succeeded (`close(1002)` or timeout).
     - **`wss://ws.postman-echo.com/raw` (port 443)**: **`OK` (`2263 ms`)**, confirming Node WebSocket TLS itself works on standard port `443`.
     - **`ws://<ip|hostname>:9000/` (`clients_ws_port: 9000`)**: **`8 / 8` (`100%`)** probed active EntryGateways succeeded in **`948 ms – 1282 ms`** with valid Nym protocol v6 handshake replies:
       ```json
       {"type":"supportedProtocol","version":6}
       ```

### Finding B: Phase 1 Connect Timeout (`12s`) Was Shorter Than Cold Tunnel Setup (`~17–20s`)
Real `smolmix` cold startup performs:
1. Directory fetch (`skimmed/entry-gateways`, `key-rotation-info`, `rewarded-set`, `mixnodes/active`, `described`)
2. Entry gateway registration (`finished registration with gateway ...`)
3. Auto-discovery across `642` v1.46+ IPR candidates + IPR connect handshake (`~2.1s – 4.6s`)
4. First-request DoH resolution inside the Mixnet tunnel (`https://9.9.9.9/dns-query` / `https://1.1.1.1/dns-query`) + end-to-end smoltcp TLS 1.3 handshake (`~8–16s` on cold origin, `~0.9–1.5s` once pooled).

Setting `connectTimeoutMs: 45_000`, `iprAttemptTimeoutMs: 25_000`, `iprMaxAttempts: 3`, and per-request `35_000 ms` resolved cold-start timeouts cleanly.

---

## 3. Security Property of `ws://:9000` Entry Hop (`forceTls: false`)

Switching the entry-gateway WebSocket from `wss://:9001` to `ws://:9000` (`forceTls: false`) does **NOT** downgrade to clearnet:
- All traffic still traverses the real **Nym Mixnet** (Sphinx layered onion encryption across Entry Gateway → 3 Mixnode hops → Exit IPR).
- All DNS lookups run via **DoH inside the Mixnet tunnel** (`9.9.9.9` / `1.1.1.1`), never leaking to the host OS resolver.
- All target BNB Chain / opBNB / Greenfield HTTPS endpoints run **end-to-end TLS 1.3** directly from `smolmix-wasm`'s in-tunnel `smoltcp` stack to the destination server.
- HopProof's `gatewayPicker` always probes **`wss://:9001` first** (so direct-internet hosts and HTTPS origins use TLS entry hops automatically when reachable), and only selects `ws://:9000` in Node CLI or non-HTTPS `http://localhost` when `wss://:9001` is unreachable (`tlsMode: 'auto'`). On `https://` pages, browser Mixed Content blocks `ws://:9000` and HopProof safely fails closed (`UNAVAILABLE_FAIL_CLOSED`, `0` clearnet leaks).

---

## 4. Verified Live Fix & Reproducible Evidence

### Gateway Health Picker (`hopproof gateways`)
```text
Directory nodes: 649 | Eligible (>=95% perf): 617 | Probed: 8 | WSS OK: 0 | WS OK: 8
CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x   EntryGateway  perf=0.99 OK (WS v6, 948ms)
4WgKhJdmUffz4e1o1ftVAGS3HnG56LiNAxA9dmaekrVd   EntryGateway  perf=0.99 OK (WS v6, 987ms)
5oQ4LA7Mm1VJ6nJ8nzi6PqXRZo4GyzgGxcZjq4QxcCaS   EntryGateway  perf=1.00 OK (WS v6, 993ms)
```

### Live Full Audit (`hopproof audit --live-nym --samples 3`)
- **Entry Gateway**: `CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x` (`ws-9000`, tunnel ready in `17,809 ms`)
- **Auto-Discovered Exit IPR**: `5kgHVaHnL8tDADqDgGZ2wwnv7KD43Nz1EvSdjWTBDJEx.By7tKQa413CEbVgLyVZAhC7Sa5WVURrEEJsszTb4G65P@7H8bYT1UrEgtT4ch7hG1sjUAH72zCYqhcbeQyXjWuiW1` (`v1.46.0`, connected in `2.12 s`)
- **Echo IP Separation (`ipSeparated: true`)**:
  - `CLEARNET_BASELINE`: `56.10.150.108` (`825 ms`)
  - `LIVE_MIXNET`: `194.29.186.186` (`8,942 ms`)
- **7/7 BNB Ecosystem Flows (`100%` success on both `CLEARNET_BASELINE` and `LIVE_MIXNET`)**:
  - `bsc-eth-get-balance`: Clearnet P50 `180ms` vs Mixnet P50 `935ms` (P95 `16,022ms` cold DoH+TLS)
  - `bsc-eth-get-logs`: Clearnet P50 `187ms` vs Mixnet P50 `1,027ms` (P95 `1,362ms`)
  - `bsc-eth-gas-price`: Clearnet P50 `181ms` vs Mixnet P50 `919ms` (P95 `987ms`)
  - `bsc-eth-get-tx-receipt`: Clearnet P50 `206ms` vs Mixnet P50 `899ms` (P95 `1,042ms`)
  - `opbnb-eth-block-and-balance`: Clearnet P50 `194ms` vs Mixnet P50 `1,569ms` (P95 `8,136ms`)
  - `greenfield-storage-params`: Clearnet P50 `331ms` vs Mixnet P50 `1,021ms` (P95 `8,472ms`)
  - `greenfield-sp-metadata`: Clearnet P50 `354ms` vs Mixnet P50 `1,117ms` (P95 `9,642ms`)
- **Fail-Closed Verification**: `4/4` chaos drills `FAIL_CLOSED_BLOCKED`, `0` clearnet leaks.
- **SHA-256 Digest**: `dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739`

### One-Command Reproduction
```sh
npm ci && npm run build
node packages/cli/dist/cli.js gateways
node packages/cli/dist/cli.js audit --live-nym --samples 3 \
  --out-json docs/sample-audit-report.json \
  --out-md docs/sample-audit-report.md
node packages/cli/dist/cli.js verify-report docs/sample-audit-report.json
```

Optional pinning flags:
```sh
node packages/cli/dist/cli.js audit --live-nym \
  --preferred-gateway CRrLDzZi88zFDUg7sAyw3KYr4K3yKudEY5byLyh2NZ3x \
  --tls-mode auto
```

---

## 5. Headless Chromium WebWorker WASM Verification

We also tested `@nymproject/mix-fetch@3.1.2` inside muted headless Chromium (`--mute-audio`) serving `apps/web/dist` with `apps/web/public/_headers`:
- **Static `_headers` & CORS**: Zero console errors, zero uncaught page errors; live BSC Testnet JSON-RPC (`eth_chainId`, `eth_blockNumber`, `eth_gasPrice`, `eth_getBalance`) and Nym validator directory fetches (`648` nodes) succeeded `100%` without CORS/COEP interference.
- **Browser Gateway Picker**: Live probed `8` active Nym gateways directly from Chromium (`WSS OK: 0/8`, `WS OK: 7–8/8`, `889–1264 ms`, protocol `v6`).
- **Browser WebWorker WASM `blob:` TLS Behavior**: `@nymproject/mix-tunnel@0.3.7` spawns its WASM worker from a `blob:http://...` URL (`[WORKER CREATED] blob:http://127.0.0.1:...`). Inside the browser WASM build, `smolmix-wasm` always selects `wss://<hostname>:9001/` when a gateway advertises `wss_port` (even when `forceTls: false` is passed). Therefore:
  - On direct-internet networks where outbound TCP `9001` TLS is open, browser WebWorker WASM connects directly over `wss://:9001` (`LIVE_MIXNET`).
  - Behind networks that reset outbound port `9001` TLS, the browser console safely fails closed (`UNAVAILABLE_FAIL_CLOSED`, `0` clearnet leaks), while the Node CLI (`hopproof audit --live-nym`) connects end-to-end over live Nym `ws://:9000` entry gateways (`LIVE_CONNECTED`, `ipSeparated: true`, `7/7` BNB flows `100%` over Nym Mixnet) and exports verifiable SHA-256 reports loaded by the console.

