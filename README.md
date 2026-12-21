# HopProof

Fail-closed **Nym Mixnet** privacy shield and verifiable multi-flow routing audit console for **BNB Smart Chain Testnet (97)**, **opBNB Testnet (5611)**, and **BNB Greenfield Testnet** — built for the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) (**Nym — Network Privacy** track).

## 5-Line Drop-In RPC Guard (`viem` & `ethers` v6)

Protect any BNB Chain dApp or Node script in 5 lines using `@hopproof/core` (`createGuardedRpcTransport`, `createGuardedEthersGetUrl`, or standard `createGuardedFetch`). If Nym Mixnet is unreachable, HopProof throws `HopProofFailClosedError` with **0 silent clearnet fallback** (`eth_sendRawTransaction` can never be downgraded to clearnet).

**`viem` (`custom` EIP-1193 transport):**
```ts
import { createPublicClient, custom } from 'viem';
import { bscTestnet } from 'viem/chains';
import { createGuardedRpcTransport } from '@hopproof/core';
const client = createPublicClient({ chain: bscTestnet, transport: custom(createGuardedRpcTransport()) });
const block = await client.getBlockNumber(); // Fail-closed over Nym Mixnet (0 clearnet fallback)
```

**`ethers` v6 (`FetchRequest` + `JsonRpcProvider`):**
```ts
import { FetchRequest, JsonRpcProvider } from 'ethers';
import { BSC_TESTNET_RPC, createGuardedEthersGetUrl } from '@hopproof/core';
const req = new FetchRequest(BSC_TESTNET_RPC);
req.getUrlFunc = createGuardedEthersGetUrl();
const provider = new JsonRpcProvider(req, 97, { staticNetwork: true }); // Fail-closed over Nym Mixnet
```

> **Honest Transport Note (Browser HTTPS vs. Node CLI `LIVE_MIXNET`)**: Most public Nym entry gateways currently listen on plain `ws://:9000` rather than TLS `wss://:9001`. When the static Web Console is opened over public `https://`, browsers enforce Mixed Content rules and block `ws://` connections, so HopProof deterministically **fails closed** with `MIXNET_UNAVAILABLE` (0 clearnet leaks) rather than silently falling back. For reproducible end-to-end `LIVE_MIXNET` IP separation and 7-flow benchmarks, run the **Node CLI (`hopproof audit --live-nym`)** as the primary live proof channel (see verified output in [docs/sample-audit-report.md](docs/sample-audit-report.md)).

## What HopProof Delivers

1. **Traffic Coverage Matrix (11 Classified Flows)**: Explicit policy rules (`MIXNET_REQUIRED`, `CLEARNET_BASELINE_AUDIT_ONLY`, `BLOCKED_BY_POLICY`) across BSC Testnet JSON-RPC, opBNB Testnet JSON-RPC, BNB Greenfield Tendermint LCD & Storage Provider metadata gateways, Echo IP probes, and policy traps. See [docs/ROUTING_POLICY.md](docs/ROUTING_POLICY.md).
2. **Fail-Closed Circuit Breaker (`@hopproof/core`)**: 3-state guard (`MIXNET_HEALTHY` -> `DEGRADED_RETRYING` -> `CIRCUIT_OPEN_FAIL_CLOSED`) with 4 deterministic fault-injection drills (`gateway_down`, `timeout`, `dns_leak_attempt`, `invalid_exit_ip`) proving **0 silent clearnet fallbacks**.
3. **Verifiable Routing Audit Engine (CLI + Static Web Console)**: Measures live Echo IP baseline, attempts real `@nymproject/mix-fetch` tunnels with strict provenance labeling (`LIVE_MIXNET` vs `CLEARNET_BASELINE` vs `MIXNET_UNAVAILABLE` vs `SIMULATED_FAULT_DRILL`), computes P50/P95 latency statistics, and exports **SHA-256 signed JSON & Markdown reports**.
4. **Zero-Wallet BNB Testnet & opBNB Inspector**: Judges can verify live public JSON-RPC reads (`eth_chainId`, `eth_blockNumber`, `eth_gasPrice`, `eth_getBalance`) immediately without connecting a wallet, with an optional read-only EIP-1193 wallet connection helper.

## Monorepo Layout

- `packages/core` (`@hopproof/core`): Shared TypeScript flow registry, fail-closed guard FSM, Nym directory `gatewayPicker`, `@nymproject/mix-fetch` adapter, P50/P95 + SHA-256 report builder, and BNB RPC inspector.
- `packages/cli` (`@hopproof/cli`): Node CLI (`hopproof flows`, `hopproof gateways`, `hopproof audit [--preferred-gateway] [--preferred-ipr] [--tls-mode]`, `hopproof verify-report <file>`).
- `apps/web` (`@hopproof/web`): Static Vite + React + TypeScript interactive audit console with `public/_headers` for Cloudflare Pages / static hosting.
- `docs/`: [PRD.md](docs/PRD.md), [ROUTING_POLICY.md](docs/ROUTING_POLICY.md), [NYM_LIVE_DIAGNOSTICS.md](docs/NYM_LIVE_DIAGNOSTICS.md), [DEPLOYMENT.md](docs/DEPLOYMENT.md), [HACKQUEST_SUBMISSION.md](docs/HACKQUEST_SUBMISSION.md), live `LIVE_MIXNET` [sample-audit-report.md](docs/sample-audit-report.md) / [sample-audit-report.json](docs/sample-audit-report.json), and UI verification screenshots in `docs/screenshots/`.

## Quickstart

```bash
npm install
npm run build
npm test
```

### Run the Web Audit Console

```bash
npm run dev
```

### Run the Node CLI

```bash
# Print classified flow policy matrix
node packages/cli/dist/cli.js flows

# Probe live Nym entry gateways from the official directory API
node packages/cli/dist/cli.js gateways

# Run live routing audit and export SHA-256 verified reports
# (add --redact-direct-ip to mask the runner's direct egress IP before sharing)
node packages/cli/dist/cli.js audit --live-nym --samples 3 \
  --out-json docs/sample-audit-report.json \
  --out-md docs/sample-audit-report.md

# Verify cryptographic integrity of a saved JSON report
node packages/cli/dist/cli.js verify-report docs/sample-audit-report.json
```

> **Note on sample report egress IP**: `docs/sample-audit-report.{json,md}` records the public egress IP (`56.10.150.108`) of the audit runner node used during verification to preserve deterministic SHA-256 integrity (`dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739`). Operators generating new shareable reports can pass `--redact-direct-ip`.

## License

MIT — see [LICENSE](LICENSE).
