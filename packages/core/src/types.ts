export type NetworkDomain =
  | 'bsc-testnet'
  | 'opbnb-testnet'
  | 'greenfield-testnet'
  | 'verification'
  | 'policy-trap';

export type RoutePolicy =
  | 'MIXNET_REQUIRED'
  | 'CLEARNET_BASELINE_AUDIT_ONLY'
  | 'BLOCKED_BY_POLICY';

export type PrivacySensitivity = 'critical' | 'high' | 'medium' | 'low';

export type EvidenceProvenance =
  | 'LIVE_MIXNET'
  | 'CLEARNET_BASELINE'
  | 'SIMULATED_FAULT_DRILL'
  | 'MIXNET_UNAVAILABLE';

export type CircuitState =
  | 'MIXNET_HEALTHY'
  | 'DEGRADED_RETRYING'
  | 'CIRCUIT_OPEN_FAIL_CLOSED';

export type FaultScenario =
  | 'gateway_down'
  | 'timeout'
  | 'dns_leak_attempt'
  | 'invalid_exit_ip';

export type ExecutionMode = 'mixnet' | 'baseline_audit';

export interface FlowDefinition {
  id: string;
  label: string;
  domain: NetworkDomain;
  chainId?: number;
  protocol: 'json-rpc' | 'rest' | 'echo';
  method: 'GET' | 'POST';
  rpcMethod?: string;
  endpoint: string;
  purpose: string;
  sensitivity: PrivacySensitivity;
  policy: RoutePolicy;
  allowBaselineBenchmark: boolean;
  exceptionReason: string;
}

export interface TransportRequest {
  url: string;
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface TransportResponse {
  ok: boolean;
  status: number;
  bodyText: string;
  latencyMs: number;
  provenance: EvidenceProvenance;
  gatewayInfo?: string;
  error?: string;
}

export interface HopProofTransport {
  readonly name: string;
  readonly provenance: EvidenceProvenance;
  send(req: TransportRequest): Promise<TransportResponse>;
}

export interface GuardExecuteOptions {
  flowId: string;
  mode: ExecutionMode;
  overrideUrl?: string;
  overrideBody?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  observedDirectIp?: string;
  signal?: AbortSignal;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  flowId: string;
  mode: ExecutionMode;
  policy: RoutePolicy | 'UNKNOWN_FLOW';
  decision: 'ALLOWED' | 'FAIL_CLOSED_BLOCKED' | 'POLICY_DENIED';
  provenance: EvidenceProvenance;
  circuitState: CircuitState;
  latencyMs: number;
  status?: number;
  faultScenario?: FaultScenario;
  clearnetFallbackAttempted: false;
  reason: string;
}

export interface GuardResult {
  allowed: boolean;
  decision: 'ALLOWED' | 'FAIL_CLOSED_BLOCKED' | 'POLICY_DENIED';
  provenance: EvidenceProvenance;
  circuitState: CircuitState;
  response?: TransportResponse;
  event: AuditEvent;
}

export interface ChaosDrillResult {
  scenario: FaultScenario;
  title: string;
  flowId: string;
  blocked: boolean;
  decision: 'FAIL_CLOSED_BLOCKED' | 'POLICY_DENIED' | 'ALLOWED';
  circuitStateAfter: CircuitState;
  clearnetLeaks: number;
  reason: string;
  provenance: 'SIMULATED_FAULT_DRILL';
  timestamp: string;
}

export interface FlowLatencySample {
  flowId: string;
  mode: ExecutionMode;
  provenance: EvidenceProvenance;
  ok: boolean;
  status: number;
  latencyMs: number;
  preview?: string;
  error?: string;
}

export interface FlowLatencySummary {
  flowId: string;
  label: string;
  domain: NetworkDomain;
  policy: RoutePolicy;
  mode: ExecutionMode;
  provenance: EvidenceProvenance;
  sampleCount: number;
  successCount: number;
  successRate: number;
  minMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  lastError?: string;
}

export interface EchoIpComparison {
  directIp: string | null;
  directLatencyMs: number | null;
  directProvenance: EvidenceProvenance;
  mixnetExitIp: string | null;
  mixnetLatencyMs: number | null;
  mixnetProvenance: EvidenceProvenance;
  ipSeparated: boolean | null;
  note: string;
}

export interface ReportIntegrity {
  algorithm: 'SHA-256';
  sha256: string;
  canonicalBytes: number;
  signedAt: string;
}

export interface RoutingAuditPayload {
  schemaVersion: '1.0.0';
  tool: 'HopProof';
  generatedAt: string;
  environment: {
    runtime: 'node' | 'browser';
    nymSdkPackage: string;
    nymStatus: 'LIVE_CONNECTED' | 'UNAVAILABLE_FAIL_CLOSED' | 'NOT_ATTEMPTED';
    nymDetail: string;
    nymGateway?: string;
    nymIpr?: string;
    nymTransportMode?: 'wss-9001' | 'ws-9000' | 'none';
  };
  trafficCoverage: {
    totalFlows: number;
    mixnetRequiredCount: number;
    baselineAuditOnlyCount: number;
    blockedByPolicyCount: number;
    flows: FlowDefinition[];
  };
  echoIp: EchoIpComparison;
  failClosedVerification: {
    totalDrills: number;
    allBlocked: boolean;
    totalClearnetLeaks: number;
    drills: ChaosDrillResult[];
  };
  latencyBenchmarks: FlowLatencySummary[];
}

export interface RoutingAuditReport {
  payload: RoutingAuditPayload;
  integrity: ReportIntegrity;
}
