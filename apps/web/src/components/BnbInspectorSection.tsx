import { useState } from 'react';
import {
  DEFAULT_PUBLIC_CANARY_ADDRESS,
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
  const [result, setResult] = useState<BnbInspectionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [walletNotice, setWalletNotice] = useState<string>('');

  async function handleInspect(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (!isValidEvmAddress(address)) {
      setErrorMsg('Enter a valid 42-character 0x EVM address.');
      return;
    }

    setLoading(true);
    try {
      const res = await inspectBnbNetwork({
        guard,
        network,
        address,
        mode
      });
      setResult(res);
      onGuardMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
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

  return (
    <section
      id="inspector"
      className="section-block"
      aria-labelledby="inspector-h2"
    >
      <div className="section-head">
        <div>
          <h2 id="inspector-h2">BNB Testnet and opBNB live RPC inspector</h2>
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
              onChange={() => setMode('mixnet')}
            />
            Nym Mixnet (fail-closed)
          </label>
        </div>

        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? 'Querying RPC...' : 'Query live RPC'}
        </button>
      </form>

      {errorMsg && (
        <div className="notice-bar danger" role="alert">
          {errorMsg}
        </div>
      )}

      {result && result.blockedReason && (
        <div className="notice-bar danger" role="alert">
          <strong>Fail-closed block ({result.provenance}):</strong>{' '}
          {result.blockedReason}
        </div>
      )}

      {result && !result.blockedReason && (
        <div className="metrics-strip">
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
            <span className="metric-value tabular">{result.balanceTbnb} tBNB</span>
            <span className="metric-sub mono">
              {result.address.slice(0, 10)}...{result.address.slice(-6)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
