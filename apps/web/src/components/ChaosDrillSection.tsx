import {
  FAULT_SCENARIO_META,
  type AuditEvent,
  type ChaosDrillResult,
  type CircuitState,
  type FaultScenario
} from '@hopproof/core';

interface ChaosDrillSectionProps {
  circuitState: CircuitState;
  snapshotDrills: ChaosDrillResult[];
  sessionDrills: Partial<Record<FaultScenario, ChaosDrillResult>>;
  chaosNotice: string;
  auditEvents: AuditEvent[];
  blockedCount: number;
  clearnetLeakCount: number;
  runningDrills: boolean;
  onTriggerDrill: (scenario: FaultScenario) => void;
  onRunAllDrills: () => void;
  onResetCircuit: () => void;
}

const SCENARIOS: FaultScenario[] = [
  'gateway_down',
  'timeout',
  'dns_leak_attempt',
  'invalid_exit_ip'
];

export function ChaosDrillSection({
  circuitState,
  snapshotDrills,
  sessionDrills,
  chaosNotice,
  auditEvents,
  blockedCount,
  clearnetLeakCount,
  runningDrills,
  onTriggerDrill,
  onRunAllDrills,
  onResetCircuit
}: ChaosDrillSectionProps) {
  const sessionPassedCount = SCENARIOS.filter((s) => sessionDrills[s]?.blocked).length;
  const snapshotPassedCount = snapshotDrills.filter((d) => d.blocked).length;

  return (
    <section
      id="chaos"
      className="section-block section-fill"
      aria-labelledby="chaos-h1"
    >
      <div className="section-head">
        <div>
          <h1 id="chaos-h1" className="panel-title">
            Fail-closed chaos drill lab
          </h1>
          <p className="section-desc">
            Inject gateway disconnections, timeouts, DNS bypass attempts, or exit IP
            collisions against critical transaction broadcast flows (
            <code>bsc-eth-send-raw-tx</code>). Every fault must trip the circuit breaker
            with zero clearnet leakage.
          </p>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={runningDrills}
            onClick={onRunAllDrills}
          >
            {runningDrills ? 'Running drills...' : 'Run all 4 drills'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={runningDrills}
            title="Resets circuit breaker FSM to healthy standby while preserving cumulative session blocked count and event log"
            onClick={onResetCircuit}
          >
            Reset circuit
          </button>
        </div>
      </div>

      <div className="metrics-strip">
        <div className="metric-cell">
          <span className="metric-label">Current circuit state</span>
          <span className="metric-value mono-compact">{circuitState}</span>
          <span className="metric-sub">Live browser FailClosedGuard FSM</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Live session blocked requests</span>
          <span className="metric-value tabular" data-testid="chaos-blocked-count">
            {blockedCount}
          </span>
          <span className="metric-sub">
            Cumulative session total (preserved when circuit FSM resets)
          </span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Clearnet leaks detected</span>
          <span className="metric-value tabular">
            <span
              className={`status-cell ${clearnetLeakCount === 0 ? 'status-ok' : 'status-danger'}`}
            >
              {clearnetLeakCount} leaks
            </span>
          </span>
          <span className="metric-sub">Strict fail-closed zero-fallback guarantee</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Session drills verified</span>
          <span className="metric-value tabular" data-testid="chaos-session-verified">
            {sessionPassedCount} / 4 run
          </span>
          <span className="metric-sub">
            Snapshot evidence: {snapshotPassedCount} / 4 passed (CLI)
          </span>
        </div>
      </div>

      {chaosNotice && (
        <div className="notice-bar ok" role="status" aria-live="polite">
          {chaosNotice}
        </div>
      )}

      <div className="chaos-body">
        <div className="drill-grid">
          {SCENARIOS.map((scenario) => {
            const meta = FAULT_SCENARIO_META[scenario];
            const liveResult = sessionDrills[scenario];
            const snapshotResult = snapshotDrills.find((d) => d.scenario === scenario);
            const isTripped = Boolean(liveResult?.blocked);

            return (
              <div key={scenario} className="drill-item" data-drill-scenario={scenario}>
                <div>
                  <div className="drill-head">
                    <h2 className="drill-title">{meta.title}</h2>
                    <span
                      className={`status-cell ${isTripped ? 'status-danger' : 'status-neutral'}`}
                    >
                      {isTripped ? 'FAIL_CLOSED_BLOCKED' : 'Ready'}
                    </span>
                  </div>
                  <p className="drill-desc">{meta.description}</p>
                </div>

                <div className="inline-actions drill-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={runningDrills}
                    onClick={() => onTriggerDrill(scenario)}
                  >
                    {isTripped ? 'Re-run drill' : 'Run drill'}
                  </button>
                  {liveResult ? (
                    <span className="metric-sub mono">
                      Live: {liveResult.clearnetLeaks} leaks ·{' '}
                      {liveResult.circuitStateAfter}
                    </span>
                  ) : snapshotResult?.blocked ? (
                    <span className="metric-sub mono">
                      Snapshot evidence: PASS ({snapshotResult.clearnetLeaks} leaks)
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div className="chaos-log-pane">
          <h2 className="drill-title">Fail-closed guard event log</h2>
          <div
            className="log-box"
            role="log"
            aria-label="Fault drill execution log"
            aria-live="polite"
            tabIndex={0}
          >
            {auditEvents.length === 0 ? (
              <div className="metric-sub">
                Click any “Run drill” button or run a live routing audit to inspect
                real-time guard decisions.
              </div>
            ) : (
              auditEvents.slice(0, 14).map((evt) => (
                <div key={evt.id} className="log-line">
                  <span className="metric-sub">
                    {new Date(evt.timestamp).toISOString().slice(11, 19)} UTC
                  </span>
                  <span
                    className={`status-cell ${
                      evt.decision === 'ALLOWED' ? 'status-ok' : 'status-danger'
                    }`}
                  >
                    {evt.decision}
                  </span>
                  <span>{evt.flowId}</span>
                  <span className="metric-sub">[{evt.provenance}]</span>
                  <span>{evt.reason}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
