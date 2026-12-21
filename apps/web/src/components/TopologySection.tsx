import { useMemo, useState } from 'react';
import {
  FLOW_REGISTRY,
  type CircuitState,
  type NetworkDomain
} from '@hopproof/core';

export type TopologyMode =
  | 'live_connected'
  | 'snapshot_verified'
  | 'fail_closed_standby';

interface TopologySectionProps {
  circuitState: CircuitState;
  topologyMode: TopologyMode;
  snapshotMeta: string;
}

type DomainFilter = 'all' | NetworkDomain;

const FILTER_OPTIONS: { value: DomainFilter; label: string }[] = [
  { value: 'all', label: 'All flows (11)' },
  { value: 'bsc-testnet', label: 'BSC Testnet' },
  { value: 'opbnb-testnet', label: 'opBNB Testnet' },
  { value: 'greenfield-testnet', label: 'Greenfield' },
  { value: 'verification', label: 'Echo IP' },
  { value: 'policy-trap', label: 'Policy trap' }
];

export function TopologySection({
  circuitState,
  topologyMode,
  snapshotMeta
}: TopologySectionProps) {
  const [filter, setFilter] = useState<DomainFilter>('all');

  const visibleFlows = useMemo(() => {
    if (filter === 'all') return FLOW_REGISTRY;
    return FLOW_REGISTRY.filter((f) => f.domain === filter);
  }, [filter]);

  const guardStroke =
    circuitState === 'CIRCUIT_OPEN_FAIL_CLOSED'
      ? 'var(--danger-border)'
      : circuitState === 'DEGRADED_RETRYING'
        ? 'var(--warn-border)'
        : 'var(--accent)';

  const isLiveBrowser = topologyMode === 'live_connected';
  const isSnapshot = topologyMode === 'snapshot_verified';

  const mixnetStroke = isLiveBrowser
    ? 'var(--ok-border)'
    : isSnapshot
      ? 'var(--accent)'
      : circuitState === 'CIRCUIT_OPEN_FAIL_CLOSED'
        ? 'var(--danger-border)'
        : 'var(--warn-border)';

  const mixnetStatusFill = isLiveBrowser
    ? 'var(--ok-ink)'
    : isSnapshot
      ? 'var(--accent)'
      : 'var(--warn-ink)';

  const mixnetStatusText = isLiveBrowser
    ? 'LIVE_CONNECTED (browser)'
    : isSnapshot
      ? `Snapshot verified (CLI · ${snapshotMeta.split(' · ')[1] ?? 'ws-9000'})`
      : 'Fail-closed standby';

  return (
    <section id="topology" className="section-block" aria-labelledby="topology-h2">
      <div className="section-head">
        <div>
          <h2 id="topology-h2">Traffic routing topology and policy matrix</h2>
          <p className="section-desc">
            Every outbound RPC, Greenfield metadata, and Echo IP request is classified
            before leaving the client. Unregistered calls and unauthorized clearnet
            fallbacks are blocked at the Fail-Closed Guard.
          </p>
        </div>
      </div>

      <div className="topology-stage" aria-label="HopProof routing path diagram">
        <div className="topology-banner" data-testid="topology-provenance-banner">
          {isLiveBrowser ? (
            <>
              <span className="status-cell status-ok">LIVE_CONNECTED (browser)</span>
              <span className="metric-sub">
                Live browser <code>@nymproject/mix-fetch</code> tunnel is active.
              </span>
            </>
          ) : isSnapshot ? (
            <>
              <span className="status-cell status-neutral">
                Viewing verified CLI snapshot ({snapshotMeta})
              </span>
              <span className="metric-sub">
                Browser Nym tunnel is not connected yet — displaying SHA-256 verified CLI
                evidence.
              </span>
            </>
          ) : (
            <>
              <span className="status-cell status-warn">Fail-closed standby</span>
              <span className="metric-sub">
                Browser Mixnet tunnel unavailable; <code>MIXNET_REQUIRED</code> flows
                hard-block with 0 clearnet fallback.
              </span>
            </>
          )}
        </div>

        {/* Desktop horizontal SVG topology (>768px) */}
        <svg
          className="topology-svg"
          viewBox="0 0 920 226"
          role="img"
          aria-label="Client requests route through HopProof Fail-Closed Guard to Nym Mixnet Gateways and then to BSC Testnet, opBNB Testnet, and BNB Greenfield Testnet"
        >
          <defs>
            <marker
              id="arrow-primary"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)" />
            </marker>
            <marker
              id="arrow-muted"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-muted)" />
            </marker>
          </defs>

          {/* Node 1: Client / Browser / CLI */}
          <rect
            x="16"
            y="52"
            width="165"
            height="86"
            rx="8"
            fill="var(--bg-surface)"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
          />
          <text
            x="30"
            y="82"
            fill="var(--ink-primary)"
            fontSize="13.5"
            fontWeight="600"
          >
            dApp Client / CLI
          </text>
          <text x="30" y="102" fill="var(--ink-muted)" fontSize="12">
            Zero-wallet audit &amp;
          </text>
          <text x="30" y="119" fill="var(--ink-muted)" fontSize="12">
            optional EIP-1193 RPC
          </text>

          {/* Arrow 1 -> 2 */}
          <line
            x1="181"
            y1="95"
            x2="232"
            y2="95"
            stroke="var(--accent)"
            strokeWidth="2"
            markerEnd="url(#arrow-primary)"
          />

          {/* Node 2: Fail-Closed Guard */}
          <rect
            x="240"
            y="36"
            width="206"
            height="118"
            rx="8"
            fill="var(--bg-surface)"
            stroke={guardStroke}
            strokeWidth="2"
          />
          <text
            x="255"
            y="64"
            fill="var(--ink-primary)"
            fontSize="13.5"
            fontWeight="700"
          >
            HopProof Guard
          </text>
          <text
            x="255"
            y="86"
            fill="var(--ink-secondary)"
            fontSize="11.5"
            fontFamily="var(--font-mono)"
          >
            {circuitState}
          </text>
          <text x="255" y="109" fill="var(--ink-muted)" fontSize="12">
            9 MIXNET_REQUIRED flows
          </text>
          <text x="255" y="128" fill="var(--ink-muted)" fontSize="12">
            0 silent clearnet fallbacks
          </text>

          {/* Arrow 2 -> 3 (Mixnet Path) */}
          <line
            x1="446"
            y1="78"
            x2="492"
            y2="78"
            stroke={mixnetStroke}
            strokeWidth="2"
            strokeDasharray={isLiveBrowser ? undefined : '5 4'}
            markerEnd="url(#arrow-primary)"
          />

          {/* Node 3: Nym Mixnet */}
          <rect
            x="500"
            y="26"
            width="208"
            height="100"
            rx="8"
            fill="var(--bg-surface)"
            stroke={mixnetStroke}
            strokeWidth="1.75"
            strokeDasharray={isSnapshot ? '5 3' : undefined}
          />
          <text
            x="512"
            y="54"
            fill="var(--ink-primary)"
            fontSize="13.5"
            fontWeight="650"
          >
            Nym Mixnet
          </text>
          <text
            x="512"
            y="74"
            fill="var(--ink-muted)"
            fontSize="11.5"
            fontFamily="var(--font-mono)"
          >
            @nymproject/mix-fetch
          </text>
          <text x="512" y="95" fill="var(--ink-muted)" fontSize="12">
            3-hop Sphinx routing
          </text>
          <text
            x="512"
            y="113"
            fill={mixnetStatusFill}
            fontSize="10.8"
            fontWeight="600"
          >
            {mixnetStatusText}
          </text>

          {/* Isolated Audit Baseline Control Lane */}
          <path
            d="M 343 154 L 343 200 L 742 200"
            fill="none"
            stroke="var(--ink-muted)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            markerEnd="url(#arrow-muted)"
          />
          <text
            x="356"
            y="191"
            fill="var(--ink-muted)"
            fontSize="11.5"
            fontFamily="var(--font-mono)"
          >
            Audit control only (public canary / Echo baseline)
          </text>

          {/* Fan-out Arrows 3 -> Targets */}
          <path
            d="M 708 64 L 742 42"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.5"
            markerEnd="url(#arrow-primary)"
          />
          <path
            d="M 708 78 L 742 96"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.5"
            markerEnd="url(#arrow-primary)"
          />
          <path
            d="M 708 94 L 742 146"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.5"
            markerEnd="url(#arrow-primary)"
          />

          {/* Target 1: BSC Testnet */}
          <rect
            x="750"
            y="18"
            width="154"
            height="42"
            rx="6"
            fill="var(--bg-surface)"
            stroke="var(--border-strong)"
            strokeWidth="1.25"
          />
          <text
            x="762"
            y="36"
            fill="var(--ink-primary)"
            fontSize="12.5"
            fontWeight="600"
          >
            BSC Testnet (97)
          </text>
          <text x="762" y="51" fill="var(--ink-muted)" fontSize="11">
            RPC read &amp; raw tx
          </text>

          {/* Target 2: opBNB Testnet */}
          <rect
            x="750"
            y="72"
            width="154"
            height="42"
            rx="6"
            fill="var(--bg-surface)"
            stroke="var(--border-strong)"
            strokeWidth="1.25"
          />
          <text
            x="762"
            y="90"
            fill="var(--ink-primary)"
            fontSize="12.5"
            fontWeight="600"
          >
            opBNB Testnet (5611)
          </text>
          <text x="762" y="105" fill="var(--ink-muted)" fontSize="11">
            L2 state &amp; balance
          </text>

          {/* Target 3: Greenfield Testnet */}
          <rect
            x="750"
            y="126"
            width="154"
            height="42"
            rx="6"
            fill="var(--bg-surface)"
            stroke="var(--border-strong)"
            strokeWidth="1.25"
          />
          <text
            x="762"
            y="144"
            fill="var(--ink-primary)"
            fontSize="12.5"
            fontWeight="600"
          >
            BNB Greenfield
          </text>
          <text x="762" y="159" fill="var(--ink-muted)" fontSize="11">
            LCD params &amp; SP status
          </text>
        </svg>

        {/* Mobile responsive vertical flow (<=768px, zero clipping) */}
        <div
          className="topology-mobile"
          role="list"
          aria-label="HopProof routing path steps"
        >
          <div className="topo-node" role="listitem">
            <div className="topo-node-title">1. dApp Client / CLI</div>
            <div className="topo-node-sub">
              Zero-wallet audit &amp; optional EIP-1193 RPC
            </div>
          </div>

          <div className="topo-arrow" aria-hidden="true">
            ↓
          </div>

          <div
            className={`topo-node topo-node-guard ${
              circuitState === 'CIRCUIT_OPEN_FAIL_CLOSED'
                ? 'is-danger'
                : circuitState === 'DEGRADED_RETRYING'
                  ? 'is-warn'
                  : 'is-accent'
            }`}
            role="listitem"
          >
            <div className="topo-node-title">2. HopProof Guard</div>
            <div className="topo-node-mono">{circuitState}</div>
            <div className="topo-node-sub">
              9 MIXNET_REQUIRED flows · 0 silent clearnet fallbacks
            </div>
          </div>

          <div className="topo-arrow" aria-hidden="true">
            ↓
          </div>

          <div
            className={`topo-node topo-node-mixnet ${
              isLiveBrowser ? 'is-ok' : isSnapshot ? 'is-snapshot' : 'is-warn'
            }`}
            role="listitem"
          >
            <div className="topo-node-title">3. Nym Mixnet</div>
            <div className="topo-node-mono">@nymproject/mix-fetch</div>
            <div className="topo-node-sub">3-hop Sphinx routing</div>
            <div className="topo-node-status">{mixnetStatusText}</div>
          </div>

          <div className="topo-arrow" aria-hidden="true">
            ↓
          </div>

          <div className="topo-targets" role="listitem">
            <div className="topo-target-card">
              <div className="topo-node-title">BSC Testnet (97)</div>
              <div className="topo-node-sub">RPC read &amp; raw tx</div>
            </div>
            <div className="topo-target-card">
              <div className="topo-node-title">opBNB Testnet (5611)</div>
              <div className="topo-node-sub">L2 state &amp; balance</div>
            </div>
            <div className="topo-target-card">
              <div className="topo-node-title">BNB Greenfield</div>
              <div className="topo-node-sub">LCD params &amp; SP status</div>
            </div>
          </div>

          <div className="topo-audit-lane" role="listitem">
            <span className="mono">
              Audit control only (public canary / Echo baseline)
            </span>
          </div>
        </div>
      </div>

      <div className="section-head">
        <div
          className="segmented"
          role="radiogroup"
          aria-label="Filter flows by network domain"
        >
          {FILTER_OPTIONS.map((opt) => (
            <label key={opt.value}>
              <input
                type="radio"
                name="domain-filter"
                value={opt.value}
                checked={filter === opt.value}
                onChange={() => setFilter(opt.value)}
              />
              {opt.label}
            </label>
          ))}
        </div>
      </div>

      <div
        className="table-wrapper"
        tabIndex={0}
        role="region"
        aria-labelledby="flow-matrix-caption"
      >
        <table className="data-table">
          <caption id="flow-matrix-caption">
            HopProof classified network flows and routing policies
          </caption>
          <colgroup>
            <col className="col-flow" />
            <col className="col-network" />
            <col className="col-op" />
            <col className="col-policy" />
            <col className="col-sensitivity" />
            <col className="col-endpoint" />
          </colgroup>
          <thead>
            <tr>
              <th>Flow ID</th>
              <th>Network</th>
              <th>Operation</th>
              <th>Route policy</th>
              <th>Sensitivity</th>
              <th>Endpoint &amp; exception rationale</th>
            </tr>
          </thead>
          <tbody>
            {visibleFlows.map((flow) => {
              const policyClass =
                flow.policy === 'MIXNET_REQUIRED'
                  ? 'status-ok'
                  : flow.policy === 'BLOCKED_BY_POLICY'
                    ? 'status-danger'
                    : 'status-warn';
              return (
                <tr key={flow.id}>
                  <th scope="row" className="mono flow-id-cell">
                    {flow.id}
                  </th>
                  <td data-label="Network" className="mono network-cell">
                    {flow.domain}
                  </td>
                  <td data-label="Operation" className="mono op-cell">
                    {flow.rpcMethod
                      ? `${flow.method} ${flow.rpcMethod}`
                      : flow.method}
                  </td>
                  <td data-label="Route policy" className="policy-cell">
                    <span className={`status-cell ${policyClass}`}>
                      {flow.policy}
                    </span>
                  </td>
                  <td data-label="Sensitivity">{flow.sensitivity}</td>
                  <td data-label="Endpoint & exception" className="endpoint-rationale-cell">
                    <div className="mono endpoint-cell" title={flow.endpoint}>
                      {flow.endpoint}
                    </div>
                    <div className="metric-sub rationale-text">{flow.exceptionReason}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
