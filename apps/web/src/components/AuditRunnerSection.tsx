import type { RoutingAuditReport } from '@hopproof/core';

interface AuditRunnerSectionProps {
  report: RoutingAuditReport;
  running: boolean;
  progressText: string;
  attemptLiveNym: boolean;
  samplesPerFlow: number;
  isLiveBrowserRun: boolean;
  onToggleLiveNym: (next: boolean) => void;
  onChangeSamples: (samples: number) => void;
  onRunAudit: () => void;
}

export function AuditRunnerSection({
  report,
  running,
  progressText,
  attemptLiveNym,
  samplesPerFlow,
  isLiveBrowserRun,
  onToggleLiveNym,
  onChangeSamples,
  onRunAudit
}: AuditRunnerSectionProps) {
  const { echoIp, environment } = report.payload;

  const mixnetStatusClass =
    environment.nymStatus === 'LIVE_CONNECTED'
      ? 'status-ok'
      : environment.nymStatus === 'UNAVAILABLE_FAIL_CLOSED'
        ? 'status-warn'
        : 'status-neutral';

  return (
    <section id="audit" className="section-block" aria-labelledby="audit-h2">
      <div className="section-head">
        <div>
          <h2 id="audit-h2">One-click routing audit and Echo IP proof</h2>
          <p className="section-desc">
            Run live Echo IP comparison, multi-flow BNB benchmarks, and all 4 fail-closed
            drills directly from the browser without connecting a wallet. Provenance
            labels always separate live Mixnet, clearnet baseline, and unavailable
            gateway states.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          disabled={running}
          onClick={onRunAudit}
        >
          {running ? 'Running audit...' : 'Run live routing audit'}
        </button>
      </div>

      <div className="inline-actions">
        <label className="switch-row">
          <input
            type="checkbox"
            {...({ switch: '' } as Record<string, string>)}
            checked={attemptLiveNym}
            disabled={running}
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
                disabled={running}
                onChange={() => onChangeSamples(n)}
              />
              {n} {n === 1 ? 'sample' : 'samples'} / flow
            </label>
          ))}
        </div>
      </div>

      {progressText && (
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
          </span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Nym SDK tunnel status</span>
          <span className="metric-value">
            <span className={`status-cell ${mixnetStatusClass}`}>
              {environment.nymStatus}
            </span>
          </span>
          <span className="metric-sub mono">{environment.nymSdkPackage}</span>
        </div>

        <div className="metric-cell">
          <span className="metric-label">Audit source</span>
          <span className="metric-value">
            {isLiveBrowserRun ? 'Live browser run' : 'Verified CLI snapshot'}
          </span>
          <span className="metric-sub mono">
            {new Date(report.payload.generatedAt).toLocaleString()}
          </span>
        </div>
      </div>

      <div className="notice-bar">
        <strong>Evidence note:</strong> {echoIp.note}
      </div>
    </section>
  );
}
