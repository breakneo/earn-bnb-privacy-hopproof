# HopProof — Static Deployment & WASM Compatibility Guide

HopProof's web audit console (`apps/web`) is a 100% static Vite + React + TypeScript application that requires **zero backend server**, **zero paid API keys**, and **zero native C++ dependencies**.

---

## 1. WASM Worker & `COOP`/`COEP` Header Verification

We audited `@nymproject/mix-fetch@3.1.2` (`@nymproject/mix-tunnel@0.3.7`, `smolmix-wasm`) directly in `dist/esm/index.js` and `dist/node/node.js` and verified it in headless Chromium:

- **`SharedArrayBuffer` / `Atomics` usage**: **None (`0` references)**. `smolmix-wasm` runs single-threaded WebAssembly inside a standard browser Web Worker bundled via ESM.
- **Why `COEP: require-corp` is intentionally omitted**: Setting `Cross-Origin-Embedder-Policy: require-corp` causes Chromium/Firefox/Safari to block cross-origin `fetch()` responses from public BNB Chain endpoints (`data-seed-prebsc-1-s1.bnbchain.org:8545`, `opbnb-testnet-rpc.bnbchain.org`, `gnfd-testnet-fullnode-tendermint-us.bnbchain.org`, `gnfd-testnet-sp1.bnbchain.org`, `api.ipify.org`) because those endpoints send `Access-Control-Allow-Origin: *` without `Cross-Origin-Resource-Policy: cross-origin`.
- **Verified static header policy (`apps/web/public/_headers`)**:
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Cross-Origin-Opener-Policy: same-origin-allow-popups`
  - `/*.wasm` → `Content-Type: application/wasm` + `Cache-Control: public, max-age=31536000, immutable`
  - `/assets/*` → `Cache-Control: public, max-age=31536000, immutable`

This preserves both **WASM Web Worker execution** and **100% CORS compatibility** for BNB Chain / opBNB / Greenfield public endpoints.

---

## 2. HTTPS vs Localhost Entry-Gateway Transport Notes

- **HTTPS Static Deployments (Cloudflare Pages / GitHub Pages)**:
  - Browsers enforce Mixed Content rules on `https://` origins, allowing only TLS WebSockets (`wss://<gateway>:9001/`).
  - HopProof's `gatewayPicker` automatically probes active Nym entry gateways on `wss://:9001` first.
  - On direct internet connections where port `9001` TLS is reachable, the browser connects directly over `wss://:9001` (`LIVE_MIXNET`).
  - Behind restrictive corporate proxies/firewalls that block outbound port `9001` TLS, HopProof **never downgrades to clearnet** — it displays `UNAVAILABLE_FAIL_CLOSED` with `0` clearnet leaks, while still serving the verified live CLI `LIVE_MIXNET` audit snapshot and interactive Chaos Drill Lab + Zero-Wallet BNB Inspector.
- **Local Development / Node CLI (`http://localhost:5173` or `hopproof audit --live-nym`)**:
  - When `wss://:9001` is unreachable, `tlsMode: 'auto'` automatically picks a verified live Nym `ws://:9000` entry gateway (still 100% Nym Mixnet Sphinx encryption + in-tunnel DoH + smoltcp TLS 1.3).

---

## 3. Deploy to Cloudflare Pages (Recommended)

1. Connect the GitHub repository (`breakneo/earn-bnb-privacy-hopproof`) in Cloudflare Pages.
2. Configure build settings:
   - **Build command**: `npm ci && npm run build`
   - **Build output directory**: `apps/web/dist`
   - **Node version**: `22` (or `24`)
3. Cloudflare Pages automatically applies `apps/web/dist/_headers` (copied from `apps/web/public/_headers`).

CLI deploy (optional via Wrangler):
```sh
npm ci && npm run build
npx wrangler pages deploy apps/web/dist --project-name hopproof
```

---

## 4. Deploy to GitHub Pages

1. `apps/web/vite.config.ts` is pre-configured with `base: './'`, so the static bundle works identically under both root (`/`) and repository subpaths (`/earn-bnb-privacy-hopproof/`) with zero 404s and hash-synchronized 6-tab navigation (`#overview` … `#inspector`).
2. `.github/workflows/pages.yml` automatically builds `@hopproof/core`, `@hopproof/cli`, and `@hopproof/web`, runs `npm test`, and publishes `apps/web/dist/` via `actions/upload-pages-artifact` + `actions/deploy-pages` on every push to `main`.
3. Enable **Settings → Pages → Build and deployment → Source: GitHub Actions** (note: GitHub requires either a public repository or GitHub Pro/Enterprise for private Pages).
4. GitHub Pages serves `.wasm` with `application/wasm` automatically and does not require `_headers` (since `COOP`/`COEP` is not needed for `smolmix-wasm`).

---

## 5. Local Verification Preview

```sh
npm ci && npm run build
npx --workspace=@hopproof/web vite preview --host 127.0.0.1 --port 4173
```

Open `http://127.0.0.1:4173` to verify:
- Verified `LIVE_MIXNET` Echo IP separation (`56.10.150.108` vs `194.29.186.186`)
- 14-row multi-flow `LIVE_MIXNET` vs `CLEARNET_BASELINE` latency comparison across BSC Testnet, opBNB Testnet, and BNB Greenfield
- 4/4 Fail-Closed Chaos Drills (`0` clearnet leaks)
- Local SHA-256 verification badge + Markdown/JSON report export
- Live zero-wallet BSC Testnet / opBNB RPC Inspector

---

## 6. Sample Report Egress IP & Redaction Option

- In `docs/sample-audit-report.json` and `docs/sample-audit-report.md`, the direct baseline IP (`56.10.150.108`) is the **public egress IP of the dedicated audit runner node** used during live verification. It is preserved verbatim so judges can independently verify the report's deterministic SHA-256 digest (`dc15834ad274e6f2af49e518257f3a693a3c9b1418067d565b47b7718541c739`) via `hopproof verify-report docs/sample-audit-report.json`.
- When running new audits from a personal or corporate network, pass `--redact-direct-ip` to mask the direct baseline IP (e.g., `56.10.x.x`) in exported JSON and Markdown reports while still computing real `ipSeparated` verification and a valid SHA-256 digest:
  ```sh
  node packages/cli/dist/cli.js audit --live-nym --redact-direct-ip --samples 3 \
    --out-json report.json --out-md report.md
  ```
