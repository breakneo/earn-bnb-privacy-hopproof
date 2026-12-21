import {
  FLOW_REGISTRY,
  type CircuitState,
  type RoutingAuditReport
} from '@hopproof/core';
import type { WorkspaceTabId } from './HeaderBar';

export type TopologyMode =
  | 'live_connected'
  | 'snapshot_verified'
  | 'fail_closed_standby';

interface OverviewSectionProps {
  report: RoutingAuditReport;
  reportVerified: boolean | null;
  circuitState: CircuitState;
  topologyMode: TopologyMode;
  snapshotMeta: string;
  isLiveBrowserRun: boolean;
  blockedCount: number;
  clearnetLeakCount: number;
  sessionDrillsPassed: number;
  onSelectTab: (tab: WorkspaceTabId) => void;
}

export function OverviewSection({
  report,
  reportVerified,
  circuitState,
  topologyMode,
  snapshotMeta,
  isLiveBrowserRun,
  blockedCount,
  clearnetLeakCount,
  sessionDrillsPassed,
  onSelectTab
}: OverviewSectionProps) {
  const { echoIp, failClosedVerification, latencyBenchmarks } = report.payload;
  const snapshotDrillsPassed = failClosedVerification.drills.filter(
    (d) => d.blocked
  ).length;
  const mixnetFlowCount = FLOW_REGISTRY.filter(
    (f) => f.policy === 'MIXNET_REQUIRED'
  ).length;

  const isLiveBrowser = topologyMode === 'live_connected';
  const isSnapshot = topologyMode === 'snapshot_verified';

  const guardStroke =
    circuitState === 'CIRCUIT_OPEN_FAIL_CLOSED'
      ? 'var(--danger-border)'
      : circuitState === 'DEGRADED_RETRYING'
        ? 'var(--warn-border)'
        : 'var(--accent)';

  const guardNodeLabel =
    circuitState !== 'MIXNET_HEALTHY'
      ? circuitState
      : isLiveBrowser
        ? 'MIXNET_HEALTHY'
        : 'GUARD_READY';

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
    <div className="overview-shell">
      <div className="overview-hero">
        <div className="overview-hero-copy">
          <h1 className="workspace-title">
            Fail-closed Nym Mixnet audit console for BNB Chain
          </h1>
          <p className="workspace-lead">
            Inspect classified RPC and storage flows across BSC Testnet, opBNB Testnet,
            and BNB Greenfield, verify zero-leak bypass protection, and export SHA-256
            routing reports with zero wallet setup.
          </p>
        </div>

        <div className="hero-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onSelectTab('audit')}
          >
            Run live audit
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onSelectTab('chaos')}
          >
            Try chaos drills
          </button>
        </div>
      </div>

      <div className="metrics-strip overview-kpis" aria-label="Key audit status metrics">
        <div className="metric-cell">
          <span className="metric-label">Echo IP separation</span>
          <span className="metric-value mono-compact">
            {echoIp.directIp ?? 'N/A'} → {echoIp.mixnetExitIp ?? 'Blocked'}
          </span>
          <span className="metric-sub">
            <span
              className={`status-cell ${echoIp.ipSeparated ? 'status-ok' : 'status-warn'}`}
            >
              {echoIp.ipSeparated ? 'IP Separated' : echoIp.mixnetProvenance}
            </span>{' '}
            {isLiveBrowserRun ? 'Live browser' : 'CLI snapshot'}
          </span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Fail-closed protection</span>
          <span className="metric-value tabular">
            <span
              className={`status-cell ${clearnetLeakCount === 0 ? 'status-ok' : 'status-danger'}`}
            >
              {clearnetLeakCount} clearnet leaks
            </span>
          </span>
          <span className="metric-sub">
            {blockedCount > 0
              ? `${blockedCount} session requests blocked · ${sessionDrillsPassed}/4 drills run`
              : `Snapshot evidence: ${snapshotDrillsPassed}/4 fault drills passed`}
          </span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Classified policy matrix</span>
          <span className="metric-value tabular">{FLOW_REGISTRY.length} network flows</span>
          <span className="metric-sub">
            {mixnetFlowCount} MIXNET_REQUIRED · 1 baseline · 1 blocked trap
          </span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Signed audit integrity</span>
          <span className="metric-value mono-compact">
            {report.integrity.sha256.slice(0, 14)}…
          </span>
          <span className="metric-sub">
            <span
              className={`status-cell ${reportVerified ? 'status-ok' : 'status-neutral'}`}
            >
              {reportVerified ? 'SHA-256 Verified' : 'Verifying…'}
            </span>{' '}
            {latencyBenchmarks.length} flow benchmarks
          </span>
        </div>
      </div>

      <div className="overview-grid">
        <section className="section-block overview-topology" aria-labelledby="topology-h2">
          <div className="section-head compact-head">
            <div>
              <h2 id="topology-h2">Traffic routing topology</h2>
              <p className="section-desc">
                Every outbound RPC, Greenfield metadata, and Echo IP request passes
                through the Fail-Closed Guard before leaving the client.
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
                    Browser Nym tunnel not connected yet — displaying SHA-256 verified CLI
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
                data-testid="topology-guard-label"
              >
                {guardNodeLabel}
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
                <div
                  className="topo-node-mono"
                  data-testid="topology-guard-label-mobile"
                >
                  {guardNodeLabel}
                </div>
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
        </section>

        <section className="section-block overview-modules" aria-labelledby="modules-h2">
          <div className="section-head compact-head">
            <div>
              <h2 id="modules-h2">Workbench modules</h2>
              <p className="section-desc">
                Switch views directly with persistent session state.
              </p>
            </div>
          </div>

          <div className="module-list">
            <button
              type="button"
              className="module-jump-btn"
              onClick={() => onSelectTab('policy')}
            >
              <div>
                <div className="module-jump-title">Policy Matrix</div>
                <div className="module-jump-sub">
                  11 classified BSC, opBNB &amp; Greenfield flows
                </div>
              </div>
              <span className="module-jump-arrow" aria-hidden="true">
                →
              </span>
            </button>

            <button
              type="button"
              className="module-jump-btn"
              onClick={() => onSelectTab('audit')}
            >
              <div>
                <div className="module-jump-title">Run Audit</div>
                <div className="module-jump-sub">
                  Echo IP proof, gateway picker &amp; live tunnel controls
                </div>
              </div>
              <span className="module-jump-arrow" aria-hidden="true">
                →
              </span>
            </button>

            <button
              type="button"
              className="module-jump-btn"
              onClick={() => onSelectTab('chaos')}
            >
              <div>
                <div className="module-jump-title">Chaos Drills</div>
                <div className="module-jump-sub">
                  {sessionDrillsPassed > 0
                    ? `${sessionDrillsPassed}/4 run · ${blockedCount} blocked · 0 leaks`
                    : 'Inject 4 fault scenarios against raw tx broadcast'}
                </div>
              </div>
              <span className="module-jump-arrow" aria-hidden="true">
                →
              </span>
            </button>

            <button
              type="button"
              className="module-jump-btn"
              onClick={() => onSelectTab('report')}
            >
              <div>
                <div className="module-jump-title">Latency &amp; Report</div>
                <div className="module-jump-sub">
                  {latencyBenchmarks.length} flow benchmarks · Markdown &amp; SHA-256 JSON
                </div>
              </div>
              <span className="module-jump-arrow" aria-hidden="true">
                →
              </span>
            </button>

            <button
              type="button"
              className="module-jump-btn"
              onClick={() => onSelectTab('inspector')}
            >
              <div>
                <div className="module-jump-title">BNB Inspector</div>
                <div className="module-jump-sub">
                  Live BSC (97) &amp; opBNB (5611) JSON-RPC queries
                </div>
              </div>
              <span className="module-jump-arrow" aria-hidden="true">
                →
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
