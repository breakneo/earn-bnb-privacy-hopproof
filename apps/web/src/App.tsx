import { useMemo, useRef, useState } from 'react';
import {
  DirectBaselineTransport,
  FailClosedGuard,
  NymMixnetTransport,
  runFullRoutingAudit,
  type AuditEvent,
  type ChaosDrillResult,
  type CircuitState,
  type FaultScenario,
  type RoutingAuditReport
} from '@hopproof/core';
import sampleReportData from './data/sampleAuditReport.json';
import { AuditRunnerSection } from './components/AuditRunnerSection';
import { BnbInspectorSection } from './components/BnbInspectorSection';
import { ChaosDrillSection } from './components/ChaosDrillSection';
import { HeaderBar } from './components/HeaderBar';
import { LatencyReportSection } from './components/LatencyReportSection';
import { TopologySection } from './components/TopologySection';

const INITIAL_REPORT = sampleReportData as unknown as RoutingAuditReport;

export function App() {
  const nymTransportRef = useRef<NymMixnetTransport | null>(null);
  const guard = useMemo(() => {
    const nym = new NymMixnetTransport({
      connectTimeoutMs: 10_000,
      iprAttemptTimeoutMs: 6_000,
      iprMaxAttempts: 1
    });
    nymTransportRef.current = nym;
    return new FailClosedGuard({
      mixnetTransport: nym,
      baselineTransport: new DirectBaselineTransport()
    });
  }, []);

  const [report, setReport] = useState<RoutingAuditReport>(INITIAL_REPORT);
  const [isLiveBrowserRun, setIsLiveBrowserRun] = useState(false);
  const [runningAudit, setRunningAudit] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [attemptLiveNym, setAttemptLiveNym] = useState(true);
  const [samplesPerFlow, setSamplesPerFlow] = useState(2);

  const [circuitState, setCircuitState] = useState<CircuitState>('MIXNET_HEALTHY');
  const [activeFault, setActiveFault] = useState<FaultScenario | null>(null);
  const [drills, setDrills] = useState<ChaosDrillResult[]>(
    INITIAL_REPORT.payload.failClosedVerification.drills
  );
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [blockedCount, setBlockedCount] = useState<number>(
    INITIAL_REPORT.payload.failClosedVerification.drills.length
  );
  const [clearnetLeakCount, setClearnetLeakCount] = useState<number>(0);

  function syncGuardState() {
    const stats = guard.getStats();
    setCircuitState(stats.circuitState);
    setActiveFault(guard.getActiveFault());
    setAuditEvents(guard.getAuditEvents());
    setBlockedCount(Math.max(stats.blockedCount, drills.length));
    setClearnetLeakCount(stats.clearnetLeakCount);
  }

  async function handleRunAudit() {
    setRunningAudit(true);
    setProgressText('Initializing HopProof audit pipeline...');
    try {
      const nextReport = await runFullRoutingAudit({
        guard,
        nymTransport: nymTransportRef.current ?? undefined,
        runtime: 'browser',
        attemptLiveMixnet: attemptLiveNym,
        samplesPerFlow,
        mixnetConnectTimeoutMs: 10_000,
        onProgress: (msg) => setProgressText(msg)
      });
      setReport(nextReport);
      setDrills(nextReport.payload.failClosedVerification.drills);
      setIsLiveBrowserRun(true);
      setProgressText(
        `Completed live browser audit (${nextReport.payload.latencyBenchmarks.length} flow summaries, SHA-256 ${nextReport.integrity.sha256.slice(0, 12)}...).`
      );
      syncGuardState();
    } catch (err) {
      setProgressText(
        `Audit interrupted: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRunningAudit(false);
    }
  }

  async function handleTriggerDrill(scenario: FaultScenario) {
    const result = await guard.runChaosDrill(scenario, 'bsc-eth-send-raw-tx');
    setDrills((prev) => {
      const filtered = prev.filter((d) => d.scenario !== scenario);
      return [result, ...filtered];
    });
    setCircuitState(result.circuitStateAfter);
    setAuditEvents(guard.getAuditEvents());
    const stats = guard.getStats();
    setBlockedCount(stats.blockedCount);
    setClearnetLeakCount(stats.clearnetLeakCount);
  }

  async function handleRunAllDrills() {
    const scenarios: FaultScenario[] = [
      'gateway_down',
      'timeout',
      'dns_leak_attempt',
      'invalid_exit_ip'
    ];
    const results: ChaosDrillResult[] = [];
    for (const s of scenarios) {
      results.push(await guard.runChaosDrill(s, 'bsc-eth-send-raw-tx'));
    }
    setDrills(results);
    setCircuitState('CIRCUIT_OPEN_FAIL_CLOSED');
    setAuditEvents(guard.getAuditEvents());
    const stats = guard.getStats();
    setBlockedCount(stats.blockedCount);
    setClearnetLeakCount(stats.clearnetLeakCount);
  }

  function handleResetCircuit() {
    guard.setActiveFault(null);
    guard.resetCircuit();
    setCircuitState(guard.getCircuitState());
    setActiveFault(null);
  }

  return (
    <div id="top">
      <HeaderBar circuitState={circuitState} />

      <main className="workspace">
        <div className="workspace-header">
          <div>
            <h1 className="workspace-title">
              Fail-closed Nym Mixnet audit console for BNB Chain
            </h1>
            <p className="workspace-lead">
              Inspect classified RPC and storage flows across BSC Testnet, opBNB Testnet,
              and BNB Greenfield, verify zero-leak bypass protection, and export SHA-256
              routing reports with zero wallet setup.
            </p>
          </div>
        </div>

        <TopologySection
          circuitState={circuitState}
          nymConnected={report.payload.environment.nymStatus === 'LIVE_CONNECTED'}
        />

        <AuditRunnerSection
          report={report}
          running={runningAudit}
          progressText={progressText}
          attemptLiveNym={attemptLiveNym}
          samplesPerFlow={samplesPerFlow}
          isLiveBrowserRun={isLiveBrowserRun}
          onToggleLiveNym={setAttemptLiveNym}
          onChangeSamples={setSamplesPerFlow}
          onRunAudit={handleRunAudit}
        />

        <ChaosDrillSection
          circuitState={circuitState}
          activeFault={activeFault}
          drills={drills}
          auditEvents={auditEvents}
          blockedCount={blockedCount}
          clearnetLeakCount={clearnetLeakCount}
          onTriggerDrill={handleTriggerDrill}
          onRunAllDrills={handleRunAllDrills}
          onResetCircuit={handleResetCircuit}
        />

        <LatencyReportSection report={report} />

        <BnbInspectorSection guard={guard} onGuardMutated={syncGuardState} />
      </main>

      <footer className="site-footer">
        <span>HopProof · MIT License · Zero-cost static audit workbench</span>
        <span className="mono">
          BSC Testnet (97) · opBNB Testnet (5611) · BNB Greenfield Testnet
        </span>
      </footer>
    </div>
  );
}
