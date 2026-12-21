import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PUBLIC_CANARY_ADDRESS,
  formatNumberWithCommas,
  inspectBnbNetwork,
  isValidEvmAddress,
  type BnbInspectionResult,
  type ExecutionMode,
  type FailClosedGuard
} from '@hopproof/core';

interface BnbInspectorSectionProps {
  guard: FailClosedGuard;
  onGuardMutated: () => void;
}

interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

type DropInSdk = 'viem' | 'ethers';

const DROP_IN_SNIPPETS: Record<DropInSdk, { label: string; code: string }> = {
  viem: {
    label: 'viem',
    code: [
      "import { createPublicClient, custom } from 'viem';",
      "import { bscTestnet } from 'viem/chains';",
      "import { createGuardedRpcTransport } from '@hopproof/core';",
      'const client = createPublicClient({ chain: bscTestnet, transport: custom(createGuardedRpcTransport()) });',
      'const block = await client.getBlockNumber(); // Fail-closed over Nym Mixnet (0 clearnet fallback)'
    ].join('\n')
  },
  ethers: {
    label: 'ethers v6',
    code: [
      "import { FetchRequest, JsonRpcProvider } from 'ethers';",
      "import { BSC_TESTNET_RPC, createGuardedEthersGetUrl } from '@hopproof/core';",
      'const req = new FetchRequest(BSC_TESTNET_RPC);',
      'req.getUrlFunc = createGuardedEthersGetUrl();',
      'const provider = new JsonRpcProvider(req, 97, { staticNetwork: true }); // Fail-closed over Nym Mixnet'
    ].join('\n')
  }
};

function legacyCopyText(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

export function BnbInspectorSection({
  guard,
  onGuardMutated
}: BnbInspectorSectionProps) {
  const [network, setNetwork] = useState<'bsc-testnet' | 'opbnb-testnet'>(
    'bsc-testnet'
  );
  const [mode, setMode] = useState<ExecutionMode>('baseline_audit');
  const [address, setAddress] = useState<string>(DEFAULT_PUBLIC_CANARY_ADDRESS);
  const [loading, setLoading] = useState(false);
  const [stageText, setStageText] = useState<string>('');
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [result, setResult] = useState<BnbInspectionResult | null>(null);
  const [lastQueryMeta, setLastQueryMeta] = useState<{
    mode: ExecutionMode;
    network: 'bsc-testnet' | 'opbnb-testnet';
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [cancelNotice, setCancelNotice] = useState<string>('');
  const [walletNotice, setWalletNotice] = useState<string>('');
  const [dropInSdk, setDropInSdk] = useState<DropInSdk>('viem');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyStatusText, setCopyStatusText] = useState<string>('');

  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const lastAnnouncementRef = useRef<string>('');

  useEffect(() => {
    if (!loading) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [loading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function handleCopyDropInSnippet() {
    const code = DROP_IN_SNIPPETS[dropInSdk].code;
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        ok = true;
      } else {
        ok = legacyCopyText(code);
      }
    } catch {
      ok = legacyCopyText(code);
    }

    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }

    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastAnnouncementRef.current) {
      message += '\u00A0';
    }
    lastAnnouncementRef.current = message;

    setCopyState(ok ? 'copied' : 'failed');
    setCopyStatusText(message);
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle');
      setCopyStatusText('');
      copyTimerRef.current = null;
    }, 2000);
  }

  function handleCancelQuery() {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setStageText('');
    setCancelNotice('Query cancelled by user (0 clearnet fallback).');
  }

  async function handleInspect(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setCancelNotice('');

    if (!isValidEvmAddress(address)) {
      setResult(null);
      setLastQueryMeta(null);
      setErrorMsg('Enter a valid 42-character 0x EVM address.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setElapsedSec(0);
    setStageText(
      mode === 'mixnet'
        ? 'Probing Nym entry gateway & connecting smolmix tunnel...'
        : `Querying ${network === 'bsc-testnet' ? 'BSC Testnet' : 'opBNB Testnet'} JSON-RPC...`
    );

    try {
      const res = await inspectBnbNetwork({
        guard,
        network,
        address,
        mode,
        signal: controller.signal,
        timeoutMs: mode === 'mixnet' ? 30_000 : 12_000,
        onStage: (stage) => {
          if (!controller.signal.aborted) {
            setStageText(stage);
          }
        }
      });
      if (controller.signal.aborted) return;
      setResult(res);
      setLastQueryMeta({ mode, network });
      onGuardMutated();
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        setCancelNotice('Query cancelled by user (0 clearnet fallback).');
      } else {
        setResult(null);
        setLastQueryMeta(null);
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
        setStageText('');
      }
    }
  }

  async function handleOptionalWalletConnect() {
    setWalletNotice('');
    if (typeof window === 'undefined' || !window.ethereum) {
      setWalletNotice(
        'No EIP-1193 wallet extension detected. No wallet is required to run public BSC Testnet or opBNB Testnet inspections.'
      );
      return;
    }

    try {
      const accounts = (await window.ethereum.request({
        method: 'eth_requestAccounts'
      })) as string[];
      if (accounts && accounts[0] && isValidEvmAddress(accounts[0])) {
        setAddress(accounts[0]);
        setWalletNotice(
          `Connected read-only address ${accounts[0]} (no signatures or gas requested).`
        );
      }
    } catch (err) {
      setWalletNotice(
        err instanceof Error
          ? `Wallet connection cancelled: ${err.message}`
          : 'Wallet connection declined.'
      );
    }
  }

  const isStale = Boolean(
    result &&
      !result.blockedReason &&
      (loading ||
        (lastQueryMeta &&
          (lastQueryMeta.mode !== mode || lastQueryMeta.network !== network)))
  );

  return (
    <section
      id="inspector"
      className="section-block"
      aria-labelledby="inspector-h1"
    >
      <div className="section-head">
        <div>
          <h1 id="inspector-h1" className="panel-title">
            BNB Testnet and opBNB live RPC inspector
          </h1>
          <p className="section-desc">
            Verify live public JSON-RPC reads (<code>eth_chainId</code>,{' '}
            <code>eth_blockNumber</code>, <code>eth_gasPrice</code>,{' '}
            <code>eth_getBalance</code>) with a pre-filled public canary address. Switch
            to Nym Mixnet mode to verify fail-closed enforcement on live reads.
          </p>
        </div>

        <button
          type="button"
          className="btn-secondary"
          onClick={handleOptionalWalletConnect}
        >
          Connect wallet (optional)
        </button>
      </div>

      {walletNotice && <div className="notice-bar">{walletNotice}</div>}

      <form className="inspector-form" onSubmit={handleInspect}>
        <div className="field-group">
          <label htmlFor="bnb-address-input">Public EVM address</label>
          <input
            id="bnb-address-input"
            type="text"
            className="text-input"
            value={address}
            disabled={loading}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="0x000000000000000000000000000000000000dEaD"
            spellCheck={false}
          />
        </div>

        <div
          className="segmented"
          role="radiogroup"
          aria-label="Target BNB testnet"
        >
          <label>
            <input
              type="radio"
              name="inspector-network"
              value="bsc-testnet"
              checked={network === 'bsc-testnet'}
              disabled={loading}
              onChange={() => setNetwork('bsc-testnet')}
            />
            BSC Testnet (97)
          </label>
          <label>
            <input
              type="radio"
              name="inspector-network"
              value="opbnb-testnet"
              checked={network === 'opbnb-testnet'}
              disabled={loading}
              onChange={() => setNetwork('opbnb-testnet')}
            />
            opBNB Testnet (5611)
          </label>
        </div>

        <div
          className="segmented"
          role="radiogroup"
          aria-label="Inspector transport route"
        >
          <label>
            <input
              type="radio"
              name="inspector-mode"
              value="baseline_audit"
              checked={mode === 'baseline_audit'}
              disabled={loading}
              onChange={() => setMode('baseline_audit')}
            />
            Clearnet baseline
          </label>
          <label>
            <input
              type="radio"
              name="inspector-mode"
              value="mixnet"
              checked={mode === 'mixnet'}
              disabled={loading}
              onChange={() => setMode('mixnet')}
            />
            Nym Mixnet (fail-closed)
          </label>
        </div>

        <div className="inline-actions">
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? `Querying RPC (${elapsedSec}s)...` : 'Query live RPC'}
          </button>
          {loading && (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleCancelQuery}
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {loading && (
        <div
          className="notice-bar inspector-progress"
          role="status"
          aria-live="polite"
          data-testid="inspector-progress-bar"
        >
          <div>
            <strong>{stageText}</strong>{' '}
            <span className="mono tabular">({elapsedSec}s elapsed)</span>
          </div>
          {mode === 'mixnet' && (
            <div className="metric-sub">
              In restricted browser networks where <code>wss://:9001</code> is blocked,
              the tunnel will safely fail-closed on timeout with 0 clearnet fallback.
            </div>
          )}
        </div>
      )}

      {cancelNotice && !loading && (
        <div className="notice-bar" role="status" aria-live="polite">
          {cancelNotice}
        </div>
      )}

      {errorMsg && (
        <div className="notice-bar danger" role="alert">
          {errorMsg}
        </div>
      )}

      {result && result.blockedReason && !loading && (
        <div className="notice-bar danger" role="alert">
          <strong>Fail-closed block ({result.provenance}):</strong>{' '}
          {result.blockedReason}
        </div>
      )}

      {result && !result.blockedReason && (
        <div className="inspector-result-wrap">
          {isStale && (
            <div className="stale-banner" data-testid="inspector-stale-badge">
              <span className="status-cell status-warn">Stale (previous route)</span>
              <span className="metric-sub">
                Showing previous {result.provenance} result for {result.network} — does
                not reflect the{' '}
                {loading
                  ? `in-flight ${mode === 'mixnet' ? 'Nym Mixnet' : 'Clearnet'} query`
                  : `selected ${mode === 'mixnet' ? 'Nym Mixnet' : 'Clearnet'} / ${network} configuration`}
                .
              </span>
            </div>
          )}

          <div
            className={`metrics-strip ${isStale ? 'is-stale' : ''}`}
            aria-busy={loading || undefined}
          >
            <div className="metric-cell">
              <span className="metric-label">Chain ID</span>
              <span className="metric-value mono">
                {result.chainIdDecimal} ({result.chainIdHex})
              </span>
              <span className="metric-sub">
                <span
                  className={`status-cell ${result.provenance === 'LIVE_MIXNET' ? 'status-ok' : 'status-warn'}`}
                >
                  {result.provenance}
                </span>
              </span>
            </div>

            <div className="metric-cell">
              <span className="metric-label">Latest block height</span>
              <span className="metric-value tabular">
                {result.blockNumber.toLocaleString()}
              </span>
              <span className="metric-sub">{result.latencyMs} ms total RPC</span>
            </div>

            <div className="metric-cell">
              <span className="metric-label">Gas price</span>
              <span className="metric-value tabular">{result.gasPriceGwei} Gwei</span>
              <span className="metric-sub">{result.network}</span>
            </div>

            <div className="metric-cell">
              <span className="metric-label">Account balance</span>
              <span className="metric-value tabular">
                {formatNumberWithCommas(result.balanceTbnb)} tBNB
              </span>
              <span className="metric-sub mono">
                {result.address.slice(0, 10)}...{result.address.slice(-6)}
              </span>
            </div>
          </div>
        </div>
      )}

      <div
        className="dropin-card"
        data-testid="dropin-guard-card"
        aria-labelledby="dropin-guard-h2"
      >
        <div className="dropin-head">
          <div>
            <h2 id="dropin-guard-h2" className="dropin-title">
              Drop-in RPC guard (5-line integration)
            </h2>
            <p className="dropin-sub">
              Route BNB Chain JSON-RPC reads &amp; raw tx broadcasts through{' '}
              <code>@hopproof/core</code> with strict fail-closed protection (also
              exports <code>createGuardedFetch()</code> for standard Fetch).
            </p>
          </div>

          <div className="dropin-controls">
            <div
              className="segmented"
              role="radiogroup"
              aria-label="Drop-in SDK example"
            >
              {(['viem', 'ethers'] as const).map((sdk) => (
                <label key={sdk}>
                  <input
                    type="radio"
                    name="dropin-sdk"
                    value={sdk}
                    checked={dropInSdk === sdk}
                    onChange={() => {
                      setDropInSdk(sdk);
                      if (copyTimerRef.current !== null) {
                        window.clearTimeout(copyTimerRef.current);
                        copyTimerRef.current = null;
                      }
                      setCopyState('idle');
                      setCopyStatusText('');
                    }}
                  />
                  {DROP_IN_SNIPPETS[sdk].label}
                </label>
              ))}
            </div>

            <span className="copy-control">
              <button
                type="button"
                className="btn-secondary copy-snippet-btn"
                onClick={handleCopyDropInSnippet}
                data-copied={copyState === 'copied' ? '' : undefined}
                data-failed={copyState === 'failed' ? '' : undefined}
                data-testid="copy-dropin-btn"
              >
                {copyState === 'copied' ? (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )}
                <span>Copy snippet</span>
              </button>
              <span
                className={`copy-status-tip ${copyStatusText ? 'is-visible' : ''} ${copyState === 'failed' ? 'is-error' : ''}`}
                role="status"
                aria-live="polite"
                data-testid="copy-dropin-status"
              >
                {copyStatusText}
              </span>
            </span>
          </div>
        </div>

        <pre
          className="snippet-pre"
          tabIndex={0}
          aria-label={`${DROP_IN_SNIPPETS[dropInSdk].label} fail-closed guard code example`}
          data-testid="dropin-snippet-pre"
        >
          <code>{DROP_IN_SNIPPETS[dropInSdk].code}</code>
        </pre>

        <div className="dropin-note">
          <strong>Browser vs. CLI note:</strong> Public HTTPS pages cannot dial plain{' '}
          <code>ws://</code> Nym entry gateways due to browser Mixed Content security
          rules, so HopProof fails closed in restricted browser environments. Use the
          Node CLI (<code>hopproof audit --live-nym</code>) or a <code>wss://</code>{' '}
          gateway for live <code>LIVE_MIXNET</code> proof.
        </div>
      </div>
    </section>
  );
}
