import { useEffect, useMemo, useState } from 'react';
import {
  renderRoutingReportMarkdown,
  verifySignedRoutingReport,
  type RoutingAuditReport
} from '@hopproof/core';

interface LatencyReportSectionProps {
  report: RoutingAuditReport;
}

export function LatencyReportSection({ report }: LatencyReportSectionProps) {
  const [activeTab, setActiveTab] = useState<'markdown' | 'json'>('markdown');
  const [copyFeedback, setCopyFeedback] = useState<string>('');
  const [verified, setVerified] = useState<boolean | null>(null);

  const benchmarks = report.payload.latencyBenchmarks;
  const maxLatency = useMemo(() => {
    const vals = benchmarks.map((b) => Math.max(b.p95Ms, b.maxMs, 100));
    return Math.max(400, ...vals);
  }, [benchmarks]);

  const markdownText = useMemo(
    () => renderRoutingReportMarkdown(report),
    [report]
  );
  const jsonText = useMemo(() => JSON.stringify(report, null, 2), [report]);

  useEffect(() => {
    let active = true;
    verifySignedRoutingReport(report)
      .then((res) => {
        if (active) setVerified(res.valid);
      })
      .catch(() => {
        if (active) setVerified(false);
      });
    return () => {
      active = false;
    };
  }, [report]);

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
    <section id="report" className="section-block" aria-labelledby="report-h2">
      <div className="section-head">
        <div>
          <h2 id="report-h2">Multi-flow latency comparison and verifiable report</h2>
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

      <div className="chart-list" aria-label="P50 and P95 latency per flow">
        {benchmarks.map((row) => {
          const p50Pct = Math.min(100, Math.max(4, (row.p50Ms / maxLatency) * 100));
          const p95Pct = Math.min(
            100,
            Math.max(p50Pct, (row.p95Ms / maxLatency) * 100)
          );
          return (
            <div key={`${row.flowId}-${row.mode}`} className="chart-row">
              <div>
                <div className="mono">{row.flowId}</div>
                <div className="metric-sub">
                  {row.domain} ·{' '}
                  <span
                    className={`status-cell ${row.provenance === 'LIVE_MIXNET' ? 'status-ok' : 'status-warn'}`}
                  >
                    {row.provenance}
                  </span>
                </div>
              </div>

              <div
                className="chart-bar-track"
                title={`P50: ${row.p50Ms}ms, P95: ${row.p95Ms}ms, Success: ${row.successRate}%`}
              >
                <div
                  className="chart-bar-p95"
                  style={{ width: `${p95Pct}%` }}
                />
                <div
                  className={`chart-bar-p50 ${row.provenance === 'LIVE_MIXNET' ? 'mixnet' : ''}`}
                  style={{ width: `${p50Pct}%` }}
                />
              </div>

              <div className="mono tabular">
                P50 {row.p50Ms}ms / P95 {row.p95Ms}ms
              </div>
            </div>
          );
        })}
      </div>

      <div className={`notice-bar ${verified ? 'ok' : ''}`}>
        <strong>SHA-256 Integrity ({verified ? 'Verified locally' : 'Checking'}):</strong>{' '}
        <code className="mono">{report.integrity.sha256}</code> ({report.integrity.canonicalBytes}{' '}
        canonical bytes). Verify offline via{' '}
        <code className="mono">hopproof verify-report &lt;report.json&gt;</code>.
      </div>

      <div>
        <div
          className="tablist"
          role="tablist"
          aria-label="Exportable routing audit report format"
        >
          <button
            type="button"
            role="tab"
            id="tab-md"
            aria-selected={activeTab === 'markdown'}
            onClick={() => setActiveTab('markdown')}
          >
            Markdown report
          </button>
          <button
            type="button"
            role="tab"
            id="tab-json"
            aria-selected={activeTab === 'json'}
            onClick={() => setActiveTab('json')}
          >
            Signed JSON payload
          </button>
        </div>

        <div
          role="tabpanel"
          aria-labelledby="tab-md"
          hidden={activeTab !== 'markdown'}
        >
          <pre className="report-preview">{markdownText}</pre>
        </div>

        <div
          role="tabpanel"
          aria-labelledby="tab-json"
          hidden={activeTab !== 'json'}
        >
          <pre className="report-preview">{jsonText}</pre>
        </div>
      </div>
    </section>
  );
}
