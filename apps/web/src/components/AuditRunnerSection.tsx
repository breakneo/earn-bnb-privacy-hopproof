import { useId, useState } from 'react';
import {
  isValidNymGatewayId,
  isValidNymIprAddress,
  type GatewayPickerReport,
  type NymTlsMode,
  type RoutingAuditReport
} from '@hopproof/core';

interface AuditRunnerSectionProps {
  report: RoutingAuditReport;
  running: boolean;
  probingGateways: boolean;
  retryingMixnet: boolean;
  progressText: string;
  attemptLiveNym: boolean;
  samplesPerFlow: number;
  tlsMode: NymTlsMode;
  preferredGateway: string;
  preferredIpr: string;
  gatewayPickerReport: GatewayPickerReport | null;
  isLiveBrowserRun: boolean;
  browserNymConnected: boolean;
  onToggleLiveNym: (next: boolean) => void;
  onChangeSamples: (samples: number) => void;
  onChangeTlsMode: (mode: NymTlsMode) => void;
  onChangePreferredGateway: (value: string) => void;
  onChangePreferredIpr: (value: string) => void;
  onPinGateway: (identityKey: string, protocol: string, rttMs: number | null) => void;
  onProbeGateways: () => void;
  onRetryMixnet: () => void;
  onRunAudit: () => void;
  onRestoreSnapshot: () => void;
}

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function AuditRunnerSection({
  report,
  running,
  probingGateways,
  retryingMixnet,
  progressText,
  attemptLiveNym,
  samplesPerFlow,
  tlsMode,
  preferredGateway,
  preferredIpr,
  gatewayPickerReport,
  isLiveBrowserRun,
  browserNymConnected,
  onToggleLiveNym,
  onChangeSamples,
  onChangeTlsMode,
  onChangePreferredGateway,
  onChangePreferredIpr,
  onPinGateway,
  onProbeGateways,
  onRetryMixnet,
  onRunAudit,
  onRestoreSnapshot
}: AuditRunnerSectionProps) {
  const { echoIp, environment } = report.payload;
  const gwInputId = useId();
  const gwHelpId = useId();
  const iprInputId = useId();
  const iprHelpId = useId();

  const [gwTouched, setGwTouched] = useState(false);
  const [iprTouched, setIprTouched] = useState(false);

  const gwTrimmed = preferredGateway.trim();
  const iprTrimmed = preferredIpr.trim();
  const gwInvalid = gwTouched && gwTrimmed.length > 0 && !isValidNymGatewayId(gwTrimmed);
  const iprInvalid =
    iprTouched && iprTrimmed.length > 0 && !isValidNymIprAddress(iprTrimmed);

  const busy = running || probingGateways || retryingMixnet;

  const isSnapshotTunnelEvidence =
    !isLiveBrowserRun && !browserNymConnected && environment.nymStatus === 'LIVE_CONNECTED';

  const tunnelBadgeLabel = browserNymConnected
    ? 'LIVE_CONNECTED'
    : isSnapshotTunnelEvidence
      ? 'SNAPSHOT_VERIFIED'
      : environment.nymStatus;

  const mixnetStatusClass = browserNymConnected
    ? 'status-ok'
    : isSnapshotTunnelEvidence
      ? 'status-info'
      : environment.nymStatus === 'LIVE_CONNECTED'
        ? 'status-ok'
        : environment.nymStatus === 'UNAVAILABLE_FAIL_CLOSED'
          ? 'status-warn'
          : 'status-neutral';

  return (
    <section id="audit" className="section-block" aria-labelledby="audit-h1">
      <div className="section-head">
        <div>
          <h1 id="audit-h1" className="panel-title">
            One-click routing audit and Echo IP proof
          </h1>
          <p className="section-desc">
            Run live Echo IP comparison, multi-flow BNB benchmarks, and all 4 fail-closed
            drills directly from the browser without connecting a wallet. Provenance
            labels always separate live Mixnet, clearnet baseline, and unavailable
            gateway states.
          </p>
        </div>

        <div className="inline-actions">
          {isLiveBrowserRun && (
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={onRestoreSnapshot}
            >
              Restore verified CLI snapshot
            </button>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={busy || gwInvalid || iprInvalid}
            onClick={onRunAudit}
          >
            {running ? 'Running audit...' : 'Run live routing audit'}
          </button>
        </div>
      </div>

      <div className="inline-actions">
        <label className="switch-row">
          <input
            type="checkbox"
            {...({ switch: '' } as Record<string, string>)}
            checked={attemptLiveNym}
            disabled={busy}
            onChange={(e) => onToggleLiveNym(e.target.checked)}
          />
          Attempt live @nymproject/mix-fetch gateway tunnel
        </label>

        <div
          className="segmented"
          role="radiogroup"
          aria-label="Benchmark samples per flow"
        >
          {[1, 2, 3].map((n) => (
            <label key={n}>
              <input
                type="radio"
                name="samples-per-flow"
                value={n}
                checked={samplesPerFlow === n}
                disabled={busy}
                onChange={() => onChangeSamples(n)}
              />
              {n} {n === 1 ? 'sample' : 'samples'} / flow
            </label>
          ))}
        </div>
      </div>

      <div className="field-hint">
        Enabling the live browser Mixnet tunnel lazy-loads the Nym WebAssembly client
        (~6.5 MB gzip) on first connect; initial page load downloads zero WASM and makes
        zero third-party requests.
      </div>

      <details className="disclosure-panel">
        <summary className="disclosure-summary">
          Nym gateway picker, IPR pinning &amp; retry controls
        </summary>
        <div className="disclosure-body">
          <fieldset className="compact-fieldset">
            <legend>Entry gateway WebSocket transport</legend>
            <div className="segmented" role="radiogroup" aria-label="Nym gateway TLS mode">
              {(
                [
                  ['auto', 'Auto (WSS → WS local)'],
                  ['wss', 'WSS:9001 only'],
                  ['ws', 'WS:9000 (local/CLI)']
                ] as const
              ).map(([mode, label]) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name="nym-tls-mode"
                    value={mode}
                    checked={tlsMode === mode}
                    disabled={busy}
                    onChange={() => onChangeTlsMode(mode)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="gateway-inputs-grid">
            <div className="field-group">
              <label htmlFor={gwInputId}>Preferred entry gateway (optional)</label>
              <input
                id={gwInputId}
                name="preferredGateway"
                type="text"
                className="text-input"
                value={preferredGateway}
                disabled={busy}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Auto-pick healthiest Nym entry gateway"
                aria-invalid={gwInvalid || undefined}
                aria-describedby={gwHelpId}
                onBlur={() => setGwTouched(true)}
                onChange={(e) => {
                  onChangePreferredGateway(e.target.value);
                  if (gwTouched && isValidNymGatewayId(e.target.value)) {
                    setGwTouched(false);
                  }
                }}
              />
              <span
                id={gwHelpId}
                className={`field-hint ${gwInvalid ? 'field-error' : ''}`}
                role={gwInvalid ? 'alert' : undefined}
              >
                {gwInvalid
                  ? 'Must be a valid Base58 ed25519 identity key (32–50 chars).'
                  : 'Base58 Nym entry gateway identity key (leave empty for auto-pick).'}
              </span>
            </div>

            <div className="field-group">
              <label htmlFor={iprInputId}>Preferred exit IPR address (optional)</label>
              <input
                id={iprInputId}
                name="preferredIpr"
                type="text"
                className="text-input"
                value={preferredIpr}
                disabled={busy}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Auto-discover v1.46+ Nym IPR"
                aria-invalid={iprInvalid || undefined}
                aria-describedby={iprHelpId}
                onBlur={() => setIprTouched(true)}
                onChange={(e) => {
                  onChangePreferredIpr(e.target.value);
                  if (iprTouched && isValidNymIprAddress(e.target.value)) {
                    setIprTouched(false);
                  }
                }}
              />
              <span
                id={iprHelpId}
                className={`field-hint ${iprInvalid ? 'field-error' : ''}`}
                role={iprInvalid ? 'alert' : undefined}
              >
                {iprInvalid
                  ? 'Expected Nym address format: <client>.<enc>@<gateway>.'
                  : 'Optional <client>.<enc>@<gateway> Nym IPR address.'}
              </span>
            </div>
          </div>

          <div className="inline-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={onProbeGateways}
            >
              {probingGateways ? 'Probing Nym directory...' : 'Probe Nym gateways'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy || gwInvalid || iprInvalid}
              onClick={onRetryMixnet}
            >
              {retryingMixnet ? 'Reconnecting tunnel...' : 'Retry Mixnet tunnel'}
            </button>
            {(preferredGateway || preferredIpr) && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => {
                  onChangePreferredGateway('');
                  onChangePreferredIpr('');
                  setGwTouched(false);
                  setIprTouched(false);
                }}
              >
                Reset to auto
              </button>
            )}
          </div>

          {gatewayPickerReport && (
            <div className="gateway-probe-results" aria-live="polite">
              <div className="metric-sub">
                Directory: <strong>{gatewayPickerReport.totalDirectoryNodes}</strong> nodes ·
                Probed: <strong>{gatewayPickerReport.probedCount}</strong> · WSS OK:{' '}
                <strong>{gatewayPickerReport.wssReachableCount}</strong> · WS OK:{' '}
                <strong>{gatewayPickerReport.wsReachableCount}</strong>
              </div>
              <div className="metric-sub">{gatewayPickerReport.diagnosticNote}</div>
              {gatewayPickerReport.candidates.some((c) => c.reachable) && (
                <div className="gateway-chip-row">
                  {gatewayPickerReport.candidates
                    .filter((c) => c.reachable)
                    .slice(0, 4)
                    .map((c) => (
                      <button
                        key={c.identityKey}
                        type="button"
                        className="btn-secondary mono"
                        disabled={busy}
                        onClick={() => onPinGateway(c.identityKey, c.protocol, c.rttMs)}
                        title={`Pin ${c.identityKey} (${c.protocol.toUpperCase()} ${c.rttMs}ms)`}
                      >
                        Pin {c.identityKey.slice(0, 10)}… ({c.protocol.toUpperCase()}{' '}
                        {c.rttMs}ms)
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </details>

      {progressText &&
        progressText !== gatewayPickerReport?.diagnosticNote && (
          <div className="notice-bar" role="status" aria-live="polite">
            {progressText}
          </div>
        )}

      <div className="metrics-strip">
        <div className="metric-cell">
          <span className="metric-label">Direct clearnet baseline IP</span>
          <span className="metric-value mono">{echoIp.directIp ?? 'Unavailable'}</span>
          <span className="metric-sub">
            <span className="status-cell status-warn">{echoIp.directProvenance}</span>{' '}
            {echoIp.directLatencyMs !== null ? `${echoIp.directLatencyMs} ms` : ''}
          </span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Nym Mixnet exit IP</span>
          <span className="metric-value mono">
            {echoIp.mixnetExitIp ?? 'Blocked (fail-closed)'}
          </span>
          <span className="metric-sub">
            <span
              className={`status-cell ${echoIp.mixnetProvenance === 'LIVE_MIXNET' ? 'status-ok' : 'status-danger'}`}
            >
              {echoIp.mixnetProvenance}
            </span>{' '}
            {echoIp.mixnetLatencyMs !== null ? `${echoIp.mixnetLatencyMs} ms` : ''}
            {echoIp.ipSeparated === true ? ' · IP Separated' : ''}
          </span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Nym SDK tunnel status</span>
          <span className="metric-value">
            <span
              className={`status-cell ${mixnetStatusClass}`}
              data-testid="audit-tunnel-status-badge"
            >
              {tunnelBadgeLabel}
            </span>
          </span>
          <span className="metric-sub mono">
            {isSnapshotTunnelEvidence ? 'CLI snapshot · ' : ''}
            {environment.nymSdkPackage}
            {environment.nymTransportMode ? ` · ${environment.nymTransportMode}` : ''}
            {environment.nymGateway ? ` · ${environment.nymGateway.slice(0, 10)}…` : ''}
          </span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Audit source</span>
          <span className="metric-value">
            {isLiveBrowserRun ? 'Live browser run' : 'Verified CLI snapshot'}
          </span>
          <span className="metric-sub mono">
            {formatUtcTimestamp(report.payload.generatedAt)}
          </span>
        </div>
      </div>

      <div className={`notice-bar ${echoIp.ipSeparated === true ? 'ok' : ''}`}>
        <strong>Evidence note:</strong> {echoIp.note}
      </div>
    </section>
  );
}
