import {
  FAULT_SCENARIO_META,
  type AuditEvent,
  type ChaosDrillResult,
  type CircuitState,
  type FaultScenario
} from '@hopproof/core';

interface ChaosDrillSectionProps {
  circuitState: CircuitState;
  activeFault: FaultScenario | null;
  drills: ChaosDrillResult[];
  auditEvents: AuditEvent[];
  blockedCount: number;
  clearnetLeakCount: number;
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
  activeFault,
  drills,
  auditEvents,
  blockedCount,
  clearnetLeakCount,
  onTriggerDrill,
  onRunAllDrills,
  onResetCircuit
}: ChaosDrillSectionProps) {
  return (
    <section id="chaos" className="section-block" aria-labelledby="chaos-h2">
      <div className="section-head">
        <div>
          <h2 id="chaos-h2">Fail-closed chaos drill lab</h2>
          <p className="section-desc">
            Inject gateway disconnections, timeouts, DNS bypass attempts, or exit IP
            collisions against critical transaction broadcast flows
            (<code>bsc-eth-send-raw-tx</code>). Every fault must trip the circuit breaker
            with zero clearnet leakage.
          </p>
        </div>

        <div className="inline-actions">
          <button type="button" className="btn-primary" onClick={onRunAllDrills}>
            Run all 4 drills
          </button>
          <button type="button" className="btn-secondary" onClick={onResetCircuit}>
            Reset circuit
          </button>
        </div>
      </div>

      <div className="metrics-strip">
        <div className="metric-cell">
          <span className="metric-label">Current circuit state</span>
          <span className="metric-value mono-compact">{circuitState}</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Hard-blocked requests</span>
          <span className="metric-value tabular">{blockedCount}</span>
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
        </div>
        <div className="metric-cell">
          <span className="metric-label">Verified scenarios</span>
          <span className="metric-value tabular">
            {drills.filter((d) => d.blocked).length} / 4 blocked
          </span>
        </div>
      </div>

      <div className="drill-grid">
        {SCENARIOS.map((scenario) => {
          const meta = FAULT_SCENARIO_META[scenario];
          const latest = drills.find((d) => d.scenario === scenario);
          const isInjected = activeFault === scenario;

          return (
            <div key={scenario} className="drill-item">
              <div>
                <div className="drill-head">
                  <h3 className="drill-title">{meta.title}</h3>
                  <span
                    className={`status-cell ${latest?.blocked ? 'status-danger' : 'status-neutral'}`}
                  >
                    {latest?.blocked ? 'FAIL_CLOSED_BLOCKED' : 'Ready'}
                  </span>
                </div>
                <p className="drill-desc">{meta.description}</p>
              </div>

              <div className="inline-actions">
                <label className="switch-row">
                  <input
                    type="checkbox"
                    {...({ switch: '' } as Record<string, string>)}
                    checked={isInjected || Boolean(latest?.blocked)}
                    onChange={() => onTriggerDrill(scenario)}
                  />
                  Trigger drill ({scenario})
                </label>
                {latest && (
                  <span className="metric-sub mono">
                    Leaks: {latest.clearnetLeaks} | {latest.provenance}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div>
        <h3 className="drill-title">Fail-closed guard event log</h3>
        <div className="log-box" role="log" aria-live="polite">
          {auditEvents.length === 0 ? (
            <div className="metric-sub">
              Trigger any chaos drill or live routing audit to inspect real-time guard
              decisions.
            </div>
          ) : (
            auditEvents.slice(0, 14).map((evt) => (
              <div key={evt.id} className="log-line">
                <span className="metric-sub">
                  {new Date(evt.timestamp).toLocaleTimeString()}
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
    </section>
  );
}
