import { useMemo, useRef, useState } from 'react';
import {
  DirectBaselineTransport,
  FailClosedGuard,
  NymMixnetTransport,
  pickHealthyNymGateway,
  runFullRoutingAudit,
  type AuditEvent,
  type ChaosDrillResult,
  type CircuitState,
  type FaultScenario,
  type GatewayPickerReport,
  type NymTlsMode,
  type RoutingAuditReport
} from '@hopproof/core';
import sampleReportData from './data/sampleAuditReport.json';
import { AuditRunnerSection } from './components/AuditRunnerSection';
import { BnbInspectorSection } from './components/BnbInspectorSection';
import { ChaosDrillSection } from './components/ChaosDrillSection';
import { HeaderBar } from './components/HeaderBar';
import { LatencyReportSection } from './components/LatencyReportSection';
import {
  TopologySection,
  type TopologyMode
} from './components/TopologySection';

const INITIAL_REPORT = sampleReportData as unknown as RoutingAuditReport;

export function App() {
  const nymTransportRef = useRef<NymMixnetTransport | null>(null);
  const guard = useMemo(() => {
    const nym = new NymMixnetTransport({
      connectTimeoutMs: 45_000,
      iprAttemptTimeoutMs: 25_000,
      iprMaxAttempts: 3,
      tlsMode: 'auto',
      autoPickGateway: true
    });
    nymTransportRef.current = nym;
    return new FailClosedGuard({
      mixnetTransport: nym,
      baselineTransport: new DirectBaselineTransport()
    });
  }, []);

  const [report, setReport] = useState<RoutingAuditReport>(INITIAL_REPORT);
  const [isLiveBrowserRun, setIsLiveBrowserRun] = useState(false);
  const [browserNymConnected, setBrowserNymConnected] = useState(false);
  const [runningAudit, setRunningAudit] = useState(false);
  const [probingGateways, setProbingGateways] = useState(false);
  const [retryingMixnet, setRetryingMixnet] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [attemptLiveNym, setAttemptLiveNym] = useState(true);
  const [samplesPerFlow, setSamplesPerFlow] = useState(2);
  const [tlsMode, setTlsMode] = useState<NymTlsMode>('auto');
  const [preferredGateway, setPreferredGateway] = useState('');
  const [preferredIpr, setPreferredIpr] = useState('');
  const [gatewayPickerReport, setGatewayPickerReport] =
    useState<GatewayPickerReport | null>(null);

  const [circuitState, setCircuitState] = useState<CircuitState>(() =>
    guard.getCircuitState()
  );
  const [sessionDrills, setSessionDrills] = useState<
    Partial<Record<FaultScenario, ChaosDrillResult>>
  >({});
  const [chaosNotice, setChaosNotice] = useState<string>('');
  const [runningDrills, setRunningDrills] = useState(false);
  const drillsLockRef = useRef(false);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [blockedCount, setBlockedCount] = useState<number>(0);
  const [clearnetLeakCount, setClearnetLeakCount] = useState<number>(0);

  function syncGuardState() {
    const stats = guard.getStats();
    setCircuitState(guard.getCircuitState());
    setAuditEvents(guard.getAuditEvents());
    setBlockedCount(stats.blockedCount);
    setClearnetLeakCount(stats.clearnetLeakCount);
    setBrowserNymConnected(nymTransportRef.current?.getStatus().connected === true);
  }

  function applyNymOptions() {
    nymTransportRef.current?.updateOptions({
      tlsMode,
      preferredGateway: preferredGateway.trim() || undefined,
      preferredIpr: preferredIpr.trim() || undefined,
      autoPickGateway: true,
      connectTimeoutMs: 45_000,
      iprAttemptTimeoutMs: 25_000,
      iprMaxAttempts: 3
    });
  }

  async function handleProbeGateways() {
    setProbingGateways(true);
    setProgressText('Probing live Nym entry gateways from validator directory...');
    try {
      const picker = await pickHealthyNymGateway({
        tlsMode,
        preferredGateway: preferredGateway.trim() || undefined,
        maxCandidates: 8,
        probeTimeoutMs: 3500
      });
      setGatewayPickerReport(picker);
      if (picker.recommended && !preferredGateway.trim()) {
        setPreferredGateway(picker.recommended.identityKey);
        setProgressText(
          `Auto-filled preferred entry gateway ${picker.recommended.identityKey.slice(0, 12)}… (${picker.recommended.protocol.toUpperCase()} ${picker.recommended.rttMs}ms).`
        );
      } else {
        // Avoid duplicating picker.diagnosticNote which is already shown inside gateway-probe-results
        setProgressText('');
      }
    } catch (err) {
      setProgressText(
        `Gateway probe failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setProbingGateways(false);
    }
  }

  function handlePinGateway(identityKey: string, protocol: string, rttMs: number | null) {
    setPreferredGateway(identityKey);
    setProgressText(
      `Pinned preferred entry gateway ${identityKey.slice(0, 12)}… (${protocol.toUpperCase()}${rttMs !== null ? ` ${rttMs}ms` : ''}).`
    );
  }

  async function handleRetryMixnet() {
    if (!nymTransportRef.current) return;
    setRetryingMixnet(true);
    applyNymOptions();
    setProgressText('Reconnecting @nymproject/mix-fetch tunnel...');
    try {
      const status = await nymTransportRef.current.reconnect(45_000);
      if (status.pickerReport) {
        setGatewayPickerReport(status.pickerReport);
      }
      setProgressText(status.detail);
      if (status.connected) {
        guard.resetCircuit();
      }
      syncGuardState();
    } catch (err) {
      setProgressText(
        `Mixnet reconnect failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRetryingMixnet(false);
    }
  }

  async function handleRunAudit() {
    setRunningAudit(true);
    applyNymOptions();
    setProgressText('Initializing HopProof audit pipeline...');
    try {
      const nextReport = await runFullRoutingAudit({
        guard,
        nymTransport: nymTransportRef.current ?? undefined,
        runtime: 'browser',
        attemptLiveMixnet: attemptLiveNym,
        samplesPerFlow,
        mixnetConnectTimeoutMs: 45_000,
        mixnetRequestTimeoutMs: 35_000,
        onProgress: (msg) => setProgressText(msg)
      });
      const nymStatus = nymTransportRef.current?.getStatus();
      if (nymStatus?.pickerReport) {
        setGatewayPickerReport(nymStatus.pickerReport);
      }
      setReport(nextReport);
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

  function handleRestoreSnapshot() {
    setReport(INITIAL_REPORT);
    setIsLiveBrowserRun(false);
    setProgressText(
      `Restored verified CLI snapshot (SHA-256 ${INITIAL_REPORT.integrity.sha256.slice(0, 12)}...).`
    );
  }

  async function handleTriggerDrill(scenario: FaultScenario) {
    if (drillsLockRef.current) return;
    drillsLockRef.current = true;
    setRunningDrills(true);
    setChaosNotice('');
    try {
      const result = await guard.runChaosDrill(scenario, 'bsc-eth-send-raw-tx');
      setSessionDrills((prev) => ({ ...prev, [scenario]: result }));
      syncGuardState();
    } finally {
      window.setTimeout(() => {
        drillsLockRef.current = false;
        setRunningDrills(false);
      }, 350);
    }
  }

  async function handleRunAllDrills() {
    if (drillsLockRef.current) return;
    drillsLockRef.current = true;
    setRunningDrills(true);
    setChaosNotice('');
    try {
      const scenarios: FaultScenario[] = [
        'gateway_down',
        'timeout',
        'dns_leak_attempt',
        'invalid_exit_ip'
      ];
      const nextDrills: Partial<Record<FaultScenario, ChaosDrillResult>> = {};
      for (const s of scenarios) {
        nextDrills[s] = await guard.runChaosDrill(s, 'bsc-eth-send-raw-tx');
      }
      setSessionDrills(nextDrills);
      syncGuardState();
    } finally {
      window.setTimeout(() => {
        drillsLockRef.current = false;
        setRunningDrills(false);
      }, 400);
    }
  }

  function handleResetCircuit() {
    guard.setActiveFault(null);
    guard.resetCircuit();
    setSessionDrills({});
    setChaosNotice(
      'Circuit reset to MIXNET_HEALTHY — active drill states cleared; live session block count and event log preserved.'
    );
    syncGuardState();
  }

  const topologyMode: TopologyMode = browserNymConnected
    ? 'live_connected'
    : !isLiveBrowserRun && report.payload.environment.nymStatus === 'LIVE_CONNECTED'
      ? 'snapshot_verified'
      : 'fail_closed_standby';

  const snapshotMeta = [
    report.payload.environment.runtime,
    report.payload.environment.nymTransportMode ?? 'ws-9000'
  ].join(' · ');

  return (
    <div id="top">
      <HeaderBar circuitState={circuitState} topologyMode={topologyMode} />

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
          <div className="hero-actions">
            <a href="#audit" className="btn-primary">
              Run live audit
            </a>
            <a href="#chaos" className="btn-secondary">
              Try chaos drills
            </a>
          </div>
        </div>

        <TopologySection
          circuitState={circuitState}
          topologyMode={topologyMode}
          snapshotMeta={snapshotMeta}
        />

        <AuditRunnerSection
          report={report}
          running={runningAudit}
          probingGateways={probingGateways}
          retryingMixnet={retryingMixnet}
          progressText={progressText}
          attemptLiveNym={attemptLiveNym}
          samplesPerFlow={samplesPerFlow}
          tlsMode={tlsMode}
          preferredGateway={preferredGateway}
          preferredIpr={preferredIpr}
          gatewayPickerReport={gatewayPickerReport}
          isLiveBrowserRun={isLiveBrowserRun}
          browserNymConnected={browserNymConnected}
          onToggleLiveNym={setAttemptLiveNym}
          onChangeSamples={setSamplesPerFlow}
          onChangeTlsMode={setTlsMode}
          onChangePreferredGateway={setPreferredGateway}
          onChangePreferredIpr={setPreferredIpr}
          onPinGateway={handlePinGateway}
          onProbeGateways={handleProbeGateways}
          onRetryMixnet={handleRetryMixnet}
          onRunAudit={handleRunAudit}
          onRestoreSnapshot={handleRestoreSnapshot}
        />

        <ChaosDrillSection
          circuitState={circuitState}
          snapshotDrills={report.payload.failClosedVerification.drills}
          sessionDrills={sessionDrills}
          chaosNotice={chaosNotice}
          auditEvents={auditEvents}
          blockedCount={blockedCount}
          clearnetLeakCount={clearnetLeakCount}
          runningDrills={runningDrills}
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
