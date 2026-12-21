import { useMemo, useRef, useState } from 'react';
import {
  renderRoutingReportMarkdown,
  type RoutingAuditReport
} from '@hopproof/core';

interface LatencyReportSectionProps {
  report: RoutingAuditReport;
  verified: boolean | null;
}

type ScaleMode = 'log' | 'linear';

function formatTickMs(ms: number): string {
  if (ms === 0) return '0ms';
  if (ms >= 1000) {
    const s = ms / 1000;
    return Number.isInteger(s) ? `${s}s` : `${s.toFixed(1)}s`;
  }
  return `${ms}ms`;
}

export function LatencyReportSection({ report, verified }: LatencyReportSectionProps) {
  const [activeTab, setActiveTab] = useState<'markdown' | 'json'>('markdown');
  const [wrapLines, setWrapLines] = useState(true);
  const [scaleMode, setScaleMode] = useState<ScaleMode>('log');
  const [copyFeedback, setCopyFeedback] = useState<string>('');
  const mdTabRef = useRef<HTMLButtonElement | null>(null);
  const jsonTabRef = useRef<HTMLButtonElement | null>(null);

  const benchmarks = report.payload.latencyBenchmarks;

  const scaleMax = useMemo(() => {
    const rawMax = Math.max(
      400,
      ...benchmarks.map((b) => Math.max(b.p95Ms, b.p50Ms, 100))
    );
    if (rawMax <= 2000) return Math.ceil(rawMax / 500) * 500;
    if (rawMax <= 20000) return Math.ceil(rawMax / 5000) * 5000;
    return Math.ceil(rawMax / 10000) * 10000;
  }, [benchmarks]);

  const toPct = (ms: number): number => {
    if (ms <= 0) return 0;
    if (scaleMode === 'log') {
      return Math.min(100, (Math.log10(ms + 1) / Math.log10(scaleMax + 1)) * 100);
    }
    return Math.min(100, (ms / scaleMax) * 100);
  };

  const axisTicks = useMemo(() => {
    if (scaleMode === 'log') {
      const candidates = [0, 50, 200, 1000, 5000, scaleMax];
      const filtered = candidates.filter((v) => v <= scaleMax);
      return Array.from(new Set(filtered)).sort((a, b) => a - b);
    }
    return [
      0,
      Math.round(scaleMax * 0.25),
      Math.round(scaleMax * 0.5),
      Math.round(scaleMax * 0.75),
      scaleMax
    ];
  }, [scaleMode, scaleMax]);

  const hasColdOutlier = useMemo(
    () => benchmarks.some((b) => b.p95Ms >= 10_000 && b.p95Ms >= b.p50Ms * 4),
    [benchmarks]
  );

  const markdownText = useMemo(
    () => renderRoutingReportMarkdown(report),
    [report]
  );
  const jsonText = useMemo(() => JSON.stringify(report, null, 2), [report]);

  function handleFormatKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = activeTab === 'markdown' ? 'json' : 'markdown';
      setActiveTab(next);
      (next === 'markdown' ? mdTabRef : jsonTabRef).current?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveTab('markdown');
      mdTabRef.current?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveTab('json');
      jsonTabRef.current?.focus();
    }
  }

  async function handleCopy() {
    const text = activeTab === 'markdown' ? markdownText : jsonText;
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(
        activeTab === 'markdown' ? 'Copied Markdown report' : 'Copied JSON report'
      );
      setTimeout(() => setCopyFeedback(''), 2500);
    } catch {
      setCopyFeedback('Clipboard unavailable in this browser context');
    }
  }

  function handleDownload(format: 'md' | 'json') {
    const content = format === 'md' ? markdownText : jsonText;
    const mime =
      format === 'md'
        ? 'text/markdown;charset=utf-8'
        : 'application/json;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hopproof-routing-audit-${report.integrity.sha256.slice(0, 10)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      id="report"
      className="section-block section-fill"
      aria-labelledby="report-h1"
    >
      <div className="section-head">
        <div>
          <h1 id="report-h1" className="panel-title">
            Multi-flow latency comparison and verifiable report
          </h1>
          <p className="section-desc">
            P50 (solid bar) and P95 (tinted span) latency across BSC Testnet, opBNB
            Testnet, and BNB Greenfield Testnet flows, packaged with a deterministic
            SHA-256 integrity digest for local CLI verification.
          </p>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => handleDownload('md')}
          >
            Download Markdown
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => handleDownload('json')}
          >
            Download JSON
          </button>
          <button type="button" className="btn-secondary" onClick={handleCopy}>
            {copyFeedback || 'Copy active view'}
          </button>
        </div>
      </div>

      <div className={`notice-bar ${verified ? 'ok' : ''}`}>
        <strong>SHA-256 Integrity ({verified ? 'Verified locally' : 'Checking'}):</strong>{' '}
        <code className="mono">{report.integrity.sha256}</code> (
        {report.integrity.canonicalBytes} canonical bytes). Verify offline via{' '}
        <code className="mono">hopproof verify-report &lt;report.json&gt;</code>.
      </div>

      <div className="report-split">
        <div
          className="report-chart-pane"
          tabIndex={0}
          role="region"
          aria-label="Multi-flow latency comparison chart"
        >
          <div className="chart-toolbar">
            <div className="chart-legend" aria-label="Latency chart legend">
              <span className="legend-item">
                <span className="legend-swatch swatch-clearnet" aria-hidden="true" />
                Clearnet P50
              </span>
              <span className="legend-item">
                <span className="legend-swatch swatch-mixnet" aria-hidden="true" />
                Nym Mixnet P50
              </span>
              <span className="legend-item">
                <span className="legend-swatch swatch-p95" aria-hidden="true" />
                P95 tail span
              </span>
            </div>

            <div
              className="segmented"
              role="radiogroup"
              aria-label="Latency chart axis scale"
            >
              <label>
                <input
                  type="radio"
                  name="chart-scale"
                  value="log"
                  checked={scaleMode === 'log'}
                  onChange={() => setScaleMode('log')}
                />
                Log scale
              </label>
              <label>
                <input
                  type="radio"
                  name="chart-scale"
                  value="linear"
                  checked={scaleMode === 'linear'}
                  onChange={() => setScaleMode('linear')}
                />
                Linear scale
              </label>
            </div>
          </div>

          <div className="chart-list" aria-label="P50 and P95 latency per flow">
            <div className="chart-axis-row" aria-hidden="true">
              <div className="metric-sub mono">Flow &amp; provenance</div>
              <div className="chart-axis-track">
                {axisTicks.map((tick) => {
                  const pct = toPct(tick);
                  return (
                    <span
                      key={tick}
                      className="chart-axis-tick mono tabular"
                      style={{ left: `${pct}%` }}
                    >
                      {formatTickMs(tick)}
                    </span>
                  );
                })}
              </div>
              <div className="metric-sub mono">P50 / P95 ({scaleMode})</div>
            </div>

            {benchmarks.map((row) => {
              const p50Pct = toPct(row.p50Ms);
              const p95Pct = Math.max(p50Pct, toPct(row.p95Ms));
              const isColdOutlier = row.p95Ms >= 10_000 && row.p95Ms >= row.p50Ms * 4;
              return (
                <div key={`${row.flowId}-${row.mode}`} className="chart-row">
                  <div>
                    <div className="mono chart-flow-id">{row.flowId}</div>
                    <div className="metric-sub chart-meta-row">
                      <span>{row.domain} ·</span>
                      <span
                        className={`status-cell ${row.provenance === 'LIVE_MIXNET' ? 'status-ok' : 'status-warn'}`}
                      >
                        {row.provenance}
                      </span>
                      {isColdOutlier && (
                        <span
                          className="status-cell status-neutral"
                          title="First in-tunnel Mixnet request incurs cold DoH + TLS 1.3 handshake"
                        >
                          Cold DoH+TLS
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="chart-bar-track"
                    title={`P50: ${row.p50Ms}ms, P95: ${row.p95Ms}ms, Success: ${row.successRate}% (${scaleMode} scale)`}
                  >
                    <div
                      className={`chart-bar-p95 ${row.provenance === 'LIVE_MIXNET' ? 'mixnet' : ''}`}
                      style={{ width: `${p95Pct}%` }}
                    />
                    <div
                      className={`chart-bar-p50 ${row.provenance === 'LIVE_MIXNET' ? 'mixnet' : ''}`}
                      style={{ width: `${p50Pct}%` }}
                    />
                  </div>

                  <div className="mono tabular chart-values">
                    P50 {row.p50Ms.toLocaleString()}ms / P95 {row.p95Ms.toLocaleString()}ms
                  </div>
                </div>
              );
            })}
          </div>

          {hasColdOutlier && (
            <div className="metric-sub">
              <strong>Scale &amp; outlier note:</strong> Log scale keeps steady-state
              Clearnet (180–354ms) and Nym Mixnet (899–1,569ms) bars directly comparable
              without compression from the first-request <code>Cold DoH+TLS</code> P95
              spike.
            </div>
          )}
        </div>

        <div className="report-preview-pane">
          <div className="report-tabs-bar">
            <div
              className="tablist"
              role="tablist"
              aria-label="Exportable routing audit report format"
            >
              <button
                ref={mdTabRef}
                type="button"
                role="tab"
                id="tab-md"
                aria-selected={activeTab === 'markdown'}
                tabIndex={activeTab === 'markdown' ? 0 : -1}
                onClick={() => setActiveTab('markdown')}
                onKeyDown={handleFormatKeyDown}
              >
                Markdown report
              </button>
              <button
                ref={jsonTabRef}
                type="button"
                role="tab"
                id="tab-json"
                aria-selected={activeTab === 'json'}
                tabIndex={activeTab === 'json' ? 0 : -1}
                onClick={() => setActiveTab('json')}
                onKeyDown={handleFormatKeyDown}
              >
                Signed JSON payload
              </button>
            </div>

            <label className="wrap-toggle">
              <input
                type="checkbox"
                checked={wrapLines}
                onChange={(e) => setWrapLines(e.target.checked)}
              />
              Wrap lines
            </label>
          </div>

          <div
            role="tabpanel"
            aria-labelledby="tab-md"
            className="report-tabpanel"
            hidden={activeTab !== 'markdown'}
          >
            <pre
              className={`report-preview ${wrapLines ? '' : 'is-nowrap'}`}
              tabIndex={0}
              aria-label="Markdown routing audit report preview"
            >
              {markdownText}
            </pre>
          </div>

          <div
            role="tabpanel"
            aria-labelledby="tab-json"
            className="report-tabpanel"
            hidden={activeTab !== 'json'}
          >
            <pre
              className={`report-preview ${wrapLines ? '' : 'is-nowrap'}`}
              tabIndex={0}
              aria-label="Signed JSON routing audit report preview"
            >
              {jsonText}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
