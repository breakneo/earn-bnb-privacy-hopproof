import { extractIpFromBody, FailClosedGuard } from './failClosedGuard.js';
import { FLOW_REGISTRY, getBenchmarkableFlows } from './flowRegistry.js';
import type { NymMixnetTransport, NymProbeStatus } from './nymAdapter.js';
import {
  buildSignedRoutingReport,
  summarizeFlowSamples
} from './reportBuilder.js';
import type {
  ChaosDrillResult,
  EchoIpComparison,
  FaultScenario,
  FlowLatencySample,
  FlowLatencySummary,
  RoutingAuditPayload,
  RoutingAuditReport
} from './types.js';

export interface RunAuditOptions {
  guard: FailClosedGuard;
  nymTransport?: NymMixnetTransport;
  runtime: 'node' | 'browser';
  attemptLiveMixnet: boolean;
  samplesPerFlow?: number;
  mixnetConnectTimeoutMs?: number;
  mixnetRequestTimeoutMs?: number;
  redactDirectIp?: boolean;
  onProgress?: (message: string) => void;
}

export function maskIpAddress(ip: string): string {
  const trimmed = ip.trim();
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.x.x`;
    }
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]}:${parts[1]}::redacted`;
    }
  }
  return '[redacted]';
}

const ALL_CHAOS_SCENARIOS: FaultScenario[] = [
  'gateway_down',
  'timeout',
  'dns_leak_attempt',
  'invalid_exit_ip'
];

export async function runFullRoutingAudit(
  options: RunAuditOptions
): Promise<RoutingAuditReport> {
  const {
    guard,
    nymTransport,
    runtime,
    attemptLiveMixnet,
    samplesPerFlow = 2,
    mixnetConnectTimeoutMs = 45_000,
    mixnetRequestTimeoutMs = 35_000,
    redactDirectIp = false,
    onProgress
  } = options;

  // 1. Echo IP Direct Baseline
  onProgress?.('Probing Echo IP direct baseline...');
  const directEcho = await guard.execute({
    flowId: 'echo-ip-direct',
    mode: 'baseline_audit'
  });
  const directIp =
    directEcho.response?.ok
      ? extractIpFromBody(directEcho.response.bodyText)
      : null;
  const directLatencyMs = directEcho.response?.latencyMs ?? null;

  // 2. Optional Live Nym Mixnet probe (strictly honest, zero fabrication)
  let nymStatus: NymProbeStatus = {
    sdkPackage: '@nymproject/mix-fetch@3.1.2',
    connected: false,
    status: 'NOT_ATTEMPTED',
    detail: 'Live Nym Mixnet probe skipped by user configuration.',
    elapsedMs: 0
  };
  let mixnetExitIp: string | null = null;
  let mixnetLatencyMs: number | null = null;
  let mixnetProvenance: EchoIpComparison['mixnetProvenance'] = 'MIXNET_UNAVAILABLE';
  let echoNote =
    'Direct baseline IP measured live. Nym Mixnet probe was not requested in this run.';

  if (attemptLiveMixnet) {
    onProgress?.('Attempting live @nymproject/mix-fetch tunnel connection...');
    if (nymTransport) {
      nymStatus = await nymTransport.connect(mixnetConnectTimeoutMs);
    }

    guard.resetCircuit();
    const mixEcho = await guard.execute({
      flowId: 'echo-ip-mixnet',
      mode: 'mixnet',
      observedDirectIp: directIp ?? undefined,
      timeoutMs: mixnetRequestTimeoutMs
    });

    if (mixEcho.allowed && mixEcho.response?.ok) {
      mixnetExitIp = extractIpFromBody(mixEcho.response.bodyText);
      mixnetLatencyMs = mixEcho.response.latencyMs;
      mixnetProvenance = mixEcho.response.provenance;
      if (!nymTransport) {
        nymStatus = {
          sdkPackage: '@nymproject/mix-fetch@3.1.2',
          connected: true,
          status: 'LIVE_CONNECTED',
          detail: 'Connected via injected live mixnet transport.',
          elapsedMs: mixEcho.response.latencyMs
        };
      }
      const displayDirectIp =
        directIp && redactDirectIp ? maskIpAddress(directIp) : directIp;
      echoNote =
        mixnetExitIp && directIp && mixnetExitIp !== directIp
          ? `Verified live IP separation: direct=${displayDirectIp}${redactDirectIp ? ' (redacted)' : ''} vs mixnetExit=${mixnetExitIp}.`
          : 'Live Mixnet response received; see provenance fields for exit IP status.';
    } else {
      mixnetProvenance = 'MIXNET_UNAVAILABLE';
      if (!nymTransport) {
        nymStatus = {
          sdkPackage: '@nymproject/mix-fetch@3.1.2',
          connected: false,
          status: 'UNAVAILABLE_FAIL_CLOSED',
          detail: mixEcho.event.reason,
          elapsedMs: mixEcho.event.latencyMs
        };
      }
      echoNote = `Live Nym Mixnet unavailable (${nymStatus.detail}). Fail-closed guard blocked echo-ip-mixnet with 0 clearnet fallback; no exit IP was fabricated.`;
    }
  }

  const ipSeparated =
    directIp && mixnetExitIp ? directIp !== mixnetExitIp : null;

  // 3. Multi-flow latency benchmarks (BSC Testnet, opBNB Testnet, Greenfield Testnet)
  const benchmarkFlows = getBenchmarkableFlows();
  const summaries: FlowLatencySummary[] = [];

  for (const flow of benchmarkFlows) {
    onProgress?.(`Benchmarking ${flow.label} (CLEARNET_BASELINE)...`);
    const baselineSamples: FlowLatencySample[] = [];
    for (let i = 0; i < samplesPerFlow; i++) {
      const res = await guard.execute({
        flowId: flow.id,
        mode: 'baseline_audit'
      });
      baselineSamples.push({
        flowId: flow.id,
        mode: 'baseline_audit',
        provenance: res.provenance,
        ok: Boolean(res.allowed && res.response?.ok),
        status: res.response?.status ?? 0,
        latencyMs: res.response?.latencyMs ?? res.event.latencyMs,
        preview: res.response?.bodyText.slice(0, 80),
        error: res.response?.error ?? (res.allowed ? undefined : res.event.reason)
      });
    }
    summaries.push(summarizeFlowSamples(flow, baselineSamples));

    // If live Nym Mixnet is connected, also collect real LIVE_MIXNET latency samples!
    if (attemptLiveMixnet && nymStatus.connected) {
      onProgress?.(`Benchmarking ${flow.label} (LIVE_MIXNET)...`);
      const mixSamples: FlowLatencySample[] = [];
      guard.resetCircuit();
      for (let i = 0; i < samplesPerFlow; i++) {
        const res = await guard.execute({
          flowId: flow.id,
          mode: 'mixnet',
          timeoutMs: mixnetRequestTimeoutMs
        });
        mixSamples.push({
          flowId: flow.id,
          mode: 'mixnet',
          provenance: res.provenance,
          ok: Boolean(res.allowed && res.response?.ok),
          status: res.response?.status ?? 0,
          latencyMs: res.response?.latencyMs ?? res.event.latencyMs,
          preview: res.response?.bodyText.slice(0, 80),
          error: res.response?.error ?? (res.allowed ? undefined : res.event.reason)
        });
      }
      summaries.push(summarizeFlowSamples(flow, mixSamples));
    }
  }

  // 4. Fail-closed chaos drills (all 4 mandatory bypass scenarios)
  onProgress?.('Running 4 Fail-Closed Chaos Drills...');
  const drills: ChaosDrillResult[] = [];
  for (const scenario of ALL_CHAOS_SCENARIOS) {
    drills.push(await guard.runChaosDrill(scenario, 'bsc-eth-send-raw-tx'));
  }
  guard.resetCircuit();

  const mixnetRequiredCount = FLOW_REGISTRY.filter(
    (f) => f.policy === 'MIXNET_REQUIRED'
  ).length;
  const baselineAuditOnlyCount = FLOW_REGISTRY.filter(
    (f) => f.policy === 'CLEARNET_BASELINE_AUDIT_ONLY'
  ).length;
  const blockedByPolicyCount = FLOW_REGISTRY.filter(
    (f) => f.policy === 'BLOCKED_BY_POLICY'
  ).length;

  const payload: RoutingAuditPayload = {
    schemaVersion: '1.0.0',
    tool: 'HopProof',
    generatedAt: new Date().toISOString(),
    environment: {
      runtime,
      nymSdkPackage: nymStatus.sdkPackage,
      nymStatus: nymStatus.status,
      nymDetail: nymStatus.detail,
      ...(nymStatus.selectedGateway ? { nymGateway: nymStatus.selectedGateway } : {}),
      ...(nymStatus.selectedIpr ? { nymIpr: nymStatus.selectedIpr } : {}),
      ...(nymStatus.transportMode && nymStatus.transportMode !== 'none'
        ? { nymTransportMode: nymStatus.transportMode }
        : {})
    },
    trafficCoverage: {
      totalFlows: FLOW_REGISTRY.length,
      mixnetRequiredCount,
      baselineAuditOnlyCount,
      blockedByPolicyCount,
      flows: [...FLOW_REGISTRY]
    },
    echoIp: {
      directIp: directIp && redactDirectIp ? maskIpAddress(directIp) : directIp,
      directLatencyMs,
      directProvenance: 'CLEARNET_BASELINE',
      mixnetExitIp,
      mixnetLatencyMs,
      mixnetProvenance,
      ipSeparated,
      note: echoNote
    },
    failClosedVerification: {
      totalDrills: drills.length,
      allBlocked: drills.every((d) => d.blocked),
      totalClearnetLeaks: drills.reduce((acc, d) => acc + d.clearnetLeaks, 0),
      drills
    },
    latencyBenchmarks: summaries
  };

  onProgress?.('Signing routing report with SHA-256...');
  return buildSignedRoutingReport(payload);
}
